"""Local SYNTHETIC package/provider tests. No Drive authentication or writes."""
import concurrent.futures
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zipfile

HERE = Path(__file__).parent
TOOL = HERE/'ep65-distribution.py'
spec = importlib.util.spec_from_file_location('factory', HERE/'ep65-package-proof.test.py')
factory = importlib.util.module_from_spec(spec); spec.loader.exec_module(factory)

def sha(b): return hashlib.sha256(b).hexdigest()
def raw(v): return (json.dumps(v, ensure_ascii=False, sort_keys=True)+'\n').encode()

FAKE = r'''#!/usr/bin/python3
import json,sys,pathlib,shutil
base=pathlib.Path(__file__).parent
args=sys.argv[1:]
with (base/'calls.jsonl').open('a') as f:f.write(json.dumps(args)+'\n')
control=json.loads((base/'control.json').read_text())
if control.get('fail') == args[0]:
 print('simulated token=DO_NOT_LEAK',file=sys.stderr);sys.exit(7)
if args[0]=='version':
 print('rclone v1.70.0-synthetic');sys.exit(0)
if args[0]=='listremotes':
 print('existing: '+control.get('type','drive'));sys.exit(0)
folder=args[args.index('--drive-root-folder-id')+1]
if folder!='OWNER_FIXED_FOLDER_123':sys.exit(8)
name=next((a.split(':',1)[1] for a in args if a.startswith('existing:')),'')
remote=base/'remote';remote.mkdir(exist_ok=True)
if args[0]=='lsjson':
 if '--stat' in args:
  print(json.dumps({'IsDir':not control.get('bad_root',False),'Name':'','Path':''}));sys.exit(0)
 include=args[args.index('--include')+1].lstrip('/')
 p=remote/include
 rows=[] if not p.exists() else [{'Name':p.name,'Path':p.name,'Size':p.stat().st_size,'IsDir':False,'ID':'SYNTHETIC_FILE_ID','MimeType':'application/zip'}]
 if control.get('duplicate') and rows:rows=rows*2
 if control.get('bad_name') and rows:rows[0]['Name']='another.zip'
 print(json.dumps(rows));sys.exit(0)
if args[0]=='copyto':
 shutil.copyfile(args[1],remote/name)
 if control.get('mutate_plan_after_copy'):(pathlib.Path(args[1]).parent/'plan.json').write_text('{}')
 if control.get('disconnect_after_copy'):sys.exit(7)
 sys.exit(0)
if args[0]=='cat':
 data=(remote/name).read_bytes()
 if control.get('corrupt_readback'):data=b'wrong'+data
 sys.stdout.buffer.write(data);sys.exit(0)
sys.exit(9)
'''

class DistributionTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.base=Path(self.tmp.name);self.run=self.base/'run'
        self.doc,self.package_sha=factory.build_run(self.run)
        self.bin=self.base/'rclone';self.bin.write_text(FAKE);self.bin.chmod(0o700)
        self.auth=self.base/'existing.conf';self.auth.write_text('SYNTHETIC provider placeholder, no token')
        self.control=self.base/'control.json';self.control.write_text('{}')
        self.config=self.base/'destination.json';self.prepared=self.base/'prepared'
        self.call('configure','--output',self.config,'--remote','existing','--folder-url',
                  'https://drive.google.com/drive/folders/OWNER_FIXED_FOLDER_123',
                  '--owner-reference','SYNTHETIC_OWNER_DECISION',
                  '--rclone-bin',self.bin,'--rclone-config',self.auth)
        self.config_sha=sha(self.config.read_bytes())

    def call(self,*args,ok=True):
        result=subprocess.run([sys.executable,str(TOOL),*map(str,args)],capture_output=True,text=True,
                              env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'},timeout=40)
        if ok:self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        else:self.assertNotEqual(result.returncode,0,result.stdout+result.stderr)
        return result

    def prepare(self,ok=True,output=None):
        return self.call('prepare','--package-dir',self.run,'--package-sha',self.package_sha,
                         '--config',self.config,'--config-sha',self.config_sha,
                         '--output-root',output or self.prepared,ok=ok)

    def upload(self,ok=True):
        return self.call('upload','--prepared-dir',self.prepared,'--plan-sha',self.plan_sha,
                         '--config',self.config,'--config-sha',self.config_sha,'--evidence-boundary','synthetic',ok=ok)

    def ready(self):
        self.prepare();self.plan_sha=sha((self.prepared/'plan.json').read_bytes())
        self.plan=json.loads((self.prepared/'plan.json').read_bytes())

    def controls(self,**v):self.control.write_text(json.dumps(v))
    def calls(self):
        p=self.base/'calls.jsonl'
        return [json.loads(x) for x in p.read_text().splitlines()] if p.exists() else []

    def test_archive_exact_all_proof_and_sources_no_logs(self):
        (self.run/'operator-secret.log').write_text('NEVER_UPLOAD')
        self.ready()
        with zipfile.ZipFile(self.prepared/'package.zip') as z:
            self.assertEqual(z.read('manifest.json'),(self.run/'manifest.json').read_bytes())
            self.assertNotIn('operator-secret.log',z.namelist())
            for row in self.doc['files']:
                self.assertEqual(z.read('sources/'+row['path']),(self.run/'sources'/row['path']).read_bytes())
            self.assertIn('final.json',z.namelist());self.assertIn('chunks/0000.json',z.namelist())
        self.assertEqual(self.calls(),[])

    def test_manifest_sha_wrong_rejected(self):
        self.package_sha='0'*64;self.assertIn('PACKAGE_SHA_MISMATCH',self.prepare(ok=False).stdout)

    def test_source_changed_rejected(self):
        (self.run/'sources'/factory.CORE[-1]).write_text('changed')
        self.assertIn('SOURCE_BYTES_DRIFT',self.prepare(ok=False).stdout)

    def test_sidecar_changed_rejected(self):
        (self.run/'final.json').write_text('{}')
        self.assertIn('CHUNK_SHA_CHAIN_DRIFT',self.prepare(ok=False).stdout)

    def test_nonfrozen_rejected(self):
        self.doc['frozen']=False;(self.run/'manifest.json').write_bytes(raw(self.doc))
        self.package_sha=sha((self.run/'manifest.json').read_bytes())
        self.assertIn('PACKAGE_NOT_FROZEN',self.prepare(ok=False).stdout)

    def test_prepare_retry_exact_no_rewrite(self):
        self.ready();before={p.name:(sha(p.read_bytes()),p.stat().st_mtime_ns) for p in self.prepared.iterdir()}
        self.assertEqual(json.loads(self.prepare().stdout)['status'],'PREPARED_NOOP')
        self.assertEqual(before,{p.name:(sha(p.read_bytes()),p.stat().st_mtime_ns) for p in self.prepared.iterdir()})

    def test_output_nested_in_source_or_source_parent_rejected(self):
        for out in [self.run/'bad',self.base]:
            self.assertIn('OUTPUT_OVERLAP',self.prepare(output=out,ok=False).stdout)

    def test_output_wrong_directory_and_symlink_rejected(self):
        self.prepared.mkdir();(self.prepared/'unknown').write_text('do not replace')
        self.prepare(ok=False);self.assertEqual((self.prepared/'unknown').read_text(),'do not replace')
        link=self.base/'link';link.symlink_to(self.run,target_is_directory=True)
        self.prepare(output=link,ok=False)

    def test_config_pin_changed_no_network(self):
        self.ready();self.config.write_bytes(self.config.read_bytes()+b' ')
        self.assertIn('CONFIG_SHA_MISMATCH',self.upload(ok=False).stdout);self.assertEqual(self.calls(),[])

    def test_bundle_changed_no_network(self):
        self.ready();(self.prepared/'package.zip').write_bytes(b'corrupt')
        self.assertIn('BUNDLE_SHA_MISMATCH',self.upload(ok=False).stdout);self.assertEqual(self.calls(),[])

    def test_plan_changed_no_network(self):
        self.ready();(self.prepared/'plan.json').write_bytes(b'{}')
        self.assertIn('PLAN_SHA_MISMATCH',self.upload(ok=False).stdout);self.assertEqual(self.calls(),[])

    def test_upload_and_retry_no_second_copy(self):
        self.ready();first=json.loads(self.upload().stdout)
        self.assertEqual(first['status'],'SYNTHETIC_UPLOADED_VERIFIED');self.assertFalse(first['formal'])
        second=json.loads(self.upload().stdout);self.assertEqual(second['status'],'SYNTHETIC_REMOTE_VERIFIED_NOOP')
        self.assertEqual(sum(c[0]=='copyto' for c in self.calls()),1)
        self.assertTrue(any(c[0]=='cat' for c in self.calls()))
        for c in self.calls():
            self.assertNotIn(c[0],['sync','delete','move','link'])
            if c[0] not in ('listremotes','version'):self.assertEqual(c[c.index('--drive-root-folder-id')+1],'OWNER_FIXED_FOLDER_123')

    def test_existing_remote_conflict_no_overwrite(self):
        self.ready();remote=self.base/'remote';remote.mkdir();(remote/self.plan['remote_name']).write_bytes(b'conflict')
        self.upload(ok=False);self.assertFalse(any(c[0]=='copyto' for c in self.calls()))
        self.assertEqual((remote/self.plan['remote_name']).read_bytes(),b'conflict')

    def test_disconnect_then_retry_verifies_without_copy(self):
        self.ready();self.controls(disconnect_after_copy=True);bad=self.upload(ok=False)
        self.assertNotIn('DO_NOT_LEAK',bad.stdout+bad.stderr)
        self.assertIsNone(json.loads(bad.stdout)['uploaded'])
        self.assertTrue(json.loads(bad.stdout)['remote_write_may_have_occurred'])
        self.assertFalse((self.prepared/'upload-receipt.json').exists())
        self.controls();self.assertEqual(json.loads(self.upload().stdout)['status'],'SYNTHETIC_REMOTE_VERIFIED_NOOP')
        self.assertEqual(sum(c[0]=='copyto' for c in self.calls()),1)

    def test_corrupt_readback_never_success_receipt(self):
        self.ready();self.controls(corrupt_readback=True);self.upload(ok=False)
        self.assertFalse((self.prepared/'upload-receipt.json').exists())

    def test_wrong_backend_or_root_no_write(self):
        self.ready()
        for control in [dict(type='local'),dict(bad_root=True)]:
            self.controls(**control);self.upload(ok=False)
        self.assertFalse(any(c[0]=='copyto' for c in self.calls()))

    def test_remote_duplicate_name_refused(self):
        self.ready();self.upload();self.controls(duplicate=True);self.upload(ok=False)
        self.assertEqual(sum(c[0]=='copyto' for c in self.calls()),1)

    def test_cli_formal_destination_and_publish_flags_rejected(self):
        self.ready()
        for flag in ['--formal','--destination','--publish','--production']:
            self.call('upload','--prepared-dir',self.prepared,'--plan-sha',self.plan_sha,
                      '--config',self.config,'--config-sha',self.config_sha,flag,'x',ok=False)
        self.assertEqual(self.calls(),[])

    def test_notion_missing_candidate_no_writer(self):
        result=self.call('notion-config','--config',self.config,'--config-sha',self.config_sha,ok=False)
        self.assertIn('CANDIDATE_DATABASE_NOT_CONFIGURED',result.stdout);self.assertEqual(self.calls(),[])

    def test_formal_db_cannot_be_candidate(self):
        v=json.loads(self.config.read_bytes());v['candidate_database_id']='2f241c31-5276-80b9-aacb-dec0a438b0a8'
        self.config.write_bytes(raw(v));self.config_sha=sha(self.config.read_bytes());self.prepare(ok=False)

    def test_notion_patch_only_candidate_id(self):
        v=json.loads(self.config.read_bytes());v['candidate_database_id']='12345678-1234-1234-1234-123456789abc'
        self.config.write_bytes(raw(v));self.config_sha=sha(self.config.read_bytes())
        result=json.loads(self.call('notion-config','--config',self.config,'--config-sha',self.config_sha).stdout)
        self.assertEqual(result['operator_patch'],{'writer':{'candidateDatabaseId':v['candidate_database_id']}})
        self.assertFalse(result['applied']);self.assertEqual(self.calls(),[])

    def test_missing_provider_does_not_fake_upload(self):
        self.ready();self.bin.unlink();self.assertIn('PROVIDER_UNAVAILABLE',self.upload(ok=False).stdout)
        self.assertFalse((self.prepared/'upload-receipt.json').exists())

    def test_late_plan_drift_no_success_receipt(self):
        self.ready();self.controls(mutate_plan_after_copy=True)
        self.assertIn('PLAN_SHA_MISMATCH',self.upload(ok=False).stdout)
        self.assertFalse((self.prepared/'upload-receipt.json').exists())

    def test_same_size_remote_conflict_and_wrong_name_refused(self):
        self.ready();self.upload()
        remote=self.base/'remote'/self.plan['remote_name'];b=remote.read_bytes()
        remote.write_bytes(bytes([b[0]^1])+b[1:])
        self.assertIn('REMOTE_SHA_CONFLICT',self.upload(ok=False).stdout)
        self.controls(bad_name=True)
        self.assertIn('REMOTE_METADATA_INVALID',self.upload(ok=False).stdout)
        self.assertEqual(sum(c[0]=='copyto' for c in self.calls()),1)

    def test_resealed_bundle_still_replays_proof(self):
        self.ready();path=self.prepared/'package.zip'
        with zipfile.ZipFile(path) as z:data={i.filename:z.read(i) for i in z.infolist()}
        data['sources/'+factory.CORE[-1]]=b'CHANGED SOURCE'
        with zipfile.ZipFile(path,'w') as z:
            for name,b in data.items():z.writestr(name,b)
        self.plan['files']=[dict(path=n,bytes=len(b),sha256=sha(b)) for n,b in data.items()]
        self.plan['bundle_sha256']=sha(path.read_bytes());self.plan['bundle_bytes']=path.stat().st_size
        self.plan['remote_name']='ep65-'+self.package_sha+'-'+self.plan['bundle_sha256']+'.zip'
        (self.prepared/'plan.json').write_bytes(raw(self.plan));self.plan_sha=sha(raw(self.plan))
        self.assertIn('SOURCE_BYTES_DRIFT',self.upload(ok=False).stdout);self.assertEqual(self.calls(),[])

    def test_config_folder_remote_and_unknown_fields_rejected(self):
        original=self.config.read_bytes()
        for patch in [dict(folder_id='another-folder-id'),dict(remote='existing:elsewhere'),dict(purpose='formal'),
                      dict(formal=True),dict(candidate_database_id='bad')]:
            c=json.loads(original);c.update(patch);self.config.write_bytes(raw(c));self.config_sha=sha(raw(c))
            self.prepare(ok=False)
        self.assertEqual(self.calls(),[])

    def test_production_host_and_canonical_output_forbidden(self):
        s=importlib.util.spec_from_file_location('distribution',TOOL)
        m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
        with self.assertRaisesRegex(ValueError,'CANONICAL_OUTPUT_FORBIDDEN'):
            m.writable(HERE.parent/'ep65/cowork')
        original=m.socket.gethostname
        try:
            m.socket.gethostname=lambda:'jcv-dev.example.internal'
            with self.assertRaisesRegex(ValueError,'PRODUCTION_HOST_FORBIDDEN'):m.writable(self.base/'out')
        finally:m.socket.gethostname=original

if __name__=='__main__':unittest.main(verbosity=2)

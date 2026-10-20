import sys
sys.dont_write_bytecode=True
import datetime as dt,hashlib,importlib.util,json,pathlib,re,subprocess,tempfile,unittest
P=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('a3operator',P/'ep65-data-operator.py');op=importlib.util.module_from_spec(spec);spec.loader.exec_module(op)
H=lambda b:hashlib.sha256(b).hexdigest()
class NativeReadTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name);self.run=self.root/'run';self.run.mkdir()
  self.shared={'status':'PASS','revision':70,'stateSha256':'a'*64}
  self.context=f"revision 70；state SHA256：{'a'*64}。\n".encode()
  self.source=re.sub(rb"STATE_SHA='[a-f0-9]{64}'",b"STATE_SHA='"+b'a'*64+b"'",op.SOURCE.read_bytes())
  self.source=re.sub(rb'EXPECTED_REVISION=\d+',b'EXPECTED_REVISION=70',self.source)
  self.doc={'schema_version':'ep65-frozen-export/v1','episode':'ep65','air_date':'2026-10-21(Wed)','exported_at':'2026-10-18(Sun) 10:00:00 +0800','status':'WAITING_SOURCE','frozen':False,'files':[],'missing':op.limits.CORE[1:],'blockers':['AIR_DATE_NOT_REACHED','EP65_NOT_REGISTERED'],'checks':{},'payload_transport':'ep65-bounded-chunks/v1','sourceIdentity':{'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605','instance/id':'123'},'shared':self.shared,'repo':{'physical_path':'/home/chenkuichen/app/jcv-podcast','origin':'https://github.com/qw2811569/jcv-podcast.git','head':'b'*40}}
  self.diag=self.root/'diagnostic'
  self.write(self.run/'local-check.json',self.shared);(self.run/'local-context.md').write_bytes(self.context)
  self.seal()
 def tearDown(self):self.tmp.cleanup()
 def write(self,p,x):p.write_text(json.dumps(x))
 def invoke(self,src,label):
  raw=op.limits.wire_json(self.doc);(self.run/(label+'.json')).write_bytes(raw)
  self.write(self.run/(label+'-transport.json'),{'exitCode':0,'closedObserved':True,'sourceSha256':H(src.read_bytes()),'outputBytes':len(raw)})
 def seal(self):op.collect_run(self.run,self.source,self.invoke)
 def call(self,diagnostic=False):
  args=[sys.executable,str(P/'ep65-a3-verify.py'),str(self.run),'--output',str(self.root/'result.json')]
  if diagnostic:args+=['--diagnostic-prefix',str(self.diag)]
  c=subprocess.run(args,capture_output=True,text=True)
  try:x=json.loads(c.stdout)
  except ValueError:x={}
  return c.returncode,x
 def test_waiting_is_verified_but_never_frozen(self):
  rc,x=self.call();self.assertEqual(x.get('status'),'WAITING_SOURCE');self.assertEqual(rc,0);self.assertIs(x.get('native_read_verified'),True);self.assertIs(x.get('frozen_package_verified'),False);self.assertEqual(x.get('missing'),self.doc['missing'])
 def test_raw_tamper_rejected(self):
  f=self.run/'native.json';f.write_bytes(f.read_bytes()+b' ')
  rc,x=self.call();self.assertEqual(rc,2);self.assertEqual(x.get('error'),'NATIVE_OUTPUT_SIZE_DRIFT')
 def test_source_template_tamper_rejected_even_after_receipt_reseal(self):
  f=self.run/'export-source.py';f.write_bytes(f.read_bytes()+b'\n# injected\n');t=self.run/'native-transport.json';v=json.loads(t.read_bytes());v['sourceSha256']=H(f.read_bytes());self.write(t,v)
  rc,x=self.call();self.assertEqual(rc,2);self.assertEqual(x.get('error'),'SOURCE_TEMPLATE_DRIFT')
 def test_manifest_tamper_rejected(self):
  f=self.run/'manifest.json';v=json.loads(f.read_bytes());v['missing']=[];self.write(f,v)
  rc,x=self.call();self.assertEqual(rc,2);self.assertEqual(x.get('error'),'MANIFEST_NATIVE_DRIFT')
 def test_symlink_rejected(self):
  f=self.run/'native.json';b=f.read_bytes();f.unlink();target=self.root/'other.json';target.write_bytes(b);f.symlink_to(target)
  rc,x=self.call();self.assertEqual(rc,2);self.assertEqual(x.get('error'),'UNSAFE_EVIDENCE_PATH')
 def test_profile_file_drift_rejected(self):
  (self.run/'local-context.md').write_bytes(b'revision 69; stale')
  rc,x=self.call();self.assertEqual(rc,2);self.assertEqual(x.get('error'),'LOCAL_CONTEXT_DRIFT')
 def test_failed_native_without_diagnostic_does_not_claim_waiting(self):
  self.failed_native()
  rc,x=self.call();self.assertEqual(rc,2);self.assertEqual(x.get('error'),'NATIVE_TRANSPORT_UNPROVEN');self.assertIs(x.get('native_read_verified'),False)
 def failed_native(self):
  raw=b'Traceback\nValueError: SHARED_CONTEXT_DRIFT\n';(self.run/'native.json').write_bytes(raw)
  self.write(self.run/'native-transport.json',{'at':'2026-10-18T02:00:00Z','name':'failed-native-run','sessionId':'failure-123','exitCode':1,'closedObserved':True,'sourceSha256':H(self.source),'outputBytes':len(raw)})
 def diagnostic(self):
  remote={**self.shared,'revision':69,'stateSha256':'c'*64}
  obs=[{'path':p,'present':False} for p in op.limits.CORE]
  obs[0]={'path':op.limits.CORE[0],'present':True,'bytes':77,'sha256':'d'*64,'registry_observation':{'active_episode':'ep64','ep65':None}}
  x={'schema_version':'ep65-a3-native-read/v1','observed_at':'2026-10-18(Sun) 10:00:01 +0800','sourceIdentity':self.doc['sourceIdentity'],'repo':self.doc['repo'],'shared':remote,'context_sha256':'e'*64,'observations':obs}
  def invoke(sealed_path,prefix):
   self.write(pathlib.Path(str(prefix)+'.json'),x)
   raw=pathlib.Path(str(prefix)+'.json').read_bytes()
   self.write(pathlib.Path(str(prefix)+'-transport.json'),{'at':'2026-10-18T02:00:02Z','name':'diagnostic-run','sessionId':'diagnostic-456','exitCode':0,'closedObserved':True,'sourceSha256':H(sealed_path.read_bytes()),'outputBytes':len(raw)})
  op.collect_diagnostic(self.run,self.diag,invoke)
 def reseal_synthetic_binding(self):
  # Deliberate fixture corruption with a re-bound SHA permits testing deeper validators.
  p=pathlib.Path(str(self.diag)+'-binding.json');v=json.loads(p.read_bytes())
  v['diagnostic_sha256']=H(pathlib.Path(str(self.diag)+'.json').read_bytes())
  v['diagnostic_transport_sha256']=H(pathlib.Path(str(self.diag)+'-transport.json').read_bytes());self.write(p,v)

 def test_drift_diagnostic_proves_presence_only_exit2(self):
  self.failed_native();self.diagnostic();rc,x=self.call(True)
  self.assertEqual(x.get('status'),'WAITING_SOURCE');self.assertEqual(rc,2);self.assertIs(x.get('native_read_verified'),False);self.assertIs(x.get('diagnostic_read_verified'),True);self.assertIs(x.get('profile_aligned'),False);self.assertEqual(x.get('export_status'),'BLOCKED_CONTEXT_DRIFT');self.assertIs(x.get('frozen_package_verified'),False)
 def test_diagnostic_wrong_host_rejected(self):
  self.failed_native();self.diagnostic();f=pathlib.Path(str(self.diag)+'.json');x=json.loads(f.read_bytes());x['sourceIdentity']['instance/name']='jcv-staging';self.write(f,x)
  t=pathlib.Path(str(self.diag)+'-transport.json');v=json.loads(t.read_bytes());v['outputBytes']=f.stat().st_size;self.write(t,v)
  self.reseal_synthetic_binding();rc,x=self.call(True);self.assertEqual(rc,2);self.assertEqual(x.get('error'),'SOURCE_IDENTITY_INVALID')
 def test_diagnostic_incomplete_core_rejected(self):
  self.failed_native();self.diagnostic();f=pathlib.Path(str(self.diag)+'.json');x=json.loads(f.read_bytes());x['observations'].pop();self.write(f,x)
  t=pathlib.Path(str(self.diag)+'-transport.json');v=json.loads(t.read_bytes());v['outputBytes']=f.stat().st_size;self.write(t,v)
  self.reseal_synthetic_binding();rc,x=self.call(True);self.assertEqual(rc,2);self.assertEqual(x.get('error'),'CORE_OBSERVATION_INCOMPLETE')
class FrozenHelperIntegration(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name);self.run=self.root/'run'
  source=P.parents[1]/'tools/ep65-package-proof.test.py'
  spec=importlib.util.spec_from_file_location('a3_frozen_fixture',source);self.factory=importlib.util.module_from_spec(spec);spec.loader.exec_module(self.factory)
  self.factory.build_run(self.run)
  doc=json.loads((self.run/'native.json').read_bytes());doc['exported_at']='2026-10-21(Wed) 18:00:00 +0800';self.factory.seal_run(self.run,doc)
  (self.run/'local-check.json').write_text(json.dumps(doc['shared']))
  (self.run/'local-context.md').write_text("revision 68；state SHA256："+'a'*64+'。\n')
 def tearDown(self):self.tmp.cleanup()
 def call(self):
  c=subprocess.run([sys.executable,str(P/'ep65-a3-verify.py'),str(self.run),'--output',str(self.root/'result.json')],capture_output=True,text=True)
  return c.returncode,json.loads(c.stdout)
 def test_complete_synthetic_frozen_uses_existing_shared_helper(self):
  rc,x=self.call();self.assertEqual(rc,0);self.assertIs(x['frozen_package_verified'],True);self.assertEqual(x['shared_proof']['status'],'VERIFIED_FROZEN_RUN_RECEIPT_CHAIN');self.assertGreater(x['shared_proof']['chunk_count'],0);self.assertIs(x['recording_ready'],False)
 def test_missing_final_sidecar_never_claims_frozen(self):
  (self.run/'final.json').unlink();rc,x=self.call();self.assertEqual(rc,2);self.assertIs(x['frozen_package_verified'],False)

if __name__=='__main__':unittest.main(verbosity=2)

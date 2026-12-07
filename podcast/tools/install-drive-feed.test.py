"""Real git-object installation and the actual rendered systemd start gates."""
import sys
sys.dont_write_bytecode = True
import hashlib, json, os, shlex, shutil, subprocess, tempfile, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
FILES = ['podcast/tools/lib/workspace_roots.py', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/feed-status.py',
    'podcast/tools/lib/drive-session/bridge-local-config.mjs', 'podcast/tools/episode-types.json', 'podcast/tools/drive-cycle.py', 'podcast/tools/wait-drive-session.py',
    'podcast/tools/read-drive-formal-inputs.mjs', 'podcast/tools/prepare-drive-session.mjs',
    'podcast/tools/lib/drive-session/bridge-exec.mjs', 'podcast/tools/lib/drive-session/formal-reader.py',
    'podcast/tools/lib/drive-session/ig-patrol-reader.py',
    'podcast/tools/lib/card-registry-source.mjs',
    'podcast/tools/send-ops-alert.mjs', 'podcast/tools/lib/telegram-transport.mjs',
    'podcast/tools/lib/telegram-channel-config.mjs',
    'podcast/tools/lib/drive-session/card-materials.mjs',
    'podcast/tools/lib/friday-release-route.mjs', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/drive-session/readonly-apps-client.py',
    'podcast/tools/lib/market-closure.mjs', 'podcast/tools/lib/previous-friday.mjs', 'deploy/briefs/podcast-drive-feed.md',
    'podcast/tools/drive-batch-receipt.py', 'podcast/tools/drive-batch-plan.mjs', 'podcast/tools/drive-batch-receipt-ssh.py',
    'deploy/systemd-user/jcv-podcast-drive-feed.service', 'deploy/systemd-user/jcv-podcast-drive-feed.timer',
    *['podcast/'+n for n in ['editorial-method.md','voice-profile-奎叔.md','voice-lexicon-奎叔.md','audience-and-tone.md','pre-write-transcript-review.md']],
    *['podcast/method/'+n for n in ['app-card-rules.md','app-writing-rules.md','delivery-contract.md']]]

class InstallTest(unittest.TestCase):
    def test_pins_committed_bytes_survive_checkout_deletion_and_start_gate_rejects_drift(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp); repo=base/'checkout'; repo.mkdir()
            for rel in FILES:
                p=repo/rel; p.parent.mkdir(parents=True,exist_ok=True); p.write_bytes((ROOT/rel).read_bytes())
            def git(*args): return subprocess.check_output(['git','-C',str(repo),*args],stderr=subprocess.DEVNULL,text=True).strip()
            git('init')
            objects=subprocess.check_output(['git','-C',str(ROOT),'rev-parse','--path-format=absolute','--git-path','objects'],text=True).strip()
            (repo/'.git/objects/info/alternates').write_text(objects+'\n')
            git('add','.');git('-c','user.name=fixture','-c','user.email=fixture@example.test','commit','-qm','fixture')
            sha=git('rev-parse','HEAD')
            # Dirty checkout must not contaminate the installed release.
            (repo/'podcast/tools/drive-cycle.py').write_text('uncommitted drift')
            command=[sys.executable,str(ROOT/'deploy/install-drive-feed.py'),'--repository',str(repo),
                '--release-sha',sha,'--releases-root',str(base/'releases'),'--unit-output',str(base/'units')]
            r=subprocess.run(command,capture_output=True,text=True)
            self.assertEqual(r.returncode,0,r.stderr)
            pinned=base/'releases'/sha
            self.assertEqual((pinned/'podcast/tools/drive-cycle.py').read_bytes(),(ROOT/'podcast/tools/drive-cycle.py').read_bytes())
            manifest=json.loads((pinned/'source-manifest.json').read_text())
            self.assertEqual(manifest['release_sha'],sha)
            pinned_paths={row['path'] for row in manifest['files']}
            self.assertTrue(set(FILES) < pinned_paths)
            self.assertTrue(all(p.startswith('repo-standard/') for p in pinned_paths-set(FILES)))
            for row in manifest['files']:
                raw=(pinned/row['path']).read_bytes()
                self.assertEqual((len(raw),hashlib.sha256(raw).hexdigest()),(row['bytes'],row['sha256']))
            unit=(base/'units/jcv-podcast-drive-feed.service').read_text()
            self.assertNotIn(str(repo),unit)
            self.assertNotIn('@SOURCE_',unit)
            self.assertNotIn('/mnt/data/worktrees',unit)
            gates=[line.split('=',1)[1] for line in unit.splitlines() if line.startswith('ExecStartPre=')]
            self.assertEqual(len(gates),2)
            def gate():
                for gate in gates:
                    result=subprocess.run(shlex.split(gate),cwd=pinned,capture_output=True)
                    if result.returncode:return result.returncode
                return 0
            repo.rename(base/'retired-checkout')
            self.assertEqual(gate(),0)
            # Actual module load from the installed closure after source retirement.
            result=subprocess.run(['node','--input-type=module','-e',
                "const m=await import('./podcast/tools/prepare-drive-session.mjs');"
                "if(m.METHOD_SOURCES.length!==8)process.exit(2);"],cwd=pinned,capture_output=True,text=True)
            self.assertEqual(result.returncode,0,result.stderr)
            # Load both read-only transport modules from the installed tree without
            # constructing a client, contacting Drive or reading host credentials.
            result=subprocess.run([sys.executable, '-c',
                "import runpy; runpy.run_path('podcast/tools/lib/drive-native-adapter.py'); "
                "runpy.run_path('podcast/tools/lib/drive-session/readonly-apps-client.py')"],
                cwd=pinned,capture_output=True,text=True)
            self.assertEqual(result.returncode,0,result.stderr)
            for name in ['app-card-rules.md','app-writing-rules.md','delivery-contract.md']:
                relative='podcast/method/'+name
                self.assertEqual((pinned/relative).read_bytes(),(ROOT/relative).read_bytes())
                self.assertTrue((pinned/relative).read_text().startswith('<!-- jcv-method-version: '))
            # No Git/checkout is available to the isolated feed runtime.
            code="""import {planCardMaterials} from './podcast/tools/lib/drive-session/card-materials.mjs';
                import {createHash} from 'node:crypto';
                const raw=Buffer.from(JSON.stringify({active_episode:'ep69',episodes:{ep69:{episode:69,air_date:'2026-11-04',slot_type:'wed',status:'in_production'}}}));
                const s={episode:'ep69',identity:{'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'},files:[{path:'episode-registry.json',bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex'),base64:raw.toString('base64')}]};
                const plan=planCardMaterials({snapshot:s});
                if(!plan.files.some(f=>f.template_source==='repo-standard'))throw Error('NO_PINNED_TEMPLATE');
                console.log(JSON.stringify({templates:plan.files.filter(f=>f.template_source==='repo-standard').length}));"""
            isolated=subprocess.run([shutil.which('node'),'--input-type=module','-e',code],cwd=pinned,
                env={'PATH':'/no-git','HOME':str(base/'empty-home')},capture_output=True,text=True)
            self.assertEqual(isolated.returncode,0,isolated.stderr)
            registry=base/'registry.json';registry.write_text(json.dumps({'active_episode':'ep69','episodes':{
                'ep69':{'episode':69,'air_date':'2026-11-04','slot_type':'wed','status':'in_production'}}}))
            verify=subprocess.run([sys.executable,str(pinned/'podcast/tools/drive-cycle.py'),'--verify-only',
                '--air-date','2026-11-04','--registry',str(registry),'--source-root',str(pinned/'podcast')],
                capture_output=True,text=True)
            self.assertEqual(verify.returncode,0,verify.stderr)
            self.assertEqual(json.loads(verify.stdout)['status'],'VERIFIED_ONLY')
            # The SSH forced-command entry runs the pinned receipt tool only after its own SHA256SUMS gate.
            podcast=base/'podcast-root';podcast.mkdir();(podcast/'episode-registry.json').write_bytes(registry.read_bytes())
            (base/'feed').mkdir()
            def receipt_over_ssh(command,sums):
                result=subprocess.run([sys.executable,'-I','-B',str(pinned/'podcast/tools/drive-batch-receipt-ssh.py'),
                    '--sums-sha256',sums,'--podcast-root',str(podcast),'--feed-state',str(base/'feed'),
                    '--rclone-remote','gdrive:','--out-dir',str(base/'receipt-out'),'--path',os.environ['PATH']],
                    env={'HOME':str(base/'empty-home'),'SSH_ORIGINAL_COMMAND':command},capture_output=True,text=True)
                return result.returncode,json.loads(result.stdout)
            pinned_sums=hashlib.sha256((pinned/'SHA256SUMS').read_bytes()).hexdigest()
            code,out=receipt_over_ssh('receipt 2026-11-05',pinned_sums)
            self.assertEqual((code,out['exit'],out['summary']['status'],out['receipt']),(5,5,'NOT_DUE',None))
            self.assertEqual(receipt_over_ssh('id',pinned_sums),(2,{'schema':'jcv-podcast-drive-batch-receipt-ssh/v1',
                'exit':2,'error':'COMMAND_REFUSED','drive_writes':0}))
            code,out=receipt_over_ssh('receipt 2026-11-05','0'*64)
            self.assertEqual((code,out['error']),(2,'RELEASE_UNVERIFIED RELEASE_SUMS_MISMATCH'))
            self.assertFalse((base/'receipt-out').exists())
            target=pinned/'podcast/tools/drive-cycle.py'
            target.chmod(0o644);target.write_text('drift')
            self.assertNotEqual(gate(),0)
            target.write_bytes((ROOT/'podcast/tools/drive-cycle.py').read_bytes())
            sums=pinned/'SHA256SUMS'; sums.chmod(0o644); original=sums.read_bytes()
            sums.write_text('forged list')
            self.assertNotEqual(gate(),0)
            sums.write_bytes(original)
            target.write_text('drift')
            # Reinstall must refuse an altered existing pin, never overwrite it.
            command[command.index('--repository')+1]=str(base/'retired-checkout')
            result=subprocess.run(command,capture_output=True,text=True)
            self.assertNotEqual(result.returncode,0)
            self.assertEqual(target.read_text(),'drift')
            for directory in sorted(pinned.rglob('*'),reverse=True):
                if directory.is_dir():directory.chmod(0o755)
            pinned.chmod(0o755)

if __name__=='__main__':unittest.main()

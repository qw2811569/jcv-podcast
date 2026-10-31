"""Real git-object installation and the actual rendered systemd start gates."""
import sys
sys.dont_write_bytecode = True
import hashlib, json, os, shlex, subprocess, tempfile, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
FILES = ['podcast/tools/drive-cycle.py', 'podcast/tools/wait-drive-session.py',
    'podcast/tools/read-drive-formal-inputs.mjs', 'podcast/tools/prepare-drive-session.mjs',
    'podcast/tools/lib/drive-session/bridge-exec.mjs', 'podcast/tools/lib/drive-session/formal-reader.py',
    'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/drive-session/readonly-apps-client.py',
    'podcast/tools/lib/market-closure.mjs', 'podcast/tools/lib/previous-friday.mjs', 'deploy/briefs/podcast-drive-feed.md',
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
            git('init');git('add','.');git('-c','user.name=fixture','-c','user.email=fixture@example.test','commit','-qm','fixture')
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
            self.assertEqual({row['path'] for row in manifest['files']},set(FILES))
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

from pathlib import Path
import subprocess,os,json,datetime,time,hashlib,shutil
D=Path(__file__).resolve().parent
ROOT=D.parents[3]
W=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024')
NODE='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
LOADER=ROOT/'podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs'
for label,cwd in [('baseline',ROOT),('candidate',W)]:
 out=D/label;out.mkdir(exist_ok=False);tmp=out/'tmp';tmp.mkdir()
 env=os.environ.copy();env.update(TMPDIR=str(tmp),JCV_DIAG_TMP=str(tmp),JCV_DIAG_OUTPUT=str(out))
 command=[NODE,'--import',str(LOADER),'--import',str(D/'capture-cleanup.mjs'),'--test','--test-name-pattern=supervisor deadline drains its own detached descendants','podcast/tools/ep64-card-rescue.test.mjs']
 start=datetime.datetime.now(datetime.timezone.utc).isoformat();clock=time.monotonic_ns()
 try:
  p=subprocess.run(command,cwd=cwd,env=env,capture_output=True,timeout=30);stdout,stderr,code=p.stdout,p.stderr,p.returncode
 except subprocess.TimeoutExpired as e: stdout,stderr,code=e.stdout or b'',e.stderr or b'',124
 end=datetime.datetime.now(datetime.timezone.utc).isoformat();elapsed=time.monotonic_ns()-clock
 (out/'stdout.txt').write_bytes(stdout);(out/'stderr.txt').write_bytes(stderr)
 py=shutil.which('python3',path=env.get('PATH'));identity=subprocess.run([py,'-c','import sys,platform;print(sys.executable);print(sys.version);print(platform.platform())'],capture_output=True)
 (out/'python-identity.stdout').write_bytes(identity.stdout);(out/'python-identity.stderr').write_bytes(identity.stderr)
 row={'label':label,'argv':command,'cwd':str(cwd),'started_at':start,'finished_at':end,'elapsed_monotonic_ns':elapsed,'exit':code,'node':NODE,'python_path':py,'python_realpath':str(Path(py).resolve()),'python_binary_sha256':hashlib.sha256(Path(py).read_bytes()).hexdigest(),'python_identity_exit':identity.returncode,'environment_overrides_only':{'TMPDIR':str(tmp),'JCV_DIAG_TMP':str(tmp),'JCV_DIAG_OUTPUT':str(out)},'source_fixture_modified':False,'preload_role':'copy isolated fixture at original t.after cleanup before calling original rmSync','test_runs_this_version':1}
 (out/'invocation.json').write_text(json.dumps(row,indent=2)+'\n');print(json.dumps({'label':label,'exit':code,'stdout':stdout.decode(),'stderr':stderr.decode()}),flush=True)

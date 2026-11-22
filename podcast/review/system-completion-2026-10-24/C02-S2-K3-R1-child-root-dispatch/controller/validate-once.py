from pathlib import Path
import subprocess,json,os,datetime,time,hashlib
R=Path(__file__).resolve().parent
W=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024')
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
NODE='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
LOADER=ROOT/'podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs'
base=[NODE,'--import',str(LOADER),'--import',str(R/'capture-owned-fixture.mjs'),'--test']
cases=[('direct',[],'podcast/tools/lib/run-child.test.mjs'),('card-focused',['--test-name-pattern=真 OS 子程序|直接子程序退出、孫程序仍在同一 group|圖卡前輪子程序尚存活時'],'podcast/tools/run-podcast-card-job.test.mjs'),('rescue-focused',['--test-name-pattern=supervisor deadline drains its own detached descendants'],'podcast/tools/ep64-card-rescue.test.mjs')]
results=[]
for label,flags,file in cases:
 out=R/'validation'/label;out.mkdir(parents=True,exist_ok=False);tmp=out/'tmp';tmp.mkdir()
 env=os.environ.copy();env.update(TMPDIR=str(tmp),JCV_DIAG_TMP=str(tmp),JCV_DIAG_OUTPUT=str(out))
 args=base+flags+[file];start=datetime.datetime.now(datetime.timezone.utc).isoformat();clock=time.monotonic_ns()
 try:
  p=subprocess.run(args,cwd=W,env=env,capture_output=True,timeout=60);code,stdout,stderr=p.returncode,p.stdout,p.stderr
 except subprocess.TimeoutExpired as e: code,stdout,stderr=124,e.stdout or b'',e.stderr or b''
 (out/'stdout.txt').write_bytes(stdout);(out/'stderr.txt').write_bytes(stderr)
 row={'label':label,'argv':args,'cwd':str(W),'started_at':start,'finished_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'elapsed_ns':time.monotonic_ns()-clock,'exit':code,'run_number':1,'environment_overrides_only':{'TMPDIR':str(tmp),'JCV_DIAG_TMP':str(tmp),'JCV_DIAG_OUTPUT':str(out)},'capture':'observation-only copy before original fixture cleanup; no tests or assertions edited'}
 (out/'invocation.json').write_text(json.dumps(row,ensure_ascii=False,indent=2)+'\n');results.append(row);print(json.dumps({'label':label,'exit':code,'stdout':stdout.decode(),'stderr':stderr.decode()},ensure_ascii=False),flush=True)
(R/'validation/results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')

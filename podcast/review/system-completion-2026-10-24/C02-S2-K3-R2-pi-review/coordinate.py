"""Test-only Linux subreaper. Reaps only recorded owned descendant; no product wrapper edits."""
import ctypes,datetime,hashlib,json,os,pathlib,signal,subprocess,time
O=pathlib.Path(__file__).resolve().parent
A=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
C=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024')
R=A/'podcast/review/system-completion-2026-10-24'
controller=R/'C02-S2-K3-R2-child-root-dispatch/controller'
def pin(p):
 b=p.read_bytes();s=p.stat();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'inode':s.st_ino}
paths=[C/'podcast/tools/lib/run-child.mjs',C/'podcast/tools/lib/run-child.test.mjs',A/'podcast/tools/lib/run-child.mjs']
paths += [controller/n for n in ['REPORT.md','review-package.json','source-seal.json','validation/closure.json','root-review-preflight.json']]
paths += [R/'C02-S2-K3-R2-child-work-order'/n for n in ['draft.md','root-seed-release.json','addendum/addendum.md']]
# Readonly identities of the necessary original streams, never rerun these suites.
paths += list((controller/'validation').glob('**/*.stdout'))+list((controller/'validation').glob('**/*.stderr'))
paths += list((R/'C02-S2-K3-R2-child-source').glob('*stdout.txt'))+list((R/'C02-S2-K3-R2-child-source').glob('*stderr.txt'))
paths=[p for p in paths if p.is_file()]
before={str(p):pin(p) for p in paths}
heads={str(p):subprocess.check_output(['git','rev-parse','HEAD'],cwd=p,text=True).strip() for p in [A,C]}
(O/'before.json').write_text(json.dumps({'heads':heads,'files':before},indent=2)+'\n')
libc=ctypes.CDLL(None,use_errno=True)
if libc.prctl(36,1,0,0,0)!=0:raise OSError(ctypes.get_errno(),'PR_SET_CHILD_SUBREAPER unavailable; INCOMPLETE, not skipped pass')
argv=['/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node',str(O/'probe.mjs')]
env=os.environ.copy();env.pop('NODE_OPTIONS',None);env.pop('NODE_COMPILE_CACHE',None)
started=datetime.datetime.now(datetime.timezone.utc).isoformat();tick=time.monotonic_ns();reaped=[];timed_out=False
with (O/'probe.stdout').open('wb') as so,(O/'probe.stderr').open('wb') as se:
 worker=subprocess.Popen(argv,cwd=C,env=env,stdout=so,stderr=se)
 deadline=time.monotonic()+14
 def reap_known():
  f=O/'L4-descendant.json'
  targets={}
  if f.exists():
   try:
    d=json.loads(f.read_text());targets[d['descendant']]=d['pgid']
   except json.JSONDecodeError:pass
  # Failure-only safety: inspect this subreaper's own adopted children, not all OS PIDs.
  owned=O/'owned-groups.json'
  if owned.exists():
   try:
    gs=json.loads(owned.read_text());allowed={g['pgid'] for g in gs['groups'] if g['label']=='original-L4-wrapper'}
    children=pathlib.Path(f'/proc/{os.getpid()}/task/{os.getpid()}/children').read_text().split()
    for child in children:
     pid=int(child)
     if pid==worker.pid:continue
     try:
      if os.getpgid(pid) in allowed:targets[pid]=os.getpgid(pid)
     except ProcessLookupError:pass
   except (json.JSONDecodeError,FileNotFoundError):pass
  for pid,pgid in targets.items():
   if pid in [x['pid'] for x in reaped]:continue
   try:
    done,status=os.waitpid(pid,os.WNOHANG)
    if done:reaped.append({'pid':done,'wait_status':status,'owned_pgid':pgid,'at':datetime.datetime.now(datetime.timezone.utc).isoformat()})
   except ChildProcessError:pass
 while worker.poll() is None and time.monotonic()<deadline:
  reap_known();time.sleep(.005)
 if worker.poll() is None:
  timed_out=True
  # Only the harness's recorded active groups; never enumerate/kill unrelated processes.
  f=O/'owned-groups.json'
  if f.exists():
   state=json.loads(f.read_text())
   if state['worker_pid']!=worker.pid:raise RuntimeError('worker identity mismatch')
   for g in state['groups']:
    if g['active']:
     try:os.killpg(g['pgid'],signal.SIGKILL)
     except ProcessLookupError:pass
  worker.kill()
  worker.wait(timeout=2)
 for _ in range(200):
  reap_known()
  if reaped:break
  time.sleep(.005)
 exitcode=worker.wait(timeout=1)
ended=datetime.datetime.now(datetime.timezone.utc).isoformat()
after={str(p):pin(p) for p in paths}
heads_after={str(p):subprocess.check_output(['git','rev-parse','HEAD'],cwd=p,text=True).strip() for p in [A,C]}
assert before==after and heads==heads_after
(O/'after.json').write_text(json.dumps({'heads':heads_after,'files':after,'bounded_originals_exact':True},indent=2)+'\n')
record={'coordinator_argv':['python3',str(O/'coordinate.py')],'argv':argv,'cwd':str(C),'start':started,'end':ended,'elapsed_ns':time.monotonic_ns()-tick,'pid':worker.pid,'exit':exitcode,'deadline_ms':14000,'timed_out':timed_out,'test_only_subreaper':True,'owned_descendant_reaped':reaped,'stdout':pin(O/'probe.stdout'),'stderr':pin(O/'probe.stderr'),'node_binary':pin(pathlib.Path(argv[0])),'bounded_original_count':len(paths)}
(O/'execution.json').write_text(json.dumps(record,indent=2)+'\n')
print(json.dumps(record))
if timed_out:raise SystemExit(2)
raise SystemExit(exitcode)

import pathlib,subprocess,sys,os,json,time,datetime
O=pathlib.Path(__file__).resolve().parent
W=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024')
def save(n,x):(O/n).write_text(json.dumps(x,indent=2)+'\n')
source=(W/'podcast/tools/lib/run-child.test.mjs').read_text();startmark="  const coordinator = String.raw`\n";endmark="\n`\n  const coordinated = spawnSync";s=source.index(startmark)+len(startmark);e=source.index(endmark,s);coordinator=source[s:e]
needle="open(f'/proc/{os.getpid()}/task/{os.getpid()}/children')";assert coordinator.count(needle)==1
instrumentation='''
_real_popen = subprocess.Popen
_popen_calls = 0
def counted_popen(*args, **kwargs):
    global _popen_calls
    _popen_calls += 1
    return _real_popen(*args, **kwargs)
subprocess.Popen = counted_popen
def injected_open(path, *args, **kwargs):
    expected = f'/proc/{os.getpid()}/task/{os.getpid()}/children'
    if path == expected:
        raise FileNotFoundError(2, 'controller-only exact own-proc-children injection', path)
    return open(path, *args, **kwargs)
import atexit
atexit.register(lambda: print('HARNESS_POPEN_CALLS ' + str(_popen_calls), flush=True))
'''
imp='import ctypes, json, os, signal, subprocess, sys, time\n';assert coordinator.count(imp)==1
injected=coordinator.replace(imp,imp+instrumentation,1).replace(needle,needle.replace('open(','injected_open(',1),1)
(O/'extracted-coordinator.py').write_text(coordinator);(O/'injected-coordinator.py').write_text(injected)
argv=[sys.executable,'-c',injected,'/not-started/node','/not-started/test.mjs'];started=datetime.datetime.now(datetime.timezone.utc).isoformat();clock=time.monotonic_ns();p=subprocess.Popen(argv,cwd=W,stdout=subprocess.PIPE,stderr=subprocess.PIPE);timedout=False
save('unavailable-inner-start.json',{'argv':argv,'cwd':str(W),'pid':p.pid,'parent_pid':os.getpid(),'start':started,'timeout_s':5})
try:stdout,stderr=p.communicate(timeout=5)
except subprocess.TimeoutExpired:
 timedout=True;p.kill();stdout,stderr=p.communicate(timeout=2)
# Full inner streams are durable before any assertions.
(O/'unavailable-inner.stdout').write_bytes(stdout);(O/'unavailable-inner.stderr').write_bytes(stderr)
run={'pid':p.pid,'exit':p.returncode,'timed_out':timedout,'start':started,'end':datetime.datetime.now(datetime.timezone.utc).isoformat(),'elapsed_ns':time.monotonic_ns()-clock,'python':{'executable':sys.executable,'version':sys.version}};save('unavailable-inner.json',run)
assert not timedout;lines=stdout.decode().splitlines();facts=json.loads(next(x for x in lines if x.startswith('RUN_CHILD_COORDINATOR ')).removeprefix('RUN_CHILD_COORDINATOR '));count=int(next(x for x in lines if x.startswith('HARNESS_POPEN_CALLS ')).rsplit(' ',1)[1]);assert p.returncode==125 and count==0;assert facts['worker_exit'] is None and facts['children_error'] and facts['drained'] is False and 'OWN_CHILDREN_UNAVAILABLE' in facts['cause']
save('unavailable-result.json',{'outer_assertions_pass':True,'coordinator_exit':p.returncode,'popen_calls':count,'facts':facts,'inner_raw_saved_before_assertions':True,'source_modified':False});print(json.dumps({'coordinator_exit':p.returncode,'popen_calls':count,'facts':facts,'outer_assertions_pass':True}))

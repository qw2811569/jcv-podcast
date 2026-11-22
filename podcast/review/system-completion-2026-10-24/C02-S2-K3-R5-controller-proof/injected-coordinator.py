import ctypes, json, os, signal, subprocess, sys, time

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
libc = ctypes.CDLL(None, use_errno=True)
if libc.prctl(36, 1, 0, 0, 0) != 0:
    raise OSError(ctypes.get_errno(), 'PR_SET_CHILD_SUBREAPER')
env = os.environ.copy()
env['RUN_CHILD_TEST_SUBREAPER'] = '1'
# node:test marks its worker environment and otherwise suppresses a nested
# direct invocation.  The coordinator is the new test-process parent.
env.pop('NODE_TEST_CONTEXT', None)
child = None
status = None
timed_out = False
cause = None
reaped = []
term_sent = []
kill_sent = []
drained = False
children_error = None
def owned_children():
    global children_error
    try:
        return [int(value) for value in injected_open(f'/proc/{os.getpid()}/task/{os.getpid()}/children').read().split()]
    except FileNotFoundError as error:
        children_error = repr(error)
        return [child.pid] if child is not None and child.poll() is None else []
def reap_owned():
    for pid in owned_children():
        if child is not None and pid == child.pid and child.returncode is None: continue
        try:
            done, wait_status = os.waitpid(pid, os.WNOHANG)
            if done: reaped.append({'pid': done, 'status': wait_status})
        except ChildProcessError: pass
def signal_owned(sig, recorded):
    for pid in owned_children():
        try: pgid = os.getpgid(pid)
        except ProcessLookupError: continue
        if pgid == os.getpgrp(): continue
        try:
            os.killpg(pgid, sig)
            if pgid not in recorded: recorded.append(pgid)
        except ProcessLookupError: pass
def drain_until(deadline):
    while time.monotonic() < deadline:
        if child is not None: child.poll()
        reap_owned()
        if not owned_children(): return True
        time.sleep(0.005)
    reap_owned()
    return not owned_children()
try:
    owned_children()
    if children_error is not None:
        raise RuntimeError('OWN_CHILDREN_UNAVAILABLE: ' + children_error)
    child = subprocess.Popen([sys.argv[1], '--test', sys.argv[2]], env=env, start_new_session=True)
    worker_deadline = time.monotonic() + 45
    while time.monotonic() < worker_deadline:
        status = child.poll()
        reap_owned()
        if status is not None: break
        time.sleep(0.005)
    if status is None:
        timed_out = True
        cause = 'worker deadline exceeded (45000ms)'
except BaseException as error:
    cause = repr(error)
finally:
    if owned_children():
        signal_owned(signal.SIGTERM, term_sent)
        drained = drain_until(time.monotonic() + 3)
    else: drained = True
    if not drained:
        signal_owned(signal.SIGKILL, kill_sent)
        drained = drain_until(time.monotonic() + 5)
    if child is not None:
        observed = child.poll()
        if observed is not None: status = observed
    if not drained and cause is None: cause = 'owned descendants not drained after TERM/KILL deadlines'
    if children_error is not None:
        drained = False
        if cause is None: cause = 'OWN_CHILDREN_UNAVAILABLE: ' + children_error
facts = {'worker_exit': status, 'timeout': timed_out, 'owned_reap': reaped,
         'term_pgid': term_sent, 'kill_pgid': kill_sent, 'drained': drained, 'cause': cause,
         'children_error': children_error}
print('RUN_CHILD_COORDINATOR ' + json.dumps(facts, sort_keys=True), flush=True)
if cause is not None or not drained or status is None:
    sys.exit(124 if timed_out else 125)
sys.exit(status)
# SYNTHETIC busctl replies (v255 shapes) around the REAL extracted budget-step code; real /proc, pwd, setpriv, systemctl.
import json, os, subprocess, sys
code = open(sys.argv[1]).read(); case = json.loads(os.environ['SIM_CASE'])
real_run = subprocess.run
OBJ = '/org/freedesktop/systemd1/unit/jcv_2dp3_2dci_2drunner_2eservice'
cg = [l.split(':', 2)[2] for l in open('/proc/self/cgroup').read().splitlines() if l.startswith('0::')][0]
props = {'RuntimeMaxUSec': ('t', 3000000000), 'FragmentPath': ('s', case['fragment']), 'DropInPaths': ('as', []),
         'ActiveState': ('s', 'active'), 'MainPID': ('u', case['mainPid']), 'ControlGroup': ('s', cg),
         'NeedDaemonReload': ('b', case.get('needReload', False)),
         'ExecStartEx': ('a(sasasttttuii)', case['execStartEx'])}
def run(argv, *a, **k):
    if argv and argv[0] == '/usr/bin/busctl':
        if 'GetUnit' in argv: out = {'type': 'o', 'data': [OBJ]}
        else:
            t, v = props[argv[-1]]; out = {'type': t, 'data': v}
        return subprocess.CompletedProcess(argv, 0, json.dumps(out), '')
    return real_run(argv, *a, **k)
subprocess.run = run
exec(compile(code, 'budget_step', 'exec'), {'__name__': '__main__'})
print('BUDGET_STEP_PASSED')

import hashlib, json, os, pathlib, pwd, socket, stat, subprocess
assert os.getuid() > 0 and os.getgid() > 0
assert pwd.getpwuid(os.getuid()).pw_name == 'jcvp3ci'
def bus(*args):
    result = subprocess.run(['/usr/bin/busctl', '--address=unix:path=/run/dbus/system_bus_socket', '--json=short', *args],
                            capture_output=True, text=True, timeout=10)
    if result.returncode:
        print(json.dumps({'status': 'NATIVE_READ_FAILED', 'argv': result.args,
                          'exit': result.returncode, 'stderr': result.stderr[:1000]}))
        raise SystemExit(result.returncode)
    return json.loads(result.stdout)
unit = 'jcv-p3-ci-runner.service'
found = bus('call', 'org.freedesktop.systemd1', '/org/freedesktop/systemd1',
            'org.freedesktop.systemd1.Manager', 'GetUnit', 's', unit)
assert found['type'] == 'o' and len(found['data']) == 1
object_path = found['data'][0]
def prop(interface, name, signature):
    value = bus('get-property', 'org.freedesktop.systemd1', object_path,
                'org.freedesktop.systemd1.' + interface, name)
    assert value['type'] == signature
    return value['data']
runtime = prop('Service', 'RuntimeMaxUSec', 't')
fragment = prop('Unit', 'FragmentPath', 's')
dropins = prop('Unit', 'DropInPaths', 'as')
active = prop('Unit', 'ActiveState', 's')
main_pid = prop('Service', 'MainPID', 'u')
cgroup = prop('Service', 'ControlGroup', 's')
self_groups = [line.split(':', 2)[2] for line in pathlib.Path('/proc/self/cgroup').read_text().splitlines()
               if line.startswith('0::')]
print(json.dumps({'schema': 'p3-runner-budget-readback/v1', 'unit': unit,
                  'RuntimeMaxUSec': runtime, 'FragmentPath': fragment, 'DropInPaths': dropins,
                  'ActiveState': active, 'MainPID': main_pid, 'ControlGroup': cgroup,
                  'selfCgroups': self_groups}))
assert type(runtime) is int and runtime == 50 * 60 * 1000000
assert type(fragment) is str and fragment and type(dropins) is list
assert active == 'active' and type(main_pid) is int and main_pid > 0
assert type(cgroup) is str and cgroup.startswith('/') and len(self_groups) == 1
assert self_groups[0] == cgroup or self_groups[0].startswith(cgroup + '/')
rows = []
for name in [fragment, *dropins]:
    path = pathlib.Path(name)
    assert path.is_absolute() and str(path) == os.path.normpath(name)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    try:
        before = os.fstat(fd)
        assert stat.S_ISREG(before.st_mode) and before.st_uid == 0 and not before.st_mode & 0o022
        raw = os.read(fd, 1048577)
        assert len(raw) == before.st_size <= 1048576
        signature = lambda row: (row.st_dev, row.st_ino, row.st_mode, row.st_uid, row.st_gid,
                                 row.st_size, row.st_mtime_ns, row.st_ctime_ns)
        assert signature(before) == signature(os.fstat(fd)) == signature(path.lstat())
        rows.append({'path': name, 'sha256': hashlib.sha256(raw).hexdigest(),
                     'mode': stat.S_IMODE(before.st_mode), 'uid': before.st_uid,
                     'dev': before.st_dev, 'ino': before.st_ino})
    finally:
        os.close(fd)
print(json.dumps({'schema': 'p3-runner-budget-witness/v1', 'hostname': socket.getfqdn(),
                  'uid': os.getuid(), 'gid': os.getgid(), 'unit': unit,
                  'RuntimeMaxUSec': runtime, 'FragmentPath': fragment,
                  'DropInPaths': dropins, 'ActiveState': active, 'MainPID': main_pid,
                  'ControlGroup': cgroup, 'selfCgroup': self_groups[0], 'files': rows}))
# Real credential drop (unit ExecStart=!/usr/bin/setpriv ...): fail fast before any suite.
import re
account = pwd.getpwnam('jcvp3ci')
uid, gid = account.pw_uid, account.pw_gid
assert type(uid) is int and type(gid) is int and uid > 0 and gid > 0
def proc_status(pid):
    rows = {}
    for line in pathlib.Path('/proc/%s/status' % pid).read_text().splitlines():
        key, sep, value = line.partition(':')
        if sep and key in ('Uid', 'Gid', 'Groups', 'CapInh', 'CapPrm', 'CapEff', 'CapBnd', 'CapAmb', 'NoNewPrivs'):
            assert key not in rows
            rows[key] = value.split()
    assert set(rows) == {'Uid', 'Gid', 'Groups', 'CapInh', 'CapPrm', 'CapEff', 'CapBnd', 'CapAmb', 'NoNewPrivs'}
    assert all(re.fullmatch(r'[0-9]+', x) for k in ('Uid', 'Gid', 'Groups') for x in rows[k])
    assert len(rows['Uid']) == 4 and len(rows['Gid']) == 4 and rows['NoNewPrivs'] in (['0'], ['1'])
    caps = {k: rows[k][0] for k in ('CapInh', 'CapPrm', 'CapEff', 'CapBnd', 'CapAmb')
            if len(rows[k]) == 1 and re.fullmatch(r'[0-9a-f]{16}', rows[k][0])}
    assert len(caps) == 5
    return {'uid': [int(x) for x in rows['Uid']], 'gid': [int(x) for x in rows['Gid']],
            'groups': [int(x) for x in rows['Groups']], 'caps': caps, 'noNewPrivs': int(rows['NoNewPrivs'][0])}
own = proc_status('self')
main = proc_status(main_pid)
real = {'uid': os.getuid(), 'euid': os.geteuid(), 'gid': os.getgid(), 'egid': os.getegid(), 'groups': os.getgroups()}
need_reload = prop('Unit', 'NeedDaemonReload', 'b')
exec_start = prop('Service', 'ExecStartEx', 'a(sasasttttuii)')
def first_line(argv):
    result = subprocess.run(argv, capture_output=True, text=True, timeout=10, env={'PATH': '/usr/bin:/bin', 'LC_ALL': 'C'})
    assert result.returncode == 0
    return (result.stdout.splitlines() or [''])[0][:200]
systemd_version = first_line(['/usr/bin/systemctl', '--version'])
setpriv_version = first_line(['/usr/bin/setpriv', '--version'])
assert re.fullmatch(r'systemd [0-9]+ \([^()]+\)', systemd_version)
assert re.fullmatch(r'setpriv from util-linux [0-9]+\.[0-9]+(\.[0-9]+)?', setpriv_version)
trusted = []
for name in ('/usr', '/usr/bin', '/usr/bin/setpriv'):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    try:
        row = os.fstat(fd)
        assert row.st_uid == 0 and not row.st_mode & 0o022
        assert stat.S_ISDIR(row.st_mode) if name != '/usr/bin/setpriv' else stat.S_ISREG(row.st_mode)
        digest = hashlib.sha256(os.read(fd, 16777217)).hexdigest() if stat.S_ISREG(row.st_mode) else None
        assert digest is None or row.st_size <= 16777216
        trusted.append({'path': name, 'mode': stat.S_IMODE(row.st_mode), 'uid': row.st_uid, 'sha256': digest})
    finally:
        os.close(fd)
fd = os.open('scripts/ci/jcv-p3-ci-runner.service', os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
try:
    assert stat.S_ISREG(os.fstat(fd).st_mode)
    checked_out = hashlib.sha256(os.read(fd, 1048577)).hexdigest()
finally:
    os.close(fd)
print(json.dumps({'schema': 'p3-runner-identity-witness/v1', 'account': {'uid': uid, 'gid': gid},
                  'self': own, 'mainPid': main_pid, 'main': main, 'process': real,
                  'NeedDaemonReload': need_reload, 'ExecStartEx': exec_start,
                  'systemd': systemd_version, 'setpriv': setpriv_version, 'trusted': trusted,
                  'fragmentSha256': rows[0]['sha256'], 'checkedOutUnitSha256': checked_out}))
for facts in (own, main):
    assert facts['uid'] == [uid] * 4 and facts['gid'] == [gid] * 4 and facts['groups'] == []
    assert facts['caps'] == {k: '0' * 16 for k in ('CapInh', 'CapPrm', 'CapEff', 'CapBnd', 'CapAmb')}
    assert facts['noNewPrivs'] == 1
assert real == {'uid': uid, 'euid': uid, 'gid': gid, 'egid': gid, 'groups': []}
assert need_reload is False
assert rows[0]['path'] == fragment and rows[0]['sha256'] == checked_out
setpriv_argv = ['/usr/bin/setpriv', '--reuid=jcvp3ci', '--regid=jcvp3ci', '--clear-groups', '--inh-caps=-all',
                '--ambient-caps=-all', '--bounding-set=-all', '--no-new-privs', '--',
                '/opt/jcv-p3-ci/runner/bin/Runner.Listener', 'run', '--once']
assert type(exec_start) is list and len(exec_start) == 1
command = exec_start[0]
assert type(command) is list and len(command) == 10
assert command[0] == '/usr/bin/setpriv' and command[1] == setpriv_argv and command[2] == ['no-setuid']
assert all(type(x) is int for x in command[3:]) and command[7] == main_pid and command[5] == 0

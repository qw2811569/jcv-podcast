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
cgroup = prop('Unit', 'ControlGroup', 's')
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

"""Private development UUID experiment; never full NativeSession acceptance."""
import ctypes
import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import pwd
import subprocess
import sys
import time
import uuid

HERE = Path(__file__).resolve().parent
SOURCE = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022/scripts/friday-operator/native_systemd.py')
spec = importlib.util.spec_from_file_location('private_v2_native_source', SOURCE)
m = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = m
spec.loader.exec_module(m)
assert os.getuid() == 1001 and os.getgid() == 1002 and os.getgroups() == []
os.environ.update(XDG_RUNTIME_DIR='/run/user/1001', DBUS_SESSION_BUS_ADDRESS='unix:path=/run/user/1001/bus', LANG='C.UTF-8', LC_ALL='C')
stem = 'jcv-podcast-r2-native-' + uuid.uuid4().hex
unit, service = stem + '.timer', stem + '.service'
missing_service = 'jcv-podcast-r2-native-' + uuid.uuid4().hex + '.service'
directory = Path(pwd.getpwuid(os.getuid()).pw_dir) / '.config/systemd/user'
link = directory / 'timers.target.wants' / unit
record = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'tier': 'PRIVATE_DEVELOPMENT_UUID_NATIVE_METHOD_EXPERIMENT',
          'formal': False, 'nativeSessionAcceptance': False,
          'sourceSha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
          'unit': unit, 'service': service, 'missingService': missing_service,
          'calls': [], 'events': [], 'snapshots': {}}
bus = m._ObserverBus(8)
owned = {}
held = False
stage = 'initial'


def call(member, signature=None, *args):
    record['calls'].append({'stage': stage, 'method': member, 'args': list(args)})
    reply = bus._call(member, signature, *args)
    bus.lib.sd_bus_message_unref(reply)


def settle(seconds=0.15):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        bus.process(deadline - time.monotonic())
    bus.drain()


def snapshot(label):
    path = bus.get_unit(unit)
    row = {'objectPath': path}
    if path is not None:
        for key in ('LoadState', 'ActiveState', 'SubState', 'FragmentPath', 'UnitFileState'):
            row[key] = bus.get_property(path, 'org.freedesktop.systemd1.Unit', key, 's')
        row['Refs'] = bus.get_property(path, 'org.freedesktop.systemd1.Unit', 'Refs', 'as')
        row['NextElapseUSecRealtime'] = bus.get_property(path, 'org.freedesktop.systemd1.Timer', 'NextElapseUSecRealtime', 't')
    record['snapshots'][label] = row
    return row


def create(name, raw):
    path = directory / name
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        assert os.write(fd, raw) == len(raw)
        os.fsync(fd)
        st = os.fstat(fd)
        owned[path] = (st.st_dev, st.st_ino, hashlib.sha256(raw).hexdigest())
    finally:
        os.close(fd)


def remove(path):
    st = os.lstat(path)
    if path == link:
        assert (st.st_dev, st.st_ino, os.readlink(path)) == owned[path]
    else:
        assert (st.st_dev, st.st_ino, hashlib.sha256(path.read_bytes()).hexdigest()) == owned[path]
    path.unlink()
    del owned[path]


def original_show(name):
    argv = ['/usr/bin/systemctl', '--user', 'show', name, *[x for k in m.PROPS for x in ('-p', k)]]
    p = subprocess.run(argv, capture_output=True, text=True, timeout=10)
    return {'argv': argv, 'exit': p.returncode, 'stdout': p.stdout, 'stderr': p.stderr,
            'properties': dict(line.split('=', 1) for line in p.stdout.splitlines() if '=' in line)}


try:
    record['systemdVersion'] = subprocess.check_output(['/usr/bin/systemctl', '--version'], text=True).splitlines()[0]
    record['managerEpoch'] = bus.manager_owner()
    for fn in ('sd_bus_message_get_sender', 'sd_bus_message_get_path'):
        f = getattr(bus.lib, fn)
        f.argtypes = [ctypes.c_void_p]
        f.restype = ctypes.c_char_p
    bus.lib.sd_bus_get_unique_name.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_char_p)]
    bus.lib.sd_bus_get_unique_name.restype = ctypes.c_int
    sender = ctypes.c_char_p()
    assert bus.lib.sd_bus_get_unique_name(bus.bus, ctypes.byref(sender)) >= 0
    record['uniqueSender'] = sender.value.decode()
    bus.lib.sd_bus_get_fd.argtypes = [ctypes.c_void_p]
    bus.lib.sd_bus_get_fd.restype = ctypes.c_int
    fd = bus.lib.sd_bus_get_fd(bus.bus)
    st = os.fstat(fd)
    record['originalBus'] = {'fd': fd, 'dev': st.st_dev, 'ino': st.st_ino}

    def removed(message, _userdata, _error):
        name, path = ctypes.c_char_p(), ctypes.c_char_p()
        rc = bus.lib.sd_bus_message_read(message, b'so', ctypes.byref(name), ctypes.byref(path))
        if rc <= 0:
            return -74
        if name.value.decode() == unit:
            record['events'].append({'stage': stage, 'member': 'UnitRemoved',
                'sender': bus.lib.sd_bus_message_get_sender(message).decode(),
                'headerPath': bus.lib.sd_bus_message_get_path(message).decode(),
                'name': name.value.decode(), 'objectPath': path.value.decode()})
        return 0

    cb = bus._handler_type(removed)
    bus.callbacks.append(cb)
    slot = ctypes.c_void_p()
    rule = ("type='signal',sender='%s',path='/org/freedesktop/systemd1',interface='org.freedesktop.systemd1.Manager',member='UnitRemoved'" % record['managerEpoch']).encode()
    assert bus.lib.sd_bus_add_match(bus.bus, ctypes.byref(slot), rule, cb, None) >= 0
    bus.slots.append(slot)
    bus.manager_subscribe()
    assert bus.get_unit(unit) is None

    stage = 'original-missing-service-reader'
    record['originalMissingService'] = original_show(missing_service)
    stage = 'create-private-files'
    create(service, b'[Unit]\nDescription=Private R2 v2 probe\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n')
    create(unit, ('[Unit]\nDescription=Private R2 v2 probe\n[Timer]\nUnit=' + service + '\nOnCalendar=2099-01-01 00:00:00\n[Install]\nWantedBy=timers.target\n').encode())
    assert bus.get_unit(unit) is None
    stage = 'single-ref-load-and-hold'
    call('RefUnit', 's', unit)
    held = True
    before = snapshot('afterRef')
    assert before['LoadState'] == 'loaded' and record['uniqueSender'] in before['Refs']
    assert link.parent.is_dir()
    os.symlink(str(directory / unit), link)
    st = os.lstat(link)
    owned[link] = (st.st_dev, st.st_ino, os.readlink(link))
    stage = 'install-reload'
    call('Reload')
    settle()
    stage = 'private-timer-start'
    call('StartUnit', 'ss', unit, 'fail')
    settle()
    active = snapshot('active')
    assert active['ActiveState'] == 'active' and active['NextElapseUSecRealtime'] > 0
    record['originalActiveTimer'] = original_show(unit)
    record['nonzeroTimestampExact'] = m._timestamp(active['NextElapseUSecRealtime']) == record['originalActiveTimer']['properties']['NextElapseUSecRealtime']
    stage = 'private-timer-quiesce'
    call('StopUnit', 'ss', unit, 'fail')
    settle()
    assert snapshot('quiesced')['ActiveState'] == 'inactive'
    stage = 'file-CAS-absent-with-held-ref'
    for path in tuple(owned):
        remove(path)
    cached = snapshot('filesAbsentBeforeReload')
    record['cachedFragmentAfterAbsent'] = cached['LoadState'] == 'loaded' and cached['FragmentPath'] == str(directory / unit)
    stage = 'restore-reload-while-held'
    call('Reload')
    settle()
    stub = snapshot('afterRestoreReload')
    record['heldStubAfterReload'] = stub['LoadState'] == 'not-found' and stub['FragmentPath'] == '' and record['uniqueSender'] in stub['Refs']
    stage = 'single-own-unref'
    call('UnrefUnit', 's', unit)
    held = False
    settle(0.5)
    absent = [bus.get_unit(unit), bus.get_unit(unit)]
    record['twoNoSuchUnit'] = absent == [None, None]
    record['exactUnitRemoved'] = any(e['stage'] == stage and e['sender'] == record['managerEpoch'] and e['headerPath'] == '/org/freedesktop/systemd1' and e['objectPath'] == before['objectPath'] for e in record['events'])
    record['sameManagerEpoch'] = bus.manager_owner() == record['managerEpoch']
    record['success'] = all(record[k] for k in ('cachedFragmentAfterAbsent', 'heldStubAfterReload', 'twoNoSuchUnit', 'exactUnitRemoved', 'sameManagerEpoch', 'nonzeroTimestampExact'))
except BaseException as exc:
    record['success'] = False
    record['error'] = {'type': type(exc).__name__, 'reason': str(exc), 'stage': stage}
finally:
    stage = 'cleanup'
    try:
        path = bus.get_unit(unit)
        if path is not None and bus.get_property(path, 'org.freedesktop.systemd1.Unit', 'ActiveState', 's') == 'active':
            call('StopUnit', 'ss', unit, 'fail')
            settle()
        for path in tuple(owned):
            remove(path)
        if held:
            call('UnrefUnit', 's', unit)
            held = False
        settle(0.3)
        record['cleanupBeforeClose'] = {name: bus.get_unit(name) for name in (unit, service, missing_service)}
    except BaseException as exc:
        record['cleanupError'] = {'type': type(exc).__name__, 'reason': str(exc)}
    bus.close()
    record['filesAbsent'] = not owned and all(not os.path.lexists(directory / name) for name in (unit, service)) and not os.path.lexists(link)
    record['sourceStable'] = record['sourceSha256'] == hashlib.sha256(SOURCE.read_bytes()).hexdigest()
    (HERE / 'private-v2-native-probe.json').write_text(json.dumps(record, indent=2) + '\n')
print(json.dumps({k: v for k, v in record.items() if k not in ('calls', 'snapshots', 'originalActiveTimer', 'originalMissingService')}))
raise SystemExit(0 if record.get('success') and record['filesAbsent'] and record['sourceStable'] else 1)

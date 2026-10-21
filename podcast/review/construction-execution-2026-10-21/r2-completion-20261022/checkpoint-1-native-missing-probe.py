"""Sealed single-Ref/GC component probe on an exact private UUID only."""
from pathlib import Path
import hashlib
import importlib.util
import json
import os
import pwd
import subprocess
import time
import uuid

out = Path(__file__).resolve().parent
source = out / 'claude-checkpoint-1/native_systemd.py'
spec = importlib.util.spec_from_file_location('checkpoint_missing_native', source)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
m._VERIFIED_BUNDLE = {'native_systemd.py': source.read_bytes()}
who = pwd.getpwnam('chenkuichen')
owner = {'name': who.pw_name, 'uid': who.pw_uid, 'gid': who.pw_gid}
assert os.geteuid() == 0 and (who.pw_uid, who.pw_gid) == (1001, 1002)
unit = 'jcv-private-load-' + uuid.uuid4().hex + '.timer'
service = unit[:-6] + '.service'
directory = Path(who.pw_dir) / '.config/systemd/user'
record = {'tier': 'PRIVATE_UUID_SEALED_REFERENCE_COMPONENT_NOT_NATIVESESSION',
          'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
          'unit': unit, 'service': service, 'formal': False, 'operations': []}
owned = {}
holder = None
stage = 'initial'


def command(argv):
    return subprocess.run(['setpriv', '--reuid=1001', '--regid=1002', '--clear-groups',
        '/usr/bin/env', 'XDG_RUNTIME_DIR=/run/user/1001',
        'DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1001/bus', *argv],
        capture_output=True, text=True, timeout=10)


def getunit(name):
    result = command(['/usr/bin/busctl', '--address=unix:path=/run/user/1001/bus',
        'call', 'org.freedesktop.systemd1', '/org/freedesktop/systemd1',
        'org.freedesktop.systemd1.Manager', 'GetUnit', 's', name])
    return {'exit': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr}


def create(name, raw):
    path = directory / name
    fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        os.fchown(fd, who.pw_uid, who.pw_gid)
        assert os.write(fd, raw) == len(raw)
        os.fsync(fd)
        st = os.fstat(fd)
        owned[path] = (st.st_dev, st.st_ino, hashlib.sha256(raw).hexdigest())
    finally:
        os.close(fd)


def unlink(path):
    st = path.lstat()
    assert (st.st_dev, st.st_ino, hashlib.sha256(path.read_bytes()).hexdigest()) == owned[path]
    path.unlink()
    del owned[path]


try:
    assert getunit(unit)['exit'] != 0
    create(service, b'[Unit]\nDescription=Private sealed reference probe\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n')
    text = '[Unit]\nDescription=Private sealed reference probe\n[Timer]\nOnActiveSec=1h\nUnit=' + service + '\n[Install]\nWantedBy=timers.target\n'
    create(unit, text.encode())
    record['beforeRefGetUnit'] = getunit(unit)
    assert record['beforeRefGetUnit']['exit'] != 0
    inventory = m._manager_inventory(str(directory))
    policy = {'unit_install_dir': str(directory), 'unit_file': {'row': inventory[unit], 'text': text}, 'file_state': inventory}
    stage = 'single-sealed-missing-ref'
    holder = m.run_unit_reference(owner, who.pw_dir, unit, dict(m._MISSING_TIMER),
        deadline_monotonic=time.monotonic()+8, timeout_sec=5, policy=policy)
    record['operations'].append(holder.proof)
    expected = holder.proof['properties']
    record['operations'].append(holder.check(expected))
    stage = 'start-current-sealed-read'
    proof = m.run_timer_job(owner, who.pw_dir, 'StartUnit', unit, expected,
        timeout_sec=5, deadline_monotonic=time.monotonic()+8)
    record['operations'].append(proof)
    active = m.project_timer_activation(expected, proof, unit=unit, operation='StartUnit', source_sha256=record['sourceSha256'])
    record['operations'].append(holder.check(active))
    stage = 'stop-current-sealed-read'
    proof = m.run_timer_job(owner, who.pw_dir, 'StopUnit', unit, active,
        timeout_sec=5, deadline_monotonic=time.monotonic()+8)
    record['operations'].append(proof)
    stopped = m.project_timer_activation(active, proof, unit=unit, operation='StopUnit', source_sha256=record['sourceSha256'])
    record['operations'].append(holder.check(stopped))
    stage = 'file-only-absent-no-reload'
    for path in tuple(owned):
        unlink(path)
    record['operations'].append(holder.check(stopped))
    stage = 'single-sealed-gc-unref'
    record['operations'].append(holder.close(deadline_monotonic=time.monotonic()+8, expected=stopped, gc=True))
    holder = None
    record['success'] = True
except BaseException as exc:
    record.update(success=False, error={'type': type(exc).__name__, 'reason': str(exc), 'stage': stage})
finally:
    cleanup = command(['/usr/bin/systemctl', '--user', 'stop', unit, service])
    record['cleanupStopExit'] = cleanup.returncode
    for path in tuple(owned):
        unlink(path)
    if holder is not None:
        # Fixture-only end: do not retry an ambiguous Unref, nor claim release.
        holder._channel.close()
        try:
            holder._proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            m._kill_manager_group(holder._proc)
        os.close(holder._source_fd)
        record['fixtureAbandonedOwnConnectionWithoutReleaseClaim'] = True
    record['cleanup'] = {name: getunit(name) for name in (unit, service)}
    record['filesAbsent'] = not owned
    record['sourceStable'] = record['sourceSha256'] == hashlib.sha256(source.read_bytes()).hexdigest()
    (out / 'checkpoint-1-native-missing.json').write_text(json.dumps(record, indent=2) + '\n')
print(json.dumps(record))
raise SystemExit(0 if record.get('success') else 1)

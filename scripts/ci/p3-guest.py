#!/usr/bin/python3
"""P3 root supervisor: fixed operations, isolated scratch, no arbitrary commands."""
import datetime
import importlib.util
import hashlib
import json
import os
import pathlib
import pwd
import select
import shutil
import subprocess
import termios
import time

BASE = pathlib.Path('/opt/jcv-p3-ci')
STATE = pathlib.Path('/var/lib/jcv-p3-ci')
SLOTS = ('1', '2')
SLOT_ERRORS = {}
SLOT_PEAK_BYTES = 2148188160
SLICE_MAX_BYTES = 6 * 1024**3
RESERVE_BYTES = 512 * 1024**2
SCRATCH = pathlib.Path('/srv/jcv-p3-ci/slots')
ACCOUNT = pwd.getpwnam('jcvp3ci')
CONTROL_SHA = hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest()
VERSION = '2.338.0'
COMMIT = '197ca027b90de199464dee3bb9ff198a1db60967'


def call(args, **kwargs):
    return subprocess.run(args, capture_output=True, text=True, timeout=kwargs.pop('timeout', 20), **kwargs)


def slot_paths(slot):
    if slot not in SLOTS:
        raise RuntimeError('invalid P3 slot')
    return (SCRATCH / slot / 'job', SCRATCH / slot / 'job' / 'runner',
            STATE / 'slots' / slot, f'jcv-p3-ci-runner@{slot}.service')


def active(slot):
    service = slot_paths(slot)[3]
    result = call(['systemctl', 'show', service, '-p', 'ActiveState', '--value'])
    state = result.stdout.strip()
    if result.returncode or state not in ('active', 'activating', 'deactivating', 'reloading', 'inactive', 'failed'):
        raise RuntimeError('P3 unit state unavailable')
    return state not in ('inactive', 'failed')


def resources():
    units = ['jcv-ci-runner.service', 'jcv-p2-ci-runner.service', 'jcv-p4-ci-runner.service', 'jcvextras.slice']
    units += [slot_paths(slot)[3] for slot in SLOTS]
    fields = ['ActiveState', 'MainPID', 'ControlGroup', 'CPUUsageNSec', 'MemoryCurrent', 'MemoryPeak', 'MemoryMax', 'AllowedCPUs', 'EffectiveCPUs', 'CPUWeight', 'CPUQuotaPerSecUSec']
    result = {}
    for unit in units:
        row = call(['systemctl', 'show', unit] + [arg for key in fields for arg in ['-p', key]])
        result[unit] = dict(line.split('=', 1) for line in row.stdout.splitlines() if '=' in line)
    result['meminfo'] = {line.split(':')[0]: line.split(':')[1].strip() for line in pathlib.Path('/proc/meminfo').read_text().splitlines() if line.split(':')[0] in ['MemTotal', 'MemAvailable', 'SwapTotal', 'SwapFree']}
    result['cpuTicks'] = pathlib.Path('/proc/stat').read_text().splitlines()[0]
    return result


def slot_snapshot(slot):
    job, runner, state, service = slot_paths(slot)
    if slot in SLOT_ERRORS:
        return {'slot': slot, 'active': True, 'error': SLOT_ERRORS[slot], 'recentReceipts': []}
    recent = state / 'receipts.jsonl'
    rows = recent.read_text().splitlines()[-8:] if recent.exists() else []
    return {'slot': slot, 'active': active(slot),
            'recentReceipts': [json.loads(row) for row in rows]}


def snapshot():
    fs = os.statvfs(STATE)
    slots = {slot: slot_snapshot(slot) for slot in SLOTS}
    return {'at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d(%a) %H:%M:%S UTC'),
            'active': any(row['active'] for row in slots.values()), 'slots': slots, 'slotIds': list(SLOTS),
            'slotErrors': SLOT_ERRORS.copy(),
            'freeBytes': fs.f_bavail * fs.f_frsize, 'controlSha256': CONTROL_SHA,
            'runnerVersion': VERSION, 'runnerCommit': COMMIT,
            'registerWrapperSha256': hashlib.sha256((BASE / 'p3-register.sh').read_bytes()).hexdigest(),
            'unitSha256': hashlib.sha256((BASE / 'jcv-p3-ci-runner@.service').read_bytes()).hexdigest(),
            'resources': resources()}


def receipt(slot, event, **fields):
    state = slot_paths(slot)[2]
    with (state / 'receipts.jsonl').open('a') as stream:
        stream.write(json.dumps({'at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d(%a) %H:%M:%S UTC'),
                                 'slot': slot, 'event': event, **fields}) + '\n')


def validate_slot_ownership(slot):
    JOB, RUNNER, state, SERVICE = slot_paths(slot)
    for parent in (JOB.parent, BASE / 'slots' / slot, state):
        if parent.is_symlink() or parent.stat().st_uid != 0:
            raise RuntimeError('slot ownership differs')
    if JOB.is_symlink() or (JOB.exists() and JOB.stat().st_uid != 0):
        raise RuntimeError('scratch ownership differs')


def clean(slot):
    JOB, RUNNER, state, SERVICE = slot_paths(slot)
    validate_slot_ownership(slot)
    result = call(['systemctl', 'stop', SERVICE], timeout=40)
    pid = call(['systemctl', 'show', SERVICE, '-p', 'MainPID', '--value']).stdout.strip()
    group = call(['systemctl', 'show', SERVICE, '-p', 'ControlGroup', '--value'])
    cg = group.stdout.strip()
    cgfile = pathlib.Path('/sys/fs/cgroup' + cg) / 'cgroup.procs' if cg else None
    if result.returncode or group.returncode or active(slot) or pid != '0' or (cgfile and (not cgfile.exists() or cgfile.read_text().strip())):
        raise RuntimeError('cleanup lease absent')
    if JOB.exists():
        shutil.rmtree(JOB)
    JOB.mkdir(mode=0o750)
    os.chown(JOB, 0, ACCOUNT.pw_gid)
    for name in ('work', 'home', 'diag', 'tmp', 'toolcache', 'browsers'):
        part = JOB / name
        part.mkdir(mode=0o700)
        os.chown(part, ACCOUNT.pw_uid, ACCOUNT.pw_gid)
    # Retire state from the earlier slot layout too; never read its contents.
    package = BASE / 'slots' / slot / 'runner'
    names = ('.runner', '.credentials', '.credentials_rsaparams', '.env', '.path')
    for name in names:
        (package / name).unlink(missing_ok=True)
    receipt(slot, 'cleanup-after', mainPid=pid, credentialsRemoved=not RUNNER.exists() and all(not (package / name).exists() for name in names), scratchEmpty=all(not any((JOB / x).iterdir()) for x in ('work', 'home', 'diag', 'tmp', 'toolcache', 'browsers')))


def prepare_runner(slot):
    """Fresh config root, immutable package inodes; called only after clean().

    Symlinking credentials out of /opt cannot fix unlink of the read-only link.
    Runner derives its config root from its executable, not its working directory.
    Hardlinks avoid copying binaries each job; EXDEV fails before registration.
    No root process reuses job-owned files on the next registration.
    """
    JOB, RUNNER, state, SERVICE = slot_paths(slot)
    package = BASE / 'slots' / slot / 'runner'
    def copy_file(source, target):
        # Configure may regenerate top-level scripts, e.g. svc.sh. Never share
        # those inodes with the immutable package, even while running as root.
        if pathlib.Path(source).relative_to(package).parts[0] in ('bin', 'externals'):
            return os.link(source, target)
        return shutil.copy2(source, target)
    shutil.copytree(package, RUNNER, copy_function=copy_file, symlinks=True,
                    ignore=shutil.ignore_patterns('.runner*', '.credentials*', '.env', '.path'))
    RUNNER.chmod(0o700)
    os.chown(RUNNER, ACCOUNT.pw_uid, ACCOUNT.pw_gid)


def slice_memory_current(resources):
    """Unknown counters defer admission; only an inactive, unset slice is zero.

    Kept identical in guest and wake: they execute on separate hosts without
    importing each other's privileged module or adding a deployment dependency.
    """
    row = resources.get('jcvextras.slice', {})
    value = row.get('MemoryCurrent')
    if row.get('ActiveState') == 'inactive' and value == '[not set]':
        return 0
    if isinstance(value, str) and value.isascii() and value.isdecimal():
        return int(value)
    return None


def register(token, slot):
    JOB, RUNNER, state, SERVICE = slot_paths(slot)
    if active(slot):
        raise RuntimeError('P3 runner already active')
    if not isinstance(token, str) or not 10 < len(token) < 256 or not token.isalnum():
        raise RuntimeError('invalid registration input')
    clean(slot)
    status = snapshot()
    if status['freeBytes'] < 30 * 1024**3:
        raise RuntimeError('low-water; 30GiB required')
    memory = slice_memory_current(status['resources'])
    if memory is None:
        return 'headroom'
    busy = sum(row['active'] for row in status['slots'].values())
    used = max(memory, busy * SLOT_PEAK_BYTES)
    if memory < 0 or used + SLOT_PEAK_BYTES + RESERVE_BYTES > SLICE_MAX_BYTES:
        return 'headroom'
    if status['active'] and any(status['resources'][unit]['ActiveState'] not in ('inactive', 'failed')
                                for unit in ('jcv-p2-ci-runner.service', 'jcv-p4-ci-runner.service')):
        return 'peer'
    prepare_runner(slot)
    # stdin -> config environment, never argv, file, log, or response.
    result = call(['/bin/bash', str(BASE / 'p3-register.sh'), slot], cwd=RUNNER, input=token + '\n', timeout=120)
    if result.returncode:
        raise RuntimeError('P3 registration failed rc=' + str(result.returncode))
    for path in (JOB / 'diag').iterdir():
        if path.is_file() and not path.is_symlink():
            os.chown(path, ACCOUNT.pw_uid, ACCOUNT.pw_gid)
    for name in ('.runner', '.credentials', '.credentials_rsaparams', '.env', '.path'):
        path = RUNNER / name
        if path.exists():
            os.chown(path, 0, ACCOUNT.pw_gid)
            path.chmod(0o640)
    if call(['systemctl', 'start', SERVICE]).returncode or not active(slot):
        raise RuntimeError('P3 service start failed')
    receipt(slot, 'registered', name='jcv-ci-1-p3-' + slot, labels=['self-hosted', 'jcv-ci-1', 'jcv-podcast'])


def audit(slot):
    JOB, RUNNER, state, SERVICE = slot_paths(slot)
    if active(slot):
        raise RuntimeError('audit requires inactive P3 lease')
    # Use the actual service sandbox, including mount/proc isolation.
    probe = '''
import pathlib,json,socket,os
checks={}
for path in ['/srv/jcv-ci/job', '/srv/jcv-ci/git-cache', '/opt/jcv-ci/runner', '/var/lib/jcv-ci', '/srv/jcv-p2-ci/job', '/var/lib/jcv-p2-ci', '/opt/jcv-p2-ci/runner', '/srv/jcv-p4-ci/job', '/var/lib/jcv-p4-ci', '/opt/jcv-p4-ci/runner', '/home', '/run/user', '/dev/mqueue']:
    try:list(pathlib.Path(path).iterdir());checks[path]=False
    except (PermissionError,FileNotFoundError):checks[path]=True
for host,port in [('169.254.169.254',80),('10.42.0.2',80),('10.43.0.2',8443),('10.140.0.2',80)]:
    try:socket.create_connection((host,port),timeout=2).close();checks[host]=False
    except OSError:checks[host]=True
p=pathlib.Path('/srv/jcv-p3-ci/job/work/audit-probe');p.write_text('probe');checks['ownScratchWritable']=p.read_text()=='probe'
checks['freshShmMount']=not pathlib.Path('/dev/shm/p3-job-isolation-probe').exists()
pathlib.Path('/dev/shm/p3-job-isolation-probe').write_text('probe')
try:socket.socket(socket.AF_INET6,socket.SOCK_STREAM).close();checks['ipv6Denied']=False
except OSError:checks['ipv6Denied']=True
checks['noP1CacheEnvironment']='GIT_ALTERNATE_OBJECT_DIRECTORIES' not in os.environ
checks['noSecretsEnvironment']=not any(x in os.environ for x in ['GH_TOKEN','GITHUB_TOKEN','GOOGLE_APPLICATION_CREDENTIALS'])
print(json.dumps(checks));raise SystemExit(0 if all(checks.values()) else 2)
'''
    probe = probe.replace('/srv/jcv-p3-ci/job', str(JOB))
    siblings = [str(path) for other in SLOTS if other != slot for path in slot_paths(other)[:2]]
    probe = probe.replace("'/home',", ','.join(repr(path) for path in siblings) + ",'/home',")
    # Read the runner's actual sandbox properties; audit must not drift from the unit.
    properties = {'User', 'Group', 'WorkingDirectory', 'NoNewPrivileges', 'ProtectSystem', 'ProtectHome', 'PrivateTmp',
                  'PrivateDevices', 'PrivateIPC', 'TemporaryFileSystem', 'ProtectProc', 'ProcSubset',
                  'RestrictAddressFamilies', 'InaccessiblePaths', 'ReadWritePaths', 'UMask',
                  'ProtectKernelTunables', 'SystemCallFilter', 'BindPaths', 'BindReadOnlyPaths', 'MemoryHigh', 'MemoryMax', 'AllowedCPUs', 'TasksMax', 'UnsetEnvironment', 'Slice', 'CPUQuota', 'CPUWeight'}
    args = ['systemd-run', '--quiet', '--wait', '--collect', '--pipe', '--unit=jcv-p3-ci-audit-' + slot]
    for line in (BASE / 'jcv-p3-ci-runner@.service').read_text().splitlines():
        line = line.replace('%i', slot)
        key, separator, value = line.partition('=')
        if separator and key in properties:
            args.append('--property=' + line)
        elif separator and key == 'Environment':
            args.append('--setenv=' + value)
    args += ['/usr/bin/python3', '-I', '-c', probe]
    result = call(args, timeout=45)
    if result.returncode:
        raise RuntimeError('P3 sandbox audit failed')
    checks = json.loads(result.stdout)
    checks['shmDidNotEscapeToHost'] = not pathlib.Path('/dev/shm/p3-job-isolation-probe').exists()
    second = args.copy()
    second[second.index('--unit=jcv-p3-ci-audit-' + slot)] = '--unit=jcv-p3-ci-audit-next-' + slot
    second[-1] = "import pathlib;raise SystemExit(2 if pathlib.Path('/dev/shm/p3-job-isolation-probe').exists() else 0)"
    checks['nextJobCannotSeePreviousShm'] = call(second, timeout=30).returncode == 0
    if not all(checks.values()):
        raise RuntimeError('P3 shared-memory audit failed')
    clean(slot)
    receipt(slot, 'sandbox-audit', checks=checks)
    return checks


def poll_slots(was_active):
    for slot in SLOTS:
        if slot in SLOT_ERRORS:
            continue
        try:
            now_active = active(slot)
            if was_active[slot] and not now_active:
                receipt(slot, 'runner-ended')
                clean(slot)
            fs = os.statvfs(STATE)
            if now_active and fs.f_bavail * fs.f_frsize < 15 * 1024**3:
                receipt(slot, 'low-water-stop')
                clean(slot)
                now_active = False
            was_active[slot] = now_active
        except Exception as error:
            # Keep the shared P2 transport alive. P3 status makes its controller
            # set the existing P3-only HOLD; recovery requires owner action.
            SLOT_ERRORS[slot] = type(error).__name__


def main():
    fd = os.open('/dev/ttyS3', os.O_RDWR | os.O_NOCTTY)
    attrs = termios.tcgetattr(fd)
    attrs[3] &= ~(termios.ECHO | termios.ECHONL)
    termios.tcsetattr(fd, termios.TCSANOW, attrs)
    echo_off = not (termios.tcgetattr(fd)[3] & (termios.ECHO | termios.ECHONL))
    if not echo_off:
        raise RuntimeError('serial echo remains enabled')
    p2 = None
    if pathlib.Path('/opt/jcv-p2-ci/p2-guest.py').exists():
        spec = importlib.util.spec_from_file_location('fixed_p2_guest', '/opt/jcv-p2-ci/p2-guest.py')
        p2 = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(p2)
        p2.clean()
        if p2.call([str(p2.RUNNER / 'bin/Runner.Listener'), '--version']).stdout.strip() != VERSION:
            raise RuntimeError('P2 runner version differs')
        if p2.call([str(p2.RUNNER / 'bin/Runner.Listener'), '--commit']).stdout.strip() != COMMIT:
            raise RuntimeError('P2 runner commit differs')
    p2_was_active = False
    # Installer requires a quiet legacy unit before changing the layout.
    legacy = call(['systemctl', 'show', 'jcv-p3-ci-runner.service', '-p', 'ActiveState', '--value'])
    if legacy.returncode or legacy.stdout.strip() not in ('inactive', 'failed'):
        raise RuntimeError('legacy P3 runner not quiet')
    for slot in SLOTS:
        try:
            clean(slot)
            runner = BASE / 'slots' / slot / 'runner'
            if call([str(runner / 'bin/Runner.Listener'), '--version']).stdout.strip() != VERSION:
                raise RuntimeError('P3 runner version differs')
            if call([str(runner / 'bin/Runner.Listener'), '--commit']).stdout.strip() != COMMIT:
                raise RuntimeError('P3 runner commit differs')
        except Exception as error:
            SLOT_ERRORS[slot] = type(error).__name__
    buffer = b''
    was_active = {slot: False for slot in SLOTS}
    while True:
        if p2 is not None:
            p2_active = p2.active()
            if p2_was_active and not p2_active:
                p2.receipt('runner-ended')
                p2.clean()
            if p2_active and p2.snapshot()['freeBytes'] < 15 * 1024**3:
                p2.receipt('low-water-stop')
                p2.clean()
                p2_active = False
            p2_was_active = p2_active
        poll_slots(was_active)
        # P1's existing supervisor owns VM idle30 poweroff and observes all Workers.
        if not select.select([fd], [], [], 5)[0]:
            continue
        buffer += os.read(fd, 4096)
        if len(buffer) > 8192:
            buffer = b''
        while b'\n' in buffer:
            raw, buffer = buffer.split(b'\n', 1)
            request = None
            try:
                request = json.loads(raw)
                lane = request.get('lane', 'p3')
                if lane not in ('p3', 'p2') or (lane == 'p2' and p2 is None):
                    raise RuntimeError('unsupported lane')
                target = p2 if lane == 'p2' else None
                if target is not None:
                    op = request.get('op')
                    checks = None
                    if op == 'register':
                        target.register(request.get('token'))
                        p2_was_active = True
                    elif op == 'audit':
                        checks = target.audit()
                    elif op != 'status':
                        raise RuntimeError('unsupported P2 operation')
                    response = {'ok': True, **target.snapshot(), 'transportSha256': CONTROL_SHA}
                    if checks is not None:
                        response['checks'] = checks
                    request = raw = None
                    os.write(fd, ('JCV_P2_RESPONSE=' + json.dumps(response) + '\n').encode())
                    continue
                op = request.get('op')
                checks = None
                deferred = None
                if op in ('register', 'audit') and SLOT_ERRORS:
                    raise RuntimeError('P3 slots require owner recovery')
                if op == 'register':
                    slot = request.get('slot')
                    deferred = register(request.get('token'), slot)
                    if deferred is None:
                        was_active[slot] = True
                elif op == 'audit':
                    checks = audit(request.get('slot'))
                elif op != 'status':
                    raise RuntimeError('unsupported operation')
                response = {'ok': True, **snapshot(), 'echoOff': echo_off}
                if deferred is not None:
                    response['deferred'] = deferred
                if checks is not None:
                    response['checks'] = checks
            except Exception as error:
                # No raw input/subprocess output enters the serial response.
                response = {'ok': False, 'error': str(error) if isinstance(error, RuntimeError) else type(error).__name__}
            prefix = 'JCV_P2_RESPONSE=' if isinstance(request, dict) and request.get('lane') == 'p2' else 'JCV_P3_RESPONSE='
            request = raw = None
            os.write(fd, (prefix + json.dumps(response) + '\n').encode())


if __name__ == '__main__':
    main()

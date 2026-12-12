"""Embedded in the launch agent so no release code runs before verification."""
import time
STARTED = time.monotonic()

import datetime as dt
import errno
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import runpy
import stat
import signal
import subprocess
import sys
import uuid

SCHEDULE = ((2, 15, 35), (4, 15, 35), (4, 18, 40))  # Python weekdays
MAX_SECONDS = 22500
ENV_KEYS = ('HOME', 'TZ', 'PATH', 'PODCAST_WORKSPACE_ROOT', 'PODCAST_ENV_FILE', 'NODE_OPTIONS')
RUN_MARKER = 'JCV_DRIVE_FEED_RUN_ID'
# The single PD-owned host configuration entry. Path, metadata, ACL and an open() by
# the running identity are checked; its bytes are never read, copied, printed or hashed.
CONFIG_ENTRY = '.config/jcv/portfolio-dashboard/portfolio-runtime.env'
FORMAL_READER = 'podcast/tools/lib/drive-session/formal-reader.py'
DRIVE_CYCLE = 'podcast/tools/drive-cycle.py'
# The only approved location of a Mac feed release for the SSD formal runtime.
MAC_FORMAL_VOLUME = Path('/Volumes/JCV-Projects')
MAC_FORMAL_CLONE = MAC_FORMAL_VOLUME / 'runtime/jcv-podcast'
MAC_RELEASES_ROOT = MAC_FORMAL_CLONE / '.host-runtime/share/jcv-podcast/drive-feed/releases'
# HA card (prod-requests/jcv-podcast-runtime-ssd-migration.md, "HA 裁決（12/5 22:2x）"):
# SHA-256 of the approved APFS volume's 16 UUID bytes. Never taken from the mount being checked.
MAC_FORMAL_VOLUME_UUID_SHA256 = '583d8c30198c825e2d7a7c2be6e0a70f2add7c44495df5b09b4a0fb1268c5161'
HOST_ALLOWLIST = '.config/jcv-podcast/dev-hosts.json'
DIRECTORY_PIN_ENV = 'JCV_FEED_FORMAL_DIRECTORY_PIN'
DISKUTIL = '/usr/sbin/diskutil'
IOREG = '/usr/sbin/ioreg'
DF = '/bin/df'
SLOT_KEYS = {(2, 15, 35): ('wed', None), (4, 15, 35): ('fri', 1), (4, 18, 40): ('fri', 2)}


def on_schedule(now):
    taipei = now.astimezone(dt.timezone(dt.timedelta(hours=8)))
    return (taipei.weekday(), taipei.hour, taipei.minute) in SCHEDULE


def verify_release(root, expected):
    sums = root / 'SHA256SUMS'
    if any(p.is_symlink() for p in (sums, *sums.parents)):
        raise ValueError('UNSAFE_RELEASE_PATH')
    raw = sums.read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError('RELEASE_SUMS_MISMATCH')
    for line in raw.decode().splitlines():
        digest, rel = line.split('  ', 1)
        path = root / rel
        if Path(rel).is_absolute() or '..' in Path(rel).parts or any(p.is_symlink() for p in (path, *path.parents)):
            raise ValueError('UNSAFE_RELEASE_PATH')
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError('RELEASE_FILE_MISMATCH: ' + rel)


def parse_directory_pins(raw):
    """`release=<inode>,clone=<inode>` from the HA-installed plist; PENDING until HA installs."""
    if raw == 'PENDING_HA_INSTALL':
        raise ValueError('TRUSTED_DIRECTORY_PIN_PENDING')
    try:
        pins = dict(part.split('=', 1) for part in raw.split(','))
        pins = {key: int(value) for key, value in pins.items()}
    except (AttributeError, ValueError):
        raise ValueError('TRUSTED_DIRECTORY_PIN_INVALID') from None
    if set(pins) != {'release', 'clone'} or any(value <= 0 for value in pins.values()):
        raise ValueError('TRUSTED_DIRECTORY_PIN_INVALID')
    return pins


def trusted_host(home):
    """The existing host allowlist (owned 0600 regular file, no ACL) and this Mac's IOPlatformUUID."""
    config = home / HOST_ALLOWLIST
    try:
        with os.fdopen(os.open(config, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as source:
            info = os.fstat(source.fileno())
            if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.getuid():
                raise ValueError()
            if config_acl(config) != 'NONE':
                raise ValueError()
            values = json.loads(source.read(65537))
        listed = {uuid.UUID(value) for value in values['mac_io_platform_uuids']}
        if set(values) != {'mac_io_platform_uuids'}:
            raise ValueError()
        raw = subprocess.check_output([IOREG, '-rd1', '-c', 'IOPlatformExpertDevice'], text=True, timeout=5,
                                      stderr=subprocess.DEVNULL)
        found = re.findall(r'^\s*"IOPlatformUUID"\s*=\s*"([0-9A-Fa-f-]+)"\s*$', raw, re.M)
        if len(found) != 1 or uuid.UUID(found[0]) not in listed:
            raise ValueError()
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        raise ValueError('TRUSTED_HOST_REQUIRED') from None


def trusted_volume():
    """The HA-approved APFS volume at its exact mount point. Single-account model: on this one
    volume `ownership_enabled=false` is accepted; presented UIDs are not treated as isolation."""
    import plistlib
    volume = MAC_FORMAL_VOLUME
    try:
        mounted = volume.lstat()
    except FileNotFoundError:
        raise ValueError('TRUSTED_VOLUME_NOT_MOUNTED') from None
    if stat.S_ISLNK(mounted.st_mode) or not stat.S_ISDIR(mounted.st_mode) or not os.path.ismount(volume):
        raise ValueError('TRUSTED_VOLUME_NOT_MOUNTED')
    if mount_volume_digest(volume) != MAC_FORMAL_VOLUME_UUID_SHA256:
        raise ValueError('TRUSTED_VOLUME_MISMATCH')
    return mounted.st_dev


def mount_volume_digest(mount, unreadable='TRUSTED_VOLUME_IDENTITY_UNREADABLE'):
    """SHA-256 of the APFS volume UUID mounted exactly at `mount` (system diskutil)."""
    import plistlib
    try:
        info = plistlib.loads(subprocess.check_output([DISKUTIL, 'info', '-plist', str(mount)], timeout=15,
                                                      stderr=subprocess.DEVNULL))
        digest = hashlib.sha256(uuid.UUID(info['VolumeUUID']).bytes).hexdigest()
    except (OSError, ValueError, KeyError, TypeError, AttributeError, subprocess.SubprocessError):
        raise ValueError(unreadable) from None
    if info.get('MountPoint') != str(mount) or info.get('FilesystemType') != 'apfs':
        return None
    return digest


def file_mounts(paths):
    """Mount point actually holding each file, from the system `df -P` (one call per batch)."""
    mounts = []
    for start in range(0, len(paths), 64):
        batch = [str(p) for p in paths[start:start + 64]]
        try:
            raw = subprocess.check_output([DF, '-P', *batch], text=True, timeout=30, stderr=subprocess.DEVNULL)
        except (OSError, subprocess.SubprocessError):
            raise ValueError('RELEASE_FILE_VOLUME_UNVERIFIABLE') from None
        rows = raw.splitlines()[1:]
        if len(rows) != len(batch):
            raise ValueError('RELEASE_FILE_VOLUME_UNVERIFIABLE')
        mounts += [row.split(None, 5)[5] if len(row.split(None, 5)) == 6 else None for row in rows]
    return mounts


def verify_release_on_volume(root, expected, device):
    """Every release file (anything either start path can execute or load is listed in SUMS):
    realpath strictly inside the pinned root, a regular file opened without following links,
    on the verified device, hashed from that same descriptor; then the volume that actually
    holds each file must be the HA-approved APFS UUID (not only the root's device)."""
    def checked(rel):
        relative = Path(rel)
        if relative.is_absolute() or any(part in ('', '.', '..') for part in rel.split('/')):
            raise ValueError('RELEASE_PATH_ESCAPES_ROOT')
        path = root / relative
        real = Path(os.path.realpath(path))
        if real != path or real.parts[:len(root.parts)] != root.parts or len(real.parts) <= len(root.parts):
            raise ValueError('RELEASE_PATH_ESCAPES_ROOT')
        try:
            descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
        except OSError:
            raise ValueError('RELEASE_PATH_ESCAPES_ROOT') from None
        with os.fdopen(descriptor, 'rb') as source:
            info = os.fstat(source.fileno())
            if not stat.S_ISREG(info.st_mode):
                raise ValueError('RELEASE_PATH_ESCAPES_ROOT')
            if info.st_dev != device:
                raise ValueError('RELEASE_FILE_VOLUME_MISMATCH')
            raw = source.read()
            return path, hashlib.sha256(raw).hexdigest(), (info.st_dev, info.st_ino), raw
    sums_path, sums_digest, _, sums_raw = checked('SHA256SUMS')
    if sums_digest != expected:
        raise ValueError('RELEASE_SUMS_MISMATCH')
    verified = {}
    for line in sums_raw.decode().splitlines():   # the same verified bytes, not a second read
        digest, rel = line.split('  ', 1)
        path, actual, identity, _ = checked(rel)
        if actual != digest:
            raise ValueError('RELEASE_FILE_MISMATCH: ' + rel)
        verified[rel] = (path, digest, identity)
    paths = [sums_path, *(row[0] for row in verified.values())]
    mounts = file_mounts(paths)
    for mount in set(mounts):
        if mount is None or mount != str(MAC_FORMAL_VOLUME) \
                or mount_volume_digest(mount, 'RELEASE_FILE_VOLUME_UNVERIFIABLE') != MAC_FORMAL_VOLUME_UUID_SHA256:
            raise ValueError('RELEASE_FILE_VOLUME_MISMATCH')
    return verified


def recheck_entry(rel, verified, device):
    """Immediately before running a release entry: still the verified inode, bytes and volume."""
    path, digest, identity = verified[rel]
    if Path(os.path.realpath(path)) != path:
        raise ValueError('RELEASE_ENTRY_CHANGED')
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    except OSError:
        raise ValueError('RELEASE_ENTRY_CHANGED') from None
    with os.fdopen(descriptor, 'rb') as source:
        info = os.fstat(source.fileno())
        if (info.st_dev, info.st_ino) != identity or info.st_dev != device \
                or hashlib.sha256(source.read()).hexdigest() != digest:
            raise ValueError('RELEASE_ENTRY_CHANGED')
    if file_mounts([path]) != [str(MAC_FORMAL_VOLUME)]:
        raise ValueError('RELEASE_FILE_VOLUME_MISMATCH')
    return path


def trusted_tree(target, device):
    """No symlink redirection from the mount down to target, all on the approved volume."""
    try:
        if Path(os.path.realpath(target)) != target or MAC_FORMAL_VOLUME not in target.parents:
            raise ValueError('TRUSTED_PATH_REDIRECTED')
        chain = [MAC_FORMAL_VOLUME, *reversed([p for p in target.parents if MAC_FORMAL_VOLUME in p.parents]), target]
        for directory in chain:
            info = directory.lstat()
            if stat.S_ISLNK(info.st_mode) or not stat.S_ISDIR(info.st_mode):
                raise ValueError('TRUSTED_PATH_REDIRECTED')
            if info.st_dev != device:
                raise ValueError('TRUSTED_VOLUME_MISMATCH')
    except FileNotFoundError:
        raise ValueError('TRUSTED_DIRECTORY_MISSING') from None
    return info


def trust_gate(root, pins_raw):
    """Runs entirely from the plist-embedded wrapper, before any byte on the SSD is executed:
    host allowlist, approved volume, no redirection, directory identities pinned by HA."""
    pins = parse_directory_pins(pins_raw)
    trusted_host(Path(pwd.getpwuid(os.getuid()).pw_dir))
    device = trusted_volume()
    clone = trusted_tree(MAC_FORMAL_CLONE, device)
    release = trusted_tree(root, device)
    verify_release_location(root)
    if clone.st_ino != pins['clone'] or release.st_ino != pins['release']:
        raise ValueError('TRUSTED_DIRECTORY_PIN_MISMATCH')
    return pins, device


def verify_release_location(root):
    """Only <MAC_RELEASES_ROOT>/<40-hex pin>, no symlink anywhere on the way."""
    if root.parent != MAC_RELEASES_ROOT or not re.fullmatch('[0-9a-f]{40}', root.name) \
            or any(p.is_symlink() for p in (root, *root.parents)) or not root.is_dir():
        raise ValueError('RELEASE_LOCATION_NOT_APPROVED')


def verify_state_location(state):
    """Host-local state/runs/logs never live inside a formal clone (old or SSD)."""
    home = Path(pwd.getpwuid(os.getuid()).pw_dir)
    physical = Path(os.path.realpath(state))
    for runtime in (MAC_FORMAL_CLONE, home / 'app/jcv-podcast'):
        root = Path(os.path.realpath(runtime))
        if physical == root or root in physical.parents:
            raise ValueError('STATE_INSIDE_FORMAL_RUNTIME')


def config_acl(path):
    flags = '-led' if sys.platform == 'darwin' else '-ld'
    try:
        listing = subprocess.check_output(['/bin/ls', flags, str(path)], text=True, timeout=5,
                                          stderr=subprocess.DEVNULL)
        mode = listing.split()[0]
    except (OSError, subprocess.SubprocessError, IndexError):
        return 'UNKNOWN'
    return 'PRESENT' if mode.endswith('+') or '\n ' in listing else 'NONE'


def config_entry_report(env=None):
    """Separate path / physical / metadata / ACL / open results for the running identity."""
    env = os.environ if env is None else env
    home = Path(pwd.getpwuid(os.getuid()).pw_dir)
    expected = home / CONFIG_ENTRY
    report = {'identity': {'euid': os.geteuid(), 'egid': os.getegid(), 'groups': sorted(os.getgroups())},
              'path': 'CANONICAL', 'physical': None, 'metadata': None, 'filesystem': None, 'acl': None, 'open': None}
    def done(code):
        report['status'] = code
        return report
    if not home.is_absolute() or env.get('HOME') != str(home):
        report['path'] = 'MAC_HOME_MISMATCH'; return done('MAC_HOME_MISMATCH')
    if env.get('PODCAST_ENV_FILE') != str(expected):
        report['path'] = 'MAC_CONFIG_ENTRY_NOT_CANONICAL'; return done('MAC_CONFIG_ENTRY_NOT_CANONICAL')
    if any(p.is_symlink() for p in (expected, *expected.parents)) \
            or Path(os.path.realpath(expected.parent)) != expected.parent:
        report['physical'] = 'MAC_CONFIG_ENTRY_UNSAFE'; return done('MAC_CONFIG_ENTRY_UNSAFE')
    report['physical'] = 'MATCH'
    try:
        info, parent = expected.lstat(), expected.parent.lstat()
    except FileNotFoundError:
        report['metadata'] = 'MAC_CONFIG_ENTRY_MISSING'; return done('MAC_CONFIG_ENTRY_MISSING')
    except OSError:
        report['metadata'] = 'MAC_CONFIG_ENTRY_UNREADABLE'; return done('MAC_CONFIG_ENTRY_UNREADABLE')
    if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.getuid() \
            or not stat.S_ISDIR(parent.st_mode) or stat.S_IMODE(parent.st_mode) != 0o700 or parent.st_uid != os.getuid():
        report['metadata'] = 'MAC_CONFIG_ENTRY_UNSAFE'; return done('MAC_CONFIG_ENTRY_UNSAFE')
    report['metadata'] = 'OK'
    # The entry must sit on the account home's local volume, never on the SSD or another mount.
    chain = [p for p in (expected, *expected.parents) if home in p.parents]
    if any(p.lstat().st_dev != home.lstat().st_dev for p in chain) or any(os.path.ismount(p) for p in chain):
        report['filesystem'] = 'MAC_CONFIG_ENTRY_NOT_HOME_VOLUME'; return done('MAC_CONFIG_ENTRY_NOT_HOME_VOLUME')
    report['filesystem'] = 'HOME_VOLUME'
    # ACL on the file and every directory between the home and it (the home's own default ACL excluded).
    acls = {str(p.relative_to(home)): config_acl(p) for p in chain}
    report['acl'] = 'NONE' if set(acls.values()) == {'NONE'} else ('UNKNOWN' if 'UNKNOWN' in acls.values() else 'PRESENT')
    report['acl_chain'] = acls
    if report['acl'] != 'NONE':
        return done('MAC_CONFIG_ENTRY_ACL_' + report['acl'])
    try:
        # Open as this identity without reading a byte, then bind the descriptor to the lstat.
        descriptor = os.open(expected, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC)
    except OSError as error:
        report['open'] = {errno.EACCES: 'DENIED', errno.EPERM: 'DENIED', errno.ENOENT: 'MISSING'}.get(
            error.errno, 'ERROR_' + errno.errorcode.get(error.errno, 'UNKNOWN'))
        return done({'DENIED': 'MAC_CONFIG_ENTRY_UNREADABLE', 'MISSING': 'MAC_CONFIG_ENTRY_MISSING'}.get(
            report['open'], 'MAC_CONFIG_ENTRY_UNREADABLE'))
    try:
        opened = os.fstat(descriptor)
    finally:
        os.close(descriptor)
    if (opened.st_dev, opened.st_ino) != (info.st_dev, info.st_ino) or not stat.S_ISREG(opened.st_mode):
        report['open'] = 'CHANGED'; return done('MAC_CONFIG_ENTRY_UNSAFE')
    report['open'] = 'OPENED'
    return done('OK')


def verify_config_entry(env=None):
    report = config_entry_report(env)
    if report['status'] != 'OK':
        raise ValueError(report['status'])
    return report


def verify_cutover(state):
    marker, ledger, runs = (state/name for name in ('cutover.json', 'state', 'runs'))
    if any(p.is_symlink() for p in (state, *state.parents, marker, ledger, runs)) or not marker.is_file():
        raise ValueError('MAC_CUTOVER_MARKER_REQUIRED')
    record = json.loads(marker.read_bytes())
    if not isinstance(record, dict) or record.get('schema') != 'drive-feed-cutover/v1':
        raise ValueError('MAC_CUTOVER_MARKER_INVALID')
    # A run directory is evidence an uploader could have started. Locks or the
    # inbox alone are not enough to prove the slot's intent was preserved.
    if runs.exists() and any(runs.iterdir()) and not (ledger.is_dir() and any(
            row.is_file() and not row.is_symlink() and re.fullmatch(
                r'\d{4}-\d{2}-\d{2}-(?:wed|fri(?:-[12])?)\.json', row.name) for row in ledger.iterdir())):
        raise ValueError('MAC_FEED_STATE_MISSING_AFTER_RUN: verify prior Drive writes before restarting')


def _publish_once(directory, name, record):
    """Create `name` with complete content or not at all (write temp, fsync, link, fsync dir)."""
    temp = directory / f'.{name}.{os.getpid()}.tmp'
    with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), 'w') as output:
        json.dump(record, output, ensure_ascii=False); output.flush(); os.fsync(output.fileno())
    try:
        os.link(temp, directory / name)
        created = True
    except FileExistsError:
        created = False
    finally:
        os.unlink(temp)
    descriptor = os.open(directory, os.O_RDONLY)
    try: os.fsync(descriptor)
    finally: os.close(descriptor)
    return created


def preflight_stop(root, state, now, code, *, runner=subprocess.run, alert=True, verified=None, device=None):
    """One complete, de-identified STOP per slot. The STOP record is published atomically before
    any notification; the notification outcome is a separate atomic record, so an interruption
    leaves `alert=UNKNOWN` (never claimed sent) and the same slot never alerts twice."""
    taipei = now.astimezone(dt.timezone(dt.timedelta(hours=8)))
    slot, feed_number = SLOT_KEYS[(taipei.weekday(), taipei.hour, taipei.minute)]
    date = taipei.date().isoformat()
    key = f'{date}-{slot}' + (f'-{feed_number}' if feed_number else '')
    directory = state / 'preflight'
    if any(p.is_symlink() for p in (directory, *directory.parents)):
        raise ValueError('UNSAFE_PREFLIGHT_PATH')
    directory.mkdir(mode=0o700, exist_ok=True)
    # Wednesday and Friday stops both notify (JP-39). With the formal volume unmounted no release
    # code can be loaded and its channel config is unreadable: record that distinct code locally.
    notify = alert and slot in {'wed', 'fri'}
    unmounted = not notify and code == 'TRUSTED_VOLUME_NOT_MOUNTED'
    record = {'schema': 'drive-feed-preflight-stop/v2', 'status': 'STOPPED', 'stage': 'preflight', 'key': key,
              'date': date, 'slot': slot, 'feed_number': feed_number, 'reason': code, 'release': root.name,
              'notification': 'PENDING' if notify else 'no_channel_volume_unmounted' if unmounted else 'NOT_APPLICABLE',
              'time_utc': now.astimezone(dt.timezone.utc).isoformat(), 'models': 0, 'external_mutations': 0}
    if not _publish_once(directory, key + '.STOPPED.json', record):
        alert_file = directory / (key + '.alert.json')
        known = json.loads(alert_file.read_text()).get('outcome', 'UNKNOWN') if alert_file.is_file() else 'UNKNOWN'
        print(json.dumps({'status': 'PREFLIGHT_ALREADY_STOPPED', 'key': key, 'reason': code,
                          'notification': known}), file=sys.stderr)
        return None
    coordination = state / 'logs/session-coordination.md'
    entry = None
    if notify:
        # Only a release file verified on the approved volume may be loaded; a failed recheck never
        # falls through to another branch that would run it.
        try:
            entry = recheck_entry(DRIVE_CYCLE, verified, device) if verified is not None else None
        except ValueError as error:
            entry, record['entry_refusal'] = None, str(error)
        if entry is None:
            _publish_once(directory, key + '.alert.json', {'key': key, 'outcome': 'NOT_SENT_ENTRY_UNVERIFIED',
                                                            'reason': record.get('entry_refusal', 'RELEASE_NOT_VERIFIED')})
    if entry is not None:
        cycle = runpy.run_path(str(entry), run_name='drive_cycle_preflight')
        payload = {'status': 'STOPPED', 'slot': slot, 'date': date, 'stage': 'preflight', 'reason': code,
                   **({'feed_number': feed_number} if feed_number else {})}
        receipt = cycle['alert_friday_stop'](payload, coordination=coordination, notification_root=state, runner=runner)
        outcome = 'ATTEMPTED_RECEIPT' if isinstance(receipt, dict) and 'notification' in receipt else 'ATTEMPT_FAILED'
        _publish_once(directory, key + '.alert.json', {'key': key, 'outcome': outcome, 'receipt': receipt})
        record['alert'] = receipt
    else:
        # No STOP notification here (release not trusted or not verified): monitor line only.
        suffix = ' notification=no_channel_volume_unmounted' if unmounted else ''
        try:
            with coordination.open('a') as output:
                output.write(f'podcast:drive-feed STOPPED unknown {key} stage=preflight reason={code}{suffix}\n')
                output.flush(); os.fsync(output.fileno())
            record['alert'] = {'coordination': 'APPENDED'}
        except OSError as error:
            record['alert'] = {'coordination_error': type(error).__name__}
        if unmounted:
            record['alert']['notification'] = {'action': 'no_channel_volume_unmounted'}
            _publish_once(directory, key + '.alert.json', {'key': key, 'outcome': 'no_channel_volume_unmounted'})
    print(json.dumps({'status': 'PREFLIGHT_STOPPED', 'key': key, 'reason': code}), file=sys.stderr)
    return record


def run_feed(root, expected, state, pins_raw, *, runner=subprocess.run):
    now = lambda: dt.datetime.now(dt.timezone.utc)
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    started = now()
    verify_state_location(state)
    try:
        # Trust first: nothing on the SSD is executed until host, volume and directories pass.
        pins, device = trust_gate(root, pins_raw)
        verified = verify_release_on_volume(root, expected, device)
    except ValueError as error:
        # Nothing from the release has run; record the first error without loading release code.
        preflight_stop(root, state, started, str(error), runner=runner, alert=False)
        return 1
    # The release's STOP alert re-verifies the formal config path through the reader's own pins.
    os.environ[DIRECTORY_PIN_ENV] = f'clone={pins["clone"]}'
    try:
        verify_cutover(state)
    except (ValueError, OSError) as error:
        # Release verified, state refused or unreadable: same one STOP and notification as a config
        # refusal (JP-39). Only the wrapper's own MAC_ codes pass through; anything else is one fixed code.
        code = str(error).split(':', 1)[0] if type(error) is ValueError else ''
        code = code if re.fullmatch(r'MAC_[A-Z0-9_]{3,60}', code) else 'MAC_CUTOVER_UNREADABLE'
        preflight_stop(root, state, started, code, runner=runner, verified=verified, device=device)
        return 1
    report = config_entry_report()
    if report['status'] != 'OK':
        # Stop immediately; leave a slot-correlated, de-identified STOP for the monitor.
        preflight_stop(root, state, started, report['status'], runner=runner, verified=verified, device=device)
        return 1
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    try:
        entry = recheck_entry(DRIVE_CYCLE, verified, device)
    except ValueError as error:
        preflight_stop(root, state, started, str(error), runner=runner, alert=False)
        return 1
    os.chdir(root)
    # The interpreter stays the plist-pinned system Python (not on the SSD, not UUID-bound).
    os.execve(sys.executable, [sys.executable, '-I', str(entry),
                              '--state-root', str(state/'state'), '--run-root', str(state/'runs')],
              {**{key: os.environ[key] for key in (*ENV_KEYS, RUN_MARKER)},
               DIRECTORY_PIN_ENV: f'clone={pins["clone"]}'})


def signal_pid(pid, sig):
    try:
        os.kill(pid, sig)
    except ProcessLookupError:
        pass


def marked_pids(run_id):
    flags = ['-Eww'] if sys.platform == 'darwin' else ['eww']
    # Same real user only; do not log the process environment or forward it on
    # failure. Match the complete random assignment, not just its prefix.
    raw = subprocess.check_output(['/bin/ps', *flags, '-U', str(os.getuid()), '-o', 'pid=,command='],
                                  timeout=2, stderr=subprocess.DEVNULL)
    needle = f'{RUN_MARKER}={run_id}'.encode()
    return {int(line.split(maxsplit=1)[0]) for line in raw.splitlines() if needle in line.split()[1:]}


def discover(root, tracked, deadline=None, *, marked=()):
    timeout = 2 if deadline is None else min(2, max(.001, deadline - time.monotonic()))
    raw = subprocess.check_output(['/bin/ps', '-axww', '-o', 'pid=,ppid=,lstart='], text=True, timeout=timeout)
    rows = {}
    for line in raw.splitlines():
        pid, parent, started = line.split(maxsplit=2)
        rows[int(pid)] = (int(parent), started)
    # Retain detached descendants that were observed earlier, even if reparented.
    live = {pid: stamp for pid, stamp in tracked.items() if pid in rows and rows[pid][1] == stamp}
    live.update({pid: rows[pid][1] for pid in marked if pid in rows})
    if root in rows and root not in tracked:
        live[root] = rows[root][1]
    while True:
        discovered = {pid: stamp for pid, (parent, stamp) in rows.items() if parent in live and pid not in live}
        if not discovered:
            break
        live.update(discovered)
    tracked.update(live)
    return live


def supervise(work, deadline):
    run_id = uuid.uuid4().hex
    def stopped(*_):
        raise SystemExit(124)
    signal.signal(signal.SIGTERM, stopped)
    signal.signal(signal.SIGINT, stopped)
    child = os.fork()
    if not child:
        try:
            signal.signal(signal.SIGTERM, signal.SIG_DFL)
            signal.signal(signal.SIGINT, signal.SIG_DFL)
            os.setsid()
            os.environ[RUN_MARKER] = run_id
            code = work()
        except BaseException as error:
            print('STOPPED: ' + str(error), file=sys.stderr, flush=True)
            code = 1
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(code)
    tracked, reaped = {}, False
    try:
        while time.monotonic() < deadline:
            discover(child, tracked, deadline)
            if time.monotonic() >= deadline:
                break
            pid, status = os.waitpid(child, os.WNOHANG)
            if pid:
                reaped = True
                return os.waitstatus_to_exitcode(status)
            time.sleep(min(.1, max(0, deadline - time.monotonic())))
        print('DRIVE_FEED_TIMEOUT', file=sys.stderr)
        return 124
    except subprocess.TimeoutExpired:
        print('DRIVE_FEED_PROCESS_SCAN_TIMEOUT', file=sys.stderr)
        return 124
    finally:
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
        signal.signal(signal.SIGINT, signal.SIG_IGN)
        if not reaped:
            signal_pid(child, signal.SIGSTOP)
        frozen = set()
        try:
            while True:
                # Freeze known parents before the next scan, closing the spawn race.
                live = discover(child if not reaped else None, tracked, marked=marked_pids(run_id))
                new = set(live) - frozen
                if not new:
                    break
                for pid in new:
                    signal_pid(pid, signal.SIGSTOP)
                frozen.update(new)
        finally:
            try:
                os.killpg(child, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                # Darwin may return EPERM for a group with no live members.
                pass
            for pid in frozen:
                signal_pid(pid, signal.SIGKILL)
            if not reaped:
                signal_pid(child, signal.SIGKILL)
                os.waitpid(child, 0)


def probe_config():
    """Config read-permission probe only: needs no release, clone or state; reads no byte."""
    report = config_entry_report()
    print(json.dumps({'probe': 'config-entry', **report, 'writes': 0, 'models': 0}))
    return 0 if report['status'] == 'OK' else 3


def probe_launch(root, expected, state, pins_raw):
    """Launch-chain probe up to the reader's verified identity. Not a feed run: no schedule,
    model, network, Drive or write; it does not prove the slot pipeline end to end."""
    verify_state_location(state)
    pins, device = trust_gate(root, pins_raw)
    verified = verify_release_on_volume(root, expected, device)
    verify_cutover(state)
    config = verify_config_entry()
    os.environ[DIRECTORY_PIN_ENV] = f'clone={pins["clone"]}'
    reader = runpy.run_path(str(recheck_entry(FORMAL_READER, verified, device)), run_name='formal_reader_probe')
    identity, formal = reader['source_context'](True)
    print(json.dumps({'probe': 'launch-chain', 'status': 'VERIFIED_ONLY', 'release_root': str(root),
                      'formal_root': str(formal), 'source_route': identity['kind'],
                      'config_entry': config['status'], 'writes': 0, 'models': 0}))
    return 0


def main(root, expected, state, pins_raw, mode=None):
    os.umask(0o077)
    if mode == '--probe-config':
        return probe_config()
    if mode == '--probe-launch':
        return probe_launch(root, expected, state, pins_raw)
    if mode is not None:
        raise ValueError('UNKNOWN_WRAPPER_MODE')
    return supervise(lambda: run_feed(root, expected, state, pins_raw), STARTED + MAX_SECONDS)


if __name__ == '__main__':
    try:
        if len(sys.argv) not in (5, 6):
            raise ValueError('WRAPPER_ARGUMENTS_INVALID')
        sys.exit(main(Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]), sys.argv[4], *sys.argv[5:]))
    except (ValueError, OSError, KeyError) as error:
        sys.exit('STOPPED: ' + str(error))

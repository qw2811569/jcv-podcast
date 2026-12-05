"""Embedded in the launch agent so no release code runs before verification."""
import time
STARTED = time.monotonic()

import datetime as dt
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
# The single PD-owned host configuration entry; checked by lstat only, never opened.
CONFIG_ENTRY = '.config/jcv/portfolio-dashboard/portfolio-runtime.env'
FORMAL_READER = 'podcast/tools/lib/drive-session/formal-reader.py'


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


def verify_config_entry(env=None):
    env = os.environ if env is None else env
    home = Path(pwd.getpwuid(os.getuid()).pw_dir)
    expected = home / CONFIG_ENTRY
    if not home.is_absolute() or env.get('HOME') != str(home):
        raise ValueError('MAC_HOME_MISMATCH')
    if env.get('PODCAST_ENV_FILE') != str(expected):
        raise ValueError('MAC_CONFIG_ENTRY_NOT_CANONICAL')
    if any(p.is_symlink() for p in (expected, *expected.parents)):
        raise ValueError('MAC_CONFIG_ENTRY_UNSAFE')
    try:
        info, parent = expected.lstat(), expected.parent.lstat()
    except FileNotFoundError:
        raise ValueError('MAC_CONFIG_ENTRY_MISSING') from None
    if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.getuid() \
            or not stat.S_ISDIR(parent.st_mode) or stat.S_IMODE(parent.st_mode) != 0o700 or parent.st_uid != os.getuid():
        raise ValueError('MAC_CONFIG_ENTRY_UNSAFE')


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


def run_feed(root, expected, state):
    now = lambda: dt.datetime.now(dt.timezone.utc)
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    verify_config_entry()
    verify_release(root, expected)
    verify_cutover(state)
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    os.chdir(root)
    os.execve(sys.executable, [sys.executable, '-I', str(root/'podcast/tools/drive-cycle.py'),
                              '--state-root', str(state/'state'), '--run-root', str(state/'runs')],
              {key: os.environ[key] for key in (*ENV_KEYS, RUN_MARKER)})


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


def verify_only(root, expected, state):
    """Side-effect-free probe under the job identity: no schedule, model, network or write."""
    verify_config_entry()
    verify_release(root, expected)
    verify_cutover(state)
    reader = runpy.run_path(str(root / FORMAL_READER), run_name='formal_reader_probe')
    identity, formal = reader['source_context'](True)
    print(json.dumps({'status': 'VERIFIED_ONLY', 'release_root': str(root), 'formal_root': str(formal),
                      'source_route': identity['kind'], 'config_entry': 'OK', 'writes': 0, 'models': 0}))
    return 0


def main(root, expected, state, mode=None):
    os.umask(0o077)
    if mode == '--verify-only':
        return verify_only(root, expected, state)
    if mode is not None:
        raise ValueError('UNKNOWN_WRAPPER_MODE')
    return supervise(lambda: run_feed(root, expected, state), STARTED + MAX_SECONDS)


if __name__ == '__main__':
    try:
        if len(sys.argv) not in (4, 5):
            raise ValueError('WRAPPER_ARGUMENTS_INVALID')
        sys.exit(main(Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3]), *sys.argv[4:]))
    except (ValueError, OSError, KeyError) as error:
        sys.exit('STOPPED: ' + str(error))

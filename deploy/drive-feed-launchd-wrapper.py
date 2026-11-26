"""Embedded in the launch agent so no release code runs before verification."""
import time
STARTED = time.monotonic()

import datetime as dt
import hashlib
import os
from pathlib import Path
import signal
import subprocess
import sys

SCHEDULE = ((2, 15, 35), (4, 15, 35), (4, 18, 40))  # Python weekdays
MAX_SECONDS = 22500
ENV_KEYS = ('HOME', 'TZ', 'PATH', 'PODCAST_WORKSPACE_ROOT', 'PODCAST_ENV_FILE', 'NODE_OPTIONS')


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


def run_feed(root, expected, state):
    now = lambda: dt.datetime.now(dt.timezone.utc)
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    verify_release(root, expected)
    marker = state/'cutover.json'
    if marker.is_symlink() or not marker.is_file():
        raise ValueError('MAC_CUTOVER_MARKER_REQUIRED')
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    os.chdir(root)
    os.execve(sys.executable, [sys.executable, '-I', str(root/'podcast/tools/drive-cycle.py'),
                              '--state-root', str(state/'state'), '--run-root', str(state/'runs')],
              {key: os.environ[key] for key in ENV_KEYS})


def signal_pid(pid, sig):
    try:
        os.kill(pid, sig)
    except ProcessLookupError:
        pass


def discover(root, tracked, deadline=None):
    timeout = 2 if deadline is None else min(2, max(.001, deadline - time.monotonic()))
    raw = subprocess.check_output(['/bin/ps', '-axww', '-o', 'pid=,ppid=,lstart='], text=True, timeout=timeout)
    rows = {}
    for line in raw.splitlines():
        pid, parent, started = line.split(maxsplit=2)
        rows[int(pid)] = (int(parent), started)
    # Retain detached descendants that were observed earlier, even if reparented.
    live = {pid: stamp for pid, stamp in tracked.items() if pid in rows and rows[pid][1] == stamp}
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
        if not reaped:
            signal_pid(child, signal.SIGSTOP)
        try:
            frozen = set()
            while True:
                # Freeze known parents before the next scan, closing the spawn race.
                live = discover(child, tracked)
                new = set(live) - frozen
                if not new:
                    break
                for pid in new:
                    signal_pid(pid, signal.SIGSTOP)
                frozen.update(new)
            for pid in live:
                signal_pid(pid, signal.SIGKILL)
        finally:
            try:
                os.killpg(child, signal.SIGKILL)
            except ProcessLookupError:
                pass
            if not reaped:
                signal_pid(child, signal.SIGKILL)
                os.waitpid(child, 0)


def main(root, expected, state):
    os.umask(0o077)
    return supervise(lambda: run_feed(root, expected, state), STARTED + MAX_SECONDS)


if __name__ == '__main__':
    try:
        sys.exit(main(Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])))
    except (ValueError, OSError, KeyError) as error:
        sys.exit('STOPPED: ' + str(error))

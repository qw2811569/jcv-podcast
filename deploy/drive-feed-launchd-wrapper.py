"""Embedded in the launch agent so no release code runs before verification."""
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


def main(root, expected, state):
    os.umask(0o077)
    now = lambda: dt.datetime.now(dt.timezone.utc)
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    verify_release(root, expected)
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    child = subprocess.Popen([sys.executable, '-I', str(root/'podcast/tools/drive-cycle.py'),
                              '--state-root', str(state/'state'), '--run-root', str(state/'runs')],
                             cwd=root, env={key: os.environ[key] for key in ENV_KEYS}, start_new_session=True)
    def kill_group():
        # Kill the process group, not just the scheduler; a surviving uploader
        # could otherwise mutate Drive after the scheduler marked it unknown.
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    def stopped(*_):
        raise SystemExit(124)
    signal.signal(signal.SIGTERM, stopped)
    signal.signal(signal.SIGINT, stopped)
    try:
        return child.wait(timeout=MAX_SECONDS)
    except subprocess.TimeoutExpired:
        print('DRIVE_FEED_TIMEOUT', file=sys.stderr)
        return 124
    finally:
        kill_group()
        child.wait()


if __name__ == '__main__':
    try:
        sys.exit(main(Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])))
    except (ValueError, OSError, KeyError) as error:
        sys.exit('STOPPED: ' + str(error))

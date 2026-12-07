"""Append to JP-90's committed wrapper (loaded as a library, never its CLI)."""
import importlib.util
import json
import fcntl
import stat


def drive_feed_priority(now):
    local = now.astimezone(dt.timezone(dt.timedelta(hours=8)))
    if local.weekday() not in (2, 4):
        return False
    start = local.replace(hour=15, minute=30, second=0, microsecond=0)
    end = local.replace(hour=19, minute=30, second=0, microsecond=0) + dt.timedelta(minutes=1)
    return local < end and local + dt.timedelta(seconds=MAX_SECONDS) >= start


def verify_release_tree(root, expected):
    verify_release(root, expected)
    names = {Path(line.split('  ', 1)[1]) for line in (root/'SHA256SUMS').read_text().splitlines()}
    names.add(Path('SHA256SUMS'))
    dirs = {parent for name in names for parent in name.parents}
    for path in root.rglob('*'):
        rel = path.relative_to(root)
        if path.is_symlink() or not ((rel in names and path.is_file()) or (rel in dirs and path.is_dir())):
            raise ValueError('UNLISTED_RELEASE_ENTRY: '+str(rel))


def scheduled(now):
    if not on_schedule(now):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return False
    if drive_feed_priority(now):
        print('SKIPPED_DRIVE_FEED_WINDOW')
        return False
    return True


def start(root, expected, args, fd):
    now = lambda: dt.datetime.now(dt.timezone.utc)
    if not scheduled(now()):
        return 0
    verify_release_tree(root, expected)
    spec = importlib.util.spec_from_file_location('mirror_cutover', root/'podcast/tools/lib/mirror_cutover.py')
    cutover = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(cutover)
    cutover.verify_marker(Path(args[2]))  # entry, --root, shared state
    if not scheduled(now()):
        return 0
    os.chdir(root)
    env = {key: os.environ[key] for key in ENV_KEYS}
    marker = globals().get('RUN_MARKER')
    if marker is not None:
        env[marker] = os.environ[marker]
    env['PYTHONDONTWRITEBYTECODE'] = '1'
    os.set_inheritable(fd, True)
    os.execve(sys.executable, [sys.executable, '-I', '-B', str(root/args[0]), *args[1:], '--supervised-lock-fd', str(fd)], env)


def confirm_cleanup(tracked, run_id, scan_marker, attempts=10):
    clean = 0
    for _ in range(attempts):
        try:
            before = scan_marker(run_id)
            scan = subprocess.run(['/bin/ps', '-axww', '-o', 'pid=,stat=,lstart='],
                                  capture_output=True, text=True, check=True, timeout=2)
            live = {}
            for row in scan.stdout.splitlines():
                pid, state, stamp = row.split(maxsplit=2)
                pid = int(pid)
                if not state.startswith('Z'):
                    live[pid] = stamp
            after = scan_marker(run_id)
            known_live = {pid for pid, stamp in live.items() if tracked.get(pid) == stamp}
            # A can disappear and leave B between samples. Neither disagreement
            # nor any marker (even for an untracked PID) is a clean round.
            if before or after or known_live:
                clean = 0
                for pid in known_live | (before & after & live.keys()):
                    signal_pid(pid, signal.SIGKILL)
            else:
                clean += 1
                if clean == 2:
                    return
        except (OSError, ValueError, subprocess.SubprocessError):
            clean = 0
        time.sleep(.1)
    print('CLEANUP_UNCONFIRMED', file=sys.stderr, flush=True)
    # Don't return to the lock context. An operator must verify cleanup first.
    while True:
        signal.pause()


def supervise_locked(lock_path, work, deadline):
    # The supervisor, not the uploading child, owns the lock through final cleanup.
    fd = os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    with os.fdopen(fd, 'rb') as lock:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise ValueError('UNSAFE_MIRROR_LOCK')
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('BUSY_SHARED_MIRROR_LOCK')
            return 1
        # JP-90 signals descendants and reaps the direct child. Wait for the
        # same identified descendants to stop running before releasing the lock.
        tracked = {}
        run_id = None
        discover_original = base['discover']
        scan_marker = base['marked_pids']
        def remember(*args, **kwargs):
            live = discover_original(*args, **kwargs)
            tracked.update(live)
            return live
        def remember_marker(ident):
            nonlocal run_id
            run_id = ident
            return scan_marker(ident)
        base['discover'] = remember
        base['marked_pids'] = remember_marker
        try:
            return supervise(lambda: work(fd), deadline)
        except (OSError, ValueError, subprocess.SubprocessError):
            if run_id is None:
                raise
            return 124
        finally:
            base['discover'] = discover_original
            base['marked_pids'] = scan_marker
            if run_id is not None:
                confirm_cleanup(tracked, run_id, scan_marker)


def launch(root, expected, args):
    if not scheduled(dt.datetime.now(dt.timezone.utc)):
        return 0
    state = Path(args[2])
    if any(path.is_symlink() for path in (state, *state.parents)):
        raise ValueError('UNSAFE_MIRROR_STATE')
    return supervise_locked(state/'mirror.lock', lambda fd: start(root, expected, args, fd), STARTED + MAX_SECONDS)


if __name__ == '__main__':
    os.umask(0o077)
    sys.exit(launch(Path(sys.argv[1]), sys.argv[2], json.loads(sys.argv[3])))

"""Append to JP-90's committed wrapper (loaded as a library, never its CLI)."""
import importlib.util
import json
import fcntl
import stat


def drive_feed_priority(now, lock):
    local = now.astimezone(dt.timezone(dt.timedelta(hours=8)))
    if local.weekday() in (2, 4) and 15*60+30 <= local.hour*60+local.minute <= 19*60+30:
        return True
    try:
        fd = os.open(lock, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except FileNotFoundError:
        return False
    with os.fdopen(fd, 'rb') as handle:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise ValueError('UNSAFE_DRIVE_FEED_LOCK')
        try:
            fcntl.flock(handle, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except BlockingIOError:
            return True
    return False


def verify_release_tree(root, expected):
    verify_release(root, expected)
    names = {Path(line.split('  ', 1)[1]) for line in (root/'SHA256SUMS').read_text().splitlines()}
    names.add(Path('SHA256SUMS'))
    dirs = {parent for name in names for parent in name.parents}
    for path in root.rglob('*'):
        rel = path.relative_to(root)
        if path.is_symlink() or not ((rel in names and path.is_file()) or (rel in dirs and path.is_dir())):
            raise ValueError('UNLISTED_RELEASE_ENTRY: '+str(rel))


def scheduled(now, feed_lock):
    if not on_schedule(now):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return False
    if drive_feed_priority(now, feed_lock):
        print('SKIPPED_DRIVE_FEED_WINDOW')
        return False
    return True


def start(root, expected, args, fd, feed_lock):
    now = lambda: dt.datetime.now(dt.timezone.utc)
    if not scheduled(now(), feed_lock):
        return 0
    verify_release_tree(root, expected)
    spec = importlib.util.spec_from_file_location('mirror_cutover', root/'podcast/tools/lib/mirror_cutover.py')
    cutover = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(cutover)
    cutover.verify_marker(Path(args[2]))  # entry, --root, shared state
    if not scheduled(now(), feed_lock):
        return 0
    os.chdir(root)
    env = {key: os.environ[key] for key in ENV_KEYS}
    marker = globals().get('RUN_MARKER')
    if marker is not None:
        env[marker] = os.environ[marker]
    env['PYTHONDONTWRITEBYTECODE'] = '1'
    os.set_inheritable(fd, True)
    os.execve(sys.executable, [sys.executable, '-I', '-B', str(root/args[0]), *args[1:], '--supervised-lock-fd', str(fd)], env)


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
            return 0
        # JP-90 signals descendants and reaps the direct child. Wait for the
        # same identified descendants to stop running before releasing the lock.
        tracked = {}
        discover_original = base['discover']
        def remember(*args, **kwargs):
            live = discover_original(*args, **kwargs)
            tracked.update(live)
            return live
        base['discover'] = remember
        try:
            return supervise(lambda: work(fd), deadline)
        finally:
            base['discover'] = discover_original
            while tracked:
                scan = subprocess.run(['/bin/ps', '-axww', '-o', 'pid=,stat=,lstart='],
                                      capture_output=True, text=True, check=True)
                for row in scan.stdout.splitlines():
                    pid, state, stamp = row.split(maxsplit=2)
                    if tracked.get(int(pid)) == stamp and not state.startswith('Z'):
                        break
                else:
                    break
                time.sleep(.01)


def launch(root, expected, args):
    feed_lock = Path(os.environ['HOME'])/'.local/state/jcv-podcast/drive-feed/state/drive-writer.lock'
    if not scheduled(dt.datetime.now(dt.timezone.utc), feed_lock):
        return 0
    state = Path(args[2])
    if any(path.is_symlink() for path in (state, *state.parents)):
        raise ValueError('UNSAFE_MIRROR_STATE')
    return supervise_locked(state/'mirror.lock', lambda fd: start(root, expected, args, fd, feed_lock), STARTED + MAX_SECONDS)


if __name__ == '__main__':
    os.umask(0o077)
    sys.exit(launch(Path(sys.argv[1]), sys.argv[2], json.loads(sys.argv[3])))

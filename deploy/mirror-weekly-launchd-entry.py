"""Append to JP-90's committed wrapper (loaded as a library, never its CLI)."""
import importlib.util
import json


def start(root, expected, args):
    now = lambda: dt.datetime.now(dt.timezone.utc)
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    verify_release(root, expected)
    spec = importlib.util.spec_from_file_location('mirror_cutover', root/'podcast/tools/lib/mirror_cutover.py')
    cutover = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(cutover)
    cutover.verify_marker(Path(args[2]))  # entry, --root, shared state
    if not on_schedule(now()):
        print('SKIP_MISSED_LAUNCHD_SLOT')
        return 0
    os.chdir(root)
    env = {key: os.environ[key] for key in ENV_KEYS}
    marker = globals().get('RUN_MARKER')
    if marker is not None:
        env[marker] = os.environ[marker]
    os.execve(sys.executable, [sys.executable, '-I', str(root/args[0]), *args[1:]], env)


if __name__ == '__main__':
    os.umask(0o077)
    sys.exit(supervise(lambda: start(Path(sys.argv[1]), sys.argv[2], json.loads(sys.argv[3])),
                       STARTED + MAX_SECONDS))

#!/usr/bin/env python3
"""JP-66 (U3): formal timer entry for the Tuesday scorecard -> Wednesday Notion page bottom.

One command for all four timer slots; it decides by the Taipei clock:
  Tue 13:30-18:30  U1 prepare-tuesday-scorecard (idempotent) then JP-65 Notion write of today's batch.
  Wed 00:00-12:00  JP-65 Notion write only, of yesterday's (Tuesday's) batch: the fill-in rounds.
  any other time   nothing (OUTSIDE_WINDOW); a late or manual start never writes during recording.
Before anything runs it checks the same production pins as the other formal units
(config/manifest SHA from drive-receive-pins.env, every manifest file, host, mode).
JP-65 programs are called unchanged; this file adds no retry, transport or Notion logic.
"""
import sys
sys.dont_write_bytecode = True
import argparse, datetime, fcntl, hashlib, importlib.util, json, os, socket, stat, subprocess
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
_shared_spec = importlib.util.spec_from_file_location('shared_rules', Path(__file__).resolve().parent / 'lib' / 'shared_rules.py')
_shared_mod = importlib.util.module_from_spec(_shared_spec)
_shared_spec.loader.exec_module(_shared_mod)
_VM_RUNTIME_MANIFEST_SCHEMA = _shared_mod.SHARED_RULES['versions']['vm_runtime_manifest']
TAIPEI = ZoneInfo('Asia/Taipei')
REQUIRED_PINS = (
    'deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.service',
    'deploy/systemd-user-formal/jcv-podcast-tuesday-scorecard.timer',
    'podcast/tools/run-tuesday-scorecard-tick.py',
    'podcast/tools/prepare-tuesday-scorecard.mjs',
    'podcast/tools/run-tuesday-scorecard-notion.py',
    'podcast/tools/sync-tuesday-scorecard-notion.mjs',
    'podcast/tools/lib/feed-status.py',
)
TUESDAY_WINDOW = (datetime.time(13, 30), datetime.time(18, 30))
WEDNESDAY_WINDOW = (datetime.time(0, 0), datetime.time(12, 0))
U1_TIMEOUT_SECONDS = 35 * 60
NOTION_TIMEOUT_SECONDS = 20 * 60


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def verify_runtime(root=ROOT, *, env=None, hostname=None):
    """Same gate as the other formal units; raises ValueError(<code>) and runs nothing on mismatch."""
    env = os.environ if env is None else env
    config_raw = (root / '.podcast-local.json').read_bytes()
    config = json.loads(config_raw)
    if config.get('mode') != 'production-vm':
        raise ValueError('TUESDAY_TICK_MODE_MISMATCH')
    if not config.get('writerHost') or (hostname or socket.gethostname()).split('.')[0] != config['writerHost']:
        raise ValueError('TUESDAY_TICK_WRITER_HOST_MISMATCH')
    if sha(config_raw) != env.get('PODCAST_VM_CONFIG_SHA256'):
        raise ValueError('TUESDAY_TICK_CONFIG_PIN_MISMATCH')
    manifest_raw = (root / 'deploy/vm-runtime-manifest.json').read_bytes()
    if sha(manifest_raw) != env.get('PODCAST_VM_MANIFEST_SHA256'):
        raise ValueError('TUESDAY_TICK_MANIFEST_PIN_MISMATCH')
    manifest = json.loads(manifest_raw)
    if manifest.get('schema') != _VM_RUNTIME_MANIFEST_SCHEMA or not manifest.get('files'):
        raise ValueError('TUESDAY_TICK_MANIFEST_INVALID')
    pins = {}
    for row in manifest['files']:
        rel = row['path']
        if rel in pins or Path(rel).is_absolute() or any(p in ('', '.', '..') for p in rel.split('/')):
            raise ValueError('TUESDAY_TICK_MANIFEST_PATH_INVALID')
        file = root / rel
        if file.is_symlink() or not file.is_file() or sha(file.read_bytes()) != row['sha256']:
            raise ValueError('TUESDAY_TICK_SOURCE_PIN_MISMATCH:' + rel)
        pins[rel] = row['sha256']
    missing = [rel for rel in REQUIRED_PINS if rel not in pins]
    if missing:
        raise ValueError('TUESDAY_TICK_REQUIRED_PIN_MISSING:' + ','.join(missing))


def plan(now):
    """{'mode': 'tuesday'|'wednesday'|None, 'batch_date': 'YYYY-MM-DD'|None} for this Taipei moment."""
    if now.tzinfo is None:
        raise ValueError('TUESDAY_TICK_TIMEZONE_REQUIRED')
    local = now.astimezone(TAIPEI)
    clock = local.time()
    if local.weekday() == 1 and TUESDAY_WINDOW[0] <= clock < TUESDAY_WINDOW[1]:
        return {'mode': 'tuesday', 'batch_date': local.date().isoformat()}
    if local.weekday() == 2 and WEDNESDAY_WINDOW[0] <= clock < WEDNESDAY_WINDOW[1]:
        return {'mode': 'wednesday', 'batch_date': (local.date() - datetime.timedelta(days=1)).isoformat()}
    return {'mode': None, 'batch_date': None}


def outside_repo(value, name):
    path = Path(value)
    if not path.is_absolute() or '..' in path.parts:
        raise ValueError(f'TUESDAY_TICK_PATH_NOT_ABSOLUTE:{name}')
    if path == ROOT or ROOT in path.parents:
        raise ValueError(f'TUESDAY_TICK_PATH_INSIDE_REPO:{name}')
    return path


def run_u1(node, out_root):
    argv = [node, str(ROOT / 'podcast/tools/prepare-tuesday-scorecard.mjs'), '--episode', 'auto', '--out-dir', str(out_root)]
    try:
        done = subprocess.run(argv, cwd=ROOT / 'podcast', stdin=subprocess.DEVNULL, capture_output=True, text=True,
                              timeout=U1_TIMEOUT_SECONDS, check=False)
    except subprocess.TimeoutExpired:
        return {'ok': False, 'exit': None, 'error': 'U1_TIMEOUT'}
    last = (done.stderr or '').strip().splitlines()[-1:] or ['']
    return {'ok': done.returncode == 0, 'exit': done.returncode, 'error': '' if done.returncode == 0 else last[0][:500]}


def run_notion(node, batch_dir, args):
    argv = ['/usr/bin/python3' if Path('/usr/bin/python3').exists() else sys.executable,
            str(ROOT / 'podcast/tools/run-tuesday-scorecard-notion.py'), '--batch-dir', str(batch_dir),
            '--notion-config', args.notion_config, '--feed-status-root', args.feed_status_root,
            '--work-root', args.work_root, '--node', node]
    try:
        done = subprocess.run(argv, cwd=ROOT / 'podcast', stdin=subprocess.DEVNULL, capture_output=True, text=True,
                              timeout=NOTION_TIMEOUT_SECONDS, check=False)
    except subprocess.TimeoutExpired:
        # The JP-65 runner's STARTED row stays open: that is the honest record of an unfinished attempt.
        return {'ok': False, 'status': 'FAILED', 'error_code': 'TUESDAY_NOTION_RUNNER_TIMEOUT', 'exit': None}
    try:
        summary = json.loads((done.stdout or '').strip().splitlines()[-1])
    except (IndexError, ValueError):
        summary = {'ok': False, 'status': 'FAILED', 'error_code': 'TUESDAY_NOTION_RUNNER_NO_SUMMARY',
                   'reason': ((done.stderr or '').strip().splitlines()[-1:] or [f'exit {done.returncode}'])[0][:500]}
    return {**summary, 'exit': done.returncode}


def tick(args, *, now=None, env=None, hostname=None, u1=run_u1, notion=run_notion):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    slot = plan(now)
    if slot['mode'] is None:
        return {'status': 'OUTSIDE_WINDOW', 'ok': True}
    verify_runtime(env=env, hostname=hostname)
    out_root = outside_repo(args.out_root, 'out-root')
    for name in ('feed_status_root', 'work_root'):
        outside_repo(getattr(args, name), name.replace('_', '-'))
    node = outside_repo(args.node, 'node')
    if not Path(args.notion_config).is_absolute() or not Path(args.notion_config).is_file():
        raise ValueError('TUESDAY_TICK_NOTION_CONFIG_MISSING')
    if not node.is_file():
        raise ValueError('TUESDAY_TICK_NODE_MISSING')
    out_root.mkdir(parents=True, exist_ok=True)
    # Persistent lock inode next to U1's own lock; never unlinked or stolen.
    fd = os.open(out_root / '.tuesday-scorecard-tick.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'a') as lock:
        if not stat.S_ISREG(os.fstat(lock.fileno()).st_mode):
            raise ValueError('TUESDAY_TICK_LOCK_INVALID')
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'status': 'BUSY', 'ok': True, 'mode': slot['mode']}
        result = {'mode': slot['mode'], 'batch_date': slot['batch_date']}
        if slot['mode'] == 'tuesday':
            # U1 failing does not skip Notion: an earlier round's batch may exist, and a missing
            # batch is still recorded as a failed attempt in feed-status by the JP-65 runner.
            result['u1'] = u1(str(node), out_root)
        result['notion'] = notion(str(node), out_root / slot['batch_date'], args)
        # A failed U1 on Tuesday is a failed round even when an earlier batch was already written,
        # so systemd shows it (e.g. U1 "既有批次來源漂移" at 18:15 while Notion says ALREADY_DONE).
        result['ok'] = bool(result['notion'].get('ok')) and result.get('u1', {'ok': True}).get('ok') is True
        result['status'] = result['notion'].get('status') or ('DONE' if result['ok'] else 'FAILED')
        return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--out-root', required=True, help='U1 輸出根目錄；批次在 <out-root>/<週二日期>')
    parser.add_argument('--feed-status-root', required=True)
    parser.add_argument('--work-root', required=True)
    parser.add_argument('--notion-config', required=True)
    parser.add_argument('--node', required=True)
    args = parser.parse_args(argv)
    try:
        result = tick(args)
    except ValueError as error:
        result = {'status': 'REFUSED', 'ok': False, 'error_code': str(error)}
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result.get('ok') else 2


if __name__ == '__main__':
    sys.exit(main())

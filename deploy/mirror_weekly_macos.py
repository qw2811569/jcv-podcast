"""Shared pinned launchd preparation; no activation and no legacy state writes."""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import tempfile

JP90_WRAPPER = 'deploy/drive-feed-launchd-wrapper.py'
ENTRY = 'deploy/mirror-weekly-launchd-entry.py'
CUTOVER = 'podcast/tools/lib/mirror_cutover.py'
MAC_FILES = (JP90_WRAPPER, ENTRY, CUTOVER, 'podcast/tools/drive-cycle.py',
             'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/feed-status.py',
             'podcast/tools/lib/drive-session/readonly-apps-client.py', 'podcast/tools/lib/workspace_roots.py')
DEFAULT_MAC_NODE_BIN = Path('/Volumes/JCV-Projects/runtime/_toolchains/node-v24.13.1/bin')
DEFAULT_MAC_ENV_REL = Path('.config/jcv/portfolio-dashboard/portfolio-runtime.env')
DEFAULT_MAC_TRACKING_FILE = Path('/Volumes/JCV-Projects/runtime/jcv-podcast/.tmp/runtime-dependencies/workspace/docs/podcast/tracking-universe.md')
JOB_ENV_KEYS = {
    'blocked-data-mirror': ('HOME', 'TZ', 'PATH', 'PODCAST_TRACKING_FILE', 'PODCAST_ENV_FILE', 'NODE_OPTIONS'),
    'weekly-market': ('HOME', 'TZ', 'PATH', 'PODCAST_ENV_FILE', 'NODE_OPTIONS'),
}


def schedule(job):
    start, end = {'blocked-data-mirror': (8*60+10, 23*60+40),
                  'weekly-market': (18*60+20, 20*60+50)}[job]
    return tuple((day, *divmod(minute, 60)) for day in range(5) for minute in range(start, end+1, 30))


def safe(path):
    if not path.is_absolute() or '..' in path.parts or any(p.is_symlink() for p in (path, *path.parents)):
        raise ValueError('UNSAFE_MAC_PATH: '+str(path))
    return path


def check_outside_dev_app(path, home):
    if not path.is_absolute() or '..' in path.parts:
        raise ValueError('ABSOLUTE_MAC_RUNTIME_PATHS_REQUIRED')
    raw_forbidden = (home / 'app', Path('/Volumes/JCV-Projects/app'))
    forbidden = tuple(dict.fromkeys((*raw_forbidden, *(Path(os.path.realpath(p)) for p in raw_forbidden))))
    for candidate in (path, Path(os.path.realpath(path))):
        for dev_root in forbidden:
            if candidate == dev_root or candidate.is_relative_to(dev_root):
                raise ValueError('MAC_PATH_MUST_BE_OUTSIDE_DEV_APP_TREE: ' + str(path))
    return path


def agent(job, root, sums, blobs, home, python, path, tracking_file, env_file, feed_runs, content):
    slots = schedule(job)
    env_keys = JOB_ENV_KEYS[job]
    # Execute the exact committed JP-90 wrapper in a separate namespace without
    # running its CLI; reuse its verified-release and supervised process runner.
    base = {'__name__': 'jp90_shared_wrapper'}
    wrapper = (f'base = {base!r}\nexec({blobs[JP90_WRAPPER].decode()!r}, base)\n'
               f'globals().update({{k: v for k, v in base.items() if not k.startswith("__")}})\n'
               f'base.update(SCHEDULE={slots!r}, MAX_SECONDS=5700, ENV_KEYS={env_keys!r})\n'
               'MAX_SECONDS = base["MAX_SECONDS"]\nENV_KEYS = base["ENV_KEYS"]\n' + blobs[ENTRY].decode())
    state = home/'.local/state/jcv-podcast/blocked-data-mirror'
    tool = {'blocked-data-mirror': 'blocked-data-mirror.py', 'weekly-market': 'weekly-market-materials.py'}[job]
    args = ['podcast/tools/'+tool, '--root', str(state), '--upload']
    if job == 'blocked-data-mirror':
        args += ['--feed-runs-root', str(feed_runs), '--content-root', str(content)]
    label = 'jcv-podcast-'+job
    env_values = {
        'HOME': str(home),
        'TZ': 'Asia/Taipei',
        'PATH': path,
        'PODCAST_ENV_FILE': str(env_file),
        'NODE_OPTIONS': '--max-old-space-size=3072',
    }
    if job == 'blocked-data-mirror':
        env_values['PODCAST_TRACKING_FILE'] = str(tracking_file)
    env_vars = {key: env_values[key] for key in env_keys}
    env_vars['PYTHONDONTWRITEBYTECODE'] = '1'
    return plistlib.dumps({'Label': label,
        'ProgramArguments': [str(python), '-I', '-B', '-c', wrapper, str(root), sums, json.dumps(args)],
        'StartCalendarInterval': [{'Weekday': d+1, 'Hour': h, 'Minute': m} for d,h,m in slots],
        'EnvironmentVariables': env_vars,
        'Umask': 0o077,
        'StandardOutPath': str(state/'logs'/(job+'.stdout.log')),
        'StandardErrorPath': str(state/'logs'/(job+'.stderr.log'))}).decode()


def tree_files(root):
    result = set()
    for path in root.rglob('*'):
        safe(path)
        if path.is_file():result.add(path.relative_to(root))
        elif not path.is_dir():raise ValueError('UNSAFE_TREE_ENTRY: '+str(path))
    return result


def check_existing_release(dest, blobs):
    names = {Path(rel) for rel in blobs}
    dirs = {parent for rel in names for parent in rel.parents}
    extra = sorted(str(path.relative_to(dest)) for path in dest.rglob('*')
                   if path.relative_to(dest) not in names | dirs)
    if extra:raise ValueError('UNLISTED_RELEASE_ENTRY: '+', '.join(extra))
    if tree_files(dest) != names or any((dest/rel).read_bytes() != raw for rel,raw in blobs.items()):
        raise ValueError('EXISTING_PIN_DRIFT')


def prepare_state(state, source, release_sha, cutover):
    safe(state); marker = safe(state/'cutover.json')
    safe(state/'logs')
    for name in ('blocked-data-mirror.stdout.log', 'blocked-data-mirror.stderr.log',
                 'weekly-market.stdout.log', 'weekly-market.stderr.log'):
        safe(state/'logs'/name)
    for name in ('state', 'batches', 'data-cache', 'mirror.lock'):
        safe(state/name)
    if marker.exists():
        cutover.verify_marker(state)
    else:
        source = safe(source)
        if state == source or state.is_relative_to(source) or source.is_relative_to(state):
            raise ValueError('CUTOVER_REQUIRES_SEPARATE_MAC_COPY')
        expected = cutover.evidence(source)
        if cutover.evidence(state) != expected:
            raise ValueError('MAC_CUTOVER_COPY_MISMATCH')
        # These three trees are the shared history. Refuse an empty/partial
        # cutover, including lost DONE receipts or unresolved intents.
        for tree in ('state', 'batches', 'data-cache'):
            if not safe(source/tree).is_dir() or not safe(state/tree).is_dir():
                raise ValueError('MAC_CUTOVER_COPY_REQUIRED: '+tree)
        old_files = {Path(tree)/rel for tree in ('state','batches','data-cache') for rel in tree_files(source/tree)}
        new_files = {Path(tree)/rel for tree in ('state','batches','data-cache') for rel in tree_files(state/tree)}
        if old_files != new_files:
            raise ValueError('MAC_CUTOVER_COPY_MISMATCH: extra='+str(sorted(map(str,new_files-old_files)))+
                             '; missing='+str(sorted(map(str,old_files-new_files))))
        for rel in sorted(old_files):
            if cutover.sha(source/rel) != cutover.sha(state/rel):
                raise ValueError('MAC_CUTOVER_COPY_MISMATCH: '+str(rel))
        with os.fdopen(os.open(marker, os.O_WRONLY|os.O_CREAT|os.O_EXCL, 0o600), 'w') as out:
            json.dump({'schema': cutover.SCHEMA, 'source': str(source), 'old_state_copied': True,
                       'time_utc': dt.datetime.now(dt.timezone.utc).isoformat(), 'release_sha': release_sha,
                       'legacy_evidence': expected}, out, indent=2)
    (state/'logs').mkdir(mode=0o700, exist_ok=True)


def prepare(job, files, a, home=None):
    home = safe(home or Path.home())
    sha = a.commit
    if not re.fullmatch('[0-9a-f]{40}', sha):
        raise ValueError('EXACT_COMMIT_REQUIRED')
    releases = safe(a.releases_root or home/f'.local/share/jcv-podcast/{job}/releases')
    units = safe(a.unit_output or home/'Library/LaunchAgents')
    python = a.python
    runtime_path = a.runtime_path or ':'.join((str(DEFAULT_MAC_NODE_BIN), '/opt/homebrew/bin', '/usr/local/bin',
                                               '/usr/bin', '/bin', '/usr/sbin', '/sbin'))
    env_file = check_outside_dev_app(a.env_file or (home / DEFAULT_MAC_ENV_REL), home)
    if job == 'blocked-data-mirror':
        tracking_file = getattr(a, 'tracking_file', None) or (
            a.workspace_root / 'docs/podcast/tracking-universe.md'
            if getattr(a, 'workspace_root', None) is not None
            else DEFAULT_MAC_TRACKING_FILE
        )
        check_outside_dev_app(tracking_file, home)
    else:
        tracking_file = None
    feed_runs = getattr(a, 'feed_runs_root', None) or home/'.local/state/jcv-podcast/drive-feed/runs'
    content = getattr(a, 'content_root', None) or home/'.local/state/jcv-podcast/blocked-data-mirror/content'
    safe(feed_runs); safe(content)
    if content.exists() and not content.is_dir():
        raise ValueError('MAC_CONTENT_MUST_BE_OUTSIDE_P1_WORKSPACE')
    if not all(p.is_absolute() for p in (python, env_file, *(Path(p) for p in runtime_path.split(':')))):
        raise ValueError('ABSOLUTE_MAC_RUNTIME_PATHS_REQUIRED')

    def git(*args):
        return subprocess.check_output(['/usr/bin/git','--no-replace-objects','-C',str(a.repository),*args],
            env={'PATH':'/usr/bin:/bin','LANG':'C','LC_ALL':'C','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null'})
    if git('rev-parse',sha+'^{commit}').decode().strip() != sha:
        raise ValueError('INVALID_COMMIT')
    if git('status','--porcelain=v1','--untracked-files=all'):
        raise ValueError('MAC_INSTALL_REQUIRES_CLEAN_WORKTREE')
    blobs = {}
    for rel in dict.fromkeys((*files, *MAC_FILES)):
        if git('ls-tree',sha,'--',rel).split(b' ',1)[0] not in (b'100644', b'100755'):
            raise ValueError('SOURCE_NOT_REGULAR: '+rel)
        blobs[rel] = git('show',sha+':'+rel)
    digest = lambda b: hashlib.sha256(b).hexdigest()
    sums = ''.join(digest(raw)+'  '+rel+'\n' for rel,raw in sorted(blobs.items())).encode()
    blobs['SHA256SUMS'] = sums
    dest = safe(releases/sha)
    plist = agent(job, dest, digest(sums), blobs, home, python, runtime_path, tracking_file, env_file, feed_runs, content)
    result = {'status': 'DRY_RUN' if a.dry_run else 'PREPARED_ONLY', 'activated': False,
              'release_sha': sha, 'source_root': str(dest), 'unit_output': str(units)}
    if a.dry_run:
        return {**result, 'plist': plist}
    if sys.platform != 'darwin':
        raise ValueError('MAC_INSTALL_REQUIRES_DARWIN')
    state = home/'.local/state/jcv-podcast/blocked-data-mirror'
    backup = Path('/Volumes/JCV-Projects/jcv-code-dev')
    if any(p.is_relative_to(backup) for p in (state, dest, units, content)):
        raise ValueError('MAC_INSTALL_MUST_BE_OUTSIDE_P1_AND_BACKUP')
    for p in (state, dest, units, content):
        check_outside_dev_app(p, home)
    target = safe(units/('jcv-podcast-'+job+'.plist'))
    if target.exists():
        raise ValueError('EXISTING_LAUNCH_AGENT_STOP')
    # Use the exact committed cutover logic rather than the working tree.
    from types import ModuleType
    cutover = ModuleType('mirror_cutover')
    exec(compile(blobs[CUTOVER], CUTOVER, 'exec'), cutover.__dict__)
    if dest.exists():
        check_existing_release(dest, blobs)
    prepare_state(state, cutover.LEGACY_ROOT, sha, cutover)
    if not dest.exists():
        releases.mkdir(parents=True, exist_ok=True)
        stage = Path(tempfile.mkdtemp(prefix='.stage-',dir=releases))
        for rel, raw in blobs.items():
            p = stage/rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(raw); p.chmod(0o444)
        for p in sorted(stage.rglob('*'), reverse=True):
            if p.is_dir():p.chmod(0o555)
        stage.chmod(0o555)
        os.rename(stage,dest)
    units.mkdir(parents=True, exist_ok=True)
    with target.open('x') as out:out.write(plist)
    return result


def add_args(parser):
    parser.add_argument('--platform', choices=('systemd','macos'), default='macos' if sys.platform=='darwin' else 'systemd')
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--python', type=Path, default=Path('/opt/homebrew/bin/python3'))
    parser.add_argument('--runtime-path')
    parser.add_argument('--env-file', type=Path)
    parser.add_argument('--tracking-file', type=Path, help='Formal tracking-universe.md path (macOS blocked-data-mirror only)')

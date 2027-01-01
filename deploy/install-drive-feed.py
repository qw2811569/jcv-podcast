#!/usr/bin/env python3
"""Materialize committed feed dependencies; prepare units without installing/enabling them."""
import sys
sys.dont_write_bytecode = True
import argparse, ast, datetime, hashlib, json, os, plistlib, posixpath, pwd, re, runpy, stat, subprocess, tempfile
from pathlib import Path

FILES = (
    'podcast/tools/lib/workspace_roots.py', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/pinned-python.json', 'podcast/tools/lib/pinned_python.py',
    'podcast/tools/lib/pinned-python.mjs', 'podcast/tools/check-pinned-python-tls.py',
    'podcast/tools/lib/feed-status.py',
    'podcast/tools/lib/codex_refusal.py',
    'podcast/tools/lib/drive_api_uploader.py',  # JP-23: the feed's only Drive writer
    'podcast/tools/drive-batch-receipt.py', 'podcast/tools/drive-batch-plan.mjs',  # QOP-28: batch arrival check after a DONE feed
    'podcast/tools/lib/drive-session/bridge-local-config.mjs',
    'podcast/tools/episode-types.json', 'podcast/tools/drive-cycle.py', 'podcast/tools/wait-drive-session.py',
    'podcast/tools/read-drive-formal-inputs.mjs', 'podcast/tools/prepare-drive-session.mjs',
    'podcast/tools/lib/drive-session/bridge-exec.mjs', 'podcast/tools/lib/drive-session/formal-reader.py',
    'podcast/tools/lib/drive-session/ig-patrol-reader.py',
    'podcast/tools/lib/card-registry-source.mjs',
    'podcast/tools/lib/tls-alert-hint.mjs',
    'podcast/tools/send-ops-alert.mjs', 'podcast/tools/lib/telegram-transport.mjs',
    'podcast/tools/lib/telegram-channel-config.mjs',
    'podcast/tools/lib/drive-session/card-materials.mjs',
    'podcast/tools/lib/drive-session/start-here-gaps.mjs',
    'podcast/tools/lib/research-mainline-statuses.mjs',
    'podcast/tools/lib/friday-release-route.mjs', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/drive-session/readonly-apps-client.py',
    'podcast/tools/lib/market-closure.mjs', 'podcast/tools/lib/previous-friday.mjs', 'deploy/briefs/podcast-drive-feed.md',
    'podcast/tools/build-ambush-data.py',
    'podcast/tools/lib/shared_rules.py', 'podcast/tools/lib/shared-rules.json',
    'podcast/tools/lib/emergency-closures.json', 'podcast/tools/lib/emergency-closures.mjs',
    'podcast/tools/lib/calendar-date.mjs',
    'podcast/tools/lib/episode-artifacts.mjs',
    'podcast/tools/lib/sha256.mjs',
    'podcast/tools/lib/scorecard-window.mjs',
    'podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2026.json',
    'podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2027.json',
    'podcast/tools/strategy-brain/jcv_brain.py', 'podcast/tools/weekly_groups_official.py', 'podcast/tools/weekly-groups.py',
    'podcast/data/ordinary-share-rule.json',
    'deploy/systemd-user/jcv-podcast-drive-feed.service', 'deploy/systemd-user/jcv-podcast-drive-feed.timer',
    *('podcast/'+name for name in ('editorial-method.md','voice-profile-奎叔.md','voice-lexicon-奎叔.md','audience-and-tone.md','pre-write-transcript-review.md')),
    *('podcast/method/'+name for name in ('app-card-rules.md','app-writing-rules.md','delivery-contract.md')),
)
MAC_WRAPPER = 'deploy/drive-feed-launchd-wrapper.py'
CUTOVER_SOURCE = 'jcv-code-dev 已停機；舊 state 備份在 /Volumes/JCV-Projects/jcv-code-dev/local/state/jcv-podcast/drive-feed，不搬'
TELEGRAM_CHANNEL = 'data/production-notify/telegram-channel.json'
# The single host configuration entry for the Mac feed (PD-owned, outside every repo).
# Only its path/owner/mode are checked here; it is never opened, read or hashed.
MAC_CONFIG_ENTRY = '.config/jcv/portfolio-dashboard/portfolio-runtime.env'
# The only approved Mac release location for the SSD formal runtime (same constant as the wrapper).
MAC_RELEASES_ROOT = Path('/Volumes/JCV-Projects/runtime/jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases')
EXPECTED_PYTHON_VERSION = '3.14.11'


def _resolve_macos_python(repo_root):
    mod = repo_root / 'podcast/tools/lib/pinned_python.py'
    if not mod.is_file() or mod.is_symlink():
        raise ValueError('PINNED_PYTHON_MISSING: 找不到 podcast/tools/lib/pinned_python.py')
    ns = runpy.run_path(str(mod))
    try:
        return Path(ns['resolve_pinned_python'](repo_root=repo_root, notify=False))
    except ns['PinnedPythonError'] as exc:
        raise ValueError(str(exc)) from None


def _verify_python_version(python_path):
    if not python_path.is_absolute() or not python_path.is_file() or not os.access(python_path, os.X_OK):
        raise ValueError(f'PINNED_PYTHON_MISSING: {python_path}')
    try:
        proc = subprocess.run([str(python_path), '-I', '-c', 'import sys; print(".".join(map(str, sys.version_info[:3])))'],
                              capture_output=True, text=True, timeout=15, check=True)
    except (OSError, subprocess.SubprocessError) as exc:
        raise ValueError(f'PINNED_PYTHON_UNRUNNABLE: {python_path} ({type(exc).__name__})') from None
    version = proc.stdout.strip()
    if version != EXPECTED_PYTHON_VERSION:
        raise ValueError(f'PINNED_PYTHON_VERSION_MISMATCH: expected {EXPECTED_PYTHON_VERSION}, got {version!r}')


def mac_config_entry(home):
    return home / MAC_CONFIG_ENTRY


def check_config_entry(path):
    """lstat-only: a real 0600 file owned by this uid in a real 0700 directory."""
    if not path.is_absolute() or any(p.is_symlink() for p in (path, *path.parents)):
        raise ValueError('MAC_CONFIG_ENTRY_UNSAFE')
    try:
        info, parent = path.lstat(), path.parent.lstat()
    except FileNotFoundError:
        raise ValueError('MAC_CONFIG_ENTRY_MISSING') from None
    except OSError:
        raise ValueError('MAC_CONFIG_ENTRY_UNREADABLE') from None
    # Installer view only (metadata). Effective ACL and an open() by the job identity are the
    # wrapper's --probe-config; this result alone is not read-permission evidence.
    if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.getuid() \
            or not stat.S_ISDIR(parent.st_mode) or stat.S_IMODE(parent.st_mode) != 0o700 or parent.st_uid != os.getuid():
        raise ValueError('MAC_CONFIG_ENTRY_UNSAFE')
    return 'OK'

def materialize(repository, release_sha, releases_root, unit_output, *, mac=None, telegram_channel=None, dry_run=False,
                approved_releases_root=MAC_RELEASES_ROOT):
    # approved_releases_root is an import-API test seam only; the CLI never passes it.
    if not re.fullmatch('[0-9a-f]{40}', release_sha): raise ValueError('EXACT_RELEASE_SHA_REQUIRED')
    if mac and releases_root != approved_releases_root:
        raise ValueError('MAC_RELEASES_ROOT_NOT_APPROVED')
    if mac:
        _verify_python_version(Path(mac['python']))
    for p in (releases_root, unit_output):
        if not p.is_absolute() or any(x.is_symlink() for x in (p,*p.parents)) or not re.fullmatch(r'[/A-Za-z0-9_.-]+',str(p)):
            raise ValueError('UNSAFE_INSTALL_PATH')
    def git(*args):
        return subprocess.check_output(['git','--no-replace-objects','-C',str(repository),*args],stderr=subprocess.DEVNULL,
            env={'PATH':'/usr/bin:/bin','LANG':'C','LC_ALL':'C','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null'})
    if git('rev-parse',release_sha+'^{commit}').decode().strip()!=release_sha: raise ValueError('RELEASE_COMMIT_REQUIRED')
    if mac and git('status', '--porcelain=v1', '--untracked-files=all'):
        raise ValueError('MAC_INSTALL_REQUIRES_CLEAN_WORKTREE')
    blobs={}
    for rel in (*FILES, *((MAC_WRAPPER,) if mac else ())):
        mode=git('ls-tree',release_sha,'--',rel).decode().split(' ',1)[0]
        if mode not in ('100644','100755'):raise ValueError('RELEASE_FILE_MISSING_OR_UNSAFE: '+rel)
        blobs[rel]=git('show',release_sha+':'+rel)
    # Materialize immutable renderer data, never execute it. The card module is
    # the authority for both the template commit and entry paths.
    module=blobs['podcast/tools/lib/drive-session/card-materials.mjs'].decode()
    template_commit=re.search(r"REPO_TEMPLATE_COMMIT = '([0-9a-f]{40})'",module).group(1)
    entries=re.search(r'const REPO_TEMPLATE_ENTRIES = \{(.*?)\n\}',module,re.S).group(1)
    pending=re.findall(r"'([^']+)'",entries)
    while pending:
        relative=pending.pop()
        if not re.fullmatch(r'tools/[A-Za-z0-9_./-]+\.(?:mjs|json)',relative) or '..' in Path(relative).parts:
            raise ValueError('REPO_TEMPLATE_UNSAFE_PATH')
        target='repo-standard/'+template_commit+'/'+relative
        if target in blobs:continue
        mode=git('ls-tree',template_commit,'--','podcast/'+relative).decode().split(' ',1)[0]
        if mode not in ('100644','100755'):raise ValueError('REPO_TEMPLATE_MISSING_OR_UNSAFE')
        raw=git('show',template_commit+':podcast/'+relative)
        if len(raw)>8*1024*1024:raise ValueError('REPO_TEMPLATE_CAPACITY')
        blobs[target]=raw
        for dependency in re.findall(r'''(?:from\s*|import\s*)['"]([^'"]+)['"]''',raw.decode()):
            if dependency.startswith('.'):
                pending.append(posixpath.normpath(posixpath.join(posixpath.dirname(relative),dependency)))
        if len(blobs)>len(FILES)+150:raise ValueError('REPO_TEMPLATE_CAPACITY')
    digest=lambda raw:hashlib.sha256(raw).hexdigest()
    manifest={'schema':'jcv-podcast-drive-feed-source/v1','release_sha':release_sha,
        'files':[{'path':rel,'bytes':len(raw),'sha256':digest(raw)} for rel,raw in sorted(blobs.items())]}
    blobs['source-manifest.json']=(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n').encode()
    sums=''.join(digest(raw)+'  '+rel+'\n' for rel,raw in sorted(blobs.items())).encode()
    blobs['SHA256SUMS']=sums
    destination=releases_root/release_sha
    result = {'status':'DRY_RUN' if dry_run else 'PREPARED_ONLY','release_sha':release_sha,'source_root':str(destination),
              'files':len(manifest['files']),'sums_sha256':digest(sums),'unit_output':str(unit_output),'activated':False}
    if mac:
        if mac['env_file'] != mac_config_entry(mac['home']):
            raise ValueError('MAC_CONFIG_ENTRY_NOT_CANONICAL')
        try:
            result['config_entry'] = check_config_entry(mac['env_file'])
        except ValueError as error:
            if not dry_run:
                raise
            result['config_entry'] = str(error)
        channel = mac_channel_target(mac['home'], telegram_channel)
        if telegram_channel is None and not channel.is_file():
            result['warning'] = 'MAC_TELEGRAM_CHANNEL_NOT_CONFIGURED: local state only; STOP uses the formal podcast root'
        name = 'jcv-podcast-drive-feed.plist'
        # Directory identities are taken here, by the trusted installer, from the real directories
        # (never by the release itself). Until HA installs the clone and release they stay pending.
        clone = approved_releases_root.parents[4]
        agent = lambda pins: {name: launch_agent(destination, digest(sums), blobs[MAC_WRAPPER].decode(),
                                                 directory_pins=pins, **mac)}
        result['directory_pins'] = 'PENDING_HA_INSTALL'
        candidates = agent('PENDING_HA_INSTALL')
        if not dry_run and (clone.is_symlink() or not clone.is_dir()):
            raise ValueError('MAC_FORMAL_CLONE_MISSING: HA installs the formal clone first; never pre-created here')
    else:
        candidates = {name: blobs['deploy/systemd-user/'+name].decode().replace('@SOURCE_ROOT@',str(destination))
                      .replace('@SOURCE_SUMS_SHA256@',digest(sums))
                      for name in ('jcv-podcast-drive-feed.service','jcv-podcast-drive-feed.timer')}
    if dry_run:
        return {**result, 'candidates': candidates}
    releases_root.mkdir(parents=True,exist_ok=True)
    if destination.exists() or destination.is_symlink():
        if destination.is_symlink() or any((destination/rel).is_symlink() or not (destination/rel).is_file()
            or (destination/rel).read_bytes()!=raw for rel,raw in blobs.items()):
            raise ValueError('EXISTING_PIN_DRIFT_STOP')
    else:
        stage=Path(tempfile.mkdtemp(prefix='.stage-',dir=releases_root))
        for rel,raw in blobs.items():
            p=stage/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(raw);p.chmod(0o444)
        for p in sorted(stage.rglob('*'),reverse=True):
            if p.is_dir():p.chmod(0o555)
        stage.chmod(0o555)
        os.rename(stage,destination)
    if mac:
        pins = f'release={destination.lstat().st_ino},clone={clone.lstat().st_ino}'
        result['directory_pins'] = pins
        candidates = agent(pins)
    # Never overwrite either an old unit candidate or an installed unit.
    unit_output.mkdir(parents=True,exist_ok=True)
    if mac:
        prepare_mac_state(mac['home'], release_sha)
        if telegram_channel is not None and not channel.is_symlink():
            channel.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            channel.symlink_to(telegram_channel)
    for name, raw in candidates.items():
        target=unit_output/name
        with target.open('x') as output:output.write(raw)
    return result


def mac_channel_target(home, source):
    target = home / '.local/state/jcv-podcast/drive-feed' / TELEGRAM_CHANNEL
    if source is not None:
        if (not source.is_absolute() or any(p.is_symlink() for p in (source, *source.parents))
                or not source.is_file() or source.resolve() == target):
            raise ValueError('MAC_TELEGRAM_CHANNEL_REQUIRES_ABSOLUTE_REGULAR_CONFIG')
        if any(p.is_symlink() for p in target.parents):
            raise ValueError('UNSAFE_MAC_TELEGRAM_CHANNEL_TARGET')
        if (target.exists() or target.is_symlink()) and not (target.is_symlink() and target.readlink() == source):
            raise ValueError('MAC_TELEGRAM_CHANNEL_ALREADY_CONFIGURED')
    return target


def prepare_mac_state(home, release_sha):
    state = home / '.local/state/jcv-podcast/drive-feed'
    marker = state/'cutover.json'
    if any(p.is_symlink() for p in (*state.parents, state, marker, state/'state', state/'runs',
                                    state/'logs', state/'logs/stdout.log', state/'logs/stderr.log')):
        raise ValueError('UNSAFE_MAC_STATE_PATH')
    if not marker.exists() and any(p.exists() for p in (state/'state', state/'runs')):
        raise ValueError('EXISTING_MAC_STATE_REQUIRES_CUTOVER_REVIEW')
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not marker.exists():
        with marker.open('x') as output:
            json.dump({'schema': 'drive-feed-cutover/v1', 'time_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                       'release_sha': release_sha, 'source': CUTOVER_SOURCE, 'old_state_copied': False}, output, ensure_ascii=False)
    elif json.loads(marker.read_bytes()).get('schema') != 'drive-feed-cutover/v1':
        raise ValueError('MAC_CUTOVER_MARKER_INVALID')
    for name in ('state', 'runs', 'logs'):
        (state/name).mkdir(exist_ok=True, mode=0o700)


def launch_agent(destination, sums_sha, wrapper, *, home, python, runtime_path, workspace, env_file, directory_pins):
    if any(not p.is_absolute() for p in (home, python, workspace, env_file)) \
            or any(not Path(part).is_absolute() for part in runtime_path.split(':')):
        raise ValueError('ABSOLUTE_MAC_RUNTIME_PATHS_REQUIRED')
    schedule, = (ast.literal_eval(node.value) for node in ast.parse(wrapper).body if isinstance(node, ast.Assign)
                 and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name) and node.targets[0].id == 'SCHEDULE')
    if schedule != ((2, 15, 35), (4, 15, 35), (4, 18, 40)):
        raise ValueError('INVALID_MAC_SCHEDULE')
    state = home / '.local/state/jcv-podcast/drive-feed'
    return plistlib.dumps({
        'Label': 'jcv-podcast-drive-feed',
        'ProgramArguments': [str(python), '-I', '-c', wrapper, str(destination), sums_sha, str(state), directory_pins],
        'WorkingDirectory': str(destination),
        'StartCalendarInterval': [{'Weekday': (day + 1) % 7, 'Hour': hour, 'Minute': minute}
                                  for day, hour, minute in schedule],
        'EnvironmentVariables': {'HOME': str(home), 'TZ': 'Asia/Taipei', 'PATH': runtime_path,
                                 'PODCAST_WORKSPACE_ROOT': str(workspace), 'PODCAST_ENV_FILE': str(env_file),
                                 'NODE_OPTIONS': '--max-old-space-size=3072'},
        'Umask': 0o077,
        'StandardOutPath': str(state/'logs/stdout.log'),
        'StandardErrorPath': str(state/'logs/stderr.log'),
    }).decode()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repository',type=Path,required=True)
    parser.add_argument('--release-sha',required=True)
    parser.add_argument('--releases-root',type=Path,help='systemd: default ~/.local/share/jcv-podcast/drive-feed/releases; macOS: only '+str(MAC_RELEASES_ROOT))
    parser.add_argument('--unit-output',type=Path)
    parser.add_argument('--platform',choices=('systemd','macos'),default='macos' if sys.platform=='darwin' else 'systemd')
    parser.add_argument('--dry-run',action='store_true',help='Print candidates only, without creating files or activating anything')
    parser.add_argument('--workspace-root',type=Path)
    parser.add_argument('--env-file',type=Path,help='macOS: optional; must equal ~/'+MAC_CONFIG_ENTRY+' (the only accepted entry)')
    parser.add_argument('--telegram-channel-config', type=Path, help='macOS: link an existing Telegram channel JSON; never read its contents here')
    parser.add_argument('--runtime-path',default=f'{Path.home()}/.nvm/versions/node/v24.13.1/bin:{Path.home()}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin')
    args=parser.parse_args()
    mac = None
    if args.platform == 'macos':
        if not args.workspace_root:
            parser.error('macOS requires --workspace-root')
        if (args.releases_root or MAC_RELEASES_ROOT) != MAC_RELEASES_ROOT:
            parser.error('MAC_RELEASES_ROOT_NOT_APPROVED: macOS releases live only in '+str(MAC_RELEASES_ROOT))
        args.releases_root = MAC_RELEASES_ROOT
        agents = Path(pwd.getpwuid(os.getuid()).pw_dir)/'Library/LaunchAgents'
        if args.unit_output is None or not args.unit_output.is_absolute() \
                or Path(os.path.abspath(args.unit_output)) == agents or agents in Path(os.path.abspath(args.unit_output)).parents:
            parser.error('MAC_UNIT_OUTPUT_MUST_BE_ISOLATED: give --unit-output outside ~/Library/LaunchAgents; HA installs the reviewed plist')
        home = Path.home()
        if not args.dry_run and home != Path(pwd.getpwuid(os.getuid()).pw_dir):
            parser.error('macOS install requires HOME to be the account home')
        env_file = args.env_file or mac_config_entry(home)
        if env_file != mac_config_entry(home):
            parser.error('MAC_CONFIG_ENTRY_NOT_CANONICAL: --env-file must be ~/'+MAC_CONFIG_ENTRY)
        mac = dict(home=home, python=None, runtime_path=args.runtime_path,
                   workspace=args.workspace_root, env_file=env_file)
    elif args.unit_output is None or args.telegram_channel_config is not None:
        parser.error('systemd requires --unit-output and does not accept --telegram-channel-config')
    else:
        args.releases_root = args.releases_root or Path.home()/'.local/share/jcv-podcast/drive-feed/releases'
    try:
        if mac:
            mac['python'] = _resolve_macos_python(Path(__file__).resolve().parents[1])
            if not args.dry_run:
                os.umask(0o077)
        result = materialize(args.repository,args.release_sha,args.releases_root,
                             args.unit_output, mac=mac,
                             telegram_channel=args.telegram_channel_config, dry_run=args.dry_run)
        if args.dry_run:
            for raw in result.pop('candidates').values():
                print(raw, end='')
            print(json.dumps(result), file=sys.stderr)
        else:
            print(json.dumps(result))
    except (ValueError,OSError,subprocess.CalledProcessError) as error:
        print('STOPPED: '+str(error),file=sys.stderr);return 2
    return 0
if __name__=='__main__':sys.exit(main())

#!/usr/bin/env python3
"""Materialize committed feed dependencies; prepare units without installing/enabling them."""
import sys
sys.dont_write_bytecode = True
import argparse, hashlib, json, os, plistlib, posixpath, re, runpy, subprocess, tempfile
from pathlib import Path

FILES = (
    'podcast/tools/lib/workspace_roots.py', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/feed-status.py',
    'podcast/tools/lib/codex_refusal.py',
    'podcast/tools/lib/drive-session/bridge-local-config.mjs',
    'podcast/tools/episode-types.json', 'podcast/tools/drive-cycle.py', 'podcast/tools/wait-drive-session.py',
    'podcast/tools/read-drive-formal-inputs.mjs', 'podcast/tools/prepare-drive-session.mjs',
    'podcast/tools/lib/drive-session/bridge-exec.mjs', 'podcast/tools/lib/drive-session/formal-reader.py',
    'podcast/tools/lib/drive-session/ig-patrol-reader.py',
    'podcast/tools/lib/card-registry-source.mjs',
    'podcast/tools/send-ops-alert.mjs', 'podcast/tools/lib/telegram-transport.mjs',
    'podcast/tools/lib/telegram-channel-config.mjs',
    'podcast/tools/lib/drive-session/card-materials.mjs',
    'podcast/tools/lib/friday-release-route.mjs', 'podcast/tools/lib/workspace-roots.mjs',
    'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/drive-session/readonly-apps-client.py',
    'podcast/tools/lib/market-closure.mjs', 'podcast/tools/lib/previous-friday.mjs', 'deploy/briefs/podcast-drive-feed.md',
    'deploy/systemd-user/jcv-podcast-drive-feed.service', 'deploy/systemd-user/jcv-podcast-drive-feed.timer',
    *('podcast/'+name for name in ('editorial-method.md','voice-profile-奎叔.md','voice-lexicon-奎叔.md','audience-and-tone.md','pre-write-transcript-review.md')),
    *('podcast/method/'+name for name in ('app-card-rules.md','app-writing-rules.md','delivery-contract.md')),
)

def materialize(repository, release_sha, releases_root, unit_output, *, mac=None, dry_run=False):
    if not re.fullmatch('[0-9a-f]{40}', release_sha): raise ValueError('EXACT_RELEASE_SHA_REQUIRED')
    for p in (releases_root, unit_output):
        if not p.is_absolute() or any(x.is_symlink() for x in (p,*p.parents)) or not re.fullmatch(r'[/A-Za-z0-9_.-]+',str(p)):
            raise ValueError('UNSAFE_INSTALL_PATH')
    def git(*args):
        return subprocess.check_output(['git','--no-replace-objects','-C',str(repository),*args],stderr=subprocess.DEVNULL,
            env={'PATH':'/usr/bin:/bin','LANG':'C','LC_ALL':'C','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null'})
    if git('rev-parse',release_sha+'^{commit}').decode().strip()!=release_sha: raise ValueError('RELEASE_COMMIT_REQUIRED')
    blobs={}
    for rel in FILES:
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
        name = 'jcv-podcast-drive-feed.plist'
        candidates = {name: launch_agent(destination, digest(sums), **mac)}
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
    # Never overwrite either an old unit candidate or an installed unit.
    unit_output.mkdir(parents=True,exist_ok=True)
    if mac:
        state = mac['home'] / '.local/state/jcv-podcast/drive-feed'
        if any(p.is_symlink() for p in (state/'logs', *(state/'logs').parents, state/'logs/stdout.log', state/'logs/stderr.log')):
            raise ValueError('UNSAFE_LOG_PATH')
        (state/'logs').mkdir(parents=True, exist_ok=True, mode=0o700)
    for name, raw in candidates.items():
        target=unit_output/name
        with target.open('x') as output:output.write(raw)
    return result


def launch_agent(destination, sums_sha, *, home, python, runtime_path, workspace, env_file):
    if any(not p.is_absolute() for p in (home, python, workspace, env_file)) \
            or any(not Path(part).is_absolute() for part in runtime_path.split(':')):
        raise ValueError('ABSOLUTE_MAC_RUNTIME_PATHS_REQUIRED')
    wrapper = Path(__file__).with_name('drive-feed-launchd-wrapper.py')
    schedule = runpy.run_path(str(wrapper))['SCHEDULE']
    state = home / '.local/state/jcv-podcast/drive-feed'
    return plistlib.dumps({
        'Label': 'jcv-podcast-drive-feed',
        'ProgramArguments': [str(python), '-I', '-c', wrapper.read_text(), str(destination), sums_sha, str(state)],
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
    parser.add_argument('--releases-root',type=Path,default=Path.home()/'.local/share/jcv-podcast/drive-feed/releases')
    parser.add_argument('--unit-output',type=Path)
    parser.add_argument('--platform',choices=('systemd','macos'),default='macos' if sys.platform=='darwin' else 'systemd')
    parser.add_argument('--dry-run',action='store_true',help='Print candidates only, without creating files or activating anything')
    parser.add_argument('--workspace-root',type=Path)
    parser.add_argument('--env-file',type=Path)
    parser.add_argument('--python',type=Path,default=Path('/opt/homebrew/bin/python3'))
    parser.add_argument('--runtime-path',default=f'{Path.home()}/.nvm/versions/node/v24.13.1/bin:{Path.home()}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin')
    args=parser.parse_args()
    mac = None
    if args.platform == 'macos':
        if not args.workspace_root or not args.env_file:
            parser.error('macOS requires --workspace-root and --env-file')
        mac = dict(home=Path.home(), python=args.python, runtime_path=args.runtime_path,
                   workspace=args.workspace_root, env_file=args.env_file)
    elif args.unit_output is None:
        parser.error('systemd requires --unit-output')
    try:
        if mac and not args.dry_run:
            os.umask(0o077)
        result = materialize(args.repository,args.release_sha,args.releases_root,
                             args.unit_output or Path.home()/'Library/LaunchAgents', mac=mac, dry_run=args.dry_run)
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

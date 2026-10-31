#!/usr/bin/env python3
"""Materialize committed feed dependencies; prepare units without installing/enabling them."""
import sys
sys.dont_write_bytecode = True
import argparse, hashlib, json, os, re, subprocess, tempfile
from pathlib import Path

FILES = (
    'podcast/tools/drive-cycle.py', 'podcast/tools/wait-drive-session.py',
    'podcast/tools/read-drive-formal-inputs.mjs', 'podcast/tools/prepare-drive-session.mjs',
    'podcast/tools/lib/drive-session/bridge-exec.mjs', 'podcast/tools/lib/drive-session/formal-reader.py',
    'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/drive-session/readonly-apps-client.py',
    'podcast/tools/lib/market-closure.mjs', 'podcast/tools/lib/previous-friday.mjs', 'deploy/briefs/podcast-drive-feed.md',
    'deploy/systemd-user/jcv-podcast-drive-feed.service', 'deploy/systemd-user/jcv-podcast-drive-feed.timer',
    *('podcast/'+name for name in ('editorial-method.md','voice-profile-奎叔.md','voice-lexicon-奎叔.md','audience-and-tone.md','pre-write-transcript-review.md')),
    *('podcast/method/'+name for name in ('app-card-rules.md','app-writing-rules.md','delivery-contract.md')),
)

def materialize(repository, release_sha, releases_root, unit_output):
    if not re.fullmatch('[0-9a-f]{40}', release_sha): raise ValueError('EXACT_RELEASE_SHA_REQUIRED')
    for p in (releases_root, unit_output):
        if not p.is_absolute() or any(x.is_symlink() for x in (p,*p.parents)) or not re.fullmatch(r'[/A-Za-z0-9_.-]+',str(p)):
            raise ValueError('UNSAFE_INSTALL_PATH')
    def git(*args):
        return subprocess.check_output(['git','-C',str(repository),*args],stderr=subprocess.DEVNULL)
    if git('rev-parse',release_sha+'^{commit}').decode().strip()!=release_sha: raise ValueError('RELEASE_COMMIT_REQUIRED')
    blobs={}
    for rel in FILES:
        mode=git('ls-tree',release_sha,'--',rel).decode().split(' ',1)[0]
        if mode not in ('100644','100755'):raise ValueError('RELEASE_FILE_MISSING_OR_UNSAFE: '+rel)
        blobs[rel]=git('show',release_sha+':'+rel)
    digest=lambda raw:hashlib.sha256(raw).hexdigest()
    manifest={'schema':'jcv-podcast-drive-feed-source/v1','release_sha':release_sha,
        'files':[{'path':rel,'bytes':len(raw),'sha256':digest(raw)} for rel,raw in sorted(blobs.items())]}
    blobs['source-manifest.json']=(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n').encode()
    sums=''.join(digest(raw)+'  '+rel+'\n' for rel,raw in sorted(blobs.items())).encode()
    blobs['SHA256SUMS']=sums
    destination=releases_root/release_sha
    releases_root.mkdir(parents=True,exist_ok=True)
    if destination.exists():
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
    for suffix in ('service','timer'):
        name='jcv-podcast-drive-feed.'+suffix
        raw=blobs['deploy/systemd-user/'+name].decode().replace('@SOURCE_ROOT@',str(destination)).replace('@SOURCE_SUMS_SHA256@',digest(sums))
        target=unit_output/name
        with target.open('x') as output:output.write(raw)
    return {'status':'PREPARED_ONLY','release_sha':release_sha,'source_root':str(destination),
            'files':len(FILES),'sums_sha256':digest(sums),'unit_output':str(unit_output),'activated':False}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repository',type=Path,required=True)
    parser.add_argument('--release-sha',required=True)
    parser.add_argument('--releases-root',type=Path,default=Path.home()/'.local/share/jcv-podcast/drive-feed/releases')
    parser.add_argument('--unit-output',type=Path,required=True)
    args=parser.parse_args()
    try:print(json.dumps(materialize(args.repository,args.release_sha,args.releases_root,args.unit_output)))
    except (ValueError,OSError,subprocess.CalledProcessError) as error:
        print('STOPPED: '+str(error),file=sys.stderr);return 2
    return 0
if __name__=='__main__':sys.exit(main())

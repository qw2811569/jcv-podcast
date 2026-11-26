#!/usr/bin/env python3
"""Prepare committed mirror closure and unit candidates; never install or activate."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys

FILES = ('podcast/tools/lib/workspace_roots.py','podcast/tools/blocked-data-mirror.py','podcast/tools/blocked-data-calendar.mjs',
         'podcast/tools/lib/codex_refusal.py',
         'podcast/tools/lib/mirror_cutover.py',
         'podcast/app-tools/twse-fetch/twse-fetch-v1.0.2.py',
         'podcast/tools/lib/research-mainline-strategy.mjs','podcast/tools/lib/editorial-intake.mjs',
         'podcast/tools/lib/twse-holiday-calendar.mjs','podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2026.json',
         'podcast/tools/lib/market-closure.mjs','podcast/tools/lib/workspace-roots.mjs','deploy/briefs/podcast-blocked-data-upload.md',
         'deploy/systemd-user/jcv-podcast-blocked-data-mirror.service',
         'deploy/systemd-user/jcv-podcast-blocked-data-mirror.timer')


def prepare(repository, commit, releases, unit_output, content_root, feed_runs_root):
    if not content_root.is_absolute() or not feed_runs_root.is_absolute():raise ValueError('ABSOLUTE_CONTENT_AND_FEED_ROOT_REQUIRED')
    content_root=content_root.resolve();feed_runs_root=feed_runs_root.resolve()
    spec=importlib.util.spec_from_file_location('mirror_prepare_source',repository/'podcast/tools/blocked-data-mirror.py')
    mirror=importlib.util.module_from_spec(spec);spec.loader.exec_module(mirror)
    workspace=mirror.workspace_paths(repository/'podcast')['launcher'].parents[1]
    if not (workspace/'scripts/launch-codex.sh').is_file():raise ValueError('WORKSPACE_LAUNCHER_MISSING')
    if not re.fullmatch(r'[a-f0-9]{40}',commit):raise ValueError('EXACT_COMMIT_REQUIRED')
    def git(*args):return subprocess.check_output(['git','-C',str(repository),*args])
    if git('rev-parse',commit+'^{commit}').decode().strip()!=commit:raise ValueError('INVALID_COMMIT')
    blobs={}
    for name in FILES:
        mode=git('ls-tree',commit,'--',name).decode().split(' ',1)[0]
        if mode not in ('100644','100755'):raise ValueError('SOURCE_NOT_REGULAR: '+name)
        blobs[name]=git('show',commit+':'+name)
    manifest={'release_commit':commit,'files':[{'path':n,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()} for n,b in blobs.items()]}
    blobs['source-manifest.json']=(json.dumps(manifest,indent=2)+'\n').encode()
    destination=releases/commit
    for name,raw in blobs.items():
        p=destination/name;p.parent.mkdir(parents=True,exist_ok=True)
        if p.exists():
            if p.is_symlink() or p.read_bytes()!=raw:raise ValueError('EXISTING_PIN_DRIFT')
        else:
            with p.open('xb') as out:out.write(raw)
            p.chmod(0o444)
    unit_output.mkdir(parents=True,exist_ok=True)
    def quote(value):
        return '"'+str(value).replace('\\','\\\\').replace('"','\\"').replace('%','%%').replace('$','$$')+'"'
    for suffix in ('service','timer'):
        name='jcv-podcast-blocked-data-mirror.'+suffix
        raw=blobs['deploy/systemd-user/'+name].decode().replace('@SOURCE_ROOT@',str(destination.resolve())).replace('@CONTENT_ROOT@',quote(content_root)).replace('@WORKSPACE_ROOT@',quote('PODCAST_WORKSPACE_ROOT='+str(workspace))).replace('@FEED_RUNS_ROOT@',quote(feed_runs_root))
        with (unit_output/name).open('x') as out:out.write(raw)
    return {'status':'PREPARED_ONLY','source_root':str(destination),'files':len(FILES),'activated':False,'unit_output':str(unit_output),'content_root':str(content_root),'workspace_root':str(workspace),'feed_runs_root':str(feed_runs_root),'episode_resolution':'latest natural feed snapshot and packet per run'}


def main():
    sys.dont_write_bytecode = True
    import mirror_weekly_macos as mac
    p=argparse.ArgumentParser(description=__doc__)
    mac.add_args(p)
    p.add_argument('--repository',type=Path,required=True);p.add_argument('--commit',required=True)
    p.add_argument('--releases-root',type=Path)
    p.add_argument('--feed-runs-root',type=Path)
    p.add_argument('--content-root',type=Path,help='Host snapshot materialization base, never the source pin or P1')
    p.add_argument('--workspace-root',type=Path)
    p.add_argument('--unit-output',type=Path)
    a=p.parse_args()
    if a.platform=='macos':
        if a.workspace_root is None:p.error('macOS requires --workspace-root')
        result=mac.prepare('blocked-data-mirror',FILES,a)
        if a.dry_run:print(result['plist'],end='');return
    else:
        if a.dry_run or not all((a.unit_output,a.content_root,a.feed_runs_root)):
            p.error('systemd requires --unit-output, --content-root, --feed-runs-root; no --dry-run')
        result=prepare(a.repository,a.commit,a.releases_root or Path.home()/'.local/share/jcv-podcast/blocked-data-mirror/releases',
                       a.unit_output,a.content_root,a.feed_runs_root)
    print(json.dumps(result))


if __name__=='__main__':main()

#!/usr/bin/env python3
"""Prepare committed weekly market closure and unit candidates; never install or activate."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

FILES = ('podcast/tools/weekly-market-materials.py',
         'podcast/app-tools/twse-fetch/twse-fetch-v1.1.2.py',
         'podcast/app-tools/twse-fetch/trading-calendar-2026-v1.0.1.json',
         'podcast/app-tools/twse-fetch/trading-calendar-2027-v1.0.0.json',
         'podcast/tools/blocked-data-mirror.py','podcast/tools/blocked-data-calendar.mjs',
         'podcast/tools/lib/codex_refusal.py','podcast/tools/lib/drive_api_uploader.py',
         'podcast/tools/lib/mirror_telegram_alert.py',
         'podcast/app-tools/twse-fetch/twse-fetch-v1.0.2.py',
         'podcast/tools/lib/research-mainline-strategy.mjs','podcast/tools/lib/editorial-intake.mjs',
         'podcast/tools/lib/twse-holiday-calendar.mjs','podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2026.json',
         'podcast/tools/lib/market-closure.mjs','podcast/tools/lib/workspace-roots.mjs','deploy/briefs/podcast-blocked-data-upload.md',
         'deploy/systemd-user/jcv-podcast-weekly-market.service',
         'deploy/systemd-user/jcv-podcast-weekly-market.timer')


def prepare(repository, commit, releases, unit_output, workspace_root):
    # Run the canonical resolver in the candidate repo with only the explicit workspace override.
    resolver=(repository/'podcast/tools/lib/workspace-roots.mjs').resolve()
    script=('import {resolveWorkspaceRoot} from '+json.dumps(resolver.as_uri())+';'
            'console.log(JSON.stringify(resolveWorkspaceRoot(process.argv[1])))')
    env=os.environ.copy();env['PODCAST_WORKSPACE_ROOT']=str(workspace_root)
    resolved=Path(json.loads(subprocess.check_output(['node','--input-type=module','-e',script,str(repository/'podcast')],text=True,env=env)))
    if not workspace_root.is_absolute():raise ValueError('ABSOLUTE_WORKSPACE_ROOT_REQUIRED')
    workspace_root=workspace_root.resolve()
    if resolved.resolve()!=workspace_root:raise ValueError('WORKSPACE_RESOLVER_MISMATCH')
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
    for suffix in ('service','timer'):
        name='jcv-podcast-weekly-market.'+suffix
        raw=blobs['deploy/systemd-user/'+name].decode().replace('@SOURCE_ROOT@',str(destination.resolve())).replace('@WORKSPACE_ROOT@',str(workspace_root))
        with (unit_output/name).open('x') as out:out.write(raw)
    return {'status':'PREPARED_ONLY','source_root':str(destination),'files':len(FILES),'activated':False,'unit_output':str(unit_output)}


def main():
    sys.dont_write_bytecode = True
    import mirror_weekly_macos as mac
    p=argparse.ArgumentParser(description=__doc__)
    mac.add_args(p)
    p.add_argument('--workspace-root',type=Path,help='Explicit workspace for systemd; never infer from pin')
    p.add_argument('--repository',type=Path,required=True);p.add_argument('--commit',required=True)
    p.add_argument('--releases-root',type=Path)
    p.add_argument('--unit-output',type=Path)
    a=p.parse_args()
    if a.platform=='macos':
        result=mac.prepare('weekly-market',FILES,a)
        if a.dry_run:print(result['plist'],end='');return
    else:
        if a.dry_run or not a.unit_output or not a.workspace_root:
            p.error('systemd requires --unit-output and --workspace-root; no --dry-run')
        result=prepare(a.repository,a.commit,a.releases_root or Path.home()/'.local/share/jcv-podcast/weekly-market/releases',
                       a.unit_output,a.workspace_root)
    print(json.dumps(result))


if __name__=='__main__':main()

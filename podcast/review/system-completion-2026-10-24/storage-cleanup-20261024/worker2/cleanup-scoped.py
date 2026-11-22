#!/usr/bin/env python3
"""One-shot exact rebuildable cache cleanup; retains worktree source and receipts."""
from pathlib import Path
import os,stat,json,gzip,time,subprocess,hashlib,importlib.util
O=Path(__file__).resolve().parent
plan=json.loads((O/'cleanup-plan.json').read_text())
# Clarify existing global policy is a cache-type precedent, not coverage of these exact roots.
for row in plan['roots']:
 if 'node-compile-cache' in row['root']:
  row['authority']=[{'path':'/home/chenkuichen/.config/jcv-development/dev-cache-policy.json','role':'existing policy lists /tmp/node-compile-cache; exact /mnt/data roots authorized by this bounded task, no global policy edit/apply'}]
(O/'cleanup-plan.json').write_text(json.dumps(plan,indent=2)+'\n')
roots=[Path(x['root']) for x in plan['roots']]
helper='/home/chenkuichen/.config/jcv-development/tools/dev-cache-clean.py'
spec=importlib.util.spec_from_file_location('cacheclean',helper);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
def snap():
 return {p:{'availableBytes':(s:=os.statvfs(p)).f_bavail*s.f_frsize,'freeBytes':s.f_bfree*s.f_frsize,'freeInodes':s.f_ffree} for p in ['/','/mnt/data']}
def rec(p):
 s=p.lstat();return {'path':str(p),'dev':s.st_dev,'inode':s.st_ino,'mode':s.st_mode,'uid':s.st_uid,'nlink':s.st_nlink,'size':s.st_size,'allocated':s.st_blocks*512,'mtime_ns':s.st_mtime_ns,'ctime_ns':s.st_ctime_ns,'symlinkTarget':os.readlink(p) if stat.S_ISLNK(s.st_mode) else None}
def check_active():
 ino,paths=mod.open_files();hits=[]
 for p in paths:
  if any(p==str(t) or p.startswith(str(t)+'/') for t in roots):hits.append(p)
 # Processes can have closed modules; also guard cwd, literal command arguments and cache env.
 # Do not collect unrelated command arguments or environment values in the receipt.
 for p in Path('/proc').iterdir():
  if not p.name.isdigit():continue
  try:
   if p.stat().st_uid!=os.getuid():continue
   argv=(p/'cmdline').read_bytes().split(b'\0');env=(p/'environ').read_bytes().split(b'\0')
   for t in roots:
    token=str(t).encode();owner=str(t.parent).encode() if t.name=='node_modules' else token
    if any(owner in a for a in argv) or any(token in e for e in env if e.startswith((b'NODE_COMPILE_CACHE=',b'PLAYWRIGHT_BROWSERS_PATH='))):
     hits.append('pid:'+p.name+':target:'+str(t))
  except (FileNotFoundError,PermissionError,ProcessLookupError):pass
 assert not hits,{'activeHits':hits}
 return {'at':time.time(),'referenceCount':len(paths),'inodeCount':len(ino),'targetMatches':[]},ino
manifest=[]
for root in roots:
 assert (root.is_dir() or root.is_file()) and not root.is_symlink(),root
 for parent in root.parents:assert not parent.is_symlink(),parent
 if root.name=='node_modules':
  p=subprocess.run(['git','-C',str(root.parent),'ls-files','-z','--','node_modules'],capture_output=True,check=True)
  assert not p.stdout,('tracked dependency paths',root)
 if root.is_file():
  x=rec(root);assert x['uid']==os.getuid() and x['nlink']==1;manifest.append(x);continue
 for d,dirs,files in os.walk(root,followlinks=False):
  for p in [Path(d),*(Path(d)/n for n in dirs+files)]:
   x=rec(p)
   if any(v['path']==x['path'] for v in manifest[-len(dirs)-len(files)-1:]):continue
   assert x['dev']==root.stat().st_dev and x['uid']==os.getuid(),p
   assert stat.S_ISDIR(x['mode']) or stat.S_ISREG(x['mode']) or stat.S_ISLNK(x['mode']),p
   if stat.S_ISREG(x['mode']):assert x['nlink']==1,('hardlink preserve',p)
   manifest.append(x)
# os.walk reports directories twice; deduplicate exact path records.
manifest=list({r['path']:r for r in manifest}.values())
first,inos=check_active();assert not any((r['dev'],r['inode']) in inos for r in manifest)
with gzip.open(O/'before-files.json.gz','wt') as f:json.dump(manifest,f,separators=(',',':'))
report={'schema':'p3-storage-bounded-cleanup/v1','started':time.time(),'status':'PREPARED','roots':[str(p) for p in roots],'firstActiveCheck':first,'before':snap(),'files':len(manifest),'allocatedByMount':{},'removedRegularFiles':0,'removedSymlinks':0,'removedDirectories':0,'unlinkedAllocatedRegularBytes':0}
for r in manifest:
 mount='/mnt/data' if r['path'].startswith('/mnt/data/') else '/'
 report['allocatedByMount'][mount]=report['allocatedByMount'].get(mount,0)+r['allocated']
(O/'prepared.json').write_text(json.dumps(report,indent=2)+'\n')
# Recheck every identity and all activity immediately before mutation.
for r in manifest:assert rec(Path(r['path']))==r,('changed before cleanup',r['path'])
second,inos=check_active();report['finalActiveCheck']=second
assert not any((r['dev'],r['inode']) in inos for r in manifest)
report['beforeMutation']=snap()
for r in manifest:
 p=Path(r['path'])
 if stat.S_ISDIR(r['mode']):continue
 assert rec(p)==r,('changed before unlink',p)
 p.unlink()
 if stat.S_ISREG(r['mode']):report['removedRegularFiles']+=1;report['unlinkedAllocatedRegularBytes']+=r['allocated']
 else:report['removedSymlinks']+=1
for r in sorted(manifest,key=lambda r:r['path'].count('/'),reverse=True):
 if stat.S_ISDIR(r['mode']):
  p=Path(r['path']);s=p.lstat();assert(s.st_dev,s.st_ino)==(r['dev'],r['inode']);p.rmdir();report['removedDirectories']+=1
os.sync()
report['after']=snap();report['availableDeltaBytes']={p:report['after'][p]['availableBytes']-report['beforeMutation'][p]['availableBytes'] for p in report['after']};report['rootAbsent']={str(p):not p.exists() for p in roots};report['status']='REMOVED_EXACT_REBUILDABLE_CACHES';report['finished']=time.time();report['attribution']='Unlinked single-link allocated bytes are measured cache blocks; df/statvfs deltas are contemporaneous and can include other agents writes.'
assert all(report['rootAbsent'].values())
(O/'cleanup-result.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))

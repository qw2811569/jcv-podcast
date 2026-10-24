#!/usr/bin/env python3
"""One-use, no-force removal of four closed and fully Git-recoverable trees."""
from pathlib import Path
import datetime, gzip, hashlib, json, os, stat, subprocess

OUT=Path(__file__).resolve().parent
MAIN=Path('/home/chenkuichen/app/jcv-podcast')
RECEIPT=OUT/'root-four-retirement.json'
assert not RECEIPT.exists(), 'one-use cleanup already attempted'
raw=(OUT/'worktrees-four-ready.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()=='9f685f07897fe1a9f8046f76f8edd55fa7fc9a2667c19fea08190706e1e4593d'
ready=json.loads(raw)['rows']
ALLOW={
 '/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-adapter-base-20261023':'8d95d274297ae1cd16a720796e67f03151aef07b',
 '/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r2-review-20261024':'109fe585be7a80605f8aa537b350d1049d518ad1',
 '/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024':'b7bea80311e31c20f82f43118504a04bd31f88a8',
 '/home/chenkuichen/app/jcv-podcast/.tmp/branch-close-20261016/worktree':'570e36036a995e5eae6bb8acb061b2f1791decfd',
}
assert {r['path']:r['head'] for r in ready}==ALLOW

def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def git(p,*args):return subprocess.check_output(['git','-C',str(p),*args]).decode().strip()
def space():
 return {p:{'availableBytes':(s:=os.statvfs(p)).f_bavail*s.f_frsize} for p in ['/','/mnt/data']}
def save():RECEIPT.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')

# This subprocess only reads process paths. It never reads/persists environment values.
SCAN='''import os,json,sys
from pathlib import Path
targets=json.loads(sys.argv[1]);hits=[];count=0;denied=0
def match(s):return next((p for p in targets if s==p or s.startswith(p+'/')),None)
for proc in Path('/proc').iterdir():
 if not proc.name.isdigit():continue
 count+=1
 try:
  for part in ['cwd','exe']:
   p=match(os.readlink(proc/part))
   if p:hits.append({'pid':int(proc.name),'kind':part,'path':p})
  for arg in (proc/'cmdline').read_bytes().split(b'\\0'):
   value=arg.decode(errors='replace');p=match(value) if value.startswith('/') else None
   if p:hits.append({'pid':int(proc.name),'kind':'path-argument','path':p})
  for f in (proc/'fd').iterdir():
   try:p=match(os.readlink(f).removesuffix(' (deleted)'))
   except OSError:continue
   if p:hits.append({'pid':int(proc.name),'kind':'fd','path':p})
  for line in (proc/'maps').read_text().splitlines():
   parts=line.split(None,5);p=match(parts[5]) if len(parts)==6 else None
   if p:hits.append({'pid':int(proc.name),'kind':'map','path':p})
 except PermissionError:denied+=1
 except (FileNotFoundError,ProcessLookupError):pass
print(json.dumps({'uid':os.getuid(),'processes':count,'permissionDenied':denied,'hits':hits}))
'''
def active():
 r=subprocess.run(['sudo','-n','python3','-c',SCAN,json.dumps(list(ALLOW))],capture_output=True,text=True,check=True)
 d=json.loads(r.stdout);assert d['uid']==0 and not d['permissionDenied'] and not d['hits'],d
 return d

protected_refs={
 'refs/heads/migration/podcast-standalone-20261007':'61be6aef29358dc57aba4f2d418f32c22cb59350',
 'refs/heads/p3/system-completion-20261023':'f121923dbff2d12d067d3d3b47c8538159008307',
 'refs/heads/p3/system-completion-evidence-f121923d-20261023':'60845080df31c4d157fdae9b168247c13efa91c3',
}
for ref,oid in protected_refs.items():assert git(MAIN,'rev-parse',ref)==oid
result={'startedAt':now(),'before':space(),'items':[],'actualRemovedAllocatedBytes':0,
 'scope':'four closed archived trees; branches/commits and all active/native trees retained',
 'activeBefore':active(),'protectedRefs':protected_refs}
save()
for expected in ready:
 p=Path(expected['path']);row={'path':str(p),'head':expected['head'],'restoreArgv':expected['restoreArgv'],'status':'CHECKING'}
 result['items'].append(row);save()
 try:
  assert p.resolve()==p and not p.is_symlink()
  assert git(p,'rev-parse','HEAD')==expected['head']
  assert git(p,'rev-parse','--path-format=absolute','--git-common-dir')==str(MAIN/'.git')
  assert git(p,'symbolic-ref','--short','HEAD')==expected['branch']
  assert not git(p,'status','--porcelain=v1','--untracked-files=all','--ignored')
  mraw=Path(expected['manifestPath']).read_bytes()
  assert hashlib.sha256(mraw).hexdigest()==expected['manifestSha256']
  manifest=json.loads(gzip.decompress(mraw));assert isinstance(manifest,list)
  pins={x['path']:x for x in manifest};seen=set();allocated=0
  for directory,children,files in os.walk(p,followlinks=False):
   d=Path(directory);allocated+=d.lstat().st_blocks*512
   for name in list(children):
    if (d/name).is_symlink():children.remove(name);files.append(name)
   for name in files:
    f=d/name;s=f.lstat();allocated+=s.st_blocks*512;rel=f.relative_to(p).as_posix()
    if rel=='.git':continue
    assert rel in pins,rel
    old=pins[rel];assert (s.st_dev,s.st_ino,s.st_size,s.st_nlink)==(old['device'],old['inode'],old['bytes'],old['nlink'])
    if stat.S_ISLNK(s.st_mode):data=os.fsencode(os.readlink(f));mode='120000'
    else:
     assert stat.S_ISREG(s.st_mode) and s.st_nlink==1,rel
     data=f.read_bytes();mode='100755' if s.st_mode&0o111 else '100644'
    blob=hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
    assert blob==old['headBlob']==old['workingBlob'] and mode==old['headMode'],rel
    seen.add(rel)
  assert seen==set(pins) and len(seen)==expected['trackedCount']
  row['freshExactTrackedFiles']=len(seen);row['allocatedBefore']=allocated
  # Prior full alias scan is sealed. Recheck canonical direct aliases freshly.
  aliases=[]
  roots=[Path(x[9:]) for x in git(MAIN,'worktree','list','--porcelain').splitlines() if x.startswith('worktree ')]
  for tree in roots:
   if tree==p or not tree.is_dir():continue
   for link in tree.iterdir():
    if not link.is_symlink():continue
    target=str(link.resolve())
    if target==str(p) or target.startswith(str(p)+'/'):aliases.append(str(link))
  assert not aliases,aliases
  row['activeAtRemoval']=active()
  assert not git(p,'status','--porcelain=v1','--untracked-files=all','--ignored')
  save()
  r=subprocess.run(expected['rootFreshNoForceRemoveArgv'],capture_output=True,text=True,timeout=120)
  row['gitRemove']={'exit':r.returncode,'stdout':r.stdout,'stderr':r.stderr}
  assert r.returncode==0,'Git refused no-force removal'
  assert not p.exists()
  assert git(MAIN,'cat-file','-t',expected['head'])=='commit'
  assert git(MAIN,'rev-parse','refs/heads/'+expected['branch'])==expected['head']
  row['status']='REMOVED_NO_FORCE_BRANCH_AND_COMMIT_PRESERVED'
  row['actualRemovedAllocatedBytes']=allocated;result['actualRemovedAllocatedBytes']+=allocated
 except Exception as e:
  row['status']='STOPPED_OR_PRESERVED';row['error']=str(e)
 row['at']=now();save()
 print(json.dumps({k:row[k] for k in ['path','status','actualRemovedAllocatedBytes','error'] if k in row}),flush=True)
for ref,oid in protected_refs.items():assert git(MAIN,'rev-parse',ref)==oid
result['after']=space();result['finishedAt']=now();result['protectedRefsUnchanged']=True
result['removedCount']=sum(x['status'].startswith('REMOVED_') for x in result['items'])
result['dfDeltaIsConcurrentNetChangeNotAttributedBytes']=True
save();print(json.dumps({'removedCount':result['removedCount'],'allocatedBytesRemoved':result['actualRemovedAllocatedBytes'],'after':result['after']}),flush=True)

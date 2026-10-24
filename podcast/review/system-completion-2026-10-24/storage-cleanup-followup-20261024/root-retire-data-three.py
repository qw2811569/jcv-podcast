#!/usr/bin/env python3
"""Retire three closed data-disk trees; preserve canonical dependencies and Git."""
from pathlib import Path
import ast,datetime,gzip,hashlib,json,os,stat,subprocess
OUT=Path(__file__).resolve().parent;MAIN=Path('/home/chenkuichen/app/jcv-podcast')
RECEIPT=OUT/'root-data-three-retirement.json'
assert not RECEIPT.exists(),'one-use retirement already attempted'
raw=(OUT/'worktrees-data-three-ready.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()=='66c65211e2e9335c054e624533cb70b112341db0d820a76440a88a8465976f80'
ready=json.loads(raw)['rows'];plan=json.loads((OUT/'worktrees-data-redirect-plan.json').read_text())
ALLOW={
 '/mnt/data/worktrees/p3-friday-r6-fixture':'c9efbb1a2c7cb13e55a559b96c05af82d193e66c',
 '/mnt/data/worktrees/p3-friday-r6-integrated':'ec36b89aade3020221eed7fdca54eee6835d95bd',
 '/mnt/data/worktrees/p3-friday-r7-journal':'2f7015a424e95e5cbc743f7bf55a7b3b677ceb85',
}
assert {x['path']:x['head'] for x in ready}==ALLOW
scan=next(ast.literal_eval(n.value) for n in ast.parse((OUT/'root-retire-four.py').read_text()).body
 if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='SCAN' for t in n.targets))
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def sha(b):return hashlib.sha256(b).hexdigest()
def git(p,*args):return subprocess.check_output(['git','-C',str(p),*args])
def textgit(p,*args):return git(p,*args).decode().strip()
def space():return {p:(s:=os.statvfs(p)).f_bavail*s.f_frsize for p in ['/','/mnt/data']}
def status(p):return git(p,'status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching')
def active(paths):
 d=json.loads(subprocess.check_output(['sudo','-n','python3','-c',scan,json.dumps(list(map(str,paths)))]))
 assert not d['hits'] and not d['permissionDenied'],d
 return d
def link_exact(x):
 p=Path(x['path']);s=p.lstat();assert stat.S_ISLNK(s.st_mode)
 assert (s.st_dev,s.st_ino,s.st_size)==(x['linkDevice'],x['linkInode'],x['bytes'])
 assert os.readlink(p)==x['literalTarget'] and str(p.resolve())==x['realpath']
 t=p.stat();assert (t.st_dev,t.st_ino)==(x['targetDevice'],x['targetInode'])
def anchors():
 p=Path(plan['canonicalNodeModules']);s=p.stat()
 assert p.resolve()==p and (s.st_dev,s.st_ino)==(plan['canonicalTargetDevice'],plan['canonicalTargetInode'])
 for x in plan['dependencyAnchors']:
  f=p/x['relativePath'];b=f.read_bytes();s=f.stat()
  assert len(b)==x['bytes'] and sha(b)==x['sha256']
  assert (s.st_dev,s.st_ino)==(x['targetDevice'],x['targetInode'])
def validate(x):
 p=Path(x['path']);assert p.resolve()==p and not p.is_symlink()
 assert textgit(p,'rev-parse','HEAD')==x['head']
 assert textgit(p,'rev-parse','--path-format=absolute','--git-common-dir')==str(MAIN/'.git')
 assert textgit(p,'symbolic-ref','--short','HEAD')==x['branch']
 assert sha(status(p))==x['beforeAfterStatusSha256'];link_exact(x['onlyNonGitGeneratedNodeModulesSymlink'])
 mraw=Path(x['manifestPath']).read_bytes();assert sha(mraw)==x['manifestSha256']
 rows=json.loads(gzip.decompress(mraw));pins={r['path']:r for r in rows};seen=set();allocated=0
 for directory,children,files in os.walk(p,followlinks=False):
  d=Path(directory);allocated+=d.lstat().st_blocks*512
  for name in list(children):
   if (d/name).is_symlink():children.remove(name);files.append(name)
  for name in files:
   f=d/name;s=f.lstat();allocated+=s.st_blocks*512;rel=f.relative_to(p).as_posix()
   if rel in ['.git','node_modules']:continue
   assert rel in pins,rel
   old=pins[rel];assert (s.st_dev,s.st_ino,s.st_size,s.st_nlink)==(old['device'],old['inode'],old['bytes'],old['nlink'])
   if stat.S_ISLNK(s.st_mode):b=os.fsencode(os.readlink(f));mode='120000'
   else:
    assert stat.S_ISREG(s.st_mode) and s.st_nlink==1
    b=f.read_bytes();mode='100755' if s.st_mode&0o111 else '100644'
   assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==old['headBlob']==old['workingBlob']
   assert mode==old['headMode'];seen.add(rel)
 assert seen==set(pins) and len(seen)==x['trackedCount']
 return {'trackedFilesExact':len(seen),'allocatedBefore':allocated,'head':x['head']}
result={'startedAt':now(),'before':space(),'items':[],'actualRemovedAllocatedBytes':0,'externalAliasRedirects':[]}
def save():RECEIPT.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
anchors();result['activeBefore']=active(list(ALLOW)+['/home/chenkuichen/app/jcv-podcast.worktrees/friday-r8-typed'])
validations={x['path']:validate(x) for x in ready};save()
assert len(plan['externalRedirects'])==1
x=plan['externalRedirects'][0];link=Path(x['link'])
assert str(link)=='/home/chenkuichen/app/jcv-podcast.worktrees/friday-r8-typed/node_modules'
assert os.readlink(link)==x['literalTarget'] and str(link.resolve())==x['currentRealpath']
s=link.lstat();assert stat.S_ISLNK(s.st_mode) and (s.st_dev,s.st_ino)==(x['linkDevice'],x['linkInode'])
assert x['proposedDirectTarget']==plan['canonicalNodeModules']
before_r8_status=status(link.parent)
temp=link.with_name('node_modules.p3-cleanup-tmp');assert not temp.exists() and not temp.is_symlink()
result['externalAliasRedirects'].append({'path':str(link),'originalLiteral':os.readlink(link),'directCanonical':x['proposedDirectTarget'],'oldInode':s.st_ino,'status':'PLANNED'});save()
os.symlink(x['proposedDirectTarget'],temp);os.replace(temp,link)
assert str(link.resolve())==x['currentRealpath']
t=link.stat();assert (t.st_dev,t.st_ino)==(x['targetDevice'],x['targetInode'])
assert status(link.parent)==before_r8_status;anchors()
result['externalAliasRedirects'][0].update(status='DIRECT_CANONICAL_SAME_OBJECT',newInode=link.lstat().st_ino,anchorsUnchanged=True)
save()
ordered=sorted(ready,key=lambda x:['p3-friday-r7-journal','p3-friday-r6-fixture','p3-friday-r6-integrated'].index(Path(x['path']).name))
for x in ordered:
 p=Path(x['path']);row={'path':str(p),'restoreArgv':x['restoreArgv'],'restoreGeneratedLinkLiteralTarget':x['restoreGeneratedLinkLiteralTarget'],'validation':validations[str(p)],'status':'CHECKING'}
 result['items'].append(row);save();alias=p/'node_modules'
 try:
  assert textgit(p,'rev-parse','HEAD')==x['head'] and sha(status(p))==x['beforeAfterStatusSha256']
  link_exact(x['onlyNonGitGeneratedNodeModulesSymlink']);row['activeAtRemoval']=active([p])
  # Recheck top-level dependency links across registered worktrees after redirect.
  aliases=[]
  for l in textgit(MAIN,'worktree','list','--porcelain').splitlines():
   if not l.startswith('worktree '):continue
   tree=Path(l[9:])
   if tree==p or not tree.is_dir():continue
   for f in tree.iterdir():
    if not f.is_symlink():continue
    target=os.path.normpath(os.path.join(str(f.parent),os.readlink(f)))
    if target==str(p) or target.startswith(str(p)+'/'):aliases.append(str(f))
  assert not aliases,aliases
  alias.unlink();row['generatedAliasUnlinked']=True;save()
  assert not status(p)
  r=subprocess.run(x['rootNoForceRemoveArgv'],capture_output=True,text=True,timeout=120)
  row['gitRemove']={'exit':r.returncode,'stdout':r.stdout,'stderr':r.stderr}
  assert r.returncode==0 and not p.exists()
  assert textgit(MAIN,'rev-parse','refs/heads/'+x['branch'])==x['head']
  assert textgit(MAIN,'cat-file','-t',x['head'])=='commit'
  row.update(status='REMOVED_NO_FORCE_GIT_AND_CANONICAL_DEPENDENCIES_PRESERVED',actualRemovedAllocatedBytes=validations[str(p)]['allocatedBefore'])
  result['actualRemovedAllocatedBytes']+=row['actualRemovedAllocatedBytes']
 except Exception as e:
  row.update(status='STOPPED_OR_PRESERVED',error=str(e))
  if p.is_dir() and not alias.exists() and not alias.is_symlink():
   os.symlink(x['restoreGeneratedLinkLiteralTarget'],alias);row['generatedAliasRestored']=True
 row['finishedAt']=now();save();print(json.dumps({k:row[k] for k in ['path','status','actualRemovedAllocatedBytes','error'] if k in row}),flush=True)
anchors();assert str(link.resolve())==plan['canonicalNodeModules']
result.update(after=space(),finishedAt=now(),canonicalDependenciesUnchanged=True,
 removedCount=sum(x['status'].startswith('REMOVED_') for x in result['items']))
save();print(json.dumps({'removedCount':result['removedCount'],'actualRemovedAllocatedBytes':result['actualRemovedAllocatedBytes'],'after':result['after']}),flush=True)

#!/usr/bin/env python3
"""Remove only 254 Git-exact historical image copies; preserve every other byte."""
from pathlib import Path
import ast,datetime,gzip,hashlib,json,os,stat,subprocess
OUT=Path(__file__).resolve().parent
RECEIPT=OUT/'root-sparse-two.json'
assert not RECEIPT.exists(),'one-use operation already attempted'
raw=(OUT/'worktrees-sparse-two-ready.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()=='83844dae0fc33d3272c9962c0a5af83b9789b588e698106e4351c4e6c9bf4b87'
rows=json.loads(raw)['rows']
assert [Path(x['path']).name for x in rows]==['ep65-r6-a-reading-permission','ep65-r6-app-intake']
scan=next(ast.literal_eval(n.value) for n in ast.parse((OUT/'root-retire-four.py').read_text()).body
          if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='SCAN' for t in n.targets))
def sha(b):return hashlib.sha256(b).hexdigest()
def git(p,*args):return subprocess.check_output(['git','-C',str(p),*args])
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def space():
 s=os.statvfs('/');return s.f_bavail*s.f_frsize
def status(p):return git(p,'status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching')
def leaf_pins(p,exclude):
 result={}
 for directory,children,files in os.walk(p,followlinks=False):
  d=Path(directory)
  for name in list(children):
   if (d/name).is_symlink():children.remove(name);files.append(name)
  for name in files:
   f=d/name;rel=f.relative_to(p).as_posix()
   if rel=='.git' or rel in exclude:continue
   s=f.lstat();assert stat.S_ISREG(s.st_mode) or stat.S_ISLNK(s.st_mode),str(f)
   data=os.fsencode(os.readlink(f)) if stat.S_ISLNK(s.st_mode) else f.read_bytes()
   result[rel]={'bytes':len(data),'sha256':sha(data),'mode':s.st_mode,'device':s.st_dev,'inode':s.st_ino}
 return result
def active(p):
 d=json.loads(subprocess.check_output(['sudo','-n','python3','-c',scan,json.dumps([str(p)])]))
 assert not d['hits'] and not d['permissionDenied'];return d
result={'startedAt':now(),'beforeRootAvailable':space(),'items':[],'actualRemovedAllocatedBytes':0}
def save():RECEIPT.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
save()
for expected in rows:
 p=Path(expected['path']);row={'path':str(p),'restoreArgv':expected['restoreArgv'],'status':'CHECKING'}
 result['items'].append(row);save()
 try:
  assert p.resolve()==p and not p.is_symlink()
  assert git(p,'rev-parse','HEAD').decode().strip()==expected['head']
  before_status=status(p);assert sha(before_status)==expected['statusSha256']
  assert not Path(expected['existingSparsePatternPath']).exists()
  for key in ['core.sparseCheckout','core.sparseCheckoutCone']:
   r=subprocess.run(['git','-C',str(p),'config','--worktree','--get',key],capture_output=True)
   assert r.returncode==1 and not r.stdout
  mraw=Path(expected['assetManifest']).read_bytes();assert sha(mraw)==expected['assetManifestSha256']
  assets=json.loads(gzip.decompress(mraw));assert len(assets)==127
  excluded={x['path'] for x in assets};assert len(excluded)==127
  pattern=Path(expected['patternFile']).read_bytes();assert sha(pattern)==expected['patternSha256']
  allocated=0
  for x in assets:
   f=p/x['path'];s=f.lstat();assert stat.S_ISREG(s.st_mode) and s.st_nlink==1
   assert (s.st_dev,s.st_ino,s.st_size)==(x['device'],x['inode'],x['bytes'])
   b=f.read_bytes();assert sha(b)==x['sha256']
   assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==x['headBlob']
   assert f.suffix.lower() in ['.png','.jpg','.jpeg','.webp','.gif','.svg'],str(f)
   allocated+=s.st_blocks*512
  before=leaf_pins(p,excluded);before_raw=json.dumps(before,ensure_ascii=False,sort_keys=True).encode()
  before_file=OUT/('root-sparse-'+p.name+'-retained.json.gz');before_file.write_bytes(gzip.compress(before_raw,mtime=0))
  row['retainedBeforeManifest']={'path':str(before_file),'sha256':sha(before_file.read_bytes()),'files':len(before)}
  row['activeAtMutation']=active(p)
  assert status(p)==before_status
  r=subprocess.run(expected['applyArgv'],input=pattern,capture_output=True)
  row['gitSparseSet']={'exit':r.returncode,'stdout':r.stdout.decode(),'stderr':r.stderr.decode()}
  assert r.returncode==0
  assert all(not (p/x).exists() and not (p/x).is_symlink() for x in excluded)
  assert leaf_pins(p,excluded)==before,'retained source/evidence/dirty byte or inode changed'
  assert status(p)==before_status,'dirty/untracked/ignored status changed'
  assert git(p,'rev-parse','HEAD').decode().strip()==expected['head']
  row.update(status='SPARSE_ONLY_VERIFIED_IMAGES_REMOVED_ALL_OTHER_BYTES_STABLE',
             excludedImageCount=len(excluded),actualRemovedAllocatedBytes=allocated,
             dirtyUntrackedIgnoredStatusUnchanged=True,allOtherLeavesByteAndInodeExact=True)
  result['actualRemovedAllocatedBytes']+=allocated
 except Exception as e:row.update(status='STOPPED_REVIEW_RECEIPT_BEFORE_RETRY',error=str(e))
 row['finishedAt']=now();save();print(json.dumps(row,ensure_ascii=False),flush=True)
result['finishedAt']=now();result['afterRootAvailable']=space();save()
print(json.dumps({'actualRemovedAllocatedBytes':result['actualRemovedAllocatedBytes'],'afterRootAvailable':result['afterRootAvailable']}),flush=True)

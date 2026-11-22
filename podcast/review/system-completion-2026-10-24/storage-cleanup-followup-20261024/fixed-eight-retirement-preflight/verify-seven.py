from pathlib import Path
import os,json,hashlib,subprocess,stat,time,datetime
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');OUT=Path(__file__).parent;ENV={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
def git(p,*a):return subprocess.check_output(['git','-C',str(p),*a],env=ENV)
def sha(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  while b:=f.read(1048576):h.update(b)
 return h.hexdigest()
inv=json.loads((OUT/'inventory.json').read_text());result=[];allobjects={}
(OUT/'verification-job.json').write_text(json.dumps({'pid':os.getpid(),'ppid':os.getppid(),'start':datetime.datetime.now(datetime.timezone.utc).isoformat()})+'\n')
for row in inv['candidates'][:7]:
 began=time.monotonic();tree=Path(row['tree']);head=git(tree,'rev-parse','HEAD').decode().strip();assert head==row['head'];entries=[];mismatch=[];census=hashlib.sha256();n=0;total=0;root_copies={'present':0,'exact':0,'different':0,'missing':0};root_differences=[]
 for raw in git(tree,'ls-tree','-rz','--full-tree',head).split(b'\0'):
  if not raw:continue
  meta,rel=raw.split(b'\t',1);mode,kind,oid=meta.decode().split();rel=os.fsdecode(rel);p=tree/rel
  if kind!='blob':mismatch.append({'path':rel,'kind':kind});continue
  st=p.lstat();h=hashlib.sha1();h.update(f'blob {st.st_size}\0'.encode());h256=hashlib.sha256();equal=True
  if mode=='120000':
   b=os.fsencode(os.readlink(p));h=hashlib.sha1(f'blob {len(b)}\0'.encode()+b);h256.update(b);size=len(b)
  else:
   size=0
   with p.open('rb') as f:
    while b:=f.read(1048576):h.update(b);h256.update(b);size+=len(b)
   equal=stat.S_ISREG(st.st_mode) and bool(st.st_mode&stat.S_IXUSR)==(mode=='100755')
  equal=equal and h.hexdigest()==oid
  if not equal:mismatch.append({'path':rel,'kind':'working_bytes_or_mode_not_HEAD_blob'})
  else:n+=1;total+=size
  allobjects[oid]=size;census.update(json.dumps([rel,mode,oid,size,h256.hexdigest()],ensure_ascii=False,separators=(',',':')).encode()+b'\n')
  if rel.startswith('podcast/review/system-completion-2026-10-24/'):
   q=ROOT/rel
   if q.is_file():
    root_copies['present']+=1
    if sha(q)==h256.hexdigest():root_copies['exact']+=1
    else:
     root_copies['different']+=1
     if len(root_differences)<10:root_differences.append({'path':rel,'kind':'root current differs; exact old bytes recoverable at candidate HEAD/path'})
   else:root_copies['missing']+=1
 alloc=0;inodes=set();hardlink_bytes=0
 for parent,dirs,files in os.walk(tree,followlinks=False):
  for name in ['.']+dirs+files:
   p=Path(parent) if name=='.' else Path(parent)/name
   if name in dirs and not p.is_symlink():continue
   st=p.lstat();key=(st.st_dev,st.st_ino)
   if key not in inodes:inodes.add(key);alloc+=st.st_blocks*512
   if stat.S_ISREG(st.st_mode) and st.st_nlink>1:hardlink_bytes+=st.st_blocks*512
 d={'tree':str(tree),'head':head,'tracked_working_blob_verification_method':'Streaming SHA1 of Git blob header plus every actual working leaf byte compared with HEAD object ID; mode checked; every required Git blob availability/size checked once in shared commonGit below. No mtime-only shortcut.','tracked_count':n+len(mismatch),'tracked_exact_count':n,'tracked_exact_bytes':total,'mismatch_count':len(mismatch),'mismatches':mismatch[:20],'canonical_leaf_census_sha256':census.hexdigest(),'allocated_bytes':alloc,'unique_inodes':len(inodes),'hardlink_bytes':hardlink_bytes,'root_review_same_path_copy_counts':root_copies,'root_different_examples':root_differences,'old_review_not_current_in_root_recovery':'Preserved candidate branch/HEAD + exact path; not unique untracked bytes. Never relabel a REJECT seed as accepted source.','seconds':time.monotonic()-began}
 (OUT/(tree.name+'-verification.json')).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n');result.append(d);print(json.dumps({'tree':tree.name,'tracked_exact':n,'mismatch':len(mismatch),'allocated':alloc,'seconds':d['seconds']}),flush=True)
common=inv['candidates'][0]['common_git'];proc=subprocess.Popen(['git','--git-dir',common,'cat-file','--batch-check=%(objectname) %(objecttype) %(objectsize)'],env=ENV,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL);bad=[];h=hashlib.sha256()
for oid,size in sorted(allobjects.items()):
 proc.stdin.write((oid+'\n').encode());proc.stdin.flush();line=proc.stdout.readline();h.update(line);parts=line.decode().strip().split()
 if parts!=[oid,'blob',str(size)]:bad.append({'oid':oid,'expected_size':size,'observed':parts})
proc.stdin.close();assert proc.wait(timeout=10)==0
summary={'schema':'p3-final-fixed-seven-actual-byte-verification/v1','trees':[{k:v for k,v in d.items() if k not in ['mismatches','root_different_examples']} for d in result],'common_git_blob_availability':{'unique_objects_checked':len(allobjects),'mismatch_count':len(bad),'mismatches':bad[:20],'aggregate_response_sha256':h.hexdigest()},'root_head_at_end':git(ROOT,'rev-parse','HEAD').decode().strip(),'end':datetime.datetime.now(datetime.timezone.utc).isoformat()};(OUT/'seven-byte-verification.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n');print('END',len(allobjects),len(bad),flush=True)

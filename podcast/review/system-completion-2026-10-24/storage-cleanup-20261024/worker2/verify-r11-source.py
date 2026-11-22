from pathlib import Path
import json,hashlib,os,stat,gzip,time,subprocess,importlib.util
O=Path(__file__).resolve().parent;source=json.loads((O/'r11-source-input.json').read_text());rows=[]
s=importlib.util.spec_from_file_location('c','/home/chenkuichen/.config/jcv-development/tools/dev-cache-clean.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);inos,paths=m.open_files()
for row in source:
 p=Path(row['path']);h=row['head'];raw=subprocess.check_output(['git','-C',str(p),'ls-tree','-rz','--full-tree',h]);tracked={}
 for x in raw.split(b'\0'):
  if not x:continue
  hdr,name=x.split(b'\t',1);mode,kind,oid=hdr.split();assert kind==b'blob';tracked[os.fsdecode(name)]=(mode.decode(),oid.decode())
 manifest=[];extras=[];active=[];allocated=0
 for d,dirs,files in os.walk(p,followlinks=False):
  for n in list(dirs):
   if (Path(d)/n).is_symlink():dirs.remove(n);files.append(n)
  for n in files:
   q=Path(d)/n;rel=str(q.relative_to(p));st=q.lstat();allocated+=st.st_blocks*512
   if rel=='.git':continue
   if rel not in tracked:
    if rel=='node_modules' and q.is_symlink() and str(q.resolve())=='/home/chenkuichen/app/jcv-podcast/node_modules':continue
    extras.append(rel);continue
   mode,oid=tracked[rel]
   if stat.S_ISLNK(st.st_mode):assert mode=='120000';b=os.fsencode(os.readlink(q))
   else:
    assert stat.S_ISREG(st.st_mode) and mode in ['100644','100755'];b=q.read_bytes()
   actual=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest();assert actual==oid,('HEAD_CONTENT_MISMATCH',q)
   st2=q.lstat();identity=lambda s:(s.st_dev,s.st_ino,s.st_mode,s.st_uid,s.st_gid,s.st_nlink,s.st_size,s.st_blocks,s.st_mtime_ns,s.st_ctime_ns);assert identity(st)==identity(st2),('CHANGED_DURING_HASH',q)
   manifest.append({'path':rel,'dev':st.st_dev,'inode':st.st_ino,'mode':st.st_mode,'nlink':st.st_nlink,'size':st.st_size,'allocated':st.st_blocks*512,'mtime_ns':st.st_mtime_ns,'ctime_ns':st.st_ctime_ns,'gitBlob':actual,'sha256':hashlib.sha256(b).hexdigest()})
   if (st.st_dev,st.st_ino) in inos:active.append(rel)
 assert len(manifest)==len(tracked),(p,len(manifest),len(tracked));assert not extras,(p,extras)
 pathHits=[x for x in paths if x==str(p) or x.startswith(str(p)+'/')]
 assert not active and not pathHits,(p,active,pathHits)
 with gzip.open(O/(p.name+'-exact-files.json.gz'),'wt') as f:json.dump(manifest,f,separators=(',',':'))
 dirs=sum(1 for _ in os.walk(p,followlinks=False));row.update({'exactTrackedBlobCheck':True,'trackedFiles':len(tracked),'allUntrackedAndIgnoredNonGitLeaves':extras,'activeInodeMatches':active,'activePathMatches':pathHits,'regularAndSymlinkAllocatedBytes':allocated,'manifest':p.name+'-exact-files.json.gz','stillRequiresDriverConfigAndArgvScan':True});rows.append(row)
r={'at':time.time(),'status':'EXACT_SOURCE_PRESERVATION_VERIFIED_NOT_YET_RETIREMENT_APPROVAL','rows':rows};(O/'r11-exact-source-verification.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(r,indent=2))

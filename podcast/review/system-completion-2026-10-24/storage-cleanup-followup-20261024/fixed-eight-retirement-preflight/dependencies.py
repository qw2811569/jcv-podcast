from pathlib import Path
import os,json,hashlib,datetime
BASE=Path(__file__).parent;inputs=json.loads((BASE/'dependency-inputs.json').read_text());T=inputs['targets']
def hit(s):return [t for t in T if t in s or Path(t).name in s]
def inside(s,t):return s==t or s.startswith(t+'/')
refs={'schema':'p3-final-eight-live-references/v1','euid':os.geteuid(),'started_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'alias':{'symlinks_examined':0,'errors':[],'inbound':[]},'runtime_source':{'roots':len(inputs['source_roots']),'files':0,'bytes':0,'errors_count':0,'oversize':0,'matches':[]}}
for root in inputs['alias_roots']:
 for parent,ds,fs in os.walk(root,followlinks=False,onerror=lambda e:refs['alias']['errors'].append(str(e))):
  ds[:]=[d for d in ds if d not in ['.git','.cache']]
  for name in ds+fs:
   p=Path(parent)/name
   try:
    if not p.is_symlink():continue
    refs['alias']['symlinks_examined']+=1;raw=os.readlink(p);physical=os.path.realpath(p);lex=os.path.abspath(os.path.join(parent,raw))
    for t in T:
     if not inside(str(p),t) and (inside(physical,t) or inside(lex,t)):
      st=p.lstat();refs['alias']['inbound'].append({'target_tree':t,'link':str(p),'link_target':raw,'physical':physical,'inode':st.st_ino,'device':st.st_dev})
   except OSError as e:refs['alias']['errors'].append(str(e))
seen=set();extensions={'.mjs','.js','.py','.sh','.json','.yml','.yaml','.toml','.service','.timer','.conf'}
for root in inputs['source_roots']:
 for parent,ds,fs in os.walk(root,followlinks=False):
  ds[:]=[d for d in ds if d not in ['node_modules','.git','.cache','__pycache__']]
  for name in fs:
   p=Path(parent)/name
   if p.suffix not in extensions:continue
   try:
    st=p.stat();key=(st.st_dev,st.st_ino)
    if key in seen:continue
    seen.add(key)
    if st.st_size>4000000:refs['runtime_source']['oversize']+=1;continue
    b=p.read_bytes();refs['runtime_source']['files']+=1;refs['runtime_source']['bytes']+=len(b);m=[t for t in T if os.fsencode(t) in b or os.fsencode(Path(t).name) in b]
    if m:refs['runtime_source']['matches'].append({'path':str(p),'target_trees':m,'sha256':hashlib.sha256(b).hexdigest()})
   except OSError:refs['runtime_source']['errors_count']+=1
known=set();pid=os.getpid()
while pid>0 and pid not in known:
 known.add(pid)
 try:pid=int(Path(f'/proc/{pid}/stat').read_text().rsplit(')',1)[1].split()[1])
 except (OSError,ValueError,IndexError):break
job=json.loads((BASE/'verification-job.json').read_text());known.update([job['pid'],job['ppid']])
proc={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'pids':0,'read_counts':{},'errors':{},'external_matches':[],'own_current_audit_matches':[],'live_argv_input_matches':[],'no_raw_env_argv_values_saved':True}
for p in Path('/proc').iterdir():
 if not p.name.isdigit():continue
 pid=int(p.name);proc['pids']+=1;found=[]
 def check(k,s):
  proc['read_counts'][k]=proc['read_counts'].get(k,0)+1;m=hit(s)
  if m:found.append({'field':k,'target_trees':m})
 for kind in ['cwd','root','exe','cmdline','environ','maps','fd']:
  try:
   if kind in ['cwd','root','exe']:check(kind,os.readlink(p/kind))
   elif kind=='fd':
    for fd in (p/kind).iterdir():
     try:check(kind,os.readlink(fd))
     except OSError:pass
   else:
    raw=(p/kind).read_bytes();check(kind,os.fsdecode(raw))
    if kind=='environ' and found and found[-1]['field']==kind:found[-1]['env_keys_only']=[os.fsdecode(v.split(b'=',1)[0]) for v in raw.split(b'\0') if b'=' in v and hit(os.fsdecode(v))]
    if kind=='cmdline' and pid not in known:
     for a in raw.split(b'\0'):
      f=Path(os.fsdecode(a))
      if a and f.is_absolute() and f.suffix in ['.json','.md','.mjs','.py','.sh','.yaml','.yml']:
       try:
        if f.is_file() and f.stat().st_size<1000000:
         m=hit(f.read_text(errors='replace'))
         if m:proc['live_argv_input_matches'].append({'pid':pid,'argument_file':str(f),'target_trees':m})
       except OSError:pass
  except PermissionError:proc['errors'][kind+'-permission']=proc['errors'].get(kind+'-permission',0)+1
  except OSError:proc['errors'][kind+'-vanished']=proc['errors'].get(kind+'-vanished',0)+1
 if found:proc['own_current_audit_matches' if pid in known else 'external_matches'].append({'pid':pid,'fields':found})
refs['process']=proc;refs['ended_at']=datetime.datetime.now(datetime.timezone.utc).isoformat();print(json.dumps(refs,ensure_ascii=False,indent=2))

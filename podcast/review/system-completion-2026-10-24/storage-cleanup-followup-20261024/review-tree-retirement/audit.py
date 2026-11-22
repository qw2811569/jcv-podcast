from pathlib import Path
import os,sys,json,hashlib,subprocess,stat,time,datetime
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
OUT=ROOT/'podcast/review/system-completion-2026-10-24/storage-cleanup-followup-20261024/review-tree-retirement'
TARGETS=[(Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-review-20261024'),'f690c0978cf92c3b2551b7a54842fc52f9210163'),(Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-review-20261024'),'3333a607522f625708b7eaf38a8f5399feda29cb')]
ENV={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
def git(p,*args):return subprocess.check_output(['git','-C',str(p),*args],env=ENV)
def sha(p):
 h=hashlib.sha256()
 with open(p,'rb') as f:
  while b:=f.read(1048576):h.update(b)
 return h.hexdigest()
def save(name,value):
 p=OUT/name
 with p.open('x') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
def within(p,t):return p==str(t) or p.startswith(str(t)+'/')
def target_match(s):return [str(t) for t,_ in TARGETS if str(t) in s or t.name in s]
start=datetime.datetime.now(datetime.timezone.utc).isoformat();roothead=git(ROOT,'rev-parse','HEAD').decode().strip();trees=[]
for tree,expected in TARGETS:
 began=time.monotonic();head=git(tree,'rev-parse','HEAD').decode().strip();branch=git(tree,'symbolic-ref','HEAD').decode().strip();common=git(tree,'rev-parse','--path-format=absolute','--git-common-dir').decode().strip();gitdir=git(tree,'rev-parse','--absolute-git-dir').decode().strip()
 statusraw=git(tree,'status','--porcelain=v1','--untracked-files=all','--ignored=matching','-z')
 untracked=git(tree,'ls-files','--others','--exclude-standard','-z');ignored=git(tree,'ls-files','--others','--ignored','--exclude-standard','-z')
 entries={}
 for raw in git(tree,'ls-tree','-rz','--full-tree',head).split(b'\0'):
  if raw:
   meta,p=raw.split(b'\t',1);mode,kind,oid=meta.split();entries[os.fsdecode(p)]=(mode.decode(),kind.decode(),oid.decode())
 index={}
 for raw in git(tree,'ls-files','--stage','-z').split(b'\0'):
  if raw:
   meta,p=raw.split(b'\t',1);mode,oid,stage=meta.split();index[os.fsdecode(p)]=(mode.decode(),oid.decode(),stage.decode())
 anomalies=[];verified=0;verifiedbytes=0;census=hashlib.sha256();modes={};cat=subprocess.Popen(['git','-C',str(tree),'cat-file','--batch'],env=ENV,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
 for rel,(mode,kind,oid) in sorted(entries.items()):
  modes[mode]=modes.get(mode,0)+1
  if index.get(rel)!=(mode,oid,'0'):anomalies.append({'path':rel,'kind':'index_not_HEAD'})
  if kind!='blob':anomalies.append({'path':rel,'kind':'non_blob_git_entry','mode':mode});continue
  cat.stdin.write((oid+'\n').encode());cat.stdin.flush();header=cat.stdout.readline().decode().strip().split();assert header[0]==oid and header[1]=='blob';size=int(header[2]);p=tree/rel;err=None;h=hashlib.sha256()
  try:
   st=p.lstat()
   if mode=='120000':
    working=os.fsencode(os.readlink(p));expectedblob=cat.stdout.read(size);assert len(expectedblob)==size;h.update(working)
    equal=working==expectedblob
   else:
    equal=stat.S_ISREG(st.st_mode) and bool(st.st_mode&stat.S_IXUSR)==(mode=='100755')
    with p.open('rb') as f:
     remaining=size
     while remaining:
      n=min(1048576,remaining);expectedblob=cat.stdout.read(n);assert len(expectedblob)==n;actual=f.read(n);h.update(actual);equal=equal and actual==expectedblob;remaining-=n
     extra=f.read(1);equal=equal and not extra
   if not equal:err='working_bytes_or_mode_not_Git_blob'
  except (OSError,ValueError) as e:
   err=type(e).__name__+':'+str(e)
   # Unexpected unreadable tracked files stop rather than desynchronizing batch.
   raise
  assert cat.stdout.read(1)==b'\n'
  if err:anomalies.append({'path':rel,'kind':err})
  else:verified+=1;verifiedbytes+=size
  census.update(json.dumps([rel,mode,oid,size,h.hexdigest()],ensure_ascii=False,separators=(',',':')).encode()+b'\n')
 cat.stdin.close();assert cat.wait(timeout=10)==0
 inodekeys=set();alloc=0;apparent=0;dirs=0;leaves=0;unique=[];symlinks=[];hardlinks=[];fs_errors=[]
 for dirpath,subdirs,files in os.walk(tree,followlinks=False,onerror=lambda e:fs_errors.append(str(e))):
  for name in ['.']+subdirs+files:
   p=Path(dirpath) if name=='.' else Path(dirpath)/name
   if name in subdirs and not p.is_symlink():continue
   st=p.lstat();key=(st.st_dev,st.st_ino)
   if key not in inodekeys:inodekeys.add(key);alloc+=st.st_blocks*512;apparent+=st.st_size
   if stat.S_ISDIR(st.st_mode):dirs+=1;continue
   leaves+=1;rel=str(p.relative_to(tree))
   if rel not in entries and rel!='.git':unique.append({'path':rel,'bytes':st.st_size,'blocks_bytes':st.st_blocks*512,'type':'symlink' if p.is_symlink() else 'file'})
   if p.is_symlink():symlinks.append({'path':rel,'target':os.readlink(p)})
   if stat.S_ISREG(st.st_mode) and st.st_nlink>1:hardlinks.append({'path':rel,'nlink':st.st_nlink,'blocks_bytes':st.st_blocks*512})
 d={'tree':str(tree),'expected_head':expected,'head':head,'head_exact':head==expected,'branch':branch,'branch_ref_head':git(tree,'rev-parse',branch).decode().strip(),'common_git':common,'git_dir':gitdir,'git_admin_pointer':(tree/'.git').read_text().strip(),'status':{'porcelain_entries':len([x for x in statusraw.split(b'\0') if x]),'sha256':hashlib.sha256(statusraw).hexdigest(),'untracked_leaves':len([x for x in untracked.split(b'\0') if x]),'ignored_leaves':len([x for x in ignored.split(b'\0') if x])},'tracked':{'head_count':len(entries),'index_count':len(index),'byte_exact_count':verified,'byte_exact_bytes':verifiedbytes,'modes':modes,'streamed_actual_Git_blob_compare':True,'canonical_leaf_census_sha256':census.hexdigest(),'anomalies_count':len(anomalies),'anomalies':anomalies[:30]},'filesystem':{'allocated_unique_inode_bytes':alloc,'apparent_including_directory_bytes':apparent,'unique_inodes':len(inodekeys),'directories':dirs,'leaves':leaves,'untracked_nonadmin_unique_leaves':unique[:30],'unique_leaf_count':len(unique),'symlink_count':len(symlinks),'symlinks':symlinks[:15],'hardlink_count':len(hardlinks),'hardlink_allocated_bytes':sum(x['blocks_bytes'] for x in hardlinks),'hardlinks':hardlinks[:15],'errors':fs_errors[:15]},'commands':{'root_fresh_no_force_remove_argv':['git','-C',str(ROOT),'worktree','remove',str(tree)],'restore_preserved_branch_argv':['git','--git-dir',common,'worktree','add',str(tree),branch.removeprefix('refs/heads/')],'restore_exact_detached_argv':['git','--git-dir',common,'worktree','add','--detach',str(tree),head]},'seconds':time.monotonic()-began}
 trees.append(d);print(json.dumps({'tree':tree.name,'verified':verified,'allocated':alloc,'unique':len(unique),'seconds':d['seconds']}),flush=True)
 # Persist bounded per-tree result as soon as byte verification ends.
 save(tree.name+'.json',d)
# Proc: never save full argv/environment/maps; only exact target locations and env key names.
selfchain=set();pid=os.getpid()
while pid>0 and pid not in selfchain:
 selfchain.add(pid)
 try:pid=int(Path(f'/proc/{pid}/stat').read_text().rsplit(')',1)[1].split()[1])
 except (OSError,ValueError,IndexError):break
proc={'observed_pids':0,'owned_uid':os.geteuid(),'own_process_chain':sorted(selfchain),'component_read_counts':{},'permission_denied_counts':{},'vanished_counts':{},'external_target_matches':[],'own_audit_matches':[],'live_argv_file_target_matches':[]}
for p in Path('/proc').iterdir():
 if not p.name.isdigit():continue
 pid=int(p.name);proc['observed_pids']+=1;found=[]
 def got(component,value):
  proc['component_read_counts'][component]=proc['component_read_counts'].get(component,0)+1
  if target_match(value):found.append({'component':component,'targets':target_match(value)})
 for component in ['cwd','root','exe']:
  try:got(component,os.readlink(p/component))
  except PermissionError:proc['permission_denied_counts'][component]=proc['permission_denied_counts'].get(component,0)+1
  except OSError:proc['vanished_counts'][component]=proc['vanished_counts'].get(component,0)+1
 for component in ['cmdline','environ','maps']:
  try:
   data=(p/component).read_bytes();text=os.fsdecode(data);got(component,text)
   if component=='environ' and found and found[-1]['component']==component:found[-1]['env_keys_only']=[os.fsdecode(x.split(b'=',1)[0]) for x in data.split(b'\0') if b'=' in x and target_match(os.fsdecode(x))]
   if component=='cmdline' and pid not in selfchain:
    for arg in data.split(b'\0'):
     argp=Path(os.fsdecode(arg))
     if arg and argp.is_absolute() and argp.suffix in ['.json','.md','.sh','.py','.mjs','.yaml','.yml']:
      try:
       if argp.is_file() and argp.stat().st_size<=1000000 and target_match(argp.read_text(errors='replace')):proc['live_argv_file_target_matches'].append({'pid':pid,'argument_file':str(argp),'targets':target_match(argp.read_text(errors='replace'))})
      except OSError:pass
  except PermissionError:proc['permission_denied_counts'][component]=proc['permission_denied_counts'].get(component,0)+1
  except OSError:proc['vanished_counts'][component]=proc['vanished_counts'].get(component,0)+1
 try:
  for fd in (p/'fd').iterdir():
   try:got('fd',os.readlink(fd))
   except PermissionError:proc['permission_denied_counts']['fd_link']=proc['permission_denied_counts'].get('fd_link',0)+1
   except OSError:pass
 except PermissionError:proc['permission_denied_counts']['fd_dir']=proc['permission_denied_counts'].get('fd_dir',0)+1
 except OSError:pass
 if found:(proc['own_audit_matches'] if pid in selfchain else proc['external_target_matches']).append({'pid':pid,'matches':found})
save('process-snapshot.json',proc)
# Exact symlink aliases. Do not follow directory symlinks; skip Git object stores and caches.
aliasroots=[Path('/home/chenkuichen/app'),Path('/mnt/data/worktrees'),Path('/home/chenkuichen/.local/bin'),Path('/home/chenkuichen/.config'),Path('/etc/systemd/system'),Path('/usr/local/bin')]
alias={'roots':[str(p) for p in aliasroots],'pruned_real_directory_names':['.git','.cache'],'symlinks_examined':0,'external_into_target':[],'walk_error_count':0,'walk_error_examples':[]}
def walkerr(e):
 alias['walk_error_count']+=1
 if len(alias['walk_error_examples'])<10:alias['walk_error_examples'].append(str(e))
for scanroot in aliasroots:
 if not scanroot.exists():continue
 for parent,dirs,files in os.walk(scanroot,followlinks=False,onerror=walkerr):
  dirs[:]=[x for x in dirs if x not in ['.git','.cache']]
  for n in dirs+files:
   p=Path(parent)/n
   try:
    if not p.is_symlink():continue
    alias['symlinks_examined']+=1;target=os.readlink(p);resolved=os.path.realpath(p);lexical=os.path.abspath(os.path.join(parent,target))
    for t,_ in TARGETS:
     if not within(str(p),t) and (within(resolved,t) or within(lexical,t)):
      st=p.lstat();alias['external_into_target'].append({'link':str(p),'target':target,'resolved':resolved,'inode':st.st_ino,'device':st.st_dev})
   except OSError as e:walkerr(e)
save('alias-snapshot.json',alias)
# Runtime source/launcher references: all registered P3 source roots, not historical review bodies.
por=git(ROOT,'worktree','list','--porcelain').decode();worktrees=[Path(x[9:]) for x in por.splitlines() if x.startswith('worktree ')]
scanroots=[]
for wt in worktrees:
 for rel in ['podcast/tools','scripts','.github']:
  p=wt/rel
  if p.is_dir():scanroots.append(p)
scanroots += [Path('/home/chenkuichen/app/test/scripts'),Path('/home/chenkuichen/.config/systemd'),Path('/etc/systemd/system'),Path('/home/chenkuichen/.local/bin'),Path('/home/chenkuichen/app/jcv-podcast/.git/hooks')]
refs={'scope':'Actual working source/launcher/config files across registered P3 worktrees; historical podcast/review/docs bodies excluded, live argv input files scanned above','roots':len(scanroots),'files_examined':0,'bytes_examined':0,'errors_count':0,'oversize_count':0,'matches':[]};seen=set();extensions={'.mjs','.js','.py','.sh','.json','.yaml','.yml','.toml','.service','.timer','.conf'}
for base in scanroots:
 if not base.exists():continue
 for parent,dirs,files in os.walk(base,followlinks=False):
  dirs[:]=[d for d in dirs if d not in ['node_modules','.git','.cache','__pycache__','fixtures','testlib']]
  for n in files:
   p=Path(parent)/n
   if p.suffix not in extensions:continue
   try:
    st=p.stat();key=(st.st_dev,st.st_ino)
    if key in seen:continue
    seen.add(key)
    if st.st_size>4000000:refs['oversize_count']+=1;continue
    raw=p.read_bytes();refs['files_examined']+=1;refs['bytes_examined']+=len(raw)
    matches=[str(t) for t,_ in TARGETS if os.fsencode(t.name) in raw or os.fsencode(str(t)) in raw]
    if matches and len(refs['matches'])<50:refs['matches'].append({'path':str(p),'targets':matches,'sha256':hashlib.sha256(raw).hexdigest()})
   except OSError:refs['errors_count']+=1
save('runtime-reference-snapshot.json',refs)
# Root retained accepted source plus immutable Pi native report originals; no duplicate copy.
review=ROOT/'podcast/review/system-completion-2026-10-24';pres=[]
for (tree,_),adopt,pipkg in zip(TARGETS,['C04-C05-R4-root-adoption','C02-S1-root-adoption'],['C04-C05-R4-pi-review','C02-S1-pi-review']):
 decision=json.loads((review/adopt/'root-decision.json').read_text());paths=decision.get('sourceChanged',decision.get('actualSourceChangedPaths',[]));source=[]
 for rel in paths:source.append({'path':rel,'candidate_sha256':sha(tree/rel),'root_sha256':sha(ROOT/rel),'exact':sha(tree/rel)==sha(ROOT/rel)})
 pp=review/pipkg;originals=[]
 for name in ['native-session-final.json','native-pi-envelope.json','report.md','report.json','summary.json','evidence-manifest.json','controller-native-review-closeout.json','controller-source-review-closeout.json']:
  p=pp/name
  if p.is_file():originals.append({'path':str(p.relative_to(ROOT)),'bytes':p.stat().st_size,'sha256':sha(p)})
 manifest=json.loads((pp/'evidence-manifest.json').read_text());manifestverify=None
 if 'files' in manifest:
  bad=[]
  for x in manifest['files']:
   p=pp/x['path']
   if not p.is_file() or sha(p)!=x['sha256']:bad.append(x['path'])
  manifestverify={'file_count':len(manifest['files']),'mismatch_count':len(bad),'mismatches':bad[:20]}
 pres.append({'tree':str(tree),'adoption_decision':{'path':str((review/adopt/'root-decision.json').relative_to(ROOT)),'sha256':sha(review/adopt/'root-decision.json'),'verdict':decision.get('decision',decision.get('piVerdict'))},'accepted_source_count':len(source),'accepted_source_exact':all(x['exact'] for x in source),'accepted_source':source,'root_Pi_originals':originals,'root_Pi_manifest_verification':manifestverify,'historical_review_paths_are_recovery_locators_not_live_dependencies':True})
save('root-preservation.json',pres)
summary={'schema':'p3-two-review-tree-retirement-readonly/v1','started_at':start,'ended_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'root_head_before':roothead,'root_head_after':git(ROOT,'rev-parse','HEAD').decode().strip(),'scope_exactly_two_trees':True,'trees':[],'process_snapshot':'process-snapshot.json','alias_snapshot':'alias-snapshot.json','runtime_references':'runtime-reference-snapshot.json','root_preservation':'root-preservation.json','mutations_performed':False,'root_fresh_no_force_removal_required':True}
for d,pr in zip(trees,pres):
 blockers=[]
 if not d['head_exact']:blockers.append('HEAD mismatch')
 if any(d['status'][k] for k in ['porcelain_entries','untracked_leaves','ignored_leaves']):blockers.append('dirty/untracked/ignored')
 if d['tracked']['anomalies_count'] or d['tracked']['byte_exact_count']!=d['tracked']['head_count']:blockers.append('tracked byte mismatch')
 if d['filesystem']['unique_leaf_count'] or d['filesystem']['errors']:blockers.append('unique/unreadable working leaf')
 if any(d['tree'] in x['targets'] for x in alias['external_into_target']):blockers.append('external alias')
 if any(any(d['tree'] in y['targets'] for y in x['matches']) for x in proc['external_target_matches']):blockers.append('active process reference')
 if any(d['tree'] in x['targets'] for x in proc['live_argv_file_target_matches']):blockers.append('active launcher input reference')
 if any(d['tree'] in x['targets'] for x in refs['matches']):blockers.append('actual source/launcher reference')
 if not pr['accepted_source_exact']:blockers.append('accepted root source differs')
 summary['trees'].append({'tree':d['tree'],'head':d['head'],'branch':d['branch'],'verdict':'READY_FOR_ROOT_FRESH_NO_FORCE_REMOVE' if not blockers else 'BLOCKED','blockers':blockers,'allocated_bytes':d['filesystem']['allocated_unique_inode_bytes'],'unique_inodes':d['filesystem']['unique_inodes'],'tracked_byte_exact':d['tracked']['byte_exact_count'],'detail':Path(d['tree']).name+'.json','restore_argv':d['commands']['restore_exact_detached_argv']})
summary['process_coverage_limitations']={'permission_denied_counts':proc['permission_denied_counts'],'vanished_counts':proc['vanished_counts'],'no_claim_for_unreadable_nonowned_kernel_or_privileged_process_fields':True};summary['alias_walk_errors']=alias['walk_error_count'];summary['source_scan_errors']=refs['errors_count'];summary['source_scan_oversize']=refs['oversize_count']
save('summary.json',summary);print(json.dumps(summary,ensure_ascii=False,indent=2),flush=True)

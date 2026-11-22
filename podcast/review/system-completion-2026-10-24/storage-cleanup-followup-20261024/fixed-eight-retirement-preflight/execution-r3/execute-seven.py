from pathlib import Path
import os,sys,json,hashlib,subprocess,stat,datetime,time
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');BASE=ROOT/'podcast/review/system-completion-2026-10-24/storage-cleanup-followup-20261024/fixed-eight-retirement-preflight';EXE=BASE/'execution-r3';ENV={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
EXPECTED=['p3-event-runtime-r2-20261024','p3-event-runtime-r4-20261024','p3-c14-ci-r2-20261024','p3-c14-ci-closure-r3-20261024','p3-c14-row-retention-r4-20261024','p3-c14-session-alignment-r5-20261024','p3-calendar-fresh-s1-20261024']
MAIN=Path('/home/chenkuichen/app/jcv-podcast');H=ROOT.parent/'p3-system-completion-20261023';WEB=ROOT.parent/'p3-web-resume-r2-20261024';E='refs/heads/p3/system-completion-evidence-f121923d-20261023'
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb') as f:
  while b:=f.read(1048576):h.update(b)
 return h.hexdigest()
def rawsha(b):return hashlib.sha256(b).hexdigest()
def git(p,*args):return subprocess.check_output(['git','-C',str(p),*args],env=ENV,stderr=subprocess.PIPE)
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def fsyncdir(p):
 fd=os.open(p,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
 try:os.fsync(fd)
 finally:os.close(fd)
def write_new(p,raw,mode=0o600):
 fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,mode)
 with os.fdopen(fd,'wb') as f:f.write(raw);f.flush();os.fsync(f.fileno())
 fsyncdir(Path(p).parent)
def save(name,obj):write_new(EXE/name,(json.dumps(obj,ensure_ascii=False,indent=2)+'\n').encode())
def private_dirs(p,root):
 assert p==root or p.is_relative_to(root)
 missing=[];q=p
 while not q.exists():missing.append(q);q=q.parent
 for q in reversed(missing):q.mkdir(mode=0o700);fsyncdir(q.parent)
 for q in [p,*[x for x in p.parents if x==root or x.is_relative_to(root)]]:
  assert not q.is_symlink() and stat.S_IMODE(q.stat().st_mode)==0o700

def unique_set(tree):
 r=set()
 for args in [('ls-files','--others','--exclude-standard','-z'),('ls-files','--others','--ignored','--exclude-standard','-z')]:r.update(os.fsdecode(x) for x in git(tree,*args).split(b'\0') if x)
 return r

def payload(leaf):
 p=Path(leaf['source_absolute']);return os.fsencode(os.readlink(p)) if leaf['type']=='symlink' else p.read_bytes()
def assert_original(leaf):
 p=Path(leaf['source_absolute']);st=p.lstat();x=leaf['expected_original'];actual={'inode':st.st_ino,'device':st.st_dev,'mode_octal':oct(stat.S_IMODE(st.st_mode)),'uid':st.st_uid,'gid':st.st_gid,'bytes':st.st_size,'mtime_ns':st.st_mtime_ns,'ctime_ns':st.st_ctime_ns,'nlink':st.st_nlink}
 for k,v in actual.items():assert v==x[k],f'original identity drift {p}:{k}'
 assert (stat.S_ISLNK(st.st_mode) if leaf['type']=='symlink' else stat.S_ISREG(st.st_mode));assert rawsha(payload(leaf))==x['sha256'],f'original SHA drift {p}'
 q=p.parent
 while q!=Path(leaf['tree_root']):assert not q.is_symlink();q=q.parent
 return actual

def allocated(tree):
 seen=set();blocks=0
 for parent,ds,fs in os.walk(tree,followlinks=False):
  for n in ['.']+ds+fs:
   p=Path(parent) if n=='.' else Path(parent)/n
   if n in ds and not p.is_symlink():continue
   st=p.lstat();k=(st.st_dev,st.st_ino)
   if k not in seen:seen.add(k);blocks+=st.st_blocks*512
 return {'allocated_bytes':blocks,'inodes':len(seen)}

def source_state():
 state={'heads':{'root':git(ROOT,'rev-parse','HEAD').decode().strip(),'main':git(MAIN,'rev-parse','HEAD').decode().strip(),'H':git(H,'rev-parse','HEAD').decode().strip(),'Htree':git(H,'rev-parse','HEAD^{tree}').decode().strip(),'E':git(ROOT,'rev-parse',E).decode().strip()},'source_pins':[],'C09':[]}
 assert state['heads']=={'root':'84ee22d780edcc1f1f0a15dc93d5d7c6d4645458','main':'61be6aef29358dc57aba4f2d418f32c22cb59350','H':'f121923dbff2d12d067d3d3b47c8538159008307','Htree':'c98f4b6ef34b0a10e0a631ca814743128884f951','E':'60845080df31c4d157fdae9b168247c13efa91c3'}
 for pin in GUARD['source_pins']+GUARD['audio_asr_pins']+[GUARD['main_ep66']]:
  p=Path(pin['path']);h=sha(p);assert h==pin['sha256'],f'protected SHA drift {p}'
  state['source_pins' if pin in GUARD['source_pins'] else 'C09'].append({'path':str(p),'bytes':p.stat().st_size,'sha256':h})
 # Bound main dirty/source metadata; unrelated ignored cache/runtime is not a gate.
 dirty=[os.fsdecode(x) for x in git(MAIN,'diff','--name-only','HEAD','-z').split(b'\0') if x]
 source_dirty=[rel for rel in dirty if rel.startswith(('podcast/tools/','scripts/','.github/')) or rel in ['package.json','package-lock.json','AGENTS.md']];state['main_tracked_dirty_source_names']=source_dirty;state['main_dirty_source_pins']=[{'path':rel,'sha256':sha(MAIN/rel)} for rel in source_dirty if (MAIN/rel).is_file()]
 nm=Path(GUARD['canonical_node_modules']);st=nm.stat();state['canonical_dependencies']={'path':str(nm),'physical':os.path.realpath(nm),'device':st.st_dev,'inode':st.st_ino,'anchors':[{'path':p,'sha256':sha(p),'bytes':Path(p).stat().st_size} for p in GUARD['canonical_anchors']]}
 dirtyweb=json.loads((BASE/'blocked-web-readback.json').read_text());weboriginal=json.loads((BASE/'p3-web-resume-r2-20261024.json').read_text());web=[]
 for x in weboriginal['unique_leaves']:
  p=WEB/x['path'];st=p.lstat();h=rawsha(os.fsencode(os.readlink(p))) if p.is_symlink() else sha(p);assert h==x['sha256'];web.append([x['path'],st.st_ino,st.st_dev,st.st_size,stat.S_IMODE(st.st_mode),st.st_mtime_ns,st.st_ctime_ns,h])
 for x in dirtyweb['tracked_modified']:assert sha(WEB/x['path'])==x['working_sha256']
 assert unique_set(WEB)=={x['path'] for x in weboriginal['unique_leaves']}
 state['blocked_web']={'head':git(WEB,'rev-parse','HEAD').decode().strip(),'unique_count':len(web),'unique_identity_census_sha256':rawsha(json.dumps(web,ensure_ascii=False,separators=(',',':')).encode()),'tracked_working_sha256':[x['working_sha256'] for x in dirtyweb['tracked_modified']]};assert state['blocked_web']['head']=='c0628ea69c5f2c4d23ecd6937f433562c32adeb7'
 return state

def tree_gate(t,expect_uniques=True):
 p=Path(t['tree']);assert p==ROOT.parent/p.name and p.name in EXPECTED and not p.is_symlink();assert git(p,'rev-parse','HEAD').decode().strip()==t['head'];assert git(p,'symbolic-ref','HEAD').decode().strip()==t['branch_preserved'];assert git(p,'rev-parse',t['branch_preserved']).decode().strip()==t['head'];assert git(p,'rev-parse','--path-format=absolute','--git-common-dir').decode().strip()==t['common_git'];assert not git(p,'diff','--name-only','HEAD','-z')
 assert unique_set(p)==({x['source_relative'] for x in t['leaves']} if expect_uniques else set())
 if expect_uniques:
  for x in t['leaves']:assert_original(x)
 else:
  markers=[]
  for entry in git(p,'status','--porcelain=v1','--untracked-files=all','--ignored=matching','-z').split(b'\0'):
   if not entry:continue
   assert entry.startswith(b'!! '),f'non-ignored status after zero-unique census: {entry!r}'
   rel=os.fsdecode(entry[3:]);q=p/rel
   assert q.is_relative_to(p) and q.is_dir() and not q.is_symlink()
   count=0
   for base,dirs,files in os.walk(q,followlinks=False):
    assert not files and all(not (Path(base)/d).is_symlink() for d in dirs),f'nonempty ignored marker {q}'
    count+=len(dirs)
   markers.append({'relative':rel,'empty_leaf_census':0,'nested_directories':count})
  if markers:save('empty-ignored-markers-'+p.name+'-'+str(time.time_ns())+'.json',{'tree':str(p),'markers':markers,'unique_leaf_count':0,'tracked_changes':0})

def live_gate(label):
 p=subprocess.run(['sudo','-n','python3',str(EXE/'live-gate.py'),str(BASE/'archive-plan.json')],capture_output=True,timeout=120)
 write_new(EXE/(label+'.stderr'),p.stderr);assert p.returncode==0,f'live gate helper exit {p.returncode}'
 d=json.loads(p.stdout);save(label+'.json',d)
 assert not d['inbound_aliases'] and not d['alias_errors'] and not d['external_process_matches'] and not d['permission_errors'] and not d['live_launcher_inputs'],f'live dependency gate {label}'

def restore_missing(t,removed):
 result=[]
 for leaf in t['leaves']:
  if leaf['source_relative'] not in removed:continue
  p=Path(leaf['source_absolute'])
  if os.path.lexists(p):result.append({'path':str(p),'action':'existing left untouched'});continue
  if not p.parent.exists():result.append({'path':str(p),'action':'parent missing; no recursive recreation'});continue
  raw=Path(leaf['private_payload_path']).read_bytes();assert rawsha(raw)==leaf['expected_original']['sha256']
  if leaf['type']=='symlink':os.symlink(os.fsdecode(raw),p)
  else:
   write_new(p,raw,int(leaf['expected_original']['mode_octal'],8));os.chmod(p,int(leaf['expected_original']['mode_octal'],8));os.utime(p,ns=(leaf['expected_original']['atime_ns'],leaf['expected_original']['mtime_ns']))
  result.append({'path':str(p),'action':'restored absent unique','sha256':rawsha(raw),'original_inode_not_recreated':True})
 return result


os.umask(0o077)
prior=json.loads((BASE/'execution-r2/result.json').read_text())
result={'schema':'p3-fixed-seven-controller-continuation/v1','started_at':now(),'prior_execution':'execution-r2','private_archived_trees':prior['private_archived_trees'],'private_payload_bytes':prior['private_payload_bytes'],'private_manifests':prior['private_manifests'],'removed_trees':prior['removed_trees'].copy(),'restores':[],'force_or_git_clean':False,'other_worktrees_retired':False}
current=None;unlinked=[]
try:
 write_new(EXE/'ONE_USE_CLAIM',json.dumps({'pid':os.getpid(),'at':now()}).encode())
 release=json.loads((BASE/'root-execution-release.json').read_text());assert release['status']=='RELEASED_ONE_USE_EXACT_SEVEN' and release['owner']=='/root/c14_ci_r2'
 assert sha(BASE/'archive-plan.json')==release['plan']['sha256'] and sha(BASE/'manifest.json')==release['sealed_manifest']['sha256']
 for f in json.loads((BASE/'manifest.json').read_text())['files']:assert sha(BASE/f['path'])==f['sha256']
 PLAN=json.loads((BASE/'archive-plan.json').read_text());GUARD=json.loads((EXE/'guard-inputs.json').read_text());assert [Path(x['tree']).name for x in PLAN['trees']]==EXPECTED
 assert prior['status']=='STOPPED_NO_FORCE_PRESERVED' and len(prior['removed_trees'])==1 and prior['private_payload_bytes']==90913 and len(prior['restores'])==2
 private=Path(release['private_parent']);assert private.is_dir() and not private.is_symlink() and private.resolve()==private and stat.S_IMODE(private.stat().st_mode)==0o700
 for m in prior['private_manifests']:assert sha(m['path'])==m['sha256']
 for p in private.rglob('*'):assert not p.is_symlink() and stat.S_IMODE(p.stat().st_mode)==(0o700 if p.is_dir() else 0o600)
 resumed=[]
 restores={x['path']:x for x in prior['restores']}
 for t in PLAN['trees']:
  for leaf in t['leaves']:
   leaf['tree_root']=t['tree'];assert sha(leaf['private_payload_path'])==leaf['expected_original']['sha256']
   if leaf['source_absolute'] in restores:
    p=Path(leaf['source_absolute']);st=p.lstat();old=leaf['expected_original'];r=restores[str(p)]
    assert r['action']=='restored absent unique' and r['sha256']==old['sha256'] and r['original_inode_not_recreated']
    fresh={'inode':st.st_ino,'device':st.st_dev,'mode_octal':oct(stat.S_IMODE(st.st_mode)),'uid':st.st_uid,'gid':st.st_gid,'bytes':st.st_size,'mtime_ns':st.st_mtime_ns,'ctime_ns':st.st_ctime_ns,'nlink':st.st_nlink}
    assert p.is_file() and not p.is_symlink() and sha(p)==old['sha256']
    for k in ('device','mode_octal','uid','gid','bytes','mtime_ns','nlink'):assert fresh[k]==old[k],f'restored identity unexpected drift {p}:{k}'
    resumed.append({'path':str(p),'original_expected':dict(old),'after_controller_restore':fresh,'sha256':sha(p),'reason':'R2 automatic exact-byte restore changes inode and ctime only'})
    leaf['expected_original']={**old,**fresh}
 save('controller-restored-identities.json',resumed);assert len(resumed)==2
 first=PLAN['trees'][0];assert not Path(first['tree']).exists() and prior['removed_trees'][0]['tree']==first['tree'];assert git(ROOT,'rev-parse',first['branch_preserved']).decode().strip()==first['head']
 for t in PLAN['trees'][1:]:tree_gate(t)
 baseline=source_state();assert baseline==json.loads((BASE/'execution-r2/protected-before.json').read_text());save('protected-before.json',baseline);live_gate('live-before-continuation')
 allprivate=[p for p in private.rglob('*') if p.is_file()]
 ignored=git(ROOT,'check-ignore','-z','--stdin') if False else subprocess.run(['git','-C',str(ROOT),'check-ignore','-z','--stdin'],input=b'\0'.join(str(p.relative_to(ROOT)).encode() for p in allprivate)+b'\0',capture_output=True,env=ENV)
 assert ignored.returncode==0 and len([x for x in ignored.stdout.split(b'\0') if x])==len(allprivate)
 save('private-reverified.json',{'payload_bytes':90913,'all16_sha_exact':True,'files':len(allprivate),'git_ignored':True,'allocation':allocated(private),'not_recopied':True})
 for i,t in enumerate(PLAN['trees'][1:],2):
  current=t;unlinked=[];assert source_state()==baseline;tree_gate(t);live_gate(f'live-before-tree-{i}');before=allocated(Path(t['tree']));tree_gate(t)
  for leaf in t['leaves']:
   assert_original(leaf);assert sha(leaf['private_payload_path'])==leaf['expected_original']['sha256'];p=Path(leaf['source_absolute']);fd=os.open(p.parent,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
   try:os.unlink(p.name,dir_fd=fd);os.fsync(fd)
   finally:os.close(fd)
   unlinked.append(leaf['source_relative'])
  save(f'tree-{i}-unique-unlinked.json',{'at':now(),'tree':t['tree'],'exact_preserved_unique_unlinked':unlinked});tree_gate(t,False);assert source_state()==baseline
  cmd=t['root_no_force_remove_argv'];assert cmd==['git','-C',str(ROOT),'worktree','remove',t['tree']]
  started=now();p=subprocess.run(cmd,capture_output=True,env=ENV,timeout=120);write_new(EXE/f'tree-{i}-remove.stdout',p.stdout);write_new(EXE/f'tree-{i}-remove.stderr',p.stderr);save(f'tree-{i}-remove.json',{'argv':cmd,'start':started,'end':now(),'exit_code':p.returncode,'stdout_sha256':rawsha(p.stdout),'stderr_sha256':rawsha(p.stderr)});assert p.returncode==0,f'no-force remove exit {p.returncode}';assert not Path(t['tree']).exists();assert git(ROOT,'rev-parse',t['branch_preserved']).decode().strip()==t['head'];assert source_state()==baseline
  result['removed_trees'].append({'tree':t['tree'],'head':t['head'],'branch':t['branch_preserved'],'removed_allocated':before,'restore_worktree_argv':t['restore_worktree_argv'],'private_manifest':str(Path(t['private_parent'])/'preserved-manifest.json')});unlinked=[];current=None;print(json.dumps({'stage':'NO_FORCE_REMOVED','tree':Path(t['tree']).name,'archived':7,'removed':len(result['removed_trees'])}),flush=True)
 live_gate('live-final');after=source_state();assert after==baseline;save('protected-after.json',after)
 for t in PLAN['trees']:
  for leaf in t['leaves']:assert sha(leaf['private_payload_path'])==leaf['expected_original']['sha256']
 result.update(status='COMPLETE_SEVEN_PRESERVED_AND_NO_FORCE_REMOVED',finished_at=now(),deleted_allocated_bytes=sum(x['removed_allocated']['allocated_bytes'] for x in result['removed_trees']),private_retained_allocation=allocated(private),protected_source64_union_exact=True,main_EP66_C09_exact=True,canonical_dependencies_exact=True,H_E_refs_exact=True,blocked_web_exact=True,private_git_ignored=True,private_uploaded=False)
except Exception as e:
 if current is not None and unlinked and Path(current['tree']).exists():
  try:result['restores']=restore_missing(current,unlinked)
  except Exception as re:result['restore_error']={'name':type(re).__name__,'message':str(re)}
 result.update(status='STOPPED_NO_FORCE_PRESERVED',finished_at=now(),error={'name':type(e).__name__,'message':str(e)});print(json.dumps({'stage':'STOPPED','archived':7,'removed':len(result['removed_trees']),'error':result['error']}),flush=True);save('result.json',result);raise
save('result.json',result);print(json.dumps({'stage':'COMPLETE','archived':7,'removed':7,'deleted_allocated_bytes':result['deleted_allocated_bytes'],'private_allocated_bytes':result['private_retained_allocation']['allocated_bytes']}),flush=True)

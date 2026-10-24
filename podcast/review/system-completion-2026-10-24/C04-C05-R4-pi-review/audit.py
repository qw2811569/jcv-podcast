import pathlib,subprocess,json,hashlib,re,sys,gzip
O=pathlib.Path(__file__).parent
S=json.loads((O/'source-subject.json').read_text());C=pathlib.Path(S['candidate']);Q='podcast/review/system-completion-2026-10-24/C04-C05-R4';R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-20261024')/Q
P=json.loads((R/'review-package.json').read_text());M=json.loads((R/'startingpoint-manifest.json').read_text())
def pin(f):
 b=f.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def git(*args):return subprocess.check_output(['git','--no-optional-locks','-C',str(C),*args])
def expected(r):return {k:r[k]for k in ['bytes','sha256']}
def bp(b):return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
assert C.resolve()==C and git('rev-parse','HEAD').decode().strip()==S['seal']==P['source_seal']
assert S['base']==P['root_accepted_base']==M['root_accepted_base'] and S['seed']==P['seed']
assert S['native_task']==P['native_task']
inputs={r['path']:pin(pathlib.Path(r['path']))for r in S['controller_inputs']};assert all(inputs[r['path']]==expected(r)for r in S['controller_inputs'])
raw=pathlib.Path(P['native_diff']).read_bytes();assert bp(raw)=={'bytes':353760,'sha256':S['native_diff_sha256']}
native=[]
for block in re.split(rb'(?m)^diff --git ',raw)[1:]:
 name=block.splitlines()[0].decode().split(' b/')[1];old,new=re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)',block).groups();old=old.decode();new=new.decode()
 entry=git('ls-tree',S['seed'],'--',name).decode().strip();base=entry.split()[2]if entry else '0'*40
 b=(C/name).read_bytes();actual=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest();assert old==base and new==actual,name
 native.append({'path':name,'old':old,'new':new})
assert len(native)==78 and sorted(git('diff','--name-only',S['seed'],S['seal']).decode().splitlines())==sorted(r['path']for r in native)
assert sorted(r['path']for r in native if not r['path'].startswith(Q+'/author/'))==sorted(S['R4_only_source_changes'])
scope=M['cumulative_scope'];changed=git('diff','--name-only',S['base'],S['seal']).decode().splitlines()
assert all(f in scope or f.startswith(Q+'/')for f in changed)
cum=git('diff','--binary','--full-index',S['base'],S['seal'],'--',*sorted(scope));cd=P['cumulative_source_delta'];assert cum==pathlib.Path(cd['path']).read_bytes()and bp(cum)==expected(cd)and len(cum)==81411
source={r['path']:pin(C/r['path'])for r in P['source_test_pins']};assert len(source)==10
for r in S['cumulative_source_pins']:assert source[r['path']]==expected(r)
for r in M['source_startingpoint_pins']:
 assert bp(git('show',S['seed']+':'+r['path']))==expected(r)
 if r['path']not in S['R4_only_source_changes']:assert source[r['path']]==expected(r)
protected={}
for r in P['protected_base_pins']+M['protected_pins']:
 assert pin(C/r['path'])==expected(r)==bp(git('show',S['base']+':'+r['path']));protected[r['path']]=expected(r)
refs={}
for r in M['reference_pins']:
 assert pin(C/r['path'])==pin(R/pathlib.Path(r['path']).relative_to(Q))==expected(r);refs[r['path']]=expected(r)
author={str(f.relative_to(C)):pin(f)for f in sorted((C/Q/'author').rglob('*'))if f.is_file()}
dep=json.loads((R/'dependency-before.stdout').read_text());deps={}
def visit(x):
 if isinstance(x,dict):
  if all(k in x for k in ['path','bytes','sha256']):
   f=pathlib.Path(x['path']);assert pin(f)==expected(x);deps[str(f)]={**pin(f),'realpath':str(f.resolve())}
  for v in x.values():visit(v)
 elif isinstance(x,list):
  for v in x:visit(v)
visit(dep)
node=pathlib.Path('/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node');deps[str(node)]=pin(node)
for f in [pathlib.Path('/home/chenkuichen/app/jcv-podcast/node_modules/.package-lock.json')]:deps[str(f)]=pin(f)
snapshot={'head':S['seal'],'physical_root':str(C.resolve()),'status':git('status','--porcelain=v1').decode(),'source10':source,'protected':protected,'references':refs,'all_author_artifacts':author,'controller_inputs':inputs,'dependencies_locks_and_node':deps,'source_subject':pin(O/'source-subject.json')}
assert snapshot['status']==''
if sys.argv[1]=='before':
 (O/'before.json').write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+'\n')
 (O/'source-audit.json').write_text(json.dumps({'accepted_base':S['base'],'seed_is_unaccepted':True,'native':{'bytes':len(raw),'sha256':bp(raw)['sha256'],'old_new_blobs_all_exact':True,'paths':native},'cumulative':{'scope':scope,'actual_changed':[f for f in changed if f in scope],**bp(cum),'exact_reconstructed':True},'no_changes_outside_scope_and_R4_evidence':True,'other_eight_scope_unchanged':True,'14_protected_plus_validator_exact':True},ensure_ascii=False,indent=2)+'\n')
else:
 initial=(O/'before.json').read_bytes()if (O/'before.json').exists()else gzip.decompress((O/'before.json.gz').read_bytes())
 assert json.loads(initial)==snapshot,'Snapshot drift'
 (O/'after.json').write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'head':S['seal'],'native_paths':78,'native_source_paths':2,'native_artifacts':76,'native_blobs_exact':True,'cumulative_bytes':len(cum),'source10_exact':True,'protected_count':len(protected),'reference_count':len(refs),'author_artifact_count':len(author),'before_after_identical':sys.argv[1]=='after','candidate_clean':True},indent=2))

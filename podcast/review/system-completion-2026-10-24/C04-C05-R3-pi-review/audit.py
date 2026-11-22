import pathlib,subprocess,json,hashlib,re,sys,gzip
O=pathlib.Path(__file__).parent
R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R3')
p=json.loads((R/'review-package.json').read_text());C=pathlib.Path(p['candidate_root']);A=C/'podcast/review/system-completion-2026-10-24/C04-C05-R3'
def git(*args):return subprocess.check_output(['git','--no-optional-locks','-C',str(C),*args])
def pin(f):
 b=f.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def blob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
assert C.resolve()==C
raw=pathlib.Path(p['native_diff']).read_bytes();assert len(raw)==p['native_diff_bytes']and hashlib.sha256(raw).hexdigest()==p['native_diff_sha256']
rows=[]
for block in re.split(rb'(?m)^diff --git ',raw)[1:]:
 name=block.splitlines()[0].decode().split(' b/')[1];old,new=re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)',block).groups();old=old.decode();new=new.decode();base=git('ls-tree',p['seed'],'--',name).decode().strip();base=base.split()[2]if base else '0'*40
 actual=blob((C/name).read_bytes());assert old==base and new==actual,name
 rows.append({'path':name,'old':old,'new':new,'exact':True,**pin(C/name)})
assert sorted(git('diff','--name-only',p['seed'],p['source_seal']).decode().splitlines())==sorted(r['path']for r in rows)
scope={r['path']for r in p['source_test_pins']};allbase=git('diff','--name-only',p['root_accepted_base'],p['source_seal']).decode().splitlines();cumulative=[f for f in allbase if f in scope]
assert all(f in scope or f.startswith('podcast/review/system-completion-2026-10-24/C04-C05-R3/')for f in allbase)
cd=p['cumulative_source_delta'];assert pin(pathlib.Path(cd['path']))=={'bytes':cd['bytes'],'sha256':cd['sha256']}
# Exact reconstruction of the source-only diff, without applying anything.
cum=git('diff','--binary','--full-index',p['root_accepted_base'],p['source_seal'],'--',*sorted(scope))
cum_exact=cum==pathlib.Path(cd['path']).read_bytes()
provenance=json.loads((R/'seed-provenance.json').read_text());refs=[]
for r in provenance['reference_files']:
 expected={k:r[k]for k in ['bytes','sha256']};assert pin(R/r['path'])==pin(A/r['path'])==expected,r['path'];refs.append(r)
protected=[]
for r in provenance['protected_base_files_exact']:
 b=(C/r['path']).read_bytes();assert b==git('show',p['root_accepted_base']+':'+r['path']);assert pin(C/r['path'])=={k:r[k]for k in ['bytes','sha256']};protected.append(r)
author=[]
for f in sorted(A.rglob('*')):
 if f.is_file()and 'reference'not in f.relative_to(A).parts:
  b=f.read_bytes();entry={'path':str(f.relative_to(A)),**pin(f)}
  if f.suffix=='.stdout':
   s=b.decode();entry['footer']=s.splitlines()[-9:];entry['named_failures']=[l for l in s.splitlines()if '"status":"FAIL"'in l]
  author.append(entry)
pins={r['path']:pin(C/r['path'])for r in p['source_test_pins']};assert all(pins[r['path']]=={k:r[k]for k in ['bytes','sha256']}for r in p['source_test_pins'])
head=git('rev-parse','HEAD').decode().strip();assert head==p['source_seal']
d={'candidate_physical_root':str(C.resolve()),'head':head,'status':git('status','--porcelain=v1').decode(),'source_pins':pins,'native_bytes':len(raw),'native_sha256':hashlib.sha256(raw).hexdigest(),'native_rows':rows,'native_old_new_all_exact':True,'cumulative_actual_changed_paths':cumulative,'cumulative_diff_pin':pin(pathlib.Path(cd['path'])),'cumulative_diff_exact_reconstruction':cum_exact,'no_source_change_outside_10_allowlist_from_accepted_root':True,'protected_base_pins':protected,'references':refs,'author_artifacts_readback':author,'inputs':{f:pin(R/f)for f in ['review-package.json','work-order.md','native-task-source-receipt.json','review-candidate.json','seed-provenance.json','allowlist.json']}}
if sys.argv[1]=='after':
 initial=(O/'before.json').read_bytes()if (O/'before.json').exists()else gzip.decompress((O/'before.json.gz').read_bytes())
 assert json.loads(initial)==d,'Fresh candidate/reference/author snapshot drift'
 b=(json.dumps(d,ensure_ascii=False,indent=2)+'\n').encode()
 (O/'after.json.gz').write_bytes(gzip.compress(b,mtime=0))
 (O/'final-source-pins.json').write_text(json.dumps({'head':head,'status':d['status'],'source_pins':pins,'reference_pins':{r['path']:{k:r[k]for k in ['bytes','sha256']}for r in refs},'protected_base_pins':protected,'fresh_before_after_identical':True,'complete_after_snapshot':{'path':'after.json.gz','raw_bytes':len(b),'raw_sha256':hashlib.sha256(b).hexdigest(),'readback':'gzip -dc after.json.gz'}},ensure_ascii=False,separators=(',',':'))+'\n')
else:
 (O/(sys.argv[1]+'.json')).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'head':head,'status':d['status'],'native_paths':len(rows),'native_old_new_exact':True,'cumulative_paths':cumulative,'cumulative_exact_reconstruction':cum_exact,'all_10_pins':True,'all_reference_and_protected_exact':True},indent=2))

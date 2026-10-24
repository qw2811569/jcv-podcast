import pathlib,json,hashlib,gzip,re,subprocess,difflib
O=pathlib.Path(__file__).parent;S=json.loads((O/'source-subject.json').read_text());C=pathlib.Path(S['candidate']);Q='podcast/review/system-completion-2026-10-24/C04-C05-R4';R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-20261024')/Q;A=C/Q/'author'
def pin(f):
 b=f.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def expected(r):return {k:r[k]for k in ['bytes','sha256']}
def save(n,d): (O/n).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def rows(f):return [(i,json.loads(l))for i,l in enumerate(f.read_text().splitlines(),1)if l.startswith('{')]
reference=json.loads((R/'reference/r3-pi-case-results.json').read_text());original=reference['cases']+reference['supplemental_cases'];names={r['name']:r for r in original};assert len(names)==59
cases=[];streams={}
for label in ['matrix','normal','consumers','friday-compatibility','positive-boundaries']:
 r=[{'name':d['name'],'status':d['status'],'raw':label+'.stdout','line':i,'R3_status':names[d['name']]['status']}for i,d in rows(O/(label+'.stdout'))if 'name'in d and d.get('status')in ['PASS','FAIL']]
 assert all(d['status']=='PASS'for d in r);cases.extend(r);streams[label]={'cases':len(r),'exit':int((O/(label+'.exit')).read_text())};assert streams[label]['exit']==0
assert len(cases)==len({r['name']for r in cases})==59 and set(names)=={r['name']for r in cases}
save('case-results.json',{'logical_distinct_cases':59,'pass':59,'fail':0,'exact_reference_name_set':True,'original_57_preserved':True,'two_R3_red_now_green':[r['name']for r in cases if r['R3_status']=='FAIL'],'stream_counts':streams,'stream_count_caveat':'Request labels say 1 + 4 for final two streams; immutable actual drivers are 2 + 3. All names/bodies unchanged and full exact original59 executed once; no moving/excluding/recounting.','cases':cases,'independent_table':'38 rows PASS, separately bounded evidence; not added to original59 or union444 coverage'})
trans=json.loads((A/'harness-transformations.json').read_text());transform=[]
old='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024';combined='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023';ws='/workspace/jcv-podcast';orig='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R3/reference/first-review-fixture-driver.mjs';dest=ws+'/'+Q+'/author/working/first-review-fixture-driver.mjs'
for r in trans['files']:
 src=R/'reference'/r['reference'];target=A/'working'/r['working'];s=src.read_text();t=target.read_text();assert pin(src)==r['before']and pin(target)==r['after']
 assert s.replace(orig,dest).replace(old,ws).replace(combined,ws)==t,r['working']
 if r['working']=='r1-matrix.mjs':reverse=t.replace(dest,orig).replace(".replaceAll('"+ws+"',C)",".replaceAll('"+combined+"',C)").replace(ws,old)
 elif r['working']=='first-review-fixture-driver.mjs':reverse=t.replace(ws,combined)
 else:reverse=t.replace(ws,old)
 assert reverse==s,r['working']
 generated=''.join(difflib.unified_diff(s.splitlines(True),t.splitlines(True),fromfile='reference/'+r['reference'],tofile='author/working/'+r['working']))
 assert (C/Q/r['unified_diff']).read_text()==generated
 transform.append({'working':r['working'],'before':pin(src),'after':pin(target),'path_only_exact':True,'reversible':True,'unified_diff_exact':True})
manifest=json.loads((A/'raw-manifest.json').read_text());assert all(pin(C/r['path'])==expected(r)for r in manifest['files'])
author=[]
drivers=['r1-matrix','normal-chain','consumer-probes','friday-compatibility','positive-boundaries-complete-fixture']
for phase in ['before','after']:
 observed=[]
 for driver in drivers:
  base=A/'raw'/phase/driver;argv=base.with_suffix('.argv').read_text().strip();cwd=base.with_suffix('.cwd').read_text().strip();exit=int(base.with_suffix('.exit').read_text())
  assert argv=='node '+Q+'/author/working/'+driver+'.mjs'and cwd==ws
  stream=rows(base.with_suffix('.stdout'));headers=[d for _,d in stream if 'node'in d];assert headers and all(d['node']=='v22.22.2'for d in headers)
  case=[d for _,d in stream if 'name'in d and d.get('status')in ['PASS','FAIL']];observed.extend(case)
  assert exit==(1 if any(d['status']=='FAIL'for d in case)else 0)
  author.append({'phase':phase,'driver':driver,'argv':argv,'cwd':cwd,'runtime_from_stream':'v22.22.2','exit':exit,'case_rows':len(case),'pass':sum(d['status']=='PASS'for d in case),'fail':sum(d['status']=='FAIL'for d in case),'stdout':pin(base.with_suffix('.stdout')),'stderr':pin(base.with_suffix('.stderr'))})
 assert len(observed)==59 and set(names)=={d['name']for d in observed}
 assert sum(d['status']=='FAIL'for d in observed)==(2 if phase=='before'else 0)
 if phase=='before':assert {d['name']for d in observed if d['status']=='FAIL'}=={n for n,d in names.items()if d['status']=='FAIL'}
ap=json.loads((A/'pins.json').read_text());M=json.loads((R/'startingpoint-manifest.json').read_text())
assert ap['source_before']==M['source_startingpoint_pins']
for r in ap['source_after']+ap['protected_after']+ap['reference_after']:assert pin(C/r['path'])==expected(r)
def footer(text):return {key:int(re.search(r'(?m)^[#ℹ] '+key+r' (\d+)\s*$',text).group(1))for key in ['tests','pass','fail','cancelled','skipped','todo']}
unit=(A/'raw/union.stdout').read_text();unioncounts=footer(unit);assert unioncounts=={'tests':444,'pass':444,'fail':0,'cancelled':0,'skipped':0,'todo':0}and int((A/'raw/union.exit').read_text())==0
assert (A/'raw/union.cwd').read_text().strip()==ws
suite=json.loads((A/'suite.json').read_text());assert (A/'raw/union.argv').read_text().strip()==' '.join(suite['command'])
fixed=json.loads((R/'suite.json').read_text());assert suite['files']==fixed['files']
save('author-readback.json',{'all_76_artifacts_snapshot':'before.json and after.json','raw_manifest_files_exact':len(manifest['files']),'transforms':transform,'driver_runs':author,'all_before_after_names_exact':True,'union':{'argv':(A/'raw/union.argv').read_text().strip(),'cwd':ws,'exit':0,'counts':unioncounts,'runtime':'v22.22.2 declared by report/suite; union raw itself has no process.version or resolved executable receipt','footer':unit.splitlines()[-10:]},'quality_limitations':['Initial non-PTY wrapper yield attempts have no separately named partial stdout/stderr/exit in the 76 delivered artifacts; only completed union streams and exit are available. Do not reconstruct the missing wrapper attempts.','Author env_overrides={} is a declared value in report/raw-manifest, not an independently captured complete environment.','Historical overwritten R1/R2 failed raw remains unavailable.'],'not_used_as_pi_node24_acceptance':True})
ctrl=json.loads((R/'controller-focused.json').read_text());assert ctrl['node']=='v24.13.1'and ctrl['invocations']==1 and ctrl['exit']==0 and ctrl['cwd']==str(C)and ctrl['before']==ctrl['after']
assert len(ctrl['before'])==17
for p,r in ctrl['before'].items():assert pin(C/p)==r
files=[p for p in ctrl['argv']if p.endswith('.test.mjs')];assert files==fixed['files']and len(set(files))==10
decoded={}
for name,r in ctrl['streams'].items():
 b=gzip.decompress((R/r['artifact']).read_bytes());assert len(b)==r['raw_bytes']and hashlib.sha256(b).hexdigest()==r['raw_sha256'];decoded[name]={'raw_bytes':len(b),'raw_sha256':hashlib.sha256(b).hexdigest(),'artifact':str(R/r['artifact']),'footer':b.decode().splitlines()[-10:]}
 if name=='stdout':assert footer(b.decode())==ctrl['counts']==unioncounts
save('controller-focused-readback.json',{'completed':True,'rerun_by_reviewer':False,'runtime':ctrl['node'],'argv':ctrl['argv'],'cwd':ctrl['cwd'],'env':ctrl['env'],'invocations':1,'exit':0,'seconds':ctrl['seconds'],'counts':ctrl['counts'],'streams':decoded,'17_before_after_current_pins_exact':True,'pins':ctrl['before']})
diff=subprocess.check_output(['git','--no-optional-locks','-C',str(C),'diff',S['seed'],S['seal'],'--','podcast/tools/event-runtime-scope.test.mjs']).decode();assert not [l for l in diff.splitlines()if l.startswith('-')and not l.startswith('---')]
assert diff.count("+test('")==2
save('current-consumer-preservation.json',{'accepted_base':S['base'],'source_scope':10,'actual_cumulative_changed':9,'other_eight_scope_equal_seed':True,'C08_six_and_S1_three_in_14_protected_exact':True,'validator_and_test_extra_protected_exact':True,'original_unit_assertions_retained':True,'added_owned_tests':2,'no_assertion_removals_from_owned_test':True,'controller_444_not_444_plus59':True,'no_full_C08_or_C06_or_S1_acceptance_claim':True,'current_C06_five_stocks_CASH_typed_consumer':'consumers.stdout','IMAP_methods_frozen_receipts':'existing controller raw + immutable unchanged helpers; no extra suite rerun'})
print(json.dumps({'original_distinct_cases':59,'own_pass':59,'fail':0,'author_before':'57/2','author_after':'59/0','author_raw_files_exact':len(manifest['files']),'author_transforms_exact_reversible':len(transform),'controller_union':'444/444 Node24, not rerun','retained_unit_assertions':True},indent=2))

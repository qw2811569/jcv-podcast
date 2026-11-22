import json,hashlib,pathlib,subprocess,datetime
ROOT=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024')
P='podcast/review/system-completion-2026-10-24/'
D=P+'C02-S2-K3-R5-bootstrap-root-dispatch/'
OUT=ROOT/D/'controller'
def git(*args):return subprocess.check_output(['git',*args],cwd=WT)
def sha(b):return hashlib.sha256(b).hexdigest()
def dump(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def put(rel,b):
 p=WT/rel;p.parent.mkdir(parents=True,exist_ok=True)
 if p.exists():assert p.read_bytes()==b,rel+' collision'
 else:p.write_bytes(b)
def pin(rel,b):return {'path':rel,'bytes':len(b),'sha256':sha(b),'git_blob':subprocess.check_output(['git','hash-object','--stdin'],input=b,cwd=WT).decode().strip()}
release_path=P+'C02-S2-K3-R5-bootstrap-work-order/root-seed-release.json'
rb=(ROOT/release_path).read_bytes();assert sha(rb)=='b6707a843af8b74a1ac5fe9255bb67834c2ddcb53afbd43a6bdb7f0e45e183b9'
r=json.loads(rb)
assert git('rev-parse','HEAD').decode().strip()==r['starting_head']
assert git('branch','--show-current').decode().strip()==r['branch']
assert git('diff','--name-only').strip()==b''
assert git('write-tree').decode().strip()==r['starting_native_tree']
recovery=json.loads((ROOT/(P+'C02-S2-K3-R4-bootstrap-root-dispatch/controller/candidate-recovery.json')).read_bytes())
for f in recovery['files']+r['source_pins']:
 b=(WT/f['path']).read_bytes();assert len(b)==f['bytes'] and sha(b)==f['sha256'];assert git('show',':'+f['path'])==b;assert pin(f['path'],b)['git_blob']==f['git_blob']
test=(WT/'podcast/tools/lib/run-child.test.mjs').read_bytes()
for f in r['readonly_regions']:assert sha(test[f['offset']:f['offset']+f['bytes']])==f['sha256']
assert git('diff','--cached','--name-only').decode().splitlines()==sorted(f['path'] for f in recovery['files'])
copyrels=[P+'C02-S2-K3-R5-bootstrap-work-order/work-order.md',release_path]
assert sha((ROOT/copyrels[0]).read_bytes())==r['work_order']['sha256']
for f in r['references']:
 b=(ROOT/f['path']).read_bytes();assert len(b)==f['bytes'] and sha(b)==f['sha256'];copyrels.append(f['path'])
for rel in copyrels:put(rel,(ROOT/rel).read_bytes())
prompt='''Implement K3-R5 ONLY the existing test-bootstrap Python string. Actual native submission means root independently git-showed this pushed seed and granted SUBMIT_RELEASE; immediately implement the authorized hunk. Seed-stage headings do not require further waiting. You are not alone: preserve other workers and all prior native progress as UNACCEPTED.

Required files: podcast/tools/lib/run-child.mjs; podcast/tools/lib/run-child.test.mjs. All following paths are relative to podcast/review/system-completion-2026-10-24/; read each completely:
- C02-S2-K3-R5-bootstrap-work-order/work-order.md
- C02-S2-K3-R5-bootstrap-work-order/root-seed-release.json (CURRENT scope authority)
- C02-S2-K3-R5-bootstrap-root-dispatch/seed-inputs/provenance.json
- C02-S2-K3-R4-pi-final-review/report.md
- C02-S2-K3-R4-pi-final-review/manifest.json
- C02-S2-K3-R4-controller-direct/report.md
- C02-S2-K3-R4-controller-direct/result.json
- C02-S2-K3-R4-controller-direct/manifest.json
- C02-S2-K3-R4-bootstrap-root-dispatch/controller/review-package.json
- C02-S2-K3-R4-bootstrap-root-dispatch/controller/source-seal.json
- C02-S2-K3-R4-bootstrap-root-dispatch/controller/stream-provenance-correction.json

Only edit podcast/tools/lib/run-child.test.mjs's existing Python String.raw bytes [811,3782); length may change. Preserve exact prefix811B and complete suffix19755B, including all JS/14 assertions and const node through EOF; use release hashes. Helper7368B/a129d15f is entirely READONLY. Preserve RUN_CHILD_TEST_SUBREAPER=1, env.pop NODE_TEST_CONTEXT, worker45s/TERM3s/KILL5s/outer60s. No other product paths, helpers, callers, shell, CI, data or assertions.

Follow the Pi report's sole required hunk: sticky children_error; FileNotFoundError records repr(error), never masquerades as successful empty children. Only return already-recorded still-live Popen child.pid for existing bounded cleanup. Read owned_children BEFORE Popen; unavailable means worker starts0. At end of finally, any latched observation error forces drained=false and explicit OWN_CHILDREN_UNAVAILABLE cause; emit children_error facts and existing nonzero125 even if worker_exit0. Unknown adopted children are unproven, no foreign scans/new subreaper/platform/fallback. Keep normal readable-empty behavior.

Author gets exactly ONE short unavailable-branch harness, NO full14/card/rescue. Extract the actual final Python string without changing it; locally inject FileNotFoundError only for its exact own-proc-children open; count actual Popen calls. Assert worker starts0/worker_exitnull/children_error nonempty/drainedfalse/cause explicit/coordinator125. Outer assertion success0 and inner125 must be separate. Injection must not edit product bytes. Save executable harness, argv/runtime/Python identity/start/end/elapsed/raw stdout/stderr/exit, helper/readonly pins before-after. No extra probes/retries/install/network/model/Cloud/Pi/Claude/agents/new WT. Existing local14PASS remains valid; Cloud two REDs, overrun and misleading filename remain negative, no environment-cause claim.

New small author evidence ONLY C02-S2-K3-R5-bootstrap-source/ under the review prefix. Deliver honest REPORT, manifest, single-string diff and combined-vs84 diff with provenance. Do not change old evidence. Root alone reviews/adopts: no SOURCE_CHILD_START_GUARD_ACCEPTED/fullK/S2/native/formal claim. Controller later independently gates scope and runs authorized proof. If incomplete preserve negative, do not weaken assertions or rerun to wash it. Finish implementation, not just a plan.
'''
assert len(prompt.encode())<=4000,len(prompt.encode())
prov={'schema':'k3-r5-bootstrap-seed-provenance/v1','accepted_base':'84ee22d780edcc1f1f0a15dc93d5d7c6d4645458','prior_seed':r['starting_head'],'R4_task':recovery['task'],'R4_native_tree':recovery['candidate_tree'],'R4_native_diff':recovery['native_diff'],'R4_original_21_blobs':recovery['files'],'source_unaccepted':r['source_pins'],'readonly_regions':r['readonly_regions'],'only_editable_old_python_bytes':[811,3782],'references':r['references'],'current_release':pin(release_path,rb),'controller_product_authorship':False,'R5_delta':'NOT_SUBMITTED','source_adopted':False}
put(D+'seed-inputs/provenance.json',(json.dumps(prov,ensure_ascii=False,indent=2)+'\n').encode())
put(D+'seed-inputs/author-prompt.md',prompt.encode())
newrels=copyrels+[D+'seed-inputs/provenance.json',D+'seed-inputs/author-prompt.md']
required=[x['path'] for x in r['source_pins']]+newrels
patterns_path=pathlib.Path(git('rev-parse','--git-path','info/sparse-checkout').decode().strip())
if not patterns_path.is_absolute():patterns_path=WT/patterns_path
old=patterns_path.read_text();patterns=old.splitlines()
for rel in newrels+[P+'C02-S2-K3-R5-bootstrap-source/']:
 val='/'+rel
 if val not in patterns:patterns.append(val)
patterns_path.write_text('\n'.join(patterns)+'\n')
subprocess.run(['git','add','--sparse','--',*newrels],cwd=WT,check=True,capture_output=True)
expected=sorted(set(newrels+[f['path'] for f in recovery['files']]))
actual=git('diff','--cached','--name-only').decode().splitlines();assert actual==expected
assert git('diff','--name-only').strip()==b''
roothead=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT).decode().strip();main=git('rev-parse','refs/heads/main').decode().strip()
summary={'stage':'PREPARED_NOT_COMMITTED_NOT_SUBMITTED','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'root_head':roothead,'main_ref':main,'branch':r['branch'],'starting_head':r['starting_head'],'required_paths':required,'required_count':len(required),'native_original_count':len(recovery['files']),'staged_count':len(actual),'staged_paths':actual,'prompt':pin(D+'seed-inputs/author-prompt.md',prompt.encode()),'untracked_untouched':git('ls-files','--others','--exclude-standard').decode().splitlines(),'source_native_exact':True,'readonly_exact':True,'cloud_submitted':False}
dump(OUT/'prepared-seed.json',summary)
print(json.dumps(summary,ensure_ascii=False,indent=2))

"""Seal reviewer outputs and verify bounded originals. No product execution."""
import collections
import datetime
import hashlib
import json
import subprocess
from review import ROOT, OUT, PKG, identity, load, write

before = load(OUT/'before.json')
extra = load(OUT/'additional-read-pins.json')['files']
expected = dict(before['identities'])
expected.update({str(ROOT/p):v for p,v in extra.items()})
after = {p:identity(p) for p in expected}
drift = [p for p in expected if after[p] != expected[p]]
head = subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
source_delta = subprocess.check_output(['git','diff','--name-only','HEAD','--','podcast/tools','podcast/data','.github/workflows'],cwd=ROOT,text=True).splitlines()
assert not drift,drift
assert before['head'] == '971691f800e2b5c4cb8dc481cc950674c3032e4b'
assert not source_delta,source_delta
changed = subprocess.check_output(['git','diff','--name-only',before['head'],head,'--','podcast/tools','podcast/data','.github/workflows'],cwd=ROOT,text=True).splitlines()
assert head == '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
assert set(changed) == {'podcast/tools/check-card-source-alignment.mjs','podcast/tools/check-card-source-alignment.test.mjs','podcast/tools/lib/png-rgba-decoder.mjs','podcast/tools/lib/png-rgba-decoder.test.mjs'}
external=[]
for p in changed:
 old=subprocess.run(['git','show',before['head']+':'+p],cwd=ROOT,capture_output=True)
 new=subprocess.check_output(['git','show',head+':'+p],cwd=ROOT)
 external.append({'path':p,'at_971':{'exists':old.returncode==0,**({'bytes':len(old.stdout),'sha256':hashlib.sha256(old.stdout).hexdigest()} if old.returncode==0 else {})},'at_closing_head':identity(ROOT/p),'current_blob_exact':len(new)==identity(ROOT/p)['bytes'] and hashlib.sha256(new).hexdigest()==identity(ROOT/p)['sha256']})
write('external-head-drift.json',{'fixed_design_subject':before['head'],'observed_closing_head':head,
 'current_commit':subprocess.check_output(['git','show','-s','--format=%H %P %s',head],cwd=ROOT,text=True).strip(),
 'reviewer_did_not_commit_or_change_source':True,'fixed_bounded_originals_still_exact':True,
 'source_delta':external,'cross_task_source_acceptance':False,
 'first_finalizer_exit':1,'first_finalizer_error':'AssertionError: HEAD changed externally',
 'dispatch_gate':'Root verify actual accepted fresh base and dependency intersection; do not dispatch from stale 971/e498; not a C11 re-review.'})
write('preservation.json',{
 'head_before':before['head'],'head_after':head,'head_exact':False,'external_head_drift_recorded':'external-head-drift.json',
 'task_start_identity_count':len(before['identities']),
 'additional_read_pins_captured_mid_review':len(extra),
 'unique_bounded_identity_count':len(expected),'all_bytes_sha_existence_exact':True,
 'drift':drift,'tracked_production_worktree_delta_vs_HEAD':source_delta,
 'scope_note':'Task-start snapshots and additional mid-review identities are distinguished; no task-start inode claim or unbounded entire-repo preservation claim.',
 'files':after,
})
refs=load(OUT/'reference-verification.json')
fences=load(OUT/'fence-review.json')
proposed=load(OUT/'proposed-scope.json')
write('summary.json',{
 'schema':'c02-s2-pi-readonly-design-review/v2',
 'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
 'thread':'05a23126-0698-47a3-a147-e0cd01493812',
 'verdict':'ADOPT_WITH_MODIFICATIONS','source_acceptance':False,
 'decisions':[
  {'item':1,'verdict':'ADOPT_WITH_MODIFICATIONS','subject':'closed forward bundle-v3; truthful publication precision/retrieval; old v2/S1 strict'},
  {'item':2,'verdict':'ADOPT_WITH_MODIFICATIONS','subject':'closed v3-policy compatibility, availability/purpose, issuance-v4 not policy-v4; no 10/16 backfill'},
  {'item':3,'verdict':'REJECT','subject':'sealed 41-path closure claim misses real promote-draft writer/direct financial entry; propose remove2/add2 still41'},
  {'item':4,'verdict':'ADOPT_WITH_MODIFICATIONS','subject':'43 obligations, actual start/write guards, F26/F43, new F07 async branch, author own spawn and missing F35 outer'},
 ],
 'fixed_accepted_design_subject':before['head'],'observed_closing_head':head,'external_head_drift':True,'e498_reference_only':True,
 'current_C14_all12_adopted_exact':True,'C04_nine_preserved':True,
 'S1_narrow_acceptance_preserved':True,
 'historical23_blob_exact':refs['historical_23_exact_git_blobs'],
 'historical23_current_equal':refs['historical_23_current_equal'],
 'original_package_entry':refs['package_entry'],
 'existing_production_paths_proposed':41,'new_production_paths_proposed':1,
 'proposed_removed_readonly':proposed['remove_from_write_allowlist_keep_readonly'],
 'proposed_added_existing':proposed['add_existing_production_hunks'],
 'fence_rows':43,'fence_design_verdict_counts':dict(collections.Counter(r['design_verdict'] for r in fences['rows'])),
 'fence_rows_claimed_tested':0,'product_tests_run':0,'full_suite_rerun':False,
 'models_agents_Cloud_CI_network_VM_install_provider_calls':False,
 'source_test_fixture_policy_annual_authority_original_edits':False,
 'git_checkout_commit_push':False,
 'dispatch_authorized':False,'requires_new_root_sealed_design_adoption_and_fresh_pins':True,
 'blockers':[
  'Adopt modified source precision/availability/purpose and explicit effective-v3 compatibility gate.',
  'Reseal actual writer allowlist: promote-draft and financial collector; move F16 to parent writer.',
  'Specify F13 staging provenance, F07 async orchestration, author own direct spawn, F35 same shared outer, per-send/save F26.',
  'Then independent local normal-chain positives and all required two-process nextMutationStopped tests, regressions and fixed source/dependency/raw pins.',
  'Native adoption, source mutator/lock census, same-version CI, staging/deployment/formal remain separate.',
  'External HEAD advanced to 84ee22d; Root must verify accepted fresh base and transitive dependency intersection, not assume old 971 dispatch pins.',
 ],
 'Done':{'design':'recommended modifications, pending Root adoption','local_fixture_source':'NOT_IMPLEMENTED_NOT_TESTED_NOT_ACCEPTED','native':'NOT_ACCEPTED','formal':'NOT_ACCEPTED','C02_done':False},
 'report':{'path':'report.md',**identity(OUT/'report.md')},
 'own_audit_setup_failure':refs['own_audit_setup_failure'],
 'own_first_finalizer_exit':1,'own_first_finalizer_cause':'External HEAD drift detected; not a product test failure.',
 'handoff':'Root adopts modified contracts/scope, reseals fresh dispatch from accepted root; no source implementation in this review.',
})
# Exclude only the manifest itself; no circular self-hash assertion.
files={p.name:identity(p) for p in sorted(OUT.iterdir()) if p.is_file() and p.name != 'evidence-manifest.json'}
assert not [p for p in OUT.iterdir() if p.is_dir()], 'unexpected output scratch/cache directory'
total=sum(v['bytes'] for v in files.values())
write('evidence-manifest.json',{'kind':'REVIEW_OUTPUT_IDENTITIES','self_excluded':True,'files':files,
 'files_bytes_excluding_manifest':total,'no_copied_source_tree_or_raw_dump':True})
actual_total=sum(p.stat().st_size for p in OUT.iterdir() if p.is_file())
assert actual_total < 2_000_000,actual_total
for n,pin in files.items(): assert identity(OUT/n)==pin,n
print(json.dumps({'verdict':'ADOPT_WITH_MODIFICATIONS','bounded_originals_exact':len(expected),
 'HEAD':head,'product_tests_run':0,'fence_obligations':43,'source_acceptance':False,
 'output_files':len(files)+1,'output_bytes':actual_total,
 'report':identity(OUT/'report.md'),'summary':identity(OUT/'summary.json')},ensure_ascii=False))

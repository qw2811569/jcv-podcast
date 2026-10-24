import collections, datetime, gzip, hashlib, json, pathlib, subprocess
from evidence import OUT, ROOT, CONTROL, AUTHOR, ident, js, read, write

now=datetime.datetime.now(datetime.timezone.utc).isoformat()
before=js(OUT/'before.json')
after={p:ident(p) for p in before['paths']}
changes=[p for p in after if after[p]!=before['paths'][p]]
assert not changes, changes
sub=js(OUT/'source-subject.json')
assert before['head']==sub['source_seal']
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
status=subprocess.check_output(['git','status','--porcelain=v1','--untracked-files=all'],cwd=ROOT,text=True)
assert head==before['head'] and status==before['status']==''
candidate=js(CONTROL/'review-candidate.json')
paths=subprocess.check_output(['git','diff','--name-only',sub['seed'],sub['source_seal']],cwd=ROOT,text=True).splitlines()
assert sorted(paths)==sorted(x['path'] for x in candidate['rows'])
seed=js(CONTROL/'seed-provenance.json')
base=seed['base']
for path,expected in {**seed['source_pins'],**seed['protected_base_files']}.items():
    try: b=subprocess.check_output(['git','show',f'{base}:{path}'],cwd=ROOT,stderr=subprocess.DEVNULL)
    except subprocess.CalledProcessError:
        assert expected.get('exists') is False
        continue
    assert len(b)==expected['bytes'] and hashlib.sha256(b).hexdigest()==expected['sha256']
def old(path): return subprocess.check_output(['git','show',f"{sub['seed']}:{path}"],cwd=ROOT,text=True)
cpath='podcast/tools/lib/closure-witness.mjs'
new=(ROOT/cpath).read_text(); previous=old(cpath)
def guarded_span(s): return s[s.index('function physicalRoot('):s.index('export function readClosureBundle(')]
assert guarded_span(new)==guarded_span(previous)
def read_prefix(s): return s.split('export function readClosureBundle(',1)[1].split('  verifiedBundles.',1)[0]
assert read_prefix(new)==read_prefix(previous)
mpath='podcast/tools/lib/market-closure.mjs'
newm=(ROOT/mpath).read_text(); oldm=old(mpath)
def static(s): return s[s.index('const CLOSED_AIR_DATES'):s.index('export function confirmedDualMarketClosure')]
assert static(newm)==static(oldm)
assert newm[newm.index('export const CLOSED_AIR_DATE_RECHECK'):]==oldm[oldm.index('export const CLOSED_AIR_DATE_RECHECK'):]
tpath='podcast/tools/lib/closure-witness.test.mjs'
newt=(ROOT/tpath).read_text()
prefix=newt.split("test('C02-S1-",1)[0].replace('confirmedDualMarketClosure, consumeVerifiedClosure','confirmedDualMarketClosure').rstrip()
assert prefix==old(tpath).rstrip()
invariants={'source_trust_path_append_lock_freeze_span_exact':True,'read_validation_prefix_exact':True,
            'legacy_static_map_exact':True,'required_recheck_code_exact':True,'original_tests_preserved_except_import_addition':True,
            'source_guard_span_sha256':hashlib.sha256(guarded_span(new).encode()).hexdigest(),
            'candidate_paths_exact_native_30':True,'seed_source_and_protected_match_actual_accepted_base':True}
deps=js(OUT/'dependency-verification.json')
dep_after={p:ident(p) for p in deps['identities']}
assert dep_after==deps['identities']
assert not (OUT/'tmp').exists()
preservation={'schema':'c02-s1-pi-preservation/v1','at':now,'head_before':before['head'],'head_after':head,
              'status_before':before['status'],'status_after':status,'count':len(after),'changes':changes,
              'all_identities_including_inode_exact':True,'after':after,'source_invariants':invariants,
              'dependency_count':len(dep_after),'dependency_after':dep_after,'own_scratch_absent':True,
              'limit':'bounded listed originals, not a whole-workspace or arbitrary concurrent writer audit'}
write('after-preservation.json',preservation)
execution=js(OUT/'independent-execution.json')
raw=gzip.decompress(read(OUT/'independent-probe.stdout.gz','own raw product observations'))
assert hashlib.sha256(raw).hexdigest()==execution['streams']['stdout']['raw_sha256']
assert len(raw)==execution['streams']['stdout']['raw_bytes']
probe=json.loads(raw)
assert probe['summary']=={'cases':65,'pass':65,'fail':0,'setup_errors':0}
assert execution['exit']==0 and probe['scratch_removed']
assert all(r['after_calls']==r['after_attack'] for r in probe['rows'])
originals=js(OUT/'original-verification.json')
cases=[]
for row in probe['rows']:
    cases.append({'id':row['id'],'group':row['group'],'status':row['status'],'actual':row['actual'],
                  'snapshot_unchanged':row['snapshot_unchanged'],
                  'files_inode_sha_unchanged_during_consumption':row['after_calls']==row['after_attack'],
                  'full_inventories':'independent-probe.stdout.gz: before / after_attack / after_calls',
                  'proof_layer':'direct candidate append/read/API primitive; own fixture; not independent CLI or writer lease'})
def counter(name):
    return [json.loads(x) for x in read(AUTHOR/'raw'/f'{name}.stdout','RED/GREEN counter raw semantic comparison').decode().splitlines()]
red=counter('red-fence-product'); green=counter('green-fence-product')
assert red[3]['actual']['reused_adapter'] is not None
assert green[3]['actual']['reused_adapter'] is None
assert green[3]['actual']['reused_adapter_error']=='SOURCE_RAW_HASH_OR_SIZE_MISMATCH'
report={
 'schema':'c02-s1-pi-source-acceptance/v1','at':now,'thread':'05a23126-0698-47a3-a147-e0cd01493812',
 'verdict':'SOURCE_FRESH_PRIMITIVE_ACCEPTED_NARROW',
 'spec_compliance':'PASS_S1_ONLY',
 'task_quality':{'verdict':'QUALIFIED_WITH_METADATA_AND_COVERAGE_FINDINGS','source_blocker_found':False,
  'findings':[
   {'id':'Q1','kind':'metadata_fidelity','finding':'author focused/regression exact argv lists nonexistent optional market-closure.test.mjs; do not infer past existence or rewrite argv',
    'disposition':'do not rely on those exact invocation claims; controller actual Node24 two-existing-entry raw and independent direct source probe support acceptance'},
   {'id':'Q2','kind':'unit_coverage_gap','finding':'author five source cases alternate drift/missing; not ten cases',
    'author_cases':{'annual.json':'drift','twse.pdf':'missing','twse.txt':'drift','tpex.json':'missing','tpex.txt':'drift'},
    'disposition':'independently ran all ten source/mode combinations through both APIs; no author assertion/source changes'},
   {'id':'Q3','kind':'proof_layer_precision','finding':'author modified bundle day/market/descriptor cases retain old G and mainly prove digest fence',
    'disposition':'14 independently rehashed malformed-generation semantic reader cases plus canonical check; source trust unchanged'}]},
 'subject':{'candidate_root':str(ROOT),'control':str(CONTROL),'output':str(OUT),'seal':head,'seed':sub['seed'],
  'root_accepted_base':base,'native_task':sub['native_task'],'source_test_pins':sub['source_test_pins'],
  'native_diff':{'path':str(CONTROL/'native-full.diff'),'bytes':82028,'sha256':sub['native_diff_sha256']},
  'native_old_new_blobs_verified':30,'actual_changed_paths':paths,'source_changed_paths':candidate['source_changed_paths'],
  'candidate_clean':True,'optional_fourth_path_exists':False},
 'spec':{'private_WeakMap_provenance':True,'explicit_expectedRef_three_JSON_fields':True,
  'root_path_generation_match':True,'every_consumption_full_ref_read':True,'legacy_opt_in_also_fresh':True,
  'deep_freeze_and_original_brand_identity_preserved':True,'opt_in_last_complete_session':None,
  'public_self_described_ref_is_authority':False,'fresh_return_is_lease':False,'invariants':invariants},
 'original_counter_results':{'author_node':'v22.22.2','red':red,'green':green,
  'RED_GREEN_driver_sha256':'8591f92ef46d4ca76b5ef0e3f3a3a4129ad6fa293b53fd00412573463e6e215f',
  'both_driver_exits':1,'green_exit1_due_to_remaining_S2_PIN01_PIN02':True,
  'prechange_module_resolution_failure_excluded_from_RED':True,'counter_driver_rerun_here':False},
 'controller':originals,
 'independent':{'node':probe['node'],'summary':probe['summary'],'execution':execution,
  'case_groups':dict(collections.Counter(r['group'] for r in probe['rows'])),
  'cases':cases,'fixture_input_identities':probe['source_inputs'],
  'CLI_replayed_independently':False,
  'CLI_proof_layer':'author true CLI producer raw and already completed Controller Node24 true CLI competition test, no claim of a new single CLI->new API run',
  'all_65_consumption_filesystem_inventory_unchanged':True},
 'preservation':{'before':'before.json','after':'after-preservation.json','paths_checked':len(after),
  'four_allowlist_identities_exact':True,'eight_protected_pins_exact':True,'all_listed_originals_SHA_bytes_inode_exact':True,
  'dependency_paths_exact':len(dep_after),'scratch_removed':True},
 'remaining':['S2 durable episode/date/B/G binding and full normal producer-to-all-consumer carrier',
  'existing writer-lock last fresh fence and two-process nextMutationStopped',
  'legal forward financial source-profile positive, no legacy annual/policy/issuance change',
  'C14 same-version source closure/manifest/selectors/required CI',
  'true official dual-market raw/adoption/deployment/native readback'],
 'C04_dependency_correction':'109fe rejected by root; S2 waits future truly adopted C04 R3+current C06/C08 fresh base; not reviewed or changed here',
 'history':{'R1':'REJECT preserved','I1':'narrow immutable snapshot acceptance preserved',
  'design_native_final':'2026-10-24T01:30:01.439Z retained','prior_transport_closeout':'not a second review or design failure'},
 'root_next':'may adopt fixed seal S1 only with quality qualifications; do not alter author metadata or fabricate fourth file; any permanent test/metadata repair requires a separately fixed subject',
 'execution_boundary':{'additional_models_or_workers':False,'Cloud':False,'full_regression_rerun':False,
  'CI':False,'network':False,'VM_GCP_provider_Notion':False,'install_stub':False,'product_mutations':False,
  'operator_real_lock_state_Permit_actions':False,'only_own_scratch_append_locks':True},
 'formal':False,'native':False,'C02_done':False,'all_consumers_accepted':False,
 'report_md_identity':ident(OUT/'report.md')}
write('report.json',report)
write('review-trace.json',{'at':now,'commands_executed_by_this_review':[
 ['python3',str(OUT/'evidence.py'),'before'],['python3',str(OUT/'evidence.py'),'originals'],
 ['python3','-B',str(OUT/'run-probe.py')],execution['argv'],['python3','-B',str(OUT/'finalize.py')]],
 'graph':{'project':'jcv-podcast-temp-review','generation':'2026-10-07T03:37:38Z',
          'tools':['list_projects','check_index_coverage'],'requested_paths':7,'scope':'podcast/tools','all_excluded':True,
          'source_read_fallback':True,'reindexed':False,'tool_result_is_summary_not_raw':True},
 'shared_context':{'revision':86,'status':'PASS','state_sha256':'f862d58d249724f874a3a7b4113150b1b8c08c6b22819b34a330372a266592aa'},
 'process_cleanup':'controller/root only after preserving real final and exact process identity, no kill action here',
 'no_tests_or_product_retries':True})
reads={}
for line in (OUT/'read-receipts.jsonl').read_text().splitlines():
    r=json.loads(line); key=(r['path'],r['sha256'])
    entry=reads.setdefault(key,{'path':r['path'],'bytes':r['bytes'],'sha256':r['sha256'],'uses':[]})
    if r['use'] not in entry['uses']: entry['uses'].append(r['use'])
own=['evidence.py','run-probe.py','independent-probe.mjs','finalize.py','before.json','after-preservation.json',
     'read-receipts.jsonl','source-only.diff','original-verification.json','dependency-verification.json',
     'independent-execution.json','independent-probe.stdout.gz','independent-probe.stderr.gz',
     'report.md','report.json','review-trace.json']
manifest={'schema':'c02-s1-pi-evidence-manifest/v1','at':now,'source_subject':str(OUT/'source-subject.json'),
 'reads':sorted(reads.values(),key=lambda x:x['path']),
 'read_scope_note':'full bytes hashed; semantic source/diff/raw reading is bounded to S1; other source-subject control/reference entries are preservation checks, not re-review of unrelated tasks',
 'written':[{'path':str(OUT/p),**ident(OUT/p)} for p in own],
 'compressed_stream_raw_identities':execution['streams'],
 'existing_inputs_never_overwritten':['prompt.md','source-subject.json'],
 'self_identity_note':'this manifest omits its recursive self SHA; final tool receipt prints actual bytes/SHA',
 'source_and_originals_unchanged':True,'scratch_removed':True}
write('evidence-manifest.json',manifest)
for name in ['report.md','report.json','evidence-manifest.json']:
    assert (OUT/name).stat().st_size<=262144
print(json.dumps({'verdict':report['verdict'],'quality':report['task_quality']['verdict'],
 'independent_cases':65,'controller_regression_rerun':False,'preserved_paths':len(after),
 'dependency_paths':len(dep_after),'native_blobs':30,
 'outputs':{p:ident(OUT/p) for p in ['report.md','report.json','evidence-manifest.json']},
 'scratch_removed':True,'formal':False,'native':False,'C02_done':False},ensure_ascii=False))

import datetime, hashlib, json, pathlib, re, platform
E=pathlib.Path(__file__).resolve().parent
ROOT=E.parents[4]
def load(p):return json.loads(p.read_text())
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
g1=load(E/'G1.result.json');g2=load(E/'G2.result.json')
cases={x['name']:x for x in g1['cases']};auth={x['name']:x for x in g2['cases']}
baseline=cases['legal forward baseline']
red1=cases['original raw SHA drift']
red2=[cases[n] for n in ['original September relabel and empty refs','empty refs alone','wrong weekday']]
red3=[x for n,x in auth.items() if n.startswith('original matching outer foreign inner')]
flows=g1['fullflow']
marker=auth['EP65 real inspector marker without binding']
checks={
 'R1_closed':red1['exit']==3 and red1['resolver']['accepted'] is False,
 'R2_closed':all(x['exit']==3 and x['resolver']['accepted'] is False for x in red2),
 'R3_closed':len(red3)==2 and all(x['captures']==1 and x['foreign_received'] is False for x in red3),
 'legal_due_and_resolver':baseline['exit']==0 and baseline['resolver']['accepted'] is True,
 'fullflow_both_phases':len(flows)==2 and all(x.get('built') and x['check']['ok'] and x['required_inputs_digest_verified'] and x['all_context_input_paths_preserved'] and x['context_has_source_path'] and x['financial_branch_bound'] for x in flows),
 'provisional_fullflow':g1['provisional_fullflow']['check']['ok'] and g1['provisional_fullflow']['has_no_adopted_result'],
 'EP65_guard':marker['status']=='RECORDED_PROTECTED' and marker['captures']==marker['models']==0 and marker['files_unchanged'],
 'scope_unchanged':load(E/'before.json')==load(E/'after.json'),
}
recovery=load(E.parent/'C05-C06-R1-root-recovery.json')
pins=[]
for f in recovery['final_pins']:
 p=ROOT/f['path'];pins.append({**f,'actual_bytes':p.stat().st_size,'actual_sha256':digest(p),'matches':p.stat().st_size==f['bytes'] and digest(p)==f['sha256']})
checks['six_pins']=all(x['matches'] for x in pins)
native_diff=E.parent/'C05-C06-R1-diff-terminal.stdout'
diff={'path':str(native_diff.relative_to(ROOT)),'bytes':native_diff.stat().st_size,'sha256':digest(native_diff),'actual_anchored_headers':len(re.findall(rb'^diff --git ',native_diff.read_bytes(),re.M))}
checks['full_diff_pin']=diff['bytes']==248183 and diff['sha256']=='ea5a4a8a95550509d8927bb4d809e6282beeba36eb7ebdd8c68b50d72132359e' and diff['actual_anchored_headers']==21
decision='ACCEPT_NARROW' if all(checks.values()) else 'REJECT'
author_stdout=E.parent/'C05-C06-R1/direct-suites.stdout'
text=author_stdout.read_text()
failure={'tests':330,'pass':329,'fail':1,'exit':1,'test_number':247,'source':'podcast/tools/run-podcast-author-job.test.mjs:902','failure_line':926,'error':'PODCAST_WORKSPACE_ROOT_UNSET','actual_stack_present':"error: 'PODCAST_WORKSPACE_ROOT_UNSET'" in text,'interpretation':'Environment workspace resolution fails before launcher spawn. This is NOT 330 green and does not prove an attempted launcher was missing. No launcher/model executed by this review. No suite rerun.','stdout_path':str(author_stdout.relative_to(ROOT)),'stdout_sha256':digest(author_stdout)}
report={
 'schema':'c05-c06-r1-pi-same-point-review/v1','decision':decision,
 'scope':'Accept only the exact six source pins for original R1/R2/R3 closures and proved synthetic forward/public-context paths; not C05/C06 full completion.',
 'review_round':'original thread, unique targeted-fix R1 same-point recheck; no further implementation/fix round',
 'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'root':str(ROOT),'host':platform.node(),
 'task':recovery['task'],'root_recovery':{'path':str((E.parent/'C05-C06-R1-root-recovery.json').relative_to(ROOT)),'sha256':digest(E.parent/'C05-C06-R1-root-recovery.json'),'base':recovery['base'],'controller_apply_provenance':'Root receipt: reconstruct six files from exact base + full diff in scratch; prior six unchanged before replacement. Reviewer did not invoke Git or reapply patch.'},
 'shared_context':load(E/'context-check.json'),'diff':diff,'six_source_pins':pins,'checks':checks,
 'original_counterexamples':[
  {'id':'R1','closed':checks['R1_closed'],'evidence':'G1.result.json: original raw SHA drift','observed':'Same legal forward fixture: true due CLI exit3 and true industry resolver reject identical source SHA drift; baseline CLI0 + resolver accepts.'},
  {'id':'R2','closed':checks['R2_closed'],'evidence':'G1.result.json: original September relabel and empty refs / empty refs alone / wrong weekday','observed':'True due/resolver reject each; old raw with current result, invalid real date, wrong week, same reviewer and after-target future also reject.'},
  {'id':'R3','closed':checks['R3_closed'],'evidence':'G2.result.json: original matching outer foreign inner; refresh valid / also foreign','observed':'Refresh exactly once; foreign sentinel never reaches model spies. Foreign refresh becomes explicit unavailable, old file unchanged. Canonical episode/air_date body without invented window/attempt remains usable.'}
 ],
 'positive_fullflow':{
  'identity':'explicit synthetic ep67/W08/2026-10-28; not native registry or real adopted decision',
  'pipeline':'true buildCoworkBrief -> writeCoworkBrief -> true checkCoworkBrief -> true authorContext, research and writing, normal freeze/method snapshots between phases',
  'inputs':{'research':flows[0]['check']['inputCount'],'writing':flows[1]['check']['inputCount']},
  'adoption_date':'2026-10-27(Tue)','raw_sha256':flows[0]['adoption_receipts'][0]['sha256'],
  'same_adoption_receipts':flows[0]['adoption_receipts']==flows[1]['adoption_receipts'],
  'authority_projection':'authorContext intentionally omits machine hash/bytes on individual inputs. Both phases preserve exact source paths and verify derived_from.required_inputs_sha256 over full authoritative brief receipts; date and adopted/current-ruler semantics visible. No author-context source change.',
  'IMAP':'deferred by real producer; no packet/ranking fabricated',
  'market_finance':'Real market/sector checker subprocesses and materials resolver, synthetic dual-market packs/raw and financial raw; actual candidate union, no fixed nine/no deletion of contextrefs. Retained same-P3 ledger copied exact, no invented owner events.',
  'retained_ledger':g1.get('retained_ledger'),
  'post_freeze_drift':'Both phases true builder reject and true checker ok=false for raw SHA drift; see fullflow_source_drift.',
  'provisional':g1['provisional_fullflow'],
  'W04':'Original W04 result accepted by real resolver with original rulers; author existing direct-suite W04 tests read, no entire frozen W04 byte replay newly claimed.'
 },
 'G2_scope':'True author orchestration; pre-existing isolated test lifecycle inspector for public-context cases; real inspectCoworkHandoff only in EP65 marker case. These are not full author+real brief integration tests and are not presented as such.',
 'G2_positive':'Same-window two phases capture1/model-spies2/reused and original timestamp retained. Across required windows capture2, failed refresh unavailable; prior file and usage-history prefix preserved, existing attempt/window/budget semantics unchanged. EP65 marker without binding real inspector returns RECORDED_PROTECTED with captures0/models0/all-files unchanged.',
 'author_direct_suites':failure,
 'dependencies':g1['dependency'],
 'preservation':{'scope_file_count':len(load(E/'before.json')),'all_before_after_equal':checks['scope_unchanged'],'includes':'six pins, original Pi REJECT and all original evidence, author R1 evidence, root receipt/work order, selected authority files. Other workers new files/code are not classified as this reviewer contamination.','before':'before.json','after':'after.json'},
 'fixture_qualification':[
  'Two harness groups only. G1 setup qualifications retained separately; not product code fixes or new independent review rounds.',
  'Extraction parser corrected multiline constants/parameter closing and supplied fixture constants. Receipt constructor no longer JSON-parses Markdown.',
  'Fullshape fixture corrected historical registry coverage, authoritative closed-10/23 baseline to10/22, and replaced only old unconsumed scratch deferral using real producer for new date. No existing real or consumed freeze/lock was deleted.',
  'Copied pre-existing exact TWSE calendar fixture; no holiday/date/policy edit. Supplied missing normal financial/material closure and exact same-P3 ledger.',
  'Authorized dependency hook maps Ajv to installed absolute file paths for ESM and createRequire. Initial URL-form CJS-resolution failure is reviewer environment evidence, not source RED.',
  'Final valid baseline/checker positives, not intermediate invalid fixture errors, determine verdict.'
 ],
 'remaining_dependencies':[
  {'id':'EP64_NINE_REFS_POSITIVE_UNPROVEN','status':'ENTRYPOINT_NOT_RETAINED / EXACT_BYTES_NOT_RECOVERED','detail':'No EP64 scan/fetch/reconstruction attempted in this recheck. Historical native metadata says MARKET exists=true,1741145bytes,sha256=0ddf1a36f600b2cd6857cc8f3fe86912e4bc5089f868b0b36988194e94f877c6; exact bytes not retained/recovered. Do NOT interpret old packet/local lookup as nonexistence of original. Prior incomplete strategy closure is not an EP64 illegality verdict.'},
  {'id':'PRODUCER_NOT_CONNECTED','status':'REMAINING_GLUE','detail':'prior-debt canonical production producer still unconnected. No fixture metadata, human review, source-manifest or consumer helper is signed as producer wiring/owner PASS. Actual/source authority remains separate.'},
  {'id':'NATIVE_W08','status':'NOT_PROVIDED','detail':'No native ep67/true W08 adoption provided; synthetic fullflow is engineering evidence only.'},
 ],
 'no_operations':{'source_edits':0,'git_commands':0,'new_models_or_agents':0,'true_models':0,'true_upstream':0,'finmind':0,'VM':0,'formal_writes':0,'full_ci_or_suite_rerun':0,'other_repo_code_imports':0,'original_artifact_overwrites':0,'guard':'Landlock new /tmp and new evidence writes only, /dev/null exception; descendants inherit connect/sendto/sendmsg/sendmmsg EPERM; public capture/model are I/O spies.'},
 'not_signed':['formal/native acceptance','all C05/C06 Done','EP64 nine-ref chain/settlement','prior-debt producer completed','owner decisions/trades or actual transcript','system Done','330 tests all pass'],
 'next_action':'Stop this same-point recheck. No second fix or integration3; root may accept exact six source pins narrowly and retain dependency GAPs.'
}
report['evidence']=[{'path':str(p.relative_to(ROOT)),'bytes':p.stat().st_size,'sha256':digest(p)} for p in sorted(E.iterdir()) if p.is_file()]
if any(x['bytes']>1048576 for x in report['evidence']):raise RuntimeError('per-file evidence cap')
(E.parent/'C05-C06-R1-pi-review.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(decision,checks)

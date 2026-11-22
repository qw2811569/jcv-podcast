from pathlib import Path
import json,hashlib,subprocess,datetime,copy
ROOT=Path.cwd();R=ROOT/'podcast/review/system-completion-2026-10-24';OWN=R/'C02-S2-work-order';OUT=OWN/'v3-dispatch';BASE='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458';P='podcast/tools/'
def load(p):return json.loads(p.read_text())
def git(*a):return subprocess.check_output(['git',*a])
def pin(p,ref=BASE):
 b=git('show',f'{ref}:{p}');return {'path':p,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'git_blob':git('rev-parse',f'{ref}:{p}').decode().strip(),'reference':ref,'current_equals_reference':(ROOT/p).read_bytes()==b}
def dump(n,d):(OUT/n).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
pi=load(R/'C02-S2-pi-design-v2/proposed-scope.json');review=load(R/'C02-S2-pi-design-v2/fence-review.json');oldscope=load(OWN/'source-scope-v2.json');oldtests=load(OWN/'validation-plan-v2.json')
assert git('rev-parse','HEAD').decode().strip()==BASE
assert git('rev-parse','origin/p3/system-completion-r2-20261024').decode().strip()==BASE
hunks=[]
for h in pi['hunks']:
 q=copy.deepcopy(h);q['prior_design_971_pin']=q.pop('accepted_971_pin');q['fresh_84ee_pin']=pin(q['path']);q['changed_from_971_design_source']=q['fresh_84ee_pin']['sha256']!=q['prior_design_971_pin']['sha256'];hunks.append(q)
assert len(hunks)==len({h['path'] for h in hunks})==41
newpaths=pi['new_production']+pi['new_binding_tests_and_fixture_keep']+pi['new_direct_tests_keep']
existing=sorted(set(oldscope['existing_direct_tests']+pi['existing_test_add']))
future=sorted(set(x for x in newpaths if x.endswith('.test.mjs')))
files=sorted(set(x for x in oldtests['full_focused_union_files'] if x not in pi['new_direct_tests_remove_unnecessary'])|set(pi['existing_test_add']))
assert len(files)==43 and len(future)==4
entries=[pin(p) for p in files if p not in future];assert len(entries)==39 and all(x['current_equals_reference'] for x in entries)
assert not (ROOT/'podcast/tools/promote-draft.test.mjs').exists()
scope={'schema':'c02-s2-dispatch-draft-scope/v3','status':'DESIGN_ADOPTED_SEALED_DRAFT_WAIT_ROOT_REVIEW_AND_EXPLICIT_RELEASE','accepted_base':BASE,'native_Pi_final':'2026-10-24T04:15:22.704Z ADOPT_WITH_MODIFICATIONS; design only','write_hunk_existing_count':41,'hunks':hunks,'readonly_removed_helpers':pi['remove_from_write_allowlist_keep_readonly'],'new_production':pi['new_production'],'new_tests_fixture':pi['new_binding_tests_and_fixture_keep']+pi['new_direct_tests_keep'],'existing_direct_tests':existing,'document_paths':['docs/contracts/trading-calendar-sources-v2.md'],'direct_pure_helpers_do_not_authorize_source_edits':pi['helpers_readonly_via_verified_normal_wrapper'],'new_promote_test_absent':'promote-draft.test.mjs does not exist; true fixture-root CLI exercised in binding integration','pending_root_contract':'ADOPTED_DESIGN_NOT_SOURCE_ACCEPTED: closure-bundle/v3 YearView annual scope with known10/23 inventory; real G mandatory, P1 normal10/30 window11/02..06 applied_exceptions=[]; root RELEASE still required','no_source_implementation':True,'no_Cloud_Pi_WT_gitrefs':True}
dump('source-scope-draft.json',scope)
dump('test-plan-draft.json',{'schema':'c02-s2-validation-draft/v3','status':'PROPOSED_NOT_RUN_NOT_ALL_FILES_EXIST','accepted_base':BASE,'unique_total':43,'existing_count':39,'proposed_future_count':4,'existing_test_pins':entries,'proposed_future_files':future,'full_focused_union':files,'full_focused_argv':['/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node','--test','--test-concurrency=1']+files,'new_case_argv':['/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node','--test','--test-concurrency=1','--test-name-pattern=^C02-S2-',P+'lib/calendar-source-binding.test.mjs',P+'calendar-source-binding.integration.test.mjs',P+'calendar-source-binding-fence.integration.test.mjs'],'removed_unnecessary_proposed_test':pi['new_direct_tests_remove_unnecessary'],'added_real_financial_collector_test':pi['existing_test_add'],'promote_draft_CLI_case':'new-profile exact --podcast-dir fixture-root through actual tools/promote-draft.mjs; unchanged legacy invocation; no nonexistent promote-draft.test.mjs argv','focused_run_gate':'only after true nativeCloud READY, exact full.diff/source seal and fresh dependencies; one necessary deduplicated union; no full install/no assertion weakening','original_C04_guards':'59fixed cases +38bounded table preserved separately, counts not summed; review same accepted pins/hunks','C11_four_paths':'all protected; no repeat original169 since source unchanged unless new dependency/concern justifies actual rerun','new_tests_do_not_replace_native':'all fixture evidence separate from actual official producer/native/formal'})
# Every label names an actual effect group obligation; repeated phase/stage/send
# dimensions must be expanded into separate baseline+case receipts by the author.
groups={
'F01':['generation create-only append'], 'F02':['binding B blob create'], 'F03':['episode pin create-or-compare no-op'],
'F04':['market draft write + paired companion'], 'F05':['checked draft canonical rename + exact companion publish'],
'F06':['preclose snapshot commit','postclose snapshot commit','late snapshot commit'],
'F07':['actual Python scanner spawn + synchronous PID bookkeeping','each source-dependent mutating child CLI actual spawn in guarded async scheduler'],
'F08':['scan canonical pair promotion','selection-preflight/first-pass group','finalization marker write','manifest write','registerIssuances group','source-valid own rollback restore group'],
'F09':['definition-lock write with source B and target B'], 'F10':['audience canonical/marker/companion pair'], 'F11':['event review/forward pair + companion'],
'F12':['accepted revision record','accepted revision pointer'],
'F13':['minimal pinned input-view create/compare before any subproducer','financial staged material canonical port + receipts','history staged material canonical port + receipts','documents staged material canonical port + receipts','news staged material canonical port + receipts','standalone financial bound-root guard before fetch/raw/manifest write'],
'F14':['research brief JSON/Markdown/companion group'],'F15':['writing brief JSON/Markdown/companion group'],
'F16':['author parent atomic contextPath','author parent atomic brief/prompt'], 'F17':['bound method snapshot group','source-freeze group'],
'F18':['author planned stage/state','author durable budget/attempt reservation','author active-child/PID bookkeeping','author post-child/unknown/failure state'],
'F19':['runAuthorChild actual spawn syscall + synchronous onSpawn bookkeeping'],
'F20':['card initial/stage state','card durable budget/attempt/history','card pending model start state','card post-response/unknown/failure state'],
'F21':['card actual model/CLI spawn syscall + synchronous onSpawn bookkeeping'], 'F22':['sync promoteFridayCompanionCandidate after import await','reviewed card canonical adoption/receipt group'],
'F23':['delivery initial/stage state','delivery durable budget/attempt/history','delivery active-child/PID state','delivery post-response/unknown/failure state'],
'F24':['delivery actual spawn syscall + synchronous onSpawn bookkeeping'],
'F25':['pending delivery/recording intent','recording canonical adoption','delivery receipt write','final DELIVERED persist'],
'F26':['search/read/readback client.call initiation','create/update client.call initiation','each children append including final append initiation','resume client.call initiation','each save synchronous persist after response','final delivered/receipt persist after last response','source fence error catch must stop before fork/retry/NOTION_FAILED business write'],
'F27':['each packet blob copy','packet manifest publish'], 'F28':['context content-addressed blobs','context JSON/subject create'],
'F29':['reservation r0/r1 O_EXCL','reservation/NOOP/race journal append'],
'F30':['completeRevision raw/derived group','receipt commit','FINAL CANDIDATE_STAGED/RESUMED_COMPLETE journal append'],
'F31':['each stage brief/prompt write','stage attempt/budget reservation','stage state/history/adoption','source-invalid/unknown/recovery durable state'],
'F32':['mainline launcherModelRunner → actual runChild spawn + synchronous bookkeeping'],
'F33':['existing journal/issuance/index + pure checker/readback/COMMITTED synchronous transaction group'],
'F34':['legitimate MISSED terminal + index under existing settlement lock'],
'F35':['settlement/index group after newly joining canonical shared settlement lock and locked index/issuance re-read'],
'F36':['verdicts.computed --write'],'F37':['scoring-population --sync write'],
'F38':['prepareFridayRelease promotion/disposition group','pre-freeze receipt group','post-freeze child final FROZEN receipt group'],
'F39':['published snapshot atomic rename after browser awaits'], 'F40':['direct selection issuance freeze','freeze-published caller selection issuance freeze'], 'F41':['selection report actual --write'],
'F42':['operational witness each fixed JSON target/companion actual Node publication'],
'F43':['runReleaseGuarded dry child actual start','runReleaseGuarded actual release child start; child selects run-slot guarded branch']}
rows=[]
for old in review['rows']:
 r=copy.deepcopy(old);r['prior_v2_design_verdict']=r.pop('design_verdict');r['status']='V3_DRAFT_CORRECTED_PROOF_OBLIGATION_NOT_EXECUTED'
 r['owned_paths']=[p for p in r['owned_paths'] if p not in pi['remove_from_write_allowlist_keep_readonly']]
 if r['id']=='F16':r['owned_paths']=[P+'run-podcast-author-job.mjs'];r['normal_caller']='author job authorContext object → parent atomic(contextPath), then brief/prompt atomic';r['protected_mutation']='actual parent writes; pure author-context helper readonly'
 if r['id']=='F13':r['owned_paths']=sorted(set(r['owned_paths']+[P+'collect-candidate-financials.mjs']));r['protected_mutation']='owned minimal staged output from original async producers, then individual guarded canonical material/receipt ports; direct financial front door guarded'
 if r['id']=='F35':r['existing_outer']='NONE in current settle writer; new-profile must acquire SAME existing .process-settlement-lock namespace before final source leaf; do not claim old guard'
 if r['id']=='F07':r['dispatch_mode']='new named runSlotShellGuarded/mainGuarded async orchestration; preserve old sync functions';r['existing_outer']='retain normal slot/producer ownership; source leaf only at spawn syscall'
 if r['id']=='F43':r['dispatch_mode']='new named runReleaseGuarded async + CLI await; legacy runRelease remains sync and synchronously refuses bound-target missing params'
 r['effect_groups']=[{'id':r['id']+'-E'+str(i).zfill(2),'effect':g,'positive_case':'C02-S2-'+r['id']+'-E'+str(i).zfill(2)+'-normal','negative_case':'C02-S2-'+r['id']+'-E'+str(i).zfill(2)+'-twoOS-bound-drift-nextEffect0','required_evidence':'A/B distinct OS PID/start; initialized real caller; barrier outside leaf; actual baseline; B changes bound own ref; A source error+nextEffect counter0+target SHA/bytes/inode exact; valid same-caller positive reaches actual effect','done':False} for i,g in enumerate(groups[r['id']],1)]
 r['effect_group_count_not_case_count']=len(r['effect_groups'])
 r['must_expand_parameterized_stages']='Each actual phase/model round/send batch/save/resume path in this row must have separate actual case receipts; one example never covers entire row/group'
 rows.append(r)
# Known concrete stage dimensions. Other caller stage names must be enumerated from
# the exact implementation/trace before claiming closure, not guessed here.
stages=['codex_memo','claude_memo','claude_proposal','claude_mutual','codex_mutual','claude_proposal_r2','claude_mutual_r2','codex_mutual_r2']
# Capture actual STAGES keys rather than trusting labels in this explanatory list.
import re
raw=git('show',f'{BASE}:podcast/tools/lib/research-mainline-job.mjs').decode();stageblock=raw.split('export const STAGES = Object.freeze({',1)[1].split('})',1)[0];actualstages=re.findall(r'^\s+(\w+):',stageblock,re.M)
for r in rows:
 if r['id'] in ['F31','F32']:r['required_stage_dimension_actual_84ee']=actualstages
 if r['id']=='F05':r['required_kind_dimension']=['market-pack','recording-market-pack','sector-board']
 if r['id']=='F06':r['required_phase_dimension']=['preclose','postclose','late']
 if r['id']=='F13':r['required_port_dimension']=['financial','history','documents','news','direct financial CLI/export']
 if r['id']=='F26':r['required_late_barriers']=['before create','after create response before save','before each append batch including final','after each append response before save','resume','after final readback before final receipt/state']
 if r['id'] in ['F29','F30']:r['required_revision_dimension']=['r0','exact-parent r1','same-intent NOOP','winner/loser','incomplete-resume','final append']
assert all(p in {h['path'] for h in hunks} for r in rows for p in r['owned_paths'])
dump('fence-effect-groups-draft.json',{'schema':'c02-s2-effect-groups-draft/v3','status':'PROOF_OBLIGATIONS_NOT_EXECUTED_NOT_COVERAGE','accepted_base':BASE,'rows':rows,'row_count':43,'minimum_named_effect_groups':sum(len(r['effect_groups']) for r in rows),'case_count':'NOT_FIXED: parameterized stages/batches/normal branches must expand, no summed coverage','new_tests_run':0,'common_rules':['B/G private provenance remains at primary normal root; staged view is no authority copy','outer writer/job then same existing settlement when used, source leaf last; no source→outer; only synchronous actual initiation/write','source invalid errors rethrow before business state/retry/restore/final journal writes; diagnostic logs/ownlock cleanup explicit separate allowed paths','F35 new-profile joins existing canonical .process-settlement-lock namespace; locked re-read then source; default checker pure sync no nested leaf','All five raw/annual refs plus availability/precision receipt refs fresh; lock is not lease; contention same physical bank; BUSY no steal','Each group A/B OS process baseline→nextEffect0 with same-caller positive; staged writes separate from canonical/remote effects; no status-only boolean evidence','Early budget refusal whole budget0; late barrier keeps earlier legitimate reservation/send and requires additional effect0; no rebuy/refund or hiding unknown outcome','Writer census derived from actual final diff/caller trace maps every write/send/spawn/finalappend/catch path to a group+case; unmapped effect means REJECT','F13 if minimal stage root cannot preserve original input/source/consumed semantics, stop and return exact writer/path needed; cannot silently enlarge41 or call wrapper covered','Legacy sync exports remain sync; explicit guarded async branches and CLI await; no Promise passed as old sync state, no spawnSync under source leaf','Real known-facts closure affected window test and legal future STOCK full caller positive separate; no invented future closure/no historical issuance backfill','Root adopted04:30 annualYearView clarification; actual caller calendar demand union subset B.range subset G.scope; all availability/adoption/bind<=cutoff<=decision<=issuance; no Gnull/relabel/backfill; wait explicit RELEASE']})
# Protected source contracts, readonly helpers, source bytes, old tests/data and native.
protected={}
def protect(path,why):
 if path not in protected:protected[path]=pin(path)
 protected[path].setdefault('reasons',[]).append(why)
accepted=[('C08-root-decision.json','source_pins','C08'),('C02-S1-root-adoption/root-decision.json','pins','S1'),('C04-C05-R4-root-adoption/root-decision.json','rootPostPins','C04'),('C14-R5-root-adoption/root-decision.json','sourcePostPins','C14'),('C11-R4-root-adoption/root-decision.json','sourcePostPins','C11')]
owned={h['path'] for h in hunks};testsowned=set(existing)
for rel,key,label in accepted:
 for x in load(R/rel)[key]:
  p=Path(x['path']);p=str(p.relative_to(ROOT)) if p.is_absolute() else str(p)
  protect(p,'accepted '+label+' exact before pin; owned intersection may change only specified source/fence hunk')
  protected[p]['post_edit_policy']='MAY_CHANGE_ONLY_OWNED_HUNK_WITH_SAME_TREE_REGRESSION' if p in owned or p in testsowned else 'BYTE_EXACT_NO_EDIT'
for p in pi['remove_from_write_allowlist_keep_readonly']+[P+'lib/notion-stdio-client.mjs',P+'lib/notion-recording-delivery.mjs',P+'lib/friday-companion-promotion.mjs',P+'build-research-market-history.mjs',P+'collect-research-documents.mjs',P+'collect-research-news.mjs',P+'lib/market-closure.mjs',P+'fixtures/research-mainline/twse-holiday-schedule-2026.json']:
 if (ROOT/p).exists():protect(p,'readonly helper/raw contract; no write authorization');protected[p]['post_edit_policy']='BYTE_EXACT_NO_EDIT'
for p in ['scripts/friday-operator/'+n for n in ['native_adapter.py','native_capture.py','native_entry.py','native_systemd.py','native_transaction.py','native_trust.py','SOURCE.json','NATIVE-SOURCE.json']]:
 protect(p,'native/SOURCE/M1 boundary readonly');protected[p]['post_edit_policy']='BYTE_EXACT_NO_EDIT'
for p in git('ls-tree','-r','--name-only',BASE,'podcast/data/strategy-evaluation').decode().splitlines():
 if re.search(r'research-mainline-shadow-(?:policy-v\d|v[23]-amendment-authority)',p):protect(p,'actual original policy/authority bytes unchanged');protected[p]['post_edit_policy']='BYTE_EXACT_NO_EDIT'
for p in ['package.json','package-lock.json','docs/contracts/trading-calendar-sources-v2.md']:
 protect(p,'dependency/doc before pin');protected[p]['post_edit_policy']='MAY_CHANGE_ENGINEERING_DOC_ONLY' if p.startswith('docs/') else 'BYTE_EXACT_NO_EDIT'
assert all(x['current_equals_reference'] for x in protected.values())
intersections={}
for rel,key,label in accepted:
 paths=[]
 for x in load(R/rel)[key]:
  p=Path(x['path']);p=str(p.relative_to(ROOT)) if p.is_absolute() else str(p)
  paths.append(p)
 intersections[label]={'accepted_paths':paths,'production_write_intersection':sorted(set(paths)&owned),'test_write_intersection':sorted(set(paths)&testsowned),'readonly_or_protected':sorted(set(paths)-owned-testsowned),'rule':'if actual hunk changes, source diff and acceptance package must name it, preserve accepted semantics and fixed normal/negative callers; no whole-file overwrite'}
dump('protected-and-intersections-draft.json',{'schema':'c02-s2-protected-fresh/v3','accepted_base':BASE,'pins':sorted(protected.values(),key=lambda x:x['path']),'intersections':intersections,'C11_four_all_byte_exact':all(protected[p]['post_edit_policy']=='BYTE_EXACT_NO_EDIT' for p in intersections['C11']['accepted_paths']),'all_current_equals_reference':True,'unknown_dependencies_must_not_be_copied_or_stubbed':True})
print(json.dumps({'hunks':len(hunks),'existingtests':len(entries),'futuretests':len(future),'effectgroups':sum(len(r['effect_groups']) for r in rows),'stages':actualstages,'protected':len(protected),'no_sourcechanges':True},ensure_ascii=False))

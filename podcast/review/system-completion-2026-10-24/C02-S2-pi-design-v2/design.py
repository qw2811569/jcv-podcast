"""Emit proposed design deltas, never product implementation or test coverage."""
from review import ROOT, OUT, PKG, identity, load, read, write

scope = load(PKG/'source-scope-v2.json')
matrix = load(PKG/'fence-matrix-v2.json')
removed = ['podcast/tools/lib/recording-market-pack.mjs', 'podcast/tools/lib/podcast-author-context.mjs']
added = ['podcast/tools/promote-draft.mjs', 'podcast/tools/collect-candidate-financials.mjs']
paths = [p['path'] for p in scope['reference_source_pins'] if p['path'] not in removed] + added
assert len(paths) == len(set(paths)) == 41
# These are minimum proposed hunk responsibilities, not permission to edit now.
hunks = {
'prepare-research-mainline-calendar.mjs': 'Explicit forward-only CLI branch: v3 import/read, B create, episode pin; truthful retrieval receipts; no implicit v4 finance adoption. Retain old CLI/API and static result.',
'podcast-mainline-preflight-trigger.sh': 'Carry explicit root/episode/date/B/G/profile into normal calendar/job argv. Binding errors stop before any model; no latest discovery or force/replay promotion.',
'collect-market-pack.mjs': 'Acquire/verify bound context before fetching; after all awaits invoke synchronous writeMarketPackDraft under final source leaf, paired receipt. No helper-library edit.',
'check-market-pack.mjs': 'Read-only new-profile pack/receipt/B/G and actual last-session validation; retain true dual-market checker, old schema/type/date checks. Checking alone does not publish.',
'collect-editorial-intake.mjs': 'All three commitPreparedSnapshot call sites get own final bound source leaf after fetch waits, paired source metadata. Preserve consumed/frozen ownership and raw provenance.',
'editorial-intake.mjs': 'Only typed forward calendar fact/range input where needed by builders; keep legacy static APIs/defaults and pure economic/cutoff rules. No authority inferred from helper output.',
'check-editorial-intake.mjs': 'Require exact B/G companion on bound episode, dates and full refs; critical source failures may not become OPTIONAL/MISSING_INPUT.',
'run-slot.mjs': 'Keep runSlotShell/main legacy sync. Add explicit guarded async new-profile orchestration for actual Python spawn; await outside leaf. Fresh synchronous scan/manifest/marker/registration groups separately, no blind rollback after fence failure.',
'scan_biaotai.py': 'Carry and verify the explicit binding via real pinned Node verifier at normal seam; no duplicate Python authority, fake10/23 row or changed decision math. Scanner result is staged until guarded Node promotion.',
'prepare-reveal-inputs.mjs': 'Revalidate source and target episode identities/pins, same admitted bank/range, at definition-lock write. No borrowed episode receipt.',
'trading-checkpoint.mjs': 'Source-aware checkpoint reader/normal writer dispatch, same effective calendar view, final per-write leaf only; preserve old checkpoint contract.',
'research-mainline-job.mjs': 'Thread B/G from preflight through all stages; enforce startGuard in launcherModelRunner to actual runChild spawn. Reserve/unknown budget never rebuy. commitIssuance: settlement outer then source leaf around synchronous journal/issuance/index/check/readback group.',
'check-research-mainline-strategy.mjs': 'Recognize v4 only through own B and validated v3 policy lineage, same record invariants; no v4-to-v3 field stripping. Pure checker stays synchronous/read-only, no nested source lock.',
'post-close-trigger.sh': 'Start at accepted C14 version; propagate B/G to real children. Delegate actual bound promotion and witness publication to guarded Node ports; never hold leaf across shell/Node wait or Python os.replace. Preserve raw-first/retry/producer lock.',
'check-post-close-witness.mjs': 'Bound-witness writer/reader port: source leaf at actual JSON publication, preserve existing producer lock ownership and consumed-witness read-only retry. Witness never supplies policy/source authority.',
'run-cowork-handoff.mjs': 'Carry exact bound context to material/brief/promote children, recheck at each own receipt/state write; no fresh read cached across runner wait.',
'prepare-cowork-materials.mjs': 'F13 mandatory output isolation: derive minimal pinned input view in owned attempt root; run existing async financial/history/doc/news producers only there; after awaits final full-ref leaf publishes each intended canonical port/receipt with consumed checks. Never wrap entire async producer.',
'build-cowork-brief.mjs': 'Both research and writing brief builders bind required input receipts plus source_policy B/G and same dates; final synchronous write leaf. Preserve C04 event-runtime authority.',
'check-cowork-brief.mjs': 'All new-profile critical B/G errors fail closed before optional context projections; old schemas/legacy branch unchanged.',
'podcast-source-freeze.mjs': 'Freeze source/method snapshot groups under final source leaf after author outer guard; previous consumed B/G immutable. No wrapper around model wait and no ambient late docs adoption.',
'run-podcast-author-job.mjs': 'Actual F16 context write at authorContext(...) -> atomic(contextPath) and brief atomic; unchanged pure library already projects full brief. Fresh state/budget/write groups. runAuthorChild has its OWN direct spawn(:191), not lib/run-child: install startGuard at that real syscall too. Old C06 accounting/rollback only for own transaction.',
'run-podcast-release-job.mjs': 'Retain synchronous runRelease default/runner=spawnSync. Add named guarded async forward branch and awaited CLI dispatch; actual spawn protected, no silent fallback. Child run-slot must choose matching async profile branch.',
'closure-witness.mjs': 'Add separate closed v3 append/read/refresh/consume brand/profile/provenance, never widen v2/S1 old branch. Full annual + two raw + two text refs, same physical bank lock, create-only generation and previousG.',
'research-mainline-strategy.mjs': 'Explicit v4 dispatch before legacy exactKeys, separately branded forward calendar view + closed v3-policy compatibility table. Reuse same v3 economic/sequence/deadline/call/price rules; no manufactured legacy brand or policy-v4.',
'research-mainline-lineage.mjs': 'v4 reads issuance own exact B/G and referenced effective v3 authority chain; v1/2/3 remain exact. Typed source errors rethrow, not legacy/CASH/MISSED fallbacks.',
'run-research-mainline-job.mjs': 'Normal CLI profile and expected binding transport into preflight/job/model stages; active bound target missing companion cannot take old default.',
'record-research-mainline-missed.mjs': 'Direct CLI own binding and existing settlement outer, full fresh refs immediately before issuance/index group; preserve real-clock/no backfill/no forced transaction.',
'settle-research-mainline.mjs': 'F35 currently has NO settlement lock: new-profile write branch must join SAME existing shared settlement-lock namespace before final source leaf and locked index revalidation; retain legacy API/math/price validation/idempotency.',
'compute-verdicts.mjs': 'Separate --write verdict and --sync-scoring-population final leaves using own issuance B, not current ambient binding. Exact old financial outputs and price checks.',
'prepare-friday-release.mjs': 'Guard each promotion/disposition/receipt canonical write group inside existing card writer; source leaf not around whole prepareFridayRelease (freezeRunner and comparison spawnSync wait). Pass B to actual child; fresh again for final FROZEN receipt.',
'freeze-published-calls.mjs': 'Real CLI accepts explicit binding/fixture root only in new branch; source leaf after all browser awaits and immediately before published-calls write. Downstream selection issuance gets its own final leaf.',
'selection-validation.mjs': 'Direct freeze and write-report each own final source leaf, preserve old API/result/clock and SOURCE/M1/Permit boundary. No diagnostic reclassification of canonical writes.',
'promote-audience-brief.mjs': 'Existing checkpoint outer then leaf around synchronous canonical promotion, consumed ownership and source/target B checks.',
'promote-friday-events.mjs': 'Existing event writer ownership then leaf for canonical pair plus source companion, all C04 exact original checks retained.',
'audience-brief-revision.mjs': 'Keep durable revision cap/accepted lineage; guard accepted revision record and pointer at final writes. Source drift never refunds/rebuys cap.',
'run-podcast-card-job.mjs': 'C06 actual model accounting retained; state and budget groups fresh; exec/runChild guard at actual model/CLI spawn. Import/await promotion API before leaf, then synchronous promoteFridayCompanionCandidate call within leaf.',
'run-podcast-delivery-job.mjs': 'Fresh budget, state, adoption, delivery receipt writes. F26 every actual Notion .call via fixed guarded synchronous initiation adapter, every save via fresh persist, final blocks append included; waits outside leaf. Critical source error rethrows before retry/fork/NOTION_FAILED writes.',
'podcast-web-session.mjs': 'Actual packet write, context/blob/subject write, O_EXCL reservation, derived/receipt/journal append groups all require own B/G before mutation, preserve normal shared r0/r1 budget/authority. Final journal append not exempt.',
'run-child.mjs': 'Opt-in synchronous startGuard thunk invoked inside Promise executor around actual spawn + synchronous onSpawn bookkeeping only. No await under leaf; all old no-guard behavior unchanged. No cached guard token.',
'promote-draft.mjs': 'MISSING real F05 writer: retain checker execFileSync outside leaf, then re-read/check exact payload and companion under fresh leaf at renameSync. Explicit bound fixture-root CLI, old API unchanged, no check-then-shell-rename gap.',
'collect-candidate-financials.mjs': 'MISSING direct writable CLI/export: before fetch/write refuse canonical bound target without valid governed source port; F13 uses isolated attempt output root and wrapper promotion. Root-aware guard only; do NOT alter financial fetch/calculation/raw format or generic writeJsonAtomic API.',
}
entries=[]
for path in paths:
 key=path.rsplit('/',1)[-1]
 assert key in hunks,path
 text=read(path,use='bounded source trace/hunk location; not product execution')
 lines=text.splitlines()
 # A location index, not a claim that every listed line is a mutation.
 anchors=[{'line':n+1,'source':line[:190]} for n,line in enumerate(lines)
          if any(term in line for term in ('export function','export async function','spawnSync(', 'spawn(', 'renameSync(', 'atomic(', 'commitPreparedSnapshot(', 'writeMarketPackDraft(', 'writeFileSync(', 'client.call('))][:9]
 entries.append({'path':path,'accepted_971_pin':identity(ROOT/path),'minimal_hunk':hunks[key],'location_index':anchors})
write('proposed-scope.json',{
 'status':'REVIEW_PROPOSAL_ONLY_REQUIRES_ROOT_NEW_SEAL_NOT_AUTHORIZATION_TO_EDIT',
 'base':'971691f800e2b5c4cb8dc481cc950674c3032e4b',
 'existing_production_hunks':41,'remove_from_write_allowlist_keep_readonly':removed,
 'add_existing_production_hunks':added,'hunks':entries,
 'new_production':['podcast/tools/lib/calendar-source-binding.mjs'],
 'new_direct_tests_remove_unnecessary':['podcast/tools/lib/podcast-author-context.test.mjs'],
 'new_direct_tests_keep':['podcast/tools/lib/run-child.test.mjs'],
 'new_binding_tests_and_fixture_keep':[p for p in scope['new_paths'] if p != 'podcast/tools/lib/calendar-source-binding.mjs'],
 'existing_test_add':['podcast/tools/collect-candidate-financials.test.mjs'] if 'podcast/tools/collect-candidate-financials.test.mjs' not in scope['existing_direct_tests'] else [],
 'missing_promote_draft_test_file':'ABSENT: exercise true CLI in existing/new binding integration suite; never claim an existing promote-draft.test.mjs argv',
 'helpers_readonly_via_verified_normal_wrapper':{
  removed[0]:'Only production caller found is collect-market-pack.mjs:714 -> synchronous helper:66-71, no await between guard callback and actual write.',
  removed[1]:'Only production importer found is run-podcast-author-job.mjs; library:260 returns object, :281-289 contract includes full brief. Actual writer parent:905-925; put B/G in checked brief.source_policy, do not change projection.',
  'podcast/tools/lib/notion-recording-delivery.mjs':'All .call routes through supplied client, save supplied callback. Fixed delivery adapter at every request initiation and every persist covers async interleavings; not a wrapper around syncRecordingNotion as a whole.',
  'podcast/tools/lib/friday-companion-promotion.mjs':'Import await completes first; exported promoteFridayCompanionCandidate is synchronous, call inside card leaf.',
  'material_subproducers':'Financial/history/doc/news honor podcastRoot for artifact writes. Only prepare-cowork-materials imports normal producer functions; docs/news standalone CLI exit2, history has no writable CLI. Use minimal attempt root; direct financial CLI needs separate guard above.'
 },
 'all_existing_tests_in_sealed_v2_exist':True,
 'C14_intersection':['podcast/tools/post-close-trigger.sh','podcast/tools/post-close-trigger.test.mjs'],
})

notes={
'F01':'Normal CLI forward branch -> appendForwardClosureBundle. Same real bank lock, locked full-ref revalidation, create-only + previousG; v2 not widened.',
'F02':'Actual future B create port under source leaf; complete fixed expectedRef/profile/episode/purpose/cutoff. Self SHA is identity, not authority.',
'F03':'B create is not episode adoption. Real episode pin create/compare under same leaf after B validation; no replacing consumed pin.',
'F04':'collect-market-pack -> synchronous writeMarketPackDraft(:714 -> helper:66-71). Collector leaf is sufficient; helper stays readonly.',
'F05':'post-close :440 -> tools/promote-draft.mjs -> checker execFileSync -> :44 renameSync. Add actual writer hunk. Revalidate under leaf AFTER checker process exits.',
'F06':'collect-editorial-intake commitPreparedSnapshot at all three phase call sites (:455/:535/:649), after each network await. Private staging/evidence not silently treated as canonical completion.',
'F07':'runSlotShell :1021 currently spawnSync. Add async new-profile driver using guarded runChild; keep old sync exports. Marker/manifest/registration handled separately at F08.',
'F08':'Actual scan promotion plus manifest/selection-finalization marker/registerIssuances at run-slot writes. Each final group fresh; no source-invalid catch restoring canonical files after the barrier.',
'F09':'Definition-lock dual episode source/target checks, exact refs/G. Reject mixed banks unless independently specified safe sorted multi-lock protocol (not required by this narrow design).',
'F10':'Checkpoint existing outer then actual audience promotion. Revalidate target receipt and consumed status under leaf, not only an earlier checker.',
'F11':'Actual event pair + companion; fresh leaf around synchronous calls after C04 validation, preserve consumed original pair and event-runtime scope.',
'F12':'Accepted audience revision record AND pointer. Retain used revision/unknown intent on late drift; no cap rebuy.',
'F13':'prepare-cowork-materials :300/:319/:325/:333 await producers that themselves write artifacts. Mandatory minimal pinned attempt root + guarded canonical port promotions; cannot wrap whole async call. Guard direct canonical financial collector too.',
'F14':'Normal handoff -> build research brief true write. Required input refs and source_policy carry B/G; full fresh refs at write, not a helper-only test.',
'F15':'Same for writing brief, also exact frozen research source set; late unbound document is not an additional adopted source.',
'F16':'NO normal author-context CLI/export writer found. Pure authorContext returns object; actual parent atomic(contextPath) at author job:908, then brief write. Move row owner to parent; existing projection retains full brief contract.',
'F17':'freezeResearchSources method/source freeze real writes under existing author outer then leaf. Frozen B/G remains exact; missing late source is not grounds to rewrite consumed freeze.',
'F18':'Author durable attempt/budget/state guards, distinguish reservation from actual child/model start. Spawn failure/unknown or late bound drift never refunds/rebuys or deletes another owner freeze.',
'F19':'Actual author runAuthorChild(:184) owns direct spawn(:191), NOT lib/run-child. Install guard around that syscall plus synchronous onSpawn bookkeeping; forwarding only into lib/run-child leaves author bypass. Job preflight before runner await is insufficient.',
'F20':'Card real state/budget/history guards preserve C06 final-claim attribution. Do not create new launcher or count return0 as model success.',
'F21':'Card exec -> runChild actual model/CLI launch guard. Every awaited child completion outside source leaf. Child own canonical mutation gates remain necessary.',
'F22':'Card awaits import friday-companion-promotion before leaf, then synchronous promoteFridayCompanionCandidate within leaf. Existing helper need not be edited.',
'F23':'Delivery state/attempt/model budget groups; source fence errors not optional delivery gap/fork/retry. Late invalid B cannot start another model pass.',
'F24':'Delivery actual runChild start guard. Plain earlier preflight, Promise creation or argument construction not sufficient.',
'F25':'Recording-ready/adoption, pending receipt, actual receipt and final DELIVERED persist each fresh, under delivery outer; no post-Notion await cached authorization.',
'F26':'Every supplied client.call, including readback/search/create/update/each children batch/final append/resume. Known stdio request Promise executor writes stdin synchronously before call first await. Save callback persist itself final-fresh. Separate late barriers after each response/save; no await under leaf.',
'F27':'Actual web packet blob and manifest writes after source/authority inspection; browser/model transport not run under leaf; packet remains staging, not native acceptance.',
'F28':'Context blobs/context JSON/subject actual O_EXCL writes, not just reservation; require same authority/source B, no copied root provenance.',
'F29':'Actual reservation O_EXCL and journal; same r0/r1 shared cap, preserve winner/loser and legacy unavailable behavior. Drift cannot buy new revision.',
'F30':'completeRevision raw/derived/receipt plus FINAL CANDIDATE_STAGED/RESUMED_COMPLETE journal append all covered. No diagnostic relabel of these durable records.',
'F31':'Mainline stage brief/attempt/state writes fresh; generated model payloads stay attempt material until fresh adoption. Preserve same six-stage accounting and actual party provenance.',
'F32':'launcherModelRunner must accept/forward guard to runChild, inside actual spawn thunk. Do not assume job-level preflight or runner promise is sufficient.',
'F33':'commitIssuance existing SETTLEMENT_LOCK -> source leaf -> journal/issuance/index -> default pure synchronous checker/readback -> COMMITTED. Default checker is NOT a CLI. No nested source lock in read-only lineage/checker; do not wrap whole async job.',
'F34':'record-research-mainline-missed real CLI joins existing settlement outer, then leaf. Wrong G/purpose/issued deadline cannot be reclassified as legitimate MISSED.',
'F35':'Current settleResearchMainline has NO settlement lock. Amend new-profile branch to join existing canonical settlement lock namespace and revalidate index before source leaf/write; do not claim an existing guard or invent a parallel lock.',
'F36':'Actual verdict-file write with issuance own source pin; preserve v3 economic/price calculation and legacy exact output.',
'F37':'Separate actual scoring-population sync/index write, not implied by F36; own B and same source/target population.',
'F38':'Inside actual prepareFridayRelease writer groups. Whole function is NOT sync-leaf safe: freezeRunner and comparison spawnSync wait. Release leaf before those, pass binding, child F39/F40 fence real writes, reacquire for final receipt.',
'F39':'Real freeze-published CLI completes browser awaits, then leaf immediately before snapshot write. No calling import-only helper as substitute for this CLI proof.',
'F40':'Direct selection freeze and actual freeze caller both covered. Reader helper must not recursively acquire already-held source leaf; actual writer owns final leaf.',
'F41':'Actual selection report --write output covered, cannot rename canonical report a diagnostic. No policy/Permit/SOURCE/native authority added.',
'F42':'Current write_witness embeds Python os.replace for multiple JSON targets. Guarded Node publication port under same post-close producer ownership required; cannot put only a source read in front of Python wait. Preserve C14 raw-first/consumed retry.',
'F43':'Preserve runRelease sync API default; new async guarded branch + CLI await, then matching guarded run-slot dispatch. Real child start/PID and downstream write stopped at their respective barriers; spawnSync wait never inside leaf.',
}
rejected={'F05','F07','F13','F35'}
adopt={'F01','F02','F03','F09','F10','F11','F12','F14','F15','F17','F18','F20','F23','F27','F28','F29','F34','F36','F37','F40','F41'}
out=[]
for row in matrix['rows']:
 r=dict(row); n=r['id']; r.update({
  'design_verdict':'REJECT' if n in rejected else 'ADOPT' if n in adopt else 'ADOPT_WITH_MODIFICATIONS',
  'status':'PROOF_OBLIGATION_NOT_RUN_NOT_COVERAGE', 'review_minimum_correction_or_condition':notes[n],
  'review_common_protocol':'Normal public caller, A/B separate OS processes; A fixes B/G and pauses outside leaf before named NEXT effect; B drifts already-bound ref; A resumes -> exact code/return and actual effect counter0 + target bytes/SHA/inode unchanged since barrier. Separate legitimate positive, every actual sub-port and every async interleaving. Prior effects are not erased.',
 })
 if n=='F05':r['owned_paths']=['podcast/tools/post-close-trigger.sh','podcast/tools/check-market-pack.mjs','podcast/tools/promote-draft.mjs']
 if n=='F13':r['owned_paths']+=['podcast/tools/collect-candidate-financials.mjs']
 if n=='F16':r['normal_caller']='normal author job -> authorContext pure object -> parent atomic context/brief';r['owned_paths']=['podcast/tools/run-podcast-author-job.mjs']
 if n=='F35':r['existing_outer']='MISSING TODAY; new-profile joins existing shared settlement namespace, then source leaf'
 out.append(r)
assert len(out)==43 and len(notes)==43
write('fence-review.json',{
 'kind':'DESIGN_REVIEW_NOT_EXECUTED_COVERAGE','row_count':43,'executed_product_test_count':0,
 'zero_rows_claimed_tested':True,'rows':out,
 'raw_matrix_pin':identity(PKG/'fence-matrix-v2.json'),
 'all_row_counts_are_obligations_not_cases':True,
 'overturnable_by_source_review':True,
})
print('Proposed existing-production paths=41 (remove2/add2); one new binding production module; 43 DESIGN obligations, zero executed product tests.')

import datetime, hashlib, json, pathlib, platform

e = pathlib.Path(__file__).resolve().parent
root = e.parents[4]
def load(name): return json.loads((e/name).read_text())
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
before = {x['path']:x for x in load('source-before.json')}
after = {x['path']:x for x in load('source-after.json')}
changed = [k for k in before if after.get(k) != before[k]]
added = [after[k] for k in sorted(after.keys()-before.keys())]
recovery = json.loads((e.parent/'C05-C06-recovery.json').read_text())
diff = e.parent/'C05-C06-native-diff-terminal.stdout'
g1 = load('G1.result.json'); g2 = load('G2.result.json')
report = {
 'schema':'c05-c06-pi-independent-review/v1', 'decision':'REJECT',
 'sealed_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
 'root':str(root), 'host':platform.node(), 'review_round':1,
 'task':recovery['task'], 'initial_empty_task':'task_e_6adafe217d48832390b22f1dd2e6d8d0',
 'empty_task_is_implementation':False, 'shared_context':load('context-check.json'),
 'diff':{'path':str(diff.relative_to(root)), 'bytes':diff.stat().st_size,'sha256':sha(diff),
         'matches_recovery':sha(diff)==recovery['diff_sha256'] and diff.stat().st_size==recovery['diff_bytes']},
 'six_owned_pins':load('recovery-after.json'),
 'preservation':{'original_count':len(before),'original_changed_or_missing':changed,
   'all_original_files_preserved':not changed,'all_tools_data_docs_registry_and_existing_packet_preserved':not changed,
   'new_files_in_concurrent_review_directory':added,
   'additions_note':'No attribution claimed. These paths are outside this reviewer write allowlist and could not be written by sandboxed suites/probes. They were not removed or accepted.'},
 'execution':{'groups':2,'harnesses':['G1.mjs','G2.mjs'], 'source_edits':0,'git_commands':0,
   'agent_or_model_dispatch':0,'true_model_calls':0,'true_upstream_requests':0,'finmind_requests':0,
   'production_operations_or_writes':0,'full_ci':False,'suites_invocations':1,
   'io_boundary':'Public capture/model runner are spies. Landlock confines mutations to /tmp and evidence. Descendants inherit seccomp connect/sendto EPERM; no live capture invoked.',
   'suite_guard_limitation':'Single suite run used initial guard lacking /dev/null write allowance, causing EACCES on subprocess stdio/worker locks. Not classified as source failures. Guard fixed only for bounded G1/G2; no suites rerun.',
   'probe_refinement':'Same two harnesses only. Initial G1 registry lacked historical ep53 and initial G2 marker lacked required owner fields. Initial raw results retained; final G1 uses original registry plus synthetic ep67, final G2 uses valid direct-user-message marker. No consumer/source fix.'},
 'suites':{**load('suites.run.json'),'reported_tests':134,'pass':95,'fail':39,'skip':0,
   'interpretation':'NOT_GREEN / INCOMPLETE; builder suite cannot import ajv; author failures include sandbox EACCES. Q4 direct tests pass, not sufficient for adoption correctness.'},
 'findings':[
  {'id':'R1','severity':'BLOCKER','group':'G1','source':'podcast/tools/check-industry-q4-due.mjs:43-48; build-cowork-brief.mjs:607-614',
   'counterexample':'Changing raw synthetic opportunity bytes while keeping declared SHA: true due CLI exits 0 Q4_RECHECK_READY; true resolveIndustryInputs rejects source SHA drift.',
   'expected':'T-1 and brief must use same verified evidence; no READY on drift.','evidence':'G1.result.json: raw SHA drift due CLI / raw SHA drift real industry resolver'},
  {'id':'R2','severity':'BLOCKER','group':'G1','source':'podcast/tools/build-cowork-brief.mjs:474-494,607-614',
   'counterexample':'W08 accepts due=2026-09-29(Tue), as_of=2026-09-30(Wed), relabelled week8/sector ccl, unchanged W04 rulers and empty source_refs. Current rulers non-null; true due CLI READY. Wrong weekday 2026-10-27(Fri) also accepted.',
   'limit':'This is resolver/due behavior, not proof an end-to-end writing brief completed. industryWeekSections still labels W08 provisional and uses q4 historical as_of; do not claim old cash became an actual trade.',
   'expected':'Reject non-same-week adoption, invalid date/weekday and empty adopted evidence; preserve W04 and research provisional.','evidence':'G1.result.json'},
  {'id':'R3','severity':'DEFENSE_IN_DEPTH_NEGATIVE','group':'G2','source':'podcast/tools/run-podcast-author-job.mjs:761-771',
   'counterexample':'Seeded prior state has matching outer episode/window/attempt and exact SHA, but cached payload is ep54/9-11. runAuthorJob for ep56 accepts with 0 captures and passes FOREIGN_OLD_DESCRIPTION_NOT_ACTUAL to both model spies as reused.',
   'limit':'Outer state was explicitly synthetic; not claiming ordinary canonical producer generates this inconsistent state. Existing fixture lifecycle inspector is simulated, not real brief/checker validation. Real author consumer is not mocked.',
   'expected':'Validate cached body identity against receipt/current episode, refresh or expose precise stale/unavailable.','evidence':'G2.result.json'},
 ],
 'positive_observations':[
  'Research provisional resolves with currentRulers:null; wrong week and same author rejected.',
  'W04 existing direct tests pass; source bytes preserved. No broader frozen historical brief byte-parity claim.',
  'Same-window two phase author run captures once; writing prompt reused=true preserves captured_at.',
  'Cross-window capture failure is unavailable, prior capture file unchanged and prior usage history prefix retained.',
  'EP65 valid direct-user-message recording-completed marker without binding, real inspector: RECORDED_PROTECTED, captures0/models0, all fixture file hashes unchanged.'
 ],
 'gaps':[
  {'id':'GAP_EP64_ORIGINAL_CLOSURE','detail':'Original v3 CASH issuance SHA exact; 9 declared refs retained in report, 8 found exactly, original MARKET missing at packet and local canonical path.',
   'missing':'ep64/editorial-intake-sources/preclose/sector-board.preclose.json',
   'sha256':'0ddf1a36f600b2cd6857cc8f3fe86912e4bc5089f868b0b36988194e94f877c6',
   'authority_result':next(c for c in g1['cases'] if c['name']=='real EP64 strategy authority (no stub)'),
   'qualification':'Observed full-index strategy error is on assembled closure: ep52/definition-lock.json was not copied (local source exists), so this error is not claimed as intrinsic rejection of original EP64. Other missing exact index refs include ep62 settlement. All exact found/missing refs in G1.result.json. No fabricated adopted/metadata/calendar and no bypass to ok:true.',
   'brief_checker_context':'NOT_PROVEN; neither real EP64 build/check/context nor same-week full two-phase build/check/context completed.'},
  {'id':'GAP_PRIOR_DEBT_PRODUCER','detail':g2['prior_debt'],
   'qualification':'Consumer has real production caller at build-cowork-brief.mjs:2147, but forecast.previous_review_ref lacks a supplied canonical producer. Bounded literal production search found only reader. Not signed wired/Done; manual source remains contextual only, no actual/owner PASS.'},
  {'id':'GAP_DIRECT_SUITES','detail':'ajv missing from this worktree module resolution; no install/network/source change. Author suite initial sandbox EACCES. Kept once-only raw argv/stdout/stderr/exit, no rerun.'},
  {'id':'GAP_C03_AND_CONTEXTREFS','detail':'Builder suite could not load; preserved C03 source and all context refs, but no runtime regression pass signed. No sealed C03 probe rerun.'},
  {'id':'GAP_NATIVE_W08','detail':'No native ep67 or true W08 adopted result provided; only synthetic registry additions in /tmp. Native 8035-byte registry remains exact b8d019b3214b32d8739e1607db63b7ab8ef3bb1c905b6c3055b8daf6b167078d.'},
 ],
 'graph':{'project':'jcv-podcast-temp-review','generation':'2026-10-07T03:37:38Z','coverage':'tools excluded/not_tracked; exact reads and bounded production rg fallback; no graph absence claims'},
 'next_action':'Root may dispatch at most one targeted fix for R1/R2 (and R3 identity mismatch if desired), preserve exact originals. This reviewer makes no source fixes or further dispatch. Remaining missing authority/glue must remain named GAP.',
 'not_signed':['formal/native/live acceptance','full system completion','owner content/trades PASS','EP64 settlement','EP65 actual transcript','full CI','C03 runtime regression'],
}
report['evidence']=[{'path':str(p.relative_to(root)),'bytes':p.stat().st_size,'sha256':sha(p)} for p in sorted(e.iterdir()) if p.is_file()]
(e.parent/'C05-C06-pi-review.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print('REJECT; original modified/missing',len(changed),'concurrent additions',len(added),'evidence files',len(report['evidence']))

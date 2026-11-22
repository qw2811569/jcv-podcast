import pathlib,json,hashlib,subprocess,gzip,re
O=pathlib.Path(__file__).parent;R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R3');C=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024');A=C/'podcast/review/system-completion-2026-10-24/C04-C05-R3'
def pin(f):
 b=f.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def save(n,d): (O/n).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def events(f):return [(i,json.loads(l))for i,l in enumerate(f.read_text().splitlines(),1)if l.startswith('{')]
reference=json.loads((R/'reference/r2-pi/case-results.json').read_text());expected={r['name']:r for r in reference['cases']};rows=[]
for stream in ['matrix','normal','consumers']:
 for line,d in events(O/(stream+'.stdout')):
  if 'name'in d and d.get('status')in ['PASS','FAIL']:
   assert d['name']in expected and d['status']=='PASS'
   rows.append({'name':d['name'],'status':d['status'],'reference_status':expected[d['name']]['status'],'raw':stream+'.stdout','line':line})
assert len(rows)==len({r['name']for r in rows})==54 and set(expected)=={r['name']for r in rows}
extra=[]
for stream in ['positive-boundaries-complete-fixture','friday-compatibility']:
 for line,d in events(O/(stream+'.stdout')):
  if 'name'in d and d.get('status')in ['PASS','FAIL']:extra.append({'name':d['name'],'status':d['status'],'raw':stream+'.stdout','line':line})
assert len(extra)==5 and sum(r['status']=='FAIL'for r in extra)==2
save('case-results.json',{'original_logical_distinct_cases':54,'original_final_pass':54,'original_final_fail':0,'original_49_pass_preserved':True,'original_five_red_to_green':[r['name']for r in rows if r['reference_status']=='FAIL'],'counting':'Exact name-set equality with immutable R2 case-results, each physical stream row once; no suite totals added. Extra cases separate; setup failures are not product cases.','cases':rows,'supplemental_distinct_cases':5,'supplemental_pass':3,'supplemental_assertion_red':2,'supplemental_cases':extra,'all_distinct_cases':59,'all_pass':57,'all_assertion_red':2,'failed_setup_attempts_retained':[{'raw':'positive-boundaries.stdout','case':r,'classification':'duplicate preclose + unnecessary late-start fixture; did not reach tested boundary'}for r in ['B2-initial-documents-bound-then-byte-drift-rejected-real-consumers','B2-late-documents-full-context-and-rebuilt-inputs-unchanged']]})
# Read and validate every author-manifest file and every invocation stream.
am=json.loads((A/'evidence-manifest.json').read_text());assert all(pin(A/r['path'])=={k:r[k]for k in ['bytes','sha256']}for r in am['files'])
author=[]
for f in sorted((A/'raw').glob('*.invocation.json')):
 d=json.loads(f.read_text());base=f.name.removesuffix('.invocation.json')
 for suffix in ['stdout','stderr']:
  assert pin(A/'raw'/(base+'.'+suffix))=={k:d[suffix][k]for k in ['bytes','sha256']}
 assert int((A/'raw'/(base+'.exit')).read_text())==d['exit']
 author.append({'invocation':str(f.relative_to(A)),'node':d['node'],'exit':d['exit'],'streams_exact':True})
c08=json.loads((C/'podcast/review/system-completion-2026-10-24/C08-pi-review/final-root-15-pins.json').read_text())
assert all(pin(C/r['path'])=={k:r[k]for k in ['bytes','sha256']}for r in c08['checks'])
production_c08=[r for r in c08['checks']if r['path'].startswith('podcast/tools/')];assert len(production_c08)==6
tap=gzip.decompress((R/'controller-focused.stdout.gz').read_bytes()).decode()
names=[l for l in tap.splitlines()if re.search(r'IMAP|imap|snapshot|freeze|prior.?debt|method',l)]
base='622f12fde5efd17ece9382f143ab07502617f9fb'
def git(*args):return subprocess.check_output(['git','--no-optional-locks','-C',str(C),*args]).decode()
diff=git('diff',base,'HEAD','--','podcast/tools/build-cowork-brief.mjs','podcast/tools/check-cowork-brief.mjs','podcast/tools/lib/podcast-author-context.mjs')
removed=[l for l in diff.splitlines()if l.startswith('-')and not l.startswith('---')]
save('current-consumer-port.json',{'accepted_base':base,'c08_six_source_test_pins_exact':production_c08,'c08_all_15_accepted_reference_and_source_pins_exact':True,'author_manifest_all_files_exact':len(am['files']),'author_invocations':author,'author_node22_not_pi_node24_evidence':True,'current_consumer_removed_lines':removed,'review':'Only documents helper signature/call are replaced; every pre-existing C06/method/IMAP line in builder/checker/context otherwise retained, with new event receipt/context fields additive. Whole accepted-root delta is restricted to the 10 allowlist paths plus this R3 evidence.','controller_current_layer_test_names':names,'controller_union_not_rerun':True,'no_claim_of_live_IMAP_C08_native_or_full_C06_acceptance':True})
save('execution-ledger.json',{'cwd':str(C),'node':'/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node','verification_commands':[{'argv':['python3',str(O/'audit.py'),'before'],'exit':0,'output':'before.json; console output in tool transcript'},{'argv':['python3',str(O/'prepare-witness.py')],'exit':0,'output':'witness-diffs.json'},{'argv':['python3',str(O/'prepare-boundary-retry.py')],'exit':0,'output':'positive-boundaries-fixture-diff.json'},{'argv':['python3',str(O/'controller-audit.py')],'exit':int((O/'controller-audit.exit').read_text()),'stdout':'controller-audit.stdout','stderr':'controller-audit.stderr'}], 'test_and_dependency_actual_argv_env_streams_exit':[f.name for f in sorted(O.glob('*.invocation.json'))],'failed_read_attempts':[{'command':'initial grouped git diff / snippets / review-candidate / author after-normal invocation exploration','exit':1,'caveat':'pre-compaction tool output truncated; not a successful verification receipt, no recreated raw or invented exact argv'},{'argv':['cat',str(R/'report.md'),str(R/'summary.json')],'exit':1,'reason':'Reports are sealed in candidate evidence, not controller directory; subsequently read real candidate copies','raw_location':'tool transcript only'}],'read_only_exploration':'Other pwd/hostname/shared-context check, cat/sed/rg/git diff/show/ls/head/wc/du commands are in tool transcript; they are not test invocations and truncated output is not asserted complete. No unavailable initial raw has been fabricated.','historical_negative_evidence':'Old R1/R2 and B7 failed setup streams retained at original paths/reference; no writes outside this own output root. No rerun or repair of old failures.'})
print(json.dumps({'original_cases':len(rows),'original_pass':54,'supplemental_cases':5,'supplemental_pass':3,'supplemental_red':2,'author_manifest_files_exact':len(am['files']),'C08_all15_exact':True},indent=2))

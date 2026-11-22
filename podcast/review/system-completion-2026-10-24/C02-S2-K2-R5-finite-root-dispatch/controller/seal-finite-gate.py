from pathlib import Path
import hashlib,json,subprocess,datetime,re
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');B=ROOT/'podcast/review/system-completion-2026-10-24';O=Path(__file__).resolve().parent;WT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024');A=O/'native-author-originals'
def sha(d):return hashlib.sha256(d).hexdigest()
def dump(n,v):(O/n).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
s=json.loads((O/'candidate-recovery.json').read_text());release=json.loads((B/'C02-S2-K2-R5-finite-work-order/root-seed-release.json').read_text());now=datetime.datetime.now(datetime.timezone.utc).isoformat()
assert s['candidate_tree']=='ce8e4a5414be2a2c4ee09c04dea80efa8202c913'
helper='podcast/tools/lib/calendar-source-binding.mjs';diff=subprocess.check_output(['git','diff','--cached','--',helper],cwd=WT,text=True);hunks=re.findall(r'^@@ .*?@@(.*)$',diff,re.M);assert len(hunks)==2 and any('withLock' in x or 'writeCreate' in x for x in hunks) and any('fresh' in x for x in hunks)
# Exact unchanged spans outside permitted two functions (three source hunks).
old=subprocess.check_output(['git','show','HEAD:'+helper],cwd=WT);new=(WT/helper).read_bytes()
def spans(raw):
 text=raw.decode();a=text.index('function withLock(');z=text.index('function validateRequest(',a);q=text.index('function refForExisting(');end=text.index('\n\nexport function readCalendarSourceBinding',q);return [text[:a],text[z:q],text[end:]]
assert spans(old)==spans(new)
pre=json.loads((A/'pre-run-pins.json').read_text());post=json.loads((A/'post-run-pins.json').read_text());assert pre['files']==post['files'] and len(pre['files'])==5
for x in pre['files']:
 raw=(WT/x['path']).read_bytes();assert len(raw)==x['bytes'] and sha(raw)==x['sha256'];assert subprocess.check_output(['git','rev-parse',':'+x['path']],cwd=WT,text=True).strip()==x['git_blob']
manifest=json.loads((A/'manifest.json').read_text());prefix='podcast/review/system-completion-2026-10-24/C02-S2-K2-R5-finite-source/'
for x in manifest['files']:
 raw=(A/x['path'][len(prefix):]).read_bytes();assert len(raw)==x['bytes'] and sha(raw)==x['sha256']
raw=(A/'focused5.raw.stdout').read_text();assert '# tests 45' in raw and '# pass 45' in raw and '# fail 0' in raw;assert (A/'focused5.exit').read_text().strip()=='0'
expected=json.loads((B/'C02-S2-K2-finite-tests-work-order/case-census.json').read_text())['cases'];app=json.loads((B/'C02-S2-K2-R5-finite-work-order/case-appendix.json').read_text())['cases'];ids=[x['finiteID'] for x in expected+app];c=json.loads((A/'case-census.json').read_text());assert c['finiteIDs']==ids and len(ids)==92
findings=[dict(id='P01',type='INCOMPLETE_FINITE_PROOF_NOT_PRODUCT_RED',finding='Author case-census contains only the correct 92 names; no per-ID mutation, entry, actual guard/cause/callback/setup/runtime/normal truth refs. ID list does not execute obligations.'),dict(id='P02',type='INCOMPLETE_FINITE_IMPLEMENTATION',finding='Native product delta is helper plus three new fence subtests only. Unit/integration/fixture remain R3 bytes. Existing tests cover some behavior but do not implement full89 obligations. Inherited N5 mutates only B, not synchronized request/B/intent; O16-A duplicate TWSE+TPEx drift and O16-E true previous-ref are absent. Five refs across four fresh entries, parentPQ, isolated chronology, partial/PIN matrix and normal seven-artifact actual receipts not fully delivered.'),dict(id='P03',type='AUTHOR_METADATA_OVERCLAIM',finding='REPORT and manifest describe PASS with92finite; actual TAP45/45 is genuine but is not92fixed obligations. Preserve original claims and raw; do not edit them or claim source acceptance.')]
gate=dict(schema='c02-k2-r5-finite-controller-gate/v1',at=now,verdict='REJECT_INCOMPLETE_FINITE_PROOF',source_static_status='SOURCE_STATIC_COMPLETE_PENDING_TEST',source_accepted=False,not_Pi_verdict=True,task=s['task'],candidate_tree=s['candidate_tree'],helper_only_three_hunks=True,outside_permitted_functions_exact=True,executed_helper_four_tests_before_after_exact=True,author_manifest_entries_exact=len(manifest['files']),author_runtime='v22.22.2',author_actual_focused5=dict(tests=45,passed=45,failed=0,exit=0),three_direct_cases_present_and_passed_by_author=['LOCK-parent-regularfile','LOCK-metadata-writefail','MISSING-owned-cause'],listed_finiteIDs=92,complete_finite92_execution=False,findings=findings,controller_tests=0,controller_focused5_started=False,readonly_and94protected_exact=True,controller_source_authorship=False)
dump('finite-proof-gate.json',gate)
rows=[]
for x in release['source_pins']:
 d=(WT/x['path']).read_bytes();oid=subprocess.check_output(['git','rev-parse',':'+x['path']],cwd=WT,text=True).strip()
 if x['role']=='READONLY':assert len(d)==x['bytes'] and sha(d)==x['sha256'] and oid==x['git_blob']
 rows.append(dict(path=x['path'],bytes=len(d),sha256=sha(d),git_blob=oid,role=x['role']))
dump('final-source-test-pins.json',dict(status='UNACCEPTED_R5_NATIVE_SOURCE_STATIC_COMPLETE_PENDING_FINITE_TEST',seed='f562c00759fd76673335ef9f719e2a489a7f0d3e',candidate_tree=s['candidate_tree'],source_and_test_pins=rows,executed_five_pins=pre['files']))
prior=json.loads((B/'C02-S2-K2-R1-normal-root-dispatch/controller/static-notify-gate.json').read_text());assert sha((WT/'podcast/tools/prepare-research-mainline-calendar.mjs').read_bytes())==prior['source_sha256'];dump('static-notify-gate.json',{**prior,'schema':'c02-k2-r5-static-notify-gate/v1','at':now,'exact_same_as_R1_entire_file':True,'Node24_focused5_started':False})
assert subprocess.check_output(['git','write-tree'],cwd=WT,text=True).strip()==s['candidate_tree'];assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=WT,text=True).strip()=='f562c00759fd76673335ef9f719e2a489a7f0d3e'
print(json.dumps(dict(verdict=gate['verdict'],source=gate['source_static_status'],author_actual45PASS=True,executed5pins_exact=True,controller_tests=0)))

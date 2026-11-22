from pathlib import Path
import json,hashlib,datetime,subprocess
root=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');b=root/'podcast/review/system-completion-2026-10-24';o=Path(__file__).resolve().parent;wt=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
def sha(x):return hashlib.sha256(x).hexdigest()
def dump(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
now=datetime.datetime.now(datetime.timezone.utc).isoformat()
dump(o/'completeness-controller-setup-negative.json',dict(kind='CONTROLLER_METADATA_PYTHON_SYNTAX_ERROR',error="SyntaxError: closing parenthesis '}' does not match opening parenthesis '('",product_or_tests_executed=0,mutation=0,not_product_RED=True,correction='Fix only metadata script bracket; pin/source/assertion rules unchanged'))
prepare=(wt/'podcast/tools/prepare-research-mainline-calendar.mjs').read_bytes();prior=json.loads((b/'C02-S2-K2-R1-normal-root-dispatch/controller/static-notify-gate.json').read_text());assert sha(prepare)==prior['source_sha256']
gate={**prior,'schema':'c02-k2-r2-static-notify-gate/v1','at':now,'exact_same_as_R1_entire_file':True,'prior_gate_sha256':sha((b/'C02-S2-K2-R1-normal-root-dispatch/controller/static-notify-gate.json').read_bytes()),'Node24_focused5_started':False};dump(o/'static-notify-gate.json',gate)
m=json.loads((o/'native-author-originals/evidence-manifest.json').read_text())
for x in m['files']:
 d=(o/'native-author-originals'/x['path']).read_bytes();assert len(d)==x['bytes'] and sha(d)==x['sha256']
helper=(wt/'podcast/tools/lib/calendar-source-binding.mjs').read_text();lines=helper.splitlines()
def where(text):return next(i for i,l in enumerate(lines,1) if text in l)
facts=[]
facts.append(dict(id='SC01',verdict='INCOMPLETE_STATIC_SOURCE_PROOF',path='podcast/tools/lib/calendar-source-binding.mjs',line=where('const handle=deepFreeze'),finding='Reader handle and private provenance do not carry validated G, parsed annual view, B or effective P/Q. Leaf passes the same handle to effect. No other export exposes these validated values. API contract prose cannot supply V the actual verified data.',actual_handle_keys=['profile','binding_ref','view_generation','applied_exceptions'],actual_provenance_keys=['root','bindingRef','episode']))
facts.append(dict(id='SC02',verdict='INCOMPLETE_STATIC_SOURCE_PROOF',path='podcast/tools/lib/calendar-source-binding.mjs',line=where('required range must cover'),finding='validateRequest still hardcodes 2026-11-02..06 coverage instead of caller range union subset B range subset G scope required in the sealed contract.'))
facts.append(dict(id='SC03',verdict='MISSING_FINITE_EVIDENCE_NOT_DYNAMIC_RED',path='podcast/tools/lib/calendar-source-binding.test.mjs',finding='N5 changes binding policy only, leaving request policy v3, so binding/request linkage rejects before effective lineage. Original Pi N5 updates both with correct triples. This green assertion does not replace that original negative crossing.'))
facts.append(dict(id='SC04',verdict='MISSING_FINITE_EVIDENCE_NOT_DYNAMIC_RED',finding='No actual five refs individually missing/drift, isolated offset-equivalent microsecond boundary, parent-policy/authority drift, unrelated-registry history, real BUSY then foreign mutation retry rejection, all required aux negatives or real saved artifact census case table. Existing text-drift test is still named one-microsecond cutoff without that mutation. Author 39 PASS is component output only.'))
proof=dict(schema='c02-k2-r2-controller-source-completeness/v1',at=now,verdict='REJECT_INCOMPLETE_STATIC',source_accepted=False,findings=facts,author_manifest_all9_exact=True,author_runtime='v22.22.2',author_reported_focused5={'tests':39,'pass':39,'fail':0},controller_Node24_focused5_started=False,controller_dynamic_tests=0,static_notify_gate='PASS_ENTIRE_PREPARE_EXACT_R1',controller_source_authorship=False,new_Cloud_submitted=False,task='task_e_6adc577f7388832389244c8458fb9cb3',candidate_tree='6a122fe8b57f4ffdaa8d375e627e6b62b3efe0e6')
dump(o/'source-completeness-gate.json',proof)
rels=['podcast/tools/lib/calendar-source-binding.mjs','podcast/tools/lib/calendar-source-binding.test.mjs','podcast/tools/calendar-source-binding.integration.test.mjs','podcast/tools/calendar-source-binding-fence.integration.test.mjs','podcast/tools/testlib/calendar-source-binding-fixture.mjs','podcast/tools/prepare-research-mainline-calendar.mjs'];rows=[]
for p in rels:
 d=(wt/p).read_bytes();blob=subprocess.check_output(['git','rev-parse',':'+p],cwd=wt,text=True).strip();rows.append(dict(path=p,bytes=len(d),sha256=sha(d),git_blob=blob))
dump(o/'combined-source-pins.json',dict(status='UNACCEPTED_R1_PLUS_R2_NATIVE_PROGRESS',base='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458',seed='5ec97fa61caf7bc8279687403f26100913c09b8c',candidate_tree=proof['candidate_tree'],files=rows))
print(json.dumps({'static_gate':proof['verdict'],'findings':len(facts),'combined_source_files':len(rows),'author_manifest_entries_exact':len(m['files']),'focused5_started':False}))

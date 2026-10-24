#!/usr/bin/env python3
"""Seal Cloud originals and exact one-callback delta; never author source."""
from pathlib import Path
import hashlib,json,re,subprocess,datetime
r=Path(__file__).resolve().parents[4];o=Path(__file__).resolve().parent
v=json.loads((o/'controller-native-verification.json').read_text());refs=json.loads((o/'reference-pins.json').read_text());base=refs['acceptedBase']
paths=[x['path'] for x in refs['source']];test='podcast/tools/check-card-source-alignment.test.mjs'
assert len(paths)==4 and not (o/'source-seal.json').exists()
sha=lambda b:hashlib.sha256(b).hexdigest()
seed=v['seed_head'];prior=subprocess.check_output(['git','show',seed+':'+test],cwd=r);current=(r/test).read_bytes()
start=b"test('ordinary verify\xef\xbc\x9aunsupported palette \xe7\xb6\x93 Pillow \xe4\xb8\x8d\xe5\xbe\x97\xe5\x8f\x96\xe5\xbe\x97\xe6\x96\xb0\xe8\xb7\xa8 method \xe6\xac\x8a\xe9\x99\x90', (t) => {"
nextcase=b"\ntest('ordinary verify\xef\xbc\x9amalformed palette tRNS is terminal and receipt remains byte exact'"
a=prior.index(start);b=prior.index(nextcase,a);c=current.index(start);d=current.index(nextcase,c)
assert prior[:a]==current[:c] and prior[b:]==current[d:],'outside owned callback drift'
assert prior[a:b]!=current[c:d],'empty callback delta'
source=[]
for x in refs['source']:
 p=r/x['path'];blob=p.read_bytes()
 if x['path']!=test:assert sha(blob)==x['sha256'] and len(blob)==x['bytes'],'protected source drift'
 source.append({'path':x['path'],'bytes':len(blob),'sha256':sha(blob),'git_blob':subprocess.check_output(['git','hash-object',str(p)],cwd=r,text=True).strip()})
raw=(o/'native-full.diff').read_bytes();parts=re.split(rb'(?=^diff --git )',raw,flags=re.M);repair=b''.join(x for x in parts if x.startswith(b'diff --git a/podcast/tools/'));assert len(re.findall(rb'^diff --git ',repair,re.M))==1
(o/'native-test-only.diff').write_bytes(repair)
whole=subprocess.check_output(['git','diff','--no-ext-diff','--no-textconv','--full-index',base,'--',*paths],cwd=r);assert len(re.findall(rb'^diff --git ',whole,re.M))==4;(o/'source-only.diff').write_bytes(whole)
author=[x for x in v['paths'] if '/author/' in x['path']]
for x in author:assert sha((r/x['path']).read_bytes())==x['sha256']
def record(n):
 p=o/n;data=p.read_bytes();return {'path':n,'bytes':len(data),'sha256':sha(data)}
seal={'schema':'c11-r4-cloud-candidate-source-seal/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'state':'FROZEN_PENDING_CONTROLLER_AND_PI','candidate_root':str(r),'accepted_base':base,'seed':seed,'seed_source_status':'UNACCEPTED_R3_REJECTED_T1_STARTINGPOINT','task_id':v['task_id'],'source_authored_locally':False,'native_before_after_blobs_exact':v['all_native_before_after_blobs_exact'],'source':source,'threeProtectedSourcesExact':True,'testOutsideCallbackByteExact':True,'callbackBeforeSha256':sha(prior[a:b]),'callbackAfterSha256':sha(current[c:d]),'outsidePrefixSha256':sha(prior[:a]),'outsideSuffixSha256':sha(prior[b:]),'author_originals':author,'author_total_bytes':sum(x['bytes'] for x in author),'diffs':{'native_full':record('native-full.diff'),'native_test_only_vs_unaccepted_seed':record('native-test-only.diff'),'complete_four_path_vs_accepted_base':record('source-only.diff')},'pi_thread':'5100e09c-1137-4974-871a-387a868e7cc5','future_done_only':'SOURCE_PIXEL_DECODER_ACCEPTED','formal':False}
(o/'source-seal.json').write_text(json.dumps(seal,indent=2)+'\n')
# Diagnostic module: no registered original test execution, same source helper bodies/assertions.
s=current.decode();assert s.count("import test from 'node:test'")==1
s=s.replace("import test from 'node:test'","const test = () => {}")
s=s.replace('import.meta.dirname',json.dumps(str(r/'podcast/tools')))
exports=['makeScopeExtensionFixture','addScopeDir','writeStrictDeliverables','FIRST_SCOPE_ROLE','writeScopeReview','commitReceiptOracle','makeFixture','makeRealPng','writeScopeCards','installRendererApprovalGates']
s+='\nexport { '+', '.join(exports)+' }\n';(o/'candidate-test-helpers.diagnostic.mjs').write_text(s)
(o/'controller-helper-extraction.json').write_text(json.dumps({'source':test,'sourceSha256':sha(current),'diagnosticSha256':sha(s.encode()),'transforms':['test registration no-op','import.meta.dirname fixed exact candidate tools','export existing helpers'],'originalAssertionsChanged':False,'registeredOriginalTestsRun':0},indent=2)+'\n')
print(json.dumps({'state':seal['state'],'sourcePins':source,'authorBytes':seal['author_total_bytes'],'testOutsideCallbackByteExact':True}))

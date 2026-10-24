#!/usr/bin/env python3
"""One fresh run of original 13 observations and four positives, without a full-suite repeat."""
import subprocess,json,hashlib,datetime
from pathlib import Path
O=Path(__file__).resolve().parent;R=O.parents[3]
assert (O/'source-seal.json').exists()
assert not (O/'controller-observations-run.json').exists(),'one run only; preserve every result'
node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
rows=[]
for name in ['controller-regression','controller-supported-corrected','controller-legacy-corrected']:
 assert not (O/(name+'.json')).exists(),'run already recorded'
 start=datetime.datetime.now(datetime.timezone.utc).isoformat()
 with (O/(name+'.stdout')).open('xb') as so,(O/(name+'.stderr')).open('xb') as se:
  p=subprocess.run([node,str(O/(name+'.mjs'))],cwd=R,stdout=so,stderr=se)
 rec={'name':name,'startedAt':start,'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'argv':[node,str(O/(name+'.mjs'))],'cwd':str(R),'exit':p.returncode,'stdoutSha256':hashlib.sha256((O/(name+'.stdout')).read_bytes()).hexdigest(),'stderrSha256':hashlib.sha256((O/(name+'.stderr')).read_bytes()).hexdigest()}
 (O/(name+'.json')).write_text(json.dumps(rec,indent=2)+'\n');rows.append(rec)
 print(json.dumps(rec),flush=True)
summary={'runs':rows,'fullSuiteRepeated':False,'syntheticFixtures':True,'syntheticReviewMarkersOnly':True,'formal':False,'sourceModified':False}
(O/'controller-observations-run.json').write_text(json.dumps(summary,indent=2)+'\n')
if any(x['exit']!=0 for x in rows):raise SystemExit(1)
r=json.loads((O/'diagnostic-results.json').read_text());s=json.loads((O/'controller-supported-corrected-fixture/controller-cli-oracles.json').read_text());l=json.loads((O/'controller-legacy-corrected-fixture/controller-legacy-positive-results.json').read_text())
assert len(r['rows'])==13 and sum(x['kind']=='direct-helper' for x in r['rows'])==2 and sum(x['kind']=='real-cli' for x in r['rows'])==11
assert all(x['harnessChecksPassed'] for x in r['rows']) and r['protectedInputsUnchanged']
assert s['cases']==2 and s['passed']==2 and all(x['pass'] for x in s['rows'])
assert len(l['rows'])==2 and all(x['harnessChecksPassed'] for x in l['rows']) and l['protectedInputsUnchanged']
(O/'controller-observations-final.json').write_text(json.dumps({'observations13':{'helperClassifications':2,'finalConsumerCalls':11,'allExpectationsMet':True,'receiptByteExact':all(x.get('receiptByteExact',True) for x in r['rows'])},'positiveConsumers4':{'supportedLegacyToPortable':2,'validUnsupportedSameMethod':2,'allExit0':True},'uniqueCoverageNotSummed':True,'synthetic':True,'formal':False},indent=2)+'\n')

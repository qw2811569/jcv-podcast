#!/usr/bin/env python3
from pathlib import Path
import json,re,hashlib,subprocess,runpy,types
ROOT=Path.cwd();OUT=ROOT/'podcast/review/system-completion-2026-10-24/C14-CI/closure-followup'
run=json.loads((OUT/'controller-verify/friday.json').read_text());text=(OUT/'controller-verify/friday.stdout').read_text()
summary={k:int(v) for k,v in re.findall(r'^ℹ (tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$',text,re.M)}
assert len(re.findall(r'^ℹ tests ',text,re.M))==1
kernel=json.loads((OUT/'controller-verify/native-node-completion-before-wrapper-resume.json').read_text())
assert kernel['decodedNativeExitCode']==run['exit']==1 and kernel['footer']['fail']==summary['fail']==1
assert hashlib.sha256((OUT/'controller-verify/friday.stdout').read_bytes()).hexdigest()==run['stdoutSha256']==kernel['rawStdoutSha256']
def name(v):return re.sub(r' \([^\n()]*ms\)$','',re.sub(r'^\s*[✔✖]\s*','',v))
passes={name(l) for l in text.splitlines() if re.match(r'^\s*✔ ',l)}
failures={name(l) for l in text.splitlines() if re.match(r'^\s*✖ ',l) and not l.startswith('✖ failing tests:')}
old=json.loads((OUT/'30-native-cases.json').read_text())['cases'];mapped=[]
for row in old:
 n=name(row['name']);mapped.append({'original':row,'normalizedName':n,'executedAndPassed':n in passes,'stillFailed':n in failures,'rootCauseSame':False if n in failures else None})
assert len(mapped)==30 and all(r['executedAndPassed'] or r['stillFailed'] for r in mapped)
base=json.loads((OUT/'controller-baseline.json').read_text());assert all(hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==r['sha256'] for p,r in base['protected'].items())
pins=json.loads((OUT/'review-package/source-pins12.json').read_text());assert len(pins['sources'])==12 and all(hashlib.sha256((ROOT/r['path']).read_bytes()).hexdigest()==r['candidateSha256'] for r in pins['sources'])
assert subprocess.check_output(['git','diff','--name-only'],text=True).strip()==''
ns=runpy.run_path(str(ROOT/'scripts/friday-operator/native_trust.py'));jobs=ns['_workflow_jobs']((ROOT/'.github/workflows/podcast-ci.yml').read_bytes(),types.SimpleNamespace(Refused=RuntimeError));fastsha=hashlib.sha256((jobs['fast']['body'].rstrip()+'\n').encode()).hexdigest();assert fastsha==ns['M1_FAST_SHA256']
r={'schema':'c14-controller-readback/v2','sourceHead':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'summary':summary,'nodeVersion':'v24.13.1','nativeNodeExit':run['exit'],'nativeStdoutSha256':run['stdoutSha256'],'originalThirtyCases':mapped,'originalThirtyPassed':sum(x['executedAndPassed'] for x in mapped),'originalThirtyStillFailedDifferentBranch':sum(x['stillFailed'] for x in mapped),'observedFailureNames':sorted(failures),'protected14Unchanged':True,'sourcePins12UnchangedAfterRun':True,'M1FastNormalizedSha256':fastsha,'requiredJobs':sorted(ns['REQUIRED_JOBS']),'nativeRequiredCI':'NOT_RUN; root exact-H required jobs pending','fullSuiteAccepted':False,'sourceReviewPending':True,'formal':False,'rootAdopted':False}
(OUT/'controller-readback.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print(json.dumps({k:v for k,v in r.items() if k!='originalThirtyCases'},ensure_ascii=False))

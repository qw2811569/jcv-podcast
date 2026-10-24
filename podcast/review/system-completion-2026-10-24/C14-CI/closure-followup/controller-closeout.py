#!/usr/bin/env python3
from pathlib import Path
import json,re,hashlib,subprocess,runpy,types
ROOT=Path.cwd();OUT=ROOT/'podcast/review/system-completion-2026-10-24/C14-CI/closure-followup'
run=json.loads((OUT/'controller-verify/friday.json').read_text());text=(OUT/'controller-verify/friday.stdout').read_text()
summary={key:int(value) for key,value in re.findall(r'^ℹ (tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$',text,re.M)}
assert len(re.findall(r'^ℹ tests ',text,re.M))==1
assert run['exit']==0 and summary['fail']==summary['skipped']==summary['cancelled']==summary['todo']==0 and summary['tests']==summary['pass'],summary
def case_name(value):
 value=re.sub(r'^\s*[✔✖]\s*','',value)
 return re.sub(r' \([^\n()]*ms\)$','',value)
passes=[case_name(line) for line in text.splitlines() if re.match(r'^\s*✔ ',line)]
old=json.loads((OUT/'30-native-cases.json').read_text())['cases'];mapped=[{'original':row,'passName':case_name(row['name']),'executedAndPassed':case_name(row['name']) in passes} for row in old]
assert len(mapped)==30 and all(row['executedAndPassed'] for row in mapped)
base=json.loads((OUT/'controller-baseline.json').read_text());assert all(hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==row['sha256'] for p,row in base['protected'].items())
source=json.loads((OUT/'controller-source-seal.json').read_text())['changedSources'];assert all(hashlib.sha256((ROOT/row['path']).read_bytes()).hexdigest()==row['sha256'] for row in source)
assert subprocess.check_output(['git','diff','--name-only'],text=True).strip()==''
ns=runpy.run_path(str(ROOT/'scripts/friday-operator/native_trust.py'));jobs=ns['_workflow_jobs']((ROOT/'.github/workflows/podcast-ci.yml').read_bytes(),types.SimpleNamespace(Refused=RuntimeError));fastsha=hashlib.sha256((jobs['fast']['body'].rstrip()+'\n').encode()).hexdigest();assert fastsha==ns['M1_FAST_SHA256']
result={'schema':'c14-controller-closeout/v1','sourceHead':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'summary':summary,'nodeVersion':'v24.13.1','nativeNodeExit':run['exit'],'nativeStdoutSha256':run['stdoutSha256'],'originalThirtyCases':mapped,'allThirtyExecutedPassed':True,'protected14Unchanged':True,'sourcePinsUnchangedAfterRun':True,'M1FastNormalizedSha256':fastsha,'requiredJobs':sorted(ns['REQUIRED_JOBS']),'nativeRequiredCI':'NOT_RUN; root exact-H required jobs pending','formal':False,'rootAdopted':False}
(OUT/'controller-acceptance.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps({key:value for key,value in result.items() if key!='originalThirtyCases'},ensure_ascii=False))

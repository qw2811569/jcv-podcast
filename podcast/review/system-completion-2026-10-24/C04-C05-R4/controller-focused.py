#!/usr/bin/env python3
"""One native-source focused invocation; no product mutations or assertions changed."""
from pathlib import Path
import gzip, hashlib, json, os, re, subprocess, sys, time
OUT=Path(__file__).resolve().parent
candidate=Path(sys.argv[1]).resolve()
record=OUT/'controller-focused.json'
if record.exists(): raise SystemExit('EXISTING_FOCUSED_RECEIPT_PRESERVED')
node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
tests=['podcast/tools/event-runtime-scope.test.mjs','podcast/tools/prepare-cowork-materials.test.mjs','podcast/tools/build-cowork-brief.test.mjs','podcast/tools/lib/event-runtime-context.test.mjs','podcast/tools/check-cowork-brief.test.mjs','podcast/tools/prepare-prior-debt.test.mjs','podcast/tools/lib/prior-debt-context.test.mjs','podcast/tools/run-cowork-handoff.test.mjs','podcast/tools/lib/friday-fixed-units.test.mjs','podcast/tools/run-podcast-delivery-job.test.mjs']
source=['podcast/tools/lib/event-runtime-scope.mjs','podcast/tools/prepare-cowork-materials.mjs','podcast/tools/build-cowork-brief.mjs','podcast/tools/check-cowork-brief.mjs','podcast/tools/lib/podcast-author-context.mjs']
def pin(file):
 b=file.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
files=source+tests+['package.json','package-lock.json']
before={p:pin(candidate/p) for p in files}
argv=[node,'--import',str(OUT/'dependencies.mjs'),'--test',*tests]
env=os.environ.copy();env['NODE_OPTIONS']='--import='+str(OUT/'dependencies.mjs');env['PATH']=str(Path(node).parent)+':'+env.get('PATH','')
start=time.time()
try:
 proc=subprocess.run(argv,cwd=candidate,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=900)
 stdout,stderr,code=proc.stdout,proc.stderr,proc.returncode
except subprocess.TimeoutExpired as e: stdout,stderr,code=e.stdout or b'',e.stderr or b'',124
streams={}
for name,data in [('stdout',stdout),('stderr',stderr)]:
 filename='controller-focused.'+name+'.gz';(OUT/filename).write_bytes(gzip.compress(data,mtime=0));streams[name]={'artifact':filename,'raw_bytes':len(data),'raw_sha256':hashlib.sha256(data).hexdigest(),'compression':'gzip lossless; gzip -dc '+filename}
counts={}
for k in ['tests','pass','fail','cancelled','skipped','todo']:
 matches=re.findall(r'^(?:#|ℹ) '+k+r' (\d+)\s*$',stdout.decode(errors='replace'),re.M)
 counts[k]=int(matches[-1]) if matches else None
after={p:pin(candidate/p) for p in files}
value={'schema':'c04-c05-r4-controller-union-focused/v1','argv':argv,'cwd':str(candidate),'env':{'NODE_OPTIONS':env['NODE_OPTIONS'],'PATH':env['PATH']},'node':subprocess.check_output([node,'--version'],text=True).strip(),'invocations':1,'exit':code,'seconds':time.time()-start,'counts':counts,'streams':streams,'before':before,'after':after,'source_test_lock_unchanged':before==after,'boundary':'Deduplicated C04 5 file suite plus original C06 7 file suite, 10 files total; count is observed only, not sum of historical coverage. Native source candidate; no full CI or product acceptance claim.'}
record.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:value[k] for k in ['cwd','exit','seconds','counts','source_test_lock_unchanged']},ensure_ascii=False))
raise SystemExit(code)

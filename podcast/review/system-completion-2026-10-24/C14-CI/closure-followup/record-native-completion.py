#!/usr/bin/env python3
from pathlib import Path
import json,datetime,os,signal,re,hashlib
OUT=Path.cwd()/'podcast/review/system-completion-2026-10-24/C14-CI/closure-followup/controller-verify'
d=json.loads((OUT/'controller-watchdog-adjustment.json').read_text());node=d['nativeNode'];wrapper=d['wrapper']
def stat(pid):
 raw=(Path('/proc')/str(pid)/'stat').read_text();f=raw[raw.rfind(')')+2:].split();return raw,f
raw,f=stat(node['pid']);assert int(f[19])==node['startTicks'] and int(f[1])==wrapper['pid']
stdout=(OUT/'friday.stdout').read_bytes();text=stdout.decode();summary={k:int(v) for k,v in re.findall(r'^ℹ (tests|pass|fail|cancelled|skipped|todo) (\d+)$',text,re.M)}
if f[0]!='Z':
 print(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'RUNNING','nativePID':node['pid'],'nativeState':f[0],'footer':summary}));raise SystemExit(0)
wr,wf=stat(wrapper['pid']);assert int(wf[19])==wrapper['startTicks'] and wf[0]=='T'
kernel=int(f[49]);r={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'nativePID':node['pid'],'nativeStartTicks':int(f[19]),'nativeParentPID':int(f[1]),'nativeState':'Z','kernelExitStatusRaw':kernel,'decodedNativeExitCode':os.waitstatus_to_exitcode(kernel),'procStatRaw':raw,'wrapperPID':wrapper['pid'],'wrapperStartTicks':int(wf[19]),'wrapperStateBeforeResume':wf[0],'rawStdoutPath':str(OUT/'friday.stdout'),'rawStdoutBytes':len(stdout),'rawStdoutSha256':hashlib.sha256(stdout).hexdigest(),'rawStderrBytes':(OUT/'friday.stderr').stat().st_size,'footer':summary,'sameNativePIDUninterrupted':True,'nodeOrChromeSignals':[],'controllerBudgetCorrectionOnly':True}
(OUT/'native-node-completion-before-wrapper-resume.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');(OUT/'native-node-zombie.stat').write_text(raw)
os.kill(wrapper['pid'],signal.SIGCONT);r['wrapperResumeSignal']='SIGCONT after persisted kernel/byte receipts';(OUT/'native-node-completion-before-wrapper-resume.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print(json.dumps({k:v for k,v in r.items() if k!='procStatRaw'},ensure_ascii=False))

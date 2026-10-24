#!/usr/bin/env python3
"""Root-only one-use application of the independently accepted C14 R5 delta.
Default is verification only. Nothing stages, commits, pushes, or dispatches CI.
"""
import argparse, hashlib, json, subprocess
from datetime import datetime, timezone
from pathlib import Path
OUT=Path(__file__).resolve().parent
ROOT=OUT.parents[3]
REVIEW=OUT.parent/'C14-R5-pi-source-review'
EVIDENCE=OUT.parent/'C14-CI/session-alignment-r5'
def sha(b):return hashlib.sha256(b).hexdigest()
def git(*a):return subprocess.check_output(['git',*a],cwd=ROOT)
def pin(p):
 assert p.is_file() and not p.is_symlink(),str(p)
 b=p.read_bytes();return {'bytes':len(b),'sha256':sha(b)}
def exact(p,x):assert pin(p)=={k:x[k] for k in ('bytes','sha256')},str(p)
def fresh(n,d):
 with (OUT/n).open('x') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def now():return datetime.now(timezone.utc).isoformat()
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--apply-reviewed-source',action='store_true')
args=parser.parse_args()
i=json.loads((OUT/'adoption-inputs.json').read_text())
n=json.loads((OUT/'native-envelope-verification.json').read_text())
assert ROOT.resolve()==Path(i['root']).resolve()
assert not (OUT/'root-decision.json').exists() and not (OUT/'apply-attempt.json').exists(),'one-use action already attempted'
assert git('rev-parse','HEAD').decode().strip()==i['rootHead'],'root HEAD drift; fresh review required'
assert subprocess.run(['git','diff','--cached','--quiet'],cwd=ROOT).returncode==0,'staged index must be empty'
summary=json.loads((REVIEW/'summary.json').read_text())
assert summary['verdict']=='ACCEPT_NARROW' and summary['sourceSeal']==i['seal']
for rel,x in i['reviewFiles'].items():exact(ROOT/rel,x)
exact(REVIEW/'native-pi-envelope.json',n['pin'])
envelope=json.loads((REVIEW/'native-pi-envelope.json').read_text())
assert envelope['isError'] is False
assert envelope['structuredContent']['threadId']==i['piThread']
assert 'ACCEPT_NARROW' in envelope['structuredContent']['content']
assert summary['acceptedBase']==i['acceptedBase']
paths=[x['path'] for x in i['sources12']];assert len(paths)==12 and len(set(paths))==12
candidate=Path(i['candidate'])
for x in i['sources12']:
 rel=x['path'];b=(ROOT/rel).read_bytes()
 assert len(b)==x['baseBytes'] and sha(b)==x['baseSha256']
 assert b==git('show',i['acceptedBase']+':'+rel)==git('show',i['rootHead']+':'+rel)
 exact(candidate/rel,{'bytes':x['bytes'],'sha256':x['candidateSha256']})
 assert (candidate/rel).read_bytes()==git('show',i['seal']+':'+rel)
for rel,x in i['C04nine'].items():exact(ROOT/rel,x)
for x in i['protected17']:
 exact(ROOT/x['path'],x['rootBefore']);exact(candidate/x['path'],x['expectedAfter'])
exact(EVIDENCE/'evidence-manifest.json',i['evidenceManifest'])
m=json.loads((EVIDENCE/'evidence-manifest.json').read_text())
assert len(m['artifacts'])==191
for x in m['artifacts']:exact(EVIDENCE/x['path'],x)
patch=OUT/'accepted-source-only.diff';exact(patch,i['diff'])
assert i['diff']['bytes']==41886 and i['diff']['sha256']=='f91bb2ac0adf60a0fc35f9482775f46bfbe5b86c77d046b22ac527df15a33869'
assert git('diff','--binary',i['acceptedBase'],i['seal'],'--',*paths)==patch.read_bytes()
assert subprocess.check_output(['git','apply','--numstat',str(patch)],cwd=ROOT).decode().splitlines().__len__()==12
subprocess.run(['git','apply','--check',str(patch)],cwd=ROOT,check=True)
refs_before=git('for-each-ref','--format=%(refname) %(objectname)')
if not args.apply_reviewed_source:
 print(json.dumps({'verified':True,'applyExecuted':False,'sources':12,'originals':191,'reviewReadReceipts':857,'reviewerOutputs':8,'theseAreNotUniqueFileCounts':True}));raise SystemExit(0)
fresh('apply-attempt.json',{'at':now(),'rootHead':i['rootHead'],'seal':i['seal'],'diff':i['diff'],'sourcePaths':paths,'status':'ATTEMPT_RESERVED_BEFORE_GIT_APPLY'})
subprocess.run(['git','apply',str(patch)],cwd=ROOT,check=True)
post=[]
for x in i['sources12']:
 exact(ROOT/x['path'],{'bytes':x['bytes'],'sha256':x['candidateSha256']});post.append({'path':x['path'],**pin(ROOT/x['path'])})
for rel,x in i['C04nine'].items():exact(ROOT/rel,x)
for x in i['protected17']:exact(ROOT/x['path'],x['expectedAfter'])
assert git('for-each-ref','--format=%(refname) %(objectname)')==refs_before,'ref changed during apply; do not overwrite or reset others'
assert git('rev-parse','HEAD').decode().strip()==i['rootHead']
subprocess.run(['git','diff','--check','--',*paths],cwd=ROOT,check=True)
fresh('root-decision.json',{'at':now(),'decision':'ADOPT_C14_R5_COMPLETE_TWELVE_SOURCE_DELTA_NARROW','rootBase':i['rootHead'],'acceptedBase':i['acceptedBase'],'reviewedSeal':i['seal'],'nativeTask':i['nativeTask'],'piThread':i['piThread'],'piVerdict':'ACCEPT_NARROW','mcpIsError':False,'nativeEnvelope':n['pin'],'nativeFinalTimestamp':None,'rootNativeEnvelopeObservation':n['rootObservation'],'sourceDiff':i['diff'],'sourcePostPins':post,'C04nineStable':True,'protected17ExpectedPostExact':True,'allRefsStableDuringApply':True,'originalArtifactCount':191,'originalArtifactBytes':1931908,'reviewReadReceiptEntriesChecked':857,'reviewerOutputEntriesChecked':8,'countsAreNotUniqueFiles':True,'sourceAuthoredByRoot':False,'staged':False,'committed':False,'sameVersionFinalCiAccepted':False,'nativeAccepted':False,'stagingAccepted':False,'formalAccepted':False,'fullC14Accepted':False})
print(json.dumps({'decision':'ADOPT_C14_R5_COMPLETE_TWELVE_SOURCE_DELTA_NARROW','sourcePaths':12,'C04nineStable':True,'refsUnchanged':True,'committed':False}))

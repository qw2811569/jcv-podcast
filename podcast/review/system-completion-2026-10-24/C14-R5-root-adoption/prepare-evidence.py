#!/usr/bin/env python3
"""Read-only source verification and exact non-overwriting evidence copy."""
import hashlib, json, subprocess
from pathlib import Path
from datetime import datetime, timezone
OUT=Path(__file__).resolve().parent
ROOT=OUT.parents[3]
REVIEW=OUT.parent/'C14-R5-pi-source-review'
CANDIDATE=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-session-alignment-r5-20261024')
REL=Path('podcast/review/system-completion-2026-10-24/C14-CI/session-alignment-r5')
SRC=CANDIDATE/REL; DST=ROOT/REL
BASE='f709ca7c283e6e49c60012bdeb39e01574895d62'
HEAD='e4989b023263120d6d7c4f9f15d6d3a5c683f1a3'
SEAL='5a1407cca9a171902388af3fca1ae756554ff220'
def sha(b): return hashlib.sha256(b).hexdigest()
def git(*a): return subprocess.check_output(['git',*a],cwd=ROOT)
def pin(p):
 b=p.read_bytes(); return {'bytes':len(b),'sha256':sha(b)}
def put(p,b):
 p.parent.mkdir(parents=True,exist_ok=True)
 if p.exists() or p.is_symlink():
  assert not p.is_symlink() and p.read_bytes()==b, f'conflicting existing bytes: {p}'
 else:
  with p.open('xb') as f:f.write(b)
def save(n,d):put(OUT/n,(json.dumps(d,ensure_ascii=False,indent=2)+'\n').encode())
assert git('rev-parse','HEAD').decode().strip()==HEAD
p=json.loads((SRC/'review-package/source-pins12.json').read_text())
m=json.loads((SRC/'evidence-manifest.json').read_text())
pm=json.loads((REVIEW/'evidence-manifest.json').read_text())
s=json.loads((REVIEW/'summary.json').read_text())
assert s['verdict']=='ACCEPT_NARROW' and s['sourceSeal']==SEAL
sources=[]
for x in p['sources']:
 rel=x['path']; b=git('show',BASE+':'+rel); c=(CANDIDATE/rel).read_bytes()
 assert (ROOT/rel).read_bytes()==b and sha(b)==x['baseSha256']
 assert c==git('show',SEAL+':'+rel) and pin(CANDIDATE/rel)=={'bytes':x['bytes'],'sha256':x['candidateSha256']}
 assert git('show',HEAD+':'+rel)==b
 sources.append(dict(x,baseBytes=len(b),rootPreimageExact=True,sealedBlobExact=True))
assert len(sources)==12
artifacts=m['artifacts']; assert len(artifacts)==191 and sum(x['bytes'] for x in artifacts)==1931908
for x in artifacts:
 rel=Path(x['path']); assert not rel.is_absolute() and '..' not in rel.parts
 assert pin(SRC/rel)=={k:x[k] for k in ('bytes','sha256')}
assert sha((SRC/'evidence-manifest.json').read_bytes())==pm['subjectOriginalManifestSha256']=='19432673c159a9226f57d65d3098d453f767a4cc8e311b4de29bc69eaace6669'
reviewchecks=[]
for group in ('readReceipts','reviewerOutputs'):
 for x in pm[group]:
  f=Path(x['path']); assert pin(f)=={k:x[k] for k in ('bytes','sha256')},str(f)
  reviewchecks.append({'path':str(f),**pin(f),'group':group})
delta=(SRC/'review-package/candidate12.diff').read_bytes()
assert len(delta)==41886 and sha(delta)=='f91bb2ac0adf60a0fc35f9482775f46bfbe5b86c77d046b22ac527df15a33869'
assert git('diff','--binary',BASE,SEAL,'--',*[x['path'] for x in sources])==delta
assert len([l for l in delta.splitlines() if l.startswith(b'diff --git ')])==12
check=subprocess.run(['git','apply','--check','-'],input=delta,cwd=ROOT,capture_output=True)
assert check.returncode==0,check.stderr
c04=json.loads((OUT.parent/'C04-C05-R4-root-adoption/root-decision.json').read_text())
c04paths=c04['sourceChanged']; assert len(c04paths)==9 and not set(c04paths)&{x['path'] for x in sources}
c04pins={x:pin(ROOT/x) for x in c04paths}
for rel in c04paths:assert (ROOT/rel).read_bytes()==git('show',HEAD+':'+rel)
protected=json.loads((SRC/'protected-pins.json').read_text()); assert len(protected)==17
sourcepaths={x['path'] for x in sources}; protect=[]
for x in protected:
 assert pin(CANDIDATE/x['path'])=={k:x[k] for k in ('bytes','sha256')}
 before=pin(ROOT/x['path'])
 if x['path'] not in sourcepaths:assert before=={k:x[k] for k in ('bytes','sha256')}
 protect.append({'path':x['path'],'rootBefore':before,'expectedAfter':{k:x[k] for k in ('bytes','sha256')},'inAccepted12':x['path'] in sourcepaths})
refs=git('for-each-ref','--format=%(refname) %(objectname)').decode()
for x in artifacts:put(DST/x['path'],(SRC/x['path']).read_bytes())
put(DST/'evidence-manifest.json',(SRC/'evidence-manifest.json').read_bytes())
for x in artifacts:assert pin(DST/x['path'])=={k:x[k] for k in ('bytes','sha256')}
put(OUT/'accepted-source-only.diff',delta)
fixed_review={str(f.relative_to(ROOT)):pin(f) for f in REVIEW.iterdir() if f.is_file()}
save('adoption-inputs.json',{'root':str(ROOT),'rootHead':HEAD,'acceptedBase':BASE,'seal':SEAL,'candidate':str(CANDIDATE),'nativeTask':'task_e_6adc1b1a7ff08323b28f6505d58187e4','piThread':'f689ba75-f693-47c3-b2ff-f1aa9e46657c','sources12':sources,'C04nine':c04pins,'protected17':protect,'reviewFiles':fixed_review,'evidenceManifest':pin(DST/'evidence-manifest.json'),'diff':pin(OUT/'accepted-source-only.diff')})
put(OUT/'refs-before.txt',refs.encode())
save('review-manifest-verification.json',{'checked':len(reviewchecks),'readReceipts':len(pm['readReceipts']),'reviewerOutputs':len(pm['reviewerOutputs']),'entries':reviewchecks})
save('copy-receipt.json',{'source':str(SRC),'destination':str(DST),'manifest':pin(DST/'evidence-manifest.json'),'artifactCount':191,'artifactBytes':1931908,'manifestIsAdditional':not any(x['path']=='evidence-manifest.json' for x in artifacts),'files':artifacts,'allDestinationPinsExact':True,'overwriteDifferentBytes':False})
save('verification.json',{'at':datetime.now(timezone.utc).isoformat(),'rootHead':HEAD,'currentPreimages12Exact':True,'candidateSealedBlobs12Exact':True,'C04nineExact':True,'protected17ExpectedBeforeAfterBound':True,'reviewManifestEntriesExact':len(reviewchecks),'original191CopiedExact':True,'diffBytes':len(delta),'diffSha256':sha(delta),'applyCheckExit':check.returncode,'applyExecuted':False,'sourceAdopted':False,'nativeFinalEnvelope':'PENDING_ROOT_STORE_EXPORT','preparationHarnessNegative':{'initialCheck':'regenerated with --full-index','result':'42654 B differs from reviewed abbreviated-index 41886 B','resolution':'no subject change; compare and preserve original git diff --binary bytes'}})
assert git('for-each-ref','--format=%(refname) %(objectname)').decode()==refs
print(json.dumps({'sources':12,'originalsCopied':191,'bytes':1931908,'extraOriginalManifest':True,'reviewChecks':len(reviewchecks),'applyCheck':0,'applyExecuted':False}))

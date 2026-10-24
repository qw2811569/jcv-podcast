#!/usr/bin/env python3
"""Root-only, one-use C11 R4 four-path adoption. Default verifies; real Pi gate required."""
import argparse,hashlib,json,re,subprocess
from datetime import datetime,timezone
from pathlib import Path
OUT=Path(__file__).resolve().parent;ROOT=OUT.parents[3]
ORIGINALS=OUT.parent/'C11-Pixel-R4';REVIEW=OUT.parent/'C11-R4-pi-source-review'
def sha(b):return hashlib.sha256(b).hexdigest()
def git(*args):return subprocess.check_output(['git',*args],cwd=ROOT)
def pin(f):
 assert f.is_file() and not f.is_symlink(),str(f)
 b=f.read_bytes();return {'bytes':len(b),'sha256':sha(b)}
def exact(f,x):assert pin(f)=={k:x[k] for k in ('bytes','sha256')},str(f)
def fresh(n,d):
 with (OUT/n).open('x') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def now():return datetime.now(timezone.utc).isoformat()
def entries(value):
 if isinstance(value,dict):
  if {'path','bytes','sha256'}<=set(value):yield value
  for child in value.values():yield from entries(child)
 elif isinstance(value,list):
  for child in value:yield from entries(child)
parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--apply-reviewed-source',action='store_true');args=parser.parse_args()
i=json.loads((OUT/'adoption-inputs.json').read_text())
assert ROOT.resolve()==Path(i['root']).resolve()
assert not (OUT/'apply-attempt.json').exists() and not (OUT/'root-decision.json').exists(),'one-use application already attempted'
# The preparation writes no native gate. Only root may bind fresh final provider originals.
gatefile=OUT/'root-native-gate.json'
if not gatefile.exists():raise SystemExit('PENDING_REAL_R4_PI_FINAL: no root-native-gate.json; no mutation')
g=json.loads(gatefile.read_text());assert g['state']=='REAL_R4_PI_FINAL_VERIFIED'
assert g['thread']==i['piThread'] and g['sourceDiffSha256']==i['sourceDiff']['sha256']
assert g['acceptedSourcePins']==i['source'],'root gate must bind this exact four-source subject'
for key,name in [('nativeEnvelope','native-pi-envelope.json'),('summary','summary.json'),('reviewManifest','evidence-manifest.json')]:
 assert g[key]['path']==name,'only fresh R4 review originals allowed'
 exact(REVIEW/name,g[key])
envelope=json.loads((REVIEW/'native-pi-envelope.json').read_text())
assert envelope['isError'] is False,'R3 errored transport is not R4 success'
assert envelope['structuredContent']['threadId']==i['piThread']
native_text=envelope['structuredContent']['content']
assert isinstance(native_text,str) and re.search(r'\b(?:ACCEPT_NARROW|SOURCE_PIXEL_DECODER_ACCEPTED)\b',native_text),'native final must carry acceptance'
summary=json.loads((REVIEW/'summary.json').read_text())
verdict=summary
for key in g['summaryVerdictPath']:verdict=verdict[key]
assert verdict in ('ACCEPT_NARROW','SOURCE_PIXEL_DECODER_ACCEPTED')
assert all(x['sha256'] in json.dumps(summary,ensure_ascii=False) for x in i['source']),'review summary must bind all four current pins'
pm=json.loads((REVIEW/'evidence-manifest.json').read_text());review_entries=list(entries(pm))
assert len(review_entries)==g['reviewManifestPinEntryCount'] and review_entries,'review manifest/count pending cannot pass'
source_names={x['path'] for x in i['source']}
for x in review_entries:
 rel=x['path']
 if rel in source_names:
  p=Path(i['candidate'])/rel
 else:
  p=Path(rel);p=p if p.is_absolute() else REVIEW/p
  assert p.resolve().is_relative_to(REVIEW.resolve()),'review artifact escaped its physical root'
 exact(p,x)
assert git('rev-parse','HEAD').decode().strip()==i['expectedRootHead'],'root HEAD drift; fresh bounded preimage review required'
assert subprocess.run(['git','diff','--cached','--quiet'],cwd=ROOT).returncode==0,'staged index must be empty'
paths=[x['path'] for x in i['source']];assert len(paths)==4 and len(set(paths))==4
for x in i['source']:
 p=ROOT/x['path'];pre=x['preimage']
 if pre['exists']:
  exact(p,pre);assert p.read_bytes()==git('show',i['expectedRootHead']+':'+x['path'])==git('show',i['acceptedAuthorBase']+':'+x['path'])
 else:
  assert not p.exists() and not p.is_symlink(),'new decoder path must still be absent'
  assert not git('ls-tree','-z',i['expectedRootHead'],'--',x['path'])
 candidate=Path(i['candidate'])/x['path'];exact(candidate,x)
 assert git('hash-object',str(candidate)).decode().strip()==x['git_blob']
for rel,x in i['protected24'].items():exact(ROOT/rel,x)
exact(ORIGINALS/'evidence-manifest.json',i['originalManifest']);m=json.loads((ORIGINALS/'evidence-manifest.json').read_text());assert len(m['files'])==422 and m['total_bytes']==1355831
for x in m['files']:exact(ORIGINALS/x['path'],x)
patch=OUT/'accepted-source-only.diff';exact(patch,i['sourceDiff']);assert i['sourceDiff']['bytes']==47232 and i['sourceDiff']['sha256']=='1c6cc697c5011ff3b9765d9b9b38590284c23b2b817f2c022ea9653448105352'
assert set(re.findall(r'^diff --git a/(.+) b/\1$',patch.read_text(),re.M))==set(paths),'exact four-path patch only'
subprocess.run(['git','apply','--check',str(patch)],cwd=ROOT,check=True)
refs_before=git('for-each-ref','--format=%(refname) %(objectname)')
if not args.apply_reviewed_source:
 print(json.dumps({'verified':True,'sourceAcceptedByNativePi':True,'applyExecuted':False,'sourcePaths':4,'originalsExact':422,'protected':24,'reviewManifestPinEntries':len(review_entries)}));raise SystemExit(0)
fresh('apply-attempt.json',{'at':now(),'status':'ATTEMPT_RESERVED_BEFORE_GIT_APPLY','expectedRootHead':i['expectedRootHead'],'sourceDiff':i['sourceDiff'],'rootNativeGate':pin(gatefile)})
subprocess.run(['git','apply',str(patch)],cwd=ROOT,check=True)
post=[]
for x in i['source']:exact(ROOT/x['path'],x);post.append({'path':x['path'],**pin(ROOT/x['path'])})
for rel,x in i['protected24'].items():exact(ROOT/rel,x)
assert git('rev-parse','HEAD').decode().strip()==i['expectedRootHead']
assert git('for-each-ref','--format=%(refname) %(objectname)')==refs_before,'shared refs moved during apply; do not reset others'
subprocess.run(['git','diff','--check','--',*paths],cwd=ROOT,check=True)
fresh('root-decision.json',{'at':now(),'decision':'ADOPT_C11_R4_COMPLETE_FOUR_PATH_SOURCE_DELTA_NARROW','sourceDone':'SOURCE_PIXEL_DECODER_ACCEPTED','rootBase':i['expectedRootHead'],'acceptedAuthorBase':i['acceptedAuthorBase'],'seed':i['seed'],'nativeTask':i['nativeTask'],'piThread':i['piThread'],'piVerdict':verdict,'mcpIsError':False,'nativeEnvelope':g['nativeEnvelope'],'nativeFinalTimestamp':g.get('nativeFinalTimestamp'),'rootObservation':g.get('rootObservation'),'reviewManifestPinEntriesExact':len(review_entries),'reviewManifestEntryCountIsNotUniqueCoverage':True,'sourceDiff':i['sourceDiff'],'sourcePostPins':post,'C04nineC14twelveS1threeStable':True,'allRefsUnchangedDuringApply':True,'original422Exact':True,'rootSourceAuthored':False,'staged':False,'committed':False,'sameVersionFinalCiAccepted':False,'nativeAccepted':False,'stagingAccepted':False,'formalAccepted':False,'fullC11Accepted':False})
print(json.dumps({'decision':'ADOPT_C11_R4_COMPLETE_FOUR_PATH_SOURCE_DELTA_NARROW','paths':4,'protected':24,'refsStable':True,'committed':False}))

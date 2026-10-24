from pathlib import Path
import json,re,posixpath,hashlib,subprocess,datetime,stat
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');OUT=ROOT/'podcast/review/system-completion-2026-10-24/C14-final-closure-preflight';BASE='971691f800e2b5c4cb8dc481cc950674c3032e4b';C11=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r3-20261024')
def sha(b):return hashlib.sha256(b).hexdigest()
def git(*args):return subprocess.check_output(['git','-C',str(ROOT),*args])
def save(name,o):(OUT/name).write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n')
head=git('rev-parse','HEAD').decode().strip();assert head==BASE
manifest=json.loads((ROOT/'deploy/vm-runtime-manifest.json').read_bytes());pins={r['path']:r['sha256']for r in manifest['files']};assert len(pins)==len(manifest['files'])
allpins=[]
for p,pin in pins.items():
 f=ROOT/p
 allpins.append({'path':p,'declared':pin,'actual':sha(f.read_bytes())if f.is_file()else None,'exists':f.is_file(),'matches':f.is_file()and sha(f.read_bytes())==pin})
save('manifest-readback.json',{'acceptedHead':BASE,'rows':len(pins),'rowsExact':len([r for r in allpins if r['matches']]),'rowsStale':[r for r in allpins if not r['matches']],'configuration_sha256':manifest.get('configuration_sha256'),'allRows':allpins})
s=(ROOT/'podcast/tools/lib/friday-runtime-resources.mjs').read_text();arrays={}
for n in ['FRIDAY_RUNTIME_ENTRYPOINTS','FRIDAY_RUNTIME_CODE','FRIDAY_RUNTIME_SCHEMAS','FRIDAY_RUNTIME_FONTS']:
 a=re.search(r'export const '+n+r' = Object\.freeze\(\[(.*?)\]\)',s,re.S);assert a,n;arrays[n]=re.findall(r"'([^']+)'",a[1])
resources=set(sum([arrays[n]for n in ['FRIDAY_RUNTIME_CODE','FRIDAY_RUNTIME_SCHEMAS','FRIDAY_RUNTIME_FONTS']],[]));entries=['podcast/'+p for p in arrays['FRIDAY_RUNTIME_ENTRYPOINTS']]
# Same literal local import grammar as the existing import-closure contract.
imports=re.compile(r'''(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*)['"](\.[^'"\n]+)['"]''')
c11paths=['podcast/tools/check-card-source-alignment.mjs','podcast/tools/check-card-source-alignment.test.mjs','podcast/tools/lib/png-rgba-decoder.mjs','podcast/tools/lib/png-rgba-decoder.test.mjs'];overlay={p:(C11/p).read_bytes()for p in c11paths}
def closure(entries,overlay=None):
 overlay=overlay or {};pending=list(entries);seen=set();edges=[];missing=[]
 while pending:
  name=pending.pop()
  if name in seen:continue
  assert not name.startswith('../')and not name.startswith('/'),name;seen.add(name)
  try:b=overlay[name]if name in overlay else(ROOT/name).read_bytes()
  except FileNotFoundError:missing.append(name);continue
  if not name.endswith(('.mjs','.js')):continue
  for m in imports.finditer(b.decode()):
   child=posixpath.normpath(posixpath.join(posixpath.dirname(name),m[1]))
   if child.endswith(('.mjs','.js','.json')):
    edges.append({'parent':name,'specifier':m[1],'child':child});pending.append(child)
 return {'entries':entries,'names':sorted(seen),'count':len(seen),'edges':edges,'missingActualFiles':missing,'reachableNotInRuntimeInventory':sorted(p for p in seen if p.startswith('podcast/')and p[8:]not in resources),'reachableNotInVMManifest':sorted(seen-set(pins)),'inventoryExecutablesNotReachable':sorted(p for p in arrays['FRIDAY_RUNTIME_CODE']if p.endswith('.mjs')and 'podcast/'+p not in seen)}
accepted=closure(entries);candidate=closure(entries,overlay)
save('friday-import-closure.json',{'method':'read-only same local literal import regex as existing friday-runtime-import-closure.test.mjs; no production modules imported or tests run; computed/dynamic nonliteral CLI edges still require final native test','accepted971':accepted,'unacceptedC11R3Overlay':candidate,'inventoryCounts':{k:len(v)for k,v in arrays.items()},'distinctRuntimeResources':len(resources),'candidateAddedNames':sorted(set(candidate['names'])-set(accepted['names'])),'resourcesNotManifest':sorted('podcast/'+p for p in resources if 'podcast/'+p not in pins)})
pkg=json.loads((ROOT/'package.json').read_bytes());scripts=pkg['scripts'];selected={n:re.findall(r'podcast/[A-Za-z0-9_./-]+\.test\.(?:mjs|py)',s)for n,s in scripts.items()if n.startswith('test:')};requirednames=['test:ci','test:friday-cards','test:bug45'];reqset=set(sum([selected[n]for n in requirednames],[]));runtime=set(selected['test:podcast-runtime']);extra=re.search(r'export const FIXED_EXTRA_TESTS = Object.freeze\(\[(.*?)\]\)',(ROOT/'podcast/tools/test-isolated-runtime.mjs').read_text(),re.S);runtime.update(re.findall(r"'([^']+)'",extra[1]));fastdirect=set(selected['test:ci'])|runtime
s2scope=json.loads((ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-work-order/source-scope-v2.json').read_text());s2tests=json.loads((ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-work-order/validation-plan-v2.json').read_text())['full_focused_union_files'];s2missing=sorted(set(s2tests)-(reqset|runtime))
c11test=['podcast/tools/check-card-source-alignment.test.mjs','podcast/tools/lib/png-rgba-decoder.test.mjs'];testcover=[]
for p in c11test+s2tests:
 testcover.append({'path':p,'existsAt971':(ROOT/p).is_file(),'directlySelectedBy':[n for n in requirednames if p in selected[n]],'isolatedRuntimeViaCoreOrExtra':p in runtime,'coveredByRequiredFastOrFridayOrBug45':p in(reqset|runtime)})
save('selectors.json',{'acceptedHead':BASE,'requiredPackageSelectors':{n:{'count':len(selected[n]),'unique':len(set(selected[n])),'paths':selected[n]}for n in requirednames},'isolatedRuntimeCorePlusExtraCount':len(runtime),'requiredSelectorUnionUnique':len(reqset|runtime),'C11DirectTests':testcover[:2],'S2DesignOnlyFocusedCount':len(s2tests),'S2DesignTestsNotSelectedByAnyRequiredJob':s2missing,'testCoverage':testcover,'proposal':'after C11 source acceptance add both exact C11 direct test paths to package.json test:ci; preserve fast workflow body; choose one required job for remaining actual S2 tests after source return, deduplicate without dropping original selectors','packageTestNodeWildcardIsNotExecutedByRequiredJobs':True})
# No importing native modules: verify the exact serialized protected source closure.
op=ROOT/'scripts/friday-operator';srcraw=(op/'SOURCE.json').read_bytes();src=json.loads(srcraw);natraw=(op/'NATIVE-SOURCE.json').read_bytes();nat=json.loads(natraw);protected=[]
for prefix,rows in [('source/',src['files']),('',nat['files'])]:
 for row in rows:
  f=op/(prefix+row['path']);b=f.read_bytes();protected.append({'path':str(f.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b),'declaredBytes':row['bytes'],'declaredSha256':row['sha256'],'exact':len(b)==row['bytes']and sha(b)==row['sha256']})
rowsdigest=sha(json.dumps(src['files'],sort_keys=True,separators=(',',':')).encode());wf=(ROOT/'.github/workflows/podcast-ci.yml').read_text();at=re.search(r'(?m)^jobs:\s*$',wf);matches=list(re.finditer(r'(?m)^  ([A-Za-z0-9_-]+):\s*$',wf[at.end():]));fast=next((wf[at.end()+m.end():at.end()+matches[i+1].start()if i+1<len(matches)else len(wf)].rstrip()+'\n')for i,m in enumerate(matches)if m[1]=='fast');fastsha=sha(fast.encode())
sourcebundle=['scripts/friday-operator/SOURCE.json','scripts/friday-operator/NATIVE-SOURCE.json']+[r['path']for r in protected];save('protected-source28-native36.json',{'acceptedHead':BASE,'sourceManifestSha256':sha(srcraw),'expectedSourceManifestSha256':'6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae','source28':len(src['files']),'nativeProduction6':len(nat['files']),'nativeBundleTotal':len(sourcebundle),'sourceRowsSha256':rowsdigest,'nativeSourceMetadataExact':nat['sourceManifestSha256']==sha(srcraw)and nat['sourceRowsSha256']==rowsdigest,'allProtectedRowsExact':all(r['exact']for r in protected),'nativeAllowed':src['nativeAllowed'],'formal':src['formal'],'rows':protected,'nativeBundlePaths':sourcebundle,'M1NormalizedFastBodySha256':fastsha,'M1Expected':'a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99','jobTimeoutsMinutes':re.findall(r'timeout-minutes:\s*(\d+)',wf+(ROOT/'.github/workflows/friday-operator-ci.yml').read_text()),'runnerRuntimeMaxSecSource':re.findall(r'RuntimeMaxSec=(.*)',(ROOT/'scripts/ci/jcv-p3-ci-runner.service').read_text())})
# Candidate bytes are not accepted source; match the sealed R3 source pins only.
cpins=json.loads((ROOT/'podcast/review/system-completion-2026-10-24/C11-R3-pi-source-review/source-before-after-pins.json').read_text())['before']['source'];c11=[]
for p in c11paths:
 b=overlay[p];sealed=next(r for r in cpins if r['path']==str(C11/p));c11.append({'path':p,'candidatePhysicalPath':str(C11/p),'bytes':len(b),'sha256':sha(b),'matchesR3SealedPin':len(b)==sealed['bytes']and sha(b)==sealed['sha256'],'existsInAccepted971':(ROOT/p).is_file(),'vmManifestHasPath':p in pins,'runtimeCodeHasPath':p[8:]in arrays['FRIDAY_RUNTIME_CODE'],'directSelectors':[n for n in requirednames if p in selected[n]]})
save('c11-unaccepted-overlay.json',{'status':'UNACCEPTED_R3_READONLY_OVERLAY_NOT_APPLIED','candidateRoot':str(C11),'rows':c11,'addedProductionImport':{'parent':'podcast/tools/check-card-source-alignment.mjs','child':'podcast/tools/lib/png-rgba-decoder.mjs','line':44},'requiredRuntimeInventoryAdditionIfAccepted':'tools/lib/png-rgba-decoder.mjs','requiredVMAdditionIfAccepted':'podcast/tools/lib/png-rgba-decoder.mjs','VMRowMinimumAfterAcceptedC11PlusCurrentUnion':len(set(pins)|set(candidate['names'])|{'podcast/'+p for p in resources})})
# Current S2 design references only; no future byte/hash/count inferred.
save('s2-pending-scope.json',{'status':'DESIGN_ONLY_NO_IMPLEMENTATION_ACCEPTED','reference':str(ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-work-order/forward-971/README.md'),'existingProductionHunkCount':s2scope['source_existing_count'],'existingProductionPaths':s2scope['production_hunk_allowlist_proposed'],'proposedNewPaths':s2scope['new_paths'],'newProductionPath':'podcast/tools/lib/calendar-source-binding.mjs','potentialNewRuntimePinAfterActualImportProof':'podcast/tools/lib/calendar-source-binding.mjs','existingModifiedRuntimeLikely':'closure-witness.mjs/research-mainline-strategy.mjs/research-mainline-lineage.mjs plus every actual changed reachable importer; recompute actual source afterward','allDesignTests':s2tests,'designTestsNotInRequiredCI':s2missing,'noFuturePinCountClaim':True})
assert git('rev-parse','HEAD').decode().strip()==BASE
summary={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'acceptedHead':BASE,'productionPinsSelectorsRefsMutated':False,'testsCIRuntimeImportsCloudPiVMInvocations':0,'manifestRows':len(pins),'manifestStaleCount':sum(not r['matches']for r in allpins),'runtimeDistinctResources':len(resources),'acceptedImportClosureCount':accepted['count'],'acceptedRuntimeInventoryMissing':accepted['reachableNotInRuntimeInventory'],'acceptedManifestMissing':accepted['reachableNotInVMManifest'],'C11OverlayImportClosureCount':candidate['count'],'C11OverlayRuntimeInventoryMissing':candidate['reachableNotInRuntimeInventory'],'C11OverlayManifestMissing':candidate['reachableNotInVMManifest'],'C11AddedImports':sorted(set(candidate['names'])-set(accepted['names'])),'S2DesignOnlyUnselectedTests':len(s2missing),'nativeBundleTotal':len(sourcebundle),'M1NormalizedFastBodySha256':fastsha,'graphGeneration':'2026-10-07T03:37:38Z','graphCoverage':'tools excluded; workflows/manifest/native missing or not_tracked; source read fallback; no reindex'}
save('summary.json',summary);print(json.dumps(summary,ensure_ascii=False));print('evidenceBytes',sum(p.stat().st_size for p in OUT.iterdir()if p.is_file()))

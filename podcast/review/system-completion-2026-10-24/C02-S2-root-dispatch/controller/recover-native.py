from pathlib import Path
import subprocess,json,hashlib,datetime,re,shutil
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');OUT=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-root-dispatch/controller';WT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-source-s2-20261024');PKG=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-work-order/v3-dispatch';TASK='task_e_6adc3810f44c83238d6aa56664713c4e'
def sha(b):return hashlib.sha256(b).hexdigest()
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def run(n,argv,input=None):
 p=subprocess.run(argv,cwd=WT,input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE);(OUT/(n+'.stdout')).write_bytes(p.stdout);(OUT/(n+'.stderr')).write_bytes(p.stderr);r={'at':now(),'argv':argv,'cwd':str(WT),'exit':p.returncode,'stdout_sha256':sha(p.stdout),'stderr_sha256':sha(p.stderr)};(OUT/(n+'.json')).write_text(json.dumps(r,indent=2)+'\n');assert p.returncode==0,(n,p.stderr.decode());return p.stdout
plan=json.loads((OUT/'ready-recovery-validation-plan.json').read_text());disp=json.loads((OUT/'dispatch.json').read_text());seed=json.loads((OUT/'seed-receipt.json').read_text());native=OUT/'native-full.diff';b=native.read_bytes();assert sha(b)==disp['tasks'][0]['native_full_diff']['sha256'];paths=[x.decode() for x in re.findall(rb'^diff --git a/(.+) b/(.+)$',b,re.M) for x in [x[1]]];assert len(paths)==len(set(paths))==15
allowed=set(plan['allowed_exact_paths']);authorprefix=plan['allowed_author_evidence_prefix'];bad=[p for p in paths if p not in allowed and not p.startswith(authorprefix)];assert not bad,bad
for x in seed['bounded_evidence_files']:assert sha((WT/x['path']).read_bytes())==x['sha256']
assert run('recover-before-head',['git','rev-parse','HEAD']).decode().strip()==seed['seed_commit']
patterns=(PKG/'suggested-sparse-core.txt').read_text().splitlines();patterns=sorted(set(patterns)|{'/'+p for p in paths})
run('recover-sparse-native-paths',['git','sparse-checkout','set','--no-cone','--stdin'],('\n'.join(patterns)+'\n').encode())
run('native-apply-check',['git','apply','--check',str(native)])
run('native-apply',['git','apply','--index',str(native)])
actual=[]
for p in paths:
 f=WT/p;assert f.is_file() and not f.is_symlink();raw=f.read_bytes();oid=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest();actual.append({'path':p,'bytes':len(raw),'sha256':sha(raw),'git_blob':oid})
# Compare to the native full-index new blob identities rather than self reports.
chunks=b.split(b'diff --git ')[1:]
for chunk,x in zip(chunks,actual):
 m=re.search(rb'^index [a-f0-9]+\.\.([a-f0-9]+)',chunk,re.M)
 if m:assert x['git_blob']==m[1].decode(),x['path']
manifest=json.loads((WT/(authorprefix+'evidence-manifest.json')).read_text());badmanifest=[]
for x in manifest['files']:
 raw=(WT/x['path']).read_bytes()
 if len(raw)!=x['bytes'] or sha(raw)!=x['sha256']:badmanifest.append({'path':x['path'],'expected':x,'actual_bytes':len(raw),'actual_sha256':sha(raw)})
for x in seed['bounded_evidence_files']:assert sha((WT/x['path']).read_bytes())==x['sha256']
# The only current writable source primitive is run-child; 40 required callers
# remain base bytes. Seal native content as UNACCEPTED, no controller code edits.
staged=run('native-staged-paths',['git','diff','--cached','--name-only']).decode().splitlines();assert set(staged)==set(paths)
run('native-seal-commit',['git','commit','-m','review: recover incomplete native C02 S2 source attempt'])
head=run('native-seal-head',['git','rev-parse','HEAD']).decode().strip();run('native-seal-push',['git','push','origin',seed['branch']])
run('native-source-only-diff',['git','diff','--binary','--full-index',seed['accepted_base'],head,'--','podcast/tools','docs/contracts/trading-calendar-sources-v2.md'])
r={'schema':'c02-s2-native-candidate-recovery/v1','at':now(),'task':TASK,'seed':seed['seed_commit'],'accepted_base':seed['accepted_base'],'candidate_source_seal':head,'candidate_branch':seed['branch'],'physical_candidate':str(WT),'native_full_diff':{'path':str(native),'bytes':len(b),'sha256':sha(b)},'all_15_native_new_blobs_exact':True,'actual_files':actual,'author_self_manifest_mismatches':badmanifest,'seed14_exact_unchanged':True,'source_controller_edits':0,'source_delta_applied_from_native_only':True,'candidate_verdict':'INCOMPLETE_UNACCEPTED_NO_SOURCE_ADOPTION','native_READY_is_only_task_lifecycle':True,'full_43_union_not_yet_run':True};(OUT/'candidate-recovery.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'candidate_seal':head,'native15_exact':True,'self_manifest_mismatches':len(badmanifest),'full_source_Done':False}))

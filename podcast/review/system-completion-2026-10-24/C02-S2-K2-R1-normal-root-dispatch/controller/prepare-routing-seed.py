"""Metadata-only routing repair on the already authorized existing WT/branch."""
from pathlib import Path
import json,subprocess,hashlib,datetime,shutil
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');B=ROOT/'podcast/review/system-completion-2026-10-24';OUT=Path(__file__).resolve().parent;WT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024');OLD='bcf40c7a3b2231d7fd9abff3043c0e764a0c94c4';BASE='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458';BRANCH='p3/calendar-normal-k2-20261024'
def sha(b):return hashlib.sha256(b).hexdigest()
def put(n,d):(OUT/n).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def cap(n,args,input=None):
 t=datetime.datetime.now(datetime.timezone.utc).isoformat();r=subprocess.run(args,cwd=WT,input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE);(OUT/(n+'.stdout')).write_bytes(r.stdout);(OUT/(n+'.stderr')).write_bytes(r.stderr);put(n+'.json',{'start':t,'end':datetime.datetime.now(datetime.timezone.utc).isoformat(),'argv':args,'cwd':str(WT),'exit':r.returncode,'stdout_sha256':sha(r.stdout),'stderr_sha256':sha(r.stderr)});assert r.returncode==0,(n,r.returncode);return r.stdout
release_path=OUT.parent/'root-release.json';data=release_path.read_bytes();assert len(data)==4785 and sha(data)=='212453d6b67681382ca30b77652f1a899add9b5e85270358d9e88644e4842dd5';r=json.loads(data);assert r['same_existing_worktree_and_branch'] is True and r['branch']==BRANCH and r['continuation_of']=='task_e_6adc47b8727c83238a8cc9773d65126c'
oldref=r['original_release_ref'];original=ROOT/oldref['path'];data=original.read_bytes();assert len(data)==oldref['bytes'] and sha(data)==oldref['sha256'];assert json.loads(data)['author_evidence'].endswith('/C02-S2-K2-normal-source/')
assert cap('before-fix-head',['git','rev-parse','HEAD']).decode().strip()==OLD;assert cap('before-fix-staged',['git','diff','--cached','--name-only'])==b'';assert cap('before-fix-product-diff',['git','diff','--name-only',BASE,'HEAD','--','podcast/tools','scripts','package.json','package-lock.json'])==b''
required=[oldref['path'],str(release_path.relative_to(ROOT))];assert required==['podcast/review/system-completion-2026-10-24/C02-S2-K2-normal-root-dispatch/root-release.json','podcast/review/system-completion-2026-10-24/C02-S2-K2-R1-normal-root-dispatch/root-release.json']
patterns=(B/'C02-S2-K2-normal-root-dispatch/controller/sparse-with-seed.txt').read_bytes()+(''.join('/'+p+'\n' for p in required)).encode();(OUT/'sparse-with-both-releases.txt').write_bytes(patterns);cap('sparse-correct-routing',['git','sparse-checkout','set','--no-cone','--stdin'],patterns)
copied=[]
for p in required:
 src=ROOT/p;dst=WT/p;assert not dst.exists(),p;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dst);assert dst.read_bytes()==src.read_bytes();copied.append({'path':p,'bytes':len(dst.read_bytes()),'sha256':sha(dst.read_bytes())})
cap('routing-add',['git','add','--sparse','--',*required]);assert set(cap('routing-staged-paths',['git','diff','--cached','--name-only']).decode().splitlines())==set(required)
# Critical gate: exact REQUIRED RELATIVE PATH bytes from actual Git INDEX, not basename/local-only proof.
for x in copied:
 v=cap('staged-'+('K2' if '/C02-S2-K2-normal-' in x['path'] else 'R1'),['git','show',':'+x['path']]);assert len(v)==x['bytes'] and sha(v)==x['sha256']
cap('routing-commit',['git','commit','-m','docs: fix K2 R1 release routing metadata in existing seed']);head=cap('routing-head',['git','rev-parse','HEAD']).decode().strip();assert cap('routing-product-diff',['git','diff','--name-only',BASE,head,'--','podcast/tools','scripts','package.json','package-lock.json'])==b''
for x in copied:
 v=cap('committed-'+('K2' if '/C02-S2-K2-normal-' in x['path'] else 'R1'),['git','show',head+':'+x['path']]);assert len(v)==x['bytes'] and sha(v)==x['sha256']
cap('routing-push',['git','push','origin',BRANCH]);assert cap('routing-remote',['git','ls-remote','--heads','origin',BRANCH]).decode().split()==[head,'refs/heads/'+BRANCH]
put('routing-seed-receipt.json',{'schema':'c02-k2-r1-routing-only-seed/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'old_seed':OLD,'new_seed':head,'branch':BRANCH,'same_existing_WT':str(WT),'base':BASE,'metadata_only_paths':copied,'actual_Git_index_then_commit_exact':True,'product_diff':[],'remote_exact':True,'old_K_release_unchanged_history':True,'old_task_unchanged':'task_e_6adc47b8727c83238a8cc9773d65126c','new_Cloud_submitted':False,'root_SUBMIT_RELEASE_required':True});print(json.dumps({'new_seed':head,'remote_exact':True,'changed_paths':required,'product_diff':[],'Cloud_submitted':False}))

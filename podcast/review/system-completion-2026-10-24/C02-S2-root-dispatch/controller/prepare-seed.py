from pathlib import Path
import subprocess,json,hashlib,datetime,shutil,os
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');OUT=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-root-dispatch/controller';PKG=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-work-order/v3-dispatch';WT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-source-s2-20261024');BRANCH='p3/calendar-source-s2-20261024';BASE='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def sha(b):return hashlib.sha256(b).hexdigest()
def capture(name,argv,cwd=ROOT,input=None):
 s=now();p=subprocess.run(argv,cwd=cwd,input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE);(OUT/(name+'.stdout')).write_bytes(p.stdout);(OUT/(name+'.stderr')).write_bytes(p.stderr);r={'at':s,'finished':now(),'argv':argv,'cwd':str(cwd),'exit':p.returncode,'stdout':{'bytes':len(p.stdout),'sha256':sha(p.stdout)},'stderr':{'bytes':len(p.stderr),'sha256':sha(p.stderr)}};(OUT/(name+'.json')).write_text(json.dumps(r,indent=2)+'\n');assert p.returncode==0,(name,p.returncode,p.stderr.decode());return p.stdout
release=json.loads((OUT.parent/'root-release.json').read_text());ver=json.loads((OUT.parent/'sealed-package-verification.json').read_text());assert release['accepted_base']==BASE and release['native_submit_limit']==1 and ver['r0_resolved_without_weakening_pins'] is True
for key in ['package','manifest']:
 x=release[key];b=(ROOT/x['path']).read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256']
manifest=json.loads((PKG/'manifest.json').read_text())
for x in manifest['files']:
 b=(ROOT/x['path']).read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256'],x['path']
assert not WT.exists() and not WT.is_symlink()
p=subprocess.run(['git','show-ref','--verify','--quiet','refs/heads/'+BRANCH],cwd=ROOT);assert p.returncode==1
protection={'at':now(),'root_head':capture('root-head-before',['git','rev-parse','HEAD']).decode().strip(),'root_branch':capture('root-branch-before',['git','branch','--show-current']).decode().strip(),'main_ref':capture('protected-main-checkout-before',['git','-C','/home/chenkuichen/app/jcv-podcast','rev-parse','HEAD']).decode().strip(),'common_git':capture('common-git-before',['git','rev-parse','--path-format=absolute','--git-common-dir']).decode().strip()};(OUT/'root-protection-before.json').write_text(json.dumps(protection,indent=2)+'\n')
capture('create-worktree',['git','worktree','add','--no-checkout','-b',BRANCH,str(WT),BASE])
capture('sparse-init',['git','sparse-checkout','init','--no-cone'],WT)
capture('sparse-set',['git','sparse-checkout','set','--no-cone','--stdin'],WT,(PKG/'suggested-sparse-core.txt').read_bytes())
capture('sparse-read-tree',['git','read-tree','-mu','HEAD'],WT)
sp=json.loads((PKG/'sparse-file-pins-draft.json').read_text());checks=[]
for x in sp['files']:
 p=WT/x['path'];assert p.is_file() and not p.is_symlink(),str(p);b=p.read_bytes();oid=sha(b)
 if x.get('sha256'):assert oid==x['sha256'],str(p)
 actual_git=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest();assert actual_git==x['git_blob'] and len(b)==x['bytes'],str(p);checks.append({'path':x['path'],'bytes':len(b),'sha256':oid,'git_blob':actual_git})
seed=json.loads((PKG/'seed-input-plan-draft.json').read_text());copied=[]
for x in seed['bounded_new_seed_inputs']:
 src=ROOT/x['path'];dest=WT/x['path'];b=src.read_bytes();assert len(b)==x['bytes'] and sha(b)==x['sha256'];assert not dest.exists() and not dest.is_symlink();dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dest);assert dest.read_bytes()==b;copied.append({'path':x['path'],'bytes':len(b),'sha256':sha(b)})
assert len(copied)==14 and sum(x['bytes'] for x in copied)==430137
capture('seed-before-status',['git','status','--short','--branch'],WT)
# Add only the fourteen released evidence files, never any product file.
capture('seed-add',['git','add','--sparse','--']+[x['path'] for x in copied],WT)
staged=capture('seed-staged-paths',['git','diff','--cached','--name-only'],WT).decode().splitlines();assert set(staged)=={x['path'] for x in copied}
capture('seed-commit',['git','commit','-m','docs: seed released C02 S2 year-view source work order'],WT)
head=capture('seed-head',['git','rev-parse','HEAD'],WT).decode().strip();assert capture('seed-product-diff',['git','diff','--name-only',BASE,head,'--','podcast/tools','scripts','package.json','package-lock.json'],WT)==b''
capture('seed-push',['git','push','--set-upstream','origin',BRANCH],WT)
remote=capture('seed-remote',['git','ls-remote','--heads','origin',BRANCH],WT).decode().split();assert remote==[head,'refs/heads/'+BRANCH]
allocated=sum(p.stat().st_blocks*512 for p in WT.rglob('*') if p.is_file())
r={'schema':'c02-s2-native-seed-preparation/v1','at':now(),'accepted_base':BASE,'physical_worktree':str(WT.resolve()),'branch':BRANCH,'seed_commit':head,'remote_exact':True,'worktree_no_checkout_then_noncone_sparse':True,'sparse_source_files_exact':len(checks),'bounded_evidence_files':copied,'bounded_evidence_bytes':430137,'allocated_file_bytes_snapshot':allocated,'full_worktree_copy':False,'source_authored_by_controller':False,'product_diff':[],'root_release':str(OUT.parent/'root-release.json'),'root_protection_before':protection};(OUT/'seed-receipt.json').write_text(json.dumps(r,indent=2)+'\n');(OUT/'sparse-materialized-pins.json').write_text(json.dumps({'reference':BASE,'files':checks},indent=2)+'\n');print(json.dumps({'seed_commit':head,'branch':BRANCH,'sparse_files':len(checks),'allocated_bytes':allocated,'evidence_bytes':430137,'remote_exact':True}))

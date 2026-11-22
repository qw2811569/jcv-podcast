from pathlib import Path
import subprocess,json,hashlib,datetime,shutil
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');B=ROOT/'podcast/review/system-completion-2026-10-24';OUT=Path(__file__).resolve().parent;PKG=B/'C02-S2-K-work-order';V3=B/'C02-S2-work-order/v3-dispatch';WT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-source-k-20261024');BRANCH='p3/calendar-source-k-20261024';BASE='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def sha(b):return hashlib.sha256(b).hexdigest()
def dump(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def capture(n,a,cwd=ROOT,input=None):
 t=now();r=subprocess.run(a,cwd=cwd,input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE);(OUT/(n+'.stdout')).write_bytes(r.stdout);(OUT/(n+'.stderr')).write_bytes(r.stderr);dump(OUT/(n+'.json'),{'started':t,'finished':now(),'argv':a,'cwd':str(cwd),'exit':r.returncode,'stdout':{'bytes':len(r.stdout),'sha256':sha(r.stdout)},'stderr':{'bytes':len(r.stderr),'sha256':sha(r.stderr)}});assert r.returncode==0,(n,r.returncode,r.stderr.decode());return r.stdout
release=json.loads((OUT.parent/'root-release.json').read_text());verify=json.loads((OUT.parent/'sealed-package-verification.json').read_text());assert release['submission_limit']==1 and release['attempts']==1 and release['accepted_base']==BASE and verify['status']=='VERIFIED_FOR_EXPLICIT_ROOT_RELEASE'
x=release['manifest'];data=(ROOT/x['path']).read_bytes();assert sha(data)==x['sha256'] and len(data)==x['bytes'];m=json.loads(data)
for x in m['files']:
 data=(PKG/x['path']).read_bytes();assert sha(data)==x['sha256'] and len(data)==x['bytes']
assert not WT.exists() and not WT.is_symlink();assert subprocess.run(['git','show-ref','--verify','--quiet','refs/heads/'+BRANCH],cwd=ROOT).returncode==1
before={'root_head':capture('root-head-before',['git','rev-parse','HEAD']).decode().strip(),'root_branch':capture('root-branch-before',['git','branch','--show-current']).decode().strip(),'main_head':capture('main-head-before',['git','-C','/home/chenkuichen/app/jcv-podcast','rev-parse','HEAD']).decode().strip(),'partial_HEAD':capture('partial-head-before',['git','-C','/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-source-s2-20261024','rev-parse','HEAD']).decode().strip(),'partial_index':sha(capture('partial-index-before',['git','-C','/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-source-s2-20261024','ls-files','--stage']))};assert before['root_head']==BASE;dump(OUT/'protection-before.json',before)
sp=json.loads((V3/'sparse-file-pins-draft.json').read_text())['files'];drop={'podcast/tools/lib/podcast-web-session.test.mjs','podcast/tools/run-podcast-card-job.test.mjs','podcast/tools/run-podcast-delivery-job.test.mjs'};rows=[x for x in sp if x['path'] not in drop]
for p in ['podcast/tools/podcast-card-trigger.test.mjs','podcast/tools/lib/research-mainline-preflight.test.mjs']:
 data=subprocess.check_output(['git','show',BASE+':'+p],cwd=ROOT);rows.append({'path':p,'bytes':len(data),'sha256':sha(data),'git_blob':subprocess.check_output(['git','rev-parse',BASE+':'+p],cwd=ROOT,text=True).strip()})
assert len(rows)==608 and sum(x['bytes'] for x in rows)<=52802276
patterns=('\n'.join('/'+x['path'] for x in rows)+'\n').encode();(OUT/'sparse-core.txt').write_bytes(patterns)
capture('create-worktree',['git','worktree','add','--no-checkout','-b',BRANCH,str(WT),BASE]);capture('sparse-init',['git','sparse-checkout','init','--no-cone'],WT);capture('sparse-set',['git','sparse-checkout','set','--no-cone','--stdin'],WT,patterns);capture('sparse-read-tree',['git','read-tree','-mu','HEAD'],WT)
for x in rows:
 data=(WT/x['path']).read_bytes();assert len(data)==x['bytes'] and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==x['git_blob'],x['path']
plan=json.loads((PKG/'seed-reference-plan.json').read_text());extras=[ROOT/x['path'] for x in plan['official_five_inputs'][1:]+plan['retrieval_receipt']]
inputs=sorted(PKG.iterdir())+extras+[B/'C02-S2-forward-profile-clarification/clarification.md',B/'C02-S2-forward-profile-clarification/controller-root-decision.json',B/'C02-S2-K-root-dispatch/root-release.json']
copied=[]
for p in inputs:
 relative=p.relative_to(ROOT);dest=WT/relative;assert not dest.exists();data=p.read_bytes();dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest);assert dest.read_bytes()==data;copied.append({'path':str(relative),'bytes':len(data),'sha256':sha(data)})
# Include newly admitted evidence in sparse patterns so later recovery cannot hide it.
patterns+=(''.join('/'+x['path']+'\n' for x in copied)).encode();(OUT/'sparse-with-seed.txt').write_bytes(patterns);capture('sparse-with-seed',['git','sparse-checkout','set','--no-cone','--stdin'],WT,patterns)
capture('seed-add',['git','add','--sparse','--']+[x['path'] for x in copied],WT);staged=capture('seed-staged',['git','diff','--cached','--name-only'],WT).decode().splitlines();assert set(staged)=={x['path'] for x in copied}
capture('seed-commit',['git','commit','-m','docs: seed released C02 S2 K core source task'],WT);head=capture('seed-head',['git','rev-parse','HEAD'],WT).decode().strip();assert capture('seed-product-diff',['git','diff','--name-only',BASE,head,'--','podcast/tools','scripts','package.json','package-lock.json'],WT)==b''
capture('seed-push',['git','push','--set-upstream','origin',BRANCH],WT);remote=capture('seed-remote',['git','ls-remote','--heads','origin',BRANCH],WT).decode().split();assert remote==[head,'refs/heads/'+BRANCH]
allocated=sum(p.stat().st_blocks*512 for p in WT.rglob('*') if p.is_file());assert allocated<=54497280
result={'schema':'c02-s2-k-seed/v1','at':now(),'base':BASE,'seed_commit':head,'branch':BRANCH,'worktree':str(WT),'remote_exact':True,'sparse_Git_files':len(rows),'sparse_git_blob_bytes':sum(x['bytes'] for x in rows),'allocated_file_bytes':allocated,'bounded_seed_inputs':copied,'bounded_seed_bytes':sum(x['bytes'] for x in copied),'no_partial_source_applied':True,'controller_source_authorship':False,'product_diff':[],'protection_before':before};dump(OUT/'seed-receipt.json',result);dump(OUT/'sparse-materialized-pins.json',{'reference':BASE,'files':rows});print(json.dumps({k:result[k] for k in ['seed_commit','branch','sparse_Git_files','allocated_file_bytes','bounded_seed_bytes','remote_exact']},ensure_ascii=False))

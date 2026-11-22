from pathlib import Path
import json,subprocess,hashlib,datetime,shutil
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');B=ROOT/'podcast/review/system-completion-2026-10-24';PKG=B/'C02-S2-K2-R2-work-order';OUT=Path(__file__).resolve().parent;WT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024');OLD='180a40a2473928508e1120386d5d4a38150d5a07';BRANCH='p3/calendar-normal-k2-20261024';TREE='ff2314212c87f4554cf91533548caf40976a644e'
def sha(b):return hashlib.sha256(b).hexdigest()
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def dump(n,d):(OUT/n).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def cap(n,args,input=None):
 t=now();p=subprocess.run(args,cwd=WT,input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE);(OUT/(n+'.stdout')).write_bytes(p.stdout);(OUT/(n+'.stderr')).write_bytes(p.stderr);dump(n+'.json',{'start':t,'end':now(),'argv':args,'cwd':str(WT),'exit':p.returncode,'stdout_sha256':sha(p.stdout),'stderr_sha256':sha(p.stderr)});assert p.returncode==0,(n,p.returncode);return p.stdout
release=PKG/'root-seed-release.json';data=release.read_bytes();assert len(data)==3781 and sha(data)=='f4c7b8ba50aa7b8a19577185e087b5b643ca05ca61e5fb8066c2a83c9b4ead4e';r=json.loads(data);assert r['decision']=='SEED_RELEASE' and r['native_starting_index_tree']==TREE
assert cap('pre-seed-head',['git','rev-parse','HEAD']).decode().strip()==OLD;cap('pre-seed-full-dirty',['git','status','--porcelain=v2','--untracked-files=all','--branch']);cap('pre-seed-all-refs',['git','show-ref','--head']);assert cap('pre-seed-unstaged',['git','diff','--name-only'])==b''
index={l.split('\t',1)[1]:tuple(l.split('\t',1)[0].split()[:2]) for l in cap('pre-seed-index',['git','ls-files','--stage']).decode().splitlines()};tree={l.split('\t',1)[1]:(l.split('\t',1)[0].split()[0],l.split('\t',1)[0].split()[2]) for l in subprocess.check_output(['git','ls-tree','-r',TREE],cwd=WT,text=True).splitlines()};assert index==tree
native=json.loads((B/'C02-S2-K2-R1-normal-root-dispatch/controller/candidate-recovery.json').read_text());nativepaths={x['path'] for x in native['actual_files']};assert len(nativepaths)==16 and set(cap('pre-seed-native-staged',['git','diff','--cached','--name-only']).decode().splitlines())==nativepaths
for x in r['product_scope']+r['readonly_entire_files']:
 data=(WT/x['path']).read_bytes();assert len(data)==x['bytes'] and sha(data)==x['sha256']
# Only small exact work-order, seed release/prompt and six original Pi artifacts; do not run them in oldOUTPUT.
inputs=[PKG/'work-order-draft.md',PKG/'draft-manifest.json',release,PKG/'author-prompt.md']+[B/'C02-S2-K2-R1-pi-reject-review'/n for n in ['report.md','native-public-final.md','probe.mjs','results.json','execution.json','summary.json']]
for x in json.loads((PKG/'draft-manifest.json').read_text())['read_references_pinned']:
 p=B/x['path'];data=p.read_bytes();assert len(data)==x['bytes'] and sha(data)==x['sha256']
patterns=(B/'C02-S2-K2-R1-normal-root-dispatch/controller/sparse-final-required-inputs.txt').read_bytes()+(''.join('/'+x['path']+'\n' for x in native['actual_files'])).encode()+(''.join('/'+str(p.relative_to(ROOT))+'\n' for p in inputs)).encode();(OUT/'sparse-with-seed.txt').write_bytes(patterns);cap('sparse-required',['git','sparse-checkout','set','--no-cone','--stdin'],patterns)
copied=[]
for p in inputs:
 rel=str(p.relative_to(ROOT));dest=WT/rel;assert not dest.exists(),rel;data=p.read_bytes();dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest);assert dest.read_bytes()==data;copied.append({'path':rel,'bytes':len(data),'sha256':sha(data)})
cap('seed-add-metadata',['git','add','--sparse','--']+[x['path'] for x in copied]);staged=set(cap('seed-all-staged-paths',['git','diff','--cached','--name-only']).decode().splitlines());assert staged==nativepaths|{x['path'] for x in copied}
# Mandatory actual-index gate: release + every prompt-critical metadata path must be in the seed itself.
for x in copied:assert cap('input-index-'+str(copied.index(x)),['git','show',':'+x['path']])==(ROOT/x['path']).read_bytes()
for x in native['actual_files']:
 data=(WT/x['path']).read_bytes();assert len(data)==x['bytes'] and sha(data)==x['sha256'];assert subprocess.check_output(['git','rev-parse',':'+x['path']],cwd=WT,text=True).strip()==x['git_blob']
cap('seed-commit',['git','commit','-m','docs: seed K2 R2 from explicitly unaccepted native R1 progress']);head=cap('seed-head',['git','rev-parse','HEAD']).decode().strip();prod=cap('seed-product-paths',['git','diff','--name-only',OLD,head,'--','podcast/tools']).decode().splitlines();assert set(prod)=={x['path'] for x in native['actual_files'] if x['path'].startswith('podcast/tools/')}
cap('seed-push',['git','push','origin',BRANCH]);assert cap('seed-remote',['git','ls-remote','--heads','origin',BRANCH]).decode().split()==[head,'refs/heads/'+BRANCH]
oldseed=json.loads((B/'C02-S2-K2-R1-normal-root-dispatch/controller/seed-receipt.json').read_text());allinputs=oldseed['bounded_seed_inputs']+copied
receipt={'schema':'c02-k2-r2-native-unaccepted-seed/v1','at':now(),'seed_commit':head,'parent_seed':OLD,'native_starting_index_tree':TREE,'startingpoint_status':'UNACCEPTED_NATIVE_R1_EXACT_NOT_SOURCE_ADOPTED','native_authored_prior_paths':native['actual_files'],'controller_product_delta':[],'branch':BRANCH,'same_existing_WT':str(WT),'remote_exact':True,'bounded_seed_inputs':allinputs,'new_metadata_only_inputs':copied,'new_metadata_bytes':sum(x['bytes'] for x in copied),'product_paths_from_native_only':prod,'protected_readonly':r['readonly_entire_files'],'allocated_file_bytes_snapshot':sum(p.stat().st_blocks*512 for p in WT.rglob('*') if p.is_file()),'Cloud_submitted':False,'SUBMIT_RELEASE_required':True};dump('seed-receipt.json',receipt);print(json.dumps({'seed':head,'remote_exact':True,'new_metadata_bytes':receipt['new_metadata_bytes'],'native_inherited16_exact':True,'controller_product_delta':[],'Cloud':False}))

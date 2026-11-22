"""Controller-only exact native patch recovery; no product authoring or ref advance."""
from pathlib import Path
import hashlib,json,subprocess,datetime,re,shutil
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');OUT=Path(__file__).resolve().parent;WT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024');PKG=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-K2-normal-work-order';BASE='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
def sha(b):return hashlib.sha256(b).hexdigest()
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def dump(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def capture(n,a,input=None):
 t=now();p=subprocess.run(a,cwd=WT,input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE);(OUT/(n+'.stdout')).write_bytes(p.stdout);(OUT/(n+'.stderr')).write_bytes(p.stderr);dump(OUT/(n+'.json'),{'start':t,'end':now(),'argv':a,'cwd':str(WT),'exit':p.returncode,'stdout':{'bytes':len(p.stdout),'sha256':sha(p.stdout)},'stderr':{'bytes':len(p.stderr),'sha256':sha(p.stderr)}});assert p.returncode==0,(n,p.returncode,p.stderr.decode());return p.stdout
def git(*a):return subprocess.check_output(['git',*a],cwd=WT)
assert not (OUT/'candidate-recovery.json').exists(),'already recovered; preserve'
d=json.loads((OUT/'dispatch.json').read_text());assert len(d['tasks'])==1;task=d['tasks'][0];assert 'READY' in task['last_status']['native_stdout'];raw=(OUT/'native-full.diff').read_bytes();assert sha(raw)==task['native_full_diff']['sha256'] and task['native_full_diff']['exit']==0
s=json.loads((PKG/'scope-pins.json').read_text());release=json.loads((ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-K2-R4-source-work-order/root-seed-release.json').read_text());allowed=set(release['allow_product_paths']);prefix=release['author_evidence_dir']+'/'
sections=re.split(rb'(?m)^diff --git ',raw)[1:];changes=[]
for section in sections:
 head=section.split(b'\n',1)[0].decode();assert head.startswith('a/') and ' b/' in head,head
 a,b=head.split(' b/',1);a=a[2:];assert a==b and (b in allowed or b.startswith(prefix)),b
 m=re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)',section);assert m and len(m[2])==40,b
 changes.append({'path':b,'native_new_blob':m[2].decode()})
assert len(changes)==len({x['path'] for x in changes});assert all(x['native_new_blob']!='0'*40 for x in changes),'deletion not authorized'
seed=json.loads((OUT/'seed-receipt.json').read_text());assert git('rev-parse','HEAD').decode().strip()==seed['seed_commit'];assert git('diff','--cached','--name-only')==b''
# Include every seed evidence path; never hide original inputs during sparse recovery.
patterns=(OUT/'sparse-with-seed.txt').read_bytes()+(''.join('/'+x['path']+'\n' for x in changes)).encode();capture('recover-sparse',['git','sparse-checkout','set','--no-cone','--stdin'],patterns)
capture('native-apply-check',['git','apply','--check','--index',str(OUT/'native-full.diff')]);capture('native-apply',['git','apply','--index',str(OUT/'native-full.diff')])
actual=[]
for x in changes:
 p=WT/x['path'];data=p.read_bytes();blob=git('rev-parse',':'+x['path']).decode().strip();assert blob==x['native_new_blob'];actual.append({'path':x['path'],'bytes':len(data),'sha256':sha(data),'git_blob':blob})
 if x['path'].startswith(prefix):
  target=OUT/'native-author-originals'/x['path'][len(prefix):];target.parent.mkdir(parents=True,exist_ok=True);assert not target.exists();shutil.copyfile(p,target);assert target.read_bytes()==data
for x in json.loads((OUT/'prompt-referenced-seed-files.json').read_text())['required_seed_files']:
 if x['path'] in allowed: continue
 data=(WT/x['path']).read_bytes();assert len(data)==x['bytes'] and sha(data)==x['sha256'],x['path']
protected=[]
for x in s['protected']:
 blob=git('rev-parse',':'+x['path']).decode().strip();assert blob==x['git_blob'],x['path'];protected.append({'path':x['path'],'git_blob':blob,'same_as84ee':True})
for x in [x for x in release['source_pins_verified'] if x['readonly']]:
 data=(WT/x['path']).read_bytes(); assert len(data)==x['bytes'] and sha(data)==x['sha256'],x['path']
assert git('diff','--name-only',seed['seed_commit']).decode().splitlines()==sorted(x['path'] for x in changes),'all dirty source/evidence must equal native diff'
tree=capture('candidate-write-tree',['git','write-tree']).decode().strip();assert git('rev-parse','HEAD').decode().strip()==seed['seed_commit']
result={'schema':'c02-s2-k2-r4-source-native-candidate-seal/v1','at':now(),'task':task['task_id'],'base':BASE,'seed':seed['seed_commit'],'candidate_tree':tree,'source_seal_kind':'EXACT_INDEX_TREE_AND_NATIVE_BLOBS_NO_REF_ADVANCE','native_full_diff':{'bytes':len(raw),'sha256':sha(raw)},'scope_all_allowed':True,'actual_files':actual,'protected':protected,'seed_inputs_exact':True,'controller_product_authorship':False,'ref_advanced':False,'tests_run':0,'source_accepted':False,'completion_verdict':'PENDING_AUTHOR_REPORT_AND_REQUIRED_EVIDENCE_READ'};dump(OUT/'candidate-recovery.json',result);print(json.dumps({'task':task['task_id'],'files':len(actual),'protected_exact':len(protected),'candidate_tree':tree,'ref_advanced':False}))

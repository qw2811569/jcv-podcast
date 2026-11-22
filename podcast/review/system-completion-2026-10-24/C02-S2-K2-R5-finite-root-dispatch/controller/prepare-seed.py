from pathlib import Path
import subprocess,json,hashlib,datetime,shutil
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');B=ROOT/'podcast/review/system-completion-2026-10-24';PKG=B/'C02-S2-K2-R5-finite-work-order';O=Path(__file__).resolve().parent;WT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024');OLD='6aedc34c59e8fd6b7478b98dfc7be18d97c05f0c';TREE='0b59b426fe37715d752a23e3b00543b2524caf86';BRANCH='p3/calendar-normal-k2-20261024';BASE='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
def sha(d):return hashlib.sha256(d).hexdigest()
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def dump(n,v):(O/n).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def git(*a):return subprocess.check_output(['git',*a],cwd=WT)
def cap(n,a,input=None):
 t=now();q=subprocess.run(a,cwd=WT,input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE);(O/(n+'.stdout')).write_bytes(q.stdout);(O/(n+'.stderr')).write_bytes(q.stderr);dump(n+'.json',dict(start=t,end=now(),argv=a,exit=q.returncode,stdout_sha256=sha(q.stdout),stderr_sha256=sha(q.stderr)));assert q.returncode==0,(n,q.returncode);return q.stdout
assert not (O/'seed-receipt.json').exists();rr=(PKG/'root-seed-release.json').read_bytes();assert len(rr)==7875 and sha(rr)=='5ee73fb52f592317868ab14fb1ba56b45c700f69cd6007d00e632b994e47f1c8';r=json.loads(rr);assert r['starting_head']==OLD and r['starting_native_tree']==TREE
assert cap('pre-seed-head',['git','rev-parse','HEAD']).decode().strip()==OLD;cap('pre-seed-full-dirty',['git','status','--porcelain=v2','--untracked-files=all','--branch']);cap('pre-seed-all-refs',['git','show-ref','--head']);assert git('diff','--name-only')==b'' and git('write-tree').decode().strip()==TREE
native=json.loads((B/'C02-S2-K2-R4-source-root-dispatch/controller/candidate-recovery.json').read_text());nativepaths={x['path'] for x in native['actual_files']};assert len(nativepaths)==13 and set(git('diff','--cached','--name-only').decode().splitlines())==nativepaths
for x in r['source_pins']:
 d=(WT/x['path']).read_bytes();assert len(d)==x['bytes'] and sha(d)==x['sha256'] and git('rev-parse',':'+x['path']).decode().strip()==x['git_blob']
inputs=[PKG/n for n in ['work-order-draft.md','case-appendix.json','code-map.json','draft-manifest.json','root-seed-release.json','author-prompt.md','pi16-reference-projection.json']]
for x in r['references']:
 p=WT/x['path'] if x.get('origin')=='R4_NATIVE_UNACCEPTED' else ROOT/x['path'];d=p.read_bytes();assert len(d)==x['bytes'] and sha(d)==x['sha256']
 if not (WT/x['path']).exists():inputs.append(p)
 else:assert (WT/x['path']).read_bytes()==d
patterns=(B/'C02-S2-K2-R4-source-root-dispatch/controller/sparse-with-seed.txt').read_bytes()+(''.join('/'+x['path']+'\n' for x in native['actual_files'])).encode()+(''.join('/'+str(p.relative_to(ROOT))+'\n' for p in inputs)).encode();(O/'sparse-with-seed.txt').write_bytes(patterns);cap('sparse-required',['git','sparse-checkout','set','--no-cone','--stdin'],patterns)
copied=[]
for p in inputs:
 rel=str(p.relative_to(ROOT));dest=WT/rel;assert not dest.exists(),rel;d=p.read_bytes();dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest);assert dest.read_bytes()==d;copied.append(dict(path=rel,bytes=len(d),sha256=sha(d)))
cap('seed-add-metadata',['git','add','--sparse','--']+[x['path'] for x in copied]);assert set(git('diff','--cached','--name-only').decode().splitlines())==nativepaths|{x['path'] for x in copied}
for x in copied:assert git('show',':'+x['path'])==(ROOT/x['path']).read_bytes()
for x in native['actual_files']:
 d=(WT/x['path']).read_bytes();assert len(d)==x['bytes'] and sha(d)==x['sha256'] and git('rev-parse',':'+x['path']).decode().strip()==x['git_blob']
cap('seed-commit',['git','commit','-m','docs: seed K2 R5 finite from explicitly unaccepted native R4 progress']);head=git('rev-parse','HEAD').decode().strip();assert git('diff',head,TREE,'--','podcast/tools')==b'';cap('seed-push',['git','push','origin',BRANCH]);remote=cap('seed-remote',['git','ls-remote','--heads','origin',BRANCH]).decode().strip();assert remote.split()==[head,'refs/heads/'+BRANCH]
prior=json.loads((B/'C02-S2-K2-R4-source-root-dispatch/controller/prompt-referenced-seed-files.json').read_text());req={x['path']:x.get('role','prior input') for x in prior['required_seed_files']}
for x in copied:req[x['path']]='R4 work order/release/prompt and required original references'
for x in native['actual_files']:req[x['path']]='native R3 UNACCEPTED source/evidence exact'
allnative={}
for round in ['R1','R2','R3','R4']:
 for x in json.loads((B/(f'C02-S2-K2-{round}-normal-root-dispatch/controller/candidate-recovery.json' if round!='R4' else 'C02-S2-K2-R4-source-root-dispatch/controller/candidate-recovery.json')).read_text())['actual_files']:allnative[x['path']]=x
rows=[]
for rel,role in sorted(req.items()):
 d=git('show',head+':'+rel);oid=git('rev-parse',head+':'+rel).decode().strip();assert d==(WT/rel).read_bytes()
 if rel in allnative:
  x=allnative[rel];assert len(d)==x['bytes'] and sha(d)==x['sha256'] and oid==x['git_blob'];expected='UNACCEPTED native R1/R2/R3 exact original'
 elif rel.startswith(('podcast/tools/','podcast/data/','podcast/ep58/')) or rel=='podcast/episode-registry.json':assert d==git('show',BASE+':'+rel);expected='accepted84ee Git blob'
 else:assert d==(ROOT/rel).read_bytes();expected='root original exact'
 rows.append(dict(path=rel,role=role,expected_from=expected,bytes=len(d),sha256=sha(d),git_blob=oid,Git_and_physical_exact=True))
prompt=next(x for x in rows if x['path'].endswith('/C02-S2-K2-R5-finite-work-order/author-prompt.md'));assert prompt['bytes']<=6500
c=dict(schema='c02-k2-r5-finite-required-seed-census/v1',at=now(),seed=head,branch=BRANCH,accepted_root_base=BASE,startingpoint_UNACCEPTED_native_tree=TREE,prompt=prompt,required_seed_files=rows,required_count=len(rows),missing=[],remote_readback=remote,controller_source_authorship=False,author_evidence_prefix=r['new_author_evidence'],new_Cloud_submitted=False,root_SUBMIT_RELEASE_required=True);dump('prompt-referenced-seed-files.json',c)
s=dict(schema='c02-k2-r5-finite-native-unaccepted-seed/v1',at=now(),seed_commit=head,parent_seed=OLD,native_starting_index_tree=TREE,native_authored_prior_paths=native['actual_files'],startingpoint_status='R4_NATIVE_UNACCEPTED_NOT_ADOPTED',controller_product_delta=[],branch=BRANCH,remote_exact=True,new_metadata_only_inputs=copied,new_metadata_bytes=sum(x['bytes'] for x in copied),readonly=[x for x in r['source_pins'] if x['role']=='READONLY'],allocated_file_bytes_snapshot=sum(p.stat().st_blocks*512 for p in WT.rglob('*') if p.is_file()),Cloud_submitted=False,SUBMIT_RELEASE_required=True);dump('seed-receipt.json',s)
print(json.dumps(dict(seed=head,required=len(rows),prompt_bytes=prompt['bytes'],prompt_sha256=prompt['sha256'],census_sha256=sha((O/'prompt-referenced-seed-files.json').read_bytes()),metadata_bytes=s['new_metadata_bytes'],allocated=s['allocated_file_bytes_snapshot'],remote_exact=True,Cloud=False,controller_source_delta=[])))

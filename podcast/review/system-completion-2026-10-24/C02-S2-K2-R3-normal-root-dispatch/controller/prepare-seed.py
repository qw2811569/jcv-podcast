from pathlib import Path
import json,subprocess,hashlib,datetime,shutil
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');B=ROOT/'podcast/review/system-completion-2026-10-24';PKG=B/'C02-S2-K2-R3-work-order';OUT=Path(__file__).resolve().parent;WT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024');OLD='5ec97fa61caf7bc8279687403f26100913c09b8c';BRANCH='p3/calendar-normal-k2-20261024';TREE='6a122fe8b57f4ffdaa8d375e627e6b62b3efe0e6';BASE='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
def sha(b):return hashlib.sha256(b).hexdigest()
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def dump(n,d):(OUT/n).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def cap(n,args,input=None):
 t=now();p=subprocess.run(args,cwd=WT,input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE);(OUT/(n+'.stdout')).write_bytes(p.stdout);(OUT/(n+'.stderr')).write_bytes(p.stderr);dump(n+'.json',{'start':t,'end':now(),'argv':args,'cwd':str(WT),'exit':p.returncode,'stdout_sha256':sha(p.stdout),'stderr_sha256':sha(p.stderr)});assert p.returncode==0,(n,p.returncode);return p.stdout
def git(*args):return subprocess.check_output(['git',*args],cwd=WT)
assert not (OUT/'seed-receipt.json').exists(),'existing seed preserved'
rraw=(PKG/'root-seed-release.json').read_bytes();assert len(rraw)==4553 and sha(rraw)=='4aa6c9a4953ae70ae4936b2ecba373fb6c11083c06704ddeb3f971d0ce37a764';r=json.loads(rraw);assert r['decision']=='SEED_RELEASE' and r['current_head']==OLD and r['native_starting_index_tree']==TREE
assert cap('pre-seed-head',['git','rev-parse','HEAD']).decode().strip()==OLD
cap('pre-seed-full-dirty',['git','status','--porcelain=v2','--untracked-files=all','--branch']);cap('pre-seed-all-refs',['git','show-ref','--head']);assert cap('pre-seed-unstaged',['git','diff','--name-only'])==b'';assert git('write-tree').decode().strip()==TREE
native=json.loads((B/'C02-S2-K2-R2-normal-root-dispatch/controller/candidate-recovery.json').read_text());nativepaths={x['path'] for x in native['actual_files']};assert len(nativepaths)==13 and set(cap('pre-seed-native-staged',['git','diff','--cached','--name-only']).decode().splitlines())==nativepaths
final=json.loads((PKG/'final-manifest.json').read_text())
for x in final['source_pins']:
 data=(WT/x['path']).read_bytes();assert len(data)==x['bytes'] and sha(data)==x['sha256'];assert git('rev-parse',':'+x['path']).decode().strip()==x['git_blob']
for x in final['references']:
 data=(ROOT/x['path']).read_bytes();assert len(data)==x['bytes'] and sha(data)==x['sha256']
pi=B/'C02-S2-K2-R2-pi-review';pim=json.loads((pi/'manifest.json').read_text())
inputs=[PKG/n for n in ['work-order.md','final-manifest.json','root-seed-release.json','author-prompt.md']]+[pi/n for n in [*pim['files'],'manifest.json']]
for n,x in pim['files'].items():
 d=(pi/n).read_bytes();assert len(d)==x['bytes'] and sha(d)==x['sha256']
patterns=(B/'C02-S2-K2-R2-normal-root-dispatch/controller/sparse-with-seed.txt').read_bytes()+(''.join('/'+x['path']+'\n' for x in native['actual_files'])).encode()+(''.join('/'+str(p.relative_to(ROOT))+'\n' for p in inputs)).encode();(OUT/'sparse-with-seed.txt').write_bytes(patterns);cap('sparse-required',['git','sparse-checkout','set','--no-cone','--stdin'],patterns)
copied=[]
for p in inputs:
 rel=str(p.relative_to(ROOT));dest=WT/rel;assert not dest.exists(),rel;data=p.read_bytes();dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest);assert dest.read_bytes()==data;copied.append({'path':rel,'bytes':len(data),'sha256':sha(data)})
cap('seed-add-metadata',['git','add','--sparse','--']+[x['path'] for x in copied]);assert set(cap('seed-all-staged-paths',['git','diff','--cached','--name-only']).decode().splitlines())==nativepaths|{x['path'] for x in copied}
for x in copied:assert git('show',':'+x['path'])==(ROOT/x['path']).read_bytes()
for x in native['actual_files']:
 data=(WT/x['path']).read_bytes();assert len(data)==x['bytes'] and sha(data)==x['sha256'];assert git('rev-parse',':'+x['path']).decode().strip()==x['git_blob']
cap('seed-commit',['git','commit','-m','docs: seed K2 R3 from explicitly unaccepted native R2 progress']);head=cap('seed-head',['git','rev-parse','HEAD']).decode().strip();assert git('diff',head,TREE,'--','podcast/tools')==b''
cap('seed-push',['git','push','origin',BRANCH]);assert cap('seed-remote',['git','ls-remote','--heads','origin',BRANCH]).decode().split()==[head,'refs/heads/'+BRANCH]
# Full required-input census extends the previous exact55, retaining history as readonly references.
prior=json.loads((B/'C02-S2-K2-R2-normal-root-dispatch/controller/prompt-referenced-seed-files.json').read_text());required={x['path']:x.get('role','prior input') for x in prior['required_seed_files']}
for x in copied:required[x['path']]='R3 work-order/release/prompt and original Pi sealed evidence'
for x in native['actual_files']:required[x['path']]='native R2 UNACCEPTED exact startingpoint/evidence'
allnative={}
for round in ['R1','R2']:
 for x in json.loads((B/f'C02-S2-K2-{round}-normal-root-dispatch/controller/candidate-recovery.json').read_text())['actual_files']:allnative[x['path']]=x
rows=[]
for rel,role in sorted(required.items()):
 d=git('show',head+':'+rel);oid=git('rev-parse',head+':'+rel).decode().strip();assert (WT/rel).read_bytes()==d
 if rel in allnative:
  x=allnative[rel];assert len(d)==x['bytes'] and sha(d)==x['sha256'] and oid==x['git_blob'];expected='original native UNACCEPTED R1/R2 exact'
 elif rel.startswith(('podcast/tools/','podcast/data/','podcast/ep58/')) or rel=='podcast/episode-registry.json':assert d==git('show',BASE+':'+rel);expected='accepted84ee Git blob'
 else:assert d==(ROOT/rel).read_bytes();expected='root original exact'
 rows.append(dict(path=rel,role=role,expected_from=expected,bytes=len(d),sha256=sha(d),git_blob=oid,Git_and_physical_exact=True))
prompt=next(x for x in rows if x['path'].endswith('/C02-S2-K2-R3-work-order/author-prompt.md'))
census=dict(schema='c02-k2-r3-prompt-required-seed-census/v1',at=now(),seed=head,branch=BRANCH,accepted_root_base=BASE,startingpoint_UNACCEPTED_native_tree=TREE,controller_source_authorship=False,prompt=prompt,required_seed_files=rows,required_count=len(rows),missing=[],old_Pi_OUTPUT_readonly=True,author_evidence_prefix=r['evidence_prefix'],new_Cloud_submitted=False,root_SUBMIT_RELEASE_required=True);dump('prompt-referenced-seed-files.json',census)
receipt=dict(schema='c02-k2-r3-native-unaccepted-seed/v1',at=now(),seed_commit=head,parent_seed=OLD,native_starting_index_tree=TREE,startingpoint_status='UNACCEPTED_NATIVE_R2_EXACT_NOT_SOURCE_ADOPTED',native_authored_prior_paths=native['actual_files'],controller_product_delta=[],branch=BRANCH,same_existing_WT=str(WT),remote_exact=True,new_metadata_only_inputs=copied,new_metadata_bytes=sum(x['bytes'] for x in copied),protected_readonly=r['readonly_entire_files'],allocated_file_bytes_snapshot=sum(p.stat().st_blocks*512 for p in WT.rglob('*') if p.is_file()),Cloud_submitted=False,SUBMIT_RELEASE_required=True,required_input_census='prompt-referenced-seed-files.json');dump('seed-receipt.json',receipt)
print(json.dumps(dict(seed=head,remote_exact=True,metadata_bytes=receipt['new_metadata_bytes'],required=len(rows),prompt_sha256=prompt['sha256'],census_sha256=sha((OUT/'prompt-referenced-seed-files.json').read_bytes()),controller_product_delta=[],Cloud=False)))

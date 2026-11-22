import pathlib,subprocess,json,hashlib,datetime
ROOT=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');WT=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024');MAIN=pathlib.Path('/home/chenkuichen/app/jcv-podcast')
P='podcast/review/system-completion-2026-10-24/';D=P+'C02-S2-K3-R5-bootstrap-root-dispatch/';OUT=ROOT/D/'controller'
def git(*a,cwd=WT):return subprocess.check_output(['git',*a],cwd=cwd)
def sha(b):return hashlib.sha256(b).hexdigest()
def dump(n,x):(OUT/n).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def pin(p,b):return {'path':p,'bytes':len(b),'sha256':sha(b),'git_blob':subprocess.check_output(['git','hash-object','--stdin'],cwd=WT,input=b).decode().strip()}
r=json.loads((ROOT/(P+'C02-S2-K3-R5-bootstrap-work-order/root-seed-release.json')).read_bytes());prov=json.loads((WT/(D+'seed-inputs/provenance.json')).read_bytes())
new=[P+'C02-S2-K3-R5-bootstrap-work-order/work-order.md',P+'C02-S2-K3-R5-bootstrap-work-order/root-seed-release.json']+[f['path'] for f in r['references']]+[D+'seed-inputs/provenance.json',D+'seed-inputs/author-prompt.md']
required=[f['path'] for f in r['source_pins']]+new
assert git('rev-parse','HEAD').decode().strip()==r['starting_head'];assert git('branch','--show-current').decode().strip()==r['branch']
assert not git('diff','--name-only').strip()
assert git('diff','--cached','--name-only').decode().splitlines()==sorted(set(new+[f['path'] for f in prov['R4_original_21_blobs']]))
for f in r['source_pins']+r['references']+prov['R4_original_21_blobs']:
 b=(WT/f['path']).read_bytes();assert len(b)==f['bytes'] and sha(b)==f['sha256'];assert git('show',':'+f['path'])==b
 if 'git_blob' in f:assert pin(f['path'],b)['git_blob']==f['git_blob']
for p in new[:10]:assert (WT/p).read_bytes()==(ROOT/p).read_bytes()
b=(WT/'podcast/tools/lib/run-child.test.mjs').read_bytes()
for f in r['readonly_regions']:assert sha(b[f['offset']:f['offset']+f['bytes']])==f['sha256']
roothead=git('rev-parse','HEAD',cwd=ROOT).decode().strip();mainhead=git('rev-parse','HEAD',cwd=MAIN).decode().strip();mainref=subprocess.run(['git','symbolic-ref','-q','HEAD'],cwd=MAIN,capture_output=True,text=True)
before={'root_head':roothead,'main_checkout_head':mainhead,'main_symbolic_ref':mainref.stdout.strip() or None,'main_symbolic_ref_exit':mainref.returncode,'source_native_exact':True,'readonly_exact':True,'native_original_count':21,'required_count':len(required),'cloud_submitted':False}
dump('precommit.json',before)
for name,args in [('seed-commit',['git','commit','-m','chore: seal K3 R5 bootstrap fail-closed native seed']),('seed-push',['git','push','origin',r['branch']])]:
 t=datetime.datetime.now(datetime.timezone.utc).isoformat();p=subprocess.run(args,cwd=WT,capture_output=True);(OUT/(name+'.stdout')).write_bytes(p.stdout);(OUT/(name+'.stderr')).write_bytes(p.stderr);dump(name+'.json',{'argv':args,'start':t,'end':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exit':p.returncode});assert p.returncode==0
seed=git('rev-parse','HEAD').decode().strip();remote=git('ls-remote','--heads','origin','refs/heads/'+r['branch']).decode().strip();assert remote.split()[0]==seed
entries=[]
for p in required:
 b=git('show',seed+':'+p);assert b==(WT/p).read_bytes();f=pin(p,b);assert git('rev-parse',seed+':'+p).decode().strip()==f['git_blob'];f.update(gitshow_exact=True,physical_exact=True);entries.append(f)
for f in prov['R4_original_21_blobs']:assert git('show',seed+':'+f['path'])==(WT/f['path']).read_bytes()
assert git('diff','--name-only',prov['R4_native_tree'],seed,'--','podcast/tools').strip()==b''
products=git('diff','--name-only',prov['accepted_base'],seed,'--','podcast/tools').decode().splitlines();assert products==['podcast/tools/lib/run-child.mjs','podcast/tools/lib/run-child.test.mjs']
assert not git('diff','--name-only').strip() and not git('diff','--cached','--name-only').strip()
assert git('rev-parse','HEAD',cwd=ROOT).decode().strip()==roothead and git('rev-parse','HEAD',cwd=MAIN).decode().strip()==mainhead
census={'seed':seed,'count':len(entries),'entries':entries,'R4_native_21_gitshow_exact':True};dump('required-input-census.json',census)
summary={**before,'stage':'SEED_PUSHED_WAITING_ROOT_GITSHOW_SUBMIT_RELEASE','seed':seed,'remote':remote,'branch':r['branch'],'worktree':str(WT),'R4_native_21_preserved':True,'product_delta_vs_R4_native':[],'combined_product_paths_vs_accepted84':products,'controller_product_authorship':False,'prompt':next(x for x in entries if x['path'].endswith('author-prompt.md')),'required_census':str(OUT/'required-input-census.json'),'untracked_untouched':git('ls-files','--others','--exclude-standard').decode().splitlines(),'cloud_submitted':False};dump('seed-summary.json',summary);print(json.dumps(summary,ensure_ascii=False,indent=2))

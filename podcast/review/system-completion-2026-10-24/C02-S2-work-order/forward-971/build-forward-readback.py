from pathlib import Path,PurePosixPath
import subprocess,json,hashlib,re,collections,datetime,posixpath
ROOT=Path.cwd();BASE='e4989b023263120d6d7c4f9f15d6d3a5c683f1a3';NEW='971691f800e2b5c4cb8dc481cc950674c3032e4b';OWN=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-work-order';OUT=OWN/'forward-971'
def git(*a):return subprocess.check_output(['git',*a])
def dump(n,d):(OUT/n).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def pin(b):return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
# Original v2 pins remain immutable. Read/compare, never rewrite originals.
package=json.loads((OWN/'review-package-v2.json').read_text());sealed=[]
for x in package['own_input_pins']:
 p=ROOT/x['path'];b=p.read_bytes();sealed.append({'path':x['path'],**pin(b),'matches_sealed_v2':pin(b)=={k:x[k] for k in ['bytes','sha256']}})
assert all(x['matches_sealed_v2'] for x in sealed)
old=json.loads((OWN/'source-preservation-v2.json').read_text());forward=[]
for x in old['checks']:
 p=x['path'];before=git('show',f'{BASE}:{p}');after=git('show',f'{NEW}:{p}');current=(ROOT/p).read_bytes();forward.append({'path':p,'before':{'commit':BASE,**pin(before)},'after':{'commit':NEW,**pin(after)},'changed':before!=after,'current_exact_new':current==after})
changed=[x for x in forward if x['changed']];assert {x['path'] for x in changed}=={'podcast/tools/post-close-trigger.sh','podcast/tools/post-close-trigger.test.mjs'};assert all(x['current_exact_new'] for x in forward)
(OUT/'shared-two-accepted.diff').write_bytes(git('diff','--binary',BASE,NEW,'--',*[x['path'] for x in changed]))
dump('forward-source-pins.json',{'schema':'c02-s2-forward-accepted-pins/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'accepted_before':BASE,'accepted_after':NEW,'current_head':git('rev-parse','HEAD').decode().strip(),'remote_ref':git('rev-parse','origin/p3/system-completion-r2-20261024').decode().strip(),'pin_count':len(forward),'changed_count':len(changed),'unchanged_count':len(forward)-len(changed),'shared_two':changed,'all75':forward,'all_current_exact_971':True,'v2_own_pins_unchanged':sealed,'production_edits':0,'git_ref_mutations':0})
# Suggested exact sparse set: static import/path closure, explicit small genuine
# fixture families and recursively pinned historical JSON references. No WT is made.
entries={}
for row in git('ls-tree','-r','-l',NEW).decode().splitlines():
 head,p=row.split('\t',1);parts=head.split()
 if parts[1]=='blob':entries[p]={'mode':parts[0],'oid':parts[2],'bytes':int(parts[3])}
cache={};reasons=collections.defaultdict(set);queue=[];unresolved=[];externals=set()
def raw(p):
 if p not in cache:cache[p]=git('show',f'{NEW}:{p}')
 return cache[p]
def add(p,why):
 p=posixpath.normpath(p)
 if p in entries:
  if p not in reasons:queue.append(p)
  reasons[p].add(why)
  return True
 return False
scope=json.loads((OWN/'source-scope-v2.json').read_text());tests=json.loads((OWN/'validation-plan-v2.json').read_text())
for p in scope['production_hunk_allowlist_proposed']:add(p,'proposed producer/writer entry')
for p in tests['full_focused_union_files']:add(p,'focused test entry (existing at971)')
for p in ['AGENTS.md','CLAUDE.md','INDEX.md','package.json','package-lock.json','podcast/INDEX.md','podcast/episode-registry.json','podcast/tools/episode-types.json','docs/contracts/trading-calendar-sources-v2.md']:
 add(p,'entry/runtime config (readonly)')
# Small canonical fixture families preserve directory enumeration and original bytes.
for p in entries:
 if any(p.startswith(pre) for pre in ['podcast/tools/fixtures/research-mainline/','podcast/data/strategy-evaluation/','podcast/vendor/fonts/','podcast/vendor/portfolio-dashboard/']):add(p,'explicit small fixture/directory enumeration family')
for p in ['podcast/ep52/research-mainline-shadow-issuance.json','podcast/ep54/research-mainline-shadow-issuance.json','podcast/ep52/research-mainline-codex-2026-09-04.md','podcast/ep52/research-mainline-claude-2026-09-04.md','podcast/ep52/research-mainline-mutual-review-2026-09-04.md','podcast/ep58/下週族群風向/twse-holiday-schedule.json','podcast/ep58/forecast-contracts.json']:
 add(p,'explicit real test fixture source from source read')
bybase=collections.defaultdict(list)
for p in entries:bybase[posixpath.basename(p)].append(p)
imports=re.compile(r'''(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s*)['"]([^'"\n]+)['"]''')
literals=re.compile(r'''['"]([^'"\n]{1,220})['"]''')
allowed_ext={'.mjs','.js','.cjs','.json','.sh','.py','.md','.html','.css','.csv','.txt','.toml','.yaml','.yml','.sql','.ts'}
while queue:
 p=queue.pop(0)
 if not p.startswith('podcast/tools/') or PurePosixPath(p).suffix not in {'.mjs','.js','.cjs','.sh','.py','.ts'}:continue
 if entries[p]['bytes']>2*1048576:
  unresolved.append({'file':p,'kind':'large source: deferred bounded read'});continue
 try:text=raw(p).decode()
 except UnicodeDecodeError:continue
 parent=posixpath.dirname(p)
 for spec in imports.findall(text):
  if not spec.startswith('.'):
   if not spec.startswith('node:'):externals.add(spec)
   continue
  target=posixpath.normpath(posixpath.join(parent,spec));found=False
  for candidate in [target,target+'.mjs',target+'.js',target+'.json',target+'/index.mjs',target+'/index.js']:
   found=add(candidate,'import:'+p) or found
  if not found:unresolved.append({'file':p,'literal':spec,'kind':'unresolved import; may be synthetic fixture'} )
 for lit in literals.findall(text):
  if any(c in lit for c in ['\n','${','://','\\']) or lit.startswith('node:') or len(lit)>200:continue
  suffix=PurePosixPath(lit).suffix
  if suffix not in allowed_ext:continue
  # Resolve known rooted repo and podcast-relative references, file-relative imports,
  # and unique basenames. Generic generated output names stay out of real episodes.
  candidates=[lit,posixpath.join('podcast',lit),posixpath.normpath(posixpath.join(parent,lit))]
  for candidate in candidates:
   if candidate.startswith('podcast/review/') or candidate.startswith('podcast/tools/fixtures/') and candidate not in reasons:continue
   if candidate in entries and entries[candidate]['bytes']>2*1048576:
    unresolved.append({'file':p,'literal':candidate,'kind':'large dynamic fixture: source-read before sparse expansion'});continue
   add(candidate,'literal:'+p)
  if '/' not in lit and len(bybase.get(lit,[]))==1:
   target=bybase[lit][0]
   if target.startswith(('podcast/tools/','podcast/data/strategy-evaluation/')):add(target,'unique-basename literal:'+p)
# Bounded genuine historical refs: only explicit small index/issuance fixtures;
# stop before whole history/raw recursion. Referenced files are inventory pins.
for p in ['podcast/ep52/research-mainline-shadow-issuance.json','podcast/ep54/research-mainline-shadow-issuance.json','podcast/data/strategy-evaluation/research-mainline-shadow-index.json']:
 if p not in entries:continue
 v=json.loads(raw(p))
 def walk(v):
  if isinstance(v,dict):
   c=v.get('path')
   if isinstance(c,str):
    target='podcast/'+c
    if target in entries and entries[target]['bytes']<=2*1048576:add(target,'explicit JSON fixture ref:'+p)
    elif target in entries:unresolved.append({'file':p,'literal':target,'kind':'large historical ref deferred; do not recursively copy history'})
   for value in v.values():walk(value)
  elif isinstance(v,list):
   for value in v:walk(value)
 walk(v)
# Existing tests use fs.cpSync(SOURCE/tools), so include all production code (not
# unrelated test/evidence fixtures) to cover computed child CLI names conservatively.
for p in entries:
 if p.startswith('podcast/tools/') and PurePosixPath(p).suffix in {'.mjs','.js','.py','.sh','.json'} and '.test.' not in p and '/fixtures/' not in p and '/testlib/' not in p:
  # Only list as fallback expansion; keep suggested minimal closure separate.
  pass
paths=sorted(reasons);pins=[{'path':p,**entries[p],'sha256':hashlib.sha256(raw(p)).hexdigest() if entries[p]['bytes']<=2*1048576 else None,'reasons':sorted(reasons[p])} for p in paths]
# Exact non-cone sparse patterns; do not run git sparse-checkout here.
patterns=['/'+p for p in paths]
(OUT/'suggested-sparse-patterns.txt').write_text('\n'.join(patterns)+'\n')
# Explicit official readback source references required for new truthful fixtures.
# They are a bounded addition later, not imported recursively from historical reviews.
official=['podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/'+name for name in ['root-direct-official-source-readback.json','twse-existing-authority-url-native.body','tpex-existing-authority-url-native.body','twse-existing-native-extraction-reused.txt','tpex-existing-authority-text.html']]
official_refs=[]
for p in official:
 b=(ROOT/p).read_bytes();official_refs.append({'path':p,**pin(b),'tracked_at_971':p in entries,'disposition':'later seed bounded exact input copy/reference, only if root adopts design; not copied now'})
newpaths=sorted(set(scope['new_paths']+scope['proposed_new_direct_tests']))
missing=[p for p in tests['full_focused_union_files'] if p not in entries]
assert set(missing)==set(tests['new_test_files_proposed_not_existing'])
# Dynamic dependencies cannot be proven complete by regex. Preserve named concerns.
dynamic=[
 {'source':'podcast/tools/run-research-mainline-job.test.mjs:69-86,189-210','requirement':'policy dir iteration, real EP52 memo/source_refs, source index refs; explicitly seeded and bounded direct JSON refs; further computed dependencies remain preflight obligations'},
 {'source':'podcast/tools/testlib/research-card-integration-fixture.mjs:379-388','requirement':'directory enumeration of research-mainline policies/authorities; entire strategy-evaluation small family retained'},
 {'source':'podcast/tools/testlib/friday-generation-authority-fixture.mjs:80-83','requirement':'fs.cpSync(SOURCE/tools), physical fonts and node_modules link; exact sparse subset copies subset, computed child CLI names need normalcaller preflight after future checkout'},
 {'source':'computed path.join/template strings in actual tests and child CLI/module loaders','requirement':'static closure is recommendation only, no runtime/fixture-setup proof; future sparse tree must resolve computed paths before baseline/authoring; missing dependency must be added readonly and recorded, not stubbed'},
 {'source':'new forward bundle/binding/fence tests (5 files absent at971)','requirement':'not-yet-authored imports/fixtures cannot be closed now; rootPi final scope decides, add only actual required paths to seed then repin'},
 {'source':'normal producer external Python/Chrome/model/notion transports','requirement':'Python packages/Chrome/system fonts/Node24 deps are environment references, not repo files; only existing zero-live injected test transports, no install/VM/paid/live call'}
]
summary={'schema':'c02-s2-sparse-dependency-recommendation/v1','status':'READONLY_STATIC_RECOMMENDATION_NOT_CREATED_OR_RUNTIME_VERIFIED','accepted_reference':NEW,'entry_test_count':43,'existing_entry_tests':38,'future_test_files':missing,'proposed_existing_producer_writer_count':41,'suggested_tracked_files':len(pins),'suggested_blob_bytes':sum(x['bytes'] for x in pins),'suggested_blob_MiB':round(sum(x['bytes'] for x in pins)/1048576,3),'exact_noncone_patterns':'suggested-sparse-patterns.txt','closure_pins':'dependency-closure-pins.json','external_package_imports':sorted(externals),'required_new_owned_paths_after_design_adoption':newpaths,'bounded_official_input_references':official_refs,'dynamic_edges_to_verify':dynamic,'unresolved_static_imports':unresolved,'fallback_if_computed_tools_unresolved':'root may choose readonly expansion /podcast/tools/ only (946 files, 39409406B at971), still no full900MB tree; record actual extra paths and avoid copying whole historical review/episode trees','dependency_cache':'reuse matching existing Node24/Ajv8.20.0 package-lock mapping through allowed launcher/dependency hook; no copied node_modules and no full install','graph_boundary':'jcv-podcast-temp-review generation2026-10-07 tools/vendor excluded; source read fallback; no reindex','no_source_or_git_ref_mutation':True,'new_worktrees':0,'historical_raw_copies':0}
dump('dependency-closure-pins.json',{'schema':'c02-s2-static-sparse-file-pins/v1','reference':NEW,'files':pins})
dump('sparse-dependency-recommendation.json',summary)
print(json.dumps({'changed75':[x['path'] for x in changed],'unchanged75':73,'sparse_files':len(pins),'sparse_bytes':summary['suggested_blob_bytes'],'sparse_MiB':summary['suggested_blob_MiB'],'unresolved_imports':len(unresolved),'future_tests':missing},ensure_ascii=False))

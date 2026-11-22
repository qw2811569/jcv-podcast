#!/usr/bin/env python3
"""Root mechanically preserves both accepted parents and seals conflict-only inputs."""
import importlib.util,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('root_dispatch',HERE/'dispatch-cloud.py');d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
unit='default-r2-test-conflict';out=HERE/'cloud'/unit;out.mkdir(exist_ok=True)
assert not (out/'input-selection.json').exists()
left='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458';right='61be6aef29358dc57aba4f2d418f32c22cb59350';merge='e90fc6bc813e268b610d90e13248ac904ed36a66'
protected=d.protected();meta=HERE/'cloud-inputs'/unit;mapping=json.loads((meta/'payload/auto-merge-26-paths.json').read_bytes())
assert mapping['merge_result_tree']==merge
source=d.git('show',merge+':podcast/tools/ep62-reselection.test.mjs');assert d.sha(source)=='a1ac6539809d78e007040c8618e76681420b4f42ec52d0ac77063591cb68dedd'
parent=d.git('commit-tree',merge,'-p',left,'-p',right,stdin=b'chore(podcast): preserve rejected conflict input over accepted default and R2\n').decode().strip()
d.git('update-ref','refs/archive/p3-default-r2-unresolved-input-20261027',parent,'0'*40)
capture=HERE/'cloud-workorders'/(unit+'.capture.json')
config={'unit':'podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/'+unit,'engine':'node-test','source_paths':mapping['v1_recorder_source_paths'],'dev_tests':['podcast/tools/ep62-reselection.test.mjs'],'final_tests':['podcast/tools/ep62-reselection.test.mjs']}
assert len(config['source_paths'])==37
for path in config['source_paths']:assert d.git('ls-tree',merge,'--',path),path
d.put(capture,config);raw=capture.read_bytes();capture_sha=d.sha(raw)
rel=lambda x:str(x.relative_to(d.ROOT))
bundle=HERE/'cloud-workorders'/(unit+'-input-bundle.md')
text='# Root lossless default/R2 merge input\n\nRead the full original workorder and all ten pinned files below under the exact seed. These are complete named Git originals, not a checkout of historical episodes. Original markers remain unaccepted input; owner resolves only test header.\n\n'
manifest=json.loads((meta/'bundle-manifest.json').read_bytes())
for item in manifest['files']:
 file=meta/'payload'/item['path'];body=file.read_bytes();assert len(body)==item['bytes'] and d.sha(body)==item['sha256']
 text+='- `'+rel(file)+'` '+str(len(body))+'B SHA256 '+d.sha(body)+'\n'
text+='\nBefore merge-input parent '+parent+'; parents '+left+' and '+right+'; tree '+merge+'. Native4 not present; Root separately adopts accepted H1 later. Complete original default four commits and84 ancestry retained.\n'
bundle.write_text(text)
controller=rel(HERE/'node-source-capture.py');bootstrap=rel(HERE/'bootstrap-v1-source-capture.py')
workorder=HERE/'cloud-workorders'/(unit+'.md');release=HERE/'cloud-workorders'/(unit+'-root-release.md')
command='python3 -I -B '+controller+' --manifest '+rel(capture)+' --manifest-sha256 '+capture_sha+' --stage '
boot='python3 -I -B '+bootstrap+' --manifest '+rel(capture)+' --manifest-sha256 '+capture_sha+' --dependency-ref '+parent
release.write_text(f'''# Root release: default/R2 single test-header conflict

Execute now. Read `{rel(workorder)}` ({workorder.stat().st_size}B SHA256 {d.sha(workorder.read_bytes())}) and `{rel(bundle)}` in this seed, including all ten complete pinned payload files. Before parent `{parent}` has both accepted84 and D ancestors, but its marker-containing merge tree is NOT accepted source. You are not alone: preserve other owners. Never launch a model/agent/task or change any path outside the one test header and this named proof output.

Owner is only `podcast/tools/ep62-reselection.test.mjs`, original marker header lines1–8. Combine after/beforeEach/test plus original gate hook. Original merge-result suffix beginning `import assert` stays exact SHA a9569bc7874377f87f0586e827817dd8d63e1e6308e045b7ac53768f5c6d8780. Other25 merged paths,37 captured pins, seven protected CI pins and M1 body remain exact. No product/domain/other test/package/CI/guard mutation. No new stub/skip/expected change. Input bundle has all original versions and case/assert AST census.

Root v1 recorder unchanged10700B SHA5d21e60b614e0396d514d2f1fde98f4ca8182f1154d2de976a5cc3d8a7e02dc8; capture manifest `{rel(capture)}` {len(raw)}B SHA256 {capture_sha}. First run Root metadata seed exclusion (zero suite):

```bash
{boot}
```

Resolve header before launching a known marker syntax error. At most4dev plus1final, all complete original ep62 suite with same37 paths and fixed argv, no standalone check/import/probe or filtered case. Metadata node --version allowed. Exact suite commands:

```bash
{command}dev
{command}final
```

Capture full real default Node reporter stdout/stderr/footer/actual exit; no NODE_OPTIONS/reporter flags. Do not stop at first RED. Use remaining dev only for a concrete header-only correction; missing dependencies/domain/suffix needs STOP to Root. Final source seals, then no edits or launches. All old tickets/caps remain stopped and unchanged.

Stage only the one owner file plus this unit's manifest.sealed.json, used dev-N/final.intent.json/outcome.json, actual archive/<stage>.tar.gz.base64 and archive/<stage>.manifest.json, and final-source-seal.json when used. Do not add directories/-A/raw/capture.lock/temp/other parents. Full archive payloads must be actually committed and byte-restorable. After explicit stage run this metadata-only check (cached limit4000000B):

```bash
{boot} --stage-check
```

Failure/overlimit preserves originals and stops, no delete/retry/new unit. Do not push/create PR/trigger CI. Done only exact single test header delta + successful complete final/no skip/cancel/todo + full source/37pins/archive/raw stream receipts. Root independently reads source/whole25 auto-merges and original Pi reviews; this is not H2/native/formal acceptance.
''')
files=[workorder,capture,release,bundle,HERE/'node-source-capture.py',HERE/'node-source-capture-v2.py',HERE/'bootstrap-v1-source-capture.py',meta/'bundle-manifest.json',*[meta/'payload'/x['path']for x in manifest['files']]]
index=out/'input.index';assert not index.exists();env=dict(d.ENV,GIT_INDEX_FILE=str(index));d.git('read-tree',parent,env=env);rows=[]
for file in files:
 b=file.read_bytes();path=rel(file);oid=d.git('hash-object','-w','--stdin',stdin=b).decode().strip();d.git('update-index','--add','--cacheinfo','100644',oid,path,env=env);rows.append({'path':path,'bytes':len(b),'sha256':d.sha(b),'product':False})
tree=d.git('write-tree',env=env).decode().strip();commit=d.git('commit-tree',tree,'-p',parent,stdin=b'chore(podcast): seal bounded default R2 test-header construction\n').decode().strip();d.git('update-ref','refs/archive/p3-default-r2-test-conflict-input-20261027',commit,'0'*40)
assert d.protected()==protected
d.put(out/'input-selection.json',{'at_utc':d.now(),'input_commit':commit,'tree':tree,'unaccepted_merge_parent':parent,'merge_tree':merge,'accepted_parent_ancestors':[left,right],'files':rows,'source_accepted':False,'product_overlay_root_authored':False,'protected_same':True,'capture_sha256':capture_sha,'whole_worktree_copies':0});index.unlink()
print(json.dumps({'input_commit':commit,'tree':tree,'merge_parent':parent,'capture_sha256':capture_sha,'release':rel(release),'bundle':rel(bundle)}))

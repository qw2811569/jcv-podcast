#!/usr/bin/env python3
"""Root freezes narrow-accepted independent tests for separate product authors."""
import importlib.util,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('root_dispatch',HERE/'dispatch-cloud.py');d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
protected=d.protected()
specs=[
 ('desktop-k-product-local','desktop-k-contract-tests-v2','desktop-k-contract-tests-v2-data3.capture.json',['podcast/tools/lib/podcast-native-writer.mjs','podcast/tools/lib/podcast-native-json.mjs'],'desktop-k-product-corrective.md',32000000),
 ('desktop-raw-io-product','desktop-raw-contract-tests-v2','desktop-raw-contract-tests-v2.capture.json',['podcast/tools/podcast-apps-transport.py','podcast/tools/podcast-apps-transport.README.md'],'desktop-raw-io-product-corrective.md',8000000)]
for unit,testunit,capture_name,owners,order_name,limit in specs:
 out=HERE/('local-products'if unit.endswith('local')else'cloud')/unit;out.mkdir(parents=True,exist_ok=True);assert not (out/'input-selection.json').exists()
 testroot=HERE/'local-conformance'/testunit;source=testroot/'source';old=json.loads((HERE/'cloud-workorders'/capture_name).read_bytes());receipt=json.loads((testroot/'root-framework-final-readback.json').read_bytes())
 index=out/'input.index';assert not index.exists();env=dict(d.ENV,GIT_INDEX_FILE=str(index));d.git('read-tree',old['dependency_ref'],env=env);rows=[]
 for path,pin in receipt['test_pins'].items():
  raw=(source/path).read_bytes();assert d.sha(raw)==pin['sha256'];oid=d.git('hash-object','-w','--stdin',stdin=raw).decode().strip();d.git('update-index','--add','--cacheinfo','100644',oid,path,env=env);rows.append({'path':path,'bytes':len(raw),'sha256':d.sha(raw),'role':'frozen_independent_diagnostic_test'})
 files=[HERE/'cloud-workorders'/order_name,HERE/'triad/conformance-v2-final-source-review/report.md']
 for file in files:
  raw=file.read_bytes();path=str(file.relative_to(d.ROOT));oid=d.git('hash-object','-w','--stdin',stdin=raw).decode().strip();d.git('update-index','--add','--cacheinfo','100644',oid,path,env=env);rows.append({'path':path,'bytes':len(raw),'sha256':d.sha(raw),'role':'Root_workorder_or_original_Pi_boundary'})
 tree=d.git('write-tree',env=env).decode().strip();dependency=d.git('commit-tree',tree,'-p',old['dependency_ref'],stdin=('chore(podcast): freeze independent diagnostics for '+unit+'\n').encode()).decode().strip()
 c=dict(old,unit='podcast/review/system-completion-2026-10-26/desktop-ready/product-results/'+unit,max_dev=4,source_owner_paths=owners,snapshot_paths=owners,dependency_ref=dependency,require_all_cases_pass=True,outbound_limit_bytes=limit)
 capture=HERE/'cloud-workorders'/(unit+'.capture.json');d.put(capture,c);raw=capture.read_bytes();oid=d.git('hash-object','-w','--stdin',stdin=raw).decode().strip();d.git('update-index','--add','--cacheinfo','100644',oid,str(capture.relative_to(d.ROOT)),env=env)
 release=HERE/'cloud-workorders'/(unit+'-root-release.md')
 command='python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture-v2.py --manifest '+str(capture.relative_to(d.ROOT))+' --manifest-sha256 '+d.sha(raw)
 scope='LOCAL Codex product construction; source writing allowed now, ZERO test/validation launch until a separate Root GO. K diagnostics are narrow, so Root additionally requires the named acceptance supplement/source obligations before final acceptance.'if unit.endswith('local')else'Execute now as a real Codex Cloud product unit. This is the first273B IO checkpoint only, not full durable transport/runtime acceptance.'
 body=f'''# Root product release: {unit}

{scope}

Read full `{str((HERE/'cloud-workorders'/order_name).relative_to(d.ROOT))}` and original Pi narrow-boundary report `podcast/review/system-completion-2026-10-26/desktop-ready/triad/conformance-v2-final-source-review/report.md` from this exact seed. PLACEHOLDER fields in the preparatory workorder are replaced by THIS sealed release/manifest/dependency; do not invent another source ref. Accepted independent test hashes are in Root input selection. Product before remains unaccepted, every original source/test cap and RED preserved.

You own ONLY {', '.join('`'+x+'`'for x in owners)}. You are not alone; never revert another owner's work. Tests, helpers, golden/expected data, controller, accepted dependencies, workflows, package and all other paths READ ONLY. Do not launch a model/agent/Cloud task. Do not edit tests for PASS. No model/provider/live credentials/production/Notion/VM/schedule operations.

Root dependency ref `{dependency}` includes the exact frozen diagnostic source. Capture `{str(capture.relative_to(d.ROOT))}` SHA256 {d.sha(raw)}. Fixed v2 controller21301B SHA73c6155703cb592c1be8ffb2ba8ffe983f1857b36a4cf6652cc7d4ece623125a. All {len(c['source_paths'])} declared source paths, the same complete test list and {len(c['required_cases'])} semantic case IDs on every suite; raw archives/pins/stdio/real PID/UTC/footer preserved.

Before source edits, execute the Root metadata seed bootstrap, zero suite:

```bash
python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/bootstrap-conformance-capture.py --manifest {str(capture.relative_to(d.ROOT))} --manifest-sha256 {d.sha(raw)}
```

At most4dev plus1final, not automatic retries. No separate syntax/import/probe/filter or hidden run. All actual launches count; same complete suite every time; collect natural footer even RED. Correct concrete product defects within owned paths; a real test/observer/fixture error goes to Root and stops, cannot be converted to a product defect or patched by this author. In particular K writeSync/dirfd/other legal IO observation limitations from Pi must not force a less-safe implementation merely to fit the observer.

When launch is authorized, only these commands:

```bash
{command} --mode capture --stage dev
{command} --mode capture --stage final
```

Before final ask Root for source/evidence review inside the existing task, without ending it or launching another model. After final no source edits or launches. Full same-root source before/after/current must match. Products require all diagnostic cases PASS plus the stated independent source/normal obligations; K59 alone is not exclusive oracle. Raw14 PASS is only IO checkpoint; durable/large/UNKNOWN/reconcile/NOOP/receive/CLI remains held, not silently dropped.

Stage ONLY named owner paths and this unit's manifest.sealed.json, each used dev-N/final intent/outcome, corresponding full archive payload/manifests, and final-source-seal when final used. No git add-A/directory/raw/capture.lock/temp; exact cached allowlist and binary diff limit {limit}B. Keep every original, no deletion/failed old ticket reset. Run metadata admission after explicit stage (save its full JSON to a proof-adjacent file outside cached allowlist, print only a small summary; no giant token dump). Commit only owned source/required exact proof paths, no push/PR/CI.

```bash
{command} --mode admission --stage final
```

Readiness/source/runtime/native/desktop/human/formal remain separate. Root/Pi source acceptance is required; do not self-declare acceptance or expand into P0/durable work.
'''
 release.write_text(body);b=release.read_bytes();oid=d.git('hash-object','-w','--stdin',stdin=b).decode().strip();d.git('update-index','--add','--cacheinfo','100644',oid,str(release.relative_to(d.ROOT)),env=env)
 tree=d.git('write-tree',env=env).decode().strip();commit=d.git('commit-tree',tree,'-p',dependency,stdin=('chore(podcast): seal bounded '+unit+' construction\n').encode()).decode().strip();ref='refs/archive/p3-'+unit+'-input-20261027';d.git('update-ref',ref,commit,'0'*40);assert d.protected()==protected
 d.put(out/'input-selection.json',{'at_utc':d.now(),'unit':unit,'input_commit':commit,'tree':tree,'dependency_ref':dependency,'original_before_dependency':old['dependency_ref'],'frozen_diagnostic_tests':rows,'capture':str(capture.relative_to(d.ROOT)),'capture_sha256':d.sha(raw),'owner_paths':owners,'products_accepted':False,'diagnostic_test_acceptance':'original Pi ACCEPT_NARROW; not exclusive full acceptance oracle','write_only_until_root_launch_go':unit.endswith('local'),'protected_same':True,'whole_worktree_copies':0})
 index.unlink();print(json.dumps({'unit':unit,'input_commit':commit,'dependency_ref':dependency,'capture_sha256':d.sha(raw),'release':str(release.relative_to(d.ROOT))}))

#!/usr/bin/env python3
"""Root-only input/capture metadata sealing; no product/test execution or worktree."""
import argparse, importlib.util, json, os
from pathlib import Path

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('root_dispatch',HERE/'dispatch-cloud.py')
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
p=argparse.ArgumentParser(allow_abbrev=False)
p.add_argument('--unit',required=True,choices=['desktop-k-contract-tests','desktop-raw-contract-tests'])
p.add_argument('--capture-plan',required=True,type=Path)
p.add_argument('--input',action='append',required=True,type=Path)
a=p.parse_args();unit=a.unit;out=HERE/'cloud'/unit
assert not (out/'input-selection.json').exists()
before=json.loads((out/'before-selection.json').read_bytes())
specification=json.loads(a.capture_plan.read_bytes())
plan=specification['capture_plan'] if 'capture_plan' in specification else specification['capture_manifest_fields_for_root']
required={'unit','engine','max_dev','source_paths','source_owner_paths','snapshot_paths','dependency_ref','dev_tests','final_tests','required_cases','golden_case_ids','require_all_cases_pass','outbound_limit_bytes'}
assert required <= set(plan)
assert plan['max_dev']==1 and plan['require_all_cases_pass'] is False
assert plan['unit'].endswith('/'+unit)
assert plan['dev_tests']==plan['final_tests']
protected=d.protected();index=out/'input.index';assert not index.exists()
env=dict(d.ENV,GIT_INDEX_FILE=str(index))
d.git('read-tree',before['commit'],env=env)
inputs=[HERE/'node-source-capture-v2.py',HERE/'node-source-capture-v2.README.md',HERE/'bootstrap-conformance-capture.py',HERE/'owner-directive.md',*a.input]
files=[]
for item in inputs:
 if item.is_dir():files.extend(sorted(x for x in item.rglob('*') if x.is_file()))
 else:files.append(item)
rows=[]
for file in dict.fromkeys(x.resolve() for x in files):
 assert not file.is_symlink()
 path=str(file.relative_to(d.ROOT))
 assert path.startswith('podcast/review/system-completion-2026-10-26/desktop-ready/')
 raw=file.read_bytes();oid=d.git('hash-object','-w','--stdin',stdin=raw).decode().strip()
 d.git('update-index','--add','--cacheinfo','100644',oid,path,env=env)
 rows.append({'path':path,'bytes':len(raw),'sha256':d.sha(raw),'blob':oid,'product':False})
tree=d.git('write-tree',env=env).decode().strip()
dependency=d.git('commit-tree',tree,'-p',before['commit'],stdin=('chore(podcast): freeze independent '+unit+' dependency originals\n').encode()).decode().strip()
# Dependencies are tied to actual Git blobs. Only future test-author files are absent.
for path in set(plan['source_paths'])-set(plan['source_owner_paths']):
 assert d.git('ls-tree','-z',dependency,'--',path), 'Missing dependency: '+path
manifest={k:plan[k] for k in required};manifest['dependency_ref']=dependency
workorders=HERE/'cloud-workorders'
capture_path=workorders/(unit+'.capture.json')
d.put(capture_path,manifest)
capture_raw=capture_path.read_bytes();capture_sha=d.sha(capture_raw)
source_workorder=workorders/(unit+'.md');source_bundle=workorders/(unit+'-input-bundle.md')
if not source_bundle.exists():source_bundle=workorders/'desktop-raw-contract-input-bundle.md'
release=workorders/(unit+'-root-release.md')
rel=lambda x:str(x.relative_to(d.ROOT))
controller=rel(HERE/'node-source-capture-v2.py');bootstrap=rel(HERE/'bootstrap-conformance-capture.py')
command='python3 -I -B '+controller+' --manifest '+rel(capture_path)+' --manifest-sha256 '+capture_sha
bootstrap_command='python3 -I -B '+bootstrap+' --manifest '+rel(capture_path)+' --manifest-sha256 '+capture_sha
body=f'''# Root release: {unit}

Execute this independent TEST-ONLY unit now. All product source is READ ONLY. You are not alone; preserve other owners. Do not launch another model, agent or Cloud task. The original capped source tickets remain terminal; this is a separately reviewed test-framework checkpoint, not a product rerun/adoption.

Read the full pinned original workorder `{rel(source_workorder)}` ({source_workorder.stat().st_size}B SHA256 {d.sha(source_workorder.read_bytes())}) and full input bundle `{rel(source_bundle)}` ({source_bundle.stat().st_size}B SHA256 {d.sha(source_bundle.read_bytes())}). Both are present in the seed. Root before commit `{before['commit']}`, dependency originals `{dependency}`. Before tree contains only the two rejected products over accepted84, no old wrong selftest entry. Their hashes remain exact. Accepted code and goldens are immutable Git dependencies. Do not alter the capture manifest/controller/bootstrap or use old selftests.

Controller v2 21,301B SHA256 73c6155703cb592c1be8ffb2ba8ffe983f1857b36a4cf6652cc7d4ece623125a. Capture manifest `{rel(capture_path)}` {len(capture_raw)}B SHA256 {capture_sha}. Only the following new source files belong to you:
'''
body+=''.join('- `'+x+'`\n' for x in manifest['source_owner_paths'])
body+=f'''
Root metadata seed bootstrap, before test edits or launches; writes only the exact raw ignore rule in this Cloud checkout (never main):

```bash
{bootstrap_command}
```

Read the v2 README before authoring. Create the whole test/fixture closure and all {len(manifest['required_cases'])} required case IDs before running. No filtered suite, separate compile/import probe, hidden run or preliminary test invocation. All product code and immutable expected/golden files stay read only. Goldens must PASS first; true candidate violations may be EXPECTED_RED; unreachable later boundaries are NOT_REACHED. Syntax/load/fixture failures are HARNESS_ERROR. Preserve first actual breakpoint, full original bytes and cleanup. No candidate validator supplies expected values.

Exactly ONE harness dev plus ONE baseline final, same complete new closure. These are the only test launch commands, in order:

```bash
{command} --mode capture --stage dev
{command} --mode capture --stage final
```

If dev has HARNESS_ERROR, missing case evidence, uncontrolled process or incomplete streams, STOP and return originals to Root; do not consume the final as a blind retry. A truthful complete before RED with golden PASS may proceed to final with the same test bytes. Final seals source; no later changes or suite launches. Do not stop at first candidate RED; all independent cases run to footer/exit and save explicit try/finally evidence before fixture teardown. Per-case index must use the exact closed v1 schema and >=1 nonempty true original. Do not invent reached assertions or product acceptance.

Raw is ignored, not staged. Stage each owned source path explicitly plus only `{manifest['unit']}/manifest.sealed.json`, the used dev/final `.intent.json`/`.outcome.json`, corresponding `archive/*.tar.gz.base64` and `archive/*.manifest.json`, and `final-source-seal.json` when final used. Do not stage capture.lock/raw/temp/unknown files; do not use git add -A or a directory wildcard. Archive payloads MUST be actually committed, not metadata-only. Every dependency stays on its original Git blob. Cached binary diff limit {manifest['outbound_limit_bytes']}B. If over limit preserve files and STOP; do not delete evidence or resubmit.

After explicit staging, one metadata admission command (zero test launch), for final if used, else dev-1:

```bash
{command} --mode admission --stage final
```

Metadata admission PASS only admits framework evidence; baseline suite exit1 stays actual RED and product acceptance remains0. If only dev used, use --stage dev-1 and omit unused final paths. Commit only admissible complete owned source and lossless proof payloads; return actual invocation counts/status/case states and missing originals. Do not replace framework errors with success flags. No product/CI/formal/Desktop/phone acceptance is implied. Old4dev/final or old3dev/final source counts remain unchanged.
'''
release.write_text(body)
for file in [capture_path,release]:
 raw=file.read_bytes();path=rel(file);oid=d.git('hash-object','-w','--stdin',stdin=raw).decode().strip()
 d.git('update-index','--add','--cacheinfo','100644',oid,path,env=env)
 rows.append({'path':path,'bytes':len(raw),'sha256':d.sha(raw),'blob':oid,'product':False})
tree=d.git('write-tree',env=env).decode().strip()
commit=d.git('commit-tree',tree,'-p',dependency,stdin=('chore(podcast): seal Root bounded '+unit+' capture release\n').encode()).decode().strip()
ref='refs/archive/p3-'+unit+'-input-20261027';d.git('update-ref',ref,commit,'0'*40)
assert d.protected()==protected
d.put(out/'input-selection.json',{'at_utc':d.now(),'input_commit':commit,'dependency_ref':dependency,'before_commit':before['commit'],'tree':tree,'ref':ref,'files':rows,'capture_sha256':capture_sha,'required_case_count':len(manifest['required_cases']),'golden_case_ids':manifest['golden_case_ids'],'source_accepted':False,'protected_same':True,'whole_worktree_copies':0})
index.unlink()
print(json.dumps({'unit':unit,'input_commit':commit,'dependency_ref':dependency,'tree':tree,'release':rel(release),'capture_sha256':capture_sha}))

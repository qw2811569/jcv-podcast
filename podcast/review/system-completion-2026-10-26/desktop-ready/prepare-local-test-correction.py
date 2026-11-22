#!/usr/bin/env python3
"""Root creates a tiny selected-source Git projection. No product/test execution."""
import argparse, importlib.util, json, os, subprocess
from pathlib import Path

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('root_dispatch',HERE/'dispatch-cloud.py')
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
p=argparse.ArgumentParser(allow_abbrev=False)
p.add_argument('--original-unit',required=True,choices=['desktop-k-contract-tests','desktop-raw-contract-tests'])
a=p.parse_args();old=a.original_unit;unit=old+'-v2';target=HERE/'local-conformance'/unit
assert not target.exists()
protected=d.protected()
oldmanifest=json.loads((HERE/'cloud-workorders'/(old+'.capture.json')).read_bytes())
c=dict(oldmanifest,unit='podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/'+unit,max_dev=4)
paths=set(c['source_paths'])-set(c['source_owner_paths'])
extras=[HERE/'node-source-capture-v2.py',HERE/'node-source-capture-v2.README.md',HERE/'bootstrap-conformance-capture.py',HERE/'owner-directive.md',HERE/'cloud-workorders'/(old+'.md')]
for f in extras:paths.add(str(f.relative_to(d.ROOT)))
bundle=HERE/'cloud-workorders'/('desktop-k-contract-tests-input-bundle.md'if old.startswith('desktop-k')else'desktop-raw-contract-input-bundle.md')
paths.add(str(bundle.relative_to(d.ROOT)))
source=target/'source';source.mkdir(parents=True)
def git(*args):
 proc=subprocess.run(['git','-C',str(source),*args],stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=d.ENV)
 if proc.returncode:raise RuntimeError(proc.stderr.decode(errors='replace'))
 return proc.stdout
git('init','--quiet','--initial-branch=construction')
common=Path(d.git('rev-parse','--git-common-dir').decode().strip())
if not common.is_absolute():common=d.ROOT/common
(source/'.git/objects/info/alternates').write_text(str(common.resolve()/'objects')+'\n')
git('config','core.sparseCheckout','true')
git('config','core.sparseCheckoutCone','false')
# New owned files and this unit's proof paths are eligible without exposing history.
patterns=['/'+x for x in sorted(paths|set(c['source_owner_paths']))]+['/'+c['unit']+'/']
(source/'.git/info/sparse-checkout').write_text('\n'.join(patterns)+'\n')
git('update-ref','refs/heads/construction',c['dependency_ref'],'0'*40)
git('read-tree','--reset','-u',c['dependency_ref'])
git('remote','add','origin','https://github.com/qw2811569/jcv-podcast.git')
rows=[]
for path in sorted(paths):
 raw=(source/path).read_bytes();expected=d.git('show',c['dependency_ref']+':'+path);assert raw==expected
 rows.append({'path':path,'bytes':len(raw),'sha256':d.sha(raw)})
assert not any((source/path).exists() for path in c['source_owner_paths'])
capture=HERE/'cloud-workorders'/(unit+'.capture.json');d.put(capture,c)
raw=capture.read_bytes();relative=str(capture.relative_to(d.ROOT));(source/relative).write_bytes(raw)
bootstrap=['python3','-I','-B',str(source/'podcast/review/system-completion-2026-10-26/desktop-ready/bootstrap-conformance-capture.py'),'--manifest',relative,'--manifest-sha256',d.sha(raw)]
proc=subprocess.run(bootstrap,cwd=source,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=d.ENV)
assert proc.returncode==0,proc.stderr.decode()
assert d.protected()==protected
receipt={'at_utc':d.now(),'unit':unit,'original_unit':old,'source':str(source),'dependency_ref':c['dependency_ref'],'capture':relative,'capture_sha256':d.sha(raw),'source_owner_paths':c['source_owner_paths'],'required_cases':len(c['required_cases']),'selected_existing_files':rows,'selected_existing_bytes':sum(x['bytes'] for x in rows),'whole_worktree_copy':False,'product_adoption':False,'source_or_test_executions':0,'pi_execution_authorization':'PENDING_ROOT_GO','bootstrap_stdout':proc.stdout.decode(),'bootstrap_stderr':proc.stderr.decode(),'protected_same':True}
d.put(target/'preparation-receipt.json',receipt)
print(json.dumps({k:receipt[k]for k in ['unit','source','dependency_ref','capture','capture_sha256','required_cases','selected_existing_bytes','protected_same']}))

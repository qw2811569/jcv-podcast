#!/usr/bin/env python3
"""Root selected-source materialization for a distinct LOCAL product author."""
import importlib.util,json,subprocess
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('root_dispatch',HERE/'dispatch-cloud.py');d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
unit='desktop-k-product-local';out=HERE/'local-products'/unit;selection=json.loads((out/'input-selection.json').read_bytes());source=out/'source';assert not source.exists()
c=json.loads((HERE/'cloud-workorders'/(unit+'.capture.json')).read_bytes());source.mkdir();protected=d.protected()
def git(*args):
 p=subprocess.run(['git','-C',str(source),*args],stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=d.ENV)
 if p.returncode:raise RuntimeError(p.stderr.decode(errors='replace'))
 return p.stdout
git('init','--quiet','--initial-branch=construction')
common=Path(d.git('rev-parse','--git-common-dir').decode().strip())
if not common.is_absolute():common=d.ROOT/common
(source/'.git/objects/info/alternates').write_text(str(common.resolve()/'objects')+'\n')
git('config','core.sparseCheckout','true');git('config','core.sparseCheckoutCone','false')
paths=set(c['source_paths'])|{'podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture-v2.py','podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture-v2.README.md','podcast/review/system-completion-2026-10-26/desktop-ready/bootstrap-conformance-capture.py','podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-k-product-corrective.md','podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-k-product-local-root-release.md','podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-k-product-local.capture.json','podcast/review/system-completion-2026-10-26/desktop-ready/triad/conformance-v2-final-source-review/report.md'}
(source/'.git/info/sparse-checkout').write_text('\n'.join('/'+x for x in sorted(paths))+'\n/'+c['unit']+'/\n')
git('update-ref','refs/heads/construction',selection['input_commit'],'0'*40);git('read-tree','--reset','-u',selection['input_commit']);git('remote','add','origin','https://github.com/qw2811569/jcv-podcast.git')
rows=[]
for path in sorted(paths):
 b=(source/path).read_bytes();assert b==d.git('show',selection['input_commit']+':'+path);rows.append({'path':path,'bytes':len(b),'sha256':d.sha(b)})
assert d.protected()==protected
receipt={'at_utc':d.now(),'unit':unit,'source':str(source),'input_commit':selection['input_commit'],'dependency_ref':c['dependency_ref'],'capture_sha256':selection['capture_sha256'],'owner_paths':c['source_owner_paths'],'selected_source_files':rows,'selected_bytes':sum(x['bytes']for x in rows),'whole_worktree_copy':False,'products_accepted':False,'source_executions':0,'authorization':'WRITE_ONLY_ZERO_LAUNCH_PENDING_ROOT_COMPLETE_ACCEPTANCE_SCOPE','protected_same':True}
d.put(out/'preparation-receipt.json',receipt);print(json.dumps({k:receipt[k]for k in ['unit','source','selected_bytes','authorization','protected_same']}))

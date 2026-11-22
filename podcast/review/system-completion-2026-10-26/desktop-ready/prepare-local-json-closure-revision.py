#!/usr/bin/env python3
"""Root named closure repair. Preserve the consumed dev and all old receipts."""
import hashlib,importlib.util,json,re,subprocess
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('root_dispatch',HERE/'dispatch-cloud.py');d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
old='desktop-k-contract-tests-v2';newunit=old+'-data1';directory=HERE/'local-conformance'/old
prep=json.loads((directory/'preparation-receipt.json').read_bytes());source=Path(prep['source'])
c=json.loads((source/prep['capture']).read_bytes());oldproof=source/c['unit']
assert sorted(p.name for p in oldproof.glob('*.intent.json'))==['dev-1.intent.json']
prior_raw=(oldproof/'dev-1.outcome.json').read_bytes();prior=json.loads(prior_raw)
assert prior['suite_invocations']==1 and not prior['execution_unknown'] and prior['direct_reaped']
assert not (oldproof/'final.intent.json').exists()
protected=d.protected();literals=set()
for path in c['source_paths']:
 p=source/path
 if p.suffix in ('.mjs','.py'):
  for name in re.findall(r'''['"]([^'"\n]*\.json)['"]''',p.read_text()):literals.add(name.rsplit('/',1)[-1])
rows=[]
for entry in d.git('ls-tree','-rlz',c['dependency_ref'],'--','podcast/tools').split(b'\0'):
 if not entry:continue
 meta,path=entry.split(b'\t');mode,kind,oid,size=meta.split();name=path.decode()
 if kind==b'blob' and name.endswith('.json') and Path(name).name in literals:
  raw=d.git('cat-file','blob',oid.decode());target=source/name
  if target.exists():assert target.read_bytes()==raw
  else:target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(raw);target.chmod(int(mode,8)&0o777)
  rows.append({'path':name,'bytes':len(raw),'sha256':d.sha(raw),'blob':oid.decode()})
assert any(x['path']=='podcast/tools/lib/industry-map-policy.json'for x in rows)
new=dict(c,unit=c['unit']+'-data1',max_dev=1,source_paths=list(dict.fromkeys(c['source_paths']+[x['path']for x in rows])))
capture=HERE/'cloud-workorders'/(newunit+'.capture.json');d.put(capture,new);raw=capture.read_bytes();relative=str(capture.relative_to(d.ROOT));(source/relative).write_bytes(raw)
bootstrap=['python3','-I','-B',str(source/'podcast/review/system-completion-2026-10-26/desktop-ready/bootstrap-conformance-capture.py'),'--manifest',relative,'--manifest-sha256',d.sha(raw)]
p=subprocess.run(bootstrap,cwd=source,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=d.ENV);assert p.returncode==0,p.stderr.decode()
receipt={'at_utc':d.now(),'kind':'ROOT_NAMED_DATA_CLOSURE_REVISION','new_unit':newunit,'same_source_projection':str(source),'old_unit_stopped':old,'old_capture_sha256':prep['capture_sha256'],'old_dev1_outcome_sha256':d.sha(prior_raw),'old_dev_consumed':1,'old_final_consumed':0,'new_max_dev':1,'new_max_final':1,'aggregate_dev_ceiling_now':2,'original_v2_dev_ceiling':4,'ungranted_remaining_dev':2,'all_original_negative_receipts_preserved':True,'new_capture':relative,'new_capture_sha256':d.sha(raw),'new_source_path_count':len(new['source_paths']),'accepted_literal_json_data':rows,'bootstrap':p.stdout.decode(),'source_executions_here':0,'protected_same':d.protected()==protected}
assert receipt['protected_same']
d.put(directory/'data1-root-revision.json',receipt)
d.put(directory/'root-stop-old-go.json',{'at_utc':receipt['at_utc'],'old_unit':old,'decision':'OLD_CAPTURE_GO_REVOKED_DO_NOT_LAUNCH','reason':'Known missing literal JSON input; dev1 preserved/consumed; new named data1 scope only','new_manifest':relative,'new_manifest_sha256':d.sha(raw)})
command='python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture-v2.py --manifest '+relative+' --manifest-sha256 '+d.sha(raw)+' --mode capture --stage '
(directory/'data1-go-commands.md').write_text('Root GO named data1 only; old GO revoked. Prior dev1 consumed and preserved; this revision gets at most1dev+1final, total known dev max2 within original4. No other suite/import/probe. Full same59 semantic cases.\n'+command+'dev\n'+command+'final\n')
print(json.dumps({k:receipt[k]for k in ['new_unit','old_dev_consumed','new_max_dev','new_capture','new_capture_sha256','new_source_path_count','aggregate_dev_ceiling_now','protected_same']}));print('literal_json_files='+str(len(rows)))

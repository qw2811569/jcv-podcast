#!/usr/bin/env python3
"""Root carries all used slots into a named metadata revision; no test execution."""
import argparse,importlib.util,json,subprocess
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('root_dispatch',HERE/'dispatch-cloud.py');d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d)
p=argparse.ArgumentParser(allow_abbrev=False);p.add_argument('--unit',required=True);p.add_argument('--from-manifest',required=True);p.add_argument('--suffix',required=True);p.add_argument('--outbound-limit',type=int);a=p.parse_args()
assert a.unit in ['desktop-k-contract-tests-v2','desktop-raw-contract-tests-v2']
assert a.suffix in ['data2','data3']
directory=HERE/'local-conformance'/a.unit;prep=json.loads((directory/'preparation-receipt.json').read_bytes());source=Path(prep['source'])
c=json.loads((source/a.from_manifest).read_bytes());root=source/'podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results'
prior=[];protected=d.protected()
for folder in sorted(root.glob(a.unit+'*')):
 assert not (folder/'final.intent.json').exists(),'Final already consumed: '+str(folder)
 for intent in sorted(folder.glob('dev-*.intent.json')):
  outcome=intent.with_name(intent.name.replace('.intent.json','.outcome.json'));assert outcome.exists(),'Prior unknown slot'
  raw=outcome.read_bytes();record=json.loads(raw)
  assert not record.get('execution_unknown',True) and record.get('direct_reaped'), 'Prior execution unknown'
  prior.append({'unit':folder.name,'stage':record['stage'],'intent_path':str(intent),'intent_sha256':d.sha(intent.read_bytes()),'outcome_path':str(outcome),'outcome_sha256':d.sha(raw),'actual_launches':record['suite_invocations'],'returncode':record['returncode'],'capture_status':record['capture_status']})
assert len(prior)<4 and prior
newunit=a.unit+'-'+a.suffix;new=dict(c,unit=str(root.relative_to(source))+'/'+newunit,max_dev=1)
if a.outbound_limit is not None:
 assert 4000000<=a.outbound_limit<=32000000
 new['outbound_limit_bytes']=a.outbound_limit
for path in set(c['source_paths'])-set(c['source_owner_paths']):assert (source/path).read_bytes()==d.git('show',c['dependency_ref']+':'+path),path
capture=HERE/'cloud-workorders'/(newunit+'.capture.json');d.put(capture,new);raw=capture.read_bytes();relative=str(capture.relative_to(d.ROOT));(source/relative).write_bytes(raw)
argv=['python3','-I','-B',str(source/'podcast/review/system-completion-2026-10-26/desktop-ready/bootstrap-conformance-capture.py'),'--manifest',relative,'--manifest-sha256',d.sha(raw)]
proc=subprocess.run(argv,cwd=source,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=d.ENV);assert proc.returncode==0,proc.stderr.decode()
receipt={'at_utc':d.now(),'decision':'PREPARED_REQUIRES_ROOT_CODE_REVIEW_GO','new_unit':newunit,'prior_used_dev_slots':len(prior),'prior_actual_suite_launches':sum(x['actual_launches']for x in prior),'prior_records':prior,'original_total_dev_cap':4,'new_max_dev':1,'ungranted_dev_after_this':4-len(prior)-1,'new_max_final':1,'all_prior_final_slots_used':0,'new_capture':relative,'new_capture_sha256':d.sha(raw),'full_source_paths':len(c['source_paths']),'immutable_dependencies_match_git':True,'source_executions_here':0,'protected_same':d.protected()==protected,'bootstrap':proc.stdout.decode()}
assert receipt['protected_same'];d.put(directory/(a.suffix+'-root-revision.json'),receipt)
cmd='python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture-v2.py --manifest '+relative+' --manifest-sha256 '+d.sha(raw)+' --mode capture --stage '
(directory/(a.suffix+'-prepared-commands.md')).write_text('WAIT_ROOT_CODE_REVIEW_GO. All previous capture GOs revoked. Prior '+str(len(prior))+' dev slots remain consumed. New revision at most1dev+1final; aggregate at most'+str(len(prior)+1)+' of4. No standalone launch/probe/import.\n'+cmd+'dev\n'+cmd+'final\n')
print(json.dumps({k:receipt[k]for k in ['new_unit','prior_used_dev_slots','new_max_dev','new_capture_sha256','ungranted_dev_after_this','protected_same']}))

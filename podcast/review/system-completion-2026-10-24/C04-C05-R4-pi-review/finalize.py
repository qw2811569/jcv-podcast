import pathlib,json,gzip,hashlib,subprocess,sys
O=pathlib.Path(__file__).parent;S=json.loads((O/'source-subject.json').read_text());C=pathlib.Path(S['candidate'])
def pin(f):
 b=f.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def save(n,d): (O/n).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
b=gzip.decompress((O/'before.json.gz').read_bytes());assert b==gzip.decompress((O/'after.json.gz').read_bytes());d=json.loads(b)
for group in ['source10','protected','references','all_author_artifacts']:
 for name,r in d[group].items():assert pin(C/name)==r,name
for group in ['controller_inputs','dependencies_locks_and_node']:
 for name,r in d[group].items():
  f=pathlib.Path(name);assert pin(f)=={k:r[k]for k in ['bytes','sha256']},name
  if 'realpath'in r:assert str(f.resolve())==r['realpath']
assert pin(O/'source-subject.json')==d['source_subject']
assert C.resolve()==C
assert subprocess.check_output(['git','--no-optional-locks','-C',str(C),'rev-parse','HEAD']).decode().strip()==S['seal']
assert subprocess.check_output(['git','--no-optional-locks','-C',str(C),'status','--porcelain=v1'])==b''
assert not list((O/'scratch').iterdir())
receipts=[]
for f in sorted(O.glob('*.invocation.json')):
 r=json.loads(f.read_text());assert r['exit']==0
 for v in r['streams'].values():assert pin(O/v['path'])=={k:v[k]for k in ['bytes','sha256']}
 assert int((O/(f.name.removesuffix('.invocation.json')+'.exit')).read_text())==r['exit']
 receipts.append({'invocation':f.name,'argv':r['argv'],'cwd':r['cwd'],'env':r['env'],'exit':r['exit']})
assert len(receipts)==13
cases=json.loads((O/'case-results.json').read_text());assert cases['logical_distinct_cases']==cases['pass']==59 and cases['fail']==0
assert json.loads((O/'summary.json').read_text())['verdict']=='ACCEPT_NARROW'
save('execution-ledger.json',{'verification_invocations':receipts,'finalization':{'argv':[sys.executable,*sys.argv],'cwd':str(pathlib.Path.cwd()),'exit':0,'output':'final-verification.json and evidence-manifest.json; console stdout in tool transcript'},'read_only_exploration':'Actual pwd/hostname/shared-context check/cat/sed/rg/git diff/nl and metadata inspection commands with exits are in thread tool transcript; truncated displays are not claimed complete, full artifact/source/raw rereads drive the receipts.','archives':'before/after.json and source-audit.json losslessly archived; archive receipts retain original bytes/SHA; no test stream overwritten','failure_attempts_this_review':[],'no_extra_model_provider_network_suite_calls':True})
save('final-verification.json',{'head':S['seal'],'accepted_base':S['base'],'physical_candidate':str(C.resolve()),'candidate_clean':True,'fresh_final_source_reference_author_protected_controller_dependency_pins_exact':True,'before_after_full_snapshot_bytes_identical':True,'snapshot_raw_bytes':len(b),'snapshot_raw_sha256':hashlib.sha256(b).hexdigest(),'all_13_verification_invocation_exits_and_stream_hashes_exact':True,'original59_name_set_exact_and_all_green':True,'scratch_empty':True,'verdict':'ACCEPT_NARROW','source_adopted':False,'formal':False})
rows=[{'path':str(f.relative_to(O)),**pin(f)}for f in sorted(O.rglob('*'))if f.is_file()and f.name!='evidence-manifest.json']
m={'schema':'c04-c05-r4-pi-evidence/v1','manifest_self_hash_excluded':True,'total_files_including_manifest':len(rows)+1,'total_bytes_including_manifest':0,'files':rows}
for _ in range(10):
 text=json.dumps(m,ensure_ascii=False,indent=2)+'\n';total=sum(r['bytes']for r in rows)+len(text.encode())
 if m['total_bytes_including_manifest']==total:break
 m['total_bytes_including_manifest']=total
(O/'evidence-manifest.json').write_text(text)
assert all(pin(O/r['path'])=={k:r[k]for k in ['bytes','sha256']}for r in rows)
assert sum(f.stat().st_size for f in O.rglob('*')if f.is_file())==total
print(json.dumps({'verdict':'ACCEPT_NARROW','original59':'59 PASS / 0 FAIL','independent_table':'38 PASS / 0 FAIL, not added to union unique coverage','controller':'444/444 receipt verified; not rerun','final_source_reference_author_protected_dependency_pins_exact':True,'candidate_clean':True,'scratch_empty':True,'files':len(rows)+1,'bytes':total,'manifest_readback_exact':True},indent=2))

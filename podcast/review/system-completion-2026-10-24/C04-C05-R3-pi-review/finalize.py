import pathlib,json,gzip,hashlib,sys,subprocess
O=pathlib.Path(__file__).parent;C=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024');R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R3')
def pin(f):
 b=f.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def save(n,d): (O/n).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
b=gzip.decompress((O/'before.json.gz').read_bytes());assert b==gzip.decompress((O/'after.json.gz').read_bytes());d=json.loads(b)
for name,row in d['source_pins'].items():assert pin(C/name)==row
for row in d['references']:
 expected={k:row[k]for k in ['bytes','sha256']};assert pin(R/row['path'])==expected;assert pin(C/'podcast/review/system-completion-2026-10-24/C04-C05-R3'/row['path'])==expected
for row in d['protected_base_pins']:assert pin(C/row['path'])=={k:row[k]for k in ['bytes','sha256']}
for row in d['author_artifacts_readback']:assert pin(C/'podcast/review/system-completion-2026-10-24/C04-C05-R3'/row['path'])=={k:row[k]for k in ['bytes','sha256']}
assert subprocess.check_output(['git','--no-optional-locks','-C',str(C),'rev-parse','HEAD']).decode().strip()==d['head']
assert subprocess.check_output(['git','--no-optional-locks','-C',str(C),'status','--porcelain=v1'])==b''
assert not list((O/'tmp').iterdir())
assert all(json.loads((O/(n+'.invocation.json')).read_text())['exit']==0 for n in ['matrix','normal','consumers','dependency-verification'])
s=json.loads((O/'summary.json').read_text());cases=json.loads((O/'case-results.json').read_text());assert s['verdict']=='REJECT'and cases['all_pass']==57 and cases['all_assertion_red']==2
ledger=json.loads((O/'execution-ledger.json').read_text())
ledger['verification_commands'][0]['output']='before.json initially; exact lossless bytes archived as before.json.gz, see initial-snapshot-compression.json'
for name,label in [('results.py','results'),('audit.py','audit-after')]:
 ledger['verification_commands'].append({'argv':['python3',str(O/name),*(['after']if name=='audit.py'else[])],'exit':int((O/(label+'.exit')).read_text()),'stdout':label+'.stdout','stderr':label+'.stderr'})
ledger['verification_commands'].append({'argv':['python3',str(O/'finalize.py')],'exit':0,'output':'final-verification.json / evidence-manifest.json; stdout in tool transcript'})
save('execution-ledger.json',ledger)
save('final-verification.json',{'argv':[sys.executable,*sys.argv],'exit':0,'head':d['head'],'candidate_clean':True,'final_fresh_source_reference_protected_author_pins_exact':True,'before_after_uncompressed_identical':True,'before_after_raw_bytes':len(b),'before_after_raw_sha256':hashlib.sha256(b).hexdigest(),'original_54_names_exact_and_54_green':True,'supplemental_distinct_pass':3,'supplemental_distinct_assertion_red':2,'tmp_empty':True,'outside_output_writes':0,'acceptance':'REJECT, no source adoption'})
rows=[{'path':str(f.relative_to(O)),**pin(f)}for f in sorted(O.rglob('*'))if f.is_file()and f.name!='evidence-manifest.json']
m={'schema':'c04-c05-r3-pi-evidence/v1','self_hash_excluded':True,'total_files_including_manifest':len(rows)+1,'total_bytes_including_manifest':0,'limit_bytes':262144,'files':rows}
for _ in range(10):
 text=json.dumps(m,ensure_ascii=False,indent=2)+'\n';total=sum(r['bytes']for r in rows)+len(text.encode())
 if m['total_bytes_including_manifest']==total:break
 m['total_bytes_including_manifest']=total
assert total<=262144
(O/'evidence-manifest.json').write_text(text)
assert all(pin(O/r['path'])=={k:r[k]for k in ['bytes','sha256']}for r in rows)
assert sum(f.stat().st_size for f in O.rglob('*')if f.is_file())==total
print(json.dumps({'verdict':'REJECT','original_cases':'54 PASS / 0 FAIL','supplemental':'3 PASS / 2 assertion RED','files':len(rows)+1,'bytes':total,'final_pins_exact':True,'candidate_clean':True,'manifest_readback_exact':True},ensure_ascii=False,indent=2))

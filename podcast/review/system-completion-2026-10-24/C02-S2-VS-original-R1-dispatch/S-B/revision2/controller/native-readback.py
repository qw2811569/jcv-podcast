"""S-B revision2 original R1: finite native status and one full readback, never apply."""
from pathlib import Path
import datetime,hashlib,importlib.util,json,os,re,subprocess,sys,time
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
REV=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/S-B/revision2'
OUT=REV/'controller';CLI='/home/chenkuichen/.local/bin/codex';ENV={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
HELPER=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/V/controller/current-execution/controller/native-readback.py'
SPEC=importlib.util.spec_from_file_location('existing_readonly_native_diff_decoder',HELPER);D=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(D)
sha=lambda b:hashlib.sha256(b).hexdigest();blob=lambda b:hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()
RELEASE=json.loads((REV/'root-submit-release.json').read_text())
assert sha((REV/'root-submit-release.json').read_bytes())=='9a2b9bd49c0d8970ae087801b0f3072ccf0a5bc468b2a99a82493f68b3ebb840'
TASK=json.loads((OUT/'submit-result.json').read_text())['task_id'];assert TASK=='task_e_6adcf2d3cb2c8323bb9dc65e67c731e8'
def save(name,value):
 with (OUT/name).open('x') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
def run(stem,argv):
 start=now();ns=time.time_ns()
 with (OUT/(stem+'.stdout')).open('xb') as stdout,(OUT/(stem+'.stderr')).open('xb') as stderr:
  p=subprocess.Popen(argv,cwd=ROOT,env=ENV,stdout=stdout,stderr=stderr);code=p.wait()
 a=(OUT/(stem+'.stdout')).read_bytes();b=(OUT/(stem+'.stderr')).read_bytes()
 return {'argv':argv,'cwd':str(ROOT),'pid':p.pid,'started_at_utc':start,'started_at_ns':ns,'completed_at_utc':now(),'completed_at_ns':time.time_ns(),'exit':code,'stdout_path':stem+'.stdout','stdout_bytes':len(a),'stdout_sha256':sha(a),'stderr_path':stem+'.stderr','stderr_bytes':len(b),'stderr_sha256':sha(b)}
def status():
 assert not (OUT/'one-full-collection-marker.json').exists(),'Already collected/reserved; do not reread'
 n=len(list(OUT.glob('status-[0-9][0-9][0-9].json')))+1;assert n<=24,'Finite status bound reached; no new request'
 stem='status-'+str(n).zfill(3);r=run(stem,[CLI,'cloud','status',TASK])
 raw=(OUT/(stem+'.stdout')).read_bytes();first=raw.decode('utf-8','replace').splitlines()[0] if raw else ''
 r.update({'task_id':TASK,'first_line':first,'READY':r['exit']==0 and first.startswith('[READY]')})
 save(stem+'.json',r);print(json.dumps(r,ensure_ascii=False),flush=True)
def full():
 assert not (OUT/'one-full-collection-marker.json').exists()
 s=json.loads(sorted(OUT.glob('status-[0-9][0-9][0-9].json'))[-1].read_text())
 assert s['task_id']==TASK and s['READY']
 argv=[CLI,'cloud','diff',TASK,'--attempt','1']
 save('one-full-collection-marker.json',{'task_id':TASK,'at_utc':now(),'at_ns':time.time_ns(),'argv':argv,'state':'ONE_FULL_RESERVED_NO_RETRY','original_R1_number':1})
 r=run('native-full',argv);r.update({'task_id':TASK,'bytes':r['stdout_bytes'],'sha256':r['stdout_sha256'],'full_once':True,'product_apply':False,'source_accepted':False})
 save('native-full.json',r)
 with (OUT/'native-full.diff').open('xb') as f:f.write((OUT/r['stdout_path']).read_bytes())
 print(json.dumps({'event':'NATIVE_FULL_RECEIVED',**r},ensure_ascii=False),flush=True)
def inventory():
 assert not (OUT/'native-inventory.json').exists()
 full=json.loads((OUT/'native-full.json').read_text());raw=(OUT/full['stdout_path']).read_bytes()
 assert len(raw)==full['bytes'] and sha(raw)==full['sha256']
 owned=set(RELEASE['source_scope']['owned_prod']+RELEASE['source_scope']['owned_tests'])
 prefix=RELEASE['source_scope']['evidence_prefix'].rstrip('/')+'/'
 rows=[];neg=[];decoded={}
 for section in re.split(rb'(?m)^diff --git ',raw)[1:]:
  row={}
  try:
   path=D.destination(section);row['path']=path
   assert not path.startswith('/') and not any(p in ('..','.git') for p in path.split('/'))
   assert path not in decoded
   idx=re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)',section)
   assert idx and len(idx[1])==len(idx[2])==40,'Need complete native blob IDs'
   old,new=idx[1].decode(),idx[2].decode();row.update({'native_old_blob':old,'native_new_blob':new})
   kind='OWNED_SOURCE_OR_TEST' if path in owned else 'AUTHOR_EVIDENCE_IN_ORIGINAL_PREFIX' if path.startswith(prefix) else 'OUT_OF_SCOPE_NATIVE_CHANGE'
   row.update({'classification':kind,'within_original_scope':kind!='OUT_OF_SCOPE_NATIVE_CHANGE'})
   if kind=='OUT_OF_SCOPE_NATIVE_CHANGE':neg.append({'path':path,'scope':'OUT_OF_SCOPE_NATIVE_CHANGE_RETAINED_NOT_APPLIED'})
   if new=='0'*40:row.update({'deletion':True,'native_blob_verified':False,'native_raw_retained':True});rows.append(row);continue
   assert b'GIT binary patch' not in section and b'Binary files ' not in section,'Binary content retained in raw; not decoded'
   assert not re.search(rb'(?m)^(?:new file mode|new mode) 120000',section),'Symlink retained only in raw diff'
   if old=='0'*40:original=b''
   else:
    p=subprocess.run(['git','show',RELEASE['seed']+':'+path],cwd=ROOT,env=ENV,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    assert p.returncode==0,'Native old path not in released Git5af'
    original=p.stdout;assert blob(original)==old,'Native old blob differs from exact seed'
   value=D.decode(original,section);assert blob(value)==new,'Decoded bytes differ from native new blob'
   directory='native-source-candidates' if path in owned else 'native-author-originals' if kind=='AUTHOR_EVIDENCE_IN_ORIGINAL_PREFIX' else 'native-out-of-scope-originals'
   relative=path if path in owned or kind=='OUT_OF_SCOPE_NATIVE_CHANGE' else path[len(prefix):]
   target=OUT/directory/relative;assert not target.exists();target.parent.mkdir(parents=True,exist_ok=True)
   with target.open('xb') as f:f.write(value)
   decoded[path]=value
   row.update({'native_blob_verified':True,'bytes':len(value),'sha256':sha(value),'readonly_review_copy':str(target.relative_to(ROOT)),'product_apply':False})
  except Exception as e:
   row['native_blob_verified']=False;neg.append({'path':row.get('path'),'error_type':type(e).__name__,'reason':str(e)})
  rows.append(row)
 receipts=[];metadata=[]
 for path,value in decoded.items():
  if path in owned:continue
  if path.endswith(('.stdout','.stderr','.log','.tap','.txt')):
   footer={};fail=[]
   for n,l in enumerate(value.decode('utf-8','replace').splitlines(),1):
    m=re.match(r'^(?:# |ℹ\s*)(tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$',l)
    if m:footer[m[1]]={'value':int(m[2]),'raw_line':n}
    if re.match(r'^\s*not ok \d+ - ',l) or re.match(r'^✖ ',l):fail.append({'raw_line':n,'text':l})
   receipts.append({'path':path,'bytes':len(value),'sha256':sha(value),'footer':footer,'failures':fail})
  if path.endswith('.json'):
   x={'path':path,'bytes':len(value),'sha256':sha(value)}
   try:
    j=json.loads(value);x['top_keys']=list(j) if isinstance(j,dict) else None
    if isinstance(j,dict):
     for key in ['argv','command','commands','exit','exit_code','node_version','runtime','status','started_at_utc','completed_at_utc']:
      if key in j and len(json.dumps(j[key],ensure_ascii=False))<8000:x[key]=j[key]
   except Exception as e:x['json_parse_error']=str(e)
   metadata.append(x)
 result={'schema':'S-B-original-R1-native-readonly-inventory/v1','at_utc':now(),'task_id':TASK,'source_seed':RELEASE['seed'],'source_tree':RELEASE['tree'],'native_full':full,'native_file_count':len(rows),'verified_file_count':len(decoded),'native_files':rows,'scope_or_decode_negatives':neg,'raw_readbacks':receipts,'author_metadata_readbacks':metadata,'changed_owned_paths':sorted(set(decoded)&owned),'unchanged_or_undelivered_owned_paths':sorted(owned-set(decoded)),'new_evidence_prefix':prefix,'source_accepted':False,'controller_product_tests':0,'Pi_calls':0,'new_Cloud_tasks':0,'product_apply':False,'no_budget_reset':True}
 save('native-inventory.json',result)
 print(json.dumps({'event':'NATIVE_INVENTORY','task_id':TASK,'native_file_count':len(rows),'verified_file_count':len(decoded),'changed_owned_paths':result['changed_owned_paths'],'scope_or_decode_negatives':neg,'raw_footers':[r for r in receipts if r['footer'] or r['failures']],'source_accepted':False},ensure_ascii=False),flush=True)
def preserve():
 before=json.loads((OUT/'submit-preflight.json').read_text());ids={}
 for label,p in [('Root',ROOT),('K2',Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')),('main',Path('/home/chenkuichen/app/jcv-podcast'))]:
  ids[label+'_HEAD']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=p,env=ENV).decode().strip()
  if label!='main':
   name=Path(subprocess.check_output(['git','rev-parse','--git-path','index'],cwd=p,env=ENV).decode().strip());name=name if name.is_absolute() else p/name;ids[label+'_index_sha256']=sha(name.read_bytes())
 sealed=all((REV/n).stat().st_size==x['bytes'] and sha((REV/n).read_bytes())==x['sha256'] for n,x in before['sealed_revision2_files'].items())
 physical=all((ROOT/n).exists()==x['exists'] and (not x['exists'] or sha((ROOT/n).read_bytes())==x['sha256']) for n,x in before['owned_physical_observations'].items())
 result={'at_utc':now(),'identity_after':ids,'all_3HEAD_2index_preserved':ids==before['before_3HEAD_2index'],'all_sealed_revision2_files_preserved':sealed,'all7_owned_physical_preserved':physical,'controller_source_edits':0,'controller_tests':0,'controller_browser_downloads':0,'index_ref_or_apply':0,'new_WT':0,'additional_Cloud_tasks':0}
 save('post-full-preservation.json',result);print(json.dumps({'event':'POST_FULL_PRESERVATION',**result},ensure_ascii=False),flush=True)
if __name__=='__main__':
 if sys.argv[1:]==['status']:status()
 elif sys.argv[1:]==['receive']:full();inventory();preserve()
 else:raise SystemExit('Only status or receive; no product execution/apply')

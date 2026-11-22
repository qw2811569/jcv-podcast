from pathlib import Path
import subprocess,os,json,hashlib,datetime,time,re,sys
from concurrent.futures import ThreadPoolExecutor,as_completed
R=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');Q=R/'podcast/review/system-completion-2026-10-24'
CLI='/home/chenkuichen/.local/bin/codex';ENV=dict(os.environ,GIT_OPTIONAL_LOCKS='0')
TICKETS={'CoreRecovery': {'owner': '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C02-S2-Core-R-native-error-recovery-proposal/Core', 'id': 'task_e_6add10bc46a88323b3c8794e174ccc59', 'seed': '2ccbd5b949581a8cba8df4d620d62fceb800a355'}, 'RRecovery': {'owner': '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C02-S2-Core-R-native-error-recovery-proposal/R', 'id': 'task_e_6add10c4d46483238ac6be17033d390f', 'seed': '4b9718f1d685edfaaf9d081a4b267917fa3fcbbb'}, 'V': {'owner': '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/V/actual-dispatch', 'id': None, 'seed': '276264284161cadbfa63137cc0ad60c4a8e6129c', 'release_name': 'delegated-submit-release.json'}, 'S-A': {'owner': '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-A/actual-dispatch', 'id': None, 'seed': '276264284161cadbfa63137cc0ad60c4a8e6129c', 'release_name': 'delegated-submit-release.json'}, 'S-B': {'owner': '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-B/actual-dispatch', 'id': None, 'seed': '276264284161cadbfa63137cc0ad60c4a8e6129c', 'release_name': 'delegated-submit-release.json'}, 'S-C': {'owner': '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-C/actual-dispatch', 'id': None, 'seed': '276264284161cadbfa63137cc0ad60c4a8e6129c', 'release_name': 'delegated-submit-release.json'}}
for _entry in TICKETS.values(): _entry["owner"]=Path(_entry["owner"])
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def sha(b):return hashlib.sha256(b).hexdigest()
def dump(p,d):
 with p.open('x') as f:json.dump(d,f,ensure_ascii=False,indent=2)
def pin(p):
 b=p.read_bytes();return {'path':str(p.relative_to(R)),'bytes':len(b),'sha256':sha(b)}
def protect():
 d={}
 for name,path in [('Root',R),('K2',Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')),('main',Path('/home/chenkuichen/app/jcv-podcast'))]:
  d[name+'_HEAD']=subprocess.run(['git','rev-parse','HEAD'],cwd=path,env=ENV,capture_output=True,check=True).stdout.decode().strip()
  if name!='main':
   idx=Path(subprocess.run(['git','rev-parse','--git-path','index'],cwd=path,env=ENV,capture_output=True,check=True).stdout.decode().strip())
   if not idx.is_absolute():idx=path/idx
   d[name+'_index_sha256']=sha(idx.read_bytes())
 return d
def setup(name):
 t=TICKETS[name];e=t['owner']/'controller/execution'
 sub=json.loads((e/'native-submit.json').read_text())
 if t['id'] is None:t['id']=sub['task_id']
 assert sub['task_id']==t['id']
 assert (e/'task-id.txt').read_text().strip()==t['id']
 assert sha((t['owner']/t.get('release_name','root-submit-release.json')).read_bytes())==sub['release_sha256']
 assert sha((R/sub['actual_payload']['path']).read_bytes())==sub['actual_payload']['sha256']
 return t,e
def initialize(name):
 t,e=setup(name);file=e/'pre-native-readback-preservation.json'
 if file.exists():return
 sealed=[x for x in t['owner'].iterdir() if x.is_file()]
 dump(file,{'at_utc':now(),'owner':name,'task_id':t['id'],'seed':t['seed'],'protected':protect(),'sealed_metadata':[pin(x) for x in sorted(sealed)],'existing_native_submit':pin(e/'native-submit.json'),'scope':'Only same-task readonly native status plus one full; no source/test/index/refs/apply'})
def run_capture(name,argv,stem):
 t,e=setup(name);initialize(name)
 s_ns=time.time_ns();s_utc=now();out=e/(stem+'.stdout');err=e/(stem+'.stderr')
 dump(e/(stem+'.argv.json'),{'argv':argv,'cwd':str(R)})
 with out.open('xb') as so,err.open('xb') as se:
  p=subprocess.Popen(argv,cwd=R,env=ENV,stdout=so,stderr=se)
  dump(e/(stem+'.popen.json'),{'pid':p.pid,'argv':argv,'cwd':str(R),'started_at_utc':s_utc,'started_at_ns':s_ns})
  code=p.wait()
 end_ns=time.time_ns();stdout=out.read_bytes();stderr=err.read_bytes()
 d={'owner':name,'task_id':t['id'],'argv':argv,'pid':p.pid,'cwd':str(R),'started_at_utc':s_utc,'started_at_ns':s_ns,'completed_at_utc':now(),'completed_at_ns':end_ns,'elapsed_ns':end_ns-s_ns,'exit':code,'stdout_path':str(out.relative_to(R)),'stdout_bytes':len(stdout),'stdout_sha256':sha(stdout),'stderr_path':str(err.relative_to(R)),'stderr_bytes':len(stderr),'stderr_sha256':sha(stderr)}
 return d,stdout,stderr
def status(name):
 t,e=setup(name);previous=sorted(e.glob('status-[0-9][0-9][0-9].json'))
 if previous:
  last=json.loads(previous[-1].read_text());gap=time.time_ns()-last['completed_at_ns']
  if gap<180_000_000_000:return {'owner':name,'state':'NOT_POLLED_LT180S','remaining_seconds':(180_000_000_000-gap)/1e9}
  if last.get('READY'):return {'owner':name,'state':'ALREADY_READY_NO_EXTRA_STATUS','task_id':t['id']}
 n=max([int(p.stem.split('-')[1]) for p in previous],default=0)+1;stem=f'status-{n:03d}'
 d,stdout,stderr=run_capture(name,[CLI,'cloud','status',t['id']],stem)
 first=stdout.decode(errors='replace').splitlines()[0] if stdout else ''
 d.update(first_line=first,READY=d['exit']==0 and first.startswith('[READY]'))
 dump(e/(stem+'.json'),d)
 return {'owner':name,'task_id':t['id'],'status_number':n,'exit':d['exit'],'READY':d['READY'],'first_line':first,'stdout':stdout.decode(errors='replace'),'stderr':stderr.decode(errors='replace'),'completed_at_utc':d['completed_at_utc'],'completed_at_ns':d['completed_at_ns']}
def full(name):
 t,e=setup(name);previous=sorted(e.glob('status-[0-9][0-9][0-9].json'));assert previous
 st=json.loads(previous[-1].read_text());assert st.get('READY') and st['task_id']==t['id']
 dump(e/'one-full-collection-marker.json',{'owner':name,'task_id':t['id'],'attempt':1,'at_utc':now(),'state':'FULL_REQUEST_COMMITTED_NO_RETRY','READY_status':pin(previous[-1]),'never_apply':True})
 before=protect()
 d,stdout,stderr=run_capture(name,[CLI,'cloud','diff',t['id'],'--attempt','1'],'native-full')
 d.update(seed=t['seed'],attempt=1,one_full_only=True,physical_apply=False,source_accepted=False)
 dump(e/'native-full.json',d)
 after=protect();prior=json.loads((e/'pre-native-readback-preservation.json').read_text())
 current={x['path']:pin(R/x['path']) for x in prior['sealed_metadata']}
 unchanged=all(current[x['path']]==x for x in prior['sealed_metadata'])
 dump(e/'post-native-full-preservation.json',{'owner':name,'task_id':t['id'],'at_utc':now(),'protected_before':before,'protected_after':after,'same_as_collection_initial':after==prior['protected'],'all_3HEAD_2index_preserved':before==after,'sealed_metadata_preserved':unchanged,'controller_product_tests':0,'physical_apply':False,'no_new_Cloud':True,'no_Pi':True})
 assert before==after and unchanged
 return {'owner':name,'task_id':t['id'],'exit':d['exit'],'stdout_bytes':d['stdout_bytes'],'stdout_sha256':d['stdout_sha256'],'stderr_bytes':d['stderr_bytes'],'stderr':stderr.decode(errors='replace'),'completed_at_utc':d['completed_at_utc']}
def main():
 mode=sys.argv[1];names=sys.argv[2:] or list(TICKETS);fn={'status':status,'full':full}[mode]
 with ThreadPoolExecutor(max_workers=3) as pool:
  futures={pool.submit(fn,name):name for name in names}
  for f in as_completed(futures):
   name=futures[f]
   try:print(json.dumps(f.result(),ensure_ascii=False),flush=True)
   except Exception as ex:print(json.dumps({'owner':name,'controller_error_type':type(ex).__name__,'controller_error':str(ex),'no_retry':True},ensure_ascii=False),flush=True)
if __name__=='__main__':main()


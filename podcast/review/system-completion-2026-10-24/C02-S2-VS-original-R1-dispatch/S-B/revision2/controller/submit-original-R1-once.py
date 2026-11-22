"""S-B original sole R1 submit; revision2 sealed payload, one native attempt, no apply."""
from pathlib import Path
import datetime,hashlib,json,os,re,subprocess,time,shutil
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
BASE=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/S-B'
REV=BASE/'revision2';OUT=REV/'controller'
CLI='/home/chenkuichen/.local/bin/codex'
ENV={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
sha=lambda b:hashlib.sha256(b).hexdigest()
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()
def save(name,obj):
 with (OUT/name).open('x') as f:json.dump(obj,f,ensure_ascii=False,indent=2);f.write('\n')
def command(name,argv):
 start=now();ns=time.time_ns()
 with (OUT/(name+'.stdout')).open('xb') as stdout,(OUT/(name+'.stderr')).open('xb') as stderr:
  p=subprocess.Popen(argv,cwd=ROOT,env=ENV,stdout=stdout,stderr=stderr);exit=p.wait()
 a=(OUT/(name+'.stdout')).read_bytes();b=(OUT/(name+'.stderr')).read_bytes()
 r={'argv':argv,'pid':p.pid,'cwd':str(ROOT),'started_at_utc':start,'started_at_ns':ns,'completed_at_utc':now(),'completed_at_ns':time.time_ns(),'exit':exit,'stdout_path':name+'.stdout','stdout_bytes':len(a),'stdout_sha256':sha(a),'stderr_path':name+'.stderr','stderr_bytes':len(b),'stderr_sha256':sha(b)}
 save(name+'.json',r)
 return r,a,b
def identity():
 d={}
 for label,p in [('Root',ROOT),('K2',Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')),('main',Path('/home/chenkuichen/app/jcv-podcast'))]:
  d[label+'_HEAD']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=p,env=ENV).decode().strip()
  if label!='main':
   f=Path(subprocess.check_output(['git','rev-parse','--git-path','index'],cwd=p,env=ENV).decode().strip());f=f if f.is_absolute() else p/f
   d[label+'_index_sha256']=sha(f.read_bytes())
 return d
def main():
 assert Path.cwd().resolve()==ROOT
 assert not (OUT/'one-original-R1-submit-marker.json').exists()
 raw=(REV/'root-submit-release.json').read_bytes()
 assert len(raw)==2303 and sha(raw)=='9a2b9bd49c0d8970ae087801b0f3072ccf0a5bc468b2a99a82493f68b3ebb840'
 release=json.loads(raw)
 assert release['approved'] and release['decision']=='SUBMIT_RELEASE' and release['owner']=='S-B'
 assert release['allowed_submits']==release['Cloud_attempts']==release['original_targeted_fix_number']==1 and not release['automatic_retry']
 assert release['seed']=='5af50c29b1391e99cf8d309ae2acbcc87597a45d' and release['tree']=='9c3626d556b17c8c3c2957d3f247f10e42909e37'
 assert release['branch']=='p3/s2-consumer-candidate-r1-20261025' and release['environment_id']=='6ad1968ccfd48191988f35f28ba7b8a8'
 prompt=(ROOT/release['actual_prompt_path']).read_bytes()
 assert len(prompt)==122494==release['actual_prompt_bytes'] and sha(prompt)==release['actual_prompt_sha256']=='9bbe55945f0fe14b5f1874af76fc8d518c0df2924ae5d2a21a7688a932b66dc8'
 assert len(prompt)<125000<131071 and os.fsencode(prompt.decode())==prompt
 preflight=json.loads((REV/'preflight.json').read_text())
 previous=preflight['previous_preflight_exact_reference'];priorraw=(ROOT/previous['path']).read_bytes()
 assert len(priorraw)==previous['bytes'] and sha(priorraw)==previous['sha256']
 prior=json.loads(priorraw)
 catalog={}
 for k in ['existing_authority_pins','owned_seed_inputs','design_source_17_exact_same_as_sealed_design','package_inputs']:
  for x in prior[k]:
   if x['path'] in catalog:assert catalog[x['path']]['sha256']==x['sha256']
   catalog[x['path']]=x
 assert len(catalog)==40 and set(catalog)==set(prior['required_seed_file_paths'])
 specs=[release['seed']+':'+p for p in catalog]
 z=subprocess.run(['git','cat-file','--batch'],cwd=ROOT,env=ENV,input=('\n'.join(specs)+'\n').encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
 pos=0
 for spec,x in zip(specs,catalog.values()):
  end=z.stdout.index(b'\n',pos);header=z.stdout[pos:end].decode();pos=end+1;oid,typ,size=header.split();size=int(size)
  body=z.stdout[pos:pos+size];pos+=size;assert z.stdout[pos:pos+1]==b'\n';pos+=1
  assert typ=='blob' and oid==x['git_blob'] and size==x['bytes'] and sha(body)==x['sha256'],spec
 assert pos==len(z.stdout)
 before=identity()
 assert before['Root_HEAD']==prior['controller_Root84']
 sealed={}
 for p in REV.iterdir():
  if p.is_file():sealed[p.name]={'bytes':p.stat().st_size,'sha256':sha(p.read_bytes())}
 ownedphysical={}
 for path in release['source_scope']['owned_prod']+release['source_scope']['owned_tests']:
  p=ROOT/path;ownedphysical[path]={'exists':p.exists(),'bytes':p.stat().st_size if p.exists() else None,'sha256':sha(p.read_bytes()) if p.exists() else None,'role':'physical observation only; compiled input is explicit remote Git5af'}
 for name,argv in [('cli-version',[CLI,'--version']),('cloud-list-preflight',[CLI,'cloud','list','--env',release['environment_id'],'--limit','20','--json']),('shared-context-check',['python3','/home/chenkuichen/.config/jcv-development/shared-context.py','check']),('remote-seed-readback',['git','ls-remote','--refs','origin','refs/heads/'+release['branch']])]:
  r,a,b=command(name,argv);assert r['exit']==0,(name,b.decode())
  if name=='cloud-list-preflight':json.loads(a)
  if name=='shared-context-check':
   sc=json.loads(a);assert sc['status']=='PASS' and sc['revision']==89
  if name=='remote-seed-readback':assert a.decode()==release['remote_readback']
 tree=subprocess.check_output(['git','rev-parse',release['seed']+'^{tree}'],cwd=ROOT,env=ENV).decode().strip();assert tree==release['tree']
 save('submit-preflight.json',{'at_utc':now(),'release_bytes':len(raw),'release_sha256':sha(raw),'exact_seed':release['seed'],'tree':tree,'branch':release['branch'],'environment_id':release['environment_id'],'fresh_Git_input_count':len(catalog),'fresh_Git_catalog':list(catalog.values()),'before_3HEAD_2index':before,'owned_physical_observations':ownedphysical,'sealed_revision2_files':sealed,'actual_prompt_bytes':len(prompt),'actual_prompt_sha256':sha(prompt),'actual_cwd':str(ROOT),'no_recompose_or_prepended_text':True,'browser_download_done_by_controller':False,'original_R1_number':1,'dev_commands_max':3,'final_focused_unfiltered':1,'controller_product_tests':0,'source_or_index_ref_writes':0})
 argv=[CLI,'cloud','exec','--env',release['environment_id'],'--branch',release['branch'],'--attempts','1',prompt.decode()]
 save('submit.argv.json',argv)
 start=now();ns=time.time_ns()
 save('one-original-R1-submit-marker.json',{'at_utc':start,'at_ns':ns,'release_sha256':sha(raw),'original_R1_number':1,'attempts':1,'state':'RESERVED_ONCE_DO_NOT_RESUBMIT_IF_UNCERTAIN','actual_prompt_bytes':len(prompt),'actual_prompt_sha256':sha(prompt)})
 try:
  with (OUT/'submit.stdout').open('xb') as stdout,(OUT/'submit.stderr').open('xb') as stderr:
   p=subprocess.Popen(argv,cwd=ROOT,env=os.environ.copy(),stdout=stdout,stderr=stderr)
   save('submit-popen.json',{'pid':p.pid,'started_at_utc':start,'started_at_ns':ns,'popen_at_utc':now(),'popen_at_ns':time.time_ns(),'actual_argv_path':str((OUT/'submit.argv.json').relative_to(ROOT)),'actual_last_argv_utf8_bytes':len(os.fsencode(argv[-1])),'actual_last_argv_sha256':sha(os.fsencode(argv[-1])),'cwd':str(ROOT)})
   try:exit=p.wait(timeout=90);uncertain=False
   except subprocess.TimeoutExpired:exit=None;uncertain=True
  a=(OUT/'submit.stdout').read_bytes();b=(OUT/'submit.stderr').read_bytes()
  ids=sorted(set(re.findall(r'\btask_e_[0-9a-f]{32}\b',(a+b'\n'+b).decode('utf-8','replace'))))
  task=ids[0] if len(ids)==1 else None
  result={'task_id':task,'native_observed_task_ids':ids,'pid':p.pid,'started_at_utc':start,'started_at_ns':ns,'completed_at_utc':now(),'completed_at_ns':time.time_ns(),'exit':exit,'uncertain_cli_still_running':uncertain,'stdout_bytes':len(a),'stdout_sha256':sha(a),'stderr_bytes':len(b),'stderr_sha256':sha(b),'actual_prompt_bytes':len(prompt),'actual_prompt_sha256':sha(os.fsencode(argv[-1])),'state':'NATIVE_TASK_ID_RETURNED' if task and not uncertain else 'UNCERTAIN_STOP_NO_RESUBMIT','original_R1_number':1,'attempts':1,'automatic_retry':False}
 except Exception as error:
  result={'task_id':None,'state':'SUBMIT_EXCEPTION_UNCERTAIN_STOP_NO_RESUBMIT','error_type':type(error).__name__,'error':str(error),'at_utc':now(),'original_R1_number':1,'automatic_retry':False}
 save('submit-result.json',result);print(json.dumps(result,ensure_ascii=False),flush=True)
 after=identity();same=after==before
 seal_same=all((REV/name).stat().st_size==x['bytes'] and sha((REV/name).read_bytes())==x['sha256'] for name,x in sealed.items())
 phys_same=all((ROOT/path).exists()==x['exists'] and (not x['exists'] or sha((ROOT/path).read_bytes())==x['sha256']) for path,x in ownedphysical.items())
 save('post-submit-preservation.json',{'at_utc':now(),'before':before,'after':after,'all_3HEAD_2index_preserved':same,'sealed_revision2_files_preserved':seal_same,'all7_owned_physical_files_preserved':phys_same,'source_edits':0,'controller_tests':0,'controller_browser_downloads':0,'index_refs_apply':0,'new_WT':0,'other_Cloud_tasks':0})
 print(json.dumps({'event':'POST_SUBMIT_PRESERVED','same3HEAD2index':same,'sealed_files':seal_same,'physical7':phys_same}),flush=True)
if __name__=='__main__':main()

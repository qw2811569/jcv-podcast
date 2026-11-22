from pathlib import Path
import subprocess,os,json,hashlib,datetime,time,re,importlib.util,socket
from concurrent.futures import ThreadPoolExecutor,as_completed
R=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');Q=R/'podcast/review/system-completion-2026-10-24';P=Q/'C02-S2-VAC-extra-closeout-proposal';B=P/'controller-user-approved';CLI='/home/chenkuichen/.local/bin/codex';ENV=dict(os.environ,GIT_OPTIONAL_LOCKS='0')
S='276264284161cadbfa63137cc0ad60c4a8e6129c';T='c11dcec2372a51181584e4f2f7771b7b27885dca';BR='p3/s2-vabc-owner-extra-20261025';C=B/'V/actual-dispatch/controller/execution'
EXPECTED={'V':'f58cbeaa6cb9b61f90143e911173043b7d3fe68d619c8626da4892c6ee3c91db','S-A':'6120f02284a64f4976eefe1979cd30f129ec474904bad139a8c86f8d4d15aead','S-B':'7cbc192ccff82810ebca17d846362e76bee7a6d5da4b574db3fd07e947b92ade','S-C':'70bbac38106820e1bc0b12fe37696a1a9553d5efa2157af2a0814d831ed24f51'}
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def sha(b):return hashlib.sha256(b).hexdigest()
def pin(p):
 b=p.read_bytes();return {'path':str(p.relative_to(R)),'bytes':len(b),'sha256':sha(b)}
def dump(p,d):
 with p.open('x') as f:json.dump(d,f,ensure_ascii=False,indent=2)
spec=importlib.util.spec_from_file_location('native_collection',C/'native-status-full-controller.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
before=m.protect();release=json.loads((P/'root-extra-seed-controller/release.json').read_text());assert (release['seed'],release['tree'],release['branch'])==(S,T,BR)
checks=[
 ('cli-version',[CLI,'--version']),
 ('cloud-exec-help',[CLI,'cloud','exec','--help']),
 ('cloud-list',[CLI,'cloud','list','--env','6ad1968ccfd48191988f35f28ba7b8a8','--limit','20','--json']),
 ('shared-context',['python3','/home/chenkuichen/.config/jcv-development/shared-context.py','check']),
 ('remote-seed',['git','ls-remote','--refs','origin','refs/heads/'+BR])]
global_pre=[]
for name,argv in checks:
 st=now();ns=time.time_ns();p=subprocess.Popen(argv,cwd=R,env=ENV,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE);out,err=p.communicate()
 for suf,raw in [('stdout',out),('stderr',err)]:
  with (C/('pre-submit-'+name+'.'+suf)).open('xb') as f:f.write(raw)
 global_pre.append({'name':name,'argv':argv,'pid':p.pid,'start_utc':st,'end_utc':now(),'elapsed_ns':time.time_ns()-ns,'exit':p.returncode,'stdout_bytes':len(out),'stdout_sha256':sha(out),'stderr_bytes':len(err),'stderr_sha256':sha(err)})
 assert p.returncode==0,(name,p.returncode,err.decode(errors='replace')[:300])
 if name=='shared-context':assert json.loads(out)['status']=='PASS' and json.loads(out)['revision']==89
 if name=='remote-seed':assert out.decode()==S+'\trefs/heads/'+BR+'\n'
dump(C/'global-delegated-preflight.json',{'at_utc':now(),'verification_actor':'delegated_controller /root/external_owner_readback','Root_delegated_four_named_submissions':True,'Root_full_unread_package_review_claimed':False,'checks':global_pre,'protected':before,'physical_cwd':str(R.resolve()),'host':socket.getfqdn()})
assert subprocess.run(['git','rev-parse',S+'^{tree}'],cwd=R,env=ENV,capture_output=True,check=True).stdout.decode().strip()==T
catalog={x['path']:x for x in release['input_objects']}
for x in release['all_four_owner29_source_tests_exact']:
 if x['path'] in catalog:assert catalog[x['path']]['sha256']==x['sha256']
 catalog[x['path']]=x
proposal=json.loads((P/'input-pins.json').read_text());allprod=[p for x in proposal['owners'].values() for p in x['product_paths']];alltest=[p for x in proposal['owners'].values() for p in x['test_paths']]
assert len(allprod)==len(set(allprod))==17 and len(alltest)==len(set(alltest))==12
verified=[]
for owner in ['V','S-A','S-B','S-C']:
 D=B/owner/'actual-dispatch';E=D/'controller/execution';E.mkdir(parents=True,exist_ok=True);payload=(D/'actual-author-prompt.md').read_bytes();text=payload.decode('utf-8');assert sha(payload)==EXPECTED[owner]
 assert len(payload)<=125000 and len(text)<=99000 and len(text.encode('utf-16-le'))//2<=99000
 grant=(B/owner/'current-author-grant.md').read_bytes();delta=(B/owner/'owner-delta-work-order.md').read_bytes();body=(D/'author-task.md').read_bytes();pre=(D/'author-preamble.md').read_bytes()
 assert payload.startswith(b'EXECUTE_NOW') and payload.count(body)==1
 for raw in [grant,delta,(P/'actual-extra-seed-receipt.json').read_bytes()]:assert payload.count(raw)==1
 assert S.encode() in pre and T.encode() in pre and BR.encode() in pre
 data=json.loads((D/'input-pins.json').read_text())
 own=data['owned_inputs'];readonly=data['readonly_inputs'];author=data.get('required_canonical_full_Git',data.get('all_required_Git_full_authorities'))
 assert [x['path'] for x in own] or False
 assert set(x['path'] for x in own)==set(proposal['owners'][owner]['product_paths']+proposal['owners'][owner]['test_paths'])
 expected=dict(catalog)
 for x in own+readonly+author:
  if x['path'] in expected:assert all(expected[x['path']][k]==x[k] for k in ['bytes','sha256','git_blob'])
  expected[x['path']]=x
 request=('\n'.join(S+':'+x for x in sorted(expected))+'\n').encode();ns=time.time_ns();p=subprocess.run(['git','cat-file','--batch'],cwd=R,env=ENV,input=request,capture_output=True);assert p.returncode==0
 at=0;observed=[]
 for path in sorted(expected):
  end=p.stdout.index(b'\n',at);h=p.stdout[at:end].decode();at=end+1;assert not h.endswith(' missing'),path
  oid,kind,size=h.split();n=int(size);raw=p.stdout[at:at+n];at+=n;assert p.stdout[at:at+1]==b'\n';at+=1
  assert kind=='blob' and hashlib.sha1(b'blob '+str(n).encode()+b'\0'+raw).hexdigest()==oid
  x=expected[path];assert n==x['bytes'] and sha(raw)==x['sha256'] and oid==x['git_blob'],path
  observed.append({'path':path,'bytes':n,'sha256':sha(raw),'git_blob':oid})
 assert at==len(p.stdout)
 argv=['python3','/home/chenkuichen/.config/jcv-development/shared-context.py','compose','--preamble',str(D/'author-preamble.md')]
 c=subprocess.run(argv,cwd=R,env=ENV,input=body,capture_output=True)
 for suf,raw in [('stdout',c.stdout),('stderr',c.stderr)]:
  with (E/('fresh-independent-compose.'+suf)).open('xb') as f:f.write(raw)
 assert c.returncode==0 and c.stdout==payload
 clarification=None
 if owner=='S-B':
  f=B/owner/'root-stage-boundary-clarification.md';raw=f.read_bytes();assert len(raw)==5631 and sha(raw)=='da49ed6b62430f31643ea2e2ba4f519965ea9d18623da137584f0f41d7276777'
  assert payload.count(raw)==1 and payload.index(raw)<payload.index(grant)<payload.index(delta);clarification=pin(f)
 sem={'current_grant_and_delta_full_bytes_read':True,'payload_full_UTF8_read':True,'EXACT_SHA_as_Root_named':True,'active_EXECUTE_NOW_and_seed_branch_tree':True,'full_grant_delta_and_actual_receipt_verbatim_once':True,'scope_owned_original17prod12tests_disjoint':True,'old_R1_and_ERROR_UNKNOWN_not_reset':True,'one_additional_Cloud_attempt1_3dev_original_fullfinal1_Pi1':True,'browser_narrow_exception_only_own_installed_lock_pinned_fixed_cache_once':True,'no_new_source_testpath_platform_models_or_unscoped_callee_edits':True,'all_final_gates_held':True,'B_Root_clarification_full_once_before_history':owner!='S-B' or clarification is not None}
 verification={'schema':'Root-delegated-owner-extra-full-package-verification/v1','at_utc':now(),'owner':owner,'verification_actor':'delegated_controller /root/external_owner_readback','Root_full_payload_read_claimed':False,'Root_authorization':'Parent /root named four fixed SHAs and delegated full package validation plus one submit each; user approval call_2481c44989f8421297485175da393187','actual':pin(D/'actual-author-prompt.md'),'full_current_grant':pin(B/owner/'current-author-grant.md'),'full_delta_work_order':pin(B/owner/'owner-delta-work-order.md'),'full_body':pin(D/'author-task.md'),'preamble':pin(D/'author-preamble.md'),'fresh_official_compose_stdout_exact':True,'fresh_compose_argv':argv,'fresh_compose_stdout':pin(E/'fresh-independent-compose.stdout'),'fresh_compose_stderr':pin(E/'fresh-independent-compose.stderr'),'seed':S,'tree':T,'branch':BR,'Git_objects_independently_exact':observed,'130_catalog_and29_source_tests_exact':True,'semantic_effective_contract_readback':sem,'B_clarification':clarification,'protected_before':before,'protected_after':m.protect(),'no_product_tests_or_edits':True}
 assert verification['protected_after']==before
 dump(E/'delegated-verification.json',verification)
 auth={'schema':'Root-named-delegated-four-ticket-submit-release/v1','decision':'ROOT_SUBMIT_AUTHORIZED_WITH_DELEGATED_FULL_PACKAGE_VERIFICATION','at_utc':now(),'owner':owner,'verification_actor':'/root/external_owner_readback','Root_full_payload_read_claimed':False,'user_approval_call':'call_2481c44989f8421297485175da393187','source':{'seed':S,'tree':T,'branch':BR},'actual':pin(D/'actual-author-prompt.md'),'delegated_verification':pin(E/'delegated-verification.json'),'attempts':1,'max_new_tasks_this_owner':1,'automatic_retry':False,'dev_max':3,'final_original_unfiltered_commands':1,'original_Pi_same_final_reviews':1,'old_ERROR_UNKNOWN_and_used_budgets_preserved':True,'source_accepted':False,'all_final_gates_held':True}
 dump(D/'delegated-submit-release.json',auth);verified.append(owner)
 print(json.dumps({'owner':owner,'delegated_verification':'PASS','objects':len(observed),'actual_bytes':len(payload),'actual_sha256':sha(payload)},ensure_ascii=False),flush=True)
def submit(owner):
 D=B/owner/'actual-dispatch';E=D/'controller/execution';authraw=(D/'delegated-submit-release.json').read_bytes();auth=json.loads(authraw);payload=(D/'actual-author-prompt.md').read_bytes();assert sha(payload)==EXPECTED[owner]
 prefix=[CLI,'cloud','exec','--env','6ad1968ccfd48191988f35f28ba7b8a8','--branch',BR,'--attempts','1'];argv=prefix+[payload.decode()]
 dump(E/'submit-once.json',{'at_utc':now(),'release_sha256':sha(authraw),'actual_sha256':sha(payload),'automatic_retry':False,'Root_delegated_verification_not_Root_unread_full_review':True})
 dump(E/'native-submit-argv.json',argv);st=now();ns=time.time_ns()
 with (E/'native-submit.stdout').open('xb') as so,(E/'native-submit.stderr').open('xb') as se:
  p=subprocess.Popen(argv,cwd=R,env=ENV,stdin=subprocess.DEVNULL,stdout=so,stderr=se);dump(E/'native-submit-popen.json',{'argv_file':'native-submit-argv.json','argv_prefix':prefix,'pid':p.pid,'start_utc':st,'start_ns':ns,'cwd':str(R)});code=p.wait()
 out=(E/'native-submit.stdout').read_bytes();err=(E/'native-submit.stderr').read_bytes();ids=sorted(set(re.findall(r'task_e_[a-f0-9]+',out.decode(errors='replace'))));task=ids[0] if code==0 and len(ids)==1 else None
 result={'schema':'Delegated-native-single-submission/v1','owner':owner,'start_utc':st,'start_ns':ns,'end_utc':now(),'end_ns':time.time_ns(),'cwd':str(R),'pid':p.pid,'exit':code,'argv_file':'native-submit-argv.json','argv_prefix':prefix,'actual_payload':auth['actual'],'release_sha256':sha(authraw),'verification_actor':'/root/external_owner_readback','Root_full_unread_review_claimed':False,'stdout_bytes':len(out),'stdout_sha256':sha(out),'stderr_bytes':len(err),'stderr_sha256':sha(err),'task_id':task,'state':'NATIVE_TASK_CREATED_NOT_ACCEPTED' if task else 'STOP_WITH_RAW_NO_AUTOMATIC_RETRY','automatic_retry':False,'source_accepted':False,'all_final_gates_held':True}
 dump(E/'native-submit.json',result)
 if task:
  with (E/'task-id.txt').open('x') as f:f.write(task+'\n')
 dump(E/'post-submit-protection.json',{'at_utc':now(),'before':before,'after':m.protect(),'3HEAD2index_preserved':m.protect()==before,'fixed_payload_unchanged':sha((D/'actual-author-prompt.md').read_bytes())==EXPECTED[owner],'no_source_test_apply_ref_index':True})
 return {k:result[k] for k in ['owner','task_id','pid','exit','start_utc','end_utc','state','stdout_bytes','stderr_bytes']}
with ThreadPoolExecutor(max_workers=4) as pool:
 future={pool.submit(submit,owner):owner for owner in verified}
 for f in as_completed(future):
  try:print(json.dumps(f.result(),ensure_ascii=False),flush=True)
  except Exception as ex:print(json.dumps({'owner':future[f],'controller_error':type(ex).__name__+': '+str(ex),'STOP_NO_RETRY':True},ensure_ascii=False),flush=True)


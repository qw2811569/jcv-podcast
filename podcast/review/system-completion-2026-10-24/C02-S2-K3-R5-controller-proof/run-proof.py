import pathlib,subprocess,os,json,hashlib,time,datetime,signal,re,socket,sys
R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');W=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024');M=pathlib.Path('/home/chenkuichen/app/jcv-podcast');O=pathlib.Path(__file__).resolve().parent;C=R/'podcast/review/system-completion-2026-10-24/C02-S2-K3-R5-bootstrap-root-dispatch/controller'
def sha(b):return hashlib.sha256(b).hexdigest()
def save(n,x):(O/n).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def git(*a,cwd=W):return subprocess.check_output(['git',*a],cwd=cwd)
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
releaseb=(C/'root-controller-proof-release.json').read_bytes();assert sha(releaseb)=='3aaf25a43858fb755e7b3c1fbdf9931f28f048fc2c22758157c142602d42d606';release=json.loads(releaseb);assert release['decision']=='CONTROLLER_PROOF_RELEASE' and release['approved'] is True
assert not (O/'direct-invocation-start.json').exists() and not (O/'unavailable-outer-start.json').exists()
manifest=json.loads((C/'evidence-manifest.json').read_bytes());native=json.loads((C/'candidate-recovery.json').read_bytes())
def verify():
 entries=[]
 for f in manifest['entries']:
  b=pathlib.Path(f['path']).read_bytes();assert len(b)==f['bytes'] and sha(b)==f['sha256'];entries.append(f)
 for f in native['files']+release['source_pins']:
  b=(W/f['path']).read_bytes();assert len(b)==f['bytes'] and sha(b)==f['sha256'] and git('show',':'+f['path'])==b
 t=(W/'podcast/tools/lib/run-child.test.mjs').read_bytes()
 for f in release['readonly_regions']:assert sha(t[f['offset']:f['offset']+f['bytes']])==f['sha256']
 return {'at':now(),'sealed37_exact':len(entries),'native18_index_physical_exact':True,'source_pins':release['source_pins'],'readonly_regions_exact':True,'root_head':git('rev-parse','HEAD',cwd=R).decode().strip(),'main_head':git('rev-parse','HEAD',cwd=M).decode().strip(),'candidate_head':git('rev-parse','HEAD').decode().strip(),'index_tree':git('write-tree').decode().strip(),'unstaged':git('diff','--name-only').decode().splitlines()}
before=verify();assert before['candidate_head']==release['candidate_head'] and before['index_tree']==release['candidate_native_tree'] and not before['unstaged'];assert before['root_head']=='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458';assert before['main_head']=='61be6aef29358dc57aba4f2d418f32c22cb59350';save('pins-before.json',before)
# Read existing host/proc capability only; no additional OS child probe.
procpath=pathlib.Path(f'/proc/{os.getpid()}/task/{os.getpid()}/children');procdata=procpath.read_text();save('preflight.json',{'at':now(),'host':socket.getfqdn(),'controller_pid':os.getpid(),'own_proc_children_readable':True,'own_proc_children':procdata,'release_sha256':sha(releaseb),'node_version':subprocess.check_output([release['direct_command'][0],'--version'],text=True).strip(),'python_executable':sys.executable,'python_version':sys.version,'extra_capability_probe':False,'preload_or_subreaper_assistance':False});assert not list((O/'tmp').iterdir())
env=os.environ.copy();env['TMPDIR']=str(O/'tmp')
def run(label,argv,timeout):
 clock=time.monotonic_ns();beg=now();p=subprocess.Popen(argv,cwd=W,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True);record={'argv':argv,'cwd':str(W),'start':beg,'controller_runner_pid':os.getpid(),'pid':p.pid,'pgid':os.getpgid(p.pid),'os_session':os.getsid(p.pid),'timeout_s':timeout,'TMPDIR':str(O/'tmp'),'source':'TRUE_LOCAL_CONTROLLER','run_number':1,'wrapper_or_reap_assist':False};save(label+'-start.json',record);timedout=False;cleanup=[]
 try:stdout,stderr=p.communicate(timeout=timeout)
 except subprocess.TimeoutExpired:
  timedout=True;os.killpg(p.pid,signal.SIGKILL);cleanup.append({'owned_outer_pgid_killed':p.pid});stdout,stderr=p.communicate(timeout=3)
 (O/(label+'.stdout')).write_bytes(stdout);(O/(label+'.stderr')).write_bytes(stderr);record.update(end=now(),elapsed_ns=time.monotonic_ns()-clock,exit=p.returncode,timed_out=timedout,owned_outer_cleanup=cleanup,stdout_sha256=sha(stdout),stderr_sha256=sha(stderr));save(label+'.json',record);return record,stdout
one,stdout=run('direct-invocation',release['direct_command'],65)
# The independent unavailable proof executes once even if direct is RED; keep layers.
two,negative=run('unavailable-outer',[sys.executable,str(O/'unavailable-proof.py')],10)
after=verify();save('pins-after.json',after)
assert {k:v for k,v in before.items() if k!='at'}=={k:v for k,v in after.items() if k!='at'}
text=stdout.decode();facts=[]
for line in text.splitlines():
 if 'RUN_CHILD_COORDINATOR ' in line:
  raw=line.split('RUN_CHILD_COORDINATOR ',1)[1];facts.append(json.loads(raw))
summary={'at':now(),'direct':one,'unavailable_outer':two,'coordinator_facts':facts,'raw_footer_lines':[s for s in text.splitlines() if re.search(r'# (tests|suites|pass|fail|cancelled|skipped|todo) ',s)],'source_and_originals_unchanged':True,'TMPDIR_leaves':[str(p.relative_to(O/'tmp')) for p in (O/'tmp').rglob('*')],'source_accepted':False,'original_author_parsed_only_streams_unchanged':True,'fullK_S2_native_formal':False};save('result.json',summary);print(json.dumps(summary,ensure_ascii=False,indent=2))

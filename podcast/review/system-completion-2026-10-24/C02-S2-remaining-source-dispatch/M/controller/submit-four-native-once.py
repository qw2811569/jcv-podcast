"""Four explicitly released native Cloud submits; markers forbid duplicate submissions."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
import datetime,hashlib,json,os,re,shutil,socket,subprocess,time

ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
BASE=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-remaining-source-dispatch'
CLI=Path('/home/chenkuichen/.local/bin/codex')
ENV={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
RELEASE_SHA='a30989dbe176500e35c05aba120b18cf5211abe81fccd51bff3199500edde04f'
OWNERS=['M','T','R','X']
sha=lambda b:hashlib.sha256(b).hexdigest()
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()
def dump(path,value):
    raw=(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
    with path.open('xb') as f:f.write(raw)
def capture(argv):
    start=now();startns=time.time_ns()
    z=subprocess.run(argv,cwd=ROOT,env=ENV,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    return {'argv':argv,'cwd':str(ROOT),'started_at_utc':start,'started_at_ns':startns,'completed_at_utc':now(),'completed_at_ns':time.time_ns(),'exit':z.returncode,'stdout':z.stdout,'stderr':z.stderr}
def git(*args):
    z=capture(['git',*args])
    assert z['exit']==0,z['stderr'].decode()
    return z['stdout']
def identity(expected):
    roots={'Root':ROOT,'K2':Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024'),'main':Path('/home/chenkuichen/app/jcv-podcast')}
    d={'physical_cwd':str(Path.cwd().resolve()),'hostname':socket.gethostname(),'observed_at_utc':now(),'observed_at_ns':time.time_ns()}
    for label,cwd in roots.items():
        z=subprocess.run(['git','rev-parse','HEAD'],cwd=cwd,env=ENV,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
        d[label+'_HEAD']=z.stdout.decode().strip()
        if label!='main':
            v=subprocess.run(['git','rev-parse','--git-path','index'],cwd=cwd,env=ENV,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True).stdout.decode().strip()
            ip=Path(v);ip=ip if ip.is_absolute() else cwd/ip
            d[label+'_index_sha256']=sha(ip.read_bytes())
    d['matches_release_protected_identity']=all(d[k]==v for k,v in expected.items())
    return d
def main():
    assert Path.cwd().resolve()==ROOT
    raw=(BASE/'root-four-ticket-submit-release.json').read_bytes()
    assert len(raw)==18053 and sha(raw)==RELEASE_SHA
    release=json.loads(raw)
    assert release['decision']=='SUBMIT_RELEASE' and release['approved'] is True and release['owners']==OWNERS
    assert release['allowed_submits_per_ticket']==release['attempts']==1 and not release['automatic_retry']
    assert release['seed']=='5af50c29b1391e99cf8d309ae2acbcc87597a45d'
    assert release['tree']=='9c3626d556b17c8c3c2957d3f247f10e42909e37'
    assert release['branch']=='p3/s2-consumer-candidate-r1-20261025'
    assert release['environment_id']=='6ad1968ccfd48191988f35f28ba7b8a8'
    seed_release=json.loads((BASE/'candidate-seed-controller/candidate-seed-release.json').read_text())
    protected=seed_release['HEAD_and_index_preserved']
    before=identity(protected)
    assert before['matches_release_protected_identity']
    assert CLI.resolve()==Path(shutil.which('codex')).resolve()
    assert git('rev-parse',release['seed']+'^{tree}').decode().strip()==release['tree']
    tickets={x['owner']:x for x in release['tickets']}
    prompts={}
    allpins={}
    for owner in OWNERS:
        out=BASE/owner/'controller';out.mkdir(exist_ok=True)
        assert not (out/'one-native-submit-marker.json').exists(),owner+' already has a submit reservation'
        ticket=tickets[owner]
        prompt=(ROOT/ticket['prompt_path']).read_bytes()
        assert len(prompt)==ticket['prompt_bytes'] and sha(prompt)==ticket['prompt_sha256']
        assert len(prompt)<115000 and prompt.startswith(('EXECUTE_NOW — '+owner).encode())
        assert os.fsencode(prompt.decode('utf-8'))==prompt
        prompts[owner]=prompt
        pins=json.loads((BASE/owner/'input-pins.json').read_text())
        for p in pins['source_test_inputs']+pins['readonly_API_inputs']:
            if p['path'] in allpins:assert allpins[p['path']]['sha256']==p['sha256']
            allpins[p['path']]=p
        for authority in pins['authority_inputs']:
            if authority['new_seed_exact_required_pin']:
                row={'path':authority['path'],'git_blob':authority['new_seed_git']['git_blob'],'bytes':authority['bytes'],'sha256':authority['sha256']}
                if row['path'] in allpins:assert allpins[row['path']]['sha256']==row['sha256']
                allpins[row['path']]=row
        for row in json.loads((BASE/owner/'final-pins.json').read_text())['outputs']:
            b=(ROOT/row['path']).read_bytes()
            assert len(b)==row['bytes'] and sha(b)==row['sha256'],row['path']
    # A single read-only Git blob batch rechecks the exact 86 unique source/API/authority inputs.
    specs=[release['seed']+':'+p for p in allpins]
    batch=subprocess.run(['git','cat-file','--batch'],cwd=ROOT,env=ENV,input=('\n'.join(specs)+'\n').encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
    pos=0
    for spec,p in zip(specs,allpins.values()):
        end=batch.stdout.index(b'\n',pos);head=batch.stdout[pos:end].decode();pos=end+1
        oid,typ,size=head.split();size=int(size)
        b=batch.stdout[pos:pos+size];pos+=size
        assert batch.stdout[pos:pos+1]==b'\n';pos+=1
        assert typ=='blob' and oid==p['git_blob'] and size==p['bytes'] and sha(b)==p['sha256'],spec
    assert pos==len(batch.stdout) and len(allpins)==86
    commands={
        'cli-version':[str(CLI),'--version'],
        'cloud-list-preflight':[str(CLI),'cloud','list','--env',release['environment_id'],'--limit','20','--json'],
        'shared-context-check':['python3','/home/chenkuichen/.config/jcv-development/shared-context.py','check'],
        'remote-seed-readback':['git','ls-remote','--refs','origin','refs/heads/'+release['branch']]
    }
    results={}
    with ThreadPoolExecutor(max_workers=4) as pool:
        future={pool.submit(capture,argv):name for name,argv in commands.items()}
        for fut in as_completed(future):
            results[future[fut]]=fut.result()
    for name,x in results.items():
        for owner in OWNERS:
            out=BASE/owner/'controller'
            for suffix,key in [('.stdout','stdout'),('.stderr','stderr')]:
                with (out/('preflight-'+name+suffix)).open('xb') as f:f.write(x[key])
        assert x['exit']==0,(name,x['stderr'].decode())
    json.loads(results['cloud-list-preflight']['stdout'])
    sc=json.loads(results['shared-context-check']['stdout'])
    assert sc['status']=='PASS' and sc['revision']==89
    assert results['remote-seed-readback']['stdout'].decode()==release['remote_readback']
    preflight={'release_path':str((BASE/'root-four-ticket-submit-release.json').relative_to(ROOT)),'release_bytes':len(raw),'release_sha256':sha(raw),'exact_unique_Git_source_API_inputs':len(allpins),'seed':release['seed'],'tree':release['tree'],'branch':release['branch'],'environment_id':release['environment_id'],'identity_before':before,'commands':{n:{k:v for k,v in x.items() if k not in ['stdout','stderr']}|{'stdout_bytes':len(x['stdout']),'stdout_sha256':sha(x['stdout']),'stderr_bytes':len(x['stderr']),'stderr_sha256':sha(x['stderr'])} for n,x in results.items()},'sealed_prompts_changed':False,'controller_product_tests':0,'source_edits':0,'index_or_ref_writes':0}
    for owner in OWNERS:dump(BASE/owner/'controller/submit-preflight.json',preflight)
    print(json.dumps({'event':'PREFLIGHT_PASS','owners':OWNERS,'release_sha256':sha(raw),'Git_inputs':len(allpins)},ensure_ascii=False),flush=True)
    def submit(owner):
        out=BASE/owner/'controller';prompt=prompts[owner];ticket=tickets[owner]
        argv=[str(CLI),'cloud','exec','--env',release['environment_id'],'--branch',release['branch'],'--attempts','1',prompt.decode('utf-8')]
        dump(out/'submit.argv.json',argv)
        start=now();startns=time.time_ns()
        dump(out/'one-native-submit-marker.json',{'owner':owner,'at_utc':start,'at_ns':startns,'release_sha256':RELEASE_SHA,'attempts':1,'state':'RESERVED_ONCE_NO_RESUBMIT_EVEN_IF_UNCERTAIN','prompt_bytes':len(prompt),'prompt_sha256':sha(prompt)})
        try:
            with (out/'submit.stdout').open('xb') as stdout,(out/'submit.stderr').open('xb') as stderr:
                process=subprocess.Popen(argv,cwd=ROOT,env=os.environ.copy(),stdout=stdout,stderr=stderr)
                dump(out/'submit-popen.json',{'owner':owner,'pid':process.pid,'started_at_utc':start,'started_at_ns':startns,'popen_at_utc':now(),'popen_at_ns':time.time_ns(),'cwd':str(ROOT),'full_argv_path':str((out/'submit.argv.json').relative_to(ROOT)),'actual_prompt_bytes':len(prompt),'actual_prompt_sha256':sha(os.fsencode(argv[-1]))})
                try:
                    code=process.wait(timeout=90);uncertain=False
                except subprocess.TimeoutExpired:
                    code=None;uncertain=True
            stdout=(out/'submit.stdout').read_bytes();stderr=(out/'submit.stderr').read_bytes()
            ids=sorted(set(re.findall(r'\btask_e_[0-9a-f]{32}\b',(stdout+b'\n'+stderr).decode('utf-8','replace'))))
            task=ids[0] if len(ids)==1 else None
            result={'owner':owner,'task_id':task,'native_task_ids_observed':ids,'pid':process.pid,'started_at_utc':start,'started_at_ns':startns,'completed_at_utc':now(),'completed_at_ns':time.time_ns(),'exit':code,'uncertain_cli_still_running':uncertain,'stdout_bytes':len(stdout),'stdout_sha256':sha(stdout),'stderr_bytes':len(stderr),'stderr_sha256':sha(stderr),'actual_prompt_bytes':len(prompt),'actual_prompt_sha256':sha(os.fsencode(argv[-1])),'state':'NATIVE_TASK_ID_RETURNED' if task and not uncertain else 'UNCERTAIN_STOP_NO_RESUBMIT','automatic_retry':False,'submits_for_ticket':1,'source_accepted':False}
        except Exception as error:
            result={'owner':owner,'task_id':None,'started_at_utc':start,'completed_at_utc':now(),'state':'SUBMIT_EXCEPTION_UNCERTAIN_NO_RESUBMIT','error_type':type(error).__name__,'error':str(error),'automatic_retry':False,'submits_for_ticket':1}
        dump(out/'submit-result.json',result)
        print(json.dumps({'event':'NATIVE_SUBMIT_RESULT',**result},ensure_ascii=False),flush=True)
        return result
    with ThreadPoolExecutor(max_workers=4) as pool:
        tasks=[pool.submit(submit,k) for k in OWNERS]
        for fut in as_completed(tasks):fut.result()
    after=identity(protected)
    for owner in OWNERS:
        dump(BASE/owner/'controller/post-submit-preservation.json',{'at_utc':now(),'identity_after':after,'sealed_prompt':{'bytes':len((ROOT/tickets[owner]['prompt_path']).read_bytes()),'sha256':sha((ROOT/tickets[owner]['prompt_path']).read_bytes())},'expected_prompt_sha256':tickets[owner]['prompt_sha256'],'controller_source_or_test_edits':0,'controller_product_tests':0,'index_or_ref_writes':0,'applies':0,'automatic_retries':0})
    print(json.dumps({'event':'POST_SUBMIT_PRESERVATION','matches_release_protected_identity':after['matches_release_protected_identity']},ensure_ascii=False),flush=True)
if __name__=='__main__':main()

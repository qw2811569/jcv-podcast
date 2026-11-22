#!/usr/bin/env python3
"""Original native S-C R1 submission, once; capture receipts, never apply."""
from pathlib import Path
import datetime, hashlib, json, os, re, subprocess, time
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
MAIN=Path('/home/chenkuichen/app/jcv-podcast')
K2=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
OUT=Path(__file__).resolve().parent
CLI='/home/chenkuichen/.local/bin/codex'
ENV={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
RELEASE_SHA='ae6d88e78b023685c8e0cd035a992d57f99c1def6db151271460223c49fae159'
PROMPT_SHA='bc0b49cf5cd3e1b69b19e6caf4f40af580c56e9408b16ac1cb8958a9fe60975c'
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def sha(b):return hashlib.sha256(b).hexdigest()
def save(n,x):
    with (OUT/n).open('x') as f:json.dump(x,f,ensure_ascii=False,indent=2);f.write('\n')
def git(cwd,*a):return subprocess.check_output(['git','-C',str(cwd),*a],env=ENV)
def index(cwd):
    p=Path(git(cwd,'rev-parse','--git-path','index').decode().strip());p=p if p.is_absolute() else cwd/p;b=p.read_bytes();return {'bytes':len(b),'sha256':sha(b)}
def identity():return {'Root_HEAD':git(ROOT,'rev-parse','HEAD').decode().strip(),'main_HEAD':git(MAIN,'rev-parse','HEAD').decode().strip(),'K2_HEAD':git(K2,'rev-parse','HEAD').decode().strip(),'Root_index':index(ROOT),'K2_index':index(K2)}
def capture(n,argv):
    started=now();mono=time.monotonic_ns();r=subprocess.run(argv,cwd=ROOT,env=ENV,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    for suffix,b in [('stdout',r.stdout),('stderr',r.stderr)]:
        with (OUT/(n+'.'+suffix)).open('xb') as f:f.write(b)
    save(n+'.json',{'started_at':started,'finished_at':now(),'elapsed_ns':str(time.monotonic_ns()-mono),'argv':argv,'cwd':str(ROOT),'exit':r.returncode,'stdout_bytes':len(r.stdout),'stdout_sha256':sha(r.stdout),'stderr_bytes':len(r.stderr),'stderr_sha256':sha(r.stderr)})
    assert r.returncode==0,(n,r.returncode)
    return r.stdout

def main():
    assert Path.cwd().resolve()==ROOT
    assert not (OUT/'no-resubmit-marker.json').exists(),'Existing marker: recover same task only; never resubmit'
    release_raw=(OUT/'root-submit-release.json').read_bytes();assert len(release_raw)==3223 and sha(release_raw)==RELEASE_SHA
    release=json.loads(release_raw);assert release['decision']=='SUBMIT_RELEASE' and release['approved'] is True and release['actual_current_grant_authorized'] is True
    assert release['max_cloud_submit_attempts']==1 and release['max_actual_focused_runs']==1 and release['automatic_retry'] is False and release['budgets_reset'] is False
    seed,tree,branch=release['seed'],release['tree'],release['branch']
    assert seed=='4ddf9c7805eff2dcf8dee68907658f6b2044ef46' and tree=='d586fca55c054db61c0e23c8b819dc100d4788e4' and branch=='p3/calendar-vs-r1-20261024'
    assert release['environment_id']=='6ad1968ccfd48191988f35f28ba7b8a8' and release['submission_cwd']==str(ROOT)
    prompt=(OUT/'actual-author-prompt.md').read_bytes();header=(OUT/'prompt-header.txt').read_bytes();footer=(OUT/'prompt-footer.txt').read_bytes();base=(OUT.parent.parent/'author-prompt.md').read_bytes();grant=(OUT/'current-root-execution-release.txt').read_bytes()
    assert len(prompt)==release['actual_prompt_bytes']==111898 and sha(prompt)==release['actual_prompt_sha256']==PROMPT_SHA and len(prompt)<131071
    assert len(base)==109141 and sha(base)=='8d84f7567a8513b5707f0e302985767996b8a7880585d801b7017d924a9c626b' and prompt==header+base+footer
    assert header.startswith(grant) and sha(grant)==release['current_grant_sha256'] and b'ROOT CURRENT EXECUTION RELEASE' in header
    assert git(ROOT,'rev-parse',seed+'^{tree}').decode().strip()==tree
    before=identity();assert before['Root_HEAD']=='84ee22d780edcc1f1f0a15dc93d5d7c6d4645458' and before['main_HEAD']=='61be6aef29358dc57aba4f2d418f32c22cb59350' and before['K2_HEAD']=='8f2a63807e4db6923177219adc2076829678c5a0'
    shared=json.loads(capture('submit-shared-context',['python3','/home/chenkuichen/.config/jcv-development/shared-context.py','check']));assert shared['status']=='PASS' and shared['revision']==89 and shared['stateSha256']=='dc50493fcefb5cdb135e23d77cf469247a585a9386dae23e587cafd559bfb1a6'
    remote=capture('submit-remote',['git','ls-remote','--heads','origin',branch]);assert remote.decode().split()==[seed,'refs/heads/'+branch]
    capture('submit-index-vs-seed',['git','-C',str(K2),'diff-index','--cached','--quiet',seed,'--'])
    assert identity()==before
    save('submit-preflight.json',{'at':now(),'status':'ROOT_RELEASED_ONCE','Root_release_bytes':len(release_raw),'Root_release_sha256':RELEASE_SHA,'actual_prompt_bytes':len(prompt),'actual_prompt_sha256':sha(prompt),'current_grant_sha256':sha(grant),'current_grant_in_actual_argv':True,'seed':seed,'tree':tree,'branch':branch,'environment_id':release['environment_id'],'identity':before,'shared_context':shared,'Root_accepted_fresh_610_readback':release['worker_fresh_610_readback_accepted_as_metadata'],'product_tests':0,'product_apply':0})
    argv=[CLI,'cloud','exec','--env',release['environment_id'],'--branch',branch,'--attempts','1',prompt.decode('utf-8')]
    save('submit.argv.json',argv)
    save('no-resubmit-marker.json',{'at':now(),'status':'RESERVED_BEFORE_POPEN','attempts':1,'automatic_retry':False,'prompt_sha256':sha(prompt),'Root_release_sha256':RELEASE_SHA,'seed':seed,'tree':tree,'branch':branch})
    started=now();tick=time.monotonic_ns();start_ns=time.time_ns()
    with (OUT/'submit.stdout').open('xb') as stdout,(OUT/'submit.stderr').open('xb') as stderr:
        try:
            p=subprocess.Popen(argv,cwd=ROOT,env=ENV,stdout=stdout,stderr=stderr)
            save('submit-popen.json',{'at':now(),'pid':p.pid,'cwd':str(ROOT),'argv_file':'submit.argv.json','actual_prompt_bytes':len(prompt),'current_grant_in_actual_prompt':True,'start_time_ns':str(start_ns),'automatic_retry':False})
            code=p.wait()
        except BaseException as error:
            save('submit-uncertain.json',{'at':now(),'name':type(error).__name__,'message':str(error),'no_resubmit':True});raise
    stdout=(OUT/'submit.stdout').read_bytes();stderr=(OUT/'submit.stderr').read_bytes();ids=sorted(set(re.findall(r'task_e_[0-9a-f]+',(stdout+stderr).decode(errors='replace'))))
    result={'schema':'SC-original-R1-native-submit-result/v1','started_at':started,'finished_at':now(),'start_time_ns':str(start_ns),'elapsed_ns':str(time.monotonic_ns()-tick),'pid':p.pid,'exit':code,'task_id':ids[0] if len(ids)==1 else None,'observed_ids':ids,'status':'SUBMITTED_REAL_ID' if code==0 and len(ids)==1 else 'UNCERTAIN_NO_RESUBMIT','actual_full_argv_file':'submit.argv.json','prompt_bytes':len(prompt),'prompt_sha256':sha(prompt),'current_grant_in_actual_prompt':True,'stdout_bytes':len(stdout),'stdout_sha256':sha(stdout),'stderr_bytes':len(stderr),'stderr_sha256':sha(stderr),'cwd':str(ROOT),'environment_id':release['environment_id'],'seed':seed,'tree':tree,'branch':branch,'attempts':1,'automatic_retry':False,'no_resubmit':True,'product_apply':0,'controller_tests':0}
    save('submit-result.json',result);after=identity();save('submit-after-preservation.json',{'at':now(),'before':before,'after':after,'same':before==after,'nonowned_refs_not_frozen':True,'product_apply':0,'controller_tests':0})
    print(json.dumps(result,ensure_ascii=False),flush=True)
if __name__=='__main__':main()

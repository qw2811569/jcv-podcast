"""Read-only status and one native full diff per released M/T/R/X task. Never apply."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor,as_completed
import datetime,hashlib,importlib.util,json,os,re,subprocess,sys,time

ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
BASE=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-remaining-source-dispatch'
CLI='/home/chenkuichen/.local/bin/codex'
ENV={**os.environ,'GIT_OPTIONAL_LOCKS':'0'}
OLD_READER=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/V/controller/current-execution/controller/native-readback.py'
SPEC=importlib.util.spec_from_file_location('verified_native_patch_decoder_readonly',OLD_READER)
DECODER=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(DECODER)
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()
sha=lambda b:hashlib.sha256(b).hexdigest()
blob=lambda b:hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
RELEASE=json.loads((BASE/'root-four-ticket-submit-release.json').read_text())
TICKETS={x['owner']:x for x in RELEASE['tickets']}
SEED=RELEASE['seed']
def save(out,name,value):
    with (out/name).open('x') as f:json.dump(value,f,ensure_ascii=False,indent=2);f.write('\n')
def execute(out,stem,argv):
    start=now();ns=time.time_ns()
    with (out/(stem+'.stdout')).open('xb') as stdout,(out/(stem+'.stderr')).open('xb') as stderr:
        p=subprocess.Popen(argv,cwd=ROOT,env=ENV,stdout=stdout,stderr=stderr)
        code=p.wait()
    a=(out/(stem+'.stdout')).read_bytes();b=(out/(stem+'.stderr')).read_bytes()
    return {'argv':argv,'cwd':str(ROOT),'pid':p.pid,'started_at_utc':start,'started_at_ns':ns,'completed_at_utc':now(),'completed_at_ns':time.time_ns(),'exit':code,'stdout_path':stem+'.stdout','stdout_bytes':len(a),'stdout_sha256':sha(a),'stderr_path':stem+'.stderr','stderr_bytes':len(b),'stderr_sha256':sha(b)}
def status(owner):
    out=BASE/owner/'controller'
    if (out/'one-full-collection-marker.json').exists():return {'owner':owner,'state':'FULL_ALREADY_RESERVED_SKIP_STATUS_NO_REREAD'}
    task=json.loads((out/'submit-result.json').read_text())['task_id'];assert task
    n=len(list(out.glob('status-[0-9][0-9][0-9].json')))+1
    assert n<=24,'Finite monitor bound reached; no further Cloud call'
    stem='status-'+str(n).zfill(3);r=execute(out,stem,[CLI,'cloud','status',task])
    raw=(out/(stem+'.stdout')).read_bytes()
    first=raw.decode('utf-8','replace').splitlines()[0] if raw else ''
    r.update({'owner':owner,'task_id':task,'first_line':first,'READY':r['exit']==0 and first.startswith('[READY]')})
    save(out,stem+'.json',r)
    return r
def collect(owner):
    out=BASE/owner/'controller';assert not (out/'one-full-collection-marker.json').exists()
    stat=json.loads(sorted(out.glob('status-[0-9][0-9][0-9].json'))[-1].read_text())
    task=json.loads((out/'submit-result.json').read_text())['task_id']
    assert stat['task_id']==task and stat['READY'] and stat['first_line'].startswith('[READY]')
    argv=[CLI,'cloud','diff',task,'--attempt','1']
    save(out,'one-full-collection-marker.json',{'owner':owner,'task_id':task,'at_utc':now(),'at_ns':time.time_ns(),'argv':argv,'state':'ONE_FULL_RESERVED_NO_RETRY_EVEN_IF_NEGATIVE'})
    result=execute(out,'native-full',argv)
    # Keep CLI original stdout under its actual name; no extra Cloud read or product application.
    result.update({'owner':owner,'task_id':task,'bytes':result['stdout_bytes'],'sha256':result['stdout_sha256'],'full_once':True,'source_accepted':False,'apply':False})
    save(out,'native-full.json',result)
    print(json.dumps({'event':'NATIVE_FULL_RECEIVED',**result},ensure_ascii=False),flush=True)
    return result
def inventory(owner):
    out=BASE/owner/'controller';assert not (out/'native-inventory.json').exists()
    full=json.loads((out/'native-full.json').read_text())
    raw=(out/full['stdout_path']).read_bytes();assert sha(raw)==full['sha256'] and len(raw)==full['bytes']
    owned=set(TICKETS[owner]['source_test_paths'])
    rows=[];neg=[];decoded={};prefix='podcast/review/system-completion-2026-10-24/'
    sections=re.split(rb'(?m)^diff --git ',raw)[1:]
    for section in sections:
        row={}
        try:
            path=DECODER.destination(section);row['path']=path
            assert not path.startswith('/') and not any(x in ('..','.git') for x in path.split('/'))
            assert path not in decoded
            match=re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)',section)
            assert match and len(match[1])==len(match[2])==40,'Full native old/new blob IDs required'
            old,new=match[1].decode(),match[2].decode();row.update({'native_old_blob':old,'native_new_blob':new})
            kind='OWNED_SOURCE_OR_TEST' if path in owned else 'NEW_REVIEW_EVIDENCE' if old=='0'*40 and path.startswith(prefix) else 'OUT_OF_SCOPE_NATIVE_CHANGE'
            row['classification']=kind;row['within_original_owner_scope']=kind!='OUT_OF_SCOPE_NATIVE_CHANGE'
            if kind=='OUT_OF_SCOPE_NATIVE_CHANGE':neg.append({'path':path,'scope':'OUT_OF_SCOPE_NATIVE_CHANGE_PRESERVED_NOT_APPLIED'})
            if new=='0'*40:
                row.update({'deletion':True,'native_blob_verified':False,'raw_diff_preserved':True});rows.append(row);continue
            assert b'GIT binary patch' not in section and b'Binary files ' not in section,'Binary bytes retained only in raw diff'
            assert not re.search(rb'(?m)^(?:new file mode|new mode) 120000',section),'Symlink retained only in raw diff'
            if old=='0'*40:original=b''
            else:
                z=subprocess.run(['git','show',SEED+':'+path],cwd=ROOT,env=ENV,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
                assert z.returncode==0,'Native old path absent from released seed'
                original=z.stdout;assert blob(original)==old,'Native old blob differs from exact released seed'
            value=DECODER.decode(original,section)
            assert blob(value)==new,'Decoded new bytes differ from native new blob'
            folder='native-source-candidates' if path in owned else 'native-author-originals' if kind=='NEW_REVIEW_EVIDENCE' else 'native-out-of-scope-originals'
            target=out/folder/path;assert not target.exists()
            target.parent.mkdir(parents=True,exist_ok=True)
            with target.open('xb') as f:f.write(value)
            decoded[path]=value
            row.update({'native_blob_verified':True,'bytes':len(value),'sha256':sha(value),'readonly_review_copy':str(target.relative_to(ROOT)),'source_applied':False})
        except Exception as e:
            row['native_blob_verified']=False
            neg.append({'path':row.get('path'),'decode_error_type':type(e).__name__,'reason':str(e)})
        rows.append(row)
    raw_receipts=[];metadata=[]
    for path,value in decoded.items():
        if path in owned:continue
        if path.endswith(('.stdout','.stderr','.log','.tap','.txt')):
            lines=value.decode('utf-8','replace').splitlines();footer={};failure=[]
            for n,line in enumerate(lines,1):
                m=re.match(r'^(?:# |ℹ\s*)(tests|suites|pass|fail|cancelled|skipped|todo) (\d+)$',line)
                if m:footer[m[1]]={'value':int(m[2]),'raw_line':n}
                if re.match(r'^\s*not ok \d+ - ',line) or re.match(r'^✖ ',line):failure.append({'raw_line':n,'text':line})
            raw_receipts.append({'path':path,'bytes':len(value),'sha256':sha(value),'footer':footer,'failure_lines':failure})
        if path.endswith('.json'):
            m={'path':path,'bytes':len(value),'sha256':sha(value)}
            try:
                obj=json.loads(value);m['top_keys']=list(obj) if isinstance(obj,dict) else None
                if isinstance(obj,dict):
                    for key in ['argv','command','commands','node','node_version','runtime','exit','exit_code','started_at_utc','completed_at_utc','status','result']:
                        if key in obj and len(json.dumps(obj[key],ensure_ascii=False))<8000:m[key]=obj[key]
            except Exception as e:m['json_parse_error']=str(e)
            metadata.append(m)
    res={'schema':'remaining-first-native-readonly-inventory/v1','at_utc':now(),'owner':owner,'task_id':full['task_id'],'source_seed':SEED,'native_full':full,'native_file_count':len(rows),'verified_file_count':len(decoded),'native_files':rows,'scope_or_decode_negatives':neg,'raw_readbacks':raw_receipts,'author_metadata_readbacks':metadata,'changed_owned_paths':sorted(set(decoded)&owned),'unchanged_or_undelivered_owned_paths':sorted(owned-set(decoded)),'only_review_candidates_no_product_apply':True,'source_accepted':False,'controller_tests':0,'Pi_calls':0,'new_cloud_submits':0,'no_budget_reset':True}
    save(out,'native-inventory.json',res)
    print(json.dumps({'event':'NATIVE_INVENTORY','owner':owner,'task_id':full['task_id'],'native_file_count':len(rows),'verified_file_count':len(decoded),'scope_or_decode_negatives':neg,'changed_owned_count':len(set(decoded)&owned),'raw_footers':[{'path':z['path'],'footer':z['footer'],'failure_lines':z['failure_lines']} for z in raw_receipts if z['footer'] or z['failure_lines']],'source_accepted':False},ensure_ascii=False),flush=True)
    return res
def preservation(owner):
    out=BASE/owner/'controller'
    original=json.loads((out/'post-submit-preservation.json').read_text())['identity_after']
    state={}
    for label,cwd in [('Root',ROOT),('K2',Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')),('main',Path('/home/chenkuichen/app/jcv-podcast'))]:
        state[label+'_HEAD']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=cwd,env=ENV).decode().strip()
        if label!='main':
            name=subprocess.check_output(['git','rev-parse','--git-path','index'],cwd=cwd,env=ENV).decode().strip()
            ip=Path(name);ip=ip if ip.is_absolute() else cwd/ip;state[label+'_index_sha256']=sha(ip.read_bytes())
    state['all_3HEAD_2index_preserved']=all(original[k]==v for k,v in state.items() if k!='all_3HEAD_2index_preserved')
    raw=(ROOT/TICKETS[owner]['prompt_path']).read_bytes()
    state['sealed_prompt_preserved']=len(raw)==TICKETS[owner]['prompt_bytes'] and sha(raw)==TICKETS[owner]['prompt_sha256']
    state['at_utc']=now();state['controller_tests']=0;state['product_apply']=False
    save(out,'post-full-preservation.json',state)
    print(json.dumps({'event':'POST_FULL_PRESERVATION','owner':owner,**state},ensure_ascii=False),flush=True)
if __name__=='__main__':
    if sys.argv[1:]==['status']:
        with ThreadPoolExecutor(max_workers=4) as pool:
            for f in as_completed([pool.submit(status,k) for k in ['M','T','R','X']]):print(json.dumps(f.result(),ensure_ascii=False),flush=True)
    elif len(sys.argv)==3 and sys.argv[1]=='receive' and sys.argv[2] in ['M','T','R','X']:
        owner=sys.argv[2];collect(owner);inventory(owner);preservation(owner)
    else:raise SystemExit('Only status or receive OWNER; no product execution/apply supported')

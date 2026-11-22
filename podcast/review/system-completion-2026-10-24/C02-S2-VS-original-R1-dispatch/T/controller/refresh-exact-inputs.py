#!/usr/bin/env python3
"""T R1 metadata only: read exact Git objects/remote, preserve receipts; never mutate Git."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import datetime
import hashlib
import json
import re
import subprocess
import time

ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
REVIEW=ROOT/'podcast/review/system-completion-2026-10-24'
OLD=REVIEW/'C02-S2-remaining-source-dispatch/T'
NEW=REVIEW/'C02-S2-VS-original-R1-dispatch/T'
OUT=NEW/'controller'
SEED='a1939fd6ce3ba949a69ca1c80a33830b8a69025e'
TREE='098de08df19a36ef998c00cc557c835a8a651417'
BRANCH='p3/s2-consumer-initial-source-20261025'
PARENT='5af50c29b1391e99cf8d309ae2acbcc87597a45d'
sha=lambda b:hashlib.sha256(b).hexdigest()
blob=lambda b:hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
utc=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()

def save(name,value):
    data=value if isinstance(value,bytes) else json.dumps(value,ensure_ascii=False,indent=2).encode()+b'\n'
    with (OUT/name).open('xb') as f:f.write(data)
    return {'path':str((OUT/name).relative_to(ROOT)),'bytes':len(data),'sha256':sha(data)}

def git(args,cwd=ROOT):
    return subprocess.check_output(['git',*args],cwd=cwd)

def protect():
    result={}
    for label,path in [('Root',ROOT),('K2',Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')),('main',Path('/home/chenkuichen/app/jcv-podcast'))]:
        result[label+'_HEAD']=git(['rev-parse','HEAD'],path).decode().strip()
        if label!='main':
            index=Path(git(['rev-parse','--git-path','index'],path).decode().strip())
            if not index.is_absolute():index=path/index
            result[label+'_index_sha256']=sha(index.read_bytes())
    return result

def read_object(path):
    p=subprocess.run(['git','show',SEED+':'+path],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    return path,p.returncode,p.stdout,p.stderr

def main():
    before=protect();save('protected-before.json',before)
    release_path=REVIEW/'C02-S2-remaining-source-dispatch/initial-source-candidate-controller/release.json'
    release_raw=release_path.read_bytes();assert sha(release_raw)=='2191bd68812897fcab048680f7dc3ab5f4d7c0ec5e1e41e7b95b538353ad053e'
    release=json.loads(release_raw);assert (release['seed'],release['tree'],release['branch'],release['parent'])==(SEED,TREE,BRANCH,PARENT)
    receipt_path=REVIEW/'C02-S2-remaining-source-dispatch/original-r1-candidate-author-receipt.json'
    receipt=receipt_path.read_bytes();assert len(receipt)==1278 and sha(receipt)=='a2bf35be2a54c14f6afef8f795aa384d2142fc08b8c77e902f2f86770615d9f8'
    assert git(['rev-parse',SEED+'^{tree}']).decode().strip()==TREE
    assert git(['show','-s','--format=%P',SEED]).decode().strip()==PARENT
    assert set(git(['diff-tree','--no-commit-id','--name-only','-r',PARENT,SEED]).decode().splitlines())=={f['path'] for f in release['files']}
    argv=['git','ls-remote','origin','refs/heads/'+BRANCH]
    start=utc();ns=time.time_ns();p=subprocess.Popen(argv,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE);out,err=p.communicate();end=utc();en=time.time_ns()
    stdout=save('new-seed-remote-readback.stdout',out);stderr=save('new-seed-remote-readback.stderr',err)
    save('new-seed-remote-readback.json',{'argv':argv,'cwd':str(ROOT),'pid':p.pid,'started_at_utc':start,'started_at_ns':ns,'completed_at_utc':end,'completed_at_ns':en,'exit':p.returncode,'stdout':stdout,'stderr':stderr,'attempts':1})
    assert p.returncode==0 and out==f'{SEED}\trefs/heads/{BRANCH}\n'.encode()
    old=json.loads((OLD/'input-pins.json').read_text());inv=json.loads((OLD/'controller/native-inventory.json').read_text());native={f['path']:f for f in inv['native_files']}
    authorities=list(old['authority_inputs'])
    additions=[
      ('INITIAL_ACTIVE_WORK_ORDER',OLD/'work-order-final.md'),
      ('INITIAL_PI_FULL_REPORT',OLD/'controller/pi-initial-review/report.md'),
      ('ROOT_INITIAL_REJECT_DISPOSITION',OLD/'controller/pi-initial-review/root-disposition.json'),
      ('CURRENT_UNSPENT_R1_ROOT_RULING',REVIEW/'C02-S2-remaining-source-dispatch/root-unspent-original-r1-execution-ruling.md'),
      ('CURRENT_R1_CANDIDATE_AUTHOR_RECEIPT',receipt_path),
    ]
    for role,path in additions:
        data=path.read_bytes();authorities.append({'path':str(path.relative_to(ROOT)),'role':role,'bytes':len(data),'sha256':sha(data)})
    paths={v['path'] for v in old['source_test_inputs']+old['readonly_API_inputs']+authorities+release['files']}
    with ThreadPoolExecutor(max_workers=8) as pool:objects={row[0]:row[1:] for row in pool.map(read_object,sorted(paths))}
    owned=[]
    for item in old['source_test_inputs']:
        path=item['path'];code,data,_=objects[path];assert code==0
        expected=native[path] if path in native else item
        expected_blob=expected['native_new_blob'] if path in native else expected['git_blob']
        assert blob(data)==expected_blob and len(data)==expected['bytes'] and sha(data)==expected['sha256']
        if path in native:assert data==(ROOT/native[path]['readonly_review_copy']).read_bytes()
        owned.append({'path':path,'git_blob':blob(data),'bytes':len(data),'sha256':sha(data),'origin':'INITIAL_NATIVE_BLOB' if path in native else 'UNCHANGED_PARENT_TEST','new_seed_exact_verified':True,'actual_author_execution_before':False})
    foreign=[]
    for item in old['readonly_API_inputs']:
        code,data,_=objects[item['path']];assert code==0
        assert blob(data)==item['git_blob'] and len(data)==item['bytes'] and sha(data)==item['sha256']
        foreign.append({k:item[k] for k in ('path','git_blob','bytes','sha256')})
    all_native=[]
    for item in release['files']:
        code,data,_=objects[item['path']];assert code==0
        assert blob(data)==item['new_blob'] and len(data)==item['bytes'] and sha(data)==item['sha256']
        all_native.append({'owner':item['owner'],'path':item['path'],'git_blob':blob(data),'bytes':len(data),'sha256':sha(data)})
    auth=[]
    for item in authorities:
        local=(ROOT/item['path']).read_bytes();assert len(local)==item['bytes'] and sha(local)==item['sha256']
        code,data,err=objects[item['path']]
        if code==0:assert len(data)==item['bytes'] and sha(data)==item['sha256']
        else:assert b'does not exist in' in err or b'exists on disk, but not in' in err
        auth.append({'path':item['path'],'role':item['role'],'bytes':item['bytes'],'sha256':item['sha256'],'new_seed_exists':code==0,'new_seed_exact':code==0,'git_blob':blob(data) if code==0 else None,'delivery':'EXACT_SEED_READ' if code==0 else 'FULL_INLINE_ONCE','source_metadata_not_execution_proof':True})
    legacy=[]
    for item in old['legacy_complete_functions']:
        code,data,_=objects[item['path']];assert code==0
        name=item['export'].encode();matches=list(re.finditer(rb'(?:export\s+)?function\s+'+re.escape(name)+rb'\s*\(',data));valid=[]
        for m in matches:
            raw=data[m.start():m.start()+item['declaration_and_body_bytes']]
            if sha(raw)==item['function_sha256']:valid.append(raw)
        assert len(valid)==1,(item['export'],len(valid))
        legacy.append({**item,'new_seed_complete_declaration_and_body_exact':True,'actual_exact_occurrences':1})
    after=protect();assert before==after;save('protected-after.json',after)
    result={'schema':'T-original-R1-exact-inputs/v1','status':'EXACT_INPUTS_READY_NO_SUBMIT','at_utc':utc(),'seed':SEED,'tree':TREE,'branch':BRANCH,'parent':PARENT,'source_accepted':False,'owned_source_test_inputs':owned,'readonly_foreign_API_inputs':foreign,'all_20_initial_native_blobs_verified':all_native,'legacy_complete_functions':legacy,'required_authorities':auth,'root_release_provenance':{'path':str(release_path.relative_to(ROOT)),'bytes':len(release_raw),'sha256':sha(release_raw),'required_for_author_full_text':False,'author_uses_complete_compact_receipt_inline':True},'compact_receipt':{'path':str(receipt_path.relative_to(ROOT)),'bytes':len(receipt),'sha256':sha(receipt)},'protected_before':before,'protected_after':after,'full_original_3HEAD_2index_unchanged':before==after,'initial_runtime_evidence_still_missing':True,'this_preparation':{'models':0,'Pi':0,'Cloud':0,'product_tests':0,'Git_index_refs_seed_writes':0,'apply':0,'submit':0}}
    save('input-pins.json',result)
    print(json.dumps({'status':result['status'],'owned':len(owned),'foreign_API':len(foreign),'native_blobs':len(all_native),'legacy':len(legacy),'authorities':len(auth),'missing_authorities':[a['path'] for a in auth if not a['new_seed_exists']],'protected_unchanged':before==after},ensure_ascii=False))

if __name__=='__main__':main()

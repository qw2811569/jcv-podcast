#!/usr/bin/env python3
"""X original R1: exact read-only Git pins + full inline authority task. No model/tests."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import datetime
import hashlib
import json
import re
import subprocess

R=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
V=R/'podcast/review/system-completion-2026-10-24'
O=V/'C02-S2-remaining-source-dispatch/X'
N=V/'C02-S2-VS-original-R1-dispatch/X'
C=N/'controller'
S='d3406a716b22b4da42b5c589d7a9ade867fff59b'
TREE='222a05bccc19c3a2a1bf0dc99f863ffbd7cd8268'
BRANCH='p3/s2-original-r1-author-inputs-20261025'
PARENT='a1939fd6ce3ba949a69ca1c80a33830b8a69025e'
sha=lambda b:hashlib.sha256(b).hexdigest()
blob=lambda b:hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
utc=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()

def save(path,value):
    data=value if isinstance(value,bytes) else json.dumps(value,ensure_ascii=False,indent=2).encode()+b'\n'
    with path.open('xb') as f:f.write(data)
    return {'path':str(path.relative_to(R)),'bytes':len(data),'sha256':sha(data)}

def git(args,cwd=R):return subprocess.check_output(['git',*args],cwd=cwd)

def protect():
    d={}
    for name,path in [('Root',R),('K2',Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')),('main',Path('/home/chenkuichen/app/jcv-podcast'))]:
        d[name+'_HEAD']=git(['rev-parse','HEAD'],path).decode().strip()
        if name!='main':
            ix=Path(git(['rev-parse','--git-path','index'],path).decode().strip());d[name+'_index_sha256']=sha((ix if ix.is_absolute() else path/ix).read_bytes())
    return d

def read(path):
    p=subprocess.run(['git','show',S+':'+path],cwd=R,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    return path,p.returncode,p.stdout,p.stderr

def main():
    before=protect();old=json.loads((O/'input-pins.json').read_text());inv=json.loads((O/'controller/native-inventory.json').read_text())
    release_path=V/'C02-S2-remaining-source-dispatch/author-inputs-seed-controller/release.json';release_raw=release_path.read_bytes();release=json.loads(release_raw)
    receipt_path=V/'C02-S2-remaining-source-dispatch/original-r1-author-inputs-transport-receipt.json';receipt=receipt_path.read_bytes();receipt_json=json.loads(receipt)
    assert (release['seed'],release['tree'],release['branch'],release['parent'])==(S,TREE,BRANCH,PARENT)
    assert receipt_json['source']['seed']==S and receipt_json['mandatory_full_git_authorities']==release['files']
    assert git(['rev-parse',S+'^{tree}']).decode().strip()==TREE and git(['show','-s','--format=%P',S]).decode().strip()==PARENT
    assert set(git(['diff-tree','--no-commit-id','--name-status','-r',PARENT,S]).decode().splitlines())=={'A\t'+f['path'] for f in release['files']}
    initial_release=json.loads((V/'C02-S2-remaining-source-dispatch/initial-source-candidate-controller/release.json').read_text())
    native={f['path']:f for f in inv['native_files']};assert len(native)==4
    extras=['podcast/tools/lib/notion-recording-delivery.mjs','podcast/tools/lib/notion-stdio-client.mjs']
    report=O/'controller/pi-initial-review-preparation/report.md';reportraw=report.read_bytes()
    assert len(reportraw)==4614 and sha(reportraw)=='dfc4f2c5d2b760e369ed566a5e7bbf656c30b0aecb27dff4733ccbbddb36dd23'
    boundary=O/'root-original-r1-boundary-ruling.md';br=boundary.read_bytes();assert sha(br)=='ec08d71a440f66b0f820394f02e16b9f9e6e34580edc6f233c3ceab735c68da4'
    authorities=[{k:a[k] for k in ('path','role','bytes','sha256')} for a in old['authority_inputs']]
    additions=[('INITIAL_ACTIVE_X_WORKORDER',O/'work-order-final.md'),('INITIAL_PI_FULL_REPORT',report),('ROOT_INITIAL_DISPOSITION',O/'controller/pi-initial-review-preparation/root-disposition.json'),('CURRENT_X_BOUNDARY_RULING',boundary),('CURRENT_COMMON_UNSPENT_R1_RULING',V/'C02-S2-remaining-source-dispatch/root-unspent-original-r1-execution-ruling.md'),('CURRENT_ROOT_SOURCE_RECEIPT',receipt_path)]
    for role,p in additions:
        raw=p.read_bytes();authorities.append({'path':str(p.relative_to(R)),'role':role,'bytes':len(raw),'sha256':sha(raw)})
    paths={a['path'] for a in authorities+old['readonly_API_inputs']+old['source_test_inputs']+initial_release['files']}|set(extras)
    with ThreadPoolExecutor(max_workers=8) as pool:objects={x[0]:x[1:] for x in pool.map(read,sorted(paths))}
    own=[]
    for path,f in native.items():
        code,raw,_=objects[path];assert code==0 and blob(raw)==f['native_new_blob'] and len(raw)==f['bytes'] and sha(raw)==f['sha256'];assert raw==(R/f['readonly_review_copy']).read_bytes()
        own.append({'path':path,'git_blob':blob(raw),'bytes':len(raw),'sha256':sha(raw),'native_initial_identity_only_not_executed_before':True})
    foreign=[]
    for a in old['readonly_API_inputs']:
        code,raw,_=objects[a['path']];assert code==0 and blob(raw)==a['git_blob'] and len(raw)==a['bytes'] and sha(raw)==a['sha256'];foreign.append({k:a[k] for k in ('path','git_blob','bytes','sha256')})
    all20=[]
    for a in initial_release['files']:
        code,raw,_=objects[a['path']];assert code==0 and blob(raw)==a['new_blob'] and len(raw)==a['bytes'] and sha(raw)==a['sha256'];all20.append({'owner':a['owner'],'path':a['path'],'git_blob':blob(raw),'bytes':len(raw),'sha256':sha(raw)})
    rpc=[]
    for path in extras:
        code,raw,_=objects[path];assert code==0
        rpc.append({'path':path,'git_blob':blob(raw),'bytes':len(raw),'sha256':sha(raw),'readonly':True})
    auth=[]
    for a in authorities:
        local=(R/a['path']).read_bytes();assert len(local)==a['bytes'] and sha(local)==a['sha256'];code,raw,err=objects[a['path']]
        if code==0:assert raw==local
        else:assert b'does not exist in' in err or b'exists on disk, but not in' in err
        auth.append({**a,'new_seed_exists':code==0,'git_blob':blob(raw) if code==0 else None,'delivery':'EXACT_FULL_GIT_READ' if code==0 else 'FULL_INLINE_ONCE'})
    legacy=[]
    for a in old['legacy_complete_functions']:
        raw=objects[a['path']][1];matches=list(re.finditer(rb'(?:export\s+)?function\s+'+re.escape(a['export'].encode())+rb'\s*\(',raw));assert sum(sha(raw[m.start():m.start()+a['declaration_and_body_bytes']])==a['function_sha256'] for m in matches)==1
        legacy.append({**a,'new_seed_full_declaration_body_exact':True})
    after=protect();assert before==after
    inp={'schema':'X-original-R1-exact-inputs/v1','at_utc':utc(),'seed':S,'tree':TREE,'branch':BRANCH,'parent':PARENT,'own4':own,'foreign_readonly_API':foreign,'fixed_Notion_readonly_RPC_implementation':rpc,'all_initial20_native_source_blobs_unchanged':all20,'legacy_four_full':legacy,'required_authorities':auth,'root_release':{'path':str(release_path.relative_to(R)),'bytes':len(release_raw),'sha256':sha(release_raw),'controller_only_provenance_not_author_required':True},'protected_before':before,'protected_after':after,'3HEAD_2index_exact':True,'all_other_concurrent_refs_not_scanned_or_frozen':True,'source_accepted':False,'R1_used':False,'product_tests_models_Cloud_Pi_Git_writes':0}
    save(C/'input-pins.json',inp)
    sources=[N/'work-order.md',O/'work-order-final.md',report,boundary,V/'C02-S2-remaining-source-dispatch/root-unspent-original-r1-execution-ruling.md',O/'controller/pi-initial-review-preparation/root-disposition.json',receipt_path]
    parts=[b'BEGIN X ORIGINAL UNIQUE R1 AUTHOR TASK\n'];offset=len(parts[0]);maps=[]
    for number,path in enumerate(sources,1):
        raw=path.read_bytes();start=f'\n[S{number}: {path.name}]\n'.encode();end=f'\n[/S{number}]\n'.encode();parts.extend([start,raw,end]);offset+=len(start);maps.append({'section':number,'path':str(path.relative_to(R)),'offset':offset,'bytes':len(raw),'sha256':sha(raw)});offset+=len(raw)+len(end)
    rows=[[a[k] for k in ('path','git_blob','bytes','sha256')] for a in auth if a['new_seed_exists']]
    assert len(rows)==11
    parts.extend([b'\nMANDATORY FULL EXACT d340 GIT READS [path,blob,bytes,SHA256]:\n',json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode()+b'\n',b'\nFIXED READONLY RPC SOURCES [path,blob,bytes,SHA256]:\n',json.dumps([[a[k] for k in ('path','git_blob','bytes','sha256')] for a in rpc],ensure_ascii=False,separators=(',',':')).encode()+b'\n'])
    parts.append(('以上11authority及2個RPC source都從本次d340 native checkout Git完整讀，按表核exact，不是外controller指標。3個共同大原文已exact加入Git，不裁任何scope/Done；其餘not-in-seed必讀原文全文一次。原readiness X工單及舊Root ruling已nested在完整initial active WO，各一次。\n'
      '原source table是歷史；實際R1先核HEAD/tree及四owned工作bytes等新seed，再每dev/final採真before/executed/after。四native blobs只證交付，不是執行鏈；初次缺raw/TAP/normal/兩OS不推沒跑。\n'
      '完整Root X boundary ruling明確保成立的同步initiation/awaitoutside，不因async字樣重寫。新source拒絕與歷史ownB/每effect/typed/partial全部補；零外網，沒有schedule/Drive/prewritegrant/author/inbox/nativecanonical scope。current grant覆歷史DRAFT等待，原唯一R1/一次Pi/3dev+1final及全部acceptance gates不增不reset。\n'
      'END X ORIGINAL UNIQUE R1 AUTHOR TASK\n').encode())
    body=b''.join(parts);missing=[]
    for a in auth:
        if a['new_seed_exists']:continue
        raw=(R/a['path']).read_bytes();assert body.count(raw)==1,(a['path'],body.count(raw));missing.append({**a,'offset':body.index(raw),'full_once':True})
    for a in maps:assert body[a['offset']:a['offset']+a['bytes']]==(R/a['path']).read_bytes()
    save(N/'author-task.md',body)
    save(C/'inline-byte-map.json',{'schema':'X-original-R1-inline-byte-map/v1','at_utc':utc(),'body_bytes':len(body),'body_sha256':sha(body),'sections':maps,'missing_authorities_full_once':missing,'11_Git_full_authority_reads':rows,'fixed_RPC_readonly_full_reads':rpc,'new_workorder_full_once':True,'model_compose_submit_or_tests':0})
    print(json.dumps({'own':len(own),'foreign_API':len(foreign),'all20':len(all20),'legacy':len(legacy),'authority_total':len(auth),'missing_full':len(missing),'exact_Git_full_reads':len(rows),'body_bytes':len(body),'body_sha256':sha(body),'3HEAD2index_preserved':True,'submit':0},ensure_ascii=False))

if __name__=='__main__':main()

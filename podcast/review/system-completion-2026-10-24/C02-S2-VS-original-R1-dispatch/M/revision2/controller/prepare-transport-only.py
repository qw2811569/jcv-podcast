#!/usr/bin/env python3
"""Owns only M/revision2 and T/revision2 metadata. Read Git; never write it or submit."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import datetime
import hashlib
import json
import re
import socket
import subprocess

R=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
V=R/'podcast/review/system-completion-2026-10-24'
D=V/'C02-S2-VS-original-R1-dispatch'
S='d3406a716b22b4da42b5c589d7a9ade867fff59b'
TREE='222a05bccc19c3a2a1bf0dc99f863ffbd7cd8268'
PARENT='a1939fd6ce3ba949a69ca1c80a33830b8a69025e'
BRANCH='p3/s2-original-r1-author-inputs-20261025'
sha=lambda b:hashlib.sha256(b).hexdigest()
blob=lambda b:hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
utc=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()

def dump(path,value):
    raw=value if isinstance(value,bytes) else json.dumps(value,ensure_ascii=False,indent=2).encode()+b'\n'
    with path.open('xb') as f:f.write(raw)
    return {'path':str(path.relative_to(R)),'bytes':len(raw),'sha256':sha(raw)}

def git(args,cwd=R):
    return subprocess.check_output(['git',*args],cwd=cwd)

def protect():
    value={}
    for name,path in [('Root',R),('K2',Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')),('main',Path('/home/chenkuichen/app/jcv-podcast'))]:
        value[name+'_HEAD']=git(['rev-parse','HEAD'],path).decode().strip()
        if name!='main':
            ix=Path(git(['rev-parse','--git-path','index'],path).decode().strip())
            value[name+'_index_sha256']=sha((ix if ix.is_absolute() else path/ix).read_bytes())
    return value

def inspect(path):
    data=git(['show',S+':'+path])
    return path,data

def main():
    release_path=V/'C02-S2-remaining-source-dispatch/author-inputs-seed-controller/release.json'
    receipt_path=V/'C02-S2-remaining-source-dispatch/original-r1-author-inputs-transport-receipt.json'
    release_raw=release_path.read_bytes();release=json.loads(release_raw)
    receipt=receipt_path.read_bytes();receipt_json=json.loads(receipt)
    assert (release['seed'],release['tree'],release['branch'],release['parent'])==(S,TREE,BRANCH,PARENT)
    assert receipt_json['source']['seed']==S and receipt_json['mandatory_full_git_authorities']==release['files']
    assert git(['rev-parse',S+'^{tree}']).decode().strip()==TREE
    assert git(['show','-s','--format=%P',S]).decode().strip()==PARENT
    moved={f['path']:f for f in release['files']};assert len(moved)==3
    diff=git(['diff-tree','--no-commit-id','--name-status','-r',PARENT,S]).decode().splitlines()
    assert set(diff)=={'A\t'+path for path in moved}
    baseline={owner:json.loads((D/owner/'controller/input-pins.json').read_text()) for owner in ('M','T')}
    t=baseline['T'];m=baseline['M'];expected={}
    for row in t['all_20_initial_native_blobs_verified']+t['readonly_foreign_API_inputs']+t['owned_source_test_inputs']+m['owned_source_test_inputs']+m['M_only_API_inputs']:
        expected[row['path']]={k:row[k] for k in ('path','git_blob','bytes','sha256')}
    for row in moved.values():expected[row['path']]={k:row[k] for k in ('path','git_blob','bytes','sha256')}
    for row in t['required_authorities']:
        if row['new_seed_exists']:expected[row['path']]={k:row[k] for k in ('path','git_blob','bytes','sha256')}
    with ThreadPoolExecutor(max_workers=8) as pool:data=dict(pool.map(inspect,sorted(expected)))
    for path,row in expected.items():
        raw=data[path];assert blob(raw)==row['git_blob'] and len(raw)==row['bytes'] and sha(raw)==row['sha256'],path
    legacy=[]
    for row in t['legacy_complete_functions']:
        raw=data[row['path']];matches=list(re.finditer(rb'(?:export\s+)?function\s+'+re.escape(row['export'].encode())+rb'\s*\(',raw))
        exact=[raw[a.start():a.start()+row['declaration_and_body_bytes']] for a in matches]
        assert sum(sha(x)==row['function_sha256'] for x in exact)==1
        legacy.append({**row,'revision2_full_declaration_body_exact':True})
    before=protect()
    old_receipt_path=V/'C02-S2-remaining-source-dispatch/original-r1-candidate-author-receipt.json'
    old_receipt=old_receipt_path.read_bytes();assert len(old_receipt)==1278
    for owner in ('M','T'):
        old=D/owner;new=old/'revision2';controller=new/'controller';controller.mkdir(parents=True,exist_ok=True)
        old_body=(old/'author-task.md').read_bytes();old_pre=(old/'author-preamble.md').read_bytes();old_actual=(old/'actual-author-prompt.md').read_bytes()
        old_map=json.loads((old/'controller/inline-byte-map.json').read_text());assert sha(old_body)==old_map.get('body_sha256',old_map.get('author_task',{}).get('sha256'))
        sections=old_map['sections'];edits=[];kept=[];moved_rows=[];receipt_swaps=0
        for number,section in enumerate(sections,1):
            path=section.get('path',section.get('source_path'));a=section['offset'];z=a+section['bytes'];raw=old_body[a:z]
            assert sha(raw)==section['sha256']
            header=f'\n[S{number}: {Path(path).name}]\n'.encode();end=f'\n[/S{number}]\n'.encode();ha=a-len(header);ez=z+len(end)
            assert old_body[ha:a]==header and old_body[z:ez]==end
            if path in moved:
                assert raw==data[path]
                edits.append({'old_start':ha,'old_end':ez,'replacement':b'','kind':'MOVE_FULL_AUTHORITY_TO_EXACT_GIT','path':path})
                moved_rows.append({**moved[path],'old_body_offset':a,'old_inline_body_bytes':len(raw),'old_inline_body_sha256':sha(raw),'new_seed_full_Git_bytes_exact':True})
            elif path==str(old_receipt_path.relative_to(R)):
                assert raw==old_receipt
                replacement=f'\n[S{number}: {receipt_path.name}]\n'.encode()+receipt+end
                edits.append({'old_start':ha,'old_end':ez,'replacement':replacement,'kind':'REPLACE_SOURCE_RECEIPT_AND_LABEL','path':str(receipt_path.relative_to(R))})
                receipt_swaps+=1
            else:
                kept.append({'path':path,'bytes':len(raw),'sha256':sha(raw),'old_body_offset':a})
        assert len(moved_rows)==3 and receipt_swaps==1
        result=[];cursor=0;new_offset=0;unchanged=[];edit_map=[]
        for e in sorted(edits,key=lambda x:x['old_start']):
            assert cursor<=e['old_start'];same=old_body[cursor:e['old_start']]
            result.append(same);unchanged.append({'old_from':cursor,'new_from':new_offset,'bytes':len(same),'sha256':sha(same)});new_offset+=len(same)
            new_raw=e['replacement'];result.append(new_raw)
            edit_map.append({k:v for k,v in e.items() if k!='replacement'}|{'old_bytes':e['old_end']-e['old_start'],'old_sha256':sha(old_body[e['old_start']:e['old_end']]),'new_from':new_offset,'new_bytes':len(new_raw),'new_sha256':sha(new_raw)})
            new_offset+=len(new_raw);cursor=e['old_end']
        same=old_body[cursor:];result.append(same);unchanged.append({'old_from':cursor,'new_from':new_offset,'bytes':len(same),'sha256':sha(same)})
        body=b''.join(result)
        for block in unchanged:assert body[block['new_from']:block['new_from']+block['bytes']]==old_body[block['old_from']:block['old_from']+block['bytes']]
        for block in kept:
            # Nested original T authorities are retained in the complete old active WO.
            raw=old_body[block['old_body_offset']:block['old_body_offset']+block['bytes']]
            assert body.count(raw)==1,(owner,block['path'])
        assert body.count(receipt)==1 and body.count(old_receipt)==0
        for path in moved:assert body.count(data[path])==0
        first,separator,rest=old_pre.partition(b'\n\n');assert separator
        prior=('T前一次create_task明確413拒絕，taskID=null/作者執行0；舊marker與原件保留，不沿用其marker重送。' if owner=='T' else 'M原包未提交、R1作者執行0；原封件保留。')
        paragraph=(f'Root現在正式放行{owner}原唯一R1的transport correction，立即實作本票原scope並交真raw。當前唯一source：seed {S}，tree {TREE}，branch {BRANCH}，parent {PARENT}。production/test/fixture與a193原20native完全同byte，只新增3份完整readonly authority。正文歷史a193/5af/4ddf/舊branch/1278B receipt及舊8份source身份均由本段與下方新Root receipt覆蓋；原8份相同Git blobs和新receipt所列3份都須從本次d340 native checkout Git完整讀，核exact blob/bytes/SHA，不找外controller、不摘要刪規則。這只換閱讀transport，原工單/完整Pi/修正map/Done/raw/rulings/3dev+1final及原唯一R1/Pi額度全部保。{prior}當前grant覆蓋所有歷史DRAFT/等待文字，不是再準備metadata；0自派/額外Cloud/外owner。').encode()
        pre=paragraph+b'\n\n'+rest
        assert pre.endswith(rest)
        dump(new/'author-task.md',body);dump(new/'author-preamble.md',pre)
        dump(new/'work-order.md',(old/'work-order.md').read_bytes())
        dump(controller/'new-root-transport-receipt.json',receipt)
        git_manifest={'schema':'R1-revision2-exact-inputs/v1','owner':owner,'at_utc':utc(),'seed':S,'tree':TREE,'branch':BRANCH,'parent':PARENT,'release':{'path':str(release_path.relative_to(R)),'bytes':len(release_raw),'sha256':sha(release_raw)},'receipt':{'path':str(receipt_path.relative_to(R)),'bytes':len(receipt),'sha256':sha(receipt)},'only_added_three_authority_paths':diff,'all_production_test_fixture_bytes_unchanged_from_a193':True,'moved_three_full_authorities':moved_rows,'all_checked_Git_inputs':list(expected.values()),'readonly_Git_object_reads':len(expected),'legacy_four_complete':legacy,'original_own_inputs':baseline[owner].get('owned_source_test_inputs'),'protected_before':before,'source_accepted':False,'product_tests_models_Pi_submit_Git_writes':0}
        dump(controller/'input-pins.json',git_manifest)
        proof={'schema':'R1-revision2-transport-only-byte-proof/v1','owner':owner,'at_utc':utc(),'old_actual':{'path':str((old/'actual-author-prompt.md').relative_to(R)),'bytes':len(old_actual),'sha256':sha(old_actual),'codepoints':len(old_actual.decode()),'UTF16units':len(old_actual.decode().encode('utf-16-le'))//2},'old_body':{'bytes':len(old_body),'sha256':sha(old_body)},'new_body':{'bytes':len(body),'sha256':sha(body)},'authorized_body_edits':edit_map,'all_other_body_byte_segments_unchanged':unchanged,'all_other_full_sections_retained_once':kept,'workorder_copy_exact':True,'only_preamble_first_paragraph_changed':{'old_first_bytes':len(first),'old_first_sha256':sha(first),'new_first_bytes':len(paragraph),'new_first_sha256':sha(paragraph),'rest_bytes':len(rest),'rest_sha256':sha(rest),'rest_exact':True},'all_Pi_Done_raw_rules_words_unchanged':True,'full_three_authorities_not_truncated':'exact old full bodies now same Git blobs in d340; author must read all','old_original_R1_used':False,'T_old_submit_is_definitive_413_no_task':owner=='T','new_transport_correction_submits':0,'new_model_or_test_rounds':0,'newbody_receipt_full_once':True,'submit':0}
        dump(controller/'transport-only-byte-proof.json',proof)
        print(json.dumps({'owner':owner,'body_bytes':len(body),'body_sha256':sha(body),'preamble_bytes':len(pre),'kept_full_sections':len(kept),'moved_full_docs':3,'receipt_bytes':len(receipt),'source_test_code_changes':0},ensure_ascii=False))
    after=protect();assert before==after
    for owner in ('M','T'):dump(D/owner/'revision2/controller/protected-after.json',{'at_utc':utc(),'before':before,'after':after,'3HEAD_2index_exact':True,'all_other_refs_not_scanned_or_claimed_frozen':True})

if __name__=='__main__':main()

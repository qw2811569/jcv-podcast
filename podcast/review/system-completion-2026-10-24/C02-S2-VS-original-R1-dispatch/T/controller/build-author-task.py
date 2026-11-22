#!/usr/bin/env python3
"""Prepare full inline T R1 task, with exact authority bodies once. No compose/submit."""
from pathlib import Path
import datetime
import hashlib
import json

ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
REVIEW=ROOT/'podcast/review/system-completion-2026-10-24'
OLD=REVIEW/'C02-S2-remaining-source-dispatch/T'
NEW=REVIEW/'C02-S2-VS-original-R1-dispatch/T'
sha=lambda b:hashlib.sha256(b).hexdigest()

def main():
    inputs=json.loads((NEW/'controller/input-pins.json').read_text())
    assert inputs['seed']=='a1939fd6ce3ba949a69ca1c80a33830b8a69025e'
    sections=[
      ('T ORIGINAL R1 WORK ORDER',NEW/'work-order.md'),
      ('FULL INITIAL ACTIVE T WORK ORDER; ORIGINAL SCOPE/DONE KEPT',OLD/'work-order-final.md'),
      ('FULL ORIGINAL INITIAL PI REPORT',OLD/'controller/pi-initial-review/report.md'),
      ('FULL ROOT INITIAL REJECT DISPOSITION; R1 WAS UNUSED',OLD/'controller/pi-initial-review/root-disposition.json'),
      ('FULL CURRENT ROOT UNPENT ORIGINAL R1 EXECUTION RULING',REVIEW/'C02-S2-remaining-source-dispatch/root-unspent-original-r1-execution-ruling.md'),
      ('FULL CURRENT ORIGINAL R1 CANDIDATE AUTHOR RECEIPT',REVIEW/'C02-S2-remaining-source-dispatch/original-r1-candidate-author-receipt.json'),
      ('FULL NATIVE EXACT BRANCH REMOTE READBACK',NEW/'controller/new-seed-remote-readback.stdout'),
      ('FULL MISSING COMMON CONTRACT',REVIEW/'C02-S2-remaining22-readiness/README.md'),
      ('FULL MISSING ORIGINAL PARTITION BUDGET',REVIEW/'C02-S2-root-dispatch/root-finite-partition.json'),
      ('FULL MISSING ORIGINAL TEST PLAN',REVIEW/'C02-S2-work-order/v3-dispatch/test-plan-draft.json'),
    ]
    chunks=[b'BEGIN FULL T ORIGINAL UNIQUE R1 AUTHOR TASK\n']
    offset=len(chunks[0]);mapping=[]
    for number,(name,path) in enumerate(sections,1):
        raw=path.read_bytes();start=f'\n[S{number}: {path.name}]\n'.encode();end=f'\n[/S{number}]\n'.encode()
        chunks.extend([start,raw,end]);offset+=len(start)
        mapping.append({'name':name,'source_path':str(path.relative_to(ROOT)),'offset':offset,'bytes':len(raw),'sha256':sha(raw)})
        offset+=len(raw)+len(end)
    explanation=('\nEXACT NEW-SEED REQUIRED READS\n'
      '下列8份authority已逐byte核在本次a1939fd6 Git；在本native checkout以完整seed OID:path讀原文，按表核blob/bytes/SHA，再實作本票。不是去controller或外checkout找檔。原common-input-pins只是歷史locator，不能取代本次seed/actualbefore。\n'
      'columns=[path,git_blob,bytes,sha256]\n').encode()
    rows=[[a[k] for k in ('path','git_blob','bytes','sha256')] for a in inputs['required_authorities'] if a['new_seed_exists']]
    assert len(rows)==8
    rows_raw=json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode()+b'\n'
    ending=('\nINPUT/RAW BOUNDARY\n'
      'Root已核新seed六owned bytes（4初次native＋2原test）、28 frozen foreign APIs、20初次nativeblobs及4完整Vlegacy functions；這只證source輸入，非作者執行before。作者於實際Cloud先核HEAD/tree與六owned工作bytes等seed Git，再逐dev/final採真before/executed/after。禁止借controller overlay。K2old4d64／K3a129／四V完整legacy／fixture/官方/政策readonly；其餘16初次native亦非本票source權。\n'
      '初次17/36/syntax/freeze僅public-final自述，native無raw/TAP/normal/兩OS，不倒填也不推未跑。完整本次採證照工單/ruling，缺件具名，0假Done。\n'
      '本實際prompt前言/current Root grant覆蓋內嵌歷史DRAFT與等待字樣，不覆蓋scope/Done/負件。Root release.json9426B僅controller製備provenance，作者所需完整權威為上方1278B compact author receipt；不要求作者找外部release/envelope/整包inventory或本地controller input-pins。所有not-in-seed必讀原文均已完整inline一次；原readiness T工單及舊Root ruling原文各在initial active WO內一次。\n'
      '現在完成原唯一R1，不再只交metadata；0自派/外owner/新testpath/新平台/新Cloud/Pi。所有source/normal/92/43rows90groups/fullK2/C14/同版四requiredCI/native/formal接受仍held。\n'
      'END FULL T ORIGINAL UNIQUE R1 AUTHOR TASK\n').encode()
    chunks.extend([explanation,rows_raw,ending]);data=b''.join(chunks)
    for section in mapping:
        raw=(ROOT/section['source_path']).read_bytes()
        assert data[section['offset']:section['offset']+section['bytes']]==raw
    inline_proof=[]
    for authority in inputs['required_authorities']:
        if authority['new_seed_exists']:continue
        raw=(ROOT/authority['path']).read_bytes();count=data.count(raw);assert count==1,(authority['path'],count)
        inline_proof.append({**authority,'full_bytes_occurrences_in_author_task':count,'offset':data.index(raw)})
    wo=(NEW/'work-order.md').read_bytes();assert data.count(wo)==1
    with (NEW/'author-task.md').open('xb') as f:f.write(data)
    preamble=(NEW/'author-preamble.md').read_bytes()
    result={'schema':'T-original-R1-inline-byte-map/v1','at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'TASK_PREPARED_NOT_SUBMITTED','author_task':{'bytes':len(data),'sha256':sha(data)},'preamble':{'bytes':len(preamble),'sha256':sha(preamble)},'sections':mapping,'all_10_missing_authorities_full_once':inline_proof,'new_work_order_full_once':True,'exact_seed_reads':rows,'controller_only_big_release_not_author_required':True,'source_accepted':False,'product_test_executions':0,'compose_or_model_submit_by_this_script':0}
    with (NEW/'controller/inline-byte-map.json').open('x') as f:json.dump(result,f,ensure_ascii=False,indent=2);f.write('\n')
    print(json.dumps({'author_task_bytes':len(data),'sha256':sha(data),'preamble_bytes':len(preamble),'full_inline_required_missing':len(inline_proof),'exact_seed_authorities':len(rows)},ensure_ascii=False))

if __name__=='__main__':main()

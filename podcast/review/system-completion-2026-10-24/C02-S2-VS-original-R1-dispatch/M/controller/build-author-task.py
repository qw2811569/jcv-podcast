#!/usr/bin/env python3
"""M R1 metadata: full authority bodies once; no Git/product/model/compose command."""
from pathlib import Path
import datetime
import hashlib
import json
import socket

R=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
V=R/'podcast/review/system-completion-2026-10-24'
O=V/'C02-S2-remaining-source-dispatch/M'
N=V/'C02-S2-VS-original-R1-dispatch/M'
sha=lambda b:hashlib.sha256(b).hexdigest()

def main():
    inp=json.loads((N/'controller/input-pins.json').read_text())
    sources=[
      N/'work-order.md',V/'C02-S2-remaining22-readiness/M-work-order.md',
      O/'controller/pi-initial-review-preparation/report.md',O/'controller/pi-initial-review-preparation/root-disposition.json',
      V/'C02-S2-remaining-source-dispatch/root-unspent-original-r1-execution-ruling.md',
      V/'C02-S2-remaining-source-dispatch/original-r1-candidate-author-receipt.json',
      V/'C02-S2-remaining-source-dispatch/root-candidate-development-ruling.md',
      V/'C02-S2-remaining22-readiness/README.md',V/'C02-S2-root-dispatch/root-finite-partition.json',
      V/'C02-S2-work-order/v3-dispatch/test-plan-draft.json',
      N/'controller/M-allowed-api-section.txt',N/'controller/M-readonly-ports-notes-lines29-41.txt',
      V/'C02-S2-VS-original-R1-dispatch/T/controller/new-seed-remote-readback.stdout',
    ]
    parts=[b'BEGIN M ORIGINAL UNIQUE R1 AUTHOR TASK\n'];offset=len(parts[0]);sections=[]
    for number,path in enumerate(sources,1):
        data=path.read_bytes();start=f'\n[S{number}: {path.name}]\n'.encode();end=f'\n[/S{number}]\n'.encode()
        parts.extend([start,data,end]);offset+=len(start);sections.append({'section':number,'path':str(path.relative_to(R)),'offset':offset,'bytes':len(data),'sha256':sha(data)});offset+=len(data)+len(end)
    rows=[[a['path'],a['git_blob']] for a in inp['required_authorities'] if a['new_seed_exists']]
    assert len(rows)==8
    parts.append(b'\nEXACT NEW-SEED AUTHORITY READS [path,Git-blob]:\n')
    parts.append(json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode()+b'\n')
    api=[[a['path'],a['necessary_reading_spans']] for a in inp['M_only_API_inputs']]
    parts.append(b'\nREADONLY M API [path,necessary-spans]:\n');parts.append(json.dumps(api,ensure_ascii=False,separators=(',',':')).encode()+b'\n')
    parts.append(('上列authority/API只在本次完整a1939fd6 seed Git讀；authority blob須exact。不是controller/外checkout指標。原9211表格84 bytes只是歷史，R1先核HEAD/tree與22owned工作bytes等seed，再採每dev/final真before/executed/after。\n'
      'K2old4d64/K3a129/四完整Vlegacy及其他owner readonly。完整API准用段/notes僅M1–M5，不授B七ports或newcallee；缺seam具名停。原首次2prod2tests不是M11完成，無raw/TAP/normal/兩OS不推沒跑。\n'
      '所有not-in-seed必讀原文已全文一次；old active首次時序/冗餘paraphrase由新M工單取代，只保必要API准用全文。其他notes段、controller大release/inventory/input-pins不是作者必讀；候選release權威用上方完整compact receipt。當前grant覆蓋歷史DRAFT等待，source/Done/normal/負件不減。\n'
      'END M ORIGINAL UNIQUE R1 AUTHOR TASK\n').encode())
    body=b''.join(parts)
    missing=[]
    for a in inp['required_authorities']:
        if a['new_seed_exists']:continue
        data=(R/a['path']).read_bytes();assert body.count(data)==1,(a['path'],body.count(data));missing.append({'path':a['path'],'bytes':len(data),'sha256':sha(data),'offset':body.index(data),'full_once':True})
    for path in sources:
        assert body.count(path.read_bytes())==1,path
    for s in sections:
        assert body[s['offset']:s['offset']+s['bytes']]==(R/s['path']).read_bytes()
    context=Path('/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md').read_text()
    pre=(N/'author-preamble.md').read_text().rstrip('\n')
    runtime=f'本次 launcher：physical cwd={R.resolve()}；shell hostname={socket.gethostname()}。worker 執行目錄與 write scope 以明確 execution root／manifest 為準；先核對 repo 與 VM metadata，不把共用 facts 當成所在主機身分。'
    expanded=context.replace('\n<!-- JCV_SHARED_CONTEXT_END -->\n','\n'+runtime+'\n<!-- JCV_SHARED_CONTEXT_END -->\n')
    projected='\n'.join([pre,expanded.rstrip('\n'),body.decode()]).encode()
    name='author-task.md' if len(projected)<=125000 else 'author-task.SIZE_CONFLICT.md'
    with (N/name).open('xb') as f:f.write(body)
    result={'schema':'M-original-R1-inline-byte-map/v1','at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'BODY_READY_NO_COMPOSE_OR_SUBMIT' if len(projected)<=125000 else 'HELD_PRECOMPOSE_SIZE_CONFLICT','body_path':name,'body_bytes':len(body),'body_sha256':sha(body),'projected_official_compose_bytes':len(projected),'projected_sha256':sha(projected),'Root_max_bytes':125000,'sections':sections,'missing_authorities_full_once':missing,'new_workorder_full_once':True,'M_API_section1735_full_once':True,'M_notes4783_full_once':True,'original_M9211_and_Pi6655_and_ruling5127_and_receipt1278_full_once':True,'seed_authority_columns':['path','Git_blob'],'full_bytes_SHA_pins_retained_in_controller_input':True,'Git_invocations':0,'product_tests':0,'Cloud_Pi_models':0,'official_compose':0,'submit':0}
    with (N/'controller/inline-byte-map.json').open('x') as f:json.dump(result,f,ensure_ascii=False,indent=2);f.write('\n')
    print(json.dumps({k:result[k] for k in ['status','body_path','body_bytes','body_sha256','projected_official_compose_bytes','projected_sha256']},ensure_ascii=False))

if __name__=='__main__':main()

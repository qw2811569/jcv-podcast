#!/usr/bin/env python3
"""Official metadata compose once for requested M/T revision2; no model or submit."""
from pathlib import Path
import datetime
import hashlib
import json
import socket
import subprocess
import sys
import time

R=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
D=R/'podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch'
sha=lambda b:hashlib.sha256(b).hexdigest()
utc=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()

def main():
    owner=sys.argv[1];assert owner in ('M','T')
    old=D/owner;p=old/'revision2';c=p/'controller'
    def save(path,data):
        raw=data if isinstance(data,bytes) else json.dumps(data,ensure_ascii=False,indent=2).encode()+b'\n'
        with path.open('xb') as f:f.write(raw)
        return {'path':str(path.relative_to(R)),'bytes':len(raw),'sha256':sha(raw)}
    inp=json.loads((c/'input-pins.json').read_text());proof=json.loads((c/'transport-only-byte-proof.json').read_text())
    body=(p/'author-task.md').read_bytes();pre=(p/'author-preamble.md').read_bytes()
    checkargv=['python3','/home/chenkuichen/.config/jcv-development/shared-context.py','check']
    chk=subprocess.run(checkargv,cwd=R,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    check_out=save(c/'shared-context-check.stdout',chk.stdout);check_err=save(c/'shared-context-check.stderr',chk.stderr)
    check=json.loads(chk.stdout);assert chk.returncode==0 and check['status']=='PASS' and check['revision']==89
    context_path=Path('/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md');context=context_path.read_text()
    argv=['python3','/home/chenkuichen/.config/jcv-development/shared-context.py','compose','--preamble',str(p/'author-preamble.md')]
    start=utc();sn=time.time_ns();proc=subprocess.Popen(argv,cwd=R,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    actual,err=proc.communicate(input=body);end=utc();en=time.time_ns()
    act=save(p/'actual-author-prompt.md',actual);stderr=save(c/'compose.stderr',err)
    runtime=f'本次 launcher：physical cwd={R.resolve()}；shell hostname={socket.gethostname()}。worker 執行目錄與 write scope 以明確 execution root／manifest 為準；先核對 repo 與 VM metadata，不把共用 facts 當成所在主機身分。'
    expanded=context.replace('\n<!-- JCV_SHARED_CONTEXT_END -->\n','\n'+runtime+'\n<!-- JCV_SHARED_CONTEXT_END -->\n')
    expected='\n'.join([pre.decode().rstrip('\n'),expanded.rstrip('\n'),body.decode()]).encode()
    assert proc.returncode==0 and not err and actual==expected
    text=actual.decode();counts={'UTF8_bytes':len(actual),'Unicode_codepoints':len(text),'UTF16_code_units':len(text.encode('utf-16-le'))//2}
    assert counts['UTF8_bytes']<=125000 and counts['Unicode_codepoints']<=99000 and counts['UTF16_code_units']<=99000
    assert counts['UTF8_bytes']<131071 and counts['Unicode_codepoints']<100000 and counts['UTF16_code_units']<100000
    assert b'\0' not in actual and text.encode()==actual and actual.count(body)==1 and actual.count(pre)==1
    assert actual.count(b'<!-- JCV_SHARED_CONTEXT_BEGIN -->')==1
    receipt=(c/'new-root-transport-receipt.json').read_bytes();assert actual.count(receipt)==1
    kept=[]
    oldbody=(old/'author-task.md').read_bytes()
    for row in proof['all_other_full_sections_retained_once']:
        raw=oldbody[row['old_body_offset']:row['old_body_offset']+row['bytes']]
        assert actual.count(raw)==1;kept.append({'path':row['path'],'bytes':len(raw),'sha256':sha(raw),'actual_offset':actual.index(raw),'full_once':True})
    current_code=(p/'work-order.md').read_bytes();assert current_code==(old/'work-order.md').read_bytes()
    assert sha((old/'actual-author-prompt.md').read_bytes())==proof['old_actual']['sha256']
    compose={'schema':'R1-revision2-official-compose/v1','owner':owner,'at_utc':end,'status':'PASS_METADATA_ONLY_NOT_SUBMITTED','argv':argv,'cwd':str(R),'pid':proc.pid,'started_at_utc':start,'started_at_ns':sn,'completed_at_utc':end,'completed_at_ns':en,'exit':proc.returncode,'stdin':{'bytes':len(body),'sha256':sha(body)},'preamble':{'bytes':len(pre),'sha256':sha(pre)},'actual':act,'distinct_counts':counts,'limits':{'UTF8_bytes':125000,'Unicode_codepoints':99000,'UTF16_code_units':99000,'native_chars':100000,'native_single_argv_bytes':131071},'stderr':stderr,'shared_check':{'argv':checkargv,'exit':chk.returncode,'stdout':check_out,'stderr':check_err,'result':check},'source_context':{'path':str(context_path),'bytes':len(context.encode()),'sha256':sha(context.encode())},'official_formatter_reconstructed_exact':True,'context_identity_insertion_expected':runtime,'full_current_receipt_once':True,'all_other_full_sections_once':kept,'three_full_authorities_in_exact_Git_not_truncated':True,'original_actual_and_workorder_preserved':True,'official_compose_invocations':1,'product_tests_models_Pi_submit':0,'source_test_Git_index_ref_writes':0}
    save(c/'compose-native.json',compose)
    if owner=='T':
        reject=old/'controller/execution/native-submit-413-readback.json';raw=reject.read_bytes();j=json.loads(raw)
        assert j['task_id'] is None and not j['source_execution_received'] and j['native_cli_create_attempts']==1
        old_transport={'path':str(reject.relative_to(R)),'bytes':len(raw),'sha256':sha(raw),'state':j['state'],'task_id':None,'author_execution':0,'old_API_create_attempts':1,'uncertain':False,'old_marker_reused':False}
    else:old_transport={'old_submits':0,'author_execution':0,'original_actual_preserved':True}
    template_path=old/'controller/submit-plan.NOT-EXECUTED.json'
    if template_path.exists():
        prefix=json.loads(template_path.read_text())['planned_argv_prefix']
    else:
        native_initial=R/'podcast/review/system-completion-2026-10-24/C02-S2-remaining-source-dispatch'/owner/'controller/submit.argv.json'
        prefix=json.loads(native_initial.read_text())[:-1]
    prefix[prefix.index('--branch')+1]=inp['branch']
    save(c/'submit-plan.NOT-EXECUTED.json',{'status':'AWAIT_ROOT_NAMED_TRANSPORT_RELEASE' if owner=='T' else 'AWAIT_ROOT_NAMED_FIRST_SUBMIT_RELEASE','planned_argv_prefix':prefix,'actual_payload':act,'actual_counts':counts,'cwd':str(R),'single_author_task_attempts':1,'automatic_retry':False,'submit':0,'prior_transport':old_transport,'old_submit_marker_must_not_be_reused':True,'new_execution_prefix':str((c/'execution').relative_to(R)),'original_R1_author_used':False,'product_or_review_or_verification_rounds_added':0})
    preflight={'schema':'R1-revision2-transport-preflight/v1','status':'READY_FOR_ROOT_PIN_NOT_SUBMITTED','owner':owner,'at_utc':utc(),'source':{k:inp[k] for k in ('seed','tree','branch','parent')},'actual':act,'distinct_counts':counts,'all_3_transport_limits_PASS':True,'exact_three_added_docs_only':True,'all_original_source_test_fixture_bytes_unchanged':True,'all_remaining_authority_workorder_Pi_map_Done_raw_ruling_words_preserved_exact':True,'original_source_body_nonedit_segments_verified':True,'current_source_grant_overrides_historical_identities':True,'new_receipt_full_once':True,'complete_three_Git_authorities_required_not_skipped':True,'original_R1_author_execution_used':False,'prior_transport':old_transport,'Root_named_release_pending':True,'submit':0,'product_tests_models_Pi':0,'source_or_test_or_Git_index_refs_writes':0,'all_final_acceptance_gates_held':True}
    save(c/'preflight.json',preflight)
    md=[f'# {owner} revision2：僅authority transport，待Root核pin\n',f'actual：**{counts["UTF8_bytes"]} UTF8 bytes／{counts["Unicode_codepoints"]} Unicode codepoints／{counts["UTF16_code_units"]} UTF16 units**，SHA256 `{act["sha256"]}`。三限125000/99000/99000皆過；原生100000chars/131071bytes另保margin。\n',f'seed `{inp["seed"]}`／tree `{inp["tree"]}`／branch `{inp["branch"]}`，parent a193。只有3份完整metadata authority加入Git，全部source/test/fixture與20初票native原byte相同。\n','Root本輪需讀：`author-preamble.md`新首段與`controller/new-root-transport-receipt.json`；`controller/transport-only-byte-proof.json`白名單對照、`controller/input-pins.json`fresh唯讀Git、`controller/preflight.json`與distinct counts。原完整workorder/Pi/map/Done/raw/rulings未改，不必重讀相同文字才驗transport。\n','\n三篇完整原文由inline移到d340同checkout Git，exact blob/bytes/SHA均核：\n','| path | bytes | Git blob |\n|---|---:|---|\n']
    for x in inp['moved_three_full_authorities']:md.append(f'| {x["path"]} | {x["bytes"]} | {x["git_blob"]} |\n')
    md.extend(['\n其餘所有正文byte segments逐一相同；只移上述3整段、換新receipt及其標籤、改前言首段覆歷史source身份。前言第二段以後原byte保，原8份Git清單維持並按新seed讀。`work-order.md`為原封件exact copy。沒有裁原scope/Done或新增語意/權限。\n','\nT原HTTP413是明確task0/author0，不是uncertain；原payload/marker/失敗raw全保，這裡不沿舊marker重送。M原包未submit。此包仍0submit，T須Root另具名transport correction release，M須first-submit release；原唯一R1/一次Pi/3dev+1final額度不增不reset。\n','\n官方compose本revision恰一次exit0，完整fresh revision89共享頁按官方identity插入逐byte重建。fresh唯讀Git核scope/API/legacy與3docs；prepare前後3HEAD/2index保全，不掃/不主張其他concurrent refs全集freeze。0產品測試/模型/Pi/Cloud/源碼/索引/ref寫入或apply，normal/兩OS/全接受門仍held。\n'])
    save(p/'reading-map.md',''.join(md).encode())
    manifest={'schema':'R1-revision2-final-pins/v1','owner':owner,'at_utc':utc(),'status':'READY_FOR_ROOT_PIN_NOT_SUBMITTED','actual':act,'distinct_counts':counts,'code_identity':'d340 adds only3 readonly authority docs; all original a193 source/test/fixture bytes unchanged','transport_only':True,'R1_used':False,'submit':0,'models_Pi_product_tests_Git_writes':0,'files':{}}
    for f in sorted(p.rglob('*')):
        if f.is_file():raw=f.read_bytes();manifest['files'][str(f.relative_to(p))]={'bytes':len(raw),'sha256':sha(raw)}
    pin=save(p/'pins.json',manifest)
    print(json.dumps({'owner':owner,'status':manifest['status'],'actual':act,'distinct_counts':counts,'preamble':compose['preamble'],'pins':pin,'kept_sections_exact_once':len(kept),'moved_full_Git_docs':3,'submit':0},ensure_ascii=False))

if __name__=='__main__':main()

#!/usr/bin/env python3
"""Read native candidates/Git objects; write only M/X review metadata. No product execution."""
from pathlib import Path
import datetime
import hashlib
import json
import re
import subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
BASE = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-remaining-source-dispatch'
SEED = '5af50c29b1391e99cf8d309ae2acbcc87597a45d'
TREE = '9c3626d556b17c8c3c2957d3f247f10e42909e37'
WO_SHA = {'M': '7e0c6fb99c96092e225e7fe55a6c63e409484ee858bcecfe0c6b4db72691afe6',
          'X': 'b1f43f4d872afc62a942bf4fdab332ab8fe02c31eddefad738c073449e1ed136'}
PLAN = {
 'M': {
  'podcast/tools/lib/trading-checkpoint.mjs': [(1,84)],
  'podcast/tools/collect-candidate-financials.mjs': [(193,249),(825,914),(975,1006),(1085,1112),(1132,1193),(1230,1260)],
  'podcast/tools/run-cowork-handoff.mjs': [(267,331)],
  'podcast/tools/prepare-cowork-materials.mjs': [(290,355)],
  'podcast/tools/build-cowork-brief.mjs': [(2325,2410),(2456,2490)],
  'podcast/tools/check-cowork-brief.mjs': [(200,301)],
  'podcast/tools/lib/podcast-source-freeze.mjs': [(25,79)],
  'podcast/tools/run-podcast-author-job.mjs': [(119,124),(184,215),(420,435),(659,671),(705,760),(810,841),(890,996),(1206,1243)],
  'podcast/tools/promote-audience-brief.mjs': [(243,274),(331,397)],
  'podcast/tools/promote-friday-events.mjs': [(109,145),(178,230)],
  'podcast/tools/lib/audience-brief-revision.mjs': [(60,72),(314,328),(337,357),(383,419)],
  'podcast/tools/lib/calendar-source-binding.mjs': [(23,28),(225,228)],
 },
 'X': {
  'podcast/tools/run-podcast-delivery-job.mjs': [(13,14),(29,32),(87,91),(179,190),(237,254),(278,280),(285,287),
   (390,455),(484,553),(561,607),(710,757),(880,993)],
  'podcast/tools/lib/podcast-web-session.mjs': [(52,118),(165,205),(345,347),(502,574),(636,675),(690,720),
   (752,756),(822,1130)],
  'podcast/tools/lib/notion-recording-delivery.mjs': [(56,132)],
  'podcast/tools/lib/notion-stdio-client.mjs': [(29,48)],
  'podcast/tools/lib/calendar-source-binding.mjs': [(23,28),(225,228)],
 },
}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def blob(data):
    return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()

def git_source(path):
    return subprocess.check_output(['git','show',SEED+':'+path],cwd=ROOT)

def packed(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':')).encode()+b'\n'

def write_new(path,data):
    with path.open('xb') as handle:
        handle.write(data)
    return {'path':str(path.relative_to(ROOT)),'bytes':len(data),'sha256':sha(data)}

def new_lines_in_patch(patch):
    visible={}
    current=None
    number=None
    for line in patch.splitlines(True):
        if line.startswith(b'diff --git '):
            current=line.rstrip(b'\n').split(b' b/',1)[1].decode()
            visible.setdefault(current,set())
            number=None
        elif line.startswith(b'@@ '):
            number=int(re.search(rb'\+(\d+)',line)[1])
        elif number is not None and line[:1] in (b' ',b'+') and not line.startswith(b'+++ '):
            visible[current].add(number)
            number+=1
    return visible

def spans(numbers):
    out=[]
    for value in sorted(numbers):
        if out and value==out[-1][1]+1:
            out[-1][1]=value
        else:
            out.append([value,value])
    return out

def make_context(owner,inputs,inventory,patch):
    visible=new_lines_in_patch(patch)
    changed={value['path']:value for value in inventory['native_files']}
    payload=[]
    mapping=[]
    for path,ranges in PLAN[owner].items():
        variant='NATIVE_CANDIDATE' if path in changed else 'UNCHANGED_SEED_READONLY'
        data=(ROOT/changed[path]['readonly_review_copy']).read_bytes() if path in changed else git_source(path)
        lines=data.splitlines(True)
        requested=set()
        for a,z in ranges:
            assert 1<=a<=z<=len(lines),(path,a,z,len(lines))
            requested.update(range(a,z+1))
        already=requested & visible.get(path,set())
        emit=requested-already
        payload.append(f'\nFILE {path} | {variant} | blob={blob(data)} | bytes={len(data)} | SHA256={sha(data)}\n'.encode())
        payload.append(('Requested complete source ranges '+','.join(f'L{a}-{z}' for a,z in ranges)+
                        '; candidate lines already present on the U3 new side are not repeated.\n').encode())
        pieces=[]
        for a,z in spans(emit):
            raw=b''.join(lines[a-1:z])
            payload.append(f'--- L{a}-{z} exact bytes ---\n'.encode())
            payload.append(raw)
            if not raw.endswith(b'\n'):
                payload.append(b'\n')
            pieces.append({'from':a,'through':z,'bytes':len(raw),'sha256':sha(raw)})
        assert emit|already==requested
        mapping.append({'path':path,'variant':variant,'blob':blob(data),'bytes':len(data),'sha256':sha(data),
          'requested_ranges':ranges,'already_supplied_U3_new_side_ranges':spans(already),
          'emitted_ranges':pieces,'all_requested_lines_supplied_exactly':True})
    return b''.join(payload),mapping

def version_rows(inputs,inventory):
    changed={value['path']:value for value in inventory['native_files']}
    delivered=[]
    unchanged=[]
    for item in inputs['source_test_inputs']:
        path=item['path']
        old=git_source(path)
        assert blob(old)==item['git_blob'] and len(old)==item['bytes'] and sha(old)==item['sha256'],path
        prior=[path,blob(old),len(old),sha(old)]
        if path in changed:
            candidate=(ROOT/changed[path]['readonly_review_copy']).read_bytes()
            assert blob(candidate)==changed[path]['native_new_blob'] and sha(candidate)==changed[path]['sha256']
            delivered.append(prior+[blob(candidate),len(candidate),sha(candidate)])
        else:
            unchanged.append(prior)
    assert {r[0] for r in unchanged}==set(inventory['unchanged_or_undelivered_owned_paths'])
    return {'columns_changed':['path','seed_blob','seed_bytes','seed_sha256','native_blob','native_bytes','native_sha256'],
            'changed_native_blobs_not_runtime_proof':delivered,
            'columns_unchanged':['path','seed_blob','seed_bytes','seed_sha256'],
            'unchanged_or_undelivered_exact_seed_only':unchanged}

def main():
    assert subprocess.check_output(['git','rev-parse',SEED+'^{tree}'],cwd=ROOT).decode().strip()==TREE
    common=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-remaining22-readiness/README.md'
    common_lines=common.read_bytes().splitlines(True)
    common_contract=b''.join(common_lines[8:25])
    for owner in ('M','X'):
        directory=BASE/owner
        out=directory/'controller/pi-initial-review-preparation'
        static=directory/'controller/root-static-review'
        inputs=json.loads((directory/'input-pins.json').read_text())
        inventory=json.loads((directory/'controller/native-inventory.json').read_text())
        native=(directory/'controller/native-full.stdout').read_bytes()
        assert inventory['source_seed']==inputs['seed']==SEED
        assert sha(native)==inventory['native_full']['sha256'] and len(native)==inventory['native_full']['bytes']
        workorder=(directory/'work-order-final.md').read_bytes()
        assert sha(workorder)==WO_SHA[owner]
        patch=(static/'all-source-test-hunks-U3.diff').read_bytes()
        reconstruction=json.loads((static/'hunk-reconstruction-pins.json').read_text())
        assert sha(patch)==reconstruction['artifacts']['all-source-test-hunks-U3.diff']['sha256']
        context,context_map=make_context(owner,inputs,inventory,patch)
        versions=version_rows(inputs,inventory)
        status_no=4 if owner=='M' else 5
        status=json.loads((directory/f'controller/status-{status_no:03d}.json').read_text())
        status_raw=(directory/f'controller/status-{status_no:03d}.stdout').read_bytes()
        assert status['READY'] and sha(status_raw)==status['stdout_sha256']
        evidence={
          'owner':owner,'task_id':inventory['task_id'],'seed':SEED,'tree':TREE,
          'READY_original':status_raw.decode(),'READY_observed_at_utc':status['completed_at_utc'],
          'full_once':{'bytes':len(native),'sha256':sha(native),'exit':inventory['native_full']['exit'],
                       'at_utc':inventory['native_full']['completed_at_utc']},
          'native_files':inventory['native_file_count'],'scope_or_decode_negatives':inventory['scope_or_decode_negatives'],
          'raw_readbacks':inventory['raw_readbacks'],'author_metadata_readbacks':inventory['author_metadata_readbacks'],
          'author_dev_commands_raw':'NOT_DELIVERED; count/runtime/argv/source-before/exit/failures UNKNOWN',
          'author_final_focused_raw':'NOT_DELIVERED; TAP/footer/first-RED/runtime/before-executed-after UNKNOWN',
          'normal_and_two_OS_actual_effect_raw':'NOT_DELIVERED; effect counters/typed cause/cleanup/target-byte-SHA-inode-time receipts UNKNOWN',
          'interpretation':'READY/diff CLI exit0 proves retrieval only. Missing delivery does not prove commands were not run. No self-report is treated as raw execution evidence.',
          'budget':'One original initial Cloud implementation used; this is preparation for its one original independent INITIAL review. No review call or targeted-fix release here; no reset.',
          'acceptance':'ALL_UNACCEPTED; source adoption/normal/STOCK/integration/43rows90groups/fullK2/C14/same-tree required CI/native/formal held.',
          'controller_this_preparation':{'product_tests':0,'model_Pi_Cloud_calls':0,'apply':False,'source_test_index_refs_writes':0},
        }
        review_focus={
          'M':'只審M11產品/11原tests、F10–F19全部21最低groups。依完整工單獨立判caller接線、四真producer輸入closure與each-await/raw/manifest、金融口徑/日期、closed transport/private K/typed cause、fresh同步actual effect/ownlocks/cap/resume。九產品九tests無native delta不能當已完成，也不能把資料pending當免做frozen正常正例。',
          'X':'只審X2產品/2原tests、F23–F30全部25最低groups。依完整工單獨立判delivery state/start/adopt/Notion各call-initiation與每save/catch，以及web各blob/context/reservation/journal/complete/partial/readback/cutover的fresh/typed/cap/legacy；保canonicalConsumer=false與原API狀態。不納native schedule/Drive/request-grant功能，也不真送Notion。',
        }[owner]
        preface=(f'原Pi唯一初審：{owner} supplied-text；0tools、0執行、0寫檔。此檔只是Root待pin的PREPARED_NOT_SENT原件，不曾送Pi。\n'
          '請現在獨立讀下列當前工單、全部產品/測試diff與必要同版context；不要以Root或作者摘要代碼判，不預設任何finding/verdict。\n'
          +review_focus+'\n'
          '所有authority與changed code完整內嵌；其餘未完整inline的Git/path只作readonly provenance，非要求外找的必讀材料。若實質判定仍缺context或raw，精確列缺項，不猜PASS或沒跑。\n'
          'U3只裁native U24多餘unchanged context，原ordered added/deleted raw byte lines全保；逐檔in-memory重建已等candidate整檔/blob/SHA。context補全段只省已在U3新側出現的行；依hunk +L行號與FILE L範圍合讀，每個requested range逐行exact全供。未列的unchanged部分並未宣稱全文inline。\n'
          '請回明確ACCEPT/REJECT/INCOMPLETE與範圍，按嚴重度列檔/行、現行契約與真碼因果；分清source問題、缺證、legacy既有行為。不要新增原工單以外的門，不提出自動修/重跑/新模型。\n').encode()
        footer=('\n初審至此。全文changed code及active work-order未裁；原Root 3 dev＋freeze後unfiltered final一次/first-final-RED停、source/test跑後凍結、所有normal/兩OS/legacy/金融/原43rows90groups義務均照工單。缺raw不得推沒跑；窄測試/READY不得代整票Done。本檔0送Pi，僅Root原唯一串行review入口可後續具名使用。\n').encode()
        sections=[('PREFACE',preface),('FULL_ACTIVE_WORK_ORDER_EXACT',workorder),
          ('COMMON_CONTRACT_EXACT_README_LINES_9_25_CURRENT_TIMING_OVERRIDDEN_BY_ACTIVE_WORK_ORDER',common_contract),
          ('NATIVE_VERSION_AND_EVIDENCE_FACTS',packed(evidence)),('ALL_OWNED_VERSION_PINS',packed(versions)),
          ('ALL_PRODUCT_AND_TEST_HUNKS_EXACT_ORDERED_CHANGED_BYTES',patch),
          ('SOURCE_CONTEXT_COMPLETION_EXACT_EXCERPTS',context),('REVIEW_FOOTER',footer)]
        chunks=[];section_map=[];offset=0
        for name,data in sections:
            marker=f'\n===== BEGIN {name} =====\n'.encode()
            end=f'\n===== END {name} =====\n'.encode()
            chunks.extend([marker,data,end]);offset+=len(marker)
            section_map.append({'section':name,'offset':offset,'bytes':len(data),'sha256':sha(data)})
            offset+=len(data)+len(end)
        packet=b''.join(chunks)
        assert len(packet)==offset
        artifacts={}
        for name,data in [('review-preface.txt',preface),('review-footer.txt',footer),
                          ('source-context-completion.txt',context),('all-owned-version-pins.json',json.dumps(versions,ensure_ascii=False,indent=2).encode()+b'\n'),
                          ('native-evidence-facts.json',json.dumps(evidence,ensure_ascii=False,indent=2).encode()+b'\n'),
                          ('context-range-map.json',json.dumps(context_map,ensure_ascii=False,indent=2).encode()+b'\n')]:
            artifacts[name]=write_new(out/name,data)
        packet_name='supplied-text-initial-review.txt' if len(packet)<115000 else 'supplied-text-initial-review.SIZE_CONFLICT.txt'
        artifacts[packet_name]=write_new(out/packet_name,packet)
        map_doc={'schema':'remaining-initial-review-reading-map/v1','owner':owner,'status':'PREPARED_NOT_SENT' if len(packet)<115000 else 'HELD_SIZE_CONFLICT',
          'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'packet_bytes':len(packet),'packet_sha256':sha(packet),
          'target_under_110000':len(packet)<110000,'hard_under_115000':len(packet)<115000,'sections':section_map,
          'active_work_order_exact':{'path':str((directory/'work-order-final.md').relative_to(ROOT)),'bytes':len(workorder),'sha256':sha(workorder),'full_embedded_unchanged':True},
          'U3_reconstruction_pins':str((static/'hunk-reconstruction-pins.json').relative_to(ROOT)),
          'context_coverage':'All requested range lines exact, supplied once by context-completion or U3 new side; full unselected source files are not claimed inline.',
          'graph_coverage':{'project':'jcv-podcast-temp-review','generation':'2026-10-07T03:37:38Z','all_13_requested_production_paths':'excluded under tools; missing/not_tracked; path_has_more=false; source fallback to exact seed/native blobs; no reindex/calltrace inference'},
          'artifacts':artifacts,'tools_or_models_submitted':0,'product_test_executions':0,'source_test_index_refs_mutations':0}
        artifacts['reading-map.json']=write_new(out/'reading-map.json',json.dumps(map_doc,ensure_ascii=False,indent=2).encode()+b'\n')
        print(owner,packet_name,len(packet),sha(packet),'context',len(context),'pins',len(packed(versions)))

if __name__=='__main__':
    main()

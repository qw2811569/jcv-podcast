#!/usr/bin/env python3
"""Metadata only: supplied-text packets from sealed Git/native receipts. No execution of product code."""
import sys
sys.dont_write_bytecode = True
import datetime, difflib, hashlib, json, os, re, subprocess
from pathlib import Path

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
Q = ROOT / 'podcast/review/system-completion-2026-10-24'
P = Q / 'C02-S2-VAC-extra-closeout-proposal'
BASE = P / 'controller-user-approved'
SEED = '276264284161cadbfa63137cc0ad60c4a8e6129c'
ACCEPTED = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
ENV = dict(os.environ, GIT_OPTIONAL_LOCKS='0')
CACHE = {}

def sha(b): return hashlib.sha256(b).hexdigest()
def relative(p): return str(Path(p).relative_to(ROOT))
def json_bytes(v): return (json.dumps(v, ensure_ascii=False, indent=2) + '\n').encode()
def pin(p):
    b = Path(p).read_bytes()
    return {'path': relative(p), 'bytes': len(b), 'sha256': sha(b)}
def git_blob(path, ref=SEED):
    key = (ref, path)
    if key not in CACHE:
        CACHE[key] = subprocess.run(['git', 'show', f'{ref}:{path}'], cwd=ROOT, env=ENV,
                                    check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout
    return CACHE[key]
def blob_oid(b): return hashlib.sha1(b'blob ' + str(len(b)).encode() + b'\0' + b).hexdigest()
def exclusive(path, b):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as f: f.write(b)
def protected():
    result = {}
    for name, repo in [('RootR2', ROOT), ('main', Path('/home/chenkuichen/app/jcv-podcast')),
                       ('K2', Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024'))]:
        result[name] = {'head': subprocess.run(['git','rev-parse','HEAD'],cwd=repo,env=ENV,check=True,stdout=subprocess.PIPE).stdout.decode().strip()}
        if name in ['RootR2','K2']:
            p = subprocess.run(['git','rev-parse','--git-path','index'],cwd=repo,env=ENV,check=True,stdout=subprocess.PIPE).stdout.decode().strip()
            ip = Path(p) if Path(p).is_absolute() else repo / p
            result[name]['index_sha256'] = sha(ip.read_bytes())
    return result

class Packet:
    def __init__(self, owner, out):
        self.owner, self.out = owner, out
        self.parts, self.sections, self.content_index, self.aliases = [], [], {}, []
        self.offset = 0
    def append(self, b): self.parts.append(b); self.offset += len(b)
    def note(self, text): self.append((text + '\n\n').encode())
    def add(self, label, b, origin, kind, allow_alias=True):
        b.decode('utf-8', errors='strict')
        key = (len(b), sha(b))
        sid = f'{self.owner}-{len(self.sections)+1:03d}'
        old = self.content_index.get(key) if allow_alias else None
        if old:
            row = {'id': sid, 'label': label, 'kind': kind, 'origin': origin, 'bytes': len(b),
                   'sha256': sha(b), 'supplied': 'EXACT_FULL_BYTES_ALIAS', 'alias_of': old['id'],
                   'content_start_byte': old['content_start_byte'], 'content_end_byte': old['content_end_byte']}
            self.note(f'## {sid} {label}\n\nEXACT FULL-BYTES ALIAS → {old["id"]}; bytes={len(b)}, SHA256={sha(b)}.\n原件來源：{origin}。其完整內容已在本包該 section 供一次；不是只引用外部檔名。')
            self.aliases.append(row)
        else:
            self.note(f'## {sid} {label}\n\nkind={kind}; bytes={len(b)}; SHA256={sha(b)}\n原件來源：{origin}\n\nBEGIN EXACT UTF-8 CONTENT {sid}')
            start = self.offset
            self.append(b)
            end = self.offset
            self.note(f'\nEND EXACT UTF-8 CONTENT {sid}')
            row = {'id': sid, 'label': label, 'kind': kind, 'origin': origin, 'bytes': len(b),
                   'sha256': sha(b), 'supplied': 'FULL_EXACT_BYTES',
                   'content_start_byte': start, 'content_end_byte': end}
            self.content_index[key] = row
        self.sections.append(row)
        return row
    def add_file(self, p, label=None, kind='NORMATIVE_FULL', seed=False):
        p = Path(p); rp = relative(p)
        b = git_blob(rp) if seed else p.read_bytes()
        return self.add(label or rp, b, f'Git {SEED}:{rp}' if seed else rp, kind)
    def finish(self):
        b = b''.join(self.parts)
        for s in self.sections:
            observed = b[s['content_start_byte']:s['content_end_byte']]
            assert len(observed) == s['bytes'] and sha(observed) == s['sha256'], s
        exclusive(self.out / 'packet.md', b)
        exclusive(self.out / 'sections.json', json_bytes(self.sections))
        return b

def raw_array_items(b, key):
    s = b.decode(); dec = json.JSONDecoder()
    m = re.search(r'"' + re.escape(key) + r'"\s*:\s*\[', s)
    assert m, key
    at, out = m.end(), []
    while True:
        while s[at].isspace() or s[at] == ',': at += 1
        if s[at] == ']': break
        value, end = dec.raw_decode(s, at)
        out.append((value, s[at:end].encode()))
        at = end
    return out

def scoped_json(packet, path, array_key, choose, label):
    rp = relative(path); raw = git_blob(rp); parsed = json.loads(raw)
    chosen, excluded = [], []
    for value, row_raw in raw_array_items(raw, array_key):
        if choose(value): chosen.append((value, row_raw))
        else: excluded.append(value.get('id', value.get('path')))
    header = {k:v for k,v in parsed.items() if k != array_key}
    packet.note(f'{label}：原完整 JSON {rp}，{len(raw)}B/{sha(raw)}。下方完整供應所有非 {array_key} 全域欄位的語意值，以及本 owner 相關 row 的逐字 raw object；未供其他 owner rows={excluded}。這是具名 scope projection，不稱完整 {len(parsed[array_key])} rows 都已供閱或驗過。')
    packet.add(label + ' — global fields', json_bytes(header), f'lossless semantic projection of Git {SEED}:{rp}', 'NORMATIVE_GLOBAL_FIELDS')
    for value, row_raw in chosen:
        packet.add(label + ' — ' + str(value.get('id', value.get('path'))), row_raw,
                   f'exact raw JSON object from Git {SEED}:{rp}', 'NORMATIVE_EXACT_OWNER_ROW')
    return [x[0].get('id',x[0].get('path')) for x in chosen]

OBSERVATIONS = {
 'V': {
  'observed_final': '真 final TAP：63 tests /63 pass /0 fail /0 skip；dev2 真 RED63/59/4/0，保 #24/#40/#46/#57完整 failure blocks。dev1 stdout 只列 argv，無 TAP；不能由 exit0 把它算作已通測試。',
  'missing': ['沒有獨立 executed 快照；before/after 七檔與候選同 bytes 的配對已核，但不能把名稱當成 pre-run chronology 的獨立證明。', 'dev1/dev2 未交各版完整 before/executed/after、PID/UTC/ns；final 有 argv/cwd/start/end/runtime/exit/raw，但沒有 actual PID/ns 原件。', '未交本次 normal seq9 STOCK→COMMITTED→完整 checker、所有 phase/attempt/resume/catch/cleanup effect census、兩個 OS process/barrier/next-effect-delta 與 source/pair/canonical 原件。', '真 runtime v22.22.2；Node24/C04、43rows/90groups/92/fullK2/CI/native/formal 未由此 focused 結果證明。'],
  'focus': '逐項對照 V 原六修點；所有 public entry/early return/own immutable B、F31 每個實際 edge、typed catch 先拋、獨立 v4/policy-v3/經濟時間門、closed7 exactpair 與 legacy 原 assert 的實際行為。不要因本次只改2prod或63綠，忽略未改3prod/2tests中的舊拒絕路由。'
 },
 'S-A': {
  'observed_final': '真 final TAP：67/67/0fail/0skip；完整 dev1 RED67/64/3 與 dev2 PASS67/67 保原。final.raw 首行真有 node/version/start/cwd/pid=6045，尾行有 exit=0/end；不能誤寫成 A 完全沒有 PID/時間。',
  'missing': ['executed 十檔與 native/base 候選同 bytes；source-before 只有 SHA 清單，未交獨立 pre-run 完整 before 及 after snapshots/import-closure 版本鏈。', 'execution.json 提供 selectedpaths/runtime/cwd/dev_runs2/final_runs1，但未提供逐 dev 的 actual argv/PID/UTC/ns；final.raw 是原 header/footer，不能替 dev 補 metadata。', '未交本次五 groups/全部 public ports 的 true normal、兩 OS/barrier/next-write-zero、每 target exact checked pair/cleanup/recovery 全套原件。', '真 runtime v22.22.2；focused67 綠不等於 Node24/C04/fullS2/CI/native/formal。'],
  'focus': '對 A 原五修點全審，不只三個 legacyCLI regression。未改五prod/四tests仍須審 publicAPI/collect fetch與raw cache/source gate、recording profile、checker exact兩raw、same target companion/lastfresh/promotion、caller/API/錯誤型別及原日期金融正常義務。'
 },
 'S-B': {
  'observed_final': '僅作者 final-receipt.json 自述82/82/0skip/exit0與 final-source-test SHA 清單；沒有 stdout/stderr/TAP。不得稱「真82PASS」或用自述 duration 補造 native run。作者提 /usr/bin/node 不存在也只保其原自述，不推實際命令零次。',
  'missing': ['本次兩份 evidence 無 dev raw/failure、final raw TAP/stdout/stderr、actual PID/UTC/ns/完整 exit stream；3dev 使用情況未知，不能因缺件算0。', '七檔 SHA 清單與交付候選逐檔一致，但沒有 source-before/executed/after 完整快照及各命令版本/import closure 鏈；不能由 hashes 代證實際執行。', '未交 B11 groups、normal frozen fixture/current caller、兩 OS start/adoption/zero mutation、primary/stage 分帳、B4 whole index/ownB、多 target checkedpair/transactions/cleanup/browser/TMPDIR residue 原件。', '真 runtime22 僅 receipt 自述；Node24/C04/fullK2/CI/native/formal 與 focused 執行證明均不可由其代證。'],
  'focus': '用已採5631B澄清審 F08 stage/canonical 分界；不要要求 Python 每個隔離stage寫都持 Nodebrand，也不准 check→無鎖 Pythoncanonicalwrite。runSlotShellGuarded 正常 bound 路由是否仍永拒、全部7Nodeops同process handle/固定argv/view closure、B4各row/B1/B7真normal、checkedpair/typed cleanup/strictstage 全仍要逐碼核，不因 Python stage變數已修就接受。'
 },
 'S-C': {
  'observed_final': '真 final TAP123/123/0fail/0skip，完整 raw31839B、stderr0、final.exit0與 invocation617B已供；2prod2tests native變更，producer-lock原test未改。',
  'missing': ['before與executed各五完整raw與候選逐檔相等；未交獨立 after snapshots/import closure/actualPID/finished-UTC/ns；invocation 有 started_at_utc 與 actual argv，footer有 duration，不捏完成時間。', '未交本次 dev 命令/raw/各版鏈，不能推 dev0或抹歷史語法與117/17/100、16/15/1負件。', '未交本次全部 F42/public children/ready reader正常、同版 pre/postclose/late-start、兩 OS/barrier/nextPublication0、各target source/pair/canonical/transaction/cleanup 原件。', '真 runtime v22.22.2；123 focused 綠不等於 Node24/C04/43/90/92/fullK2/C14/CI/native/formal。'],
  'focus': '對 C 原五修點全審：真 shell→Node writer→reader而非literal assertion、ran與created/skipped狀態對齊、reader0/3與writer-1語意、UTF8合法U+FFFD/typed原錯物件、驗到哪兩raw就回哪份、每child傳context且sourcecritical先於FAIL/alert/publication停。'
 }
}

def build(owner):
    d = BASE / owner / 'actual-dispatch'
    e = d / 'controller/execution'
    out = d / 'controller/pi-owner-extra-review'
    if (out / 'packet.md').exists(): raise RuntimeError('sealed packet already exists: ' + str(out))
    out.mkdir(parents=True, exist_ok=True)
    start_protection = protected()
    inp = json.loads((d / 'input-pins.json').read_text())
    inv = json.loads((e / 'native-inventory.json').read_text())
    assert inp['seed'] == inv['source_seed'] == SEED
    assert not inv['scope_or_decode_negatives']
    nrows = {x['path']:x for x in inv['native_files']}
    old_owned, current, owned_rows = {}, {}, []
    for row in inp['owned_inputs']:
        path = row['path']; old = git_blob(path)
        assert len(old) == row['bytes'] and sha(old) == row['sha256']
        old_owned[path] = old
        nr = nrows.get(path)
        new = (ROOT / nr['readonly_review_copy']).read_bytes() if nr else old
        if nr: assert len(new) == nr['bytes'] and sha(new) == nr['sha256'] and blob_oid(new) == nr['native_new_blob']
        current[path] = new
        owned_rows.append({'path':path,'changed_this_extra':bool(nr),
                           'seed_blob':blob_oid(old),'seed_bytes':len(old),'seed_sha256':sha(old),
                           'candidate_blob':blob_oid(new),'candidate_bytes':len(new),'candidate_sha256':sha(new)})
    packet = Packet(owner,out)
    obs = OBSERVATIONS[owner]
    packet.note(f'# {owner} 本人已准 owner-extra：唯一原 Pi 覆核 supplied-text packet\n\nPREPARED_NOT_DISPATCHED_SOURCE_UNACCEPTED。只供 Root 全文審後沿原 Pi 一次覆核；本封件0模型/0Pi/0Cloud/0產品或測試執行/0apply。\n真 task={inv["task_id"]}；native READY/唯一full已收，seed={SEED}；tree=c11dcec2372a51181584e4f2f7771b7b27885dca。原初票/R1/所有REJECT/ERROR UNKNOWN與額度保；本人核准只本owner extra一Cloud/3dev+freeze後1unfilteredfinal+原Pi1。\n下方是 current grant 及本次實際 source/evidence，不授下一修。Pi限 supplied text；0工具/檔案讀寫/shell/tests/agent。不要把檔名引用當全文已供/已讀，精確aliases只指本包已供的逐byte內容。回覆≤1000中文字：Verdict ACCEPT_NARROW/REJECT/INCOMPLETE，按原差額有限map列實際檔案函式/根因/缺件及是否恢復原assert實際行為；不要新增修輪或平台。\n\n{obs["observed_final"]}\n\n本輪焦點：{obs["focus"]}\n\nController只做readback封件；Root未被聲稱已讀本包，source仍未接受；M/T/X後驗未驗完不能當acceptedinput。Core缺final、R recoveryERROR原因UNKNOWN保停；正式identity與舊Bridge operator只讀登入已恢復，這不是要本人再做同一gcloud登入的依賴。')
    packet.add('材料缺件／接受界線',json_bytes({'observed':obs['observed_final'],'missing_or_unproven':obs['missing'],
               'do_not_infer_zero_execution_from_missing_files':True,'controller_tests':0,'Pi_calls':0,
               'normal_is_not_excused_by_foreign_pending':True,'assertion_literal_preservation_is_not_behavior_preservation':True}),
               'controller observation of this exact native delivery; no product run','CONTROLLER_LIMITATION')
    # Current authority precedes historical timing restrictions.
    packet.add_file(d/'author-preamble.md','實際作者 EXECUTE_NOW preamble','CURRENT_GRANT_FULL')
    packet.add_file(BASE/owner/'current-author-grant.md','本人當前 grant 全文','CURRENT_GRANT_FULL',seed=True)
    packet.add_file(BASE/owner/'owner-delta-work-order.md','本票 current delta 全文','CURRENT_WORK_ORDER_FULL',seed=True)
    if owner == 'S-B':
        cp = BASE/owner/'root-stage-boundary-clarification.md'
        assert len(cp.read_bytes()) == 5631 and sha(cp.read_bytes()) == 'da49ed6b62430f31643ea2e2ba4f519965ea9d18623da137584f0f41d7276777'
        packet.add_file(cp,'Root 已採 stage/canonical 5631B 澄清（先於歷史歧義）','ROOT_ADOPTED_CLARIFICATION_FULL')
    packet.add_file(P/'actual-extra-seed-receipt.json','Root actual seed receipt 全文','SEED_RECEIPT_FULL')
    packet.add('精確 owner source/test fixedseed→candidate pins',json_bytes(owned_rows),'Git seed + current unique native full/inventory','SOURCE_VERSION_PINS')
    packet.add('native唯一full/inventory及sealed payload pin',json_bytes({'native_full':inv['native_full'],
               'inventory':pin(e/'native-inventory.json'),'author_prompt':pin(d/'actual-author-prompt.md'),
               'source_accepted':False,'native_file_count':inv['native_file_count'],
               'second_diff':False,'scope_or_decode_negatives':inv['scope_or_decode_negatives']}),
               'sealed controller readbacks','NATIVE_DELIVERY_IDENTITY')
    # Full current changed hunks, preserving native old/new/remove/context lines.
    full = (ROOT / inv['native_full']['path']).read_bytes()
    assert len(full) == inv['native_full']['bytes'] and sha(full) == inv['native_full']['sha256']
    diffparts = [b'diff --git '+x for x in re.split(rb'(?m)^diff --git ',full)[1:]]
    codeparts = []
    for path in current:
        if path not in nrows: continue
        target = f'diff --git a/{path} b/{path}\n'.encode()
        matches = [x for x in diffparts if x.startswith(target)]
        assert len(matches) == 1, path
        codeparts.append((path,matches[0]))
    for path, raw in codeparts:
        packet.add('NATIVE ALL U3 — '+path,raw,inv['native_full']['path']+' (native exact outer diff section)','NATIVE_SOURCE_U3_FULL',False)
    # Full owned source avoids omitted old bodies and shell/Python/public routing.
    for path in sorted(current, key=lambda x:(x.endswith('.test.mjs'),x)):
        nr = nrows.get(path)
        origin = nr['readonly_review_copy'] if nr else f'Git {SEED}:{path} (unchanged owned input)'
        packet.add('完整 current owned — '+path,current[path],origin,
                   'OWNED_TEST_FULL' if path.endswith('.test.mjs') else 'OWNED_PRODUCTION_FULL')
    # Old assertions: complete audit U3 since accepted source, distinct from native diff.
    for path in sorted(x for x in current if x.endswith('.test.mjs')):
        old = git_blob(path, ACCEPTED)
        audit = ''.join(difflib.unified_diff(old.decode().splitlines(True), current[path].decode().splitlines(True),
                     fromfile=ACCEPTED+'/'+path, tofile='CURRENT_NATIVE_CANDIDATE/'+path,n=3)).encode()
        packet.add('原assert行為審查用 accepted84→current TEST AUDIT U3 — '+path,audit,
                   f'controller difflib n=3 from exact Git {ACCEPTED}:{path} and supplied current bytes; NOT author command',
                   'CONTROLLER_GENERATED_ASSERTION_AUDIT_U3')
    packet.note('以上 test audit 的 literal source/expected 是否保留僅為閱讀輔助，不能推真行為等價。完整 current tests 已供，可審 mock/fixture/route/skip/bailout 是否改變可達性；完整 native U3 中所有 old removed 行均保。')
    # Original work order, original Pi, and original R1 Pi all supplied verbatim.
    docs = []
    if owner == 'V':
        docs += ['C02-S2-V-work-order/work-order.md','C02-S2-V-work-order/prompt-draft.md']
        r1 = 'C02-S2-VS-original-R1-dispatch/V/controller/current-execution/controller/pi-r1-recheck/'
        r1report,r1disp = 'report.md','root-final-disposition.json'
    else:
        docs += [f'C02-S2-S-split-work-orders/{owner}-prompt.md']
        r1 = {'S-A':'C02-S2-VS-original-R1-dispatch/S-A/controller/pi-r1-review-preparation/',
              'S-B':'C02-S2-VS-original-R1-dispatch/S-B/revision2/controller/pi-r1-recheck/',
              'S-C':'C02-S2-VS-original-R1-dispatch/S-C/controller/current-execution/pi-r1-review-preparation/'}[owner]
        r1report = 'native-completed-report.md' if owner == 'S-C' else 'report.md'
        r1disp = 'root-disposition.json' if owner == 'S-B' else 'root-final-disposition.json'
    docs += [f'C02-S2-VS-original-R1-dispatch/{owner}/work-order.md',
             f'C02-S2-VS-candidate-dispatch/controller/pi-initial-packets/{owner}-report.md',
             f'C02-S2-VS-candidate-dispatch/controller/pi-initial-packets/{owner}-root-disposition.json',r1+r1report,r1+r1disp,
             'C02-S2-VAC-extra-closeout-proposal/root-execution-amendment.md',
             'C02-S2-VAC-extra-closeout-proposal/root-owner-approval-bundle.json',
             'C02-S2-VAC-extra-closeout-proposal/work-order-proposal.md',
             'C02-S2-readonly-ports-readiness/B-design-review/root-finite-port-ruling.md',
             'C02-S2-remaining-source-dispatch/root-unspent-original-r1-execution-ruling.md',
             'C02-S2-S-cli-transport-proposal/root-choice-clarification.md',
             'C02-S2-companion-wire-review/report.md','C02-S2-companion-wire-review/root-design-decision.json',
             'C02-S2-root-dispatch/controller/continuation-boundary.md',
             'C02-S2-work-order/v3-dispatch/contracts-draft.md',
             'C02-S2-work-order/v3-dispatch/test-plan-draft.json',
             'C02-S2-root-dispatch/root-finite-partition.json',
             'C02-S2-pi-design-v2/report.md']
    if owner == 'S-B': docs += ['C02-S2-VS-original-R1-dispatch/S-B/revision2/work-order-amendment.md','C02-S2-readonly-ports-readiness/B-design-review/report.md']
    if owner == 'S-C': docs += ['C02-S2-candidate-development-release/S-C-fixed-writer-proposal.md','C02-S2-candidate-development-release/semantic-report.md','C02-S2-candidate-development-release/root-design-decision.json']
    for rel in docs:
        packet.add_file(Q/rel,'完整原權威 — '+rel,'NORMATIVE_FULL',seed=True)
    for rel in ['AGENTS.md','CLAUDE.md']:
        packet.add('實際 seed 根規範 — '+rel,git_blob(rel),f'Git {SEED}:{rel}','SEED_RULES_FULL')
    product_paths = set(x for x in current if not x.endswith('.test.mjs'))
    chosen_rows = scoped_json(packet,Q/'C02-S2-work-order/v3-dispatch/fence-effect-groups-draft.json','rows',
                              lambda row: bool(set(row['owned_paths']) & product_paths),'原43rows90groups的本票逐row義務')
    scoped_json(packet,Q/'C02-S2-pi-design-v2/fence-review.json','rows',lambda row: row['id'] in chosen_rows,'原Pi fence逐row有限設計')
    scoped_json(packet,Q/'C02-S2-work-order/v3-dispatch/source-scope-draft.json','hunks',lambda row:row['path'] in product_paths,'原source最小hunk及原caller邊界')
    # Private K and spawn API are real readonly input bytes, not accepted by this review.
    for path in ['podcast/tools/lib/calendar-source-binding.mjs','podcast/tools/lib/run-child.mjs','podcast/tools/testlib/calendar-source-binding-fixture.mjs']:
        packet.add('唯讀實際 callee/API — '+path,git_blob(path),f'Git {SEED}:{path}','READONLY_API_FULL')
    if owner == 'S-B':
        # Full inputs directly governing canonical writes and workspace identity.
        for path in ['podcast/tools/lib/production-receipt.mjs','podcast/tools/lib/workspace-roots.mjs']:
            packet.add('唯讀 boundary callee — '+path,git_blob(path),f'Git {SEED}:{path}','READONLY_API_FULL')
    legacy = json.loads(git_blob(relative(Q/'C02-S2-VS-candidate-dispatch/legacy-body-pins.json')))
    legacy_proof = []
    for row in legacy['immutable_functions']:
        accepted = git_blob(row['path'], ACCEPTED)
        a,z = row['function_byte_range_half_open']; raw = accepted[a:z]
        assert sha(raw) == row['function_sha256']
        candidate = current.get(row['path'],git_blob(row['path']))
        count = candidate.count(raw)
        assert count == 1
        legacy_proof.append({'path':row['path'],'export':row['export'],'bytes':len(raw),'sha256':sha(raw),'exact_occurrences_current':count})
        if row['path'] not in current:
            packet.add('四legacy凍結完整decl/body — '+row['export'],raw,f'accepted84 Git exact function range; occurrence checked in seed {SEED}', 'LEGACY_FROZEN_FUNCTION_FULL')
    packet.add('四legacy whole declaration/body 真byte配對',json_bytes(legacy_proof),'accepted84 exact raw function ↔ current candidate occurrence','LEGACY_BOUNDARY_READBACK')
    # Every actual evidence body is supplied or aliasing a same-packet exact full body.
    evidence_versions, raw_maps = [], []
    for row in inv['native_files']:
        if row['classification'] != 'AUTHOR_EVIDENCE': continue
        path = ROOT/row['readonly_review_copy']; raw = path.read_bytes()
        assert len(raw) == row['bytes'] and sha(raw) == row['sha256'] and blob_oid(raw) == row['native_new_blob']
        sec = packet.add('作者原件 — '+row['path'],raw,row['readonly_review_copy'],'AUTHOR_NATIVE_EVIDENCE_FULL')
        matching = [p for p,b in current.items() if b == raw]
        evidence_versions.append({'path':row['path'],'bytes':len(raw),'sha256':sha(raw),'section':sec['id'],
                                  'snapshot_matches_owned_current_paths':matching,
                                  'name_does_not_independently_prove_run_chronology':bool(matching)})
        text = raw.decode()
        if 'TAP version 13' in text:
            counts = {m.group(1):float(m.group(2)) if '.' in m.group(2) else int(m.group(2)) for m in re.finditer(r'^# (tests|pass|fail|cancelled|skipped|todo|duration_ms) ([0-9.]+)$',text,re.M)}
            failures = re.findall(r'^not ok .+$',text,re.M)
            raw_maps.append({'path':row['path'],'section':sec['id'],'footer':counts,'not_ok_lines':failures,'full_raw_supplied':True})
    packet.add('同版鏈精確配對與raw/footer閱讀索引',json_bytes({'evidence':evidence_versions,'true_TAP_raws':raw_maps,
               'B_82_is_selfreport_not_TAP':owner=='S-B','missing_or_unproven':obs['missing']}),
               'controller bytes/SHA comparison only; no re-execution','VERSION_CHAIN_READBACK')
    # Pin-only disclosures avoid claiming unprovided inputs were read by Pi.
    canonical = inp.get('required_canonical_full_Git',inp.get('all_required_Git_full_authorities'))
    provided_origins = {s['origin'] for s in packet.sections}
    disclosure = []
    for row in canonical:
        origin = f'Git {SEED}:{row["path"]}'
        supplied = any(s['origin'] == origin for s in packet.sections)
        disclosure.append({'path':row['path'],'bytes':row['bytes'],'sha256':row['sha256'],
                           'full_exact_body_supplied':supplied,
                           'status':'FULL_EXACT_SAME_PACKET' if supplied else 'PIN_ONLY_OR_NAMED_SCOPE_PROJECTION_NOT_FULL_READ_CLAIM'})
    packet.add('原mandatoryGit authority全文/投影/僅pin揭露',json_bytes(disclosure),'original sealed author input-pins.json','READING_SCOPE_DISCLOSURE')
    readonly_disclosure = []
    for row in inp['readonly_inputs']:
        exact = f'Git {SEED}:{row["path"]}'
        supplied = any(s['origin'] == exact for s in packet.sections)
        readonly_disclosure.append({'path':row['path'],'bytes':row['bytes'],'sha256':row['sha256'],
                                    'full_body_supplied':supplied,'source_unaccepted':True})
    packet.add('其他readonly依賴：具名未供全文，不冒caller或normal已證',json_bytes(readonly_disclosure),
               'sealed actual input pins; full import closure not provided by author','DEPENDENCY_SCOPE_DISCLOSURE')
    packet.note('請按原工單/grant/delta判本票是否閉合，不把 Root 閱讀重點當 Pi verdict。缺正常正例/兩OS/effects原件就記缺；不要從安全拒絕、focused footer、literal asserts、selfreport 或外票 pending 推整體完成。請維持原source/K/full43/90/92/CI/native/formal接受分界。本文沒有送Pi或增加source/驗證輪次。')
    end_protection = protected()
    packet.add('封件前後3HEAD/2index只讀快照',json_bytes({'before':start_protection,'after':end_protection,'same':start_protection==end_protection,
               'no_source_test_execution':True,'no_apply_index_refs_or_new_WT':True}), 'local read-only metadata; concurrent owner work preserved','PRESERVATION_READBACK')
    b = packet.finish()
    # Companion metadata deliberately outside supplied text; exact ranges make full reading checkable.
    exclusive(out/'all-current-native-code-hunks.diff',b''.join(x[1] for x in codeparts))
    reading = ['# '+owner+' Root閱讀地圖','',f'packet.md {len(b)}B SHA256 {sha(b)}；PREPARED_NOT_DISPATCHED。',
               '','建議順序：封面缺件→current preamble/grant/delta→原Pi兩次REJECT/原完整工單→全部native U3→完整 owned source/tests→原assert audit→closed4/7/F08/finite/common與scope rows→raw/同版鏈/材料揭露。',
               '',obs['observed_final'],'','本票缺件：'] + ['- '+x for x in obs['missing']]
    reading += ['','所有section的content_start_byte/content_end_byte為packet.md UTF8 [start,end)；sections.json可直接核exact bytes。EXACT FULL-BYTES ALIAS僅指本包已供全文，native U3所有old/new/context保原；不是省去新碼。','', '完整供應 source/test 路徑：']
    reading += ['- '+x for x in sorted(current)]
    reading += ['', '原規範投影精確保本owner rows及全部global values；其他owner rows與pin-only metadata沒有冒稱Pi全文讀到。所有readonlycallees未供全文都在包尾具名揭露；本包不證整個import closure。', '', '各section：']
    for s in packet.sections:
        reading.append(f'- {s["id"]} byte[{s["content_start_byte"]},{s["content_end_byte"]}) {s["label"]} ({s["supplied"]})')
    exclusive(out/'reading-map.md', ('\n'.join(reading)+'\n').encode())
    manifest = {'schema':'owner-extra-original-Pi-review-supplied-text/v1','owner':owner,'status':'PREPARED_NOT_DISPATCHED_SOURCE_UNACCEPTED',
                'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'task_id':inv['task_id'],'seed':SEED,
                'packet':pin(out/'packet.md'),'sections':pin(out/'sections.json'),
                'all_current_native_code_hunks':pin(out/'all-current-native-code-hunks.diff'),
                'reading_map':pin(out/'reading-map.md'),'current_owned_objects':owned_rows,'native_full':inv['native_full'],
                'native_inventory':pin(e/'native-inventory.json'),'true_TAP_raws':raw_maps,
                'evidence_count':len(evidence_versions),'exact_full_alias_count':len(packet.aliases),
                'material_gaps':obs['missing'],'all_changed_code_U3_supplied':len(codeparts),
                'all_owned_source_test_bodies_supplied':len(current),'Pi_calls':0,'Cloud_calls':0,'controller_tests':0,
                'source_accepted':False,'root_full_packet_read_claimed':False,'protected_same_before_after':start_protection==end_protection,
                'no_new_implementation_or_review_budget':True}
    exclusive(out/'manifest.json',json_bytes(manifest))
    finalpins = {'schema':'owner-extra-Pi-packet-pins/v1','owner':owner,'files':[pin(out/n) for n in ['packet.md','sections.json','all-current-native-code-hunks.diff','reading-map.md','manifest.json']],
                 'Pi_calls':0,'source_accepted':False}
    exclusive(out/'pins.json',json_bytes(finalpins))
    print(json.dumps({'owner':owner,'packet':manifest['packet'],'pins':pin(out/'pins.json'),'hunks':len(codeparts),
                      'full_owned':len(current),'aliases':len(packet.aliases),'protected_same':start_protection==end_protection},ensure_ascii=False),flush=True)

if __name__ == '__main__':
    for owner in sys.argv[1:] or ['V','S-A','S-B','S-C']: build(owner)

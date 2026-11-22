"""Seal the four scoped author prompts and Root-authorized metadata amendments."""
from pathlib import Path
import datetime as dt
import hashlib
import json
import socket
import subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
B = Path('podcast/review/system-completion-2026-10-24')
REL = B / 'C02-S2-VS-candidate-dispatch'
PKG = ROOT / REL
OUT = Path(__file__).resolve().parent
UF = ROOT / B / 'C02-S2-K2-U2-F-root-dispatch/controller'
SHARED = Path('/home/chenkuichen/.config/jcv-development/shared-context.py')


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def pin(path):
    raw = path.read_bytes()
    return {'path': str(path.relative_to(ROOT)), 'bytes': len(raw), 'sha256': sha(raw)}


def write(path, raw):
    assert not path.exists(), 'Existing sealed prompt/amendment must not be overwritten'
    path.write_bytes(raw)


def dump(path, value):
    write(path, (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode())


common = json.loads((PKG / 'common-input-pins.json').read_text())
fresh_proc = subprocess.run(['python3', str(SHARED), 'check'], capture_output=True, check=True)
fresh = json.loads(fresh_proc.stdout)
assert fresh['status'] == 'PASS'
recovery = json.loads((OUT / 'k3-native-recovery.json').read_text())
assert recovery['U2_F_native70_unchanged'] is True
native = json.loads((UF / 'f-candidate-recovery.json').read_text())['combined_native_files']
by_path = {r['path']: r for r in native}
replacements = []
for row in common['K2_readonly_candidate_inputs']:
    path = row['path']
    data = (WT / path).read_bytes()
    if (len(data), sha(data)) != (row['bytes'], row['sha256']):
        assert path in {'podcast/tools/lib/calendar-source-binding.test.mjs', 'podcast/tools/calendar-source-binding-fence.integration.test.mjs'}
        after = by_path[path]
        assert (len(data), sha(data)) == (after['bytes'], after['sha256'])
        replacements.append({'path': path, 'before_observed': row, 'after_exact_native': after, 'source_accepted': False})
assert len(replacements) == 2
dump(PKG / 'candidate-input-amendment.json', {'schema': 'vs-native-k2-observation-amendment/v1', 'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'authority': pin(PKG / 'root-seed-release.json'), 'original_common_pins_preserved': pin(PKG / 'common-input-pins.json'), 'effective_rule': 'Replace only these two old observed K2 test-file rows with true delivered native rows; no product/API/fixture/input pin changes and no acceptance promotion.', 'replacements': replacements, 'U2_F_native_recovery': [pin(UF / 'u2-candidate-recovery.json'), pin(UF / 'f-candidate-recovery.json')], 'proof_gate': pin(UF / 'delivery-proof-gate.json'), 'K3_explicit_original_protected_replacement': recovery['explicit_authorized_protected_replacement'], 'original_protected_unchanged_count': 93, 'original_budgets_reset': False})
commands = {}
for owner, pack in common['packs'].items():
    old = pack['focused_argv']
    new = list(old)
    if owner != 'V':
        i = new.index('--import')
        assert new[i + 1] == './podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs'
        del new[i:i + 2]
    commands[owner] = {'before_common_argv': old, 'author_Cloud_focused_argv': new, 'runs': 1, 'tests_concurrency_cases_and_first_RED_unchanged': True}
dump(PKG / 'command-amendment.json', {'schema': 'root-vs-cloud-command-amendment/v1', 'status': 'ROOT_MESSAGE_RULING_TRANSCRIBED_BY_CONTROLLER_NOT_SUBMIT_RELEASE', 'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'authority': 'Root explicit message: S-A/B/C author focused argv remove the controller-only absolute-main dependencies.mjs --import; V stays direct. Root SUBMIT_RELEASE still required.', 'original_common_pins_preserved': pin(PKG / 'common-input-pins.json'), 'commands': commands, 'reason': 'The unchanged old loader resolves Ajv from controller absolute main checkout. Cloud uses actual native checkout repo-local normal dependencies.', 'dependency_preflight': {'allowed': ['read actual checkout package.json and lock', 'read installed repo-local node_modules package manifests, paths and versions', 'read actual runtime path/version'], 'forbidden': ['product import/probe', 'shim or new loader', 'another checkout or controller dependency borrowing', 'credential transfer', 'implicit installation or upgrade'], 'if_missing': 'Deliver exact missing dependency, source candidate and 0 focused runs; do not claim Cloud green or substitute mock.'}, 'controller_future_local_loader': 'Original separately sealed controller-only loader remains unchanged; no controller run authorized here.', 'Cloud_submitted': False})
preamble = '本票是 P3 原 V/S 互斥候選開發。共用頁是 controller 當下驗證的環境 facts；真 Cloud execution root 只取本 task checkout，不把 controller cwd 當 Cloud 主機。K2 未接受、K3 窄採仍待合版；只照本 owner 原 scope、Root amendments、單次 focused 與 first-RED 停點施工。無 VM／CI／部署／auth／通知／外部金融 API 或自行派模型權。\n'
write(PKG / 'author-preamble.md', preamble.encode())
shared_context = Path('/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md').read_text()
exact_runtime = f'本次 launcher：physical cwd={WT.resolve()}；shell hostname={socket.gethostname()}。worker 執行目錄與 write scope 以明確 execution root／manifest 為準；先核對 repo 與 VM metadata，不把共用 facts 當成所在主機身分。'
owners = []
for owner, pack in common['packs'].items():
    original = [B / 'C02-S2-V-work-order/work-order.md', B / 'C02-S2-V-work-order/prompt-draft.md', B / 'C02-S2-V-work-order/references.json', B / 'C02-S2-V-preflight/primer.md', B / 'C02-S2-V-preflight/normal-fixture-construction-route.md', B / 'C02-S2-V-prehistory-local-proof/manifest.json'] if owner == 'V' else [B / f'C02-S2-S-split-work-orders/{owner}-prompt.md', B / 'C02-S2-S-split-work-orders/dispatch-plan.md', B / 'C02-S2-S-split-work-orders/pins.json', B / 'C02-S2-S-preflight/primer.md']
    mandatory = [REL / 'common-input-pins.json', REL / 'candidate-input-amendment.json', REL / 'command-amendment.json', REL / 'legacy-body-pins.json', REL / 'author-delivery.md', B / 'C02-S2-candidate-development-release/root-ruling.md', B / 'C02-S2-S-cli-transport-proposal/root-choice-clarification.md', B / 'C02-S2-companion-wire-review/report.md', B / 'C02-S2-pi-design-v2/report.md', B / 'C02-S2-pi-design-v2/fence-review.json', B / 'C02-S2-root-dispatch/controller/continuation-boundary.md'] + original
    if owner == 'S-C':
        mandatory += [B / 'C02-S2-candidate-development-release/S-C-fixed-writer-proposal.md', B / 'C02-S2-candidate-development-release/semantic-report.md', B / 'C02-S2-candidate-development-release/root-design-decision.json']
    reads = '\n'.join('- `' + str(p) + '`' for p in mandatory)
    owned = '\n'.join('- `' + p + '`' for p in pack['sources'] + pack['tests'])
    argv = json.dumps(commands[owner]['author_Cloud_focused_argv'], ensure_ascii=False)
    body = f'''# 原 {owner} author task：同一 frozen candidate，單次原實作

只有當你實際收到 Root 具名放行的真 native Codex Cloud task 才執行。controller 的 SEED_RELEASE 不自行當 SUBMIT_RELEASE。這份完整 task 在真正派送時，覆蓋下方原稿「DRAFT／NOT_SEED／尚未給seed／必須等K接受才開發」的歷史時序；原 scope、Done、normal、guard、金融／日期門、一次獨立審與最多一輪原定點修正全保，不重置 budget。

先核本 task physical checkout/repo，讀本票全部原工單及下列 authority；所有 path 都相對此 checkout。原 references 的 a3209f 僅歷史，不替換當前 K2 API。實際 input commit/tree 用 task 啟動當下 Git HEAD/tree 讀回，不能填前代 observed 74749/a4 或 PENDING 代實值。

{reads}

你不是唯一作業者，保留他人／dirty／untracked，不 revert。唯一產品／測試 write allowlist：

{owned}

唯一額外 evidence prefix：`{B}/C02-S2-VS-{owner}-source/`。不加第三模組、共享 recorder/framework 或其他 test path。其他 K2/K3／另一票／原 P/Q／readonly helpers 與所有原證唯讀；V 的四個 legacy declaration/body 依 legacy-body-pins 逐 byte 保留，不在共用 validator 或 module 初始化加 K gate，不造成 fresh→V底層→fresh 遞迴。

K2 fixture 仍是 UNACCEPTED_FROZEN_READONLY_CANDIDATE、actual8 exports，沒有 record/save 公開 API。U1 原16有真 TAP PASS但原 assertion/receipt仍 INCOMPLETE；U2 37 IDs 真33PASS/4FAIL，F39真PASS但契約缺件；兩個新 test 只按 candidate-input-amendment 凍結，不准修或執行它們，也不能把這些數字當原92接受。K3 只有 Root exact 窄採 helper/test readonly input；必要 API 缺件交 Root／原 K owner，不 fork/helper 迎合 consumer。

先靜態完成本票全部 source、原每個 actual phase/effect 正反義務與採證。允許執行前純讀本 native checkout package/lock、實際 repo-local 已裝 node_modules manifests/path/version 及 runtime path/version；不 import/probe、不 shim/新 loader、不借 controller／其他 checkout、不暗裝或升級。實際所需依賴若缺，交 exact missing dependency、source 候選與 0 run；不換 mock 冒綠。不得先跑 syntax／舊 harness／額外 normal command；本票原真正常 API／OS 證據須在自有 focused tests 中實際收集，未達照列。

Root command-amendment 明確 override 舊 common／S pins 的 --import dependencies.mjs：V 原 direct不變，S-A/B/C 都移除該 controller-only loader。source 完整封版後唯一 focused argv 如下（只把第一個 `$ACTUAL_NODE_BIN` 換成本 native 環境實際 Node 絕對執行檔；其餘每個 argument 不改）：

```json
{argv}
```

每票至多單次此 focused；第一次 RED 保完整真 raw／partial receipts／missing 清單並停交 Root，不再改 source、expected、fixture/helper 或重跑。若成功也不擴大 suite。actual executed bytes 必等於 source-before/source-after/executed/及交付 native source；原 baseline/source pins 與實際執行版分帳，不能用 post-call 假 before、合成 timing 或空 invocation 充證。所有等待在 leaf 外；完整 runtime/argv/cwd/PIDs/UTC/ns/exit/footer、逐 actual effects/cause/nextMutation0、normal cleanup前 payload/B/G/companion/checker/journal/index 與實檔 triples，全按下列 Root author-delivery 原件交出。

下列是 Root 已核的本票 overlay 原文；僅其歷史時序由本 task 首段及 command/input amendments 覆蓋：

'''
    body += (PKG / f'{owner}-final-prompt.md').read_text()
    body += '\n以下共同交付規則全文適用；不以 selected 局部、fixture、WAITING 或 source candidate 冒最終接受：\n\n'
    body += (PKG / 'author-delivery.md').read_text()
    task = PKG / f'{owner}-author-task.md'
    write(task, body.encode())
    argv_compose = ['python3', str(SHARED), 'compose', '--preamble', str(PKG / 'author-preamble.md')]
    result = subprocess.run(argv_compose, cwd=WT, capture_output=True, check=True)
    prompt = result.stdout + b'\n' + body.encode()
    begin, end = '<!-- JCV_SHARED_CONTEXT_BEGIN -->', '<!-- JCV_SHARED_CONTEXT_END -->'
    text = prompt.decode()
    ctx = text[text.index(begin):text.index(end) + len(end)]
    lines = ctx.splitlines()
    assert lines.count(exact_runtime) == 1
    assert '\n'.join(line for line in lines if line != exact_runtime) + '\n' == shared_context
    actual = PKG / f'{owner}-author-prompt.md'
    write(actual, prompt)
    owners.append({'owner': owner, 'argv': argv_compose, 'cwd': str(WT), 'exit': result.returncode, 'preamble': pin(PKG / 'author-preamble.md'), 'body': pin(task), 'actual_prompt': pin(actual), 'stderr_sha256': sha(result.stderr), 'focused_argv': commands[owner]['author_Cloud_focused_argv']})
dump(OUT / 'author-brief-provenance.json', {'schema': 'vs-four-fresh-author-prompts/v1', 'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'shared_context': fresh, 'compose_script_sha256': sha(SHARED.read_bytes()), 'current_AI_CONTEXT_sha256': sha(shared_context.encode()), 'exact_runtime_line': exact_runtime, 'owners': owners, 'current_full_context_preserved_except_exact_runtime_line': True, 'model_or_Cloud_invoked': False, 'source_authorship': False})
print(json.dumps({'owners': [{k: row[k] for k in ['owner', 'actual_prompt']} for row in owners], 'shared_revision': fresh['revision'], 'Cloud': 0}, ensure_ascii=False))

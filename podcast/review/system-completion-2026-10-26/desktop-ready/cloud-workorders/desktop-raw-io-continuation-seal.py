#!/usr/bin/env python3
"""Root metadata sealing with a private index; creates objects only, never refs or products."""
import datetime
import difflib
import hashlib
import json
import os
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent.parent
ROOT = HERE.parents[3]
PREFIX = 'podcast/review/system-completion-2026-10-26/desktop-ready/'
WORK = HERE / 'cloud-workorders'
NAME = 'desktop-raw-io-continuation'
BASE = 'd795aa0d84b3313941bf27add0cdab0c29475101'
SEED = 'e4a1514f6a089b681a25f6229ae9405755fc8457'
OLD_TASK = 'task_e_6adfcab02c448323b6888c24085907b6'
RECOVERY = HERE / 'cloud/desktop-raw-io-product/root-environment-recovery-01'
INDEX = WORK / (NAME + '.sealed.index')
ENV = dict(os.environ, GIT_INDEX_FILE=str(INDEX))


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def rawjson(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def save(path, raw):
    with path.open('xb') as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())


def jsave(path, value):
    save(path, rawjson(value))


def git(*args, data=None):
    result = subprocess.run(['git', *args], cwd=ROOT, env=ENV, input=data,
                            capture_output=True, check=True)
    return result.stdout


def put(path):
    relative = path.relative_to(ROOT).as_posix()
    raw = path.read_bytes()
    blob = git('hash-object', '-w', '--stdin', data=raw).decode().strip()
    git('update-index', '--add', '--cacheinfo', '100644', blob, relative)
    return {'path': relative, 'bytes': len(raw), 'sha256': sha(raw), 'git_blob': blob}


def commit(tree, parent, subject):
    return git('-c', 'user.name=Root Metadata', '-c', 'user.email=root-metadata@invalid.example',
               'commit-tree', tree, '-p', parent, data=(subject + '\n').encode()).decode().strip()


def main():
    assert ROOT == Path('/home/chenkuichen/app/jcv-podcast')
    main_index = ROOT / '.git/index'
    index_before = main_index.read_bytes() if main_index.exists() else None
    head_before = git('rev-parse', 'HEAD')
    refs_before = git('show-ref')
    assert not INDEX.exists()
    old_controller = (HERE / 'node-source-capture-v2.py').read_bytes()
    new_controller = (HERE / 'node-source-capture-v2.1.py').read_bytes()
    assert sha(old_controller) == '73c6155703cb592c1be8ffb2ba8ffe983f1857b36a4cf6652cc7d4ece623125a'
    assert new_controller == old_controller.replace(b"c['max_dev']not in (1,4)", b"c['max_dev']not in (1,2,3,4)")
    offline = json.loads((HERE / 'node-source-capture-v2.1-offline/receipt.json').read_bytes())
    recovered = json.loads((RECOVERY / 'receipt.json').read_bytes())
    assert offline['status'] == 'PASS' and offline['real_node_product_network_model_invocations'] == 0
    assert recovered['old_dev_used'] == 1 and recovered['old_final_used'] == 0
    assert recovered['remaining_cap'] == {'dev': 3, 'final': 1}
    assert recovered['archive_restore_readback_exact'] and recovered['products_unchanged']
    old_capture_path = PREFIX + 'cloud-workorders/desktop-raw-io-product.capture.json'
    old_capture_raw = git('show', BASE + ':' + old_capture_path)
    assert sha(old_capture_raw) == 'e1872ac2de9e4351bee5630cef0b09c831f212bae3b5bd8d093874c4b8bbd806'
    conf = json.loads(old_capture_raw)
    assert len(conf['source_paths']) == 55 and conf['max_dev'] == 4
    git('read-tree', BASE)
    new_paths = [HERE / 'node-source-capture-v2.1.py', HERE / 'bootstrap-conformance-capture-v2.1.py']
    new_pins = [put(path) for path in new_paths]
    dependency_tree = git('write-tree').decode().strip()
    dependency_ref = commit(dependency_tree, SEED, 'chore: seal Root raw IO continuation controller dependencies')
    conf['source_paths'] += [pin['path'] for pin in new_pins]
    conf['dependency_ref'] = dependency_ref
    conf['max_dev'] = 3
    conf['unit'] = PREFIX + 'product-results/' + NAME
    assert conf['dev_tests'] == conf['final_tests'] == ['podcast/tools/podcast-apps-transport.contract.test.py']
    assert len(conf['required_cases']) == 14 and len(conf['golden_case_ids']) == 2
    assert conf['require_all_cases_pass'] is True
    assert conf['source_owner_paths'] == conf['snapshot_paths'] == [
        'podcast/tools/podcast-apps-transport.py', 'podcast/tools/podcast-apps-transport.README.md']
    pins = []
    for path in conf['source_paths']:
        raw = git('show', dependency_ref + ':' + path)
        blob = git('rev-parse', dependency_ref + ':' + path).decode().strip()
        pins.append({'path': path, 'bytes': len(raw), 'sha256': sha(raw), 'git_blob': blob,
                     'role': 'owned_product_before' if path in conf['source_owner_paths'] else 'READ_ONLY_DEPENDENCY'})
    assert len(pins) == 57
    capture = WORK / (NAME + '.capture.json')
    jsave(capture, conf)
    capture_sha = sha(capture.read_bytes())
    prefix = 'env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy -u all_proxy -u CODEX_CLOUD_TASKS_BASE_URL'
    ctl = PREFIX + 'node-source-capture-v2.1.py'
    boot = PREFIX + 'bootstrap-conformance-capture-v2.1.py'
    cap = PREFIX + 'cloud-workorders/' + NAME + '.capture.json'
    common = prefix + ' python3 -I -B ' + ctl + ' --manifest ' + cap + ' --manifest-sha256 ' + capture_sha
    commands = {'bootstrap': prefix + ' python3 -I -B ' + boot + ' --manifest ' + cap + ' --manifest-sha256 ' + capture_sha,
                'dev': common + ' --mode capture --stage dev',
                'final': common + ' --mode capture --stage final',
                'admission': common + ' --mode admission --stage final'}
    release = f'''# Root Raw IO 原票續作：僅修產品，剩餘 3 dev＋1 final

本封件供 Root／Pi 覆核；尚未 dispatch、不授本機執行產品。Root 以此 exact 封件派入 Cloud 後，下列剩餘額度與唯一 final 已預授；Cloud 內沒有等待 Root 回話的 continuation 入口，不回 question-only、不在 final 前停等。

原票 `{OLD_TASK}` READY tree `{BASE}` 永保；其 native public commit 短 ID `6f2cd1d` 只作公開回件定位，不冒完整 commit 已回收。原 safe GET 不重打。

原 26 typed public command records 是同 native ID 的 13 unique commands。僅 1 次完整 dev，0 final、0其他 source load；`--mode admission --stage final` 是 metadata 拒絕，不是 final suite。原 dev14 案＝10 HARNESS_ERROR(`AUTH_PROXY_UNSUPPORTED`)＋4 EXPECTED_RED，仍計入原 4dev。5 candidate 檔都是原失敗 proof；產品／55 source pins 未改，470 archive members strict LF-only/base64、safe regular restore 逐 bytes 回讀全相等。詳同 seed 的 `cloud/desktop-raw-io-product/root-environment-recovery-01/{{receipt,command-ledger,source-closure-readback}}.json`。

**原帳只有 4dev＋1final；已用 1dev，本 unit 的 dev-1/2/3 分別占原票第 2/3/4 槽。剩 3dev＋1final，不能換 unit 或 task 重設。** 更早 UNKNOWN／RED／未接受舊候選全部保原；本封件不填其未知次數為零。兩個 golden PASS 或本票14 PASS 均只證第一個273B IO checkpoint，不是 durable／runtime／Desktop／正式驗收。

## Owner 與固定封件

owner 恰 `podcast/tools/podcast-apps-transport.py`、`podcast/tools/podcast-apps-transport.README.md`。你不是唯一作者，不覆他人；tests/helpers/golden/expected/controller/bootstrap／其他依賴全唯讀。不得新增模組／工具 framework，不改四 public API 或 frozen adapter/seams。原 product corrective 與 Pi narrow-source review 仍適用，本 release 以真 pins 取代舊草案 placeholder。

dependency ref `{dependency_ref}`，tree `{dependency_tree}`；57 paths＝原55原件＋新 controller/bootstrap 2件。三 frozen helper SHA 與語意完全保留：driver `5ff4a4ec5123d5707757ffa99428bf2846091c12899593e8bfdaa6ad78d527b3`；reference `8fb57eee06f3345a8a18249a8976b39e5f46f202ceabbf12fe1380e345f01ceb`；fixture `125446e346b2859bdb41392febbb8faf35f1fc428864d8085a86902aedacd19e`。產品 before SDK `d722e6edc592cbc4f0f4d1ad8c641bfbb60a527f5910e851bb18cc91e8badb4d`、README `318ae49feacf5174a34357d89e09877e16aa631af4a245121faea5c0ddf9d78c`。產品修復版由 capture before/after 決定，不永鎖 before SHA。

capture `{cap}`，SHA `{capture_sha}`，max_dev=3、同完整14案、require_all_cases_pass=true、binary cached diff≤8000000B。controller v2.1 21305B SHA `949b2ded0a9678cd9cf6b5de0b4cb57b02ff41d1f8f4bc88a9cefd9fed1d669f`；與原v2恰一行 max_dev 集合 `(1,4)`→`(1,2,3,4)`，舊v2不動。bootstrap v2.1 SHA `8908e0593b13596a71b4a83e318399d3635f22850f789bd6de6cb6488cfa533c`，只換 controller 名／pin；沒有放寬 UNKNOWN、final、path、case、seal 或 admission gate。

## 唯一環境修正與正常鏈

只對以下**本 test subprocess**以 `env -u` 移除七個 inherited proxy/base override；不修改 Cloud parent／HOME／CODEX_HOME／auth/config 或 live proxy 政策。凍 test 自己注入 `HTTPS_PROXY` 的 negative 仍照跑，不能 patch reference／產品 auth 或刪 guard。

從原實碼修 nested tokens／home context→真正 descriptor/fileParams→create/actual PUT store→官方 retry/success/PDF→provided HTTPS URL 由 SDK child GET 同 file_id→metadata `fileId`／actual MIME→fullb64 exact273B→constructor primary/有界 cleanup。只可用 `_effective_context_home` 與 `_http_connection` 兩 facts seams；不 import test reference 進產品。所有14語意、兩 golden、constructor 強故障與真 OS/process/stdio 證據保留；不得以「只補測」代修產品。fixture/control/load/observer 真錯，收完自然 footer 保原件後停票交 Root，不能改 frozen tests 或自造 GREEN。

## 唯一命令與 final

metadata bootstrap（零 suite）：
```bash
{commands['bootstrap']}
```

dev 每次完整同14案，最多3次；syntax/import/probe/filter/另入口載入也吃原 dev 槽，禁止另跑。每輪自然到 footer，具體產品 bug 可在剩額度內有界修正後續跑：
```bash
{commands['dev']}
```

檢閱自己完整 dev 原件、freeze owner 兩檔 SHA 後，**同一 Cloud task 直接執行已預授的唯一 final**，不等 Root 回覆、不把 final 當第四 dev。final 後兩 owner 永久停寫停跑：
```bash
{commands['final']}
```

full14 全 PASS/exit0、0skip/filter/NOT_REACHED/HARNESS 才能提出第一 IO checkpoint 完成；Root/Pi 還要靜讀 source/normal chain，不能自宣採用。大檔／global intent／UNKNOWN/reconcile／NOOP／receive／CLI/兩OS durability另 checkpoint仍待辦。

## 交件與保全

raw/ownstore/snapshots/PID/argv/UTC/streams/footer在 teardown 前完整保全；controller封 gzip/base64 全檔並逐 bytes/SHA 驗讀。禁止刪舊負件或清鎖。只 explicit stage 兩 owner＋本新 unit 的 manifest.sealed、每 used dev-N/final intent/outcome／完整 archive兩件／final-source-seal；不 stage raw、capture.lock、temp、舊 unit 或其他路徑。保原5proof在 seed base 已存在，不能移走或混為新票結果。

完成 final 且 explicit stage 後才做 metadata admission；其完整 stdout 導檔留在 cached allowlist 外，只輸出小 summary：
```bash
{commands['admission']} > {conf['unit']}/admission-full.json
```

只 commit owner／本票必要 proof；不 push/PR/CI／spawn模型或Cloud子票／provider/live credential／OAuth/config／製稿／Notion／正式寫／排程。Root/Pi判採用後才另行整合，原票 cap 與負件不洗帳。
'''
    release_path = WORK / (NAME + '-root-release.md')
    save(release_path, release.encode())
    jsave(WORK / (NAME + '-commands.json'), {'schema': 'root-raw-io-continuation-literal-commands/v1',
          'original_task_id': OLD_TASK, 'capture_sha256': capture_sha,
          'scope': 'future Root-dispatched Cloud product task only; not executed here', 'commands': commands,
          'inherited_environment_removed_only_for_subprocess': list(('HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY',
                'http_proxy', 'https_proxy', 'all_proxy', 'CODEX_CLOUD_TASKS_BASE_URL'))})
    jsave(WORK / (NAME + '-source-closure.json'), {'schema': 'root-raw-io-continuation-source-closure/v1',
          'original_task_id': OLD_TASK, 'dependency_ref': dependency_ref, 'dependency_tree': dependency_tree,
          'before_tree': BASE, 'source_owner_paths': conf['source_owner_paths'],
          'required_cases': conf['required_cases'], 'golden_case_ids': conf['golden_case_ids'], 'paths': pins,
          'original_cap': {'dev': 4, 'final': 1}, 'used': {'dev': 1, 'final': 0},
          'remaining': {'dev': 3, 'final': 1}, 'local_to_original_dev_slots': {'dev-1': 2, 'dev-2': 3, 'dev-3': 4}})
    diff = ''.join(difflib.unified_diff(old_controller.decode().splitlines(True),
                   new_controller.decode().splitlines(True), fromfile='node-source-capture-v2.py', tofile='node-source-capture-v2.1.py'))
    jsave(WORK / (NAME + '-metadata-diff.json'), {'schema': 'root-raw-io-controller-exact-diff/v1',
          'old_sha256': sha(old_controller), 'new_sha256': sha(new_controller), 'unified_diff': diff,
          'old_immutable': True, 'new_bootstrap_only_changes': ['controller filename v2 -> v2.1', 'exact controller SHA'],
          'old_proxy_blocker': 'inherited environment rejected by frozen reference before true wire',
          'environment_fix': 'seven-name env -u prefix on test subprocess only',
          'offline_proof': PREFIX + 'node-source-capture-v2.1-offline/receipt.json'})
    inputs = [capture, release_path, WORK / (NAME + '-commands.json'), WORK / (NAME + '-source-closure.json'),
              WORK / (NAME + '-metadata-diff.json'), Path(__file__),
              HERE / 'node-source-capture-v2.1-offline/verify.py', HERE / 'node-source-capture-v2.1-offline/receipt.json',
              HERE / 'cloud/desktop-raw-io-product/root-environment-recovery-audit.py',
              RECOVERY / 'receipt.json', RECOVERY / 'command-ledger.json', RECOVERY / 'source-closure-readback.json']
    input_pins = [put(path) for path in inputs]
    input_manifest = WORK / (NAME + '-input-manifest.json')
    jsave(input_manifest, {'schema': 'root-raw-io-continuation-input-manifest/v1',
          'before_tree': BASE, 'original_seed': SEED, 'original_task_id': OLD_TASK,
          'dependency_ref': dependency_ref, 'dependency_tree': dependency_tree,
          'capture': {'path': cap, 'sha256': capture_sha}, 'source_paths': pins, 'root_metadata_inputs': input_pins,
          'old_proof_transport': 'five exact files already retained in before tree; no copied full worktree/archive',
          'product_executions': 0, 'network_calls': 0, 'models': 0, 'refs_or_main_index_written': False})
    put(input_manifest)
    input_tree = git('write-tree').decode().strip()
    input_commit = commit(input_tree, dependency_ref, 'chore: seal Root raw IO remaining-budget continuation packet')
    assert main_index.read_bytes() == index_before
    assert git('rev-parse', 'HEAD') == head_before and git('show-ref') == refs_before
    receipt = {'schema': 'root-raw-io-continuation-seal-receipt/v1',
               'utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
               'status': 'SEALED_OBJECTS_ONLY_PENDING_ROOT_PI_REVIEW', 'original_task_id': OLD_TASK,
               'before_tree': BASE, 'dependency_ref': dependency_ref, 'dependency_tree': dependency_tree,
               'input_commit': input_commit, 'input_tree': input_tree, 'capture_sha256': capture_sha,
               'source_paths': len(pins), 'required_cases': len(conf['required_cases']),
               'frozen_tests_and_helpers_unchanged': True, 'max_dev': 3, 'final': 1,
               'private_index': str(INDEX.relative_to(ROOT)), 'private_index_sha256': sha(INDEX.read_bytes()),
               'root_inputs': len(inputs) + 1, 'main_index_unchanged': True, 'refs_unchanged': True,
               'old_files_unchanged': True, 'product_executions': 0, 'Cloud_submissions': 0,
               'network_calls': 0, 'models': 0, 'git_refs_or_push': 0}
    jsave(WORK / (NAME + '-seal-receipt.json'), receipt)
    print(json.dumps({key: receipt[key] for key in ('status', 'dependency_ref', 'input_commit', 'input_tree',
                     'source_paths', 'max_dev', 'final', 'capture_sha256', 'main_index_unchanged', 'refs_unchanged')}))


if __name__ == '__main__':
    main()

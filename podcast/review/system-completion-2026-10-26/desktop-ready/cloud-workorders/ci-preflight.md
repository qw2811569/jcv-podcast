# Codex Cloud 工單：P3 supplemental hosted preflight（單檔）

Root 封版後可派；本檔是具體 author contract，現在尚未派 Cloud／改產品。

## Owner／來源／界線

- Owner：本 task Codex Cloud 作者；你不是唯一作業者，別覆蓋其他 owner 修改。Root/Codex、同一 Claude、原 Pi 負責審查與方案裁定。不可加開模型、重送 task、改外部 checkout／CI VM／controller／HOLD／billing。
- 原來源 branch `p3/system-completion-r2-20261024`，產品來源固定 `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；Root 建 feature `p3/desktop-ci-preflight-20261026` seed（可 append 唯讀工單等metadata，但產品起點需 exact Git84）。
- **唯一產品 write allowlist：`.github/workflows/podcast-desktop-preflight.yml`。** 另允本票驗收原件寫入 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-preflight/`（僅commands／pins／stdout／stderr／receipts／final，不放產品副本）。其餘 tests/package/原兩 workflow/M1/manifest/controller 只讀。不要新增產品helper、測試或其他 Git 路徑。不要複製完整樹或舊集數。
- 原 required4、native identity／50min、SOURCE28與過往 REJECT／UNKNOWN／上限原樣。這是新 supplemental 入口，不重跑舊封頂票或重置其額度。新 helper tests 待 A 等相關 source accepted 後，由 Root 另具名交此 owner 補；本 task 不自行猜名稱或缺檔 skip。

## 新票明定命令額度

Root 自設：**最多2次 dev 靜態驗證命令；封版後僅1次靜態 final；原 Pi 覆核1次由 Root 執行。** 不跑 suite、npm ci、GitHub workflow、付費 provider、網路抓料、browser或部署。一般讀檔/Git唯讀及建立唯一YAML不算dev，但不得把實際驗證藏進讀檔命令。每次靜態驗證都用下方同一唯讀 verifier；dev可以改唯一YAML後再驗，final前封版並列SHA。final失敗即停，封版後不再改版或重驗。未知舊次數不算零，這張額度只適用本新單檔工作。

每次 verifier 以完整 argv `python3 -I -B -`、下方原封 script 作 stdin 執行，不能只寫「已通過」。每次保 UTC開始/結束、PID、實際Python版本、script stdin原文SHA、完整stdout/stderr、真exit、YAML前後SHA與七protected pins。不得合併或覆寫dev負件；final和dev分帳。原生Cloud tool transcript與本票原件目錄都保原始輸出，最後附逐次JSON receipt及原件路徑。Root只取一次完整diff並核實本票原件；作者摘要不代raw。

## 要完成的唯一YAML

本次是固定shape；按下方完整內容建立，UTF-8/LF、最後一個LF，無BOM。這份 Root contract static verifier只驗 exact bytes、具名測試/保護檔及產品diff；不冒充一般 YAML parser 或 hosted實跑。Root/Pi仍要實讀整份YAML，第一次真GitHub run才驗平台載入。

Root canonical YAML SHA256：`2cf7b354cf26db509318425f0a5444d597ccc61e25c832e1a0ed21a45e95d1d5`。

```yaml
name: podcast-desktop-preflight

'on':
  push:
    branches: ['p3/desktop-*', 'review/desktop-*']
    paths:
      - 'podcast/tools/**'
      - 'podcast/tests/**'
      - 'package.json'
      - 'package-lock.json'
      - '.github/workflows/podcast-desktop-preflight.yml'
  pull_request:
    paths:
      - 'podcast/tools/**'
      - 'podcast/tests/**'
      - 'package.json'
      - 'package-lock.json'
      - '.github/workflows/podcast-desktop-preflight.yml'
  workflow_dispatch:

concurrency:
  group: podcast-desktop-preflight-${{ github.ref }}
  cancel-in-progress: true

permissions:
  contents: read

defaults:
  run:
    shell: bash

jobs:
  focused-contracts:
    name: ${{ matrix.lane }} (supplemental)
    runs-on: ubuntu-latest
    timeout-minutes: 15
    strategy:
      fail-fast: false
      max-parallel: 3
      matrix:
        include:
          - lane: calendar
            tests: >-
              podcast/tools/prepare-research-mainline-calendar.test.mjs
              podcast/tools/record-research-mainline-missed.test.mjs
              podcast/tools/lib/prior-debt-context.test.mjs
          - lane: desktop
            tests: >-
              podcast/tools/lib/podcast-source-freeze.test.mjs
              podcast/tools/lib/author-resume-authority.test.mjs
              podcast/tools/ep65-writer-cap.test.mjs
              podcast/tools/ep65-writer-stream.test.mjs
              podcast/tools/ep65-writer-recovery.test.mjs
          - lane: receipts
            tests: >-
              podcast/tools/run-cowork-handoff.test.mjs
              podcast/tools/run-podcast-inbox-job.test.mjs
              podcast/tools/cowork-receipt-freshness.test.mjs
              podcast/tools/lib/cowork-handoff-receipt.test.mjs
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 1
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: '24.13.1'
          cache: npm
      - uses: actions/setup-python@v5
        with:
          python-version: '3.12'
      - name: Identify supplemental checkout
        env:
          PREFLIGHT_SOURCE_HEAD: ${{ github.event.pull_request.head.sha || github.sha }}
        run: |
          printf 'scope=SUPPLEMENTAL_PREFLIGHT_ONLY\nsource_head=%s\n' "$PREFLIGHT_SOURCE_HEAD"
          git rev-parse HEAD
          test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
          node --version
          python3 --version
      - run: npm ci --ignore-scripts --no-audit --no-fund
      - name: Run complete named supplemental group
        env:
          PREFLIGHT_TEST_FILES: ${{ matrix.tests }}
        run: |
          read -r -a test_files <<< "$PREFLIGHT_TEST_FILES"
          test "${#test_files[@]}" -gt 0
          for test_file in "${test_files[@]}"; do
            test -f "$test_file"
          done
          node --test --test-concurrency=1 "${test_files[@]}"
```

## 唯一靜態 verifier（每次dev/final相同）

```python
from pathlib import Path
import hashlib,json,re,subprocess,sys
TARGET = '.github/workflows/podcast-desktop-preflight.yml'
EXPECTED = '2cf7b354cf26db509318425f0a5444d597ccc61e25c832e1a0ed21a45e95d1d5'
SEED = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
raw=Path(TARGET).read_bytes()
assert hashlib.sha256(raw).hexdigest()==EXPECTED, 'WORKFLOW_NOT_EXACT_ROOT_CONTRACT'
text=raw.decode('utf-8')
files=re.findall(r'^              (podcast/[^\s]+\.test\.mjs)$',text,re.M)
assert len(files)==12 and len(set(files))==12, 'NAMED_SUITE_NOT_CLOSED_12'
for name in files:
 assert Path(name).is_file(), 'MISSING_NAMED_TEST:'+name
 changed=subprocess.check_output(['git','show',SEED+':'+name])
 assert changed==Path(name).read_bytes(), 'TEST_CHANGED:'+name
PROTECTED = {'.github/workflows/podcast-ci.yml': 'fec9b0be246b8808be94f8a9ba7f917e09f3fa2f1a9735a205027bf41aa9cda5', '.github/workflows/friday-operator-ci.yml': '311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94', 'scripts/ci/p3-wake.py': 'a7add3d632396e9edfa25eae0f5a1e6288c15201f2afc55a7b3b5f564b681101', 'scripts/ci/p3-guest.py': '6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb', 'scripts/ci/jcv-p3-ci-runner.service': 'f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e', 'scripts/ci/p3-runner-readback.py': 'ce88ce65fec74cffc2364ae0cc4590bc1b9a7184cc958b3303acb859ee153679', 'podcast/tools/friday-ci-contract.test.mjs': '471df5f447347c482c9593e09490d22e754065640e0cae63bff360b84a274c65'}
for name,digest in PROTECTED.items():
 assert hashlib.sha256(Path(name).read_bytes()).hexdigest()==digest, 'PROTECTED_SOURCE_CHANGED:'+name
changed=subprocess.check_output(['git','diff','--name-only',SEED,'--','.github','scripts','podcast/tools','package.json','package-lock.json','deploy'],text=True).splitlines()
assert set(changed)<={TARGET}, 'PRODUCT_DIFF_OUTSIDE_ALLOWLIST:'+repr(changed)
print(json.dumps({'status':'PASS_EXACT_FIXED_WORKFLOW_STATIC_CONTRACT','workflow_sha256':EXPECTED,'named_files':len(files),'protected_files':len(PROTECTED),'python':sys.version,'product_diff_paths':changed,'scope':'STATIC_ONLY_NOT_YAML_PARSER_OR_HOSTED_OR_NATIVE_PROOF'},sort_keys=True))
```

## Done／拒收／回退

- Done只到單檔source：完整diff只含唯一YAML；exact contract static final exit0／前後SHA相同；每次dev/final原件齊全；七protected source不變；原Pi真覆核另由Root交回。
- final須明列：SOURCE_ONLY／HOSTED_CAPACITY_PENDING；列未執行suite、未建run、未跑native。三個matrix jobs各15min、max-parallel3、fail-fast false，只是source設計，無實際重疊原件不得叫已平行。
- Root接受source後才push具名feature，先查自動run；保一run三job IDs／labels／runner／開始結束及footer，至少兩job實際區間重疊才簽hosted平行。Actions enabled/all已證，但CI_HOSTED_AVAILABLE404、billing usage404，額度未知；本task不解決billing、不改原required route。quota／syntax／hosted unavailable保原，0自動連發。
- supplemental只提早驗源，無法代fullK2／正常producer-consumer／原required4／C14 same-tree／native／手機／formal。fixture合成與imports帶出的其他cases保各層計數，不加總成unique。
- 退件：超write scope、改弱suite、動原4/M1/runner、缺檔skip、吞exit、少raw、超額／final後改版。回退只撤本新YAML，舊source與runtime原件全保。

請現在按已授權單檔contract實作；不問本人、不加模型。碰真正缺依賴就交具名阻點，勿以替代測試自抬綠。

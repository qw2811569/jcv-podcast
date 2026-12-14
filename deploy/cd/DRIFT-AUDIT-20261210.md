# jcv-podcast 正式根漂移盤點（2026-12-10 overlay 部署後）

> **後續進度附註**：下表為 2026-12-10 15:46 唯讀比對當下快照。`JP-33`（`c4f650a3`）已於 `release/p3-drive-flow-v3` 吸收 Category A 的 EP78／12-10 overlay 差異，且 `JP-34`（`dfa5e9a4`）亦已於 `release/p3-drive-flow-v3` 完成 Category B 的 Mac-mini 主機識別與路徑本機化；啟用 CD 前仍須先將該對齊後基準換上正式機 `/Volumes/JCV-Projects/runtime/jcv-podcast`。

---

## 2026-12-10 18:02 複查更新（`JP-33` `c4f650a3` ＋ `JP-34` `dfa5e9a4` 合併後，正式機尚未換版）

- **操作模式**：`READ_ONLY`（`writes 0`），於 2026-12-10 18:02 唯讀比對正式根 `/Volumes/JCV-Projects/runtime/jcv-podcast` 與目前 `release/p3-drive-flow-v3` HEAD（`dfa5e9a44920f8ea9e7a82a48f7a7fd4e8aa2ad0`）。
- **Manifest 狀態**：
  - 正式根 `deploy/vm-runtime-manifest.json` SHA-256：`a7d13436d2c9cb32966d6e0a8753cf078743c0273366805de1beafcfe0087b31`（480 筆）。
  - Release HEAD（`dfa5e9a4`）`deploy/vm-runtime-manifest.json` SHA-256：`1020adf048e126cccaa330e6ae4a1cccde57e1dddc54608db94c20fd445f8f73`（483 筆）。
- **差異總數變化**：僅正式根有 0 檔；僅 release 有 3 檔（下表第四節）；兩邊皆有但內容不同由 27 檔降為 **19 檔**；**480/480 共同檔案的檔案權限（`mode`）比對結果為 0 差異**。
- **已由 `JP-33`／`JP-34` 在 release 端對齊為逐位元組一致（9 檔）**：
  - `deploy/drive-candidate-runtime.production.json`、`podcast/tools/check-market-pack.mjs`、`podcast/tools/check-post-close-witness.mjs`、`podcast/tools/cowork-brief.schema.json`、`podcast/tools/lib/drive-session/readonly-apps-client.py`、`podcast/tools/lib/friday-release-route.mjs`、`podcast/tools/run-cowork-handoff.mjs`、`podcast/tools/run-drive-candidate-delivery.mjs`、`podcast/tools/vendor/cowork-brief-validator.mjs`。
- **尚待 HA 將 `dfa5e9a4` 換上正式機才會消除的 19 檔差異**（多因正式根尚未跟上 `JP-24`/`JP-33`/`JP-34` 新版）：

| 檔案 | 正式根 SHA-256（前 12 碼） | Release `dfa5e9a4` SHA-256（前 12 碼） |
|---|---|---|
| `package.json` | `7eb6f024aedb` | `dd7bb6df434f` |
| `podcast/EPISODE-PLAYBOOK.md` | `776e3408e6be` | `18f2b15e0851` |
| `podcast/cowork-workflow.md` | `69f42f42e193` | `c152318dde80` |
| `podcast/tools/build-cowork-brief.mjs` | `2a3617191f84` | `825bad7024ea` |
| `podcast/tools/collect-candidate-financials.mjs` | `7f5be18c51ea` | `3193464d462e` |
| `podcast/tools/discover-drive-deliveries.py` | `55a8c495da71` | `71c173c80b4a` |
| `podcast/tools/episode-types.json` | `5593041fe7ee` | `2d62315ce7f2` |
| `podcast/tools/lib/drive-session/card-materials.mjs` | `18dec313ea24` | `e8105ce0392f` |
| `podcast/tools/lib/drive-session/formal-reader.py` | `f823c2b60884` | `a4e4f805940b` |
| `podcast/tools/lib/industry-map-recording.mjs` | `87cca18d44ea` | `9982de4ab946` |
| `podcast/tools/lib/market-fetch.mjs` | `1fe348008183` | `de9ca7317337` |
| `podcast/tools/lib/official-vm-transport.mjs` | `aaf723307070` | `067c5d4fc7c0` |
| `podcast/tools/podcast-biaotai-preview.mjs` | `580595965a74` | `1db4f2260928` |
| `podcast/tools/post-close-trigger.sh` | `918fcebe8b7b` | `8c789336b513` |
| `podcast/tools/prepare-cowork-materials.mjs` | `f4cce9dc23a2` | `2a8888839070` |
| `podcast/tools/prepare-industry-map.mjs` | `2dfe3c5ea713` | `cdbf7b224c61` |
| `podcast/tools/run-drive-receive-tick.py` | `fae9adddf09e` | `a3209dd64cc8` |
| `podcast/tools/run-postrecord-transcript.py` | `df3cb4fb19a3` | `edd2014e0d6c` |
| `podcast/tools/scan_biaotai.py` | `0f4e9934315b` | `a4245f62fbd1` |

---

## 2026-12-10 15:46 初次唯讀盤點快照（`1360e605` 基準）

- **操作模式**：`READ_ONLY`（`writes 0`），於 2026-12-10 15:42:13 overlay 安裝完成後（15:46 起）唯讀比對正式根 `/Volumes/JCV-Projects/runtime/jcv-podcast` 與 `release/p3-drive-flow-v3`（HEAD `1360e60513948d37b2913359be3f7f46dec50085`）。
- **正式根狀態**：
  - `deploy/vm-runtime-manifest.json` SHA-256：`a7d13436d2c9cb32966d6e0a8753cf078743c0273366805de1beafcfe0087b31`（480 筆；與磁碟實際 bytes 逐檔比對 0 mismatch）。
  - 正式根 Git `HEAD`：`05e80e06458efb78c07e17915358c9bf1606d606`（detached；工作樹被多個 overlay 與 mac-mini 本機 patch 覆寫，不是任何單一 commit）。
- **Release HEAD 狀態**（`1360e60513948d37b2913359be3f7f46dec50085`）：
  - `deploy/vm-runtime-manifest.json` SHA-256：`d3ee9b417121b73b751cfb4682e0dd447af24660b56c32c33fd7e90fced88afe`（483 筆）。
- **差異總數**：僅正式根有 0 檔；僅 release 有 3 檔；兩邊皆有但內容不同共 **27 檔**。
  *(註：12/10 同場安裝的 `promote-draft.mjs`、`check-cowork-brief.mjs`、`prepare-industry-map-week.mjs` 已與 `release/p3-drive-flow-v3` HEAD 相同，故未列為漂移。)*

---

## CD 開啟前置條件（交給 `jcv-podcast-overlay-absorb.md`）

1. **禁止在吸收完成前開啟自動 CD**：若直接用現有 `release/p3-drive-flow-v3` 覆蓋正式根，會將 Category A 的 EP78 overlay 與 Category B 的 mac-mini 本機化（`Mac-mini` identity、node/codex 路徑）直接洗掉，導致正式排程失敗或退化。
2. **吸收目標**：在 `release/p3-drive-flow-v3` 吸收 Category A 的 EP78 行為修正、讓 Category B 的主機差異改由 `.cd-host-config.json` / `.podcast-local.json` / `deploy/cd/release.py` 注入（而非手改追蹤檔案）、並決定 Category C/D 是否合入正式基準，使正式根逐位元組等於某個乾淨的 `release/p3-drive-flow-v3` commit SHA。
3. **防護機制**：`deploy/cd/release.py` 的 `preflight` 與 `healthcheck` 會在正式根尚未建立 `releases/<sha>` + `current`、或正式根內任一 manifest 碼檔與 `current`／`prev_sha`／pin 不符時拒絕換版（`UNMIGRATED_RUNTIME_ROOT`、`LIVE_SHA_MISMATCH_PREV_SHA`、`LIVE_RUNTIME_DRIFT_DETECTED`）。

---

## 一、Category A：EP78 overlay ＋ 12/10 同場 overlay（9 檔）

| 檔案 | 正式根 SHA-256（前 12 碼） | Release HEAD SHA-256（前 12 碼） | 正式根來源線／差異說明 |
|---|---|---|---|
| `podcast/tools/post-close-trigger.sh` | `918fcebe8b7b` | `d758846cd204` | EP78 `ea74a37d` + 12/10 `#232` JP-30 T86 fallback patch（`PARTIAL_RESEARCH_ONLY` witness/alert）；release 為 `1360e605` |
| `podcast/tools/build-cowork-brief.mjs` | `2a3617191f84` | `91776453d213` | EP78 `b26922d8` + 12/10 `#234` 移植 patch（`provesArithmeticCompatibility` 精確區間證明）；release 為 `9b385555` |
| `podcast/tools/check-market-pack.mjs` | `b3119598a5a3` | `4caeed305987` | `355589a7`（`EP78 兩檔熱修 review-two`）；release 為 `7ced365d`（JP-104） |
| `podcast/tools/check-post-close-witness.mjs` | `30dce5ba9c96` | `cfa443f63335` | `87676705`（`EP78 v3 PARTIAL research-only`）；release 為 `cf4cec03` |
| `podcast/tools/cowork-brief.schema.json` | `315d5f8debc4` | `7ca5f91b27cb` | `87676705`（`EP78 v3 PARTIAL research-only`）；release 為 `7ced365d`（JP-104） |
| `podcast/tools/lib/friday-release-route.mjs` | `74da6cae60c6` | `944055ce2eb3` | `8eb7c576`（`EP78 route-v2` 播出日 23:59:59 前時限）；release 為 `c421969b` |
| `podcast/tools/prepare-cowork-materials.mjs` | `f4cce9dc23a2` | `b59420ed5f05` | `8f247df6`（`EP78 v3` 候選財報具名缺件）；release 為 `cf4cec03` |
| `podcast/tools/run-cowork-handoff.mjs` | `8e875cf4036f` | `0157d64206b2` | `5fbad5ea`（`EP78 v3` PARTIAL 輪交接告警與 `--publish` 排除）；release 為 `027bcdd2` |
| `podcast/tools/vendor/cowork-brief-validator.mjs` | `1f97e6395263` | `624b3f722b33` | `87676705`（對應 EP78 schema）；release 為 `7ced365d` |

---

## 二、Category B：mac-mini 本機化差異（6 檔）

| 檔案 | 正式根 SHA-256（前 12 碼） | Release HEAD SHA-256（前 12 碼） | 正式根來源線／差異說明 |
|---|---|---|---|
| `deploy/drive-candidate-runtime.production.json` | `c0498e2e5e6f` | `cc042aad2397` | 正式根為 `Mac-mini`、`/Volumes/JCV-Projects/runtime/jcv-podcast`、nvm node；release 為 `jcv-dev` Linux（`d447511c`） |
| `podcast/tools/lib/drive-session/formal-reader.py` | `f823c2b60884` | `8a36052b13fb` | 正式根改為 `Mac-mini` `socket.gethostname()` 與 `/Users/chenkuichen/app/...`；release 仍讀 GCP metadata（`208892cf`） |
| `podcast/tools/lib/drive-session/readonly-apps-client.py` | `a11dff22342b` | `dd1095e7960b` | 正式根 `self.argv` 改用 `/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/codex`；release 為 `/home/chenkuichen/.local/bin/codex`（`2a9d84aa`） |
| `podcast/tools/run-drive-candidate-delivery.mjs` | `20310148b668` | `35ac4f1dcf65` | 正式根改為 `Mac-mini` `os.hostname()` check；release 仍讀 GCP metadata（`d447511c`） |
| `podcast/tools/run-drive-receive-tick.py` | `fae9adddf09e` | `d99344d646e0` | 正式根為 `Mac-mini` host check（無 `drive-api-reader.py` / `drive_api_uploader.py`）；release 為 `1c04f567`（JP-24） |
| `podcast/tools/run-postrecord-transcript.py` | `df3cb4fb19a3` | `8314b3e2d7c9` | 正式根 `node` 預設路徑改為 `/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node`；release 為 Linux 路徑（`d561f472`） |

*(註：`deploy/cd/release.py` 已支援透過 `.cd-host-config.json` 覆寫 `deploy/drive-candidate-runtime.production.json` 並重算 manifest/pin；其餘 5 支程式碼的 mac-mini 本機化需在 `overlay-absorb` 中以程式化環境偵測或設定檔吸收進 release。)*

---

## 三、Category C：正式根落後於 `release/p3-drive-flow-v3`（12 檔）

| 檔案 | 正式根 SHA-256（前 12 碼） | Release HEAD SHA-256（前 12 碼） | 正式根來源 → Release 領先提交 |
|---|---|---|---|
| `package.json` | `7eb6f024aedb` | `6d62d5ccc00d` | `eb1db9dd`（JP-109） → `1360e605`（JP-30）／`1c04f567`（JP-24） |
| `podcast/EPISODE-PLAYBOOK.md` | `776e3408e6be` | `18f2b15e0851` | `f8aa2aad`（`data-archive-20261122`） → `1360e605`（JP-30） |
| `podcast/cowork-workflow.md` | `69f42f42e193` | `c152318dde80` | `d5ab45ea`（JP-97） → `4a1aa20b`（JP-67） |
| `podcast/tools/collect-candidate-financials.mjs` | `7f5be18c51ea` | `3193464d462e` | `356851d9` → `1c04f567`（JP-24） |
| `podcast/tools/discover-drive-deliveries.py` | `55a8c495da71` | `71c173c80b4a` | `f8aa2aad` → `1c04f567`（JP-24） |
| `podcast/tools/episode-types.json` | `5593041fe7ee` | `2d62315ce7f2` | `120da3cd`（`jp97-v9-runtime-target`） → `0cecdce0`（Friday flow R4） |
| `podcast/tools/lib/industry-map-recording.mjs` | `87cca18d44ea` | `9982de4ab946` | `356851d9` → `1c04f567`（JP-24） |
| `podcast/tools/lib/market-fetch.mjs` | `1fe348008183` | `de9ca7317337` | `356851d9` → `1c04f567`（JP-24） |
| `podcast/tools/lib/official-vm-transport.mjs` | `aaf723307070` | `067c5d4fc7c0` | `f3c6b36d` → `1c04f567`（JP-24） |
| `podcast/tools/podcast-biaotai-preview.mjs` | `580595965a74` | `1db4f2260928` | `356851d9` → `e05e6a3b`（JP-15 `#222`） |
| `podcast/tools/prepare-industry-map.mjs` | `2dfe3c5ea713` | `cdbf7b224c61` | `356851d9` → `1c04f567`（JP-24） |
| `podcast/tools/scan_biaotai.py` | `0f4e9934315b` | `a4245f62fbd1` | `f8aa2aad` → `e05e6a3b`（JP-15 `#222`） |

---

## 四、Category D：僅存在於 Release Manifest 的新增檔案（3 檔）

| 檔案 | Release HEAD SHA-256（前 12 碼） | 來源提交 |
|---|---|---|
| `podcast/tools/lib/drive-api-reader.py` | `96e0bf6ce9c1` | `1c04f567`（JP-24） |
| `podcast/tools/lib/drive_api_uploader.py` | `c894c7de0724` | `2c9df898`（JP-28）／`881bf133`（JP-29） |
| `podcast/tools/lib/imap-producer-reader.mjs` | `352f0d7b1f6c` | `1c04f567`（JP-24） |

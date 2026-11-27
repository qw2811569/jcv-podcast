# JP-104｜TWSE 法人金額估算差異不再中斷 postclose

L3。2026-11-27 mac-mini 隔離 worktree `.tmp/wt-jp104` 施工。沒有讀寫正式機，沒有部署，沒有寫真集數。

## 1. 結論

- **錯的是估算，不是證交所，也不是 FinMind。** 11/23 BFI82U 原件可信，金額以 BFI 為準。
- 差異欄是 `dealer_proprietary.sell`（自營商自行買賣，賣出）。BFI `13,948,846,743` 元；T86 股數 × MI_INDEX 日 VWAP 估算 `14,096,973,319` 元；差 `148,126,576` 元；容忍 `140,969,733` 元（`max(floor 125,101,508, 1% × 140.97 億)`）。超出約 720 萬元。
- FinMind 沒有參與。`collect-market-pack.mjs`、`check-market-pack.mjs` 只讀證交所／櫃買官方端點；`rg -il finmind` 不含這兩支。
- 修法：TWSE 同一列**只有一欄**超限，而且凍結原件證明是估算口徑差異時，才降級為可機讀警示，金額採 BFI，postclose 往下走。其他情況照舊阻擋。容忍值沒有改。

## 2. 查證（全精度）

資料：官方公開端點，2026-11-27 20:32–20:53 抓。用 repo 的真 collector 跑 `--sessions 2026-11-23 --baseline 2026-11-20`，輸出放 repo 外。正式機 log 的數字與重現一致。

| 項目 | 結果 |
|---|---|
| 交易日 | BFI82U、T86、MI_INDEX、FMTQIK 的 payload date 都是 `20261123` |
| 單位 | BFI 金額為元；T86 為股；MI_INDEX 成交金額為元、成交股數為股 |
| 涵蓋 | 三表官方 notes 都寫「含一般、零股、盤後定價、鉅額，不含拍賣、標購」。T86 `ALLBUT0999` 不含權證；11/23 權證的自營自行賣出只有 38,000 股，約 1.6 萬元，不影響 |
| BFI 自身算術 | 六列都是 buy − sell = net（1 元精度）；合計等於四成員加總；外資自營商不重複計入 |
| T86 涵蓋 | 1,370 檔全部有逐檔行情，未對到 0 股 |
| VWAP 算法 | 每檔 `成交金額 / 成交股數` × 該法人股數，加總後四捨五入；用凍結原件重算的十欄與 collector witness 逐元相同 |
| 價格區間 | 該欄 Σ 股數 × 最低價 = `13,438,356,228`；Σ 股數 × 最高價 = `14,713,242,461`；BFI 在區間內 |

原因：11/23 加權指數漲 778.6 點，台達電日內 864–990 元、台積電 1,970–2,050 元。自營商實際賣出價低於全日均價，所以按 VWAP 換算的 T86 金額偏高。BFI 是逐筆成交金額，不是估算。

## 3. 樣本依據（可重跑）

指令：`node podcast/tools/study-twse-flow-estimate-basis.mjs --end 2026-11-26 --days 60 --cache-dir <repo 外> --out <json>`。精簡結果在 `docs/reviews/jp104-twse-flow-estimate-study-20260828-20261126.json`；完整輸出 SHA256 為 `cdc4f6be…64ad49`，未入庫。

- 樣本是 2026-08-28～11-26，60 個交易日；5 個休市日因 BFI 無資料而略過。
- 現行容忍下只有 1 天、1 欄超限，就是 11/23 的 `dealer_proprietary.sell`。新規則會降級這一天，不再阻擋；沒有多欄超限的日子。
- 非自營避險欄共 360 筆非零觀測，BFI **全部**落在價格區間內。
- 自營避險有 96／120 筆落在區間外。原因是 BFI 含權證，T86 `ALLBUT0999` 不含。11/26 避險賣出 BFI 比估算多 7.64 億，用 T86 `ALL` 補回權證約 7.33 億。所以避險欄若超限，區間判定會失敗並照舊阻擋，不會被放行。
- 容忍檔沒有改。它是 2026-07 校準的，已超過「每季重校」的期限；重校另案處理，見第 8 節。

## 4. 新規則（`check-market-pack.mjs` ＋ `lib/twse-flow-estimate-basis.mjs`）

只有下列條件**全部**成立才降級；否則維持原本的 `DATA_CONFLICT`，並在 notes 列出未成立的條件：

1. 市場是 TWSE，`flow_primary` 是 `TWSE BFI82U`，`flow_cross` 方法是 `detail_shares_x_daily_security_vwap`，而且有凍結的 T86 與 MI_INDEX 輸入。
2. 同一列只有這一欄超限。兩欄以上同時超限，視為廣泛異常。
3. BFI 原件 `stat=OK`、日期正確；六個單位各一列；每列 buy − sell = net；合計等於四成員加總；原件值等於 pack 採用值。
4. T86 與 MI_INDEX 原件 `stat=OK`，日期等於該列日期。
5. 用凍結原件重算的估算值等於 witness（±1 元）。
6. 該欄沒有找不到行情的股數，也沒有缺最高／最低價的股數。
7. BFI 落在 Σ 股數 × 當日最低～最高價的區間內。

不動的阻擋：契約與 schema、日期覆蓋、廣度、金額 identity、指數雙源（硬衝突）、raw 缺件或雜湊不符、published 全 0、TPEx 分支、人工裁決路徑。缺資料不當 0：凍結的 T86 不見時是 exit 1 `FAIL`。

輸出：

- stdout 印 `TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE …` 與 `PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING warnings=N`。
- `--audit-out <json>` 寫 `market-pack-check-audit/v1`，內容包含 `status`、`twse_flow_dual_source_consistent`、每項警示的日期、actor×leg、兩值、差額、容忍、floor、採用來源與值、理由、raw SHA、重算值、區間及校準窗。
- exit code 不變：0 放行，1 契約錯，2 衝突。

## 5. postclose／late-start 消費端

- `collect-editorial-intake.mjs` 以 `--audit-out` 跑 checker，並核對 audit 的 pack SHA 與狀態。
- 沒有警示時刪掉 audit，receipt 與以前逐欄相同。測試另有斷言。
- 有警示時：
  - receipt 標籤加 `_WITH_TWSE_FLOW_ESTIMATE_WARNING`，例如 `REVIEW_REQUIRED_LAYERED_AS_OF_WITH_TWSE_FLOW_ESTIMATE_WARNING`；
  - receipt 加 `twse_flow_dual_source_consistent:false`、`flow_estimate_warnings` 摘要與 `check_audit`（同目錄的 immutable 原件與 SHA）；
  - postclose 的 `required_rechecks` 加一行 `TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE：… 稿與卡不得稱法人數字雙源一致。`
- `check-editorial-intake.mjs` 會擋下列情況：標籤、receipt 摘要、audit 原件、recheck 不一致；把 dual-source 改成 true；改採用值；拿掉 audit 或 recheck。`build-cowork-brief` 的 intake 前置就是這個 checker PASS（`build-cowork-brief.mjs` `resolveEditorialIntake`）。

## 6. 測試證據（本機 Node v24.13.1）

| 指令 | 結果 |
|---|---|
| release 基線 checker（blob `e53d5fb2`）＋ collector 重現 pack（SHA `5c352707…432f621a`） | exit 2，`dealer_proprietary.sell：BFI 139.49 億 vs T86 VWAP 140.97 億，差 1.48 億 > 該 actor×leg 容忍 1.41 億`（舊 STOP 重現） |
| 新 checker 跑同一份 pack，加 `--audit-out` | exit 0，`PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING`，audit SHA `18000bd1…8022cd` |
| `node --test podcast/tools/check-market-pack-twse-flow-estimate.test.mjs` | 14/14：舊 STOP、新版採 BFI、recording profile、正常一致、BFI 落在區間外、BFI stat 錯、T86 日期錯、涵蓋不完整、T86 原件缺（exit 1）、兩欄超限、指數硬衝突、其他可裁決衝突、TPEx 照舊、witness 換口徑 |
| `node --test podcast/tools/jp104-postclose-twse-flow-warning.test.mjs` | 3/3：真 `collect-editorial-intake` postclose，只把官方抓取 stub 掉。舊 witness 停在 checker、不寫 delta；新版寫出 delta／receipt／audit／recheck，preclose 與 postclose 的 `checkEditorialIntake` 都是 PASS，竄改六種情況都被擋；正常 pack 的 receipt 不變 |
| `node --test collect-editorial-intake / check-editorial-intake / recording-market-pack` | 52/52 |
| `node --test ci-workflow-shape dependency-contract gate-inventory post-close-trigger check-recording-ready wednesday-market-projection run-slot ep-deliverables.check-all ep-deliverables.release-preflight prepare-industry-map-week r059-delivery-card-integration build-cowork-brief` | 551/551 |
| `python3 deploy/check-runtime-closure.py`、`python3 podcast/tools/runtime-manifest.test.py` | PASS、4/4（manifest-only 隔離安裝會跑各 lane 的 verify-only） |
| `python3 -m unittest discover -s scripts/ci -p 'test_*.py'`、`check-node-runtime-callsites` | PASS |
| `npm run -s test:ci`（mac-mini） | 893/927；34 個失敗全在 `lane-health-watch.test.mjs`、`runtime-health-integration.test.mjs`，錯誤是 `LANE_HEALTH_LOCK_FAILED`。原因是 macOS 沒有 `/usr/bin/flock`，與本票無關，這兩檔也不依賴本票任何檔案。Linux CI 為準 |

CI：fast job 新增 step `JP-104 TWSE flow estimate warning and postclose intake regressions`，`ci-workflow-shape` 已把它列為必跑。沒有改 `package.json`，因為它在 runtime manifest 內。

## 7. 受影響檔案

- runtime（manifest 已更新 4 個 SHA，並新增 1 檔；閉包 PASS）：
  - `podcast/tools/check-market-pack.mjs`
  - `podcast/tools/lib/twse-flow-estimate-basis.mjs`（新增）
  - `podcast/tools/collect-editorial-intake.mjs`
  - `podcast/tools/check-editorial-intake.mjs`
  - `podcast/tools/lib/editorial-intake.mjs`
- 開發與測試：
  - `podcast/tools/study-twse-flow-estimate-basis.mjs`（樣本研究，不進 runtime）
  - 兩支新測試、`testlib/jp104-twse-flow-fixture.mjs`、`fixtures/jp104-twse-20261123/`（約 130 KB，含 `SOURCE.md`）
  - `collect-editorial-intake.test.mjs`
  - `.github/workflows/podcast-ci.yml`、`ci-workflow-shape.test.mjs`
  - `previous-friday-inventory.json`：3 個新模組列入 `no_registry_fields`（不讀 registry、不找上一個週五）
  - 本文件與樣本 JSON

## 8. 已知限制與後續

- 週三 canonical `market-pack.json` 走 `post-close-trigger.sh` 直接呼叫 checker。這條路不帶 `--audit-out`，警示只留在 post-close log。重跑 checker 加 `--audit-out` 可以重得 audit。shell 沒改，是為了不擴大 scope。目前沒有消費端在稿或卡上宣稱「雙源一致」（`rg` 結果），若要持久化，另開窄票。
- 容忍檔已逾季度重校期限。本票不改，建議另開窄票，以第 3 節工具和既有 `calibrate-flow-tolerance.mjs` 重校，並由 Codex 審查。
- 本票只處理 TWSE。TPEx 仍是「第二源已凍結、容忍待專用校準」的原狀態。
- EP76 不重跑，也不補寫正式 witness／brief；那要另行授權。這個修正對下一次 postclose 生效。EP77 的週窗是 11/30–12/02，不含 11/23。

## 9. 回退

- 程式：revert 本 PR 的 squash commit，回到 release 基線 checker。行為會恢復為單欄超限也 `DATA_CONFLICT` 阻擋，不影響資料。
- 正式機：用 prod-controller 的 `rollback`／`restore` 回到部署前 backup，見第 10 節。新欄位只出現在新產的 editorial intake receipt；舊 checker 不讀這些欄位，所以不需要遷移資料。

## 10. 給 Home Assistant 的部署草稿（**草稿，不是可執行請求**；正式交接由助理另寫到 prod-requests）

- **BASE**：不要沿用舊 BASE。部署當下由 HA 唯讀讀回正式 `~/.config/jcv-podcast/release.json` 的 `release_sha`／`manifest_sha256`，以及 v9 state 的 `status`。只有 v9 已是 `DEPLOYED_VERIFIED`（預期 `120da3cd7ae0771099fe41a37d108ab40c14403a`／`9914ccf3…3665`）且沒有其他作業時，才以它為 BASE；不符就停。
- **TARGET**：本 PR 合併後 release 分支的 squash SHA，以及該 SHA 的 `deploy/vm-runtime-manifest.json` SHA。由助理在合併、CI 全綠後填入，並用 `deploy/prod-controller/build_package.py` 從 Git 產封包與 `PACKAGE-SHA256SUMS`。
- **安靜窗**（依 repo timer，部署前以實機 `systemctl --user list-timers` 再確認窗內沒有任何 NEXT）：
  - 首選 11/30（一）10:00–10:30；備援 12/01（二）10:00–10:30。
  - 必須在 12/01（二）17:30 tuesday-scorecard、18:30 postclose 之前完成。
  - 避開週三、週五 15:00–19:30 drive-feed 時窗，也避開週六 00:05–01:35 mainline-deadline。
- **前核對**：
  - HEAD、release、manifest 與 BASE 相符；6 支正式 timer active，NEXT 記錄下來。
  - 沒有 active／activating 的 `jcv-podcast*` service；沒有 production tick lock。
  - `run-temporary-vm-lane.mjs --mode production-vm --verify-only postclose` 為 `ok:true`。
- **流程**：`preflight → backup → quiesce → observe → install → verify → resume`，每步看到預期狀態才做下一步。只換 manifest 內的檔案，不新增或改 unit／timer。
- **後核對**：
  - `status` 為 `DEPLOYED_VERIFIED`；manifest SHA 等於 TARGET。
  - 正式機上 5 個 runtime 檔的 SHA 等於 TARGET manifest。
  - timer 數量、NEXT 與部署前相同；`--verify-only postclose` 為 `ok:true`。
  - 在正式機上用**隔離暫存目錄**，以 repo fixture 跑 `node podcast/tools/check-market-pack.mjs --pack <fixture> --audit-out <tmp>`，預期 `PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING`。不寫 `podcast/ep*`、`data/`。
- **驗收**：下一次真 postclose（12/01 18:30 或 12/02 15:01 起）的 log 與收據，由助理唯讀確認。
  - 有單欄估算差異時，預期是 `PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING`，postclose 不停。
  - 沒有差異時，與以前相同。
  - 測試綠不代表正式上線。
- **回退**：install／verify／resume 任一步不符，照 controller 規則跑 `rollback`／`restore`，回到 backup，並讀回 BASE SHA；不重送、不清 lock。

## 11. 續做紀錄（短）

- 2026-11-27：在 worktree `.tmp/wt-jp104`、分支 `task/jp104-twse-flow-crosscheck` 完成查證、修正、測試、manifest 與本文件。
- 待辦：
  - PR → Codex 唯讀審查（L3）→ 同 head CI 全綠 → 助理合併。
  - 助理把第 10 節改寫成 prod-requests 正式請求，填入 TARGET。
  - 另開窄票：容忍重校；週三 canonical 路徑持久化 audit。

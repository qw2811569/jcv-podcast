# JP-104｜TWSE 法人金額估算差異不再中斷 postclose

L3。2026-11-27 mac-mini 隔離 worktree `.tmp/wt-jp104` 施工；2026-11-29 第 2 輪修首審 4 major＋1 minor（`/Volumes/JCV-Projects/tools/briefs/jcv-podcast-JP-104-review-r1.log`）。沒有讀寫正式機，沒有部署，沒有寫真集數，沒有讀秘密。

## 1. 結論

- **金額以 BFI 為準，FinMind 沒參與。** 11/23 BFI82U 原件的日期、市場、欄位與算術都成立，所以採 BFI。T86 股數 × 日 VWAP 是估算；兩源差異與估算口徑一致，但**差異原因未經證實**（見第 2 節證據界線）。
- 差異欄是 `dealer_proprietary.sell`（自營商自行買賣，賣出）。BFI `13,948,846,743` 元；T86 股數 × MI_INDEX 日 VWAP 估算 `14,096,973,319` 元；差 `148,126,576` 元；容忍 `140,969,733` 元（`max(floor 125,101,508, 1% × 140.97 億)`）。超出約 720 萬元。
- FinMind 沒有參與。`collect-market-pack.mjs`、`check-market-pack.mjs` 只讀證交所／櫃買官方端點；`rg -il finmind` 不含這兩支。
- 修法：TWSE 同一列**由凍結原件重算十欄後只有一欄**超限，且 BFI 落在 T86 股數×當日高低價區間時，才降級為可機讀警示，金額採 BFI，postclose 往下走。其他情況照舊阻擋。容忍值沒有改。

## 2. 查證（全精度）

資料：官方公開端點，2026-11-27 20:32–20:53 抓。用 repo 的真 collector 跑 `--sessions 2026-11-23 --baseline 2026-11-20`，輸出放 repo 外。正式機 log 的數字與重現一致。

| 項目 | 結果 |
|---|---|
| 交易日 | BFI82U、T86、MI_INDEX、FMTQIK 的 payload date 都是 `20261123` |
| 單位 | BFI 金額為元；T86 為股；MI_INDEX 成交金額為元、成交股數為股 |
| 涵蓋 | BFI82U 與 MI_INDEX 的官方 notes 寫「含一般、零股、盤後定價、鉅額，不含拍賣、標購」。T86 以 `ALLBUT0999` 抓，不含權證；11/23 權證的自營自行賣出只有 38,000 股，約 1.6 萬元。T86 逐檔清單是否與 BFI 加總母體完全相同，官方沒有逐檔公布，本票不宣稱已證明 |
| BFI 自身算術 | 六列都是 buy − sell = net（1 元精度）；合計等於四成員加總；外資自營商不重複計入 |
| T86 涵蓋 | 1,370 檔全部有逐檔行情，未對到 0 股 |
| VWAP 算法 | 每檔 `成交金額 / 成交股數` × 該法人股數，加總後四捨五入；用凍結原件重算的十欄與 collector witness 逐元相同 |
| 價格區間 | 該欄 Σ 股數 × 最低價 = `13,438,356,228`；Σ 股數 × 最高價 = `14,713,242,461`；BFI 在區間內 |

**證據界線（首審 minor）。** 價格區間是必要條件：BFI 落在區間內，只證明 BFI 金額與 T86 股數在算術上相容；落在區間外才確定兩源對不上。區間**不能**還原自營商逐筆成交價，也**不能**單靠區間排除 `ALLBUT0999` 與 BFI 的標的涵蓋差異。

可能的解釋（未證實）：11/23 加權指數漲 778.6 點，台達電日內 864–990 元、台積電 1,970–2,050 元；若自營商實際賣出價低於全日均價，按 VWAP 換算的 T86 金額就會偏高。BFI 是逐筆成交金額，不是估算；這是採 BFI 的理由，不是差異原因的證明。

## 3. 樣本依據（可重跑）

指令：`node podcast/tools/study-twse-flow-estimate-basis.mjs --end 2026-11-26 --days 60 --cache-dir <repo 外> --out <json>`。精簡結果在 `docs/reviews/jp104-twse-flow-estimate-study-20260828-20261126.json`；完整輸出 SHA256 為 `cdc4f6be…64ad49`，未入庫。

- 樣本是 2026-08-28～11-26，60 個交易日；5 個休市日因 BFI 無資料而略過。
- 現行容忍下只有 1 天、1 欄超限，就是 11/23 的 `dealer_proprietary.sell`。新規則會降級這一天，不再阻擋；沒有多欄超限的日子。
- 非自營避險欄共 360 筆非零觀測，BFI **全部**落在價格區間內。
- 自營避險有 96／120 筆落在區間外。可能與權證涵蓋有關：BFI 含權證，T86 `ALLBUT0999` 不含；11/26 避險賣出 BFI 比估算多 7.64 億，用 T86 `ALL` 補回權證約 7.33 億。這也說明涵蓋差異真的存在，區間相容不能代替涵蓋證明。避險欄若超限，區間判定會失敗並照舊阻擋。
- 容忍檔沒有改。它是 2026-07 校準的，已超過「每季重校」的期限；重校另案處理，見第 8 節。

## 4. 新規則（`check-market-pack.mjs` ＋ `lib/twse-flow-estimate-basis.mjs` `classifyTwseFlowEstimateRow`）

checker 先照舊算出超限欄。TWSE 列剛好一欄超限時，才把整列交給 `classifyTwseFlowEstimateRow`。它不信任 checker 的超限清單，也不信任 witness 子集合（首審 major 1）。下列條件**全部**成立才降級；否則維持原本的 `DATA_CONFLICT`，並在 notes 列出未成立的條件：

1. 市場是 TWSE，`flow_primary` 是 `TWSE BFI82U`，`flow_cross` 方法是 `detail_shares_x_daily_security_vwap`，而且有凍結的 T86 與 MI_INDEX 輸入。
2. witness 恰好是十個 actor×leg，沒有缺欄或未知欄。
3. BFI 原件 `stat=OK`、日期正確；六個單位各一列；每列 buy − sell = net；合計等於四成員加總；pack row 十欄都等於原件值。
4. T86 與 MI_INDEX 原件 `stat=OK`，日期等於該列日期。
5. 從凍結原件重算全部十欄：每欄與 witness 差 ≤ 1 元；沒有找不到行情的股數；T86 股數格沒有缺值、非整數或負數（不再 `?? 0` 吞掉）；十欄都有校準 floor。
6. 用原件值與重算估算重新判定，必須剛好一欄超限，而且與 checker 判到的是同一欄。
7. 該欄沒有缺最高／最低價的股數，BFI 落在 Σ 股數 × 當日最低～最高價的區間內。

不動的阻擋：契約與 schema、日期覆蓋、廣度、金額 identity、指數雙源（硬衝突）、raw 缺件或雜湊不符、published 全 0、TPEx 分支、人工裁決路徑。缺資料不當 0：凍結的 T86 不見時是 exit 1 `FAIL`。

輸出：

- stdout 印 `TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE …` 與 `PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING warnings=N`。
- `--audit-out <json>` 寫 `market-pack-check-audit/v1`：`status`、`twse_flow_dual_source_consistent`、每項警示的日期、actor×leg、兩值、差額、容忍、floor、採用來源與值、理由、raw SHA、重算值、區間、`full_row_recompute`（十欄、重算後超限欄、witness 最大差、缺值格數、未對到股數）及校準窗。
- 理由文字寫「兩源算術相容、差異與估算口徑一致；區間無法還原逐筆成交價，也不能排除 `ALLBUT0999` 涵蓋差異，差異原因未經證實」。
- 同一份 pack 另有合法人工裁決時，總狀態是 `PASS_ADJUDICATED`，警示照樣寫在 audit（首審 major 3）。
- exit code 不變：0 放行，1 契約錯，2 衝突。

## 5. 消費端：警示與 audit 綁進實際交付（首審 major 2、3）

週五 postclose／late-start：

- `collect-editorial-intake.mjs` 以 `--audit-out` 跑 checker，並核對 audit 的 pack SHA 與狀態。沒有警示時刪掉 audit，receipt 與以前逐欄相同。
- 有警示時：receipt 標籤加 `_WITH_TWSE_FLOW_ESTIMATE_WARNING`；receipt 加 `twse_flow_dual_source_consistent:false`、`flow_estimate_warnings` 摘要與 `check_audit`（同目錄 immutable 原件與 SHA）；postclose 的 `required_rechecks` 加一行警示。
- `check-editorial-intake.mjs` 擋：標籤、receipt 摘要、audit 原件、recheck 不一致；dual-source 改成 true；改採用值；拿掉 audit 或 recheck。audit 狀態接受 `PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING` 或 `PASS_ADJUDICATED`；後者必須有裁決人與被裁決的衝突，不能拿來換標籤。
- `build-cowork-brief.mjs` `resolveEditorialIntake`：receipt 帶 `check_audit` 時，核同 prefix、canonical path、SHA，列成 `required_inputs` 的 `<role>_check_audit`。brief 另帶 `market_check_warnings`，`guardrails.source_policy` 加一行「採 BFI、差異原因未經證實、不得稱雙源一致」。沒有警示時 brief 不加欄位、不加 guardrail。
- Drive formal reader 對 brief `required_inputs` 走核心收件並綁 SHA，所以 audit 不再是可被容量擠掉的補充件。測試用原封 `formal-reader.py`（只換 ROOT 與 metadata）證明 audit 以 SHA 收進封包，改 bytes 就 `SOURCE_REFERENCE_BINDING_MISMATCH`。

週三 canonical market pack（R059 市場投影）：

- `lib/wednesday-market-projection.mjs` 跑 checker 時加 `--audit-out`（寫到 repo 外暫存、讀完即刪），核 pack SHA、`passed`、警示狀態。
- 有警示時，投影加 `market_check{twse_flow_dual_source_consistent:false, flow_estimate_warnings[…含 market_pack 指紋與 check_status]}`；brief 帶整份投影，guardrail 同上。沒有警示時投影 bytes 不變，既有已綁 brief 不會漂移。
- 已綁投影後若警示消失或改變，視為投影漂移並 BLOCK。audit 與 pack 不符、`passed:false`、狀態與警示矛盾都 BLOCK。
- `cowork-brief.schema.json` 加兩個 optional 欄位（`market_check_warnings`、投影的 `market_check`），並重產 `vendor/cowork-brief-validator.mjs`（`check-vendored-validator --check` PASS）。

## 6. 測試證據（本機 Node v24.13.1，head 見 PR）

| 指令 | 結果 |
|---|---|
| v9 `120da3cd` 旁建 BASE（`git archive`）跑 11/23 fixture pack（SHA `ae77bd83…52fb1f`，recording profile） | exit 2，`dealer_proprietary.sell：BFI 139.49 億 vs T86 VWAP 140.97 億，差 1.48 億 > 該 actor×leg 容忍 1.41 億`（舊 STOP 重現） |
| 同一份 pack 跑 Mac 窄包 TARGET（第 10 節） | exit 0，`PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING warnings=1`，採 BFI `13948846743` |
| `check-market-pack-twse-flow-estimate.test.mjs` | 20/20。第 1 輪 14 項，加：兩欄超限但第二欄從 witness 拿掉、witness 缺未超限欄、witness 另一欄被改成等於 BFI、T86 未超限欄空白股數格、十欄重算證據、人工裁決＋警示並存 |
| `jp104-postclose-twse-flow-warning.test.mjs` | 5/5。加：人工裁決＋警示走真 postclose，intake gate PASS、偽造 `PASS_ADJUDICATED` 被擋；警示 audit 綁進 brief（required_input、guardrail、`market_check_warnings`）並由原封 formal reader 以 SHA 收件、改 bytes 擋 |
| `jp104-wednesday-projection-warning.test.mjs`（新） | 3/3。正常投影無 `market_check`；警示帶進投影與 brief guardrail、符合 brief schema、警示消失即漂移；四種 audit 矛盾 BLOCK |
| 上列＋`wednesday-market-projection`、`recording-market-pack`、`collect-editorial-intake`、`check-editorial-intake`、`ci-workflow-shape` | 118/118 |
| `build-cowork-brief`、`check-cowork-brief`、`check-vendored-validator`、`r059-delivery-card-integration`、`check-cowork-staged`、`lib/previous-friday` | 全過。同批另跑的 `run-podcast-author-job.test.mjs` 失敗 24 項，全是 `AUTHOR_RESUME_WORKER_LOCK_UNSUPPORTED_PLATFORM`（macOS 不支援，與本票無關）；`wednesday-sector-board.test.mjs`「R059 完整 recording fixture READY…」1 項在第 1 輪 head `7f056058` 未改檔時本機同樣失敗，Linux CI 為準 |
| `python3 deploy/check-runtime-closure.py`、`python3 podcast/tools/runtime-manifest.test.py` | PASS、4/4 |
| Mac 窄包 TARGET 旁建內跑 JP-104 三支測試＋v9 既有 `wednesday-market-projection`、`recording-market-pack`、`collect-editorial-intake`、`check-editorial-intake`、`build-cowork-brief`、`check-cowork-brief`、`check-vendored-validator` | 314/314 |
| Mac 窄包 BASE 與 TARGET 各跑 `check-runtime-closure.py` | 兩邊 missing／unresolved 0、hash mismatch 0；unshipped 同為 7 個 `git archive` 帶出的 EP58 檔，TARGET 無新增項 |

CI：fast job step `JP-104 TWSE flow estimate warning and postclose intake regressions` 加入 `jp104-wednesday-projection-warning.test.mjs` 與 `wednesday-market-projection.test.mjs`；`ci-workflow-shape` 已列為必跑。

## 7. 受影響檔案

- runtime（manifest 相對 release 基線更新 9 個 SHA，新增 1 檔；閉包 PASS）：
  - `podcast/tools/check-market-pack.mjs`
  - `podcast/tools/lib/twse-flow-estimate-basis.mjs`（新增）
  - `podcast/tools/collect-editorial-intake.mjs`
  - `podcast/tools/check-editorial-intake.mjs`
  - `podcast/tools/lib/editorial-intake.mjs`
  - `podcast/tools/build-cowork-brief.mjs`（第 2 輪）
  - `podcast/tools/check-cowork-brief.mjs`（第 2 輪）
  - `podcast/tools/cowork-brief.schema.json`、`podcast/tools/vendor/cowork-brief-validator.mjs`（第 2 輪）
  - `podcast/tools/lib/wednesday-market-projection.mjs`（第 2 輪）
- 開發與測試：`study-twse-flow-estimate-basis.mjs`（不進 runtime）、三支測試、`testlib/jp104-twse-flow-fixture.mjs`、`fixtures/jp104-twse-20261123/`、`collect-editorial-intake.test.mjs`、`.github/workflows/podcast-ci.yml`、`ci-workflow-shape.test.mjs`、`previous-friday-inventory.json`、本文件與樣本 JSON。
- `formal-reader.py` 未改；它本來就把 brief `required_inputs` 當核心收件。

## 8. 已知限制與後續

- `post-close-trigger.sh` 直接呼叫 checker 的 log 仍不帶 audit；週三實際交付改由 R059 投影重跑 checker 取得 audit（第 5 節）。
- 容忍檔已逾季度重校期限。本票不改，建議另開窄票，以第 3 節工具和既有 `calibrate-flow-tolerance.mjs` 重校，並由 Codex 審查。
- 本票只處理 TWSE。TPEx 仍是「第二源已凍結、容忍待專用校準」的原狀態。
- EP76 不重跑，也不補寫正式 witness／brief；那要另行授權。EP77 的週窗是 11/30–12/02，不含 11/23。

## 9. 回退

- 程式：revert 本 PR 的 squash commit。單欄超限恢復 `DATA_CONFLICT` 阻擋；不影響資料。
- 正式（Mac mini）：見第 10 節「停用與復原」。舊 v9 程式不讀新欄位；已產出的警示 receipt、audit、brief 留在原處，不刪、不改。

## 10. Mac mini 窄包差異與停用復原（**草稿，不是可執行請求**；正式交接由助理另寫到 prod-requests）

不沿用舊 GCP 安裝卡、`deploy/prod-controller`／`build_package.py`／systemd 流程。對象是 11/29 20:58 上線的 Mac mini v9：Git 原件 `120da3cd7ae0771099fe41a37d108ab40c14403a`，v9 manifest `9914ccf31bfeb255fbc5e2d9f24411b2db1e68f0c0e15a255f2adfbd0adc3665`，本地 manifest `519dff39…`（HA 回執）。

**為何不能整包換 release head。** release 分支與 v9 在 `b3ae4701` 分岔。整包換會連帶把 v9 凍結的 `podcast/tools/episode-types.json`、`podcast/cowork-workflow.md` 換回 release 版，並帶入 `deploy/prod-controller/*`、`AGENTS.md`／`CLAUDE.md`、JP-106 `deploy/legacy-exclusion/*`（首審 major 4）。窄包只放 JP-104 的 runtime 檔。

**窄包內容（相對 v9 `120da3cd`）。** 下列 10 檔在 v9 與 JP-104 施工基線 `87267dc7` 逐位相同（新增檔兩邊都沒有），所以 TARGET 就是 reviewed head 的同路徑 bytes，沒有三方合併：

| 路徑 | v9 BASE sha256 | TARGET sha256 |
|---|---|---|
| `podcast/tools/build-cowork-brief.mjs` | `391e2595cf2bb666ccc40296a38928483094916ec669cf7c16beae4da35268a0` | `d26060a0c4f6291b724890f93d47dc759a2d6b63eb730ed19739a6b548f4de7d` |
| `podcast/tools/check-cowork-brief.mjs` | `67f579443a0559131ca9b548b6ade0722654882d6aafc2e19cdc3b4ca923ef28` | `9df65937e5edd11efb1cc884151b39cfdfc6c1e57ad1b732e6320ab9736c2909` |
| `podcast/tools/check-editorial-intake.mjs` | `3c63b1cf73cf28d7d76b74b00b82a4e9a80ce03e2db6ce06e9757751f978d180` | `0b2202c533ec9d97c3bc8d47b569c2890e3ea0ce00c10e4cb17da953df75cefd` |
| `podcast/tools/check-market-pack.mjs` | `1d0b5d1d56ea466fc44dd0185111cfbaf11cfe29ead019fff0ad059fdc2fed76` | `b173700d8abc0b5c62b2bfffe169c27cb1f615060e53be35ca7494e16548829f` |
| `podcast/tools/collect-editorial-intake.mjs` | `a2fecad6d7b3a9decadc97de23f31e73c23fe428c8f440162dc92a7db3127044` | `33e4edb2687be8f60ae8ea4a4aa0c674a65eb1a13a707ee66a71423a7b88b27d` |
| `podcast/tools/cowork-brief.schema.json` | `dfedfd8c13534115b338cc5b3a9a76e2758d492873af53a889a670ecb2c301e9` | `7ca5f91b27cb92033924ebd37ffb44032c7e00526f3e42365c99953c230f4660` |
| `podcast/tools/lib/editorial-intake.mjs` | `fde7ef102d248015102be34afe14fcef1d9ce43f2fb3c972c4c0638657cff1ad` | `eb14b41d6cb94b2133e09167962f4e434871a935f6560d838c5f562deee1e64a` |
| `podcast/tools/lib/twse-flow-estimate-basis.mjs` | （不存在，新增） | `3de01a75ba6154f418c231bcebefbcb2dc6f34f07baf7459c7a60541a0258cbe` |
| `podcast/tools/lib/wednesday-market-projection.mjs` | `78cceb91ec6a058fe8c5eb7f44135e0df17113b5be8ba2cbae674a4ec229bfc9` | `2f42a38f03923d19299793eebd7e290824360e720f4301fff8a87f8e0bf01dd0` |
| `podcast/tools/vendor/cowork-brief-validator.mjs` | `ccb8c23702a93e2ed2c377073e81bd3b4c93e6eebec4775246b7ec13104ee95b` | `624b3f722b33e45e5824efd565e020a15ba06439d2609802b71267c08ee072e5` |

- v9 manifest 套同一組 10 條 entry 差異（9 條換 SHA、1 條新增）後為 `a85eba20d5233a4c719fdd3c2bd099d4cb7af6cb5ea0a383e06c92da300d1bff`。本地 manifest `519dff39…` 由 HA 套同一組 10 條差異重算，再重釘 `mac-pins.env`。
- 10 檔都在 formal 閉包內，都不在 Drive feed 閉包內；Drive 所用 pin 不變。窄包不帶任何 unit／launchd plist／設定檔。
- 重現：`git archive 120da3cd` 解到 repo 外 → 以 `git show <reviewed head>:<path>` 覆蓋上表 10 檔 → 依上表改 manifest → 比 SHA。本輪在 `~/.cache/jp104mac`（repo 外）旁建，結果見第 6 節；驗完已刪。
- 審查後 head 若再變，上表 TARGET 必須以新 head 重算；表內 SHA 與 head 不符就不得使用。

**操作（交 HA，空窗執行）。**

1. **先決**：PR 同 head 審查 0 blocker／0 major、CI 全綠、已合併。助理以 squash 後 SHA 重算上表並寫入 prod-requests。
2. **唯讀核對 BASE**：Mac `~/app/jcv-podcast` 9 個既有檔的 sha256 必須等於上表 BASE 欄，`lib/twse-flow-estimate-basis.mjs` 必須不存在，本地 manifest 必須是 `519dff39…`。任一不符（例如 Mac 本地調整過其中一檔）就停，回報差異，不合併、不覆寫。
3. **旁建驗證**：在 repo 外副本套窄包，跑第 6 節 Mac 旁建那兩列（11/23 fixture 舊版 exit 2、新版 exit 0；JP-104 測試）。不連外、不寫 `podcast/ep*`、`data/`。
4. **時窗**：避開 12/1（二）18:30 postclose、20:00 recording-preflight，週三／週五 15:00–19:30 drive-feed，12/2（三）13:35 drive-receive。release 每 5 分鐘一次，所以要停六個 label。候選是 11/30（一）或 12/1（二）白天，實際以 `launchctl` 讀到的下次觸發時間為準。**12/1 12:00 前未合併或窗口不足，就不換**，讓 v9 照常跑 12/1 18:30 首輪，保留收據；不在時槽中換版、不放寬 gate。
5. **換檔**：停六個 `local.jcv.podcast.*` label，確認在途與子程序歸零 → 備份 9 個 BASE 檔、本地 manifest、`mac-pins.env`（`0600`）→ 放入 10 檔與新本地 manifest，重釘 pin → 核 10 檔 SHA 等於 TARGET、manifest 與 pin 一致 → 跑五條 node lane gate（與 v9 上線時相同）→ 恢復六個 label。
6. **驗收**：10 檔 SHA、本地 manifest、pin、六個 label 狀態與下次觸發時間；下一次自然 postclose 的 log／收據（有單欄估算差異時應見 `PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING`，沒有時與 v9 相同）。不手跑正式 lane、不造正式資料。測試綠不代表正式上線。

**停用與復原（本輪已在 repo 外演練）。**

- 停用＝把程式換回 v9：停六個 label → 9 檔還原備份、刪 `lib/twse-flow-estimate-basis.mjs`、還原本地 manifest 與 `mac-pins.env` → 核 manifest 回到 BASE（旁建演練讀回 v9 manifest `9914ccf3…3665`，runtime 檔與 BASE 逐位相同）→ 恢復六個 label。
- 沒有功能開關可單獨關掉降級；要停只能換回 v9 bytes。
- 換回後的行為：再遇到單欄估算差異，postclose 會像 11/23 一樣 `DATA_CONFLICT` 停下。
- 換版期間若已產出帶警示的 receipt／audit／brief：留在原處，不刪、不改、不重跑。v9 的 intake checker 不驗新欄位，會照常讀 delta；v9 brief 不會把 audit 列為 required_input，audit 退回補充件。需要時由助理唯讀對帳，再決定是否重做該集。
- 有新寫入或外送不明時，先留最新資料與收據對帳，不直接換回舊狀態或重送（沿用 v9 上線卡規則）。

## 11. 續做紀錄（短）

- 2026-11-27：第 1 輪完成查證、修正、測試、manifest 與本文件（head `7f056058`）。
- 2026-11-29：第 2 輪修首審 major 1–4 與 minor；合入最新 release（`44aecc74`，JP-106 只加 deploy/legacy-exclusion、CI 與文件）；Mac 窄包在 repo 外旁建驗證並演練復原後刪除。
- 待辦：Codex 唯讀第 2 輪審查（L3）→ 同 head CI 全綠 → 助理合併 → 助理以 squash SHA 重算第 10 節並寫 prod-requests；舊 `jcv-podcast-jp104-deploy.md`（GCP 版、HOLD）由助理註銷。另開窄票：容忍重校。

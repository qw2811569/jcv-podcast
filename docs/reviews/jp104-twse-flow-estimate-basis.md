# JP-104｜TWSE 法人金額估算差異不再中斷 postclose

L3。2026-11-27 mac-mini 隔離 worktree `.tmp/wt-jp104` 施工；2026-11-29 第 2 輪修首審 4 major＋1 minor（`review-r1.log`）；2026-11-29 晚第 3 輪修二審 3 major＋2 minor（`review-r2.log`）；同晚第 4 輪修三審 3 major（`review-r3.log`，同目錄 `/Volumes/JCV-Projects/tools/briefs/`；本人准第 4 輪：`prod-requests/done-jcv-podcast-jp104-r4-decision.md`）。沒有讀寫正式機，沒有部署，沒有寫真集數，沒有讀秘密。

## 1. 結論

- **金額以 BFI 為準，FinMind 沒參與。** 11/23 BFI82U 原件的日期、市場、欄位與算術都成立，所以採 BFI。T86 股數 × 日 VWAP 是估算；兩源差異與估算口徑一致，但**差異原因未經證實**（見第 2 節證據界線）。
- 差異欄是 `dealer_proprietary.sell`（自營商自行買賣，賣出）。BFI `13,948,846,743` 元；T86 股數 × MI_INDEX 日 VWAP 估算 `14,096,973,319` 元；差 `148,126,576` 元；容忍 `140,969,733.19` 元（audit 取整 `140,969,733`）（`max(floor 125,101,508, 1% × 140.97 億)`）。超出約 720 萬元。
- FinMind 沒有參與。`collect-market-pack.mjs`、`check-market-pack.mjs` 只讀證交所／櫃買官方端點；`rg -il finmind` 不含這兩支。
- 修法：正式 TWSE 列**每一列都先驗齊 witness 十欄與凍結原件**，再由原件重算判超限；重算後只有一欄超限，且 BFI 落在 T86 股數×當日高低價區間時，才降級為可機讀警示，金額採 BFI，postclose 往下走。其他情況照舊阻擋。容忍值沒有改。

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

## 4. 新規則（`check-market-pack.mjs` ＋ `lib/twse-flow-estimate-basis.mjs`）

**第 3 輪改法（二審 major 1）。** `flow_cross` 方法是 `detail_shares_x_daily_security_vwap` 的 TWSE 列（正式 collector 的產出），**每一列**都先過 `verifyTwseFlowRow`，不再先用 witness 數超限欄：

1. `flow_primary` 是 `TWSE BFI82U`；witness 恰好十個 actor×leg、值都是數字。
2. BFI 原件 `stat=OK`、日期正確；六個單位各一列；每列 buy − sell = net；合計等於四成員加總；pack row 十欄都等於原件。
3. T86 與 MI_INDEX 原件 `stat=OK`、日期等於該列日期；從凍結原件重算十欄，每欄與 witness 差 ≤ 1 元；沒有找不到行情的股數；T86 股數格沒有缺值、非整數或負數；十欄都有校準 floor。

驗不齊：記一筆可裁決衝突「witness 十欄／凍結原件未驗齊，不能判定兩源是否一致」，並照舊列出 witness 自己比得出的超限欄供診斷。結果是 `DATA_CONFLICT`；既有合法人工裁決（`validation.overall=ADJUDICATED`）仍可放行為 `PASS_ADJUDICATED`。

驗齊後，超限欄一律由「BFI 原件值 vs 原件重算估算」判定：

- 0 欄：一般 PASS。
- 1 欄：該欄沒有缺高低價的股數，且 BFI 落在 Σ 股數 × 當日最低～最高價區間 → 降級為 `TWSE_FLOW_ESTIMATE_BASIS_DIVERGENCE` 警示，金額採 BFI；否則衝突。
- 2 欄以上：衝突（廣泛異常）。

其他方法（legacy／fixture witness）照舊逐欄比，不降級。TPEx 分支、指數硬衝突、契約、日期、廣度、金額 identity、raw 缺件、published 全 0 都不動。凍結的 T86 不見時是 exit 1 `FAIL`。

輸出：

- stdout：`⚠ … 原件重算只有此欄超限，BFI 落在 T86 股數×當日高低價區間＝算術相容；差異原因未經證實；金額採 BFI，不是雙源一致`，以及 `PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING warnings=N`。不再寫「已確認」（二審 minor）。
- `--audit-out <json>`：`market-pack-check-audit/v1`，含 `status`、`twse_flow_dual_source_consistent`、每項警示的日期、actor×leg、兩值、`diff_ntd`（T86 − BFI）、`tolerance_ntd`（門檻取 floor，見下）、`tolerance_exact_ntd`（原始門檻）、校準 floor、採用來源與值、理由、raw SHA、`full_row_recompute`、區間及校準窗；人工裁決時另含完整 `soft_conflicts` 與 `adjudication`。
- exit code 不變：0 放行，1 契約錯，2 衝突。

**門檻精度（第 4 輪，三審 major 3）。** 兩值都是整數元，差額 d 是整數；對任意實數門檻 t，`d > t ⇔ d > floor(t)`。所以 audit／receipt 的 `tolerance_ntd` 記 `floor(t)`（原本四捨五入），checker 與 intake 共用 `exceedsFlowTolerance`，兩端逐筆同結論。邊界例：BFI＝估算＋142,393,670 → t＝142,393,669.89，差額只超出 0.11 元；四捨五入會記 142,393,670（＝差額）讓 intake 誤擋，floor 記 142,393,669。差 0.12 元未達的對照例回一般 PASS。

## 5. 消費端：同一份 audit 原件綁進 brief 與 Drive（二審 major 2、minor）

週五 postclose／late-start：

- `collect-editorial-intake.mjs` 以 `--audit-out` 跑 checker，核 pack SHA 與狀態；有警示時 audit 落在同一 immutable sources 目錄，receipt 加標籤後綴、`twse_flow_dual_source_consistent:false`、`flow_estimate_warnings` 摘要與 `check_audit`；`required_rechecks` 由 `flowEstimateRecheckLines` 產生（用差額絕對值、寫明原因未經證實）。
- `check-editorial-intake.mjs`：標籤、摘要、audit、recheck 必須一致。第 3 輪把 `diff_ntd`、`tolerance_ntd` 也納入與 audit 的比對，並核 `diff_ntd = t86 − bfi`、`|diff_ntd| > tolerance_ntd`。audit 狀態接受 `PASS_WITH_TWSE_FLOW_ESTIMATE_WARNING`，或有裁決人與被裁決衝突的 `PASS_ADJUDICATED`。
- `build-cowork-brief.mjs`：把 `check_audit` 列為 `required_inputs` 的 `<role>_check_audit`，brief 帶 `market_check_warnings`，guardrail 寫「兩者相差 N 元，超過容忍 M 元…差異原因未經證實；不得稱雙源一致」。

週三 canonical market pack（R059 投影）：

- `lib/wednesday-market-projection.mjs` 以 `--audit-out` 跑真 checker。有警示時 audit 原件放在同集 `<pack>.check-audit.json`（例：`ep63/market-pack.check-audit.json`），列為投影來源 `market_pack_check_audit`／`recording_market_pack_check_audit`，brief 以 `required_inputs` 綁同一份 bytes；投影 `market_check` 每項警示帶 `check_audit{path,sha256}`。沒有警示時不寫檔、不加來源。
- **只有 producer 能落檔（第 4 輪，三審 major 2）。** `resolveWednesdayMarketProjection({ persistMarketCheckAudit })` 預設 false；只有 `build-cowork-brief.mjs --write`（`buildCoworkBrief({ persistMarketCheckAudit: true })`）在**尚無已綁 brief** 時寫入。`checkCoworkBrief`、recording／delivery 等驗收路徑與已綁後的 producer，遇到 audit 缺檔回「`…check-audit.json 缺檔：check audit 原件不在，驗收不補寫`」，bytes 不同回「已綁投影須受控修訂」，都不寫檔。

驗證都走實際產出，不手接 `required_inputs`（`build-cowork-brief.test.mjs` 兩個「JP-104」測試）：

- **週五**：fixture 的 postclose market pack 換成 11/23 真 pack，真 checker 對同一份 bytes 產 audit；receipt 與 recheck 用 collector／delta producer 的正式函式投影；`checkEditorialIntake` PASS → 真 `buildCoworkBrief` → `writeCoworkBrief` → `checkCoworkBrief` ok → 原封 `formal-reader.py`（只換 ROOT 與 metadata）以 SHA 收件；改 bytes 兩邊都擋。另有 postclose 端到端邊界例（超出 0.11 元）intake PASS。
- **週三（第 4 輪，三審 major 1）**：改用 11/25（週窗 11/23–11/25、基期 11/20）fixture，送進 R059 的 `market-pack.json` 的 11/23 TWSE 列與四份證據就是 11/23 凍結原件（BFI82U／T86／MI_INDEX／FMTQIK raw 放在 fixture `data/raw`），其餘列為合成；fixture 帶入 repo 已入庫的校準檔、11/25 課表格、Q4 機會表、複審結果與緯創模型。**不用 stub**：
  1. 先以同一支真 checker CLI 對同一份 pack 獨立產一份參考 audit（repo 外暫存）；
  2. 驗收路徑（未授權落檔）建 brief → BLOCK「缺檔」，且檔案仍不存在；
  3. producer 建 brief → 落檔 bytes 與參考 audit **逐位相同**，投影來源、`required_inputs`、11/23 凍結 raw 都綁進 brief → `writeCoworkBrief` → `checkCoworkBrief` ok → 原封 formal reader 以 SHA 收件；
  4. 刪掉已綁 audit → `checkCoworkBrief` 回缺檔、不補寫；已綁後 producer 也不補寫；換 bytes → `checkCoworkBrief` 與 Drive 都擋。
- `jp104-wednesday-projection-warning.test.mjs` 保留為投影層防禦單元測試（用回放 stub 構造 audit 與 pack 不符、狀態矛盾、缺檔等反例），不當作正常流程證據。

## 6. 測試證據（本機 Node v24.13.1，第 4 輪 head）

| 指令 | 結果 |
|---|---|
| `check-market-pack-twse-flow-estimate.test.mjs` | 26/26；第 4 輪加門檻邊界（超出 0.11 元降級、tolerance_ntd＝floor、整數比較等價表；差 0.12 元未達回一般 PASS） |
| `jp104-postclose-twse-flow-warning.test.mjs` | 6/6；第 4 輪加邊界例走真 postclose，intake PASS |
| `jp104-wednesday-projection-warning.test.mjs` | 3/3；驗收路徑缺檔只報錯，producer 才落檔 |
| `build-cowork-brief.test.mjs --test-name-pattern=JP-104` | 2/2。收據 `JP104_FRI_DELIVERY` audit `e827607d…6c660b`；`JP104_WED_DELIVERY` pack `af0290c8…ca63e0d5`、audit `2f27ca29…b1167c4`、`reference_bytes_equal:true`；兩者 `checker_ok:true`、`drive_collected:true` |
| 上列前三支＋`wednesday-market-projection`、`recording-market-pack`、`collect-editorial-intake`、`check-editorial-intake`、`ci-workflow-shape` | 125/125 |
| `build-cowork-brief`（全檔）、`check-cowork-brief`、`check-vendored-validator`、`r059-delivery-card-integration`、`check-cowork-staged`、`lib/previous-friday`、`wednesday-sector-board`、`check-recording-ready`、`post-close-trigger`、`run-podcast-delivery-job`、`lib/recording-authoring-commands` | 568/569；唯一失敗是 `wednesday-sector-board`「R059 完整 recording fixture READY…」，第 1 輪 head 未改檔時本機就失敗，Linux CI 為準 |
| `check-runtime-closure.py`、`runtime-manifest.test.py`、`check-vendored-validator --check`、`scripts/ci` | 全 PASS |

CI：fast job 兩個 JP-104 步驟（回歸、`--test-name-pattern="JP-104" build-cowork-brief.test.mjs`），`ci-workflow-shape` 列為必跑。

## 7. 受影響檔案

- runtime（相對 release 基線；manifest 已更新，閉包 PASS）：`check-market-pack.mjs`、`lib/twse-flow-estimate-basis.mjs`（新增）、`collect-editorial-intake.mjs`、`check-editorial-intake.mjs`、`lib/editorial-intake.mjs`、`build-cowork-brief.mjs`、`check-cowork-brief.mjs`、`cowork-brief.schema.json`、`vendor/cowork-brief-validator.mjs`、`lib/wednesday-market-projection.mjs`。
- 開發與測試：`study-twse-flow-estimate-basis.mjs`（不進 runtime）、`check-market-pack-twse-flow-estimate.test.mjs`、`jp104-postclose-twse-flow-warning.test.mjs`、`jp104-wednesday-projection-warning.test.mjs`、`build-cowork-brief.test.mjs`（兩個 JP-104 測試）、`testlib/jp104-twse-flow-fixture.mjs`、`fixtures/jp104-twse-20261123/`、`collect-editorial-intake.test.mjs`、`.github/workflows/podcast-ci.yml`、`ci-workflow-shape.test.mjs`、`previous-friday-inventory.json`（testlib 改列 `registry_field_users`：只把本集 air_date 傳給隔離 reader）、本文件與樣本 JSON。
- `formal-reader.py` 未改。

## 8. 已知限制與後續

- `formal-reader.py` 遇到 `provenance: null` 的前集逐字稿選定紀錄（human_reviewed／unknown）會 `'NoneType' object has no attribute 'get'`。這是既有限制，與本票無關；週三收件測試因此讓前集逐字稿由 build-transcript 收據涵蓋。是否修 reader 另案決定（會動 Drive 閉包與 pin）。
- `post-close-trigger.sh` 直接呼叫 checker 的 log 仍不帶 audit；週三交付由 R059 投影取得並落檔。
- 容忍檔已逾季度重校期限；另開窄票。TPEx 維持原狀。EP76 不重跑；EP77 週窗 11/30–12/02 不含 11/23。

## 9. 回退

- 程式：revert 本 PR 的 squash commit。
- Mac mini：見第 10 節。

## 10. Mac mini 換版草稿（**草稿，不是可執行請求**；正式交接由助理另寫到 prod-requests）

**基線改為 HA 回執的現場版本（二審 major 3）。** `done-jcv-podcast-jp104-deploy.md`（11/29 21:05）：Mac mini 現行是 v9 `120da3cd` 加 #195 首輪 `7f056058` cherry-pick，本地 manifest `c06dd931…`，release rc=0。本草稿以此為 BASE；不再用純 v9、`519dff39…` 或「新模組不存在」。現場精確 manifest、pin、launchd 狀態與可復原點由 HA 核；助理與本票都不讀正式機或秘密。

**Git 參考基線（離線可重現）。** `git archive 120da3cd`，再以 `git show 7f056058:<path>` 覆蓋首輪 5 個 runtime 檔（`check-editorial-intake.mjs`、`check-market-pack.mjs`、`collect-editorial-intake.mjs`、`lib/editorial-intake.mjs`、`lib/twse-flow-estimate-basis.mjs`），v9 manifest 只換這 5 條 entry → 參考 manifest `ddd11744d32539b9ecdeab82ca28d017b79aae0a7504f595aa9fe177fc73f367`。它與 `7f056058` 自己的 manifest 只差 v9 凍結的 `episode-types.json`、`cowork-workflow.md`，符合「v9＋cherry-pick」。Mac 本地 manifest `c06dd931…` 另含本地調整，所以兩者 SHA 不同屬預期；HA 以下表 BASE 欄逐檔核實。

**窄包：10 檔全為替換，無新增。** 不帶 `episode-types.json`、`cowork-workflow.md`、`deploy/prod-controller/*`、`AGENTS.md`／`CLAUDE.md`、JP-106 `deploy/legacy-exclusion/*`、CI、測試或文件。10 檔都在 formal 閉包、都不在 Drive feed 閉包，Drive pin 不變。

| 路徑 | BASE（v9＋7f056058）sha256 | TARGET（第 4 輪 head）sha256 |
|---|---|---|
| `podcast/tools/build-cowork-brief.mjs` | `391e2595cf2bb666ccc40296a38928483094916ec669cf7c16beae4da35268a0` | `8564b1f8fcf44765fd01800eda2a480eb7e1e238be20d4b639976c7850091e12` |
| `podcast/tools/check-cowork-brief.mjs` | `67f579443a0559131ca9b548b6ade0722654882d6aafc2e19cdc3b4ca923ef28` | `9df65937e5edd11efb1cc884151b39cfdfc6c1e57ad1b732e6320ab9736c2909` |
| `podcast/tools/check-editorial-intake.mjs` | `ab8c047a9a6367a5683b3a5e045d36f002f3884a59d0ca8a5af4fb423a8fd3e5` | `97d7c6d042a0b052d773c71dc7f6acabc51edcc187d105176b6935aff8a9a861` |
| `podcast/tools/check-market-pack.mjs` | `be0ab1b0bcf182665a0ad2f1e71a988a5ae50b6aeaa516b7a4517235ae328e57` | `4caeed3059872e388b1d26d138fd8e193a7c3108d32495eaf7cc1d231abba1cd` |
| `podcast/tools/collect-editorial-intake.mjs` | `33e4edb2687be8f60ae8ea4a4aa0c674a65eb1a13a707ee66a71423a7b88b27d` | `f783ef03eac6514a53c56a52b49411f89263f697bfa9b81b7f682ec0dcff0060` |
| `podcast/tools/cowork-brief.schema.json` | `dfedfd8c13534115b338cc5b3a9a76e2758d492873af53a889a670ecb2c301e9` | `7ca5f91b27cb92033924ebd37ffb44032c7e00526f3e42365c99953c230f4660` |
| `podcast/tools/lib/editorial-intake.mjs` | `eb14b41d6cb94b2133e09167962f4e434871a935f6560d838c5f562deee1e64a` | `42aa001f9a0748d939f48064dd65280c854fcb4d225551cf79949f6c8ada2c8e` |
| `podcast/tools/lib/twse-flow-estimate-basis.mjs` | `c49c6ab2877c1e3ab66ec5660b107ae8ba5c4b6bfc3b71e675e47fd96ea87cb2` | `046f3c6b526400409fde4a05aa8cf68ddf9a34ef6d8cb0fc20dfe0d1471805b3` |
| `podcast/tools/lib/wednesday-market-projection.mjs` | `78cceb91ec6a058fe8c5eb7f44135e0df17113b5be8ba2cbae674a4ec229bfc9` | `f231f3709c0c2de342a1e304c1a02a2655883d78eb803a96fb21648fca46a777` |
| `podcast/tools/vendor/cowork-brief-validator.mjs` | `ccb8c23702a93e2ed2c377073e81bd3b4c93e6eebec4775246b7ec13104ee95b` | `624b3f722b33e45e5824efd565e020a15ba06439d2609802b71267c08ee072e5` |

- 參考 manifest 套同一組 10 條 entry → `d19fd54718a0a306726c430225c8d40fbcd41c3c95bfeb0a39589c50300fd094`。Mac 本地 manifest 由 HA 以 `c06dd931…` 套同 10 條差異重算，再重釘 `mac-pins.env`。
- 檔案集合＝`git diff 7f056058..<head>` 與 runtime manifest 的交集（扣除 manifest 本身），本輪核對仍是這 10 檔。審查後 head 若再動到上表檔案，TARGET 欄必須以新 head 重算；表與 head 不符就不得使用。

**離線旁建證據（repo 外 `~/.cache/jp104mac`，第 4 輪 head 重做，驗完已刪）。**

| pack（recording profile） | BASE（現場 v9＋7f056058） | TARGET |
|---|---|---|
| 11/23 原件（SHA `ae77bd83…52fb1f`） | exit 0 警示（差 148,126,576／容忍 140,969,733） | exit 0 警示（同值），stdout 寫「差異原因未經證實」 |
| witness 漏掉唯一實際超限欄 | **exit 0 PASS（漏門）** | exit 2 `DATA_CONFLICT` |
| T86 空白股數、witness 在容忍內 | **exit 0 PASS（漏門）** | exit 2 `DATA_CONFLICT` |
| 門檻邊界（超出 0.11 元） | exit 0 警示，tolerance 記 142,393,670（四捨五入） | exit 0 警示，tolerance 記 142,393,669（floor） |

（純 v9 對 11/23 原件為 exit 2，見第 3 輪紀錄。）

- 閉包：兩棵樹 missing／unresolved 0、hash mismatch 0；unshipped 同為 7 個 `git archive` 帶出的 EP58 檔，TARGET 無新增。
- TARGET 樹內：JP-104 三支＋v9 既有 `wednesday-market-projection`、`recording-market-pack`、`collect-editorial-intake`、`check-editorial-intake`、`check-cowork-brief`、`check-vendored-validator` 131/131；`build-cowork-brief` JP-104 收件 2/2（收據 SHA 同第 6 節）。
- 復原演練：TARGET 還原 10 檔與 manifest 後，與 BASE 逐位相同、manifest 回 `ddd11744…`，行為回到 BASE（漏門 pack exit 0）。

**操作（交 HA，空窗執行）。**

1. **先決**：同 head 審查 0 blocker／0 major、CI 全綠、已合併；助理以 squash SHA 重算上表寫入 prod-requests。
2. **唯讀核對現場 BASE**：Mac `~/app/jcv-podcast` 這 10 檔 sha256 必須等於上表 BASE 欄；本地 manifest 是 `c06dd931…`；`mac-pins.env` 與 HA 回執一致。任一不符（含 Mac 本地調整過其中一檔）就停，回報差異。
3. **旁建驗證**：repo 外副本套窄包，重跑上方三種 pack 與 JP-104 測試；不連外、不寫 `podcast/ep*`、`data/`。
4. **時窗**：避開 12/1（二）18:30 postclose、20:00 recording-preflight，週三／週五 15:00–19:30 drive-feed，12/2（三）13:35 drive-receive；release 每 5 分鐘一次，要停六個 label。實際以 `launchctl` 下次觸發時間為準。來不及就不換，現行 v9＋7f056058 照常跑 12/1 18:30，保留收據；不在時槽中換版、不放寬 gate。
5. **換檔**：停六個 `local.jcv.podcast.*` label，確認在途與子程序歸零 → 備份這 10 檔、本地 manifest `c06dd931…`、`mac-pins.env`（`0600`）並記下六個 label 的載入狀態與下次觸發時間 → 放入 10 檔與新本地 manifest、重釘 pin → 核 10 檔＝TARGET、manifest 與 pin 一致 → 跑五條 node lane gate → 恢復六個 label。
6. **驗收**：10 檔 SHA、本地 manifest、pin、六個 label 與下次觸發時間；下一次自然 postclose 的 log／收據。不手跑正式 lane、不造正式資料；測試綠不代表正式上線。

**停用與復原（回到現場 BASE＝v9＋7f056058，不是純 v9）。**

- 停六個 label → 10 檔還原備份 → 本地 manifest 還原 `c06dd931…`、`mac-pins.env` 還原 → 核 10 檔＝BASE 欄 → 依備份記錄恢復六個 label 的原載入狀態。沒有功能開關可單獨關掉；停用＝換回 BASE bytes。
- 換回後行為回到首輪：11/23 類單欄差異仍降級；witness 漏欄／T86 缺值兩個漏門重新存在。
- 換版期間已產出的帶警示原件留在原處，不刪、不改、不重跑。BASE 不認新欄位：週三已綁投影帶 `market_pack_check_audit` 來源、週五 brief 帶 `<role>_check_audit` 或 `market_check_warnings` 時，BASE 重算的預期 brief 不同，`checkCoworkBrief`／R059 會擋該集（fail closed）。由助理唯讀對帳後決定重建 brief 或改回 TARGET；沒有警示的集數不受影響。
- 有新寫入或外送不明時，先留最新資料與收據對帳，不直接換回或重送。

## 11. 續做紀錄（短）

- 2026-11-27：第 1 輪（head `7f056058`）。HA 11/29 21:05 已把它 cherry-pick 上 Mac v9。
- 2026-11-29：第 2 輪（head `2d15b1fd`），二審 0 blocker／3 major／2 minor。
- 2026-11-29（晚）：第 3 輪（head `f7a9d149`），三審 0 blocker／3 major／0 minor。
- 2026-11-29（晚）：第 4 輪只修三審三項：週三真 checker 對送審 pack 產 audit 隨 brief 收件、驗收缺 audit 只報錯、門檻精度兩端一致；Mac 表以新 head 重算。未修 `provenance: null`（本人裁示不順修）。
- 待辦：Codex 唯讀第 4 輪審查 → 同 head CI 全綠 → 助理合併 → 以 squash SHA 重算第 10 節寫 prod-requests。另開窄票：容忍重校；是否修 formal reader 的 `provenance: null`。

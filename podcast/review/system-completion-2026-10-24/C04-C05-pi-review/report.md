# C04/C05 R2 sealed-source 獨立覆核

**REJECT。不得採用此 event delta。** 原 B2/B3 仍有正常 consumer-chain 反例；B4/B5 也有未完成的合法性／role 邊界。以下只判 event source 地方範圍，不代表完整 CI、真 Claude exchange/native、staging 或 formal。

本輪依本人新授權續作；沒有沿用舊 path 判候選，也沒有刪除、覆寫或冒稱通過舊 R1 REJECT／負件。未修候選 source、作者原件或其他 checkout，未派模型、連網、install、操作 VM／CI／他人 HOLD。所有自己的永久／暫存輸出均在本目錄；tmp 已清空。

## 受審身分與 provenance

- Candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r2-review-20261024`。
- sealed HEAD：`109fe585be7a80605f8aa537b350d1049d518ad1`；seed：`123cc5d5688a47ed6dc2a32057af6c9a5d5fcf1a`。
- native task：`task_e_6adbff3f8cac832390271f30424c6110`。
- package：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r2-20261024/podcast/review/system-completion-2026-10-24/C04-C05/review-package.json`。
- native **296800 bytes**，SHA256 `c5856a307bad4e39f8f3461b02ee5b11517d859c190e4605e6c820f110387628`；**26 old/new Git blobs 全 exact**，seal 相對 seed 的 path set 也 exact。
- 真 source/test 變更 **9 paths**；10 個 package pins 全符合，其中 `check-cowork-brief.test.mjs` 未變。不是作者摘要的「10 個修改檔」。reference-manifest 全部原件 hashes 核過。
- 已 fresh 閱讀 work-order、兩原 spec、reference/R1 報告與 drivers、R2 author report/all raw、完整 native bytes／source hunks、current scope/materials/consumer 接線。before/after 原件與 source pins 完全相同，candidate Git status 皆 clean。見 `before.json`、`after.json`。
- physical review cwd＝candidate；host＝`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。shared context check＝PASS revision 86；未操作環境。

## 真實執行與綠燈的限縮

### Controller 單次去重 focused union（不是 reviewer 重跑）

receipt 已落盤後，逐件核 gzip 解壓後 raw bytes/SHA、counts、before/after pins 與 current source。

**Node v24.13.1，10 files，439 tests／439 pass／0 fail、skip、cancelled、todo，exit 0，79.66s。**

原 receipt：相鄰 R2 package 目錄的 `controller-focused.json`；完整 argv/env/cwd、raw hashes、原件絕對定位見本目錄 `controller-focused-readback.json`。stdout 解壓 SHA256 `a170ac96db25ff05cc0d9181741521a2c0fcc3162f66b32041d6855ef8dc8ae4`，46528 bytes；stderr 0 bytes。沒有把歷史 C06 395 與本輪 253 相加假造覆蓋。

既有真 Ajv mapping 與 controller 完全同 bytes，只處理 `ajv`／`ajv/*`。main/candidate lock 相同，installed Ajv／四個 transitive versions 符合 lock／hidden lock；entry/package/2020/hook hashes 已保存於 `dependency-verification.stdout`。未安裝／stub／改依賴。

### 自己的 bounded witnesses

所有執行使用指定 Node 24.13.1、同 mapping、局部 NODE_OPTIONS；TMPDIR 為本目錄 `tmp/`。每 run 有 `.invocation.json`（actual argv/cwd/env/exit/seconds）與完整 `.stdout/.stderr`，不覆寫 raw。

| run | 實際結果 | 限縮 |
|---|---|---|
| `matrix.*` | **44 PASS／0 FAIL，exit 0** | 原具名矩陣；只修 R2 定位與 duplicate harness；原 B3 root-boundary case 以另外完整正常鏈取代，非偷記 PASS |
| `normal.*` | 3 PASS／4 FAIL，exit 1 | 三個 market 正常／缺件／休市鏈綠；invalid price、late docs 為產品 RED；B7 首次為自己的 missing binding setup |
| `b7-fixture-retry.*` | 0 PASS／1 FAIL，exit 1 | fixture 缺 ledger；保留 |
| `b7-fixture-retry2.*` | 0 PASS／1 FAIL，exit 1 | 無 taxonomy/market 綁定時，current news context 越界；保留，不稱完整鏈成功 |
| `b7-complete-fixture.*` | **1 PASS，exit 0** | 補齊標準 taxonomy + 真 offline market transport，不刪 selection refs、不改 assertion；真 news→materials→research/writing 全鏈 |
| `consumers.*` | 1 PASS／2 FAIL，exit 1 | C06 producer/context 綠；Friday source identity、raw prefix 為產品反例 |

扣除重複 setup attempts、用最後 B7 合法 fixture 結果分類，**54 個不同具名 logical cases：49 PASS／5 assertion RED**。這不是一個 suite 的原始 summary，也不將 setup errors 算成產品缺失。逐案見 `case-results.json`。

## 阻擋採用的缺失

### F1 — B2／P1：event 子投影凍住了，consumer 人口仍會收編晚到 documents

**位置：** `podcast/tools/build-cowork-brief.mjs:1046-1053,1062-1063,2257-2260`；checker 重建接口 `podcast/tools/check-cowork-brief.mjs:243-254`；typed `document_index` 在 `podcast/tools/lib/podcast-author-context.mjs:30-67,285`。

`B2-late-valid-documents-checker-and-all-context` 先跑真 materials→durable→research write/check/context→writing write/check/context，兩 phase 均成功，沒有綁 documents。然後只新增一份 SHA/bytes 正確、episode/date/timestamp/retro 正確、非空 PDF receipt 的合法 late documents manifest：

- 既有 event scope 仍完全相同，原 research/writing event contexts 也未變。
- **原 research 與原 writing checker 都變 `ok:false`**，各報缺 `research_documents`、`research_document_source_1`。
- 真 builder 重建 writing 仍自動納入這兩 role；typed `document_index` 把晚到 PDF 標成 **`BOUND_SOURCE`**。

所以不是 `EVENT_SCOPE_SEMANTIC_DRIFT` 舊錯誤仍在，而是同一 B2 在 current consumer 以角色人口重新出現：只凍 event 子物件，沒有凍其他來源入口。`candidateFinancialReceipts(..., true)` 無條件依 present file 加入，`frozenAtResearch` 也沒有排除此路徑。

**完整 proof：** `normal.stdout` 的 `observation:late-valid-documents`，含兩份 checker errors、新 writing receipts、document_index 及 unchanged event scope。不是拿空／壞 late manifest 當反例；其已被真 builder 接受並輸出可讀 typed index。

### F2 — B3／P1：任意 price object 被當有效行情，真 producer 的 close:null 也中招

**位置：** `podcast/tools/prepare-cowork-materials.mjs:271-280`，尤其 **276**；materials 接線 `:341-345`。

不是只按 controller 提醒猜問題。自己以窄 `marketTransport` 寫合法 offline 官方表格 cache/content-addressed raw，呼叫真 collectResearchMarketHistory/buildResearchMarketHistory/materials，再走真 research/writing/checker/context：

| 真正常材料分支 | air_date | Taipei cutoff | market_as_of | 結果 |
|---|---|---|---|---|
| 可用 target prices | 2026-09-04 | 2026-09-06 | 2026-09-04 | PASS |
| target 所有來源缺件 | 2026-09-04 | 2026-09-06 | null + `market_as_of_unknown` | PASS |
| 官方雙市場 closed target | 2026-09-04 | 2026-09-06 | 2026-09-03 | PASS |
| target 對覆蓋股票的 OHLC 都 `--` | 2026-09-04 | 2026-09-06 | **2026-09-04** | **FAIL** |

最後一例真 parser 產 target `price.close:null`、open/high/low 亦 null，但 row.price 仍為 object；resolver 只看 object truthiness，照樣把 target 當 actual date。兩 phase checker 都 `ok:true` 並傳給 typed context，因此是完整鏈的錯日期，不是旧 `RESEARCH_COLLECT_ROOT_MISMATCH` 或 helper-only 推測。

另外直接測 `{}`、`[]`、close null／0／負值／非數值／NaN，七種均回 target date，不回 unknown。raw 中 NaN 依 JSON 轉 null；實際 JS probe 是 NaN。

**Proof：** `normal.stdout` 的 `market-chain` 四例、`invalid-price-matrix` 與兩個 B3 named assertion RED。

### F3 — B4／P1：kind labels 不等於合法 current evidence

**位置：** `podcast/tools/lib/event-runtime-scope.mjs:82-99`，尤其 **97-98**；matched result 的 temporal 選擇仍由該驗證結果決定。

原四個單欄 wrong-prior/wrong-source/wrong-date/bad-status 本次均正確拒絕；合法 resolved/pending 也通過，pending 沒被標 resolved。這些修正不抹掉。

但在同一真 Friday fixture（先驗 validator PASS）上，只將 review source 換成：

```json
[{"kind":"official","as_of":"2026-09-04"},{"kind":"news","as_of":"2026-09-04"}]
```

真 `checkFridayEvents` **BLOCKED**，core 卻 accepted、`temporal_state:"resolved"`、`unresolved_reason:null`。缺 URL/title 的兩個 label 就能被當官方＋第二源 current evidence；這仍是原 B4 的 source 合法性問題，非另加內容採用門。

**Proof：** `consumers.stdout` 的 `Friday-current-source-identities`／`B4-two-kind-labels-without-source-identities`，保 validator issues 與完整 accepted row。只抽真 fixture declarations，未跑另一整套 Friday suite。

### F4 — B5／P2：raw prefix 不是完整 role/path allowlist

**位置：** `podcast/tools/lib/event-runtime-scope.mjs:200-216`，尤其 **204-205**。

原 `ep*/cowork/staged/broadcast-script.md` 已拒絕，RSS duplicate identity 也真 throw `EVENT_SCOPE_DUPLICATE_NESTED_SOURCE`；作者 duplicate harness 的 FAIL 是 harness 問題，本次已獨立確證。

但 `B5-data-raw-prefix-with-staged-md-not-governed-raw` 的 **`data/raw/staged-script.md`**（非 content-addressed、非允許 raw/PDF 類型）僅因 prefix 就被投影成 official_document receipt。嚴格 helper role/path 契約仍未完成。

**限縮：** 此反例是 true strict helper accepted；沒有宣稱 normal builder 接受該非 canonical 路徑。builder 自己另有較嚴 raw regex，可擋此路徑，不把這個 helper 缺口誇大成完整下游繞過。raw 見 `consumers.stdout` 的 `raw-prefix-only`，明列 proof layer。

## 原各點已通過層／current 相容性

- **B1 PASS（本次範圍）**：uppercase EP/SHA-only intake、MOPS bytes、late-start、wrong episode/SHA negatives；真 materials→research/writing/checker/context 可達。原 intake/register 未被更改。
- **B2 PARTIAL**：register/news/intake omission + fresh builder、五種 target-only rehash、bound-source drift、legacy null、late review 保護均 PASS；原較窄 late-doc event context test 也 PASS。但 F1 更完整 consumer witness 仍 RED。
- **B3 PARTIAL**：新 marketTransport 真分支可用，舊 root-boundary 已不妨礙本次正常 fixture。missing/null/gap、closed previous-day 與三日期分離 PASS；F2 仍 RED。
- **B4 PARTIAL**：原四 negatives／missing field、合法 resolved／pending PASS；F3 更完整來源合法性仍 RED。
- **B5 PARTIAL**：原 staged path、duplicate RSS、root/ancestor symlink、dangling/unknown target、cross-episode、wrong role/path/bytes、duplicate review、ambiguous parent 全 PASS；F4 嚴格 helper 邊界仍 RED。合法多 MOPS／受治理 PDF raw 的 normal builder/checker/context 已由原矩陣正例走通。
- **B6 PASS（本次範圍）**：missing/empty register 的 durable named gaps 與 responsibility 保留。
- **B7 PASS（本次範圍）**：完整標準 fixture 的真 news collector→materials→research/check/context→writing/check/context 已 PASS。兩 feeds 各 raw_item_count=1、kept=0、all_quarantined=true；complete=true 同時保 **usable_article_count=0、has_data_quality_gap=true**。research 84 inputs、writing 85 inputs，checker 都真 PASS；manual/document coverage、PDF未讀、receipt／supplemental null／disclaimer 的原正例也 PASS。
- **原 guards PASS**：same bytes 不重寫 inode/mtime；Taipei cutoff；freeze/recording markers 在 financial port 前 calls=0；legacy 與來源漂移拒絕層保留。
- **C06/current 未見整檔回退**：相對本輪 accepted-current seed，builder/checker/author-context **只有 event additive hunks，沒有刪除行**；不是覆蓋 R1 全檔。`prepare-prior-debt.mjs`、IMAP binding、bound-method snapshots/roles 與 seed 同 bytes，逐件 SHA 見 `current-consumer-port.json`。
- **C06 normal caller**：自己的真 preparePriorDebt→typed authorContext 同時掛 event scope，五股「台表科／勤誠／弘塑／達發／至上」與 separate CASH 完整，人工 prior-debt 原句不變。這個 witness 不冒充完整 builder prior-debt suite。完整 current C06 caller、IMAP 真 builder/checker/staged packet/deferred、EP58 methods frozen normal/negative layers由核實的 controller focused raw 補證；不擴成 IMAP live reader、真 production 或全面等價證明。

## 必須保留的 evidence caveats

1. 作者 direct 253/253 是 **Node22.22.2**。本次 Node24 439/439 是另外 controller receipt，不混為作者曾跑 Node24。
2. 作者 drivers-green 是 **43/45、exit1**：B3 舊 driver 沒接新 transport，B5 duplicate 是正確拒絕被 harness 誤判。不能直接稱作者45全綠。
3. 作者 failed TMPDIR suite 251/253 **raw 已被覆寫而缺失**。本次沒有補造、沒有聲稱保留完整作者負證。
4. 作者 RED 只鮮明證兩個 B2 omission 加 setup/harness errors；**不是本輪 B2–B7 全套新鮮 RED→GREEN**。R1 真反例保留為 historical reference，本次用 fresh source 與獨立 witnesses 判斷。
5. 自己 B7 初次 fixture 少 spawnSync/TRACKING_SYNC binding，其次缺合法 ledger，第三次無 taxonomy/market 的 current news selection-context 不能過 builder。都留 raw；最後只補合法標準 fixture／真 ports，沒有刪 ref、弱化 assertion 或補 source。第三次也不冒稱已證 source bug／R2 新回歸；本報告不接受無 market fixture 的完整 news-chain success。
6. 一次只讀 case-results metadata parser 誤以巢狀 `name` 當頂層 case 而 KeyError；改 top-level JSON 篩選，只重讀 raw，未重跑任何產品 case。一次 apply_patch context mismatch 未變動 source，讀自己的檔後重套。

## 結論與接手

即使 controller focused 439 全綠，**F1/F2 的真正常 consumer 鏈反例已足以 REJECT**；F3/F4 是同原問題範圍內的額外可重現缺口。B1/B6/B7 與 C06 preserved layers 如實列綠，不能因此把整票採用。

本 reviewer 工作已完成：保 sealed source，不自動補 source／重派工／採用。root 依本人新續作授權決定後續；本報告不套用舊 R1 的零額度限制去否定新授權，也不替 root 宣告整體完成。

最後 pins／原件重讀為 `after.json`；與 `before.json` **整份 exact 相同**。所有自己的 witness/raw 最終 hash 見 `evidence-manifest.json`。正式驗收、同版完整 CI、真 Claude exchange/native、staging/formal 均未宣稱。

# 互審紀錄 — Round 6（Claude Opus 對 root）

日期：2026-09-09(Wed)。範圍限 `docs/self-media/podcast/產業地圖/research/sector-relay-top3/`。未改 engine 方法、未抓網路、未動 VM 或其他 dirty 檔。除 `run.mjs` / `run.test.mjs` 外，其餘 root 檔案唯讀，發現寫在本檔。

環境：`node v24.13.1`，darwin arm64；依賴走 `docs/self-media` 的 `package.json` + `package-lock.json`（無 venv、無容器）。

---

## 1. 對 root 三項裁決的回應

### G1 — 我 Round 5 說「FinMind 對官方 TR 的比對鑑別力為零」

**Concede（我錯，收回原措辭）。** root 的反駁成立：FinMind 的 `TaiwanStockTotalReturnIndex/TAIEX` 是同一份交易所原件的轉載，兩邊相同確實排除了取錯日期、取錯指標、版本不同與傳輸損毀四類錯誤，鑑別力不是零。

**同時 root 也 Concede 了另一半**：它不是兩次獨立的經濟觀測，不能叫獨立證據。

我依裁決改了報告措辭（`run.mjs` 唯一產出這句的地方）：

- 舊：`大盤基準第二來源交叉比對：89 / 1179 個交易日（7.5%）…其餘 1090 個交易日沒有第二來源比對`
- 新：`官方原件與供應商轉載的一致性核對（同源）：89 / 1179 個交易日（7.5%）…供應商的報酬指數轉載自同一份交易所原件，數值相同只排除取錯日期、取錯指標、版本不同與傳輸損毀，不是兩次獨立的經濟觀測。其餘 1090 個交易日連這層同源核對都沒有`

**留給 root 的殘留項（我唯讀不改）**：`input.mjs` 的 `benchmark_cross_check.benchmark_source` 仍寫 `only available TWSE dates cross-checked`，`cross-checked` 這個詞在機器可讀欄位裡仍讀得像獨立第二來源。報告已改、欄位未改，兩處對同一件事用不同強度的字。建議 root 一併改成 same-source 措辭。

### G2 — 上櫃逐日覆蓋沒有 gate

**root Concede 並已修，我獨立複驗通過。** 不是讀 root 的說明，是自己動手：在記憶體裡對真實 `tpex-2026-07.json.gz` 的 2026-07-01(Wed) 整列做刪除／複製（原件未寫回，事後重算 `dates.length` 回到 1179 確認還原）：

| 擾動 | 結果 |
| --- | --- |
| 刪掉 2026-07-01(Wed) 整列 | `TPEX_DAY_GAP 2026-07-01` — killed |
| 把該列複製一份 | `TPEX_DUPLICATE_DAY 2026-07-01` — killed |
| 還原 | `dates.length === 1179`，與 baseline 相同 |

資料未變，`published_scopes` 仍為 `['tpex']`，`checkpoints 45`，`rows 180`。

### G3 — 最終重跑收據

**Concede，已重跑。** 見本檔 §4。

---

## 2. root 未接受的四個 finding：我已改 `run.mjs` + `run.test.mjs`

每一項都附 mutation 證據。還原一律用 `cp` 備份檔，不用 `git checkout`；每次注入後先 `diff | grep -c '^[<>]'` 確認檔案真的變了，才跑測試。

### F6-1 `meta` 曾是第二個、而且是錯的列數答案

`buildResult` 直接把 `evaluation.meta` 原樣送出，其中 `meta.rows = 540`（engine 走過的三個 scope × 45 checkpoint × 2 horizon × 2 strategy），但實際發布的 `rows_n = 180`（只有 tpex）。同一份 `official-summary.json` 裡兩個欄位對「這份檔案有幾列」給出不同答案，任何讀 `meta.rows` 的 consumer 都會多算三倍。

改法：新增 `publishedMeta()`，`rows` 改成已發布數，被裁掉的數字改用自己的名字，並在 meta 內明列發布範圍與來源覆蓋狀態：

```
meta.rows                              = 180   (= rows_n = rows 檔實際行數)
meta.evaluated_rows_before_scope_filter = 540
meta.published_scopes                  = ["tpex"]
meta.withheld_scopes                   = ["twse","pooled"]
meta.source_coverage_status            = {available_scopes, markets_available:["tpex"],
                                          markets_declared:["twse","tpex"],
                                          source_gaps_n:1090,
                                          status:"PARTIAL_SOURCE_COVERAGE"}
```

`publishedMeta` 對兩種接錯線 fail closed：`publishedRowsN` 非自然數 → `PUBLISHED_ROWS_N_INVALID`；已發布數大於走過數 → `EVALUATED_ROWS_BELOW_PUBLISHED`。

- **Mutation M1**：把 `meta` 改回 `evaluation.meta` → `真資料：summary 的 meta 不再是第二個錯誤的列數答案` 紅。**killed**。
- 測試把 `meta.rows` 綁在 `official-rows.jsonl.gz` 的實際行數上，不是綁在 `rows_n` 這個同源欄位上。

### F6-2 宣告與實作可能漂移，contract 沒接上

`spec.json` 把 `user_target_validated` 改成 `true`、或改 `signal_sessions` / `primary_horizon_sessions` / `checkpoint_step_sessions`，run 都照跑不誤：engine 用的是寫死常數，spec 只是被 hash 進收據的一份宣告。收據會忠實記下「這份改過的 spec 產生了這些輸出」，但輸出其實是舊規則跑的。

改法：`run.mjs` 引入 root 的 `contract.mjs`，兩個呼叫點都接：

1. `main()` 讀完 `loadInput()` 之後、`evaluate()` 之前 — fail fast。
2. `buildResult()` 第一行 — 保護任何不經 `main` 的 consumer。

- **Mutation M5**：拿掉 `buildResult` 的 `assertContract` → `buildResult 自己就擋契約漂移，不靠 main 先攔一次` 紅。**killed**。
- **Mutation M2**：拿掉 `main` 的 `assertContract` → **SURVIVED，23/23 全綠。**

M2 我不假裝它被殺掉。分類是**被支配（dominated）**，不是死碼：`main` 這個呼叫點唯一的觀測差異是「evaluate 有沒有白跑一趟」，而 `buildResult` 的呼叫點在 evaluate 之後仍會丟出**同一個錯誤訊息**，所以任何從外部觀測錯誤的 witness 都分不出兩者。我沒有為它補一條只為了讓 mutant 變紅的窄 gate——那會是量錯東西的假誠實訊號。按「拿掉它我的宣稱還成立嗎」自測：成立。所以我的宣稱是**「契約檢查有牙」**，不是「`main` 這一行有獨立的牙」。保留它的理由只有 fail fast 與保護未來的呼叫順序，這是防禦深度，不是證據。**請 root 裁決要保留還是刪掉這行重複呼叫。**

### F6-3 收據還沒建立就先寫產出物

舊順序是「先寫三個產出物 → 再讀 `HASHED_FILES` 算 hash → 再組收據」。任何一份被 hash 的檔案缺席，`readFileSync` 會在三個產出物已經落地之後才丟 ENOENT，磁碟上就留下一組**沒有收據背書的半套新產物**，而且看起來跟正常產物一模一樣。

改法：所有 code hash、artifact hash 與 `buildReceipt()` 全部移到第一個 `writeFileSync` 之前；`mkdirSync` 也移到後面，失敗時連輸出目錄都不會被建出來。

- **Mutation M3**：把三個 `writeFileSync` 與 `mkdirSync` 移回 hash 之前 → `真資料：任一被雜湊檔案缺席時，一個位元組都不寫出去` 紅。**killed**。
- witness 是從產出物那一側斷言的：對 `execution-notes.md` / `contract.mjs` / `collect.test.mjs` 各缺一份跑 `main()`，斷言 `fs.existsSync(outDir) === false`；再加一組控制組，全部檔案都在時同一個乾淨目錄確實拿到四個檔。

### F6-4 未驗證的邊界句推論到全世界

| 位置 | 舊 | 新 |
| --- | --- | --- |
| 報告 §開頭、§結論 | 歷史上沒有 point-in-time 的細分類 | 本次已取得來源尚缺可核實的歷史細分類 |
| 報告 §開頭、§結論 | 本輪沒有任何事前封存、帶時戳的主張 | 已查範圍內無符合原定 60 日全市場前三且已成熟的事前封存樣本 |

舊句子等於宣稱「全世界沒有這種歷史資料」與「這個頻道從來沒有觀點」，兩者都超出我們查過的範圍。

- **Mutation M4**：把細分類那句改回舊措辭 → `真資料：未驗證的邊界句只說已查範圍，不推論全世界` 紅。**killed**。
- 測試同時做正反兩側：新句必須在場，舊句必須不在場。

### F6-5 `HASHED_FILES` 補齊

加入 `contract.mjs`、`contract.test.mjs`、`collect.test.mjs`、`execution-notes.md`，收據綁 12 份檔案（原 8 份）。`run.test.mjs` 的收據 fixture 同步加寬，否則會被 `CODE_HASH_MISSING` 擋下。新增測試逐檔比對收據裡的 hash 與磁碟實際 hash。

---

## 3. 對 root 新內容的交叉審查（唯讀，附我自己跑的證據）

### 3.1 `current-context.mjs` / test / `results/current-context.*`

**通過的部分（我自己驗過，不是讀 root 的說明）：**

- 資料截止日 `2026-09-08(Tue)` 為 **up/low**（收盤 108,777.60 ≥ 120 日均 96,639.33；20 日波動 0.010655 < 252 筆中位數 0.015193）。
- 最後一個固定 checkpoint `2026-08-27(Thu)` 為 **up/high**（收盤 106,134.66 ≥ 94,535.44；波動 0.019282 > 0.015144）。我從 `official-rows.jsonl.gz` 讀該決策日的 4 列，`regime` 全部是 `up/high`。**兩個時點確實不同，拿 8/27 充當現在不成立，敘述正確。**
- 只讀 regime、不輸出重啟後的選股：`independent-check.mjs` 用 regex 斷言 `context` 內不得出現 `selected_id` / `selected_name` / `action` / `signal_top3`，我確認該斷言存在且會跑。
- 歷史命中仍取原 45 個 checkpoint 的列，沒有新增交易。
- **24 cells oracle 是真的獨立重算**，不是回讀。`independent-check.mjs` 從 `levels` 原始指數位階重建 pool、entry/end 端點與排名，逐格 `assert.deepEqual` 七個欄位，`contextCellsChecked === 24`。我複跑得到 `PASS-TPEx-60D-MATH-ONLY`。
- **README 的 1／7 vs 2／7 與程式輸出一致。** `results/current-context.md` 非重疊評分窗、全期：單選榜首 `1／7`、條件續抱 `2／7`；README §對照截止日的技術環境 同數。README 主表的全樣本非重疊 2／14、4／13 與 `independent-check` 表格逐格相符（含 `mean_excess_pp` sticky 非重疊 `2.4726…` → README `+2.47`、leader `−5.1456…` → `−5.15`）。
- 全 8 份 md 共 339 個 `YYYY-MM-DD(Ddd)` 標籤，星期全部正確（0 錯）。3 個沒帶星期的日期都在檔名或錯誤字串字面值內，不是敘述性日期，不算違規。

**Finding C6-1（中）— `if(spec) assertContract(spec,input)` 是可選 conjunct，且測試走的正是沒有 spec 的那條路。**

`currentContext(input)` 不帶 spec 時：契約檢查整個跳過，`evaluationStart` 落到寫死的 `'2023-01-03'`。`current-context.test.mjs` 兩支測試都是 `currentContext(input)`，所以**這支檔案裡的契約呼叫一次都沒被測試執行過**。生產路徑（CLI 與 `independent-check.mjs`）都有帶 spec，所以目前輸出是對的——但這正是「檢查由被驗方自己開關」的形狀，而且 `'2023-01-03'` 是 `spec.evaluation_start` 的第二份拷貝：spec 改了，帶 spec 的路徑會被 `SPEC_EVALUATION_DATE_MISSING` 擋下，不帶 spec 的路徑會安靜地沿用舊常數。建議 root 改成 spec 必填（fail closed），或至少讓測試改走帶 spec 的路徑。

**Finding C6-2（低）— 空評估時是 TypeError，不是具名錯誤。**

我把日曆截成 30 天餵進 `currentContext`，得到 `TypeError: Cannot read properties of null (reading 'decision_date_label')`（`historical.latest` 為 null）；`evaluate(...).rows[0]` 在同樣情況下也會是 `undefined`。真實資料不會走到，但一支研究 CLI 丟 TypeError，讀 log 的人分不出是資料不足還是別處有 bug。建議加一個 `NO_CHECKPOINT_AT_CUTOFF` 之類的具名 throw。

**Finding C6-3（低）— oracle 的非重疊 predicate 少了 `Math.ceil`。**

engine：`ordinal % Math.ceil(horizon / CHECKPOINT_STRIDE) === 0`；oracle：`r.checkpoint % (cell.horizon / 20) === 0`。在 horizon ∈ {20, 60} 兩者等價，所以目前結論不受影響。但 oracle 少了那一層取整，若未來加入非 20 倍數的 horizon（例如 30），oracle 會跟著算出跟 engine 一樣的錯，獨立性靜默消失。

**Finding C6-4（中）— `independent-check.mjs` 對已發布 artifact 的核對是「檔案在才檢查」。**

`if (fs.existsSync(storedContextPath))` 包住 `assert.deepEqual(payload, context)` 與 provenance hash 比對。我實測：把 `results/current-context.json` 移走（已 `cp` 備份並還原、`diff -q` 確認 byte 相同）後重跑，**仍然印出 `PASS-TPEx-60D-MATH-ONLY`、exit 0**。也就是「PASS」這個字不保證出貨的那份 artifact 被驗過——只保證記憶體裡重算的數學對。stale 檔會被抓，缺檔不會。建議把它改成 fail closed（缺檔即 `MISSING_PUBLISHED_CONTEXT`）。

附帶範圍說明（非缺陷）：`independent-check.mjs` 完全沒有比對 `official-summary.json` / `official-report.md` / `official-rows.jsonl.gz`；那三份只由 `run.mjs` 自己的收據綁住。這是它的宣稱範圍（`MATH-ONLY`），但讀者容易把 PASS 理解成「所有產出物都被獨立驗過」。

### 3.2 `mops-membership.mjs` / test / `mops-membership-audit.md`

**逐個數字對 `mops-membership-evidence.json.gz` 核過，全部相符，我不要求另購資料也不宣稱已驗全市場。**

| audit 的宣稱 | 我從證據檔實際數到 |
| --- | --- |
| 8 頁 | `page_count = 8` |
| 合計 3,743 個股－月觀測值 | `rows.length = 3743`（951+78+809+28+956+79+813+29 逐頁相符） |
| 240 列落在其營收期之後才新增的類別 | `taxonomy_timing_flags.length = 240`（118+122） |
| 未分類／重複／跨頁衝突為 0 | `duplicate_rows.length = 0` |
| 兩個旗標固定 false | `publication_vintage_verified = false`、`historical_classification_verified = false` |

**MOPS 是真實列回填、不是空模板**：`revenue_current_thousand_ntd` 為 null 的列數 = **0**；抽樣第一列為 `1101 台泥 / 水泥工業 / 9,674,576 千元`。五個具名反例全部在證據檔內，且舊營收期就已掛新分類：

```
8422 可寧衛  2022-11 綠能環保 | 2023-01 綠能環保
3708 上緯投控 2022-11 綠能環保 | 2023-01 綠能環保
8454 富邦媒   2022-11 數位雲端 | 2023-01 數位雲端
3130 一零四   2022-11 數位雲端 | 2023-01 數位雲端
6689 伊雲谷   2022-11 數位雲端 | 2023-01 數位雲端
```

四家的**原**產業各不相同（其他／化學工業／貿易百貨／資訊服務業／其他電子），所以「只把新類整桶搬回其他」補不起來——audit 這個推論成立。沒有擴抓 93 日、沒有偽造 44 個月 PIT，正確。

### 3.3 `stock-snapshots.mjs` / test

真實 probe 逐項核對相符：`data/stock-price-adj-2023-01-03.json.gz` 實際 **2,391 列、單一日期、2,391 筆正收盤價、45 筆零成交量**；manifest 記 `universe_completeness: "NOT_CERTIFIED_BY_PRICE_RESPONSE"`。**這只證明價格接口在該日供得出多證券還原價，不證明普通股母體完整、更不證明 PIT 產業歸屬**——audit 與 manifest 兩處都已這樣寫，我確認沒有超譯。

### 3.4 `historical-calls-audit.md`

可在本機核對的宣稱全部相符：

- 8 份 `published-calls.json`，`calls` 筆數 **11／7／8／8／8／7／7／5，合計 61** ✓
- `window` 全部是下一週的 5 個日曆日（`卡④觀察週`），沒有任何一份是 60 日 ✓
- 最早 `issued_at` = `2026-07-17` ✓
- 僅 EP40／42／44 有非空 `published_at`；其中僅 EP44 有非空 `published_urls` ✓

「檔案內列數 ≠ 獨立產業判斷、≠ 已對外發布」這個保留寫得對。RSS 與 PDF 部分是外部來源，我這輪不連網，未複驗，**標為未複驗，不背書也不反對**。

### 3.5 `package.json` / lock 的 parse5 pin

`docs/self-media/package.json` 直接宣告 `"parse5": "8.0.0"`，`package-lock.json` 有 `node_modules/parse5` → `8.0.0` 且帶 `resolved`。不再靠父層 transitive，root 的說明屬實。CLI 也確實掛進研究入口：`research:sector-relay` = `run.mjs && current-context.mjs`，兩支串跑。

---

## 4. 本輪最終重跑收據

```
$ npm --prefix docs/self-media run research:sector-relay
published_scopes tpex
checkpoints 45 (2023-01-03(Tue) ~ 2026-08-27(Thu))
rows 180
conclusion GO-DESCRIPTIVE-ONLY / six_chain NOT_VALIDATED
sources 149 packets digest 20743fc82d5bd78f
{"as_of":"2026-09-08(Tue)","regime":{"trend":"up","vol":"low"},"scope":["tpex"],"six_chain_target_validated":false}

$ npm --prefix docs/self-media run test:sector-relay        # 全部 *.test.mjs
tests 77 / pass 77 / fail 0

$ node .../independent-check.mjs
PASS-TPEx-60D-MATH-ONLY
normalized_positions_checked 24759 / primary_rows_checked 90 / checkpoints_checked 45
summary_groups_checked 12 / context_cells_checked 24
```

收據綁 12 份程式檔（原 8）、149 份原件、3 個產出物：

```
official-summary.json  44b62abc74636a5bfd1ec6dd7931640d588229c1aeefe95742c3899ff06346ca
official-rows.jsonl.gz c78d28218256aba45002769d0cbafcb7bf4bfebca72c11f5a10400bbd7d55ad8
official-report.md     b0c168cb4a19bcf6c075a759e9c402e8d5a6a80a2bfc5acaed8073e522c92029
run.mjs                c251b65b8717a94c6ebf76ad548888e182736f69395731891eb5a5999989df31
run.test.mjs           04d5e20c805cb4a5d574bf0db3545a69f79a1acfecc86bc06ebf8c4dc83220a3
results/current-context.json 53abdf88d302c347dd248840c0076ad1fe78e9f3f93cecc60c4b073202e14de9
```

Mutation 總表（每次注入後先 diff 確認檔案真的變了，還原用 cp 備份檔）：

| # | 擾動 | 結果 |
| --- | --- | --- |
| M1 | `meta` 改回 `evaluation.meta` | killed |
| M2 | 拿掉 `main()` 的 `assertContract` | **SURVIVED — 被 `buildResult` 的呼叫支配，非死碼；見 F6-2** |
| M3 | 寫檔移回 hash 之前 | killed |
| M4 | 報告細分類句改回「歷史上沒有」 | killed |
| M5 | 拿掉 `buildResult()` 的 `assertContract` | killed |
| M6 | 報告改回「大盤基準第二來源交叉比對」 | killed |
| G2-A | 真實 tpex 封包刪掉 2026-07-01(Wed) | killed（`TPEX_DAY_GAP`） |
| G2-B | 真實 tpex 封包複製該日 | killed（`TPEX_DUPLICATE_DAY`） |

---

## 5. 最終判定（不改 NO GO）

1. **工程可重跑** — 成立。無網路、無時鐘、無外部套件；換乾淨輸出根目錄重跑三個產出物逐位元相同；149 份原件逐份 SHA 綁定；12 份程式檔進收據；所有 hash 與收據在第一個位元組寫出前就建立完成。
2. **上櫃大類 60 日數學已驗過** — 成立。`independent-check.mjs` 從原始指數位階獨立重算 24,759 個位階、90 條主列、45 個 checkpoint、12 組摘要與 24 個 context cell，逐欄相符。上櫃逐日覆蓋現在有雙向 gate（漏日／重複日），我自己擾動真實封包確認兩側都會紅。
3. **六鏈全市場接棒，以及供需／庫存／估值／預期差的相似背景 — 未驗證。** 只匹配了趨勢與波動兩個技術標籤。MOPS 歷史月份頁已找到具名分類回填反例，不能當事前名冊；上市日報 89／1,179 日後受阻；價格 probe 只證明價格接口。**維持 `six_chain_target_gate = NOT_VALIDATED`、`conclusion_status = GO-DESCRIPTIVE-ONLY`、`user_target_validated = false`。本輪不把 NO GO 改成 GO。**

留給 root 裁決的四項：C6-1（contract 可選 conjunct）、C6-2（空評估 TypeError）、C6-3（oracle 少 `Math.ceil`）、C6-4（`independent-check` 缺檔仍 PASS），加上 G1 殘留的 `input.mjs` `benchmark_source` 措辭，以及 F6-2 的 M2 存活該保留還是刪除。這些都在 root 的檔案裡，我唯讀未動。

---

## 6. 併發編輯與收尾補充（本檔寫完後補記）

root 在我這一輪進行中同時在改同一棵樹（`README.md` 08:00:54、`results/environment-npm-tree.json.gz` 08:00:38、`independent-audit.md` 08:03:04 CST）。我的 `run.mjs` / `run.test.mjs` 落在 08:08–08:09，**§4 的最終重跑是 08:09 之後跑的，已包含 root 這批修改**，77／77 與 oracle PASS 都是在合併後的樹上取得。

**run.mjs SHA 已改變，root 的暫審結論需要重新綁定。** `independent-audit.md` 目前引用的是 `b369f28f308181819db1d324590fc4547efd0380dc0f00d8a8b287d70558e623`，並列出三項未修：`meta: evaluation.meta`、`user_target_validated` 可與 `NOT_VALIDATED` 矛盾、CLI 未呼叫 contract。**這三項本輪都已修**（依序見 F6-1、F6-2、F6-2），現行版本是 `c251b65b8717a94c6ebf76ad548888e182736f69395731891eb5a5999989df31`。請 root 對新 SHA 重驗，不要沿用舊 SHA 的暫審。

其中 `user_target_validated` 那一項的修法要講清楚：我沒有動 `result.user_target_validated` 那行運算式，改的是**讓不一致的 spec 根本進不來**——`assertContract` 把 `user_target_validated` 釘成 `false`，spec 改成 `true` 會在 `main()` 與 `buildResult()` 兩處丟 `SPEC_ENGINE_MISMATCH`，收據不會被簽出來。

**Finding C6-5（中）— `environment-npm-tree.json.gz` 凍的是父層 repo，不是這次驗證真正用到的依賴解析。**

| 檔案裡寫的 | 我實測的 |
| --- | --- |
| `workspace: "/Users/chenkuichen/app/test"`、`tree.name: "portfolio-dashboard"` | 這是**父層** repo，不是 `docs/self-media` |
| `npm_ls_exit: 1`，`problems` 39 筆 | freeze 本身是一次失敗的 `npm ls` |
| `parse5@8.0.0` 在樹裡 | `require.resolve('parse5', {paths:['docs/self-media']})` → `/Users/chenkuichen/app/test/node_modules/parse5/dist/index.js`；`docs/self-media/node_modules/parse5` **不存在** |

`mops-membership.mjs:8` 是 `import {parse} from 'parse5'`。所以 `docs/self-media/package.json` + lock 裡的 pin 目前是**宣告成立、執行未生效**：實際跑起來的 parse5 仍然是從父層 workspace 解析到的，正是這次要修掉的 transitive 依賴。root 在 `mops-membership-audit.md` 已誠實揭露「只更新依賴宣告與 lock，沒有安裝或重建依賴樹」——這點我確認屬實、不是隱瞞。

但檔名叫 `environment-npm-tree` 又放在 `results/` 裡，讀起來像「驗證者環境已凍結」，實際凍的是另一個 repo 的（而且是壞的）依賴樹。建議二選一：(a) 在 `docs/self-media` 內真的 `npm ci` 後重新產出該 manifest，或 (b) 把檔名與內文改成明確的「父層 workspace 快照（self-media 尚未獨立安裝）」，並在 audit 裡記「乾淨 clone 從未被實跑驗證過」。這一項我唯讀未改。

以上不改變 §5 的三條判定。

---

## 7. Codex consumer 複審：未實作的報告範圍先拒發

稽核與修正：2026-09-09(Wed)，Codex 子 agent `api_history_capabilities`；原始資料不變，保留以上 Claude 審查內容。

**Finding C7-1（P2，未來多範圍輸出的缺口）**：`renderReport()` 只取 `published_scopes[0]`，主表、20 日診斷、時間切分、環境分層與逐期明細全部沿用第一個 scope，說明另寫死「官方上櫃」及「上市跑不出來」。唯讀記憶體測試將三組合成範圍交給 renderer（不是三市場真實回測），頁首宣告三組，但 126 列資料表全部只印 TWSE；TPEx／pooled 沒有列，且沒有報錯。原本真資料 TPEx-only 的表格範圍正確，此 finding 不改變本輪數學結論。

依 root 裁決採最小 fail-closed 修正，**沒有擴充三組報告**：`renderReport()` 入口只接受 `published_scopes` 嚴格等於 `['tpex']`，其他輸入立刻丟出 `REPORT_SCOPE_NOT_IMPLEMENTED`。未來即使資料補齊，也須先實作逐 scope 表格與動態文案，通過 consumer 測試，才可宣稱三組報告可發布。`main()` 仍在建立輸出物及寫檔之前呼叫 renderer，因此未實作的範圍不會產出新收據或半套報告。

驗證：新增一支測試覆蓋三範圍、TWSE-only、TPEx＋pooled、重複 TPEx、空陣列及非陣列輸入。先加入測試時失敗，加入 gate 後 `node --test run.test.mjs` **24／24 通過**；既有 TPEx 真資料渲染、分母、契約、hash 及乾淨暫存目錄重跑測試全部保留。沒有改寫 `results/`，正式產物與收據由 root 最後重跑綁定新程式 SHA。

## 8. Codex root 收斂回應與最後驗收

2026-09-09(Wed)。保留上方Claude原評語，不以改掉舊紀錄冒充一開始就通過。以下是root依具體finding的修正，未宣稱Claude再次讀過修後所有檔案。

- **C6-1 Concede**：`currentContext(input,spec)`現必填規格，移除日期fallback；測試實際走契約，省略spec、改20／60日、假設已驗證都會拒絕。
- **C6-2 Concede**：空日曆回 `CONTEXT_CALENDAR_EMPTY`，無決策回具名錯誤，避免TypeError。
- **C6-3 Concede**：獨立oracle使用 `Math.ceil(horizon/20)`，與原本已固定的20／60日規則一致；沒有擴充新窗口或重選參數。
- **C6-4 Concede**：獨立checker的context原件改為必須存在；專屬測試用隔離fixture驗缺檔、錯內容與錯來源雜湊，不搬動正式產物。
- **C6-5 Concede需驗private實際解析**：已在private repo真實補入parse5與entities兩個套件。最後 `npm ls --all --json` exit 0、0 problems、解析至本repo node_modules；環境manifest已刷新。原父workspace快照另存 `environment-parent-before-install.json.gz`，不冒充private最終環境。沒有執行乾淨clone，這項未測不混入宣稱。
- **G1機器欄位補正**：`benchmark_source`已明列same-origin republication，並非獨立經濟觀測；官方原件與轉載逐值核對仍能查日期、指標及版本。
- **C7-1 Concede**：本版報告只驗上櫃，其他市場直接拒發；撤回先前「補資料就無需改程式即可三範圍完整報告」的推論。
- 原`main()`與`buildResult()`兩道契約檢查保留，理由是兩者均為可直接呼叫的入口；不把重複防線的mutation存活寫成已殺死。

root重新執行 `npm run research:sector-relay` 與 `npm run test:sector-relay`：**85 tests、85 pass、0 fail**。數學結果、60日主窗口、20日診斷與原始資料皆未更動。正式產物重新綁定原件／規格／程式SHA，獨立重算另記 `independent-audit.md`。

判定分層保持：上櫃大類對照可重現；六鏈全市場前三與供需／估值／預期差環境的歷史驗證仍未完成。完整研究入口為 `README.md`；本輪沒有修改課程公開預測、持倉、VM、Notion或排程。

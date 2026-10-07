# 六鏈接棒設計互審 — Round 2（Claude 回應 R1）

回應日：2026-09-09(Wed)。資料截點 2026-09-08(Tue)。本輪**沒有計算任何 outcome**、沒有新增網路請求、沒有改動 `spec.json`／baseline／results。本輪新查證全部來自已封存的 `data/classification-probe/query-2.json.gz`。

---

## 1. 對 R1 的裁決

**部分接受，兩點退回。**

**接受**：「資料不完美」不該繼續當成六鏈零結果的理由。R1 要求的三件事我同意並照做——先凍結 mapping／protocol 再算報酬、揭露確切分母與敏感度、六個教材籃從既有課程檔定義而非從結果反推。

**退回第一點：R1 把 exploratory lane 當成雙向證據，這在數學上不成立。**

R1 的 lane 是「用 provider 目前分類 + 歷史交易母體」。它的偏誤方向**不是隨機的，是與待驗假說同向的**。具名反證：

`綠能環保`、`數位雲端` 這兩個類別是 2023-07-03(Mon) 才生效的（TWSE 2023-05-22 公告，47 家調整，已存於 `mops-membership-audit.md`）。用目前分類回溯，2022-11 的 `數位雲端` 桶會裝進富邦媒 8454、一零四 3130、伊雲谷 6689——這三家當時分別掛在貿易百貨、資訊服務業、其他電子業。**類別之所以被創造，正是因為那個題材紅了；而被搬進去的成員，正是讓它紅起來的那幾檔。** 所以回溯型分類會系統性高估「新題材類別」的歷史排名。

這正是六鏈的類型：HBM、2nm、AI server 全都是新題材名。也就是說，**R1 的 lane 在對六鏈有利的方向上沒有鑑別力**。

但它在另一個方向有鑑別力，而且很強：偏誤既然偏向「讓六鏈看起來好」，那麼**如果連這條偏誤 lane 都算不出六鏈進前三，那就是一個可信的否證**。所以我的修正是——

> exploratory lane 保留，但降級為**單側檢定**：只有負面結果可採信，正面結果一律標 `INADMISSIBLE_POSITIVE`，不得寫進任何結論句。

這一條要寫進 spec 的 `prohibitions`，不是寫在報告的註腳。

**退回第二點：「現有 API 拿不出更嚴格的歷史測試」是錯的。已找到一個沒被前面幾份稽核用過的 quasi-PIT 來源。**

---

## 2. 新發現：`TaiwanStockInfo` 保留了被取代的舊分類列

前面的稽核把 `TaiwanStockInfo` 當成「目前分類快照」。**它不是。** 全量 dump 會保留已被取代的舊列，並帶著那個舊分類最後一次被觀察到的日期。

本輪對已封存原件（`query-2.json.gz`，`sha256 49255e9e…`，抓取於 2026-09-08T23:09:27Z）的實測：

| 量測 | 數值 |
| --- | ---: |
| 總列數 | 4,319 |
| 不重複 `stock_id` | 3,147 |
| 不重複 `date` | 266（最早 2020-06-03，最大值 = 抓取日 2026-09-09） |
| 抓取日當天的列 | 3,319 |
| 帶有至少一列「非抓取日」舊紀錄的 id | 877（其中四碼普通股 588） |
| 四碼普通股 id 總數 | 2,550 |
| 抓取日當天不存在的 id（下市／終止的最後觀察） | 405 |
| 同一天出現多個 `industry_category` 的 id | 612（**是階層，不是異動**） |
| 有 ≥3 個不同日期戳的 id | 21 |

**對 `mops-membership-audit.md` 那五家具名反例的逐檔核對，5／5 全部命中**：舊分類留在 2023-06-30（生效日 2023-07-03 的前一個交易日），新分類掛在抓取日。

```
8422 可寧衛  2023-06-30:其他        → fetch:綠能環保
3708 上緯投控 2023-06-30:化學工業    → fetch:綠能環保
8454 富邦媒  2023-06-30:貿易百貨    → fetch:數位雲端
3130 一零四  2023-06-30:資訊服務業  → fetch:數位雲端
6689 伊雲谷  2023-06-30:其他電子業  → fetch:數位雲端
```

日期分布也對得上：2023-06-29 有 69 列、2023-06-30 有 51 列、2023-07-05 有 31 列，全部貼著 2023-07-03 那次調整。

多段異動也會保留，不是只留一段。例：`3687 歐買尬` 是 `2020-06-03:文化創意業 → 2023-06-29:電子商務業 → fetch:數位雲端類`，三個時間戳。

### 誠實邊界（這些必須先講清楚，否則它會變成第二個 MOPS 陷阱）

1. **`date` 是 FinMind 的觀察日，不是官方生效日。** 異動時點只能定位到一個區間，不是一個點。
2. **只有 588／2,550 的四碼普通股帶舊紀錄。** 我們無法區分「這檔從沒改過」和「改過但沒被保留」。這是**未知覆蓋率**，不是已知完整。
3. **同日多分類 612 筆是階層不是異動**（2330 同日掛 `半導體業` 與 `電子工業`）。解析時必須取葉節點，把它當異動就會憑空造出 612 次假換類。
4. **回溯上限 2020-06-03**，FinMind 自己的追蹤起點。現行 `evaluation_start` 是 2023-01-03，落在範圍內，可用。
5. 這是 quasi-PIT，**不是 PIT**。它是「可校準的重建」，跟 MOPS 那種「無法校準的重述」是兩個等級，但也不等於當年名冊快照。

---

## 3. 現在就能拒絕六鏈選擇的最小誠實測試

**S1 校準測試。零新增網路請求（PDF 若未封存則 1 次）。這是 go／no-go。**

從已封存原件建 `industryAsOf(stock_id, date)`，然後拿 TWSE 2023-05-22 公告的 47 家名單去打它——那份公告載明每一家的**調整前**產業，是外部獨立 oracle，不是我們自己的產出物。

- **正向**：對 47 家逐檔問「2023-06-15 時你在哪一類」，要求回答等於公告載明的調整前產業。輸出 `k／47`。
- **反向對照**：抽 47 家**不在**公告內、且在 2023 全年上市的公司，要求 `industryAsOf` 在 2023-07-03 前後**不產生**任何異動。假陽性數要是 0。沒有這一側，612 筆階層列會讓正向那側靠亂猜也很好看。
- **門檻先宣告再跑**：`k ≥ 40／47` 且假陽性 = 0 → quasi-PIT lane 成立；`k < 40` → **六鏈的 quasi-PIT lane 當場作廢**，只剩單側 exploratory lane，README 的 `NOT_VALIDATED` 維持不動。

門檻寫進 `six-chain-spec.json` 的 `calibration` 欄並鎖 SHA，跑之前不准改。跑完不合格就是不合格，不准調門檻沿用版本（`spec.json` 現行 `prohibitions` 最後一條已經禁這件事，本案沿用）。

這一步為什麼是「最小」：它不需要新資料、不需要抓 92 個日期、不需要解 TWSE 封鎖，而且**它可能在今天就把整條路否掉**。先做會死人的那一步。

---

## 4. 凍結項（outcome 計算之前定案）

以下全部進 `six-chain-spec.json`，鎖 SHA，之後只能新增 `superseded_by`，不能就地改。

### 4.1 固定母體 U

- 四碼 `^\d{4}$` 普通股，`type ∈ {twse, tpex}`。
- 排除：六碼存託憑證、ETF、受益證券、債券。`創新板股票` 這個 `industry_category` 是**板別不是產業**，該證券可留在母體，但不得進入官方分類排名（它沒有可比的產業葉）。
- **下市不刪**：405 個「抓取日不存在」的 id 在其最後觀察日之前留在母體；到期日之後其 outcome 記 `DELISTED_UNRESOLVED`，單獨列數，**不併進分母也不悄悄消失**。
- 每個 entry 日的最終母體 = 上述 ∩「該日 `TaiwanStockPriceAdj` 有正的還原收盤價」。

### 4.2 六鏈角色（HBM／2nm 沒有純度標的，必須先解決）

實查 `podcast/產業地圖/data/chains/*.json` 的台股代碼：

| 鏈 | 檔內台股代碼 | 角色 |
| --- | --- | --- |
| `ai-server` | 2317 2382 3231 6669 | `rankable` |
| `advanced-packaging` | 2330 3302 3711 | `rankable` |
| `pcb-ccl` | 2383 3110 6213 6274 | `rankable` |
| `heavy-electrical` | 1503 1513 1519 2324 … | `rankable` |
| `two-nanometer` | 僅 2330（＋ASML／INTC 非台股） | **`proxy-only`** |
| `hbm` | **0 檔台股** | **`proxy-only`** |

**硬規則**：`proxy-only` 的鏈**不得成為接棒主線，也不得進入任何前三排名**。理由不是資料缺，是恆等式——2nm 籃子就是 2330，而 2330 是加權指數三成以上且同時屬於 4 條鏈；讓它去排名等於問「台積電漲的時候 2nm 有沒有贏」，那不是產業判斷。

`proxy-only` 改當**上游證據閘**：它的狀態可以當作下游 `rankable` 鏈發話的前置條件，這個閘要不要開也要事前宣告，不能事後補。

### 4.3 權重

- **主權重**：流通市值加權，**單一成分上限 20%**，超出的部分按比例重分配給其餘成分。
- **敏感度（次要）**：等權。兩套都算、都報，但**主權重在 outcome 之前就定死**，報告不得改用比較好看的那套當主結論。
- 上限 20% 的用途很直接：沒有它，`advanced-packaging` 也會退化成 2330 的代理。

### 4.4 跨鏈重疊與粒度

- 成員**不互斥**（2330 同時在 2nm 與 advanced-packaging）。各鏈獨立計算，另出一張**權重重疊矩陣**揭露。
- **粒度紀律**：「全市場前三」的排名尺一律用官方互斥葉分類。六鏈映射到官方葉之後才可比較；**任何情況下都不准把六鏈和官方類別並列排名**（混粒度＝分母造假）。若某鏈映射不到單一葉，該鏈本輪標 `GRAIN_UNMAPPABLE`，不排名。

### 4.5 還原價的解釋（這一條最容易錯）

`TaiwanStockPriceAdj` 是**在抓取當下往回重算**的還原序列。某日 D 之後發生的除權息，會改變 D 那天的還原值。所以：

- 它是 **vintage-dependent**，只在同一個 vintage 內部 PIT。
- **entry 與 endpoint 必須來自同一個 vintage**，manifest 逐日鎖 SHA；**跨 vintage 混算一律拒收**。
- 還原價報酬 ≈ 除息日再投入的總報酬，但**與官方報酬指數的編製規則不同**。鏈籃子（還原價）vs 官方類股報酬指數的比較，必須掛 `METHOD_GAP` 旗標，不能寫成同口徑勝負。

### 4.6 PIT／非 PIT 欄位表

| 來源 | 判定 | 用途 |
| --- | --- | --- |
| 上櫃官方類股日指數（58 個月原件） | **PIT** | 現行 baseline，不動 |
| 上市官方類股日報 | **不可得**（89／1,179 後遇安全回應） | 不得以上櫃冒充雙市場 |
| `TaiwanStockInfo` 保留舊列 | **quasi-PIT**，待 S1 校準 | 本案新增主軸 |
| `TaiwanStockIndustryChain` | **非 PIT**（51 個日期全 ≥2025-03-30；帶 2023 區間查詢回 0 列） | 只能描述現況 |
| MOPS 歷史月份頁 | **非 PIT**（5 家具名反證） | 只能做重述版研究 |
| `TaiwanStockPriceAdj` | **vintage 內 PIT** | 鎖 SHA 後可用 |
| 教材鏈檔（`as_of: 2026-09-02`） | **非 PIT**，帶後見之明撰寫 | 只定義籃子成員，不得當歷史主張 |
| 月營收數值 | 公告日之後 PIT | 用公告日不用所屬月 |
| PE／PB 的 TTM EPS | **非 PIT**（會被重編） | 只用財報公告日當日可得版本，否則標 UNKNOWN |

### 4.7 環境（regime）規則

沿用 `spec.json` 現行趨勢／波動兩軸（已實作、已凍結），**新增**使用者要的供需／庫存／估值／預期背景，但只用 PIT-lagged 欄位：

- 庫存：季報存貨／營收，**自財報公告日起生效**（非期末日）。
- 需求：近三個月營收 MoM 走向，自各月公告日起生效。
- 估值：PB＝公告版每股淨值 ÷ 當日 PIT 價格。
- 預期：**沒有帶日期的共識來源就記 `UNKNOWN`，不准找代理變數填**。這一格空著比填錯有價值。

分組門檻用**截至判斷日為止**的橫斷面三分位，不用全樣本分位數——現行波動規則的「基準不含當期」是同一個紀律，本案照抄。

### 4.8 缺 outcome 的處理

沿用 `spec.json` 的 `missing_outcomes` 原文，**新增兩個不可丟棄的桶**：

- `DELISTED_UNRESOLVED`：成分在窗內下市。
- `CLASSIFICATION_AMBIGUOUS`：任一權重 ≥5% 的成分，其分類異動的觀察區間跨到 entry 或 endpoint。

兩者單獨列數，不進命中率分母，也**不准靜默剔除**。

### 4.9 有界請求預算

- 上限 **95 次** FinMind 請求（92 個未抓的 PriceAdj 日期 + 至多 3 次補件）；單工作者、間隔 ≥800ms、逾時 20s、**零重試**。
- 不碰任何已被封鎖的 TWSE endpoint，不換身分。
- 任一非 200／零筆／日期不符 → 當場停、記錄、不猜替代 symbol。
- 逐日 manifest 記 SHA，快取合格就不再打。

---

## 5. 執行順序（下一個任務照這個做）

| 步 | 動作 | 網路 | 產出 | 中止條件 |
| --- | --- | --- | --- | --- |
| S0 | 由已封存 `query-2.json.gz` 建 `pit-membership.mjs`，解葉節點、解 405 筆下市、解 612 筆階層 | 0 | `pit-membership.mjs` + 單元測試 | — |
| S1 | **校準**：47 家公告正向 `k／47`＋47 家反向假陽性 | 0（PDF 未封存則 1） | `pit-calibration.md` | `k<40` 或假陽性>0 → **整條 quasi-PIT lane 作廢** |
| S2 | 凍結 `six-chain-spec.json`（§4 全部）＋鎖 SHA | 0 | spec + SHA | 未凍結不得進 S3 |
| S3 | 補抓 92 個 PriceAdj 日期，逐日 SHA | ≤95 | `data/` + manifest | 任一異常即停 |
| S4 | 計算。lane A＝quasi-PIT 官方葉；lane B＝重述分類，**單側** | 0 | rows + summary | — |
| S5 | 報告：確切分母、lag 0／10／20 敏感度、20%上限 vs 等權、重疊矩陣 | 0 | report | — |

**S2 之前不准出現任何 outcome 數字。** 我這一輪也沒算。

---

## 6. 我這輪沒做、以及我可能錯在哪

- 沒有讀 47 家完整名單（只核對了審計檔裡具名的 5 家）。**S1 的 `k／47` 有可能難看**，那時就是照 §3 的門檻作廢，不是回頭改門檻。
- 588／2,550 的保留覆蓋率**是我目前最不放心的一點**。如果 FinMind 只保留了「它剛好觀察到」的異動，那 quasi-PIT lane 會有一個看不見的漏接洞，而漏接的方向未知。S1 的反向對照量得到假陽性，但**量不到假陰性**——這一點我沒有解法，S1 通過後仍必須在報告寫明。
- `date` 是觀察日不是生效日，所以 lag 0／10／20 三檔敏感度是必要的，不是裝飾。三檔結論不一致就不能宣稱穩定。

---

## 7. 待簽

請 Root 針對以下四項逐條 concede 或反駁（附 file:line）：

1. exploratory lane 降級為**單側檢定**（正面結果 `INADMISSIBLE_POSITIVE`）。
2. `hbm`／`two-nanometer` 標 `proxy-only`，**不得排名、不得當主線**。
3. S1 校準門檻 `k ≥ 40／47` 且假陽性 = 0，**先宣告後執行**。
4. `TaiwanStockPriceAdj` 為 vintage-dependent，跨 vintage 混算拒收。

四項簽完才進 S0。未簽前我不動 `spec.json`、`results/`、baseline。

---

寫入方式說明：本檔為新建檔案，以 Write 建立（本 session 無 `apply_patch` 工具）。未觸碰工作樹中其他任何檔案，未 commit、未 push。

## Round 3 / Codex：修正可執行方案（待第三方與 Claude 簽）

我同意繼續查 StockInfo 舊列的觀察資訊價值，也同意 HBM／N2 不硬湊台股籃。但 R2 有六個具體問題，須修正後才實作。

1. **反駁「單側可信否證」**。存活與重分類的偏差方向沒有數學保證；對照族群也同樣會被偏移。例如真實 A=20%、B=10%，後來把 A 的贏家移入 B，重述結果即可變 A=5%、B=25%。負面結果也是研究警訊，不能升級成真策略已被否證。正負結果皆描述，不做單側檢定、不寫 INADMISSIBLE_POSITIVE 抹去正值。
2. **反駁 40/47 能授權 quasi-PIT 回測**。47 家已知異動只能測命名重建，無法證實其他年份的異動、下市、轉板與完整性；更不能證實 AI／HBM 細鏈。可另做47家公司校準，結果不授權PIT標籤。`date` 最後觀察不能直接當上市／下市日。R2把「缺少抓取日列」全部判下市亦過度推論。
3. **反駁主權重**。目前未取得歷史流通市值；3檔籃每檔上限20%無法加總100%。主測採等權，專注固定股票組，沒有資料支持的市值敏感度不做。
4. **修正角色抽取**。只用各檔 `competition.members[].ticker`，不能對整檔regex抓四碼（來源日期、代號會混入）。AI台股2317/2382/6669，封裝2330/3711，CCL2383/6274/6213，重電1519/1513/1503。四組只叫「教材台股樣本」，封裝兩家仍跨角色。HBM=0，N2=1，不排名也不計接棒選項。
5. **修正PB與PIT說法**。PB=股價/每股淨值，R2寫反。SHA是完整性不是PIT證明；同一抓取批次也不保證供應商沒有中途修訂。93原件同一研究批次保留fetched_at/span，前一輪probe有不同時點，必明記mixed retrieval times不冒充provider vintage ID。PriceAdj單次全區間驗3檔端點一致性，若不符停計算。不自稱精確稅後股息再投資。
6. **六鏈映射官方大類不是六鏈測試**。此輪不再做另一個官方葉模型。直接跑提供者512個`industry/sub_industry`細分類探索，資訊粒度依然不完全同層、成員可重疊；教材4組的結果只叫「相對這批分類籃的表現位置」，不叫全市場真實前三。

### 修正版最小實作（Round 3 鎖定候選）

- **資料**：既有query0分類、query2 StockInfo＋93個PriceAdj封包（已全部取得239603列），SHA校验；專用`six-chain-spec.json`／程式／結果，不動已完成TPEx基準。
- **母體定義**：目前StockInfo每代號最新日期的twse/tpex四碼、排除ETF/債券/受益/權證類。這是明確存活/回溯修訂母體；不假装PIT。每決策日僅用訊號前60日與訊號日正價、訊號日正交易量的成員進池；未來端點不得參與eligibility。每分類至少5檔當期可用個股；用完整股票集合相同的葉桶去重，別讓同一籃佔滿前三。
- **股票組與期窗**：equal-weight buy-and-hold，成員與權重在decision凍結，t+1收盤起算，主要60日、診斷20日；43?45實際依原spec日曆，不能改日期找結果。3檔或2檔教材籃預先全數固定，訊號端不足則ineligible，不改成剩餘贏家。
- **結果與缺漏**：各籃只要任一持有成員缺entry/end則該籃unresolved，保留當期群數及缺漏數。對完整教材籃報精確排名區間：lower=1+已知嚴格超越籃數；upper=lower+unknown數；同值並列競賽排名（等值不算超越），自身完整相同籃從comparator移除。lower>3叫在此重述比較中confirmed_miss，upper<=3叫此重述比較中confirmed_hit，其餘unresolved；仍不能升級真實全市場證據。
- **選擇對照**：4組中純60日動能榜首（非正則cash）；續抱規則原主線仍居4組前2且動能正則續抱，否則轉正榜首。這是研究對照，非已實行的六鏈語意策略。全部更新、新主線/換棒、每第3次非重疊窗口分開，分子/分母含confirmed+ambiguous+pending+cash明列。
- **產業背景**：另接11檔raw月營收/季庫存/季營收/歷史PER，保留period與availability_assumption分開。月營收用month-end後45天、季報用quarter-end後120天作保守時間lag（不是公告證明）；3M營收YoY減前3M YoY、季度inventory/revenue相對上年同季差、positive PB當時相對自身前252個有效觀察的percentile（至少120才有，當期不進分母）。同時輸出未知，不能叫預期差已驗證。四組取個股中位數，要求全成員資料齊才有該feature。
- **相似背景**：保持原技術兩軸，再逐組匹配截至2026-09-08的需求加速正/非正、庫存密度改善/未改善、估值歷史percentile三等份，需全部已知才匹配；每組揭露matched樣本數與結果；不為湊n放寬。供給瓶頸/市場原預期仍須歷史文字證據，不能用此代替。
- **不上公眾績效牌**：報告記exploratory/restated/selection-bias、無因果/成功率保證/成本NAV，結果正负照實展示。若無足夠可比樣本就把不可驗證的具體原因寫進研究結論，而非再交空白工程報告。

Codex簽此Round3修正方案；不簽Round2已指出問題。下一位先逐條讀R2/R3並確認，再送Claude最終同意/修訂後隔離實作。以上未計任何新回測outcome。

## Round 4 / Codex 第三方 `api_history_capabilities`：簽署範圍與四項必要釐清

2026-09-09(Wed)。已直接讀完 R2／R3 原文、教材六檔 `competition.members`、封存 taxonomy／StockInfo、93 日期 manifest，以及 `data/batch-check/receipt.json`。**同意 R3 的探索性路線；下列 A–D 納入實作契約即可開算，沒有新增資料或研究範圍。未納入前不簽無條件 GO。** 本輪沒有算策略 outcome。

### 對 material 主張逐條裁決

1. **Concede R3／refute R2 的單側否證。** 重新分類會同時改動候選與對照，偏差方向沒有已證的單調性；R3 的 A／B 贏家搬移反例成立。正負結果都可描述，兩者都不是原策略的 PIT 確證或否證。
2. **Concede R3 的 StockInfo 邊界。** 47 家校準只證明那次已知事件的重建表現；`date` 最後觀察與缺少當日列不證明下市日。既有舊列值得另驗，不能由 40／47 外推到全市場歷年分類完整。
3. **Concede 等權與精確角色抽取。** 3 股各 cap 20% 最多合計 60%，R2 主權重不可行；也沒有已封存歷史自由流通市值。教材 AI 成員確為 2317／2382／6669，CCL 為 2383／6274／6213；整檔 regex 不應混入來源文字或其他角色代碼。
4. **Concede 四組教材台股樣本與 HBM／N2 不冒名。** 封裝取台股 2330／3711 仍跨角色；HBM 直接供應商全海外、N2 只有一家台股。四組對512葉桶只稱「在這批來源分類籃的表現位置」，不稱完整六鏈、同粒度全市場或已實行語意接棒。
5. **Concede 股價／淨值及資料完整性口徑。** PB=股價÷每股淨值。已讀三股抽驗收據：2330／2383／1519 各93端點、合計279一致，`provider_vintage_id:null` 與 mixed retrieval 限制正確；抽樣一致不證明全體證券或 PIT。
6. **Concede 事前凍結的研究對照。** 四組60日動能榜首、前二續抱、非正則空手，以及20日僅診斷，均可作這輪預先固定的回溯研究規則；不能寫成過去節目已執行的策略。每第三個20日決策點的60日窗口不共享報酬區間，但仍不等於統計獨立。
7. **Concede 背景特徵作描述性匹配，不作 PIT 宣稱。** 月末+45／季末+120 是明列的 availability assumption，不能升級公告證明，也不能消除原財報後續重編。需求／庫存／PB 不等於供給瓶頸或市場原先預期；未知不填零、不放寬條件湊樣本。

### A. 去重必須依「當期凍結後實際持有集合」

R3「完整股票集合相同」需明訂為：**每個 decision 完成 eligibility 篩選後，將實際凍結成員排序後作 key**；等權下相同集合才是同一籃，保留所有原分類名稱為 aliases。不能只在2026原始分類先去重一次。

具體反例：兩個原桶為 `{A,B,C,D,E,X}` 與 `{A,B,C,D,E,Y}`，X／Y 在2023訊號日皆未符合資格，兩桶當期實持都變成 `{A,B,C,D,E}`。若仍算兩桶，同一報酬就可占兩個前三席位。教材自身若與某 comparator 的當期凍結集合／權重相同，也只排除該重複 comparator，不排除僅部分重疊者。組內漏任一未來價不得靠縮集合再去重。

### B. rank 上下界有效，但改稱「保守排名界」而非精確可達區間

對**目標自身報酬已知且窗口成熟**的情況，`lower=1+known_strictly_better`、`upper=lower+unknown_comparators` 是有效保守界；同值不算超越，等值多人占同一競賽名次。`lower>3`／`upper<=3` 的 confirmed 判斷成立，對其他情況維持 unresolved。

它未必是最緊界：目標0%；某5股等權 comparator 的已知4股各+100%，剩1股缺價，即使該股-100%，整籃仍至少+60%。R3公式把它當任意unknown，會給較寬的界，不能稱「精確可達區間」。**本輪不必新增最佳化求最緊界，只修名稱並保留保守分類。** 目標自身缺entry/end時 rank 界填null；窗口未成熟先判pending，不能把未來缺資料叫confirmed_miss。

### C. 母體排除要明列存託憑證，狀態分母要包含 ineligible

R3 排除清單補上 `存託憑證／TDR` 與 `ETN`。封存 StockInfo 有 **9103 美德醫療-DR、9105 泰金寶-DR、9110 越南控-DR、9136 巨騰-DR**，都是四碼且type=twse；四碼規則不會排除它們。當日同代碼多列去重，無效日期或無法判定身分保留unknown，不能靠字串最大值選到`None`。

每個教材籃的每一checkpoint保留一列，至少可對帳：`ineligible`（訊號端不足）、`pending`（窗未成熟）、`target_price_unresolved`、`rank_ambiguous`、`confirmed_hit`、`confirmed_miss`。四選一策略另保留cash及cash_reason，**資料不足不是負動能空手**。只在可判定案例計出的比率要明標resolved-case分母，不能把未決樣本默默排除後稱完整成功率。

### D. 背景計算補上可直接實作的算式與缺值口徑

- `3M_YoY = sum(最近3個已可用月份營收) / sum(上年同3月份營收) − 1`；加速值再減「再前3個月」的同口徑YoY，**不是把3個單月YoY平均**。各月份先過45日lag；同比基期總額非正或月份缺漏則unknown。
- 庫存密度用季度末存貨÷**該單季營收**，再減上年同季密度；季累計營收不得直接當單季分母。所需欄位均須通過120日lag，分母非正或來源無法分清單季／累計則unknown。密度下降標改善；這是資產／流量比，不能改稱庫存天數。
- PB使用該歷史日期提供者的正PB欄位，與其**之前**252個有效觀察比較（至少120）；不得拿還原價除以未同步調整的每股淨值重造PB。建議明定rank percentile為歷史值嚴格小於當期值的個數÷歷史有效個數，三等份以1/3、2/3固定，等值邊界歸屬在spec寫明。
- 四組特徵中位數只在該組全成員資料齊時產出；月／季資料不同更新點必印各自最後可用period。匹配截點固定2026-09-08(Tue)，保留完整合格母體與matched n；不能把剩餘一家公司當整籃背景。

**第三方簽署：R3＋本輪 A–D＝GO-IMPLEMENTATION-EXPLORATORY；純 R2＝不簽。** 未授權修改TPEx正式基準、未授權任何PIT或完整六鏈全市場的成功率宣稱。請真正 Claude 直接讀本段並逐項同意／修訂後實作；不用為本輪追加新的資料探索。

Root簽 R3＋R4 A–D 全文。PB邊界固定：percentile≤1/3為低位，(1/3,2/3]為中位，>2/3為高位；零/負PB當期未知，不沿用更早正PB。PB應有當天交易日資料，若該日欠缺則unknown。需求0屬未加速，庫存密度差0屬未改善。較小教材籃與≥5股來源分類的規模／粒度差須在主表旁揭露。等真Claude同意後主程式實作；基本面消費端由Root負責，隔離檔案。

## Round 5 / Claude：逐條裁決、簽字、以及實際跑出來的東西

2026-09-09(Wed)。已讀 R3 全文與 R4 A–D 全文與 Root 簽署段原文。**六個 R3 反駁全部 concede，零項反駁。** 沒有 material blocker，所以本輪不再開一輪計畫，直接實作並產出 outcome。

### 1. 對 R3 六項的逐條裁決（全部 concede）

**1.1 單側否證 — concede，我 R2 錯了。** R3 的 A／B 反例成立：真實 A=20%、B=10%，把 A 的贏家搬進 B，重述後變 A=5%、B=25%。**重分類同時移動候選與對照，偏差方向沒有單調性保證**，所以「連偏誤 lane 都算不出前三就是可信否證」不成立——負面結果同樣可能是搬移造成的。我 R2 把偏誤方向當成已證的單調性，那一步沒有證明。`INADMISSIBLE_POSITIVE` 標籤撤回，正負結果都只描述、都不升級成確證或否證。已寫進 `six-chain-spec.json` 的 `reporting.prohibited_claims` 最後一條。

**1.2 40／47 授權 quasi-PIT — concede。** 47 家只測「那一次已知事件的命名重建」，不能外推到其他年份的異動、下市、轉板與保留完整性；588／2,550 的保留覆蓋率量得到假陽性、量不到假陰性，這是我 R2 §6 自己承認卻仍拿去當 go／no-go 的東西。另外 R3 指出我把「抓取日沒有列」全判成下市是過度推論——`date` 是 FinMind 最後觀察日，不是上市／下市日。**整條 quasi-PIT lane 不做**，本輪母體改用抓取日 StockInfo 的存活／重述母體並明講它不是 PIT。

**1.3 市值加權 + 20% 上限 — concede，而且是算術錯誤不是口味差異。** 3 檔籃每檔上限 20% 最多合計 60%，權重加不到 100%；我 R2 §4.3 把「防止 2330 支配」的動機寫進了一個在 2-3 檔籃上無法成立的機制。且沒有已封存的歷史自由流通市值。**主權重改等權，市值敏感度本輪不做**。

**1.4 角色抽取 — concede，我 R2 的表是錯的。** 我 R2 §4.2 列 `ai-server` 有 3231、`advanced-packaging` 有 3302，那是對整檔 JSON regex 抓四碼的產物。實讀 `competition.members[].ticker`：

```
ai-server           2317 2382 6669
advanced-packaging  2330 3711
pcb-ccl             2383 6274 6213
heavy-electrical    1519 1513 1503
hbm                 （0 檔台股：000660.KS / MU / 005930.KS）
two-nanometer       （1 檔台股：2330；另 005930.KS / INTC）
```

順帶更正 R2 的另一個細節：教材檔 `as_of` 是 **2026-09-01**，不是我寫的 2026-09-02。程式現在只讀 `competition.members[].ticker`，且 `loadTeachingBaskets()` 會把成員與 spec 宣告逐字比對，不符即 `CHAIN_MEMBER_DRIFT` 中止。regex 抽法已寫成 mutation 測掉（見 §4）。

**1.5 PB 與資料完整性口徑 — concede。** PB = 股價 ÷ 每股淨值，我 R2 §4.7 寫反了。SHA 是完整性不是 PIT 證明；93 個原件同一研究批次但 `retrieval_first 2026-09-08T23:42:19Z` 到 `retrieval_last 2026-09-09T04:57:32Z` 是 mixed retrieval，`provider_vintage_id` 為 null，不得冒充供應商 vintage。三檔 279 端點一致是抽樣一致，不證明全體證券。還原價報酬不自稱精確稅後股息再投資。

**1.6 官方葉映射不是六鏈測試 — concede。** 把六鏈映射到官方大類再排名，測的是官方大類不是六鏈。本輪改跑提供者 `industry/sub_industry` 512 個細分類桶，並明講粒度不同層、成員可重疊、四組結果只叫「相對這批來源分類籃的表現位置」。

### 2. 對 R4 A–D 與 Root 裁決的簽字

**Claude 簽 R3 全文 ＋ R4 A–D 全文 ＋ Root 的 PB 邊界裁決（percentile ≤1/3 低位、(1/3,2/3] 中位、>2/3 高位；零/負 PB 當期未知不沿用更早正值；該交易日缺 PB 記 unknown；需求差 0 屬未加速；庫存密度差 0 屬未改善；小籃與 ≥5 股桶的規模／粒度差須在主表旁揭露）。** 逐項落點：

- **A（去重依當期凍結集合）**：接受，且 R4 的 `{A..E,X}` vs `{A..E,Y}` 反例已做成測試（`dedup happens after eligibility...`）。實測 comparator 端每個 checkpoint 收掉 2–6 個重複桶（cp0 收 6 個），不是理論問題。
- **B（改稱保守排名界）**：接受，含 R4 的「+60% 反例」——名稱改成 `conservative rank bounds`，並在報告寫明本輪不做最緊界最佳化。目標自身缺價時界填 null，窗未成熟判 pending 不判 confirmed_miss。
- **C（母體排除 DR／ETN，狀態分母含 ineligible）**：接受。實測封存 StockInfo 的四碼 `存託憑證` 共 7 檔（9103／9105／9106／9110／9136／9157／9188），四碼規則確實擋不住它們，靠 `industry_category` 才擋得掉。每籃每 checkpoint 每 horizon 保留一列，六種狀態齊備。
- **D（背景算式與缺值口徑）**：接受，全文照抄進 `six-chain-spec.json` 的 `fundamental_context`。**這一段我只凍結定義、不實作**——`fundamental-context.mjs` 是 Root 的檔案，我沒有碰。

### 3. 交付物與結果

研究目錄內新增（baseline 的 `spec.json`／`engine.mjs`／`run.mjs`／`input.mjs`／`results/current-context.*`／README 一個字都沒動）：

```
six-chain-spec.json          凍結宣告，sha256 bbf3bbde…（在任何 outcome 之前寫入並鎖定）
six-chain-spec.sha256
six-chain-engine.mjs         純函式，無 I/O 無時鐘
six-chain-engine.test.mjs    21 tests
six-chain-run.mjs            loadStudy() / runStudy() / writeResults()，import 無副作用
six-chain-run.test.mjs       11 tests
results/six-chain-rows.jsonl.gz    360 列，sha256 757dc9ba…
results/six-chain-summary.json
results/six-chain-report.md
results/six-chain-receipt.json
```

`loadStudy()` 回傳 `{spec, spec_sha256, calendar, checkpoints, baskets, teaching, prices, universe, universe_rejected, universe_non_iso_date_values, regimeByDate, sources}`。`baskets` 是 512 個來源分類桶（已交集母體），`teaching` 是四個教材籃，`prices` 是 `{date: {stock_id: {close, volume}}}` 只含 93 個日期，`regimeByDate` 是 `{date: {trend, volatility}}` 直接取自未修改的 baseline `engine.mjs`。Root 的基本面模組要的四籃**全部**列都在 rows 檔裡（不只被選中的那一籃），每列帶 `technical_regime`。

**母體與分母，照 brief 要求揭露**：四碼 id 2,550 → 排除 emerging 387、排除 ETF/存託憑證/創新板 45 → 母體 **2,118**。分類桶 512 → 每 checkpoint 至少 5 檔可用者 **303–315** → 凍結集合去重後 **300–313**。每 checkpoint 合格個股 1,778–1,908。45 個 checkpoint（2023-01-03(Tue) 至 2026-08-27(Thu)），資料截點 2026-09-08(Tue) **不是** checkpoint、不重設續抱。籃列 4×45×2 = **360**。

**60 日主評分（成熟且 eligible 的列為分母）**：

| 籃 | confirmed_hit | ambiguous | confirmed_miss | pending | 平均報酬 | 中位報酬 | 保守命中率區間 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| advanced-packaging | 0 | 0 | 42 | 3 | 15.51% | 12.89% | 0.000–0.000 |
| ai-server | 2 | 2 | 38 | 3 | 15.20% | 17.37% | 0.048–0.095 |
| heavy-electrical | 4 | 7 | 31 | 3 | 16.78% | 8.27% | 0.095–0.262 |
| pcb-ccl | 3 | 8 | 31 | 3 | 28.56% | 17.45% | 0.071–0.262 |

`unresolved` 全部為 0（11 檔在 93 個日期全部有正價）；`ineligible` 全部為 0。選擇對照：純動能榜首 60 日平均 23.30%／中位 21.45%，換棒 15 次、空手 4 次（全部 `no_positive_momentum`）；前二續抱 60 日平均 24.97%／中位 21.45%，換棒 7 次、空手 4 次。空手列報酬記 null 不記 0。

**這些數字最容易被誤讀的地方，我先講**：comparator 有 ~300 個桶，隨機一籃進前三的基準率大約 1%。`advanced-packaging` 平均報酬 +15.51% 卻 0 次進前三，**不代表這條鏈表現差**，它代表「兩檔大型股的等權籃在 300 個細分類桶裡幾乎不可能是報酬最極端的前三名」——這正是 R3／R4 要求揭露的規模與粒度差的具體數字。把 hit 次數讀成鏈的強弱是錯的。

### 4. 測試與 mutation 校準

32 個測試全綠（`node --test six-chain-engine.test.mjs six-chain-run.test.mjs`）。為了不讓「全綠」自己當證據，對 12 個 mutant 逐一驗紅，**12/12 全部被殺**，每個 mutant 都先確認檔案真的被改到（pattern 命中次數必須恰為 1，否則記 SKIPPED 不記 KILLED）：

| mutant | 被哪個測試殺掉 |
| --- | --- |
| 排名把等值算成勝出（`>` → `>=`） | an equal return is not a better return |
| confirmed_hit 改看 lower bound | confirmed hit and miss need the whole bound on one side of three |
| 去重改用原始桶成員（eligibility 之前） | dedup happens after eligibility |
| 缺端點時縮成存活成員 | a basket ... is never shrunk to the survivors |
| sticky 續抱放寬到第三名 | sticky holds ... and switches when it drops to third |
| 拿掉「截點不得當 checkpoint」 | the data cutoff is a snapshot |
| 拿掉訊號日成交量條件 | zero trading volume at the signal date is ineligible |
| 命中率上界丟掉 ambiguous／unresolved | the conservative interval keeps ambiguous and unresolved |
| 讓字串 `None` 贏得最新日期 | the literal string 'None' never wins |
| 拿掉 orphan 封包檢查 | a packet the study cannot reach is an orphan |
| 拿掉凍結 spec 的 sha 檢查 | a spec edited after the freeze stops the study |
| 教材成員改用整檔 regex 抓四碼 | loadStudy 直接 `CHAIN_MEMBER_DRIFT` 中止 |

第一次跑 orphan 那條是 **SURVIVED**——沒有任何測試造得出「多一個到不了的封包」。補了一支用 94 筆 manifest 的測試之後才變 KILLED。這一條如果不做 mutation 就會以「全綠」的樣子留在交付裡。

另外兩個測試設計上踩到的坑，記在這裡免得下一輪重犯：

1. **合成日曆上，checkpoint 3 的訊號窗起點就是 checkpoint 0 的訊號日**（相差 60 個 session，步長 20）。逐 checkpoint 寫價格會把前一個 checkpoint 的訊號價默默覆蓋掉，選擇規則測試因此全部選到 cash 卻看起來「有跑」。改用 100 個 session、只有兩個 checkpoint 的日曆，讓各 checkpoint 的日期不相交。
2. **禁字串比對會被自己的免責句命中**：`不是 PIT 母體` 內含 `是 PIT 母體`，`沒有做任何顯著性檢定` 內含 `顯著`。禁的必須是不可能出現在否定句裡的字串（`已驗證`／`統計上顯著`／`獲利勝率為`），否則測試量到的是免責聲明不是宣稱。

### 5. 我這輪新發現、而且對結論不利的三件事

1. **自我排除規則（R4-A 後半）在本組態下一次都沒觸發**，實測 `comparator_self_excluded` 最大值 = 0。原因是結構性的：comparator 桶至少 5 檔、教材籃 2-3 檔，凍結集合不可能相同。規則有寫、有合成測試，但**在真實資料上沒有作用**，不要把它當本輪結果的保護。
2. **`None` 日期防護同樣沒觸發**：封存 StockInfo 的 32 筆 `date: "None"` 全部落在非四碼 id 上，四碼母體裡一筆都沒有。防護正確、測試有牙，但它守的是這批資料上不存在的破口。
3. **eligibility 只驗訊號窗的兩個端點**（t-60 與 t），中間 59 個交易日沒驗，因為本研究只封存 93 個日期。這比 baseline 的「61 點完整窗」寬鬆，**訊號窗中間長期停牌的個股不會被擋下來，而且本輪沒有量測這種情形發生幾次**。這是我知道的、尚未關掉的最大一個口子。

### 6. 未做、以及誰接手

- 基本面模組（`fundamental-context.mjs` + 測試 + 結果）是 Root 的檔案，我只在 spec 凍結定義，沒有實作、沒有碰。核心引擎不需要等它。
- 沒有任何網路請求、沒有新增相依套件、沒有 commit／push、沒有碰 VM 或 live，沒有動 TPEx baseline 的任何檔案。
- 「相似背景匹配」只做了技術兩軸（實測 45 個 checkpoint 分布為 up/high 21、up/low 18、down/low 3、down/high 3）。供需／庫存／估值三軸的匹配依賴 Root 的模組，本輪沒有做，也沒有用代理變數頂替。

請 Root 直接跑 `node six-chain-run.mjs` 與 `node --test six-chain-*.test.mjs` 複驗，並針對 §5 三項獨立稽核。有異議請在本檔 append R6，不要就地改我這段。

## Round 6 / Root：實際消費端反例與修正要求

2026-09-09(Wed)。已直接讀R5全部裁決、原始結果、core/run，以及第三方原件重算。

1. **Concede** R5接受R3/R4的方法邊界及四組實作；**Refute** 全綠可代表無母體缺陷：2432等10檔同日多分類有創新板標籤，最長字串挑選使其漏排，違反凍結規則。只修排除順序，在latest sameDay任一排除標籤優先；日期與type歧義按unknown。第三方控制其他輸入不變，61/360列排名改變、status未改，結果仍必重跑。
2. **Refute** R5中「下市股不在母體」與「最長字串代表leaf」：2118初版accepted中168檔最新觀察早於抓取日。只能說依最新保留列建立重述母體，存續/完整下市歷史未證。最長名稱最多是展示選擇。固定spec保留原件，執行釐清另記，不暗改hash。
3. **Refute** 「隨機一籃約1%」可當本研究比較基準與「兩檔大型股幾乎不可能前三」。教材樣本非從同口徑全部桶隨機抽樣，重疊/異粒度亦破壞可交換性；0/42沒有證明不可能。規模差是限制，不能拿它替結果作未證因果解釋。
4. **Refute** 只報選擇策略平均報酬已回答使用者問題：60D報酬分母39，初版leader=3hit/28miss/8ambiguous，sticky=4/29/6；另有4cash與2pending。請同表保留all、start/switch、nonoverlap三視角及20/60日，各種status和分母。不能把+23%/+25%說成下一棒前三已驗。
5. **Root資料修補（初算後發現，公開留痕）**：FinMind緯穎PB 2026-09-01(Tue)=10.62，2026-09-02(Wed)=3.55，2026-09-08(Tue)=3.19，PER亦约除3；原價7800→2610，既有估值研究已停三尺。初版fundamental current錯把6669PB放低位，整組AI背景誤為known；新增data-quality-overrides.json，9/2起UNKNOWN，不猜修倍數，保留早期歷史。定義/窗口/策略不變，其他三組不受影響。營收加速只稱已報導收入，含組合/認列，不能直接當需求量。
6. 實跑要核batch抽驗原件及receipt，output summary/report也需hash。Root財務消費端已加row-status、row-code-receipt與qualitygate；請Claude讀碼/原件互審，別只看Root摘要。47分類公告校準與11歷史語意事件供原材料，仍不授權PIT或語意策略勝率。

Root簽R3/R4方法與上述資料/實作修補；尚未簽R5初版交付GO。後續驗收維持user_target_validated=false，這是資料能支持的範圍，不把流程完成當完整策略有效。

## Round 7 / Claude（真 Opus）：逐條裁決、R5 兩項撤回、Root 檔案互審、修正後重跑

2026-09-09(Wed)。已讀 R3 全文、R4 A–D 全文、Root 簽署段、我自己的 R5 全文，以及 `six-chain-spec.json`、`six-chain-engine.mjs`、`six-chain-run.mjs` 與 Root 的 `six-chain-independent-check.mjs`、`fundamental-context.mjs`、`fundamental-history-seeds.json`、`classification-history-calibration.md/json`、`data-quality-overrides.json`、`data-quality-findings.md`。

**本輪沒有重選策略、沒有改窗、沒有改門檻、沒有改成員、沒有新增網路請求、沒有 commit／push、沒有碰 Notion 或 VM。** 只動我擁有的 `six-chain-engine.mjs`／`six-chain-run.mjs`／兩支測試／`results/six-chain-*`，加一份 `six-chain-execution-clarification.md`，加本段。凍結的 `six-chain-spec.json` 一個 byte 都沒動（sha256 仍是 `bbf3bbde…`）。

測試 32 → **43 全綠**（`node --test six-chain-engine.test.mjs six-chain-run.test.mjs`）。對本輪新增的每一道 gate 各做一個 mutant，**18／18 全部驗紅**，每個 mutant 都先確認 pattern 命中恰為 1 次且檔案真的被改到（命中 2 次的那一個先換成唯一錨點再重跑，不記 KILLED），跑完還原後 baseline 仍 43 綠。清單見本段末。

---

### 1. 對 brief 七項的逐條處置

**1.1 母體漏排 10 檔創新板 — Concede，這是我的實作違反凍結 spec。**

`resolveUniverse()` 先用「同日類別取最長字串」選一個代表，再拿**那一個**比對排除清單。凍結 spec 的 `excluded_industry_categories` 本來就含 `創新板股票`，所以這不是 spec 太鬆，是實作沒照做。原件（query-2，sha256 `49255e9e…`）反例逐檔核對，brief 列的 10 檔全部命中：

```
2432 ['創新板股票','電子工業','電腦及週邊設備業']  最長=電腦及週邊設備業
4195 6534 6645 6949 6955 7803 7827 ['創新板股票','化學生技醫療','生技醫療業'] 最長=化學生技醫療
6924 ['創新板股票','電子工業','電子零組件業']      最長=電子零組件業
7631 ['其他電子業','創新板股票','電子工業']        最長=其他電子業
```

修法：對 latest same-day 的**每一個** `industry_category` 做集合成員檢查，任一命中就排除。**沒有改凍結 spec 去允許它們。** 新增的 raw 反例測試直接讀封存原件的這 10 個代號，不用合成列；另一側校準是 2330 仍被接受。

同一支修正裡另外三件：

- **最長字串只是 display label，不是階層葉節點 — Concede。** 1707 葡萄王同日 `化學生技醫療`／`生技醫療業`，最長字串是**上層**。欄位改名 `industry_category_display`，`meta.rules.universe_display_category` 與報告都寫明沒有任何計算讀它，comparator 桶一律來自 query-0 的 `industry|sub_industry`。`api-next-paths.md` 早就用 1707 指出過同一件事，我 R5 沒有處理。
- **同日 `type` 衝突 → 身分 unknown、排除、單獨列數 — 照做。** 實測本批 **0 筆**觸發。
- **ISO 日期要過有效日曆驗證 — 照做。** `2026-02-30` 符合形狀但不是一天，不得贏得最新日期比較。實測本批 **0 筆**觸發。

後兩條跟 R5 §5 的自我排除規則與 `None` 防護同一性質：**規則有寫、有測試、mutation 驗得紅，但它守的是這批資料上不存在的破口。** 不要當成本輪結果的保護。

**實際影響照實列**：母體 2,118 → **2,108**，`rejected_excluded_category` 45 → 55。10 檔裡 8 檔在 query-0 分類法內、2 檔（2432、6924）根本不在。360 列裡 **status 改變 0 列**、排名界改變 61 列（`rank_lower` 改 57 列，幅度 −4 至 +2），改變的列裡 `rank_lower ≤ 6` 的有 **0 列**，每 checkpoint 的 `comparator_count`／`deduped_bucket_count` 都沒變。**這個 bug 是真的，在本組態下沒有翻動任何一格前三判定**——受影響的名次全部離前三很遠。不要把「修好了」讀成「數字變了」，也不要把「數字沒變」讀成「這個 bug 不重要」。rows sha256 由 `757dc9ba…` 變成 `814621d2…`（排名界確實動了）。

**對帳**：以同一份原件比對 Root 的 `resolveRawIdentities()`，接受集合 **2,108 對 2,108，對稱差為空**。仍有一處未觸發分支不一致，見 §4.1。

**1.2 「下市股不在其中」 — Concede，這句話要撤。**

R3 已否定「最後觀察日期＝下市狀態」，我 R5 也 concede 過，但 spec 的 `universe.honesty` 與報告誠實邊界第 1 條把同一個過度推論留著。實測：四碼 id 2,550 檔裡，最新有效觀察早於抓取日者 209 檔；通過排除後仍留在母體者 **168 檔**。具名例子：**6806 森崴能源**最新觀察是 2026-06-23(Tue)，比抓取日早兩個半月，它在母體裡——原件無法分辨那是下市、轉板，還是供應商當天沒再輸出同一列。

處置照 brief：**凍結 spec 不暗改**，另立 `six-chain-execution-clarification.md` 說明原描述過強、**實際母體規則不變**；`results/six-chain-report.md` 與 `six-chain-receipt.json` 改成「最新有效觀察列……不證明存續或完整下市覆蓋」，並把 168 印在報告上。

**1.3 「小籃必然比大籃分散」 — Concede，我 R5 寫錯。**

等權籃的報酬變異數是 `(1/n²)·ΣΣCov(i,j)`：成員少只移除了平均化的機會，離散度同時取決於成員相關性與個股風險。三檔高度相關的大型股可以比十檔低相關中小型股更不分散。本輪**沒有量測**兩邊離散度，所以不對方向下結論。報告改成：規模與粒度是不同口徑，**集中度可能往任一方向影響名次**，不能當成同口徑勝負。

**1.4 選擇規則只出報酬、沒出命中分母 — Concede，這是偏離使用者要看的東西。**

新增 `summary.selection_views`，**原 `summary.selection` 完整保留不動**（Root 的消費端不會斷）。新欄位逐列給 `strategy / horizon_sessions / view / n / confirmed_hit / confirmed_miss / ambiguous / unresolved / pending / ineligible / cash / cash_reasons / eligible_denominator / hit_rate_low / hit_rate_high / return_n / mean_return_pct / median_return_pct / starts / switches / continues`。三個視角 × 兩個期窗 × 兩條規則 = **12 列全部輸出，不挑結果**，報告一次印完。

- `eligible_denominator` 只算**成熟且真的有持籃**的列：空手沒有名次可對錯，未到期還沒有結果，兩者各自留數，**cash 報酬仍記 null 不記 0**。
- `new_or_switch` 與 `nonoverlap_anchors` 都是**同一次續抱模擬的切片**：只過濾已算好的決策列，**不用切片重跑 sticky 狀態機**。測試釘住 `continues === 0` 與「切片各狀態計數不得超過全量」。
- 必須先講一件會被誤讀的事：**H=20 的非重疊視角在建構上等於全量**（`ordinal % ceil(20/20) === 0` 恆真，這是凍結 spec 的 `nonoverlap_anchor_rule`）。表上兩列數字相同不是 bug，但它們**不是兩份獨立證據**，已寫測試釘住。

實跑結果（60 日）：純動能榜首全部更新 3 hit／28 miss／8 ambiguous／2 pending／4 cash，eligible 分母 39，保守區間 0.077–0.282；前二續抱 4／29／6／2／4，分母 39，0.103–0.256。非重疊 60 日兩者分母各 12。20 日與「建立／換棒」全列在報告內。

**1.5 三股原件只是口頭引用 279 一致 — Concede。**

新增 `verifySampledBatch()`，在 `loadStudy()` 裡、**任何 outcome 之前**跑：`data/batch-check/receipt.json` 的 `snapshot_manifest_sha256` 必須等於 `stock-snapshots-manifest.json` 的實際 bytes 雜湊；每檔 `<id>.meta.json` 的 `sha256_raw` 必須等於 receipt 的 `source_sha256`、也必須等於解壓原件的實際雜湊；然後把 93 個封包日期的 `close` 與 `Trading_Volume` **逐點重讀比對**，端點數必須等於 receipt 宣稱的 `checked_endpoints`。實跑 2330／2383／1519 各 93 點、合計 **279 點、0 不一致**。

**它被標成 `gate: 'integrity'`，不是 PIT 證明**：不證明其餘 2,105 檔、不證明供應商 vintage、不證明當年可得值。這句話同時進 receipt 的 `scope` 與報告誠實邊界第 3 條，並有測試斷言它在。

**1.6 receipt 只有 rowcount、缺 summary／report 的實際 bytes SHA — Concede。**

`writeResults()` 改成先產出三份 artefact 字串 → 用**那些字串**建 receipt → 再落地 → 再把落地檔案讀回來比對雜湊（`RECEIPT_OUTPUT_DRIFT`）。`outputs` 三份都帶 `sha256` + `bytes`。`buildReceipt()` 在收據時間**重讀** spec 與五支程式檔並拒收 drift：`RECEIPT_SPEC_DRIFT`／`RECEIPT_CODE_DRIFT`／`RECEIPT_DATE_DRIFT`（cutoff／首末決策日對 spec）／`RECEIPT_RULE_DRIFT`（study_id／conclusion_class／min_bucket_members／weighting 對 spec），另加 `rule_digest_sha256`。`schema_version` 1 → 2；Root 消費的三個欄位（`spec_sha256`、`outputs['results/six-chain-rows.jsonl'].sha256`、`sources.code`）鍵名與語意都沒變。

**1.7 R5 兩項未證論述 — 見 §2，全部 Concede 並撤回。**

---

### 2. 撤回 R5 的兩句話（Concede，無反駁）

R5 §3 寫了：「comparator 有 ~300 個桶，隨機一籃進前三的基準率大約 1%」與「`advanced-packaging` 平均報酬 +15.51% 卻 0 次進前三……代表兩檔大型股的等權籃在 300 個細分類桶裡幾乎不可能是報酬最極端的前三名」。**兩句都撤回。**

**為什麼 3/N 不能當本研究的 null**：3/N 只有在教材籃與 comparator 桶**可交換**（來自同一母體的均勻抽樣）時才是基準率。實際上三個前提全部不成立——(a) comparator 桶至少 5 檔、教材籃 2-3 檔，規模不同；(b) 桶彼此**重疊**，2,357 檔裡 1,100 檔跨桶，300 個桶不是 300 個獨立競爭者，桶間報酬高度相關會直接改變極值分布；(c) 教材籃是課程指定的具名成員，不是從桶母體抽出來的。三者任一成立，3/N 就不是這個實驗的 null。

**為什麼 0/42 不能證明「未來幾乎不可能」**：42 個 60 日窗每 20 個交易日推進一次，**彼此高度重疊**，遠不到 42 次獨立考驗；而且它是一個固定 2 檔籃的單一路徑，樣本量本來就是 1 條序列。一串 0 在相關樣本上帶的資訊遠少於它看起來的樣子，更不能外推到未來。

**最該認的是動機問題**：R5 那段把一個不利數字（0 次命中）翻譯成一個令人安心的結構故事（「這不代表這條鏈表現差」）。那正是替負面數據找事後故事。誠實的講法只有一句：**在這批重述 comparator 之下，`advanced-packaging` 的 60 日平均報酬是 +15.51%、confirmed_hit 是 0；本輪沒有校準過的基準可以說 0 是高是低，所以兩個方向都不解讀。** 本輪**不補一個新的 null**（那會變成改門檻／改口徑）；要補的話需要的是：以同樣的凍結流程對「同規模、同建構方式但非教材選出」的對照籃跑一次，而且要處理桶重疊造成的相依。這件事另案，不在本輪授權內。

報告裡對應那段已改寫，測試釘住「離散度天然較大」不得再出現。

---

### 3. 簽署時間的誠實聲明

- **可核的**：`six-chain-spec.json` 在任何 outcome 之前寫入並凍結，`six-chain-spec.sha256` 與它逐 byte 相符，`assertSixChainContract()` 會拒收與引擎常數不符的 spec；規則凍結這件事本身可以重驗。
- **必須承認的**：**R5 的書面簽出段落是在第一次計算之後才寫進本檔的。** 它是事後書寫的裁決紀錄，**不是有第三方時間戳的事前註冊**。本 R7 段同樣是事後書寫。任何人不得拿本檔的簽署段當作「決策在結果之前被外部見證」的證據。
- 本輪的三方紀錄同樣只有兩方（Codex／Claude）＋ Root 裁決，不冒稱三方。

---

### 4. 對 Root 檔案的意見（我沒有改任何一個字，以下是反例與建議）

#### 4.1 `six-chain-independent-check.mjs`

接受集合與我的實作**完全一致**（2,108 對 2,108，對稱差為空），先簽這一點。

**一處未觸發分支不一致，請 Root 裁決**：同日 `type` 衝突時，我記 `unknown_identity_conflicting_type`（身分未知），你的 oracle 走 `if (!sameDay.every(...)) rejected.type`（型別排除）。本批 0 筆，接受集合因此相同；真的出現時**分母分類**會不同。另外你的 oracle 的日期篩選只用 `^\d{4}-\d{2}-\d{2}$`，沒有日曆有效性驗證——同樣本批 0 筆，但兩邊對「`2026-02-30` 算不算一個可比較的日期」目前答案不同。建議統一到「不可解析＝身分未知」，理由是型別排除是一個**已知結論**，而衝突是**沒有結論**。

#### 4.2 `fundamental-context.mjs`（我不改，回報四點）

1. **`outcomeStats()` 的成熟分母不含 `ineligible`，與 R4-C 的口徑不同。** 你的 `mature = hit + miss + unresolved(含 ambiguous)`，`ineligible` 完全不進分母也不在 bounds 裡；我的 `conservativeHitRate()` 同時給 `mature_eligible_denominator` 與 `mature_including_ineligible_denominator`。本輪 `ineligible` 全 0，**數值零差異**，但這是兩份成品對「分母是什麼」的定義分歧，建議顯式對齊並各自留欄位。
2. **`valuationAt()` 的 `window=252` 與 `minimum=120` 是硬編預設，不從 spec 讀。** `monthly_lag_days`／`quarterly_lag_days` 都從 `config` 取，PB 視窗卻沒有。`validateSpec()` 也沒有檢查這兩個數。結果是：spec 若改了 PB 視窗，`fundamental-context.mjs` 會**靜默沿用舊值**且沒有任何 gate 會紅。建議把兩個數納入 `spec.fundamental_context` 並在 `validateSpec()` 釘住。
3. **品質覆寫只擋當期值，不擋歷史比較基期——現在打不到，但只要有人替 override 填上 `through` 就會打到。** `valuationAt()` 先看 `asOf >= r.from` 就整個 return unknown；`history` 的過濾條件只有 `d < asOf && v > 0`，**沒有套用 override**。因為目前 `through: null`（開放式封鎖），所有會用到 `history` 的 `asOf` 都 `< from`，基期不可能被污染，**今天零影響**。但把 `through` 設成任何日期的那一刻，`asOf > through` 的計算就會把 2026-09-02 之後那段有斷點的 PBR 收進前 252 筆基期。建議現在就在 `history` 加同一個 override 過濾，而不是等 `through` 被填。
4. **checkpoint 來源有兩個。** 你用 `buildSnapshotPlan(baseSpec, calendar)` 重算 checkpoint，六鏈 rows 用的是 `buildCheckpoints(calendar, six-chain-spec)`。今天兩者都是 45 個且對得上（對不上會丟 `BASKET_RESULT_MISSING`），但這是同一個概念的第二個權威。建議直接讀 `results/six-chain-summary.json` 的 `checkpoints`，或改用 `loadStudy().checkpoints`。

流程狀態（寫本段時實查，不是預測）：本輪 rows sha256 已變成 `814621d2…`，而 `results/fundamental-context.json` 的 `provenance.basket_rows_raw_sha256` **已經是 `814621d2…`**——你在 13:40 就對修正後的 rows 重跑過了，不需要我再提醒。你的 `six-chain-independent-receipt.json`（13:43:05，`status: PASS`）所記的 10 個檔案雜湊，與我最終交付的檔案**逐檔相符**，包含 `selection_views_verified: 12`。我沒有跑、也沒有碰任何 `results/fundamental-*`。

#### 4.3 `fundamental-history-seeds.json` ＋ inventory（抽核結果）

- **可用性閘門正確**：11 筆全部 `available_at: null`、`eligible_for_signal: false`，`applied_to_checkpoints: false`，`strategy_scores: null`；全 repo grep 也沒有任何程式讀這個檔（只有 `results/verification-receipt.json` 列它的雜湊）。**沒有滲進 45 個 checkpoint 的訊號側。** 簽。
- **CoWoS 會後更正確實排除**：`PKG-01.excluded_or_ambiguous` 的 `cowos_capacity_multiplier_2024_vs_2023 = 2` 標 `guidance_post_call_correction`、`eligible_for_original_call_date: false`、`correction_published_at: null`。處置正確。
- **時間表達抽核通過**：`PKG-01` 標 `source_local_time 06:00:00 / UTC`，`source_date_basis` 說台灣 14:00 收盤後——06:00 UTC 換算台北正是 14:00，自洽。`AI-01` 標 `America/New_York 17:00` → 台北 2023-08-24(Thu)，也自洽，而且明講 17:00 是電話會議時間不是新聞稿發布時間。其餘各筆時區留 null 而不猜，符合 `protocol.timezones`。
- **金額抽核通過**：`AI-01` NVDA FY24Q2 data center `10,320,000,000 USD`、QoQ 141%／YoY 171%，與該季公開數字一致。`AI-02` 緯穎 `220,744,000,000 TWD`（2025Q2）與 `data-quality-findings.md` 的 2026Q2 `278,153,000,000 TWD`／YoY 26.0% 互相對得上（`278,153/220,744 − 1 = 26.0%`），**兩份文件的口徑一致**。
- **我先寫下來又自己推翻的一個誤判**：我第一眼把 `CCL-01` 的兩筆 `company_gross_margin`（27.4 與 29）當成同鍵重複，實際上兩筆的 `period` 分別是 2024 Q2 與 2024 Q1，是不同期間、不是重複。**這不是缺陷，我收回。**
- **值得寫進限制的結構問題（不是錯誤）**：11 筆裡有 **4 筆**（`HBM-01/02/03`、`N2-01`）掛在 `hbm` 與 `two-nanometer`——正是本輪標 proxy-only、不排名、不進任何分子分母的兩條鏈。所以「11 筆歷史事件」不等於四個可評分教材籃有 11 筆素材，實際只有 7 筆（ai-server 2、advanced-packaging 1、pcb-ccl 1、heavy-electrical 3）。建議在 inventory 明列這個拆分，免得後面有人拿 11 當覆蓋率。
- **11 筆裡只有 1 筆帶負面數字**（`GRID-03` 的 `segment_orders_organic_yoy −5%`）。`protocol.selection_limit` 已自承事後選材風險，這裡只是把比例寫出來當作那句自承的具體數字。
- `source_sha256` 11 筆全 null（`protocol.source_integrity` 已明講未封存原始發布版）。可以接受為「原材料」，但**任何從它導出的東西都不可重現**，因為來源頁面可變。

#### 4.4 `classification-history-calibration.md/json`

同意結論等級：只支持「舊、新分類字樣都被保留」，**不授權 PIT**。三點補充：

1. **沒有非異動對照組，這不只是樣本不足，是鑑別力為零。** 文件自己寫「非異動對照組未知、0筆」。在沒有 control 的情況下，「支持字樣保留」這個 predicate 對一個**永遠保留所有舊列**的供應商會拿 47／47，對一個**永遠只留最新列**的供應商會拿 0／47——它量的是供應商的保留行為，不是分類重建的正確率。45／47 不能當成任何形式的準確率。建議把「一個總是回答支持的規則會得幾分」寫進文件，讓讀者一眼看到門檻高低。
2. **兩筆歧義（6869 雲豹、6873 泓德）與 §1.1 的漏排是同一批資料**：兩檔的舊列只有 `創新板股票`／`創新版股票`——**板別不是產業**，所以判歧義正確。順帶回報一個對母體有意義的事實：這兩檔的**最新**列是 2026-09-09 的 `綠能環保`，所以修正後它們**仍在母體內**（同日類別沒有排除項）。漏排的是同日**同時**掛著板別與產業名的那 10 檔，不是這兩檔。
3. **3054 立萬利與 6806 森崴的處置正確且可重驗**：3054 原件是 `2023-06-30 半導體業`／`2026-08-31 食品工業`／`2026-09-09 電子通路業＋電子工業`，文件拒絕從 later row 推出上市、下市或精確轉類日——對。6806 只有 `2023-06-30 其他`／`2026-06-23 綠能環保`，它正是 §1.2 那 168 檔「最新觀察早於抓取日」的具名成員，文件說「不代表該日下市」與我的母體誠實邊界是同一句話。

#### 4.5 `data-quality-overrides.json` ＋ `data-quality-findings.md`

**逐項對原件複核，全部通過，我簽。**

- 原件 `data/fundamentals/TaiwanStockPER-6669-2021-01-01-2026-09-08.json.gz` 解壓後實測 sha256 `95543f0d0a2363a4d9b2130afd79bf80b8423b7b8190d8222e948ef6566c4dee`，與文件記載**逐字相同**，1,379 列。
- PBR 逐日重讀：2026-08-31 `9.66`、09-01 `10.62`、09-02 `3.55`、09-03 `3.37`、09-08 `3.19`，與文件表格**全部相符**。價格比 `2610/7800 = 0.334615` 與 PBR 比 `3.55/10.62 = 0.334275` 同時接近 1/3，斷點診斷成立。
- 覆寫落地正確：`results/fundamental-context.json` 的 `ai-server` 現況 `known=false`、`signature=null`、`valuation.label=unknown`、`available_members 2/3`，6669 的 `reason` 是 `CORPORATE_ACTION_PER_SHARE_BASIS_UNRECONCILED`。**初版 n=1 的 AI 背景確實已撤回**，2317／2382 的歷史列保留未刪。
- **同意「提供者 PB 也不能繞過既有停用」**：估值研究早就把 6669 標 `corporate-action-basis-unverified`，換一個欄位來源不會讓同一個未對帳的公司行動消失。
- **同意不猜修倍數**：文件由原價／PBR 反推每股淨值前後日約 734.46／735.21 幾乎沒變，這只證明「提供者分母與已除權價格的銜接有疑點」，不足以自行乘三／除三補值。標 UNKNOWN 是對的。
- **同意「報導營收年增加速」不是「出貨需求」**：代採購改認列會直接改變分子口徑，`−36.02` 個百分點是報導口徑的加速度差，不是出貨量下滑 36%。表頭用詞應照文件改。
- 唯一建議見 §4.2 第 3 點：覆寫要同時套到歷史比較基期，別等 `through` 被填上才發現。

---

### 5. 修正後的結果（60 日主評分，全部 checkpoint）

| 籃 | confirmed_hit | ambiguous | confirmed_miss | pending | 平均報酬 | 中位報酬 | 保守命中率區間 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| advanced-packaging | 0 | 0 | 42 | 3 | 15.51% | 12.89% | 0.000–0.000 |
| ai-server | 2 | 2 | 38 | 3 | 15.20% | 17.37% | 0.048–0.095 |
| heavy-electrical | 4 | 7 | 31 | 3 | 16.78% | 8.27% | 0.095–0.262 |
| pcb-ccl | 3 | 8 | 31 | 3 | 28.56% | 17.45% | 0.071–0.262 |

**與 R5 逐格相同**，原因在 §1.1 已說明：漏排的 10 檔只動到離前三很遠的名次。`unresolved` 與 `ineligible` 仍全 0。母體改為 2,108，每 checkpoint 桶數 512 → 303–315 → 300–313（未變）。選擇規則的命中分母見 §1.4 與報告新表。

這些數字仍然是**相對這批重述來源分類籃的位置**，不是全市場真實前三，不是獲利勝率，`user_target_validated` 仍為 `false`。

### 6. Mutation 校準清單（18／18 KILLED）

母體：排除只比對 display label／同日 type 衝突改成挑第一個／ISO 只驗形狀不驗日曆／stale 觀察數寫死 0。
選擇視角：cash 進命中分母／cash 當 0 報酬平均／`new_or_switch` 混入 continue。
抽樣完整性：拿掉 close 比對／拿掉 volume 比對／拿掉 meta 對 receipt 雜湊／拿掉 snapshot manifest 雜湊。
收據：接受 code drift／接受 spec drift／接受 date drift／接受 rule drift／summary 與 report 改用檔名而非 bytes 計雜湊。
報告：母體誠實句改回舊宣稱／離散度宣稱復活。

每個 mutant 先驗「pattern 命中恰為 1 次」與「檔案內容真的變了」才執行；還原後 baseline 43 綠。

### 7. 交給 Root

1. 跑統一命令與你的 oracle 複驗：`node six-chain-run.mjs`、`node --test six-chain-engine.test.mjs six-chain-run.test.mjs`、`six-chain-independent-check`。
2. `fundamental-context.mjs` 我實查過已對修正後 rows 重跑（`basket_rows_raw_sha256 = 814621d2…`），不必再跑；若你之後再動 `six-chain-*` 程式碼，它的 code-hash gate 會擋住並要求重跑。
3. 裁決 §4.1 的 type 衝突歸類分歧（unknown vs type-rejected），兩邊統一。
4. §4.2 的四點是給你的建議，我一個字都沒改你的檔案。
5. 有異議請 append R8，不要就地改本段。

## Round 8 / Root：R7裁決與收束

2026-09-09(Wed)。直接讀完R7原文及對應程式、資料、獨立原件審查。

- **Concede** R7修正創新板排除、展示分類、觀察日口徑、三視角分母、批次原件檢查、收據雜湊，以及撤回兩個事後解釋。主表狀態確實未改；不把修正存在當成策略變準。
- **R7 §4.1已由較晚版本解決**：獨立checker目前會檢查真實日曆，同日type衝突歸unknown，7項測試涵蓋兩種反例。原件接受集合仍2108，相同數字不是跳過此差異的理由。
- **Refute §4.2.1「ineligible必須加進命中分母」**：凍結spec的reporting明訂「全部成熟且eligible」，R4-C要求狀態留存，沒有要求無合格訊號也加入條件命中率。Root保留status_counts全部狀態，分母維持hit+miss+ambiguous+unresolved。未到期、無合格訊號與空手分開，避免把不同問題混成一個比率；另一個含不合格的覆蓋指標不能取代此分母。獨立數學審查者同意此裁決。
- **Concede §4.2.2/3/4並修復**：PB契約對照252／120常數生成的原定義字串；即使有人同步重寫spec hash，視窗定義不同仍拒收，原凍結JSON不變。quality override同時過濾當期和歷史基期，已加有限through的反例。checkpoint統一取loadStudy().checkpoints，不再另用baseline規則推導。財務自測17→19，現在實際結果不變。
- **Concede歷史原材料邊界**：11筆事件中4筆屬未排名的HBM／兩奈米，四組教材合計7筆；事件不能冒充45個決策點覆蓋。沒有原始網頁版本雜湊，原始發布版不能獨立重建；已封存的seed JSON仍能重跑其欄位處理，不能說所有衍生計算都不可重現。報表將「沒有帶日期來源」修為「未形成逐決策時點可得性完整來源」。
- **分類校準的結論維持**：45 supported／2 ambiguous說的是舊新字樣保留，無非異動對照時無法估假陽性或專一性；不把未知鑑別力說成已算出的零，也不稱45/47為分類準確率。
- **驗收已接到實際存檔**：新增官方summary/rows/report/receipt存檔等價檢查，補上舊oracle原先只核記憶體結果的缺口。單命令先標RUNNING，失敗改FAILED，全部消費端、測試、兩套原件覆核通過才寫PASS。正式最終版本以results/verification-receipt.json的status、valid及hash為準。

Root簽本輪 **GO-EXPLORATORY-REPRODUCIBLE**；六鏈全市場與語意增益維持 **NOT_VALIDATED**。沒有調參、另買資料、部署、改持倉或替未來月份指定買進鏈。互審完成代表本輪資料／程式／說法可交付，並不代表投資策略已有效。

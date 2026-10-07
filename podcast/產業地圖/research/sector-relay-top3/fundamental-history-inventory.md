# 六鏈歷史基本面證據盤點

核查日：2026-09-09(Wed)。範圍：既有課程六鏈、2023–2025 年一手文件、可抽取欄位與資料限制。這是供主研究與 Claude 互審使用的資料盤點，沒有改動已鎖定的回測規格或計分程式。

## 結論

六鏈均找到帶歷史日期的一手證據入口；已有產品量產、實際收入、產能吃緊、擴產計畫與訂單等不同層次。可據此建立「當時看到什麼、下一次要驗什麼」的事件列，接到既有 60 交易日主窗／20 交易日診斷。

目前完成的是**有來源的歷史證據種子**。尚未完成每個歷史 checkpoint 的完整六鏈文件覆蓋、原始公開版本認證、歷史成分與產品曝險矩陣。以下資料不能直接產生「六鏈接棒全市場前三命中率」，也不能證明當時股價便宜或尚未反映利多。

可續用資料：[fundamental-history-seeds.json](fundamental-history-seeds.json)，11 筆事件、43 個實際／指引欄位，保留產品／公司口徑與未知日期；所有事件 `eligible_for_signal=false`，未套入 checkpoint 或策略分數。

## 1. 沿用哪六條鏈、哪些既有公司

角色來源是 `../../data/chains/<id>.json` 的 `competition.members` 與 `examples`。這些是現有課程的研究席位與例子，**不是已核定的 2023 年成分股母體**。同公司出現在兩鏈，要保留產品角色，不能當成兩份獨立經濟曝險。

| chain_id | 課程界線 | 既有三席 | 既有補充例子／重要限制 |
| --- | --- | --- | --- |
| `ai-server` | AI 伺服器與系統／機櫃交付 | 鴻海 2317、廣達 2382、緯穎 6669 | NVIDIA 為需求／平台；緯創 3231 為擴產與財務例。AI 產品分項與公司總營收分開 |
| `advanced-packaging` | CoWoS／SoIC 等先進封裝 | 台積電 2330、日月光投控 3711、Amkor AMKR | 台積電屬整合平台；後兩者為委外封測。一般封測收入不能全部改列先進封裝 |
| `hbm` | 高頻寬記憶體原廠 | SK hynix 000660.KS、Micron MU、Samsung 005930.KS | 三席均海外；既有資料沒有一組已核實的台股 HBM 純成分，不能拿一般 DRAM 台股補上 |
| `pcb-ccl` | 高階 CCL／Prepreg，向系統 PCB 傳遞 | 台光電 2383、台燿 6274、聯茂 6213 | Nittobo 3110.T 是上游特殊玻纖例。IC 載板／ABF 與系統 PCB 分層，不能合成同一個產品收入 |
| `heavy-electrical` | 變壓器、GIS、輸配電工程 | 華城 1519、中興電 1513、士電 1503 | 台電為需求端、GE Vernova GEV 為海外設備例。不同品類席位不等於市占前三 |
| `two-nanometer` | N2 製程平台與建廠／設備／廠務不同階段 | 台積電 2330、Samsung 005930.KS、Intel INTC | ASML 為 EUV 設備例；大甲 2221 原本就標 `mapping-pending`，不能把合格供應商身分改成已證實 N2 訂單 |

現有 `../../sources/source-packet.generated.md` 大多為 2026 年資料；可提供搜查入口，不能帶回 2023–2025 年當作當時已知內容。產業鏈財務指標也不能由「半導體類報酬指數」反推。

## 2. 日期如何使用

以下「來源日期」表示**目前原站文件聲稱的歷史發布／法說日期**，不等於本輪取得了當年不可變動的發布快照。原站內容、頁碼與量綱已查；未另取得原始版本封存或發布時間認證者，保留 `publication_vintage_verified = false`。

- `fiscal_period`：數字描述哪個財務期間。
- `source_local_date`／`source_local_time`／`source_timezone`：公司何時公開說明；未知時間留空，不能用 PDF 檔名時間猜。
- `available_at`：須核實後才能作訊號 cutoff。期間末日、網站更新日、抓取日與正式發布日分開。
- 僅有日期時，保守採發布所在地當日結束後，再由**既有共同交易日曆**找下一個交易日；遇休市也走日曆。時間未知、版本有後改疑點且無法排除時，該列只留研究備查。
- 台灣決策日只使用當時已公開列。後來知道的良率、收入或修正值不倒填。沒有新公告表示證據沿用且變舊，不表示每週多一份獨立證據。

## 3. 帶日期的一手歷史證據

### AI 伺服器

**AI-01｜需求端收入已跳升，下一季仍有公司指引**

- 來源日期：2023-08-23(Wed)，NVIDIA FY2024 Q2；財季截至 2023-07-30(Sun)。新聞稿明列電話會議於美東當日 17:00；台灣為 2023-08-24(Thu) 清晨，不能在台股 2023-08-23(Wed) 收盤以前使用。
- 已公告：Data Center 收入 US$10.32 billion，季增 141%、年增 171%；下一季公司總收入指引 US$16.00 billion ±2%。前者是事實，後者是預測。
- 可抽欄位：`datacenter_revenue_usd`、`datacenter_qoq_pct`、`datacenter_yoy_pct`、`next_total_revenue_guidance_low/high`、`kind = actual/guidance`。
- 下一張驗證／失效候選：下一季產品交付與收入是否支持指引；平台交付遞延、收入指引下修可反駁需求加速。這是待測規則，尚非當年已預先鎖定的策略。
- 不能證明：Data Center 並非台灣 ODM 的 AI 伺服器收入；公司指引也不是市場共識。無法由此判定鴻海、廣達、緯穎的利多尚未反映或已排進全市場前三。
- 原件：[NVIDIA FY2024 Q2 earnings release](https://investor.nvidia.com/news/press-release-details/2023/NVIDIA-Announces-Financial-Results-for-Second-Quarter-Fiscal-2024/default.aspx)，財務摘要、Outlook、電話會議時間。

**AI-02｜台灣財務實現與毛利組合的反例**

- 來源日期：2025-08-08(Fri)，緯穎 2025Q2。原站 AMP 頁保留原發布日期，主頁顯示更新於 2026-05-08(Fri)；因此本輪無法認證所有字句就是發布當天版本。
- 已公告：季度收入 NT$220.744 billion、年增 184.9%；毛利率 8.6%。公司將毛利率組合變化連到硬體收入成長快於一次性設計開發費；同時說明一般伺服器與 AI 伺服器需求。
- 可抽欄位：`company_revenue_twd`、`company_revenue_yoy_pct`、`company_gross_margin_pct`、`nre_mix_explanation`、`ai_revenue_disclosed = false`。
- 下一張驗證／失效候選：硬體交付、毛利額、營業利益與營運現金是否配合；交付延期、訂單下修或剔除組合因素後獲利轉弱再降級。
- 不能證明：不能把全公司收入當 AI 純收入，也不能「毛利率下降＝AI 需求失效」；NRE 與硬體占比必須一起看。
- 原件：[緯穎 2025Q2](https://www.wiwynn.com/news/wiwynn-reports-second-quarter-2025-financial-results)、[同頁原發布日期](https://www.wiwynn.com/news/wiwynn-reports-second-quarter-2025-financial-results?hs_amp=true)。

### 先進封裝

**PKG-01｜局部短缺可以與總體去庫存並存**

- 來源日期：2023-07-20(Thu)，台積電 2023Q2 法說。原件首頁為 06:00 UTC，即台灣 14:00，屬台股收盤後。
- 已說明：CoWoS 產能很緊、難滿足全部需求，擴產中，當時預估至 2024 年底附近逐步舒緩。同份文件也說公司整體仍受客戶去庫存影響。
- 可抽欄位：`cowos_supply_state = tight`、`expected_relief_window = 2024H2/end`、`broad_customer_inventory_state = adjustment`。兩者是不同層次，不互相覆蓋。
- **數值版本陷阱**：PDF 第 8 頁明寫「2024 對 2023 倍增」為會後公司更正。更正公開時間未核定，因此 `capacity_multiplier = 2` 不可直接冒充電話會議開始前／當日已知的精準數值。
- 下一張驗證／失效候選：實際產出、利用率、客戶交期、價格與成本；新增產能到位後短缺解除，而產品需求未同步增加，會削弱短缺假說。沒有資料不能自動視為解除。
- 不能證明：沒有拆出先進封裝單獨毛利或台灣設備供應商收入；「所有封測都缺貨」與「擴產必推升同季獲利」都超出原件。
- 原件：[台積電 2023Q2 法說逐字稿](https://investor.tsmc.com/english/encrypt/files/encrypt_file/reports/2023-07/7ec677062ca442e429b632ccd6d4f31ad53b1ce7/TSMC%202Q23%20Transcript.pdf)，PDF 第 4、7、8 頁；[季度入口](https://investor.tsmc.com/english/quarterly-results/2023/q2)。

### HBM

**HBM-01｜2023 年復甦線索，保留產品與公司損益的差別**

- 來源日期採內文首爾 dateline：2023-10-26(Thu)。頁面 metadata 為 2023-10-25(Wed)，未核時間前採較晚日期。
- 已公告：SK hynix 2023Q3 全公司收入 KRW9.066 trillion、季增約 24%，公司仍虧損；DRAM 業務回到獲利。公司提到 HBM3／DDR5 需求，以及 DRAM 出貨和平均售價改善。
- 可抽欄位：`dram_profit_state = turned_positive`、`hbm_demand_comment = strong`、`company_profit_state = loss`。
- 不能證明：DRAM 整體平均售價與出貨增幅不能改名為 HBM 報價與 HBM 出貨；「記憶體轉盈」也不是全公司或台灣記憶體股一起轉盈。
- 原件：[SK hynix 2023Q3](https://news.skhynix.com/en/sk-hynix-reports-third-quarter-2023-financial-results/)。

**HBM-02｜產品資格跨到量產，有具名平台**

- 來源日期：2024-02-26(Mon) 07:00 EST（台灣當日 20:00），Micron 官方 IR 代管新聞稿。
- 已公告：24GB 8H HBM3E 開始量產，具名 NVIDIA H200 平台；H200 預計 2024Q2 開始出貨。量產是已發生里程碑，終端平台未來出貨仍是預計。
- 可抽欄位：`product = HBM3E_24GB_8H`、`volume_production = true`、`named_platform = H200`、`platform_shipment_guidance = 2024Q2`。
- 原件：[Micron HBM3E 量產公告](https://micron.gcs-web.com/news-releases/news-release-details/micron-commences-volume-production-industry-leading-hbm3e)。此為公司一手公告的官方 IR 代管頁，並非分析師二手推論。

**HBM-03｜產品收入與產品組合已可辨認**

- 來源日期採內文：2024-10-24(Thu)，SK hynix 2024Q3；頁面 metadata 早一天，處理方式同 HBM-01。
- 已公告：HBM 銷售季增 **超過** 70%、年增 **超過** 330%；占 DRAM 收入 30%；2024Q4 占比 40% 是公司展望。
- 可抽欄位：`hbm_revenue_qoq_pct_lower_bound = 70`、`hbm_revenue_yoy_pct_lower_bound = 330`、`hbm_share_of_dram_actual = 0.30`、`hbm_share_of_dram_guidance = 0.40`。保留 `>`，不當精確等號；分母是 DRAM，非全公司。
- 下一張驗證／失效候選：新產品資格／量產是否延期、HBM 銷售是否未達原指引、產品利潤能否支持收入。產品占比下降若只因其他 DRAM 更強，不能單獨判定 HBM 需求崩落。
- 不能證明：原廠成功並未建立台股 HBM 成分清單或台廠營收曝險；更不能把一般 DRAM 報價替代 HBM 合約報價。
- 原件：[SK hynix 2024Q3](https://news.skhynix.com/en/sk-hynix-announces-3q24-financial-results/)，使用 PRESS 原文，未使用頁頂後製 AI Summary。

### PCB／CCL

**CCL-01｜收入成長、毛利變化、產能計畫需要同時保留**

- 來源日期：2024-08-01(Thu)，由台光電官方簡報索引具名對應該 PDF。PDF 封面僅標 Aug 2024；URL 目錄 `112` 與內容年度不符，**採索引日期與內文 2Q24，不能以目錄猜民國年**。
- 已公告：2024Q2 收入 NT$15,449 million、季增 19.7%、年增 68.3%；毛利率 27.4%，前季 29.0%；2024 年產能表 4.30 million sheets/month，2025 年 5.50 million 為計畫。
- 可抽欄位：`company_revenue_twd`、`revenue_yoy_pct`、`gross_margin_pct`、`capacity_sheets_per_month`、`capacity_kind = existing/planned`；庫存與應收亦有財務表可再抽。
- 下一張驗證／失效候選：擴產是否如期、收入成長是否轉毛利額／現金；高階材料價格、組合或利用率若轉弱，才檢驗原受益假說。
- 不能證明：這份實際財務表未把 AI CCL 收入獨立列出，也沒有可用的歷史 AI CCL 報價序列。簡報引用的 Goldman Sachs／PRISMARK 市場預測屬二手引述，本盤點不把它們當一手實際數據。
- 原件：[台光電 2024-08-01 簡報](https://www.emctw.com/upload/media/New_Investors/Financial_Information/Presentation_Materials/EN/112/Investor%20Conference%20Presentation_20240801%20Final-English.pdf)，PDF 第 6、8、9 頁；[官方簡報日期索引](https://www.emctw.com/en-global/presentation_materials/index)。

### 重電／電網

**GRID-01｜已有台灣具名訂單與產能，能往交付驗證**

- 來源日期：2024-03-14(Thu)，中興電工官方法說索引。
- 已公告：PDF 第 6 頁列電力事業群 2024 年 2 月「已成交未實銷」NT$410 億；第 7 頁寫嘉義廠 2024-01-16(Tue) 投產，預期提升產能 15%–20%。
- 可抽欄位：`power_business_unrecognized_orders_twd = 41_000_000_000`、`factory_started = true`、`capacity_uplift_guidance_pct = [15,20]`。同頁「已成交 99 億」的單月／年累計口徑尚需釐清，留原詞備查，先不算接單成長率。
- 下一張驗證／失效候選：未實銷訂單能否轉成電力部門收入、毛利與收款；訂單取消、延遲交付、產能增加但無相應認列，是可驗反證。
- 不能證明：未實銷訂單不是已賺到的利潤，也沒有直接提供全部 410 億的認列日期。電力事業群訂單不等於 GIS 單品收入。
- 原件：[中興電工 2024-03-14 簡報](https://www.chem.com.tw/Upload/file_202403140110071.pdf)，PDF 第 6–7 頁；[官方年度索引](https://www.chem.com.tw/tc/seminar.aspx?intYear=113)。本輪取得可讀文字，截圖服務逾時；正式輸入數字前仍須原頁視覺互審。

**GRID-02｜需求資金端；不把政策金額當公司訂單**

- 來源日期：2024-02-23(Fri)。台電股東臨時會通過 NT$1,001 億增資案，支持電源開發、電網強韌等建設；同文指出預算曾於 2023 年 12 月通過，故這天也不能自稱第一個市場知情日。
- 可抽欄位：`funding_approval_stage = shareholder_approved`、`funding_amount_twd = 100_100_000_000`。應與後續採購案號、得標商、履約與驗收資料串接。
- 不能證明：總額並非全部買變壓器，也非華城／中興電／士電的保證營收；已有預算背景不等於本次公告構成新的預期差。
- 原件：[台電 2024 年增資公告](https://hc1.taipower.com.tw/2289/2323/2324/45330/)。

**GRID-03｜海外交付與價格的旁證；保留不同部門反向變化**

- 來源日期：2024-07-24(Wed)，GE Vernova 2024Q2。Electrification 未履約訂單年增 35%、收入約 US$1.8 billion、年增 19%；同期接單依有機成長口徑減少 5%，並非所有量一起增長。
- 可抽欄位：`electrification_backlog_yoy_pct`、`segment_revenue_usd`、`segment_revenue_yoy_pct`、`segment_orders_organic_yoy_pct`；不得把全公司資料與該部門混加。
- 不能證明：海外設備供需不是台灣公司得標證據；GEV 也是後來分拆上市的股票，不能拿其現在角色回填成 2023 年既有台股成分。
- 原件：[GE Vernova 2024Q2](https://www.gevernova.com/news/press-releases/ge-vernova-reports-second-quarter-2024-financial)，Electrification 段落；該公司用 RPO 定義 backlog。

### 2 奈米／廠務

**N2-01｜已公告技術時間表；尚未形成節點收入**

- 來源日期：2024-04-24(Wed)，台積電北美技術論壇，美國當地日期；未揭露精確發布時間，轉台灣交易日須保守處理。
- 已公告：N2 目標於 2025H2 量產；新公布 A16 目標於 2026 年量產。這是當時的公司技術排程，不能當 2024 年 N2 已量產或已產生節點收入。
- 可抽欄位：`process = N2`、`stage = roadmap/pre_volume`、`volume_production_guidance = 2025H2`、`guidance_reaffirmed = true`。
- 下一張驗證／失效候選：量產時間有無推遲、客戶投片／良率是否通過、節點收入與折舊是否接上。廠務公司另外追實際合約、工期、認列與收款，不能從製程排程直接推導其單一季度利潤。
- 不能證明：N2 平台里程碑沒有給出台灣廠務供應商名單、個別 N2 合約或收入占比；N2 與 A16 也不能合併成同一筆 2025 年收入。
- 原件：[台積電北美技術論壇公告](https://pr.tsmc.com/english/news/3136)、[同份中文公告](https://pr.tsmc.com/chinese/news/3136)。

## 4. 最小可抽取的條件矩陣

這裡列資料欄位，不設定新的買賣分數、門檻或優化權重。欄位需經來源與時間門檻後，才能交既有研究程式處理。

| 鏈 | 需求／收入證據 | 供給與產品階段 | 下一筆反證資料 | 本輪尚缺 |
| --- | --- | --- | --- | --- |
| AI 伺服器 | 平台收入／指引；台灣系統公司收入 | 平台交付、整機／整櫃資格 | 交期遞延、產品分項下修、組合調整後獲利／現金轉弱 | 各歷史期 AI 純收入、客供料與 NRE、舊共識預測 |
| 先進封裝 | 客戶需求、具名製程／封裝產品 | CoWoS 緊缺、擴產計畫與實際產出 | 缺口解除、利用率／報價／良率成本變化 | 獨立封裝毛利、供應商曝險、每期有效產出、會後更正日期 |
| HBM | HBM 銷售成長、占 DRAM 收入 | HBM3E 資格／量產、具名平台 | 量產推遲、原指引落空、產品售價與獲利下修 | 合約報價、完整台灣映射；一般 DRAM 指標只能作旁證 |
| PCB／CCL | CCL 公司收入、毛利額／率 | 現有與計畫產能、產品組合 | 擴產遞延、轉嫁失敗、庫存及應收壓力 | 高階／AI 產品收入、報價、原材料與加工毛利拆分 |
| 重電／電網 | 電力部門未認列訂單、政策資金 | 生產能力、交付／驗收進度 | 取消、遞延、收入與收款不匹配 | 同口徑跨期新增訂單、完整履約時間、各品類財務 |
| 2 奈米／廠務 | 製程目標量產窗；另追供應商合約 | 建廠、設備、試產、量產分階段 | 排程延後、良率成本失控、供應商合約認列落後 | 當年具名廠務成分、節點曝險、供應商財務時間表 |

共同最低欄位：`chain_id, issuer, product_scope, fiscal_period, source_url, source_page, source_local_date, source_timezone, available_at, observed_value, unit, comparator, actual_or_guidance, prior_claim_id, contradicts_claim_id, source_sha256, vintage_status`。

適用規則：缺資料留 `unknown`；`>` 保留上下界；百分比與百分點分開；新資料覆蓋前列時保留修正歷程；同一份上游 AI 需求報告被多鏈引用，不算多個獨立證據來源。

「與現在相似背景」至少需要把**大盤背景**與**該鏈供需／商業化階段**分開。PKG-01 已提供反例：同日可同時出現整體去庫存與 CoWoS 短缺。現有 `spec.json.regime` 的趨勢／波動分層可保留，但它不自動認證產品週期相似。補上本矩陣之前，只能稱大盤分層的動能基準。

## 5. 可重用的程式與 API

| 資料／現有程式 | 能做什麼 | 本題時間與口徑限制 |
| --- | --- | --- |
| `../monthly-revenue-cohort/run.mjs` 的 `fetchFinMind`、`normalizeRevenueSnapshot` | 已有全市場月營收查詢、日期／期間／重複列驗證 | 原 raw cache 缺失，衍生 cohort 不能還原公告版本或歷史細分類；不要假裝已重抓完 |
| FinMind `TaiwanStockMonthRevenue` | `date, stock_id, revenue, revenue_year, revenue_month, create_time`；能建立公司月營收與三月合計同比 | 官方說 `create_time` 自 2026-04-21(Tue) 才記錄，是入庫日期且有啟用初始值；2023–2025 為空。`date` 不是公司正式公告時間 |
| FinMind `TaiwanStockFinancialStatements`／`TaiwanStockBalanceSheet`／`TaiwanStockCashFlowsStatement` | 公司損益、庫存／應收、營運現金流；通常為 `date, stock_id, type, value, origin_name` 的長表 | 財務期間不能當發布日。先核單季／累計、幣別／量綱與財報範圍；EPS 配股前後基準也要一致。公司指標不等於六鏈產品指標 |
| repo 根目錄 `api/mops-revenue.js` 的 `mapFinMindRevenueFallback`、`loadFinMindRevenueFallback` | 已有月營收正常化與降級來源標示 | 本輪未驗證任意歷史日期的正式申報原件可完整取得；fallback 不具有原始公告版本保證 |
| repo 根目錄 `api/mops-announcements.js` | 官方重訊事件、日期與發布時間核查入口 | 月報 period 與實際公告事件必須另配；API 接線存在不等於三年歷史事件庫已完成 |
| `../../../tools/collect-research-documents.mjs` | 既有 PDF 封存 SHA、逐頁原生文字／OCR、來源 ledger、相同原件重用 | 程式刻意標 `publication_time_verified:false`；本輪只是 source inventory，尚未將本頁全部資料輸入該 collector。不可一律把它翻成 true |
| `api-capabilities.md`／`mops-membership-audit.md` | 已核實市場分類、歷史名冊、價格接口的能力／反證 | 現行產業鏈分類與後製 MOPS 月表不能認證歷史成分。價格 API 成功，也沒有解決歷史題材曝險 |

API 文檔：[FinMind 基本面](https://finmind.github.io/tutor/TaiwanMarket/Fundamental/)；本輪只讀官方文檔與既有碼，不額外大量拉取公司資料。`TaiwanStockMonthRevenue` 適合規律的公司收入序列；HBM 價格、CoWoS 有效產出、N2 客戶投片與重電未履約訂單，仍要靠產品級一手事件補上。

## 6. 證據品質與可交付邊界

已完成：六鏈定義對齊、既有角色清單、每鏈至少一份 2023–2025 年一手歷史來源、實際／預測拆分、具名反證與最小可抽欄位。

尚未完成：逐份原件不可變動封存與發布版本核驗、每個 checkpoint 的完整採樣、未成功／延期案例的系統性收集、全市場同層歷史母體、歷史市場共識與產品估值。以上缺口阻止宣稱六鏈接棒已經通過目標驗證。

特別注意：

1. 本頁是針對已知六鏈搜出的例子，具事後選材風險。要測語意決策，來源抽樣期間、納入規則與失效規則要先固定，保留同期間的失敗／無新證據案例，不只挑亮眼財報。
2. 原站 dated 文件提供當年事件的研究追溯入口；部分頁面有更新、日期分歧或會後更正，不應宣稱本輪已完成精確 point-in-time vintage。
3. 本輪未使用「當前漲最多者」補六鏈名單，也未用海外原廠股票取代台股全市場排名。
4. `price_in` 需要當時價格、可得估值／預期與新公布數據的差距。公司成長、缺貨、擴產本身均不構成「便宜」的直接量測；本輪沒有歷史共識 EPS 版本，應標未知。
5. 上游需求、產能、公司收入、產品收入、毛利率、毛利額、現金流各有角色。AI-02 與 CCL-01 說明毛利率下降也可能來自組合／擴產，失效判斷應對準原假說。

來源存取異常已停：華城 2023 年簡報雖有官方歷史索引，live 下載回 HTTP200 的 Incapsula HTML（212 bytes），並非 PDF；未繞過驗證或變更身分。該回應 SHA 為 `d02032286070b4dd9d8fbd985a7bdca8af8edf52b89ff177db3bfcb2c8a9c43d`，只作拒收診斷，沒有用來支持財務數字。Micron 舊 `investors.micron.com/static-files/...` 連結導回首頁，因此未把搜尋摘要中的 sold-out 指引當已成功讀取原件；本頁改採已讀的 HBM3E 官方 IR 公告與 SK hynix 原站。

本輪只新增本文件與對應的 JSON 種子資料，沒有落地大型 PDF／音訊副本、沒有修改回測結果、沒有新增策略分數或發布成功率。資料與偏誤檢查依 `data:validate-data`；PDF 原件與抽文分開處理，尚未完成的視覺互審明列。中興電原頁的後續視覺核查嘗試，web open 回 non-retryable safe-open error，已停止；JSON 保留文字已讀、視覺未確認。

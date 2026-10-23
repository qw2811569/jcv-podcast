# C03：FinMind 與非 RSS 來源接線核查

核查日：2026-10-23，Asia/Taipei。這是開發工作樹的唯讀核查；未呼叫 FinMind、未讀憑證、未改 collector／外部 checkout／正式狀態。機器可讀回執與逐檔 SHA／bytes 見同名 JSON。

**結論：可派工接線，已有 `news → TaiwanStockNews → queryFinMindDataset()`，不用另造 token transport。P3 尚未把它接到研究新聞。現有新聞 consumer 只接受固定 RSS 原件，因此必須連 producer、來源驗證與 author context 一起接；只增 fetch 會是假完成。今天週五，研究 transport 的既有日曆限制仍有效，FinMind 新上游請求須為零；可先完成 pin/cache 重播及多來源索引。**

這輪採 `codebase-memory` coverage-first。P1 graph generation 為 2026-10-05，所列 paths 的 coverage 是 best-effort `no_recorded_issue/metadata_match`；已現讀精確 source。P3 tools 在 repo graph 屬排除範圍，改讀現檔。graph 曾列 `.js` 版 `scripts/lib/podcast-finmind-fetcher`，目前實檔是 `.mjs`；不可據舊圖宣稱現況完整。

## 現在實際如何使用 FinMind

| 實際 producer／consumer | dataset 與用途 | 邊界 |
|---|---|---|
| P3 `collect-abf-valuation.mjs:8–11,178–180,204–215` → explicit workspace 的 governor | `valuation/TaiwanStockPER`、`price/TaiwanStockPrice`、`shareholding/TaiwanStockShareholding`、`revenue/TaiwanStockMonthRevenue`；ABF 同截點 PE/PB/PS 比較 | 動態 import P1 governor；不是新聞接線。新 process 的 bucket 不等於 P1 server 的即時配額。 |
| P3 `collect-weekly-scorecard.mjs:268–291,728–729` | `TaiwanStockPrice`、`TaiwanStockDividendResult`；週報報酬及股利對帳 | 現檔自行讀 token 並直接 fetch，沒有經該 governor；是既有路徑事實，**不能複製作新接線範本**。本票不順手重構。 |
| P3 `preflight-new-call.mjs:1726–1760`；`prepare-ep62-reselection.mjs:3,76–102` | `TaiwanStockPrice`；一年波動／beta 與證據重播 | evaluator 接受 fetchImpl；reselection 以 researchFetch 包裝並優先用既有 response records。不是新聞來源。 |
| P3 `analyze-pre-spike-chips.py:60–64,780–827` | `TaiwanStockInstitutionalInvestorsBuySell`、`TaiwanStockMarginPurchaseShortSale`、`TaiwanStockShareholding`、`TaiwanStockHoldingSharesPer`、`TaiwanStockPriceAdj`；歷史籌碼研究 | 自有 cache + research guard，沒有共用 P1 bucket；不是新聞接線。 |
| P3 `check-roster-coverage.mjs:10,21–22` | `TaiwanStockInfo` 衍生的 `data/stock-names.json`；卡片姓名核對 | 讀本機名稱表，不是當輪 FinMind request。 |
| P3 `collect-candidate-financials.mjs:54–99`、`lib/official-capital-events.mjs`、`check-sector-board.mjs:15,71–72` | 財務來源是 TWSE/TPEx/MOPS；資本事件為官方交叉驗證；族群候選禁止 FinMind 初篩 | 檔案提到 FinMind 不代表正在打 FinMind。財務金額單位也不能混用。 |
| P1 `scripts/lib/podcast-finmind-fetcher.mjs:19,120–130,670–683,832–945` | governor 管 price、adjustedPrice、institutional、valuation、revenue、holdingDistribution、financials，另有股利／分割／減資／基本資料工具 | 為 snapshot／報酬／資本事件供料，沒有 export 一個可直接重用的 news fetcher。 |
| P1 `api/finmind.js:303–313,832–845,1320–1377,1557–1584` | `news` → `TaiwanStockNews`；API 回 `date/title/description/link/source`，並附 fetchedAt／provenance | 已有受認證入口；不是 full text，也不是公司官方資料的保證。 |
| P1 `api/event-calendar.js:884–935,1097–1128,1314–1317,1828–1855` | `dividend/TaiwanStockDividend`、`capitalReductionReferencePrice/TaiwanStockCapitalReductionReferencePrice`；`news` 衍生事件 | 主流程直接經 governor；另有經 authenticated `/api/finmind?dataset=news...` 的 exported helper。UI 對失敗回空陣列，不能照搬成研究 `complete:true`。 |
| P1 `api/cron/collect-daily-events.js:42–98` | `news` 近 3 日；每股最多取 5 則寫 pending 事件 | 經 governor，有 attempted/failed 計數；既有截斷不適合作研究原件全集。 |
| P1 `api/mops-announcements.js:358–373,541–561` | 缺公司公告時以 `news` 補公告候選 | 甚至「官方成功、某股當天沒公告」也可觸發 FinMind。`source:mops/mixed/finmind-fallback` 與 degraded 必須保留，不能把 fallback 標作官方。 |

workspace 由 `podcast/tools/lib/workspace-roots.mjs:8–29` 的 `PODCAST_WORKSPACE_ROOT` 或本機 config **明確**給定；缺少或非絕對路徑即拒絕。本輪外部 source root 是 `/home/chenkuichen/app/test`，只讀。`lib/podcast-author-context.mjs:28–74,236` 現已能投影已綁 PDF、SHA、公開時間未驗證標記；沒有因此自動取得公司 IR 新聞。

## TaiwanStockNews 的可用合約與成本

- Registry：`/home/chenkuichen/app/test/src/lib/dataAdapters/finmindDatasetRegistry.js:393–411`。logical key `news`，default 21 日、dossier 14 日、canonical cache 90 日、status TTL 30 分鐘，daily-continuous。這些是程式快取／預設範圍，**不是已查證的供應商方案權限或當前剩餘額度**。
- 受治理介面：`queryFinMindDataset('news', {code, startDate, endDate, fetchImpl, timeoutMs, signal})`。P1 governor `:178–329` 產生固定 `https://api.finmindtrade.com/api/v4/data` + `dataset=TaiwanStockNews&data_id=<code>&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD`；Bearer 留在 governor。collector 不接收／寫出 token，不把 headers 或 credentialed URL 入 receipt。
- API 既有請求：authenticated `GET /api/finmind?dataset=news&code=2330&start_date=2026-10-09&end_date=2026-10-22&cache_ok=1`。內部 origin/auth 需沿既有 `api/_lib/signed-url.js:79–91` 與 `auth-middleware.js:43–50`；不得由 request Host 猜帶憑證目的地。這是格式範例，本輪未呼叫。
- governor 設定 `:26–47,79–145`：capacity 1600，1600/小時連續 refill，使用達 600 觸發警示；402 upper-limit 為 dataset cooldown，429／bucket exhaustion 為 global cooldown；預設 60 秒，可配置 1 秒至 1 小時。**狀態只在 module/process 記憶體，不是跨 worker／server／帳號的分散式配額。** 未讀 live state，不能宣稱現在有 1600 可用。
- governor 本身一次 physical fetch、無內建重試。P1 API wrapper 最多 3 次（300、600 ms 等待），只有 timeout 或 408/425/500/502/503/504 類才重試；rate-limit 與 schema/contract 不重試。新增 P3 adapter 不再外包一層重試；採 governor 路徑時每股每輪最多 1 次。N 個 unique code 最多 N 次；cache/pin hit 是零次。重複 code／window 需合併；明確 request budget 不足時先回 gap，不偷偷截斷或多打一輪。
- `api/finmind.js:73–79` 與 `finmind-day-cache.js:3–22` 明確排除 news；它一天多則，放進單日單 row cache 會丟新聞。可用既有 range cache 或完整 array 的 content-addressed pin。`cache_ok=1` 是允許 cache，**miss 仍可打上游，並非 cache-only**。
- P3 guard `finmind-research-guard.mjs:1–70`／`.py:1–64` 是研究日期／redirect guard，並非 quota governor。每次重新讀 registry 與台北日期；週三、週五或 registry air_date 全天禁止 FinMind，redirect 亦拒絕，blocked 帶 noRetry。2026-10-23 是週五，颱風休市不會解除這條程式限制。讀 pin 可做；cache miss 應記 `RESEARCH_FINMIND_BLOCKED`，不得代理到 P1 API 或 MOPS fallback 規避。

## 非 RSS 原料已經有什麼

1. **法說名冊**：P3 `collect-editorial-intake.mjs:125–185` 對 MOPS `https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1` 按上市／上櫃與月份 POST，保留 HTML、events JSON、endpoint、fetched_at、html/raw SHA。它能作「法說日期／公布檔名」索引；不能單靠名冊寫技術突破或訂單已確定。
2. **法說／IR PDF**：`prepare-cowork-materials.mjs:235–261` 只從已綁 MOPS 名冊取公布檔名，`collect-research-documents.mjs:83–103,106–190` 驗 public HTTPS、MOPS filename/form、PDF magic、32 MiB，存 `research-documents/v1` 與 bytes/SHA；一般 public HTTPS PDF 亦可由明確 sources 提供。自動材料線目前只接已綁 MOPS 名冊，沒有公司 IR 網頁發現器。PPT/PPTX 仍 gap；PDF 預設未抽字/OCR，`publication_time_verified:false`。能索引文件存在，實際里程碑／訂單 stage 必須讀原 PDF 並核事件／發布日期。
3. **重大公告**：P1 `api/mops-announcements.js` 已有日期＋codes 的官方 HTML parser、30 分鐘 cache、provenance、FinMind fallback；能提供公告候選，但目前 API JSON 不是 P3 已綁的官方 HTML raw receipt。C03 若讀 API snapshot，應稱 API response witness，保留 fallback，不能冒稱已讀官方正文；Friday 不可直接讓它觸發 fallback。
4. **現行新聞**：P3 `collect-research-news.mjs:3–36,298–465` 仍只有 CNA、UDN 固定 RSS；`build-cowork-brief.mjs:1039–1095` 驗固定 URL、`.txt` content-addressed raw，逐篇反查 RSS title/link/pubDate/description。FinMind JSON、MOPS 或 IR PDF 不能假裝 RSS 通過。
5. **O2 基底**：應以 `cloud/integration-source-manifest.json` 指定的整合樹 `/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023` 為開發基底。其 collector SHA `968a36a66c25bb5eb8a1f25ed24d676f4a512b98740d18123aafcb92955f3636`，仍 `research-news/v1`；URL normalization 與 event hint policy 是附加欄位。`O2-news-recovered` 是較早 v2，不可覆回。O2 本身未增非 RSS 來源，亦未正式部署。

## 唯一整合票 C03：有治理的補充來源＋可追原件事件索引

**Owner**：root 的 P3 整合 worker；只改上述 integration tree 的 P3 檔案。本票不改 P1、guard、registry、binding、正式資料或模型 launcher，不做上線。P1 owner 僅負責下述 live 依賴。

**範圍與最小 owned 檔**：新增 `podcast/tools/lib/research-news-sources.mjs`；修改 `collect-research-news.mjs`、`prepare-cowork-materials.mjs`、`build-cowork-brief.mjs`、`lib/podcast-author-context.mjs`，及對應來源 adapter／真正 producer→consumer integration tests。沿 O2 `research-news/v1`，保留既有 RSS `articles/source_receipts` 合約；以明確可選的 `supplemental_sources`／`event_candidates` 附加欄位承載非 RSS。consumer 必須驗附加欄位原件，不能只把摘要加進 prompt。不得放鬆既有 RSS 反查、版本或錄音後不可覆寫規則。

**介面／資料流**：

1. `collectSupplementalSources({podcastRoot, workspaceRoot, stockIds, asOfDate, windowDays:14, mode:'pin-only'|'governed', requestBudget, sourceRefs, clock, fetchImpl})`。sourceRefs 僅來自本集 selection／已綁 MOPS 名冊／research-documents／明確公司 IR PDF。不存在的來源回具體 gap，不猜 URL，不掃全市場。
2. pin/cache 驗 bytes/SHA、query window／dataset／code、來源取得時間後先讀。governed 模式先跑既有 research guard，再由 explicit workspace 動態 import `queryFinMindDataset('news',...)`；以 fetchImpl wrapper 保留原 response bytes，仍由 governor 建構 request/auth/分類錯誤。不保留 headers、token 或只存 transform 摘要冒原件。default `pin-only`；clock/registry 不可靠即拒絕上游。
3. 每來源保留 `source_type`、publisher／dataset、request descriptor（無憑證）、publication date raw／parsed、event date（未驗就 null）、retrieved_at、bytes/SHA raw refs、coverage／gaps、provenance/degraded。FinMind 為 media claim；公司 PDF／MOPS 的官方身分不自動等於已確認訂單。發布日、事件日、抓取日分欄。
4. 由 RSS、FinMind rows、MOPS 名冊及已綁文件 metadata 組 event_candidates。canonical URL／title hints 沿 O2，但不把同文轉載或同一 PDF 當多個獨立證據；保留 variants、矛盾、missing date／PPT gap。IR PDF 只提供文件索引，技術或財務 claim 未經原文確認仍 unverified。
5. fingerprint 包含補充來源設定、query window、source refs SHA 與 O2 policies；brief 重新驗 raw 與 rows 對應，再把已綁附加來源及 index 投影到 author context。configured required source 的 failure 必須進 gaps 與 complete 計算；`complete` 只代表設定來源抓取完整，不代表產業新聞或事實已完整驗證。

**live 依賴 owner**：P1/runtime owner 必須確認使用現有 launcher 的環境載入與 governor 執行 process、這輪允許的 N 次 budget，以及跨 process 配額分配；不搬 token。若選 HTTP route，需已授權且明確的 internal origin/auth，並提供真正 cache-only 或禁止 FinMind fallback 的保證；目前 `cache_ok=1`／MOPS API 都沒有這項保證。依賴未交前只交 pin-only／fixture，不聲稱 live source 已接通。供應商方案是否允許 TaiwanStockNews、當前剩餘額度與 token 的存在，本輪均未查證。

**正測試**：同一 isolated fixture 跑材料 producer → 新來源 adapter → collectResearchNews → buildCoworkBrief → author context；RSS＋同股同日 2 則 FinMind＋MOPS 名冊/PDF metadata 全保留，逐原件 SHA 可重算。驗 URL variants、同文非獨立雙證、正確 event/publication/retrieval 分欄、range cache hit 零上游、dedup code/window 後 N 次上限及 receipt provenance。

**負測試**：週五／registry air_date／壞 clock 或 registry 全部零上游；redirect、token/query/header 洩漏、缺 workspace、超 budget、402/429、malformed/schema error 不重試；failure 與合法空陣列分開。raw SHA／bytes 漂移、假 rows、未知日期、未綁或越界／symlink ref、future／超窗資料、MOPS fallback 假官方、PPT 假已讀、單日 cache 丟第二篇、已消費 brief 覆寫皆拒絕。O2 v1 真 consumer 與原 tests 必須持續通過。

**Done／停止點**：一次完整同樹測試、精確 diff／source hashes、真 producer→consumer receipt、上述負測試；無 token／上游請求（本日）／formal mutation。提供明確 `pin-only` 可用與 live 依賴狀態即關票；不把來源索引完成寫成公司技術／訂單已驗、EP66 可錄或正式新聞全面接線。失敗只留負回執與具體 owner 依賴；不改 gate、不擴成配額平台重建。

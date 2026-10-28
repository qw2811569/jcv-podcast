# 產業地圖半年課綱與時間軸交付驗收

日期：2026-09-08(Tue)。此檔只記本輪交付與證據；未來課程安排的唯一入口是 [整季課綱](../industry-map-roadmap.md)。

## 本輪範圍

- 25 個週三：2026-09-09(Wed) 至 2027-02-24(Wed)。同一產業連續加深 2–4 週，再按排定日期回看；每週含具名公司、比較焦點、來源、當期更新任務及進退條件。
- 課程時間軸：六產業 × 六個月，月份代表研究與驗證窗口；價格退出與核心論點失效各自獨立執行，持倉不隨教學換題。
- 固定網頁 [半年產業波段時間軸](https://34-80-207-76.sslip.io/podcast-cron/industry-map/#trade-map)；原 94／100／112 教學價格附圖改在 #price-risk。
- 原生 [Claude Artifact](https://claude.ai/code/artifact/1c6b1176-c19e-40a8-bb2a-4ac1198bce5c)：沿用原 ID 與 private，保留完整 25 週。

## 實際雙向互審

原生 Claude Code（Opus）寫全季課綱與 Artifact，並實讀 Codex 的時間軸 JS／CSS／HTML。Codex 與獨立 agent 逐週審 Claude 的課綱，再由 Claude 修正同步 MD／HTML。工作回合在本輪暫存 season-review，以下保留影響交付的結論。

- Claude 指出：跨市場／跨產品公司不可硬套同層廣度、同一台積電總營收不可算成兩條產品鏈驗證、月份切換不能假裝重新確認進場。Codex 均修正並加頁面斷言。
- Codex 指出：折舊應從可供使用狀態起算；新擴產未認列不能抹掉既有公司獲利；Micron 財季不可套韓廠年度窗口；未來公司狀態須每週重驗；非 AI 必須有具名候選、研究期限及回訪。Claude 同步修正。
- Claude 撤回「列公司即排名」「2／3 廣度幾乎無鑑別力」「台灣週三一律只有前一天資料」等超出證據推論；保留具體可驗的限制。
- 最後窄修：來源連結部分失效會提示且保留有效來源；缺 gate／歷史資料或對應 DOM 不抹掉時間軸；detail 狀態讀 canonical label。獨立 runtime 負測覆盖以上缺漏。
- 課綱二審最後三點已驗修復：W07／W17 展開具名；W25 排定 2027-03-03(Wed) 素材回看；W24／W25 不單憑一月月營收定調，其他新證據與既定進退照常。

## 交付狀態與驗收

- 本機時間軸：36 節點 × 1366／390／375px、全點擊、鍵盤、錨點、零全頁橫溢出及缺資料負測 PASS。
- 既有價格附圖與全站：維持原風險互動；verify.mjs 四 viewport／配色／對比／sources／資料 gate PASS。source tree SHA-256：694b0f430518eb9fc122f607bb827f5bb540e3776c205593491ac79da89df73e。
- 原生來源本機：25 個精確週三、75 重點、6 月切換、1366 淺／深與390手機版、零溢出 PASS；已目視桌面時間軸與手機 Artifact。當期研究尚未完成的未來週均為計畫。
- VM 最終 bundle：6824ba96e876ae92ffc3f767fb400521221d3ad83c7c137ceb88416ae4029754。腳本 SHA-256：0ce14c48cb9b7b6d74e8363b020067e0a32b122d18ca1972ed76d42bb2510b19。
- 同 VM replay stage：/tmp/wave-timeline-replay.a2l7qr。真實私有 pointer 切換／還原成功；錯 baseline、非白名單 archive 均拒絕；獨立 agent 經 live-ssh 比對本機／archive／stage 六檔並給 GO-replay。
- 正式 VM 部署完成：active 指向 industry-map-6824ba96e876ae92ffc3f767fb400521221d3ad83c7c137ceb88416ae4029754。Codex 與獨立 agent 各自 live-ssh 讀回六檔 hash，全符 manifest；index.html:242 為新版 #trade-map、:271 為 #price-risk，CSS／JS 引用存在。舊 f415 release 與其 index hash 原樣保留，外部仍 401／Basic podcast cron／private, no-cache, must-revalidate。Claude 已實讀最後 JS、親跑 targeted tests 並明示窄修核准。
- 原生 Artifact 最終讀回完成：同 ID、owned by you, private、標題不變；publish label 為「全季二審修正 · 來源改受版控」（這是版本標籤，不代表本地已 commit）。原生完整 HTML 113,846 bytes。Codex 獨立比對確認完整來源去尾換行後逐字存在於讀回正文，25 週／25 節點／6 月份一致；最後尾表殘留舊說法已歸零。原生讀回完整檔再於本機渲染三個 layout／theme、全月份與全部週卡，也 PASS。

### 原生交付指紋

- 課綱 SHA-256：c60208012ed653b5de67c1295faa890b4f5c3cc101f5cb2726dd55096dcf1cbe；git hash-object：f28e69ffad7fa0b63c41789af546d0179bfeaea7。
- 發布來源 HTML SHA-256：924a9e42bed0c5634705af69990a880df5d734f208f560812c3ce9a9549fe9b5；git hash-object：8d0d309f0afb25bd234f80de4cc5a693ef595ba9。
- 平台完整讀回 SHA-256：2301c270a7857d509ef59779cb5992430786c1c1fc751c32503743c4bccbad6f。平台包入 frame head，故整檔 hash 與來源不同；核心正文已獨立比對相同。
- 平台 read 實際落檔：/Users/chenkuichen/.claude/projects/-Users-chenkuichen-app-test/6dbbb041-a619-44cc-9d30-bc6671ac9043/tool-results/artifact-1c6b1176-1788813097-465f.html。
- 讀回在 2026-09-08(Tue) 台灣時間進行；read 未提供版本號或精確平台更新時間，沒有以本機時間冒充平台時間。圖為靜態備課計畫，EP53 的當期研究／錄音未因 Artifact 發布而變成完成。

## 邊界與另列待修

此輪沒有改 registry、成交、已錄進度、cron、raw 或研究生成器；沒有 commit／push；沒有改 VM auth／nginx 或重啟服務。線上 UI 尚未用已登入瀏覽器實測；本機畫面、VM 實檔與外部未登入 401 分別驗證。

唯讀執行 `node tools/prepare-industry-map-week.mjs --status --episode auto`（cwd podcast）發現既有 EP53 `curriculum_ref SHA 漂移：產業地圖/data/overview.json`，`--prepare` 亦受既有驗證擋住。這是先前教材來源變更後的 state 引用問題，本輪未改 state 或繞過 gate。25 週課綱與 Cowork 讀取契約已接入文件，不把這件事宣稱為完整 25 週排程程序已驗通。

研究底稿仍為原 2026-09-02(Wed) 截點；2026-09-08(Tue) 是教學排程與本輪驗收日，沒有冒充當日市場訊號。歷史月營收／相對動能僅描述性研究，未證明六鏈的輪動順序或完整交易策略有效。

## Primary 查核追加：非 AI 具名研究候選

2026-09-08(Tue) 以官方公司頁、官方永續報告逐一核對**基本業務角色**。以下僅足以建立研究候選與比較問題，未驗當週動能／相對競爭力／市場排名／估值或入場條件；也沒有宣稱五條鏈已備課完成。產品頁的公司自稱領先不採作外部排名。

| 教學候選 | 本輪已驗的角色／比較邊界 | 官方原件 |
| --- | --- | --- |
| 長榮 2603／陽明 2609／萬海 2615 | 三家可放在貨櫃航運層研究；課前再補同期間航線組合、即期／長約暴露、船舶成本與現金。不能先斷言哪家公司最吃到未來運價或固定旺季。長榮與萬海此處報告只作穩定業務角色依據，不引用舊船隊數量作現在比較。 | [長榮官方 2023 永續報告](https://csr.evergreen-marine.com/pdf/csr-policy-report/Evergreen_CSR_2023.pdf?v=202409)、[陽明公司綜覽](https://esg.yangming.com/esg/company_profile/1/)、[萬海官方報告「關於萬海航運」](https://esg.wanhai.com/wanhai/public/uploads/files/d1585108db05e540512360ee1241da54.pdf) |
| 台塑 1301／台化 1326 | 台塑產品有 PVC、聚乙烯與聚丙烯；台化有 ABS／PS／PC 等塑膠及芳香烴相關產品。只能先分產品、原料與價差，不能用單一「塑化報價」替兩家公司排名。課前研究要選相同產品子鏈或明列跨產品對照。 | [台塑產品與業務](https://www.fpc.com.tw/fpcw/index.php?id=1&op=res)、[台塑生產量值產品列表](https://www.fpc.com.tw/fpcw/index.php?c=14&id=12&op=res)、[台化產品](https://www.fcfc.com.tw/product)、[台化化二部業務](https://www.fcfc.com.tw/data-20667) |
| 上銀 2049／直得 1597 | 可選**線性運動元件層**：兩家均有線性滑軌相關產品。上銀亦有滾珠螺桿與多軸機器人；直得亦有線性馬達平台與小型機械手臂。避免把母公司全部營收都叫機器人收入；課前只在選定子層比產品規格、應用、訂單、稼動與毛利。 | [上銀官方产品](https://www.hiwin.tw/)、[上銀主要產品與服務](https://esg.hiwin.tw/en/ch3/ch3_1.aspx)、[直得線性滑軌](https://chieftek.com/products/linear-guide-series/)、[直得公司資料／1597](https://chieftek.com/stakeholder/shareholder-services/key-informaiton/) |
| 漢翔 2634／雷虎 8033 | 這是**跨角色對照，不是同層排名**：漢翔軍機製造／維修與引擎等國防航空業務；雷虎 TTROBOTIX 有無人機與水下遙控載具業務。需要把各自標案、認證、驗收與量產主體分開，不能把國防總預算當共同營收。若要同層排名，課前另尋同子系統可比公司。 | [漢翔官方業務領域](https://www.aidc.com.tw/tw/about/business)、[雷虎集團官方業務](https://www.thundertiger.com/)、[雷虎官方投資人資訊／8033](https://ttg.thundertiger.com/stock/) |
| 保瑞 6472／台康 6589 | 可選 CDMO 作研究框架，但產品／收入角色需分開。**不能把保瑞寫成「只做小分子」**：官方現行介紹已列小分子與生物藥 CDMO。台康有生物藥 CDMO 與 biosimilar 開發。可比特定製程服務的客戶轉移、驗證批次、量產與產能利用；自有藥／授權等收入另拆，不把臨床里程碑直接當 CDMO 接單。 | [保瑞官方業務與歷程](https://bora-corp.com/)、[台康官方 CDMO／產品](https://www.eirgenix.com/)、[台康中文公司簡介](https://zh-tw.eirgenix.com/about-eirgenix) |

### 課綱如何使用這些候選

可寫「研究候選：X／Y；先驗某個同口徑欄位；於開課前一週完成素材核查；於明確某週回看」。這是排研究工作，不是提前宣布它们屆時領先或值得買。資料尚短的鏈可以留下清楚的課前交付與縮題備案，無須現在捏造完整結論，也無須把補課全部拖到學期結束。

### Micron 財季反證的官方依據

[Micron FY2025 Q4／全年官方結果](https://investors.micron.com/news/press-release/2025/Micron-Technology-Inc--Reports-Results-for-the-Fourth-Quarter-and-Full-Year-of-Fiscal-2025-09-23-2025/default.aspx) 直接寫其 FY2025 結束日為 2025-08-28(Thu)，發布日為 2025-09-23(Tue)。[官方季度結果入口](https://investors.micron.com/financials/quarterly-results/) 同樣把 fiscal quarter 與 ending date 分欄。這足以否證「三家都在一月發布 4Q／全年」；不以這份舊財報推定 2027 精確發布日。

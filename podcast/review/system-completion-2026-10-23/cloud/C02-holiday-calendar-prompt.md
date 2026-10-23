# C02-holiday-calendar：臨時休市更新與來源驗證

你是此票的真 Codex Cloud 實作者。你不是唯一工作者，不回退別人改動；不碰 O1 deadline／O2 news 所有權。今天要錄 **EP66**；EP65 已發布且受保護。

## 固定基底、額度與邊界

- Repo `qw2811569/jcv-podcast`，原生 Cloud environment `jcv-p3-review`／`6ad1968ccfd48191988f35f28ba7b8a8`。
- Branch `p3/b3-r2-completion-20261022`，預期實際 checkout HEAD 必須恰為 `ee1f967dab3a0c369d6616fac52178a30d437eaf`。先讀回確認；不符停下，不能換 P4／合併主線／猜另一環境。
- Controller 已在 jcv-code-dev 驗 physical P3／遠端 branch exact HEAD／shared-context revision84 PASS。Cloud 若缺主機共用頁就如實記錄，只做隔離 source／fixture，不做 VM、GCP、部署或正式 writer 操作，不假造該頁。
- **1 次實作 + 最多 1 次針對修正**；不無限迴圈，不另派任務。交可回收原生 full diff／commit，禁止 merge source、deploy、正式機／staging／CI 操作。

## 所有權

只准改 `podcast/tools/prepare-research-mainline-calendar.mjs`，新增其直接測試 `podcast/tools/prepare-research-mainline-calendar.test.mjs`；必要時可新增小型獨立 helper `podcast/tools/lib/research-mainline-calendar-refresh.mjs` 及 `podcast/tools/lib/research-mainline-calendar-refresh.test.mjs`。不得改既有 strategy／job／witness／consumer 的政策或校驗以求通過。已有 prepare direct regression 在 `run-research-mainline-job.test.mjs` 內，**只讀並回歸，不改整份 test 來放寬契約**。

交付說明如需寫檔，只准 `podcast/review/system-completion-2026-10-23/cloud/C02-holiday-calendar-report.md`；精確列測試命令、exit／pass／skip、來源型別、控制面規格、consumer 所需後續所有權及未解缺口。

## 今日問題與真原件

Root 的 formal readback：EP66 已 active／fri，10/22 preclose／provisional pack 有 10/16→10/22 同窗 TWSE＋TPEx。年度 `research-mainline-trading-calendar-2026-10-23.json` 有27列，缺 10/23 臨時休市。這是當前已驗快照，Cloud 沒有 runtime 不得假造。

使用者明示今天休市；controller 本輪已實開土地銀行自己的證券網站公告：

`https://stock.landbank.com.tw/Index_CH/Index_Detail.aspx?ct=1&id=P0066&n=P0054&open=5025`

該頁 2026/10/22 公告說明 115/10/23（星期五）因颱風，證券與期貨市場全日休市，另談交割與定額作業順延。這是**銀行公告原件**，不是 TWSE holidaySchedule raw，也不是 owner 自述；不可把 10/23 臨時休市偷換成 10/26 國定補假。只將其視為年度表需核對的矛盾證據。來源不可達不能把 prompt 轉述當成當次抓取成功。

現有 `prepare-research-mainline-calendar.mjs` 73–75：已有檔通過 parser 就回 `READY / source_state:existing`，不 refresh。原 canonical fetch 只有 `https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule`。`RESEARCH_MAINLINE_V2_CALENDAR_CONTRACT`／V3 都是 market TWSE、evidence_role CALENDAR，parser 只接受 exact keys 的原始年度 JSON array，SHA 綁定原始 bytes。不要藉插人工 row 偽造該 raw。

## 必須先查清的實際契約

讀 AGENTS／INDEX 與 podcast 操作契約；沿 actual symbols 查：

- `prepareResearchMainlineCalendar` 的執行窗口、registry race、安全 path／create-only 寫入。
- `parseResearchMainlineTradingCalendar`、V2／V3 calendar source／execution window 契約。
- `inspectResearchMainlineJob`、calendar_sha256／window_key／consumed evidence／issuance／sourceRefs 的 producer／consumer，辨識什麼時刻已消費、哪個 record 釘住SHA。
- `check-post-close-witness.mjs`、postclose 與市場包 effective date／雙市場責任；只讀，不拿年度日曆一張表冒完整 witness。
- `run-research-mainline-job.test.mjs` 裡現有 producer／freeze／race／calendar tests。

圖譜本輪對 podcast/tools 為 excluded，必須讀指定 source，不把空圖搜尋當成不存在。

## 要交的最小合法通道

提出並實作有明確來源型別／控制面輸入的最小『臨時休市更新／來源驗證』通道，**只作用於未消費 EP66 或新集下次輸入**。

- 沒有明確 refresh／revision 身份不能靜默換既有 bytes。若使用 verified TWSE refetch，必須仍保留 true official raw，驗 URL／HTTP／content type／size／year／parser／hash、原SHA、current registry，保存舊原件並做 race-safe compare-and-swap；同版重跑冪等。
- 必須逐一查真正的 consumed／issued pin；已消費、已發行、terminal 或曖昧狀態拒絕覆寫，不能刪 lock／jobstate／舊SHA／nonce 來重置。
- 外部臨時公告與年度表矛盾時，先按實際 source policy 決定它能否成為控制面輸入。**若既有契約只允許 TWSE 年度 raw，不能把銀行公告合成 TWSE row 或直接授權 closure。** 應實作安全的明確拒絕／衝突回報，交後續 source contract／consumer patch 的最小設計與精確拒絕測試；保留 formal 阻擋是合法交付，不能偷放寬宣稱已解今日真日曆。
- 若真有既有合法公告輸入入口，應 exact 引用原件、source type／取得日期／SHA／影響日期及 markets；不能只憑 owner 一句話、任意 JSON callback、hostname 看似官方或 regex 命中就宣布全市場休市。
- 已知當期臨時公告矛盾時，不能僅因年度表 missing 該日期就推論開市；已有 current 衝突或 refresh 來源不可達時不能沿 stale existing 假 `READY`。普通未有衝突的年度日曆推導規則維持。明確區分 source-ready、conflict、unavailable、consumer-supported、recording／formal-ready。
- `lastEffectiveDate` 必須由既有合法窗口與同窗雙市場來源推導；10/23 休市可用10/22以前既有真行情，但不能寫10/23零報價、改選股／CASH／研究主張、補造發行或冒用 witness。
- 不動22:00／23:59 deadline，不做行情 API 或正式製作，不改已錄已發布稿、Notion 或其他 repo。

## 必要行為測試

用 isolated filesystem＋fetch fixtures 驗真 prepare function／actual source validation 與 consumer 拒絕，不只 schema：

1. 臨時公告 vs annual 矛盾：未支援的來源型別明確拒絕並保留原年度 bytes；合法 TWSE raw 更新（若有通道）只更新未消費集，兩者不能混成同一份原文。
2. 舊SHA已被真 job／brief／issuance 釘住，或 terminal／消費狀態不明：拒絕覆寫且原 bytes／pins／模型次數不變；不能只用 deps 回 true 的假 pin 檢查。
3. `lastEffectiveDate` 與同窗 TWSE＋TPEx：使用實際現有 consumer／resolver 證明或給精確不支援拒絕；不宣稱單市場fixture就是雙市場完成。
4. 相同輸入重跑 exact no-op；refresh 期間 registry／calendar／consumed pin 競態阻擋；無 symlink／path escape。
5. 來源不可達、redirect、錯 year／content-type／損毀／缺官方原文時不假READY、不覆寫、不寫零報價／CASH／issuance。
6. 原普通週四預抓、週五合法來源與已發行停止 regression 維持；本票不能為放綠改既有 test。

執行新 direct suite 與相關原有 regression，列 exact 命令／exit／通過與跳過，使用 mock fetch 但真生產 code／bytes／pin；不使用 live runtime。若 consumer 變更超出所有權，交可審 patch／具體依賴及負收據，明列 bounded status，不把防錯元件通過稱 EP66 真正式日曆已修好。

Root 用真 `codex cloud status TASK_ID`／`codex cloud diff --attempt 1 TASK_ID` 回收後另審整合。本票不自動 merge／deploy、不自行擴大來源權威。

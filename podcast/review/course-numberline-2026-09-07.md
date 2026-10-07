# 課程數線與 Artifacts 交接驗收

日期：2026-09-07(Mon)。範圍僅產業地圖的進退場教學與週三原生 Artifact 交接；沒有新增個股推薦、交易、歷史績效、排程或 Notion 修改。

## 數線教學

固定入口：https://34-80-207-76.sslip.io/podcast-cron/industry-map/#trade-map（沿用既有登入保護）。

假設成交 100、價格退出觸發 94、假設第一停利 112；原計畫 R＝6。四種情境為原計畫、順利走強、跌破失效、追高之後。追到 106 後潛在報酬／計畫風險降為 0.5 倍；圖軸仍以原 R＝6 計，沒有偷換單位。價格風險與核心論點實質失效各自可觸發退出；日期與節目換題不觸發換股。價位、2 倍門檻、分批方式均為教學假設，未回測；94 是觸發點，流動性／滑價可能讓實際損失超過計畫。

修改原有 39 筆日曆退出文案與 index，移除必須財務與價格同時轉弱才風控的錯誤限制，重建 bundle 與來源包。沒有更改既有產業事實或 published calls。

## 真實互審與反例

Claude Opus 參與方案、Artifact 文件與實作 QA。Codex 反對並由 Claude 撤回三項不實／矛盾補充：把假設 100 當訊號日收盤、無槓桿多單虧損無上限、盤中退出與隔日退出混用。

Claude 實作 QA 又抓到投影免責超出畫面、regex 容許在獨立退出後追加 AND 條件、fail 情境幾何未被測到。Codex 全數修正，先加完整 caveat 可見性斷言，實跑變紅後才調整 CSS；補全四情境正常／投影幾何、fail 截圖與「計畫值，非已實現報酬」。

`產業地圖/tests/withdraw-policy.mjs` 是已互審文字的 exact contract，不是假稱能理解任意中文的語意分類器。五個拒絕反例含原站真正的 AND 文案；Codex 與獨立 agent 都經 SSH 從舊 VM release 讀到相同 39 筆，來源可重現。測試／原文 fixture 與新圖同在 self-media 獨立 repo 的本機工作樹，尚未 commit／push。

## 本機驗證

- `node 產業地圖/verify-trade-numberline.mjs`：PASS，1366／390／375，四情境、算術、獨立退出、幾何、鍵盤、投影、主題、列印。
- `UPDATE_QA_MANIFEST=1 node 產業地圖/verify.mjs` 後重跑正常模式：均 PASS，保留六鏈與原有四版面。
- 資料 SHA：`e9de78bd87e71e2adb36f6e9622a1c1e19884b02cfed71274344decf87ee0dfd`。
- 完整來源樹 SHA：`d29f9b90fa4eed73268468b9be85e0352f01d2af0c5e7159a032a73e5bac8413`（含新增政策 helper、fixture 與 targeted verifier）。
- Codex 實看 1366 原計畫與 375 失效截圖。手機縱向捲動，1366×768 投影要求完整風險提醒同屏。

Claude 最終複驗另要求將 index 的兩個學員可見退場段落納入同一 copy contract；已補實際 DOM 比對、記憶體內改成 AND 必須拒絕再還原的測試。正反 fixture 都是獨立 literal，targeted verifier 同時驗 42 格與 placeholder，缺退出欄位不能被 truthy filter 跳過。補完後 targeted／完整驗證再次通過。最後由 Claude Sonnet 實跑 DOM mutation 與 helper 常數 mutation，承接 Opus 前輪的阻斷條件，對數線實作三項驗收簽署通過；Codex 讀回接受。這項通過不包含原生 Artifact runtime 或登入後的遠端 UI。

## VM 發布

已於 2026-09-07(Mon) 19:13 台北時間發布。新 release／archive SHA：`f4151a55bfc5ea142bc9bdc6bc30b74b7078656e2d3c7176479d932372f9cf6f`。相同封包先在 VM 複製舊版本演練切換與還原（stage `Hi7I8s`）；獨立 agent 經 live SSH 驗 archive、receipt、七檔 SHA 與舊站未變後給 GO-replay，才發布。

發布後 Codex 與另一獨立 agent 各自讀回正式 symlink、新站七檔 SHA、`index.html:241` 的 `#trade-map` 及 CSS／JS 引用；舊 release `f808cdbbdc0260b52948c01360244c81cfb18e117dcb2083cf38b3c391b75457` 保留且 index SHA 未變，可原子還原。公開未登入 HTTPS 仍為 401、Basic realm `podcast cron`、`Cache-Control: private, no-cache, must-revalidate`。沒有修改 Nginx、Basic auth、服務或重啟；沒有刪除舊資料。

範圍界線：本機瀏覽器驗互動／視覺，VM 驗實際部署 bytes／入口／認證邊界；沒有登入後遠端瀏覽器的 UI 驗收，不冒充該項已測。

## 原生 Artifact

直接交 Claude 使用原生 Artifacts；不要求主持人開桌面對話、GUI／AX 或目視側欄。固定那一份「韭菜之聲｜週三產業地圖講解」，以本週簡要與白話講解大綱為主，下方保留資料／進度。

文件接線已落於 `cowork-workflow.md` 步驟 7 與 `wednesday-artifact.md`。重跑須比同集／日期／全部來源版本，以及原生身分、版本、Only you 與正文讀回；失敗留 pending，不能盲目重建，也不擋已驗錄音稿。

19:13 前的 `--print` Code runtime 缺原生 Artifact 工具，當時 ID／連結維持 null。23 時再次核查官方 CLI 文件，確認那是 SDK 模式的預設限制，不能推論成 Claude 無法建立；以下為同日後續實際交付。

Claude Opus 以原生 CLI PTY 實跑 list → publish → read，建立 [韭菜之聲｜週三產業地圖講解](https://claude.ai/code/artifact/1c6b1176-c19e-40a8-bb2a-4ac1198bce5c)。平台讀回標題與 `owned by you, private`；Codex 獨立核對原生回傳與完整 HTML，最新 35.3KB 讀回包含本輪來源全文。版本號未暴露，更新日期只到日，不推測細項。

Codex 內容互審要求移走主畫面的內部流程用語、改白話、釐清「產業地圖系列上次實錄為 EP51」，補上條件到位才調整持倉。Claude 接受並更新同一 ID，重新讀回。三組本機版面（1366 淺色／390 手機／1366 深色）、五個要點、折疊互動與無橫向溢出皆 PASS；Codex 實看淺色截圖。這是本機來源版面驗證，不冒充登入後的遠端 UI 測試。

固定身分已保存在 `wednesday-artifact.md`，後續沿用同一連結。launcher 新增 opt-in `--interactive`；獨立 agent 回歸測試 6/6 PASS，Codex 重跑通過。既有排程時間、ID、raw 與稿件流程未改；週三 Scheduled 更新仍待排程實跑回執。EP53 主題提案與已排先進封裝的差異仍明列待對帳，未擅改 canonical。本次 Artifact 是備課投影，沒有補造本週行情或已錄進度。

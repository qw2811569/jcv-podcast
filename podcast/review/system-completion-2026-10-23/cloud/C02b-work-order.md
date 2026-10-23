# C02b：官方臨時休市 witness、真 CLI 與跨程序消費邊界

Dispatch state: READY_TO_SUBMIT。root 已提供並 push 下列 exact 遠端 base；Cloud 必須自行核 HEAD，controller 尚未用 task ID 宣稱啟動或驗收。

- Native Codex Cloud environment: `6ad1968ccfd48191988f35f28ba7b8a8`（既有真 P3 environment，不能借 P4）。
- Required branch: `p3/system-completion-20261023`
- Required checkout HEAD: `084246953f12948cff387ddf87c154f6bad22ed2`
- 你是真 Codex Cloud 實作者。controller 本機不實作、不操作 Git，只派工及回收原生 status/full diff。
- 一輪實作，回收後一輪獨立反證，至多一次定點修正；不得自行加輪、啟其他 Cloud 任務、用 best-of-N 追加嘗試或用本機 subagent 冒充 Cloud。

## 先決讀取與停止線

先按 AGENTS 讀共享環境 context／check、repo INDEX 與領域入口；若 Cloud 不具本機共享 context 路徑，明報該差異，不猜正式 VM 或外部 repo。所有動作限此 Cloud checkout。確認 `git rev-parse HEAD` 精確等於上列 SHA；不等即停止實作、保存實際 SHA／錯誤，不 checkout 任意別支來湊。你不是唯一工作者，不 revert 他人改動。

輸入路徑均相對 repo：

1. `podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.md` 及 `.json`：本輪真官方原件、raw_base64／抽取文字、hash、consumer 契約與原票限制。
2. `podcast/review/system-completion-2026-10-23/cloud/C02-holiday-calendar-final.diff`：C02a **尚未接受**的 seed；SHA `a8efa6fb32282c70d681c39963d7df3919ded09f4d2b296f431684f2fe32e9fb`。檢查後只在 Cloud checkout 套這兩 owned 檔；若已是相同 seed，記錄而不重套。不得把 seed 原本最後 check→rename 的 race 當安全完成。
3. `podcast/review/system-completion-2026-10-23/cloud/C02-holiday-calendar-source-review.md`、`C02-controller-correction.json` 及原 RED／diff receipts；先理解缺檔 conflict 0fetch0write、壞 state 不得當未消費兩個已修反例，不回退。
4. `podcast/review/system-completion-2026-10-23/ep66-source-readback.json`、`ep66-production-preflight.md`、`episode-state-audit.md/json`：formal snapshot 只作隔離 fixture 輸入；不得連正式機驗證或改寫。若路徑在 base 缺少，列精確缺檔，不假裝有 native 原料；可先完成不依該檔的安全部分。

## 本票前向工程權威

使用者已明確授權「今天台股休市、改進整個系統」。root 已判斷可建立**工程上的新 source-bundle contract**，新增 `docs/contracts/trading-calendar-sources-v2.md` 供 root review；這不是本人投資 ruling、正式 policy 簽核或改寫歷史的權威。不得編造 owner signature、核准時間、政策 amendment 或正式採用 receipt。

新契約僅處理來源／消費邊界：保留 annual 原 raw，與 TWSE／TPEx 各自 typed 當次官方 raw／text／hash 組成 append-only 新 generation。不得合成當日 annual row、零報價、CASH、發行或結算。

原 v2/v3 交易日曆 parser、選股／評分／exit/entry 語意與已發行 policy raw replay 必須維持。可做新前向 adapter＋CLI＋真 consumer fixture；若 exact 舊 strategy 無法合法接受新 bundle，須具名回 `CONTRACT_AUTHORITY_REQUIRED`。不能默讀新 bundle、改 expected schema、重簽 v3 policy 或用測試 fixture authority 假裝正式授權。新工程 doc 應明列這個 fail-closed 邊界及需要 root 合版／正式採用的剩餘依賴。

## 已驗證的當次官方原件

不要再找新聞來代替官方 raw。這些 URL 是沿官方 home→list form/script→API 真 ID→detail 取得：

- TWSE 原頁：`https://www.twse.com.tw/zh/about/news/news/content.html?8a8216d6a0fa351b01a1638507a10203`
- TWSE detail：`https://www.twse.com.tw/rwd/zh/news/newsDetail?id=8a8216d6a0fa351b01a1638507a10203&response=json`；SHA `0ee4c564cac1659a6255e287e20d58bbaa780436bbd7af7e97615b8ca0668fb9`，391 bytes。
- TWSE PDF：`https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf`；SHA `07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f`，113085 bytes，原生文字 UTF-8 SHA `7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7`。115/10/22 發布，detail metadata 20:10，115/10/23 集中交易市場全日休市、應屆交割順延。
- TPEx 原頁：`https://www.tpex.org.tw/zh-tw/about/company/press/detail.html?23117`
- TPEx body：`https://www.tpex.org.tw/www/zh-tw/news/detail?id=23117`；SHA `5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220`，703 bytes。115/10/22 發布，因薔琵颱風，10/23（週五）櫃買有價證券及公告所列衍生性金融商品停止交易一日，款券順延。

最終封存時間為 2026-10-23T05:12:45Z。audit JSON 內已保存三份完整 raw_base64 與 exact PDF native text，可直接 decode 為 isolated fixtures；先重算 SHA。不得手抄文字充 raw、恢復 OCR、把 TPEx 衍生性金融商品誤稱 TAIFEX。銀行／CNA／owner 敘述都不是 TWSE annual raw。

10/23 不等於 10/26 補假；年度 27 列未含臨時公告，不能當開市證據。今日 EP66，不是已發布 EP65。native snapshot 有 baseline 10/16、10/19–22 的 twse/tpex provisional rows；這不是已通過 pack checker，也不能由新聞直接推出資料完整。

## 必須做成的行為

1. 寫上述 source-only v2 工程契約，新增有界 typed witness／bundle validator。source descriptor 至少綁 issuer、market、affected date、全日範圍、publication/retrieved timestamps、原 URL／ID、raw path/bytes/SHA、text/extraction SHA；只接受明列 TWSE 當次 PDF＋TPEx 當次 JSON 型別。原始 PDF／JSON 及抽取 bytes 各自有 hash；不能靠 URL 長得像官方就給信任。
2. 真 CLI 明確收 bounded regular-file source manifest＋expected SHA，先驗 source/path/hash/consumption，再任何 fetch/write。未知旗標、symlink、escape、錯 SHA、只單市場、正文日期／全日矛盾、媒體錯誤／不可抽取／來源不可達均 fail closed。不得只暴露 JS option、任意 force flag 或靠 helper 測試簽 CLI 完成。支持隔離 fixture 真 child process；不得呼叫行情 API、FinMind 或正式 writer。
3. 真 source prepare＋至少一條既有 runtime consumer 路徑使用同 generation。原 annual raw 不變，append-only 新 content-addressed source bundle，expected current generation／previous ref 有界驗證；相同輸入重跑 no-op，改 manifest 或 consumed/issued generation 不得替換。新 bundle 不默寫 mutable latest 供舊 consumer 偷吃。
4. 同窗 `twse`＋`tpex` 最後完整 session 由現有 `market-pack` 的 `as_of/session_dates/rows/source_evidence`、必要資料完整度與真 checker 證明。EP66 10/22 是要驗的候選，不是硬填的結論；單市場、錯日期、漏 session、PENDING/FAIL、無 raw receipts 或捏造10/23資料都拒絕。實接 `market-closure`／postclose intake／scanner/reveal 中必要 producer/checker 路徑；不可只新增 `lastEffectiveDate` JSON 欄位。
5. 共享 lock＋fresh pin fencing：查清已有 post-close OS producer.lock、production-tick lock、mainline per-episode/settlement lock，明列不死鎖順序與 writer ownership。在同受保護邊界 fresh 讀 registry、bundle generation、state/brief/receipt/freeze/issuance pins，append／consume前再驗；已 consumed/issued 原 path/bytes/inode/SHA 不變，任何損毀／未知 shape 不能證明未消費。不能刪鎖、猜 stale owner、清 state、重設 budget。
6. 必須用兩個獨立 OS process 與 barrier 證明：另一程序在前置檢查後／append前／pin前取得消費權或換 generation，受保護流程停止於任何模型與 protected mutation 前；busy/crash/重跑都不假 READY、不重花 budget。不接受單 process spy 或「再檢查一次然後 rename」當跨程序交易證明。

## Owned scope（上限；保持小改）

可修改下列 exact paths 與其直接測試，或新增必要小 helper／直接測試。若確實需要未列檔，保留安全拒絕並交 remaining diff 設計，不擴 owner。

- 新工程 doc：`docs/contracts/trading-calendar-sources-v2.md`。
- `podcast/tools/prepare-research-mainline-calendar.mjs`／`.test.mjs`；`podcast/tools/podcast-mainline-preflight-trigger.sh` 與其既有直接測試。
- 新 `podcast/tools/lib/closure-witness.mjs`／`.test.mjs`；若需獨立小型 generation lock helper 可新增 `podcast/tools/lib/calendar-source-lock.mjs`／`.test.mjs`，不建新平台。
- `podcast/tools/lib/market-closure.mjs`／直接測試；`podcast/tools/collect-market-pack.mjs`／直接測試；`podcast/tools/check-market-pack.mjs`／直接測試（只日期／來源，不能改廣度／法人／選股語意）。
- `podcast/tools/collect-editorial-intake.mjs`／`.test.mjs`；`podcast/tools/lib/editorial-intake.mjs`／`.test.mjs`；`podcast/tools/check-editorial-intake.mjs`／`.test.mjs`。
- `podcast/tools/run-slot.mjs`／`.test.mjs`；`podcast/tools/post-close-trigger.sh`／`.test.mjs`；`podcast/tools/post-close-producer-lock.test.mjs`。
- `podcast/tools/lib/research-mainline-strategy.mjs`、`podcast/tools/research-mainline-strategy.test.mjs`（新 source adapter／具名拒絕與舊契約相容，不能改政策語意）；`podcast/tools/lib/research-mainline-job.mjs`、`podcast/tools/run-research-mainline-job.test.mjs`；`podcast/tools/prepare-reveal-inputs.mjs`／`.test.mjs`；`podcast/tools/check-research-mainline-strategy.mjs`（只來源／日期）。
- `podcast/tools/run-cowork-handoff.mjs`／`.test.mjs`；`podcast/tools/check-post-close-witness.mjs`／`.test.mjs`；`podcast/tools/lib/production-lock.mjs`／`.test.mjs`（只協調本票來源 pin，不破壞既有 callers）。
- 唯一報告路徑：`podcast/review/system-completion-2026-10-23/cloud/C02b-report.md`；請在報告記 exact HEAD、seed SHA、changed paths、測試 raw stdout/exit、真 producer vs fixture 的分層、剩餘 glue 精確檔／function／proposed diff。報告不是測試與原始 diff 的替代。

相容性必讀但不得改：`podcast/tools/podcast-biaotai-preview.mjs`、`podcast/tools/resolve-market-baseline.mjs`、`podcast/tools/run-podcast-release-job.mjs`、`podcast/tools/lib/hybrid-quadrant-selection.mjs`、`podcast/tools/lib/wednesday-market-projection.mjs`。保留 shared closure API 舊預設；確有缺口明列。

**C03 獨佔，絕對不得改以下四組及其 tests／fixtures：**

- `podcast/tools/collect-research-news.mjs`／`.test.mjs`
- `podcast/tools/prepare-cowork-materials.mjs`／`.test.mjs`
- `podcast/tools/build-cowork-brief.mjs`／`.test.mjs`
- `podcast/tools/lib/podcast-author-context.mjs` 及所有直接測試

若 brief build/pin 需要 glue，保留精確 remaining patch 設計由 root 合版，不修改上述檔，不假稱它們已加入共同鎖。任何完整消費閉環因此未接，須在總結果保持 partial，不能用 handoff wrapper 或 fixture 代簽 production ready。

其餘排除：O1 deadline、O2/C03 news、voice、cost/C09、C08、Permit、SOURCE28、B3/native、root R069／原料／計畫、P1/P2、Notion、已錄／已發布 EP65、任何正式 policy／calendar／ledger/state。不要全 repo rename ep65，不刪 ep65 保護來偷開 EP66。無部署／push／merge／formal／行情 API／FinMind／雲端以外實作。新 source-only 驗證可獨立，但 model 的16:30／22:00／23:59截止、每稿一次修訂、budget／nonce 不動。

## 交付與驗收

除上述跨程序真負例，至少涵蓋：真 CLI→typed source→現有 consumer/checker 的正例；annual與當次公告衝突；錯issuer/hash/media/日期／單市場；缺 calendar conflict 0fetch0write；已 consumed/issued 原 bytes/inode/SHA 不變；損毀／未知 evidence拒絕；同窗雙市場完整與不完整；同 manifest冪等；舊 v2/v3 raw replay／非休市 Friday／歷史 Wednesday 相容。

測試限變更必要範圍，不跑全 npm/CI，不拿 schema tests 的數量冒行為證明。用 audit raw 與隔離 EP66 input，禁用所有 live 行情／FinMind／formal calls；stub必須在實際 I/O邊界，有 spy/assert保證零live request，不能只是說沒有打。

交可回收 full diff 或 commit（不 push/merge），清楚區分 source validation／fixture consumer／跨程序測試／未完成 production glue。保留所有失敗 stdout與原 assertion，不刪 fixture或放寬來綠。任何範圍／authority／C03 shared-file依賴缺失，停在有界 partial＋精確 remaining owner；不要自動重派或新增修正輪次。只有 root 在 Pi/Claude 反證與同版整合完成後才可決定進下一驗收，**本票不得宣稱 EP66 formal 已解**。

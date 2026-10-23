# C03：P3-only governed raw transport 可行性

**可行，沒有必須改 P1 的 interface 阻點。** `queryFinMindDataset(...,{fetchImpl})` 在 governor 扣 token 後才呼叫 injected fetch。P3 可於該次 fetch 的同一個 Response 上 `clone()`，立即交回原 Response 給 P1，另以有界分支保存 body；不必加一次上游請求，也不必改 P1 quota／cooldown／error 契約。這是初次 transport 工單，尚未實作，不重開 N1/R1 修正。

本輪僅兩組 source 讀取，未 import/執行 query、network、test、模型或 Git，未讀 env/token 值、未改外 checkout。只讀顯式 workspace `/home/chenkuichen/app/test` 的指定 governor 與兩個 P3 檔。

## 精確來源

| Source | 行與結論 | SHA256 |
|---|---|---|
| `/home/chenkuichen/app/test/api/_lib/finmind-governor.js` | 178–217：`fetchImpl` 注入、已取消／不支援先拒、193 扣 token、213 呼叫 injected fetch；218–318 保留 HTTP／payload／schema 與 cooldown；319–328 記 silentDrop 後重拋原錯誤。 | `58d76dddbb2cac4b49d521bd3429f35a2d9a6492a6692206b8be757ded943ced` |
| `podcast/tools/lib/research-news-sources.mjs` | 41–68：週三／五、當日任一 registry airdate、registry 缺讀／解析／episodes object 守門在 governor import/call 前；68 的 `SUPPLEMENTAL_RAW_TRANSPORT_UNAVAILABLE` 是 P3 主動停止，不是 P1 缺 hook。70–90 是 descriptor pin；93–130 真語意重播。 | `7d459f989af4628be1c1f62ad9934583ad8476bf79a6b60909e2e93ee5a2b913` |
| `podcast/tools/collect-research-news.mjs` | 207–221 有 bounded body reader；268–291 `safeOutput`；461–466 已有 `data/raw/<sha>.txt` 原 bytes 存法；550 尚未給 supplemental raw writer；550–596 組 v1 manifest、最後查 consumed brief pin 再寫。 | `275db2806ec69d9407d19f270599e4b70de7b22c57aaa5d026d4216c691d7a1b` |

兩個界線必須保留：

- **Exact raw 指 Fetch Response 解碼 JSON 前的 body bytes。** native fetch 可能已解壓 HTTP content；不能宣稱 TLS／壓縮 wire bytes。wrapper 不加 HEAD/refetch 或改 redirect policy；一個 base fetch invocation 也不能冒充物理 wire exchange 數。
- 現有 pin 是 `{dataset,code,start_date,end_date,retrieved_at,rows}`，不是 FinMind HTTP payload。HTTP body 不能直接塞到舊 pin；也不能 `JSON.stringify(rows)` 冒充 raw。需要 exact body raw＋既有 descriptor pin 的兩層鏈。

## 最小初次實作工單

`C03-GOVERNED-RAW-TRANSPORT-INITIAL`，root 指派一位 P3 C03 owner，先取已接受、含 N1/R1 的完整 base/pins，避免共寫。**最多兩個 production 檔、兩個既有直接測試檔**，不改 P1、credential/config、政策、排程、package/workflow 或 formal。

| 檔案 | Owner 責任 |
|---|---|
| `podcast/tools/lib/research-news-sources.mjs` | request-scoped capture wrapper、raw／descriptor 組鏈與新 transport-backed pin 重播驗證；保留 preflight、原 source/row/quarantine 語意與 legacy pin-only。 |
| `podcast/tools/collect-research-news.mjs` | 傳窄 raw writer callback，沿既有 content-addressed writer 保存、readback；兩原件完成後才發布 combined v1 manifest，不改 RSS/O2 與 consumed-manifest 保護。 |
| `podcast/tools/lib/research-news-sources.test.mjs` | 真 Response、真 query contract consumer、預算／錯誤／鏈驗證的直接測試。 |
| `podcast/tools/collect-research-news.test.mjs` | 真 raw writer／pin consumer／manifest 的持久化與前後 readback。 |

實作順序與證據鏈：

1. 原 governed 週三／五、今日 airdate 與 registry 前置拒絕保留，先於 governor import/query/wrapper；pin-only 繼續 offline、不 import governor。注意 collector 原本先跑 RSS，再進 supplemental；此守門承諾是 **零 FinMind action**，不能誇大成整支 collector 零 RSS network。
2. 對每個缺 pin 的去重 code，保守預留一個原 request-budget attempt；把 scoped wrapper 傳進原 `query('news',...)`。wrapper 用**原 args/options/headers/signal**呼叫 base fetch 一次，不直接在 governor 外發 FinMind 請求。
3. 取得 Response 後、尚未消費 body 前 clone 一次；立即啟動 bounded clone read，立即回原 Response。clone/read 錯誤只進本地 capture result，所有 promise 都處理。不得換造 Response、讀／取消 original body、替換 signal 或在 wrapper 裡持久化。
4. clone 與 P1 原 reader 同步消費，初版明列沿既有 2MiB 上限及有界時間。超限／超時只取消 clone branch；不能在 original 尚未讀完前等待 tee cancel 完成而死鎖，也不能因 capture failure abort original。P1 的原 timeout 與 error classification 不變。
5. 先讓 P1 完成自己的成功／錯誤判定。P1 拋錯則原 code/status/error 優先，沿既有 P3 `GOVERNOR_*` gap，不被 capture error 替換；不額外重試、不 reset cooldown。即使讀到完整 error body 也不得發布 success pin。
6. P1 成功後，要求完整 raw capture；按 `Response.json()` 等價 UTF8/BOM 解碼語意取 `data`，保留 P1 對 null/omitted data→`[]` 的成功契約，與 query 回傳 rows 比對。raw 缺件／解析／比對／存檔失敗是**P3 required raw-evidence gap、complete=false**，不是假 HTTP500 或成功空資料。
7. 先存 exact body 的 raw ref，再存原 descriptor pin，增加 versioned、無憑證的 transport ref，綁 body SHA/bytes 與 capture identity。新 consumer 重讀 raw，核 hash/size／descriptor／解碼 data=pin rows，再跑原 source／event／quarantine 語意重播。
8. 新 governed 來源須綁 origin/version，後續以 pin-only 重播也不得拔掉 transport ref 降格逃驗。舊 descriptor-only pins 繼續按原語意合法使用，僅不能宣稱 HTTP raw 已存證。content-addressed 完整性不等於外部 native 來源身分證明。

預算／錯誤界線：

- default `pin-only`／budget 0 不變。`requestBudget` 限 query attempts；現在 `upstream_requests++` 在 query 前，不能當已證明的實際 fetch 數。保留相容 counter 語意，另記 wrapper/base-fetch 次數；cached governor block 應為零 fetch。capture/write 失敗不退款重試。
- 不套用 RSS 的 `MAX_ATTEMPTS_PER_FEED=2` 到 FinMind，不加任何 supplemental retry loop。P1 HTTP402 dataset cooldown、HTTP429/global block、payload/schema、abort/network 與 silentDrop 都維持。
- error contract 測試須用既有可隔離的 silentDrop sink／module-loader fixture，不讓測試寫外 checkout。若無可證隔離入口，具名缺證，不假裝已驗，也不因此改 P1。

持久化界線：

- 沿既有 raw writer，不建立另一個 storage service。新 content-addressed 原件同 bytes→NOOP；既有同路徑 drift→拒絕，不以既有 writer 的覆寫能力修復證據。限制安全 root/parent/leaf，不接受 symlink／任意 output path。
- raw 與 descriptor 均 full SHA/bytes readback 後才寫 manifest；維持 consumed brief pin。中斷可留 orphan raw／descriptor，不刪原件、不偽造成功、不為存證失敗重抓 upstream。
- 不保存 request init/headers/Authorization、env/account config 或未處理的錯誤 body。descriptor 只記 allowlisted dataset/code/window/time 與回應證據；success raw 仍是 exact bytes，不能為去敏重序列化後冒充 raw。

## 正反測試與 Done

正測：

- 真 P1 query contract consumer＋真 Response fixture（異常空白、Unicode、BOM），驗只一次 injected base fetch、original Response 不被 wrapper 消費、raw hash/bytes 與重新 stringify 不同、query rows 不變。這是 local fixture，不能叫 live upstream。
- 真 collector writer 存 raw＋descriptor，真 pin consumer 重播 source/event/quarantine 全等；之後 pin-only 禁 governor import/fetch，零請求仍同語意。
- budget0／重複 code／已有 pin／eligible 非錄製日單額度，各自核 query 與 fetch 計數；真 empty/null/omitted data 有真 raw 仍合法空結果，legacy pin 不升格 raw 證據。

負測：

- 週三、週五、任一 registry 今日 airdate、缺／不可解析 registry／無 episodes object，FinMind import/query/capture 全為零；不改原日期守門。
- HTTP402 upper limit、429、payload402、payload/schema、已取消與 network error，對照 baseline 原 code/status/cooldown；下一次 cached block 零 fetch，不為 raw 失敗再打一筆。
- 無 clone、body-used／clone error、超限／truncated／malformed／UTF8-BOM、timeout/stream failure、slow clone/tee cancel，無 hang／unhandled rejection／original cancellation／新 fetch；P1 原錯優先，只有 P1 成功後的 raw failure 才列 P3 缺口。
- raw tamper、body.data≠pin rows、移除新 governed transport ref、錯 code/window/time/origin、unsafe path/symlink、同路徑 drift／readback failure／兩存檔間 crash，不發布 accepted/complete、不覆 consumed manifest；既有 N1/R1 負例原件保留。

Done：在接受後完整 base，兩檔 production＋兩個直接 suites 證明原 Response/raw、原 consumer 語意重播與原 governor 契約，附 exact source/test receipts；不宣稱 native upstream。今日 2026-10-23 是週五，本票沒有任何 live FinMind 呼叫授權，週五禁止保留。日後 native 證據另依合法日與明示 request budget 取得，不以 fixture 代替。

Reject：直接未受 governor 管制 fetch、prefetch/refetch、改原 Response/headers/signal、由 rows 重造 raw、改 P1 錯誤/cooldown、partial raw 也成功、重試買額度、放寬 pin/語意 checker、另建平台。Rollback：保留 pin-only；若未通過則在原 capability gate 關閉 governed transport，只撤本票 P3 transport diff，保留 N1/R1 與全部 raw/pin/error 收據，不改 P1、不刪資料。

本輪沒有測試／執行結果可升格。來源 hash 是第二組讀取時的固定原件；同名 JSON 記完整工單與界線，不作未執行的前後不變宣稱。交付後停止。

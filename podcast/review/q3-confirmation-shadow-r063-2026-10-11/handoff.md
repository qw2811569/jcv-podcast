# R063 ③遞補 shadow v1 交接

任務：建立獨立 `q3-confirmation-refill-shadow-v1`，EP62 起與 live q34-r6 前瞻並跑 8–12 個完整週，上卡與升級另待裁示。本輪只交付本機工具、凍結政策、測試與首週登記；自然排程及正式環境不是驗收範圍。

已定案：依 `decisions/owner-rulings.jsonl` 的 R063；規格原件 `data/strategy-evaluation/q3-confirmation-shadow-policy-v1.json`，操作說明 `data/strategy-evaluation/q3-confirmation-shadow-v1.md`，工具／測試 `tools/q3-confirmation-shadow{,.test}.mjs`。既有實驗身分與 cohort 保持原權威。

名單：live 為華星光 4979、京元電子 2449；A／B／C 均為華星光 4979、環球晶 6488。前週取 ep60 掃描，不用 scan.history 的過期日期。EP60 原件 preflight `PENDING` 照實保留；EP62 本週則經 selection-finalization SHA 驗證。

本輪驗證：先新增測試再實作，第一次 `node --test tools/q3-confirmation-shadow.test.mjs` 為 RED：`ERR_MODULE_NOT_FOUND`（新工具尚不存在），之後實作。首版 13／13 PASS（targeted-tests.log），Claude 首輪 ACCEPT（claude-review.stdout.md），無 blocking defect。首週登記前採納其必要接續修正：官方日曆支援週一休市、逐週列出漏登／孤立檔、允許 forecast-contracts 只有 issued_at 等 metadata 推進而 Q3 projection 不變，另補受保護 raw SHA manifest、執行實作 SHA 與第12週 review_due。先加兩項負例取得 delta-red.log，再實作；最後 15／15 PASS（targeted-tests-r2-final.log），無 skip。包含真 live ③兩筆既有機械判定比對，以及 synthetic outcome 只能驗算、缺 raw 不能 production 結算的負例。修正全在第一次 issue 前，未改任何已登記 cohort。

必要核心回歸 `npm run test:podcast-runtime` 為 1342 PASS／22 FAIL，exit 1（runtime-tests.log）；不能稱全套通過。20 項為 `forecast-contract-qualifiers.test.mjs` fixture 未複製既有 `finalization-gap.mjs`，2 項為 `record-research-mainline-missed.test.mjs` 對現有 index 的 `withoutEp60` fixture 移除中間週、留下後續週後觸發「WEEKLY sequence 必須從 1 開始且不得跳號」。這兩組測試／原工具／validator 在本輪未改、無 diff，且不引用新 shadow 模組；本輪不修 fixture、不改原 research index/cohort。列為範圍外待辦，保留失敗原件。

Claude 最後差異複審 ACCEPT（claude-review-r2.stdout.md），自行重跑 15／15 PASS；candidate-r2.sha256 核對無漂移。候選 SHA 分為 candidate.sha256（首版）／candidate-r2.sha256（修正版），Claude 原件與 tests log 均在本目錄，不把工程複審視為前瞻績效審核。

EP62 原生發行完成：issue-ep62.json 回 `ISSUED`，實際發行時間 `2026-10-10T16:45:55.001Z`（台北 2026-10-11(Sun) 00:45:55）；開獎窗 2026-10-12(Mon)～2026-10-16(Fri)，價格基準 2026-10-08(Thu)。每集 immutable issuance／population 與獨立 JSONL index 已寫入。issue-ep62-rerun.json 回 `VERIFIED`，issued-before-rerun.sha256 三檔全相同，index 一列。settle-ep62-not-due.json 回 `NOT_DUE`；沒有 actual outcome／settlement／ledger，也沒有抓本週未來行情。report-after-issue.json 為已登記1週、完整0週，無績效／升級結論。native-receipt.json 彙整上述原生讀回；delivery.sha256 鎖交付檔案。

四臂原件 `ep62/q3-confirmation-shadow-issuance.json`：live＝華星光4979／京元電子2449；A、B、C＝華星光4979／環球晶6488。shadow 三臂無 `condition_failed` 的補位，環球晶為 `refill`。原 live 第二席沒有改動。

## 下一個操作

```sh
cd /home/chenkuichen/app/jcv-podcast/podcast
node tools/q3-confirmation-shadow.mjs issue --episode ep64
node tools/q3-confirmation-shadow.mjs settle --episode ep62
node tools/q3-confirmation-shadow.mjs report
```

EP64 必須先有 registry Friday slot、正式 frozen scan／finalization、已凍結③兩席與 forecast contracts，且在該集觀察窗開始前登記；無資料不得照上述指令補造。EP62 settle 在 2026-10-16(Fri) 13:30 Asia/Taipei 前回 `NOT_DUE`；到期後還須官方原料完整，晚收盤資料未齊會 exit 2，修資料／等官方後重試，不用 0 或 raw 假補還原報酬。

## 建議接點與排程（未實作、待決）

- 發行接在既有 `prepare-friday-release.mjs` 完成正式 `published-calls.json`／contracts freeze 之後，由 release job 的外層呼叫 `issue --episode <同集>`。一般週五盤後即可跑；週五休市仍等 Friday 選股槽位的正式 freeze，必須早於下個觀察窗 09:00。
- 外層捕捉 shadow exit code、stdout／stderr 與非致命失敗回執；live release 繼續原路徑。不能把這支直接塞進原 fatal freeze gate，也不能因成功就標已發布或通知已送達。
- 結算建議接下一個週五既有 post-close READY 後（通常 17:15 refresh 之後），以明確來源集呼叫 `settle`；到期且缺料可在同窗既有重試機制重試。不另開 timer；report 留在結算後或固定週檢討。
- 是否接線與失敗通知／回執出口仍待本人決定。本次未改 lane、排程、scanner、live 政策、卡片、Notion 或 git commit。
- 每次 settle 產生逐檔 raw SHA manifest，後續清理必須保留其所有 `data/raw/<sha>.json`；manifest 不代表外部 CAS／durable backup 已驗。換機或備份另作有回執的原料交付，本輪不碰外部儲存。
- 8 個完整配對週後才有升級 review 資格；8–12 週固定檢討，同期配對效用更佳且最大單檔失準不更差，仍須 Codex／Claude 績效複審與新本人裁示。未達標封存，不重寫舊 cohort。

## 保留的限制與後續界線

- 按 EP62 起每週皆完整的名義週序，第8週窗末為 2026-12-04(Fri)。如決定繼續到第12週，2026-12-25(Fri) 選股的觀察週跨到 2027-01-01(Fri)，既有單年度日曆 parser 不允許外推；須在該次 issue 前與 live 路徑一起加入當集保存的隔年官方日曆，另做機械相容性驗證。未修時 shadow 會拒絕，report 會顯示漏登；不拿2026日曆猜2027。
- 未登記的週目前以名義週一09:00／週五13:30估截止顯示；週一休市時，在正式首交易日09:00前可能暫標MISSED。真正 issue 門檻以當集已凍結正式window為準，不受此近似顯示影響。
- report 是唯讀 stdout；沒有自動保留歷次報表。需留「補index之前曾是orphan」的歷史證據時，操作者須另存當次stdout。`calendar_weeks` 的 MISSED/ORPHAN 不被偷偷計作完整週；review_ready 只是已完整配對週的數值門檻，reviewer 必須同時看漏週情況。
- 實作audit存四份核心檔SHA，未另列間接日曆dependency `tools/lib/research-mainline-strategy.mjs`；屬已揭露稽核限制，既有正式日曆bytes與日期投影仍受鎖定。
- 工具13:30後允許取結果，當日官方可能續修；本次沒有排程，實際settle建議17:15 READY後／18:00跑。任一舊raw／SHA壞掉會使report整體exit2，不交半份績效；須恢復原料再重驗，不把壞週排掉。

交付端點已達：政策／工具／先紅後綠測試、Claude真實兩輪原件、EP62事前登記與未到期讀回。本輪至此停止開發；core fixture 修復、CAS／備份、跨年支援及release接線均列為另案待辦，不因單一green而宣稱正式或排程驗收。

後續接線是另一任務，另開對話先讀此交接；首週 outcome 的同任務驗證可在原對話續接。交接留在 P3，遵守本次不得修改外部 checkout 的範圍。

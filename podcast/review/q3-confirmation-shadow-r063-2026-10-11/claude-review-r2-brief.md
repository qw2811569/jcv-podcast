# R063 shadow：最後差異複審

只讀 reviewer，不修改檔案、派工、Notion、發布、git 或鎖。工作根 /home/chenkuichen/app/jcv-podcast/podcast。先 AI_CONTEXT/check/cwd/host。

請先讀同目錄 claude-review.stdout.md（你的上一輪真實 ACCEPT 原件）與 candidate.sha256，再核 candidate-r2.sha256；上輪13項PASS、核心回歸1342PASS/22個既有fixture問題均保留。本輪尚未 issue，故 policy v1 在首週登記前修訂，沒有任何已登記 cohort 被改写。

只審這一輪必要修正，不展開新功能或跨 scope 修舊fixture：
1. N1：tools/q3-confirmation-shadow.mjs 新 validateObservationWindow，使用現有 parseResearchMainlineTradingCalendar/isResearchMainlineTradingDay；釘 `${ep}/research-mainline-trading-calendar-${selectionDate}.json` 原件。next week 第一／最後交易日 exact；10/23→10/27(Tue)合法，不能跳過正常週一。
2. N3：report 增 calendar_weeks，registry 每個 ep62以後Friday都可見，區分 MISSED_ISSUANCE、ORPHAN_ISSUANCE、ORPHAN_SETTLEMENT、pending／settled；原 log 全部繼續 verify，不把壞資料降級放行。不自動登記，report仍唯讀。回復原issue之後才補index，也會在此前報表留下orphan狀態。
3. N5：forecast-contracts 的整檔issued_at不再當immutable source_refs，但仍保存首讀raw SHA稽核；完整 live Q3 profile/call contract/window/largehit 的 projection 仍exact比較。published-calls也同理，任何名單／profile/threshold/override改動都拒絕。請確認只保護metadata推進，不能暗中改尺。
4. N2：settle新增immutable每週 raw SHA manifest（所有outcome中的raw_sha256、twse/tpex_source_sha256），settlement以SHA綁定；report核manifest及raw。manifest明寫PROTECT_FROM_CLEANUP、local-only、沒有durable backup；本次不建CAS／不改cleanup，也不把raw偷偷加進git。
5. N7/N8/N9/N10：>=12週 review_due；拒絕Q3 tie_policy:none等不支援語意；issuance存四份實際執行來源SHA稽核（不要求未來機械修bug一定失效舊投影）；暫存改在既有gitignored .cache/q3-shadow/。

檔案 scope 仍是 policy JSON、tools/q3-confirmation-shadow.mjs、.test.mjs；可讀 r2 diff以外所需現有函式，但不要整份數MBscan再跑完整review。最新測試 targeted-tests-r2-final.log 為15項，可能剛在跑；可自行精準 node --test。政策實際SHA與POLICY_SHA256必須相同。R2後不再改工程，若無blocking defect立即首週原生issue。

N4保留：工具只在窗末13:30後允許取資料；實際排程建議17:15 READY後／18:00呼叫。N6保留：壞原件即整體SHADOW_FAILED是此任務的資料誠實fail-closed，不改成部分績效。上述只寫限制與交接，不誤稱已排程或durable backup。

請stdout列blocking defect（若有）、這些修正是否成立及15項測試結果；最後一行 SHADOW_REVIEW_VERDICT: ACCEPT 或 REJECT。簽字只驗這版本機工程，非8週績效審核／正式切換。

# Codex-56：名單釐清完成，既有入帳門仍阻擋

2026-10-31(Sat) **STOPPED**。本票已依 Claude 修正接受 EP68 卡④的華星光 4979、富世達 6805、敬鵬 2355 為開獎名單；r3〈下禮拜的排序〉及既有 `calls/editorial-order.json` 是不計分的 editorial。Codex-52 的「稿卡必須逐檔相同」停止理由已解除。本人 R075 的直接入帳授權持續適用，不再等待或詢問 IG 發布確認。

## EP66：只加一筆逐卡特例仍不通過，依明示條件停止

原 HTML SHA `b5cfad2f0324945cdb6a78e9a499d30d67c920513c84a2dd8e333cac57810357`、card-data SHA `e4ca436c72acad94b5b18d3c52c61bcd2dbfbe274744ee9a2b80773c546b6f34` 與 Codex-52 原件相同。名單仍為 Q2 6902、Q3 1714／6139、Q4 2439／3227。

現行 `finalizationGapIssue` 除逐卡 SHA 外，還要求 card-data 的 `q2_q4.finalization_ref === null`，並有非空 `finalization_note`。EP66 原 bytes 的引用卻是 `ep66/selection-finalization.json`、SHA `8c906752a27791bf8036f8eb59fed79b08c40251a87cc13b329e5b7e277c0838`，沒有缺口註記。

已在記憶體只插入一筆 EP66 精確白名單，以原 card-data、HTML 與 manifest PNG map 執行原函式；gate 函式 bytes 完全相同，結果仍為 **`卡面沒有自己標明定案缺口`**。EP60 正例不變；EP58／62／64／68／70 的拒絕結果與原版相同。現行 `finalization-gap.test.mjs` 2/2 PASS。這是單筆白名單方案的否證，不是已完成的實作或新 gate。

依本票「如果需要改 gate 邏輯本身就 STOP」，**沒有提交無法工作的白名單 PR，ep66_pr=none，CI 0/3**，也未改原卡。收據：[單筆特例驗證](../../podcast/review/ledger-retry-2026-10-31/ep66-entry-only-audit.json)、[原測試](../../podcast/review/ledger-retry-2026-10-31/finalization-gap-tests.log)。

## EP68：三檔一致，但封包不是既有 freeze 可直接消費的完整原件

`calls/scan-roster.json`、候選 frozen／published 與卡④三檔相同，scan 來源 SHA 為 `2d489c99d8e02b1dc074e6fe3af6f85f8f83c401dab10143bc3db28f069e8dcc`；原件的 `selected_prefix_preflight_gate` 仍為 `PENDING`。未把這個狀態改為 PASS。

使用 release `2931452abbde90ee13b2c3ba5495e3eefca1402b` 的原 freeze／verify、完整 24 個具名相依模組與原卡片 bytes 作離線重放，沒有 stub：freeze exit 1，**`EP50+ 缺 card-qa.config.json`**；verify exit 2，未產生 snapshot。原 HTML 沒有 freeze 日期解析所用的「觀察週」標記；這是靜態缺項，未宣稱已執行到該分支。相關工具及主要 gate SHA 與正式機讀回一致。[離線原程式重放](../../podcast/review/ledger-retry-2026-10-31/ep68-exact-source-replay.json)

另外將 Codex-30b 原 scan bytes 經 stdin 交給**正式機既有** `validateScanTradingSessions(scan, 68)`，不寫來源檔，exit 2：**`selection validation: scan week must cover Monday-Friday ep68`**。原 scan 的週起為 2026-10-27(Tue)、週末為 2026-10-30(Fri)、價基為 2026-10-22(Thu)。這項函式尚未代表完整 freeze，只證明原 scan 本身仍過不了其必要前置門；沒有為通過驗證改日期或重算市場資料。[native scan 收據](../../podcast/review/ledger-retry-2026-10-31/ep68-native-scan-validation.json)

## 正式機結果與接續

沿 Codex-52 既有 SSH operator/key 與釘選 Google Compute host alias 連線；本輪 native metadata 確認 `jcv-dev`、instance `6713727124463636319`、project `jcv-dev-joyce-20260605`。兩端 shared-context revision 116／同 state SHA、check PASS。沒有讀 token、變更 timer、IG 或 Notion。

正式 freeze EP68 exit 2「找不到族群風向卡」，verify exit 2「缺 published-calls.json」。EP66／EP68 canonical、registry 與 history 在所有正式驗證前後存在性／SHA 完全相同，**正式零寫入、未入帳、history 未更新**。不能用候選 verifier 的窄 PASS 冒充 freeze 成功。[正式前後讀回](../../podcast/review/ledger-retry-2026-10-31/prod-readonly.json)

下一步分給原 owner，不重問 IG：

- EP66／Claude＋release owner：裁定原卡仍宣告非空定案引用時的精確補登契約；若決定修改 gate，另給有界範圍。本票不替本人放寬既定限制。既有 scan／forecast／shadow 缺件也不能由白名單代證。
- EP68／source producer：交齊既有 freeze 要求的 QA font 綁定、可解析觀察週的來源、有效 scan／契約與 selected-prefix 原件。若需改卡面或 gate，須另案具體裁定；本票不改卡、不造契約、不改日期。
- EP70／正常 rollover owner：待 2026-11-03(Tue) 前後原流程建立 registry 後再跑 preview；本輪沒有手補 registry，也沒有重跑明知缺 registry 的 preview。
- EP60 history 缺行維持原 owner 的獨立待辦，本票未重算歷史掃描。

其他稿件、圖卡、Claude 採用、手機／Notion、11/1 試放及 feed／receive 自然 slot 的承諾，均沿交付看板原 owner／下一步／原件，不由本票升格或取消。

（2026-11-25 補註）文內連到的 5 份收據不進版控，存在 GitHub Release [`data-archive-20261122`](https://github.com/qw2811569/jcv-podcast/releases/tag/data-archive-20261122) 的 `podcast-review-untracked.tar.zst`，包內路徑 `podcast/review/ledger-retry-2026-10-31/`。

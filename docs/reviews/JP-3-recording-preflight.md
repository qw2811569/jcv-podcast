# JP-3：app 候選稿錄前預檢

## 原因與修正範圍

EP71 r1 的 delivery-state 欄位、`DELIVERED`／`CANDIDATE_ONLY`、路徑與三稿 SHA
沒有不合。開發機既存診斷 `.tmp/ep71-1111/r3-owner-interface.json` 保存真實 state；
`r3-final-readback.json` 與 `prod-fix-result.md` 記載當時 r2～r5 也已 DELIVERED。
預檢的 stale 檢查因此拒絕固定指向 r1 的 config，catch 卻把原因改成「缺有效原件」。
本票只讀上述開發機封存證據，沒有存取正式機。

- 已驗原件且有較新完整輪次時，明列 `STALE_CANDIDATE`、目前輪次與較新輪次，仍回 `CODE_ACTION_REQUIRED`。
- 較新 `complete:false` 與 receiver／handoff 採同一規則，不淘汰既有完整輪次；缺 complete 的較新 DELIVERED 仍保守阻擋。
- 完整三稿另外核 `candidate-review.md` 的存在、bytes 與 SHA，缺檔或漂移仍 UNKNOWN；不改收件器、config 選路或 canonical。
- 真實結構 fixture 已移除內容與私有 ID；無較新完整輪次的正例只是 `CANDIDATE_ONLY`，不是當晚 r1 的錄前放行證明。

## PR 附註：舊 recording-ready 的檔案契約觀察（未改程式）

`check-recording-ready.mjs` 轉呼叫 `lib/recording-ready-check.mjs`，仍逐項讀
`lib/recording-authoring-files.mjs`。EP71 為週三，必備前八項；週五另加最後兩項。
新 app 契約只保證 `broadcast-script.md`、`title-and-description.md`、
`candidate-review.md` 與最後交的 `delivery.json`。receive-only consumer 保存於
`data/drive-candidates/<episode>/r<N>/`，不建立以下 canonical 檔。
因此只有新契約交件時，原 checker 仍會 BLOCKED；本票不調整它，也不代補舊檔。

| 舊 checker 要求 | 新流程可對照的原件與缺口 |
|---|---|
| `audience-brief.json` | app 依 method 處理受眾；三稿契約沒有此獨立 JSON，不能視為已交。 |
| `research.md` | inbox 來源包／app 研究及稿末來源對照可供查核，沒有自動映射成此檔。 |
| `rundown.md` | 口播稿已有段落；契約沒有獨立 rundown，不能用檔名替換代證。 |
| `draft.md` | 語意對應 `broadcast-script.md`，但候選 bytes 尚未採入 canonical；標題另存 `title-and-description.md`，也不自動採用。 |
| `research-codex.md`（600～1800 字） | Code 備料／研究輸入，三稿契約不保證獨立 Codex 研究 memo。 |
| `research-claude.md`（600～1800 字） | app 研究／`candidate-review.md` 自審可供參考，並不等同舊獨立研究 memo。舊雙簽採用審查原文的例外仍有其獨立證據要求。 |
| `editorial-debate.md`（至少 200 字） | app 自審／修訂不是跨模型 debate，契約沒有同等證據。 |
| `editorial-thesis.md`（至少 150 字） | 自審含主命題，但沒有此獨立檔或舊時間順序證據。 |
| `event-review-verdicts.json`（週五） | 舊事件開獎結構檔；三稿契約未提供等價 JSON。 |
| `event-forward-register.json`（週五） | 舊事件預告登記；三稿契約未提供等價 JSON。 |

此外仍要 `editorial-intake.preclose.json` 或 `editorial-intake.late-start.json`、
EP59+ 同版 Code 交付與口吻候選雙簽、script-focus／估值底稿、集型的 recording
producer 與相關 checker 結果。候選 diagnostics 明列 canonical gate `NOT_RUN`，
`recording_handoff.status=CANDIDATE_ONLY` 不代證以上任何一關。是否改採 app 專用
驗收契約、如何保留實質證據，留給本人另案決定。

## 本輪驗證

- 修前同一組 EP71 結構測試：15 項中 11 過、4 失敗，重現較新 partial 誤擋、stale 原因被吞及 review 缺檔／SHA 未驗。
- 修後預檢、candidate delivery 與 handoff：70 項通過；已接入既有 CI。
- recording-ready 與 authoring-files 回歸 152 項、receiver Python 測試 14 項通過。
- 全域 `node tools/run-negative-fixtures.mjs`（cwd `podcast/`）已執行；安裝 lockfile 套件後重跑仍因 workspace 設定缺少，以及 #24 傳 `.tmp-fixtures/...` 給只接受 `ep<N>` 的 alignment checker（exit 2）中止。原始輸出在任務 Proof，不能稱全綠；本票未改這些 gate 或建立假 workspace 讓它過關。
- `detect-secrets scan --all-files` 掃描七個變更檔，沒有發現秘密。
- 本輪不證明部署、正式預檢、Notion 讀回、Telegram 到達、本人採用或可錄。沒有修改正式 config、候選 state 或任何已錄事實。

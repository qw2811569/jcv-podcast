# QOP-28 整批到齊回執：上游交付（Mac mini feed → 整合端）

上游（HA）負責 Mac mini 的正式 feed、Drive 上傳和整批到齊回執。整合端（MacBook 承接 QOP-28 的 Claude）負責下游派稿、同批只派一次、失敗接續和 n8n 收束。這份文件寫上游交出什麼、放在哪、怎麼讀。

到齊檢查只有一份實作：PR #215 的 `podcast/tools/drive-batch-receipt.py`（下稱 A）。這一版只補兩件事：改用 Drive API 讀取，以及接到 feed 跑完之後。判準沒動，仍是「本集、本批、應到清單、交件完成」。

## 1. 什麼時候產生回執

A 只在 feed 的 DONE 之後跑，跟著 feed 的同一個 launchd 工作，沒有加排程：

| 觸發 | 時間 | 說明 |
| --- | --- | --- |
| feed 自然排程 DONE（或 ALREADY_DONE） | 週三 15:35（數字先送；缺研究重點則同程序補送最晚 17:10）、週五 15:35（第 1 批，補送最晚 16:30）、週五 18:40（第 2 批，或晚交的第 1 批） | 一次執行只跑一次 A，放在補送有結果之後；feed 含補送最多約至週三 17:10／週五 16:30（EP85 以前週五 17:08 後略過 `after_feed` 改記 `SKIPPED_BEFORE_MAINLINE`；EP86 起取消 17:20 主線班次，照常出回執） |
| `drive-cycle.py --resume-prepare-key`（同日缺 brief 接續）DONE | HA 手動 | feed 既有的重試路徑 |
| `drive-cycle.py --recover-key`（讀回補證）DONE | HA 手動 | feed 既有的重試路徑 |
| 手動重查 | 任何時候 | `python3 -I podcast/tools/drive-batch-receipt.py --podcast-root /Volumes/JCV-Projects/runtime/jcv-podcast/podcast --date <YYYY-MM-DD> --drive-api --feed-state ~/.local/state/jcv-podcast/drive-feed/state --out-dir ~/.local/state/jcv-podcast/drive-feed/batch-receipts` |

feed STOPPED／RETRYABLE 不跑 A。那時已經有 feed 自己的失敗通知（`drive-feed-failure/v1`）。

A 在 feed 結果印出之後才跑，不影響 feed 的結果或 exit code。A 判「未到齊」時，只寫在回執的 status 裡，不算 feed 失敗。整段（檢查加複製）有時間上限：檢查最多 300 秒、複製最多 300 秒，慢的 Drive 不會拖到下一個時段。

## 2. 回執放在哪

| 位置 | 路徑 | 誰讀 |
| --- | --- | --- |
| 原件（Mac mini 本機） | `~/.local/state/jcv-podcast/drive-feed/batch-receipts/<episode>/<檔名>.json` | HA 查核 |
| Drive 副本（整合端讀這份） | 交稿 inbox（`1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`）底下的 `batch-receipts/<episode>/<同一個檔名>` | n8n／整合端，用既有的 Drive 連線 |

- 檔名：`<UTC 時間 YYYYMMDDTHHMMSS>-live-<status 小寫>-<回執 SHA-256 前 12 碼>-<8 碼亂數>.json`。每次檢查都產生一個新檔，不覆蓋、不更新舊檔。依檔名排序，最後一個就是最新的。
- Drive 副本與原件 bytes 完全相同。副本由 feed 唯一的寫入程式（`drive_api_uploader.py`，JP-21 模式：只新增；同名同 SHA 則沿用）上傳，上傳時跟 feed 其他寫入一樣持有 `drive-writer.lock`；鎖被占用就不複製（`drive.error = DRIVE_WRITER_BUSY`），原件照留。
- 第一次上傳時才會建立 `batch-receipts/` 和 `<episode>/` 兩個資料夾。`<episode>/` 的 ID 就是摘要裡 `drive.parent_id`（也在本機 `<檔名>.drive/upload-receipt.json`）；`batch-receipts/` 的 ID 沒有另外記，請在 inbox 底下依名稱找（只會有一個）。
- `episode` 不明（錯誤回執）時，資料夾名是 `unknown`。
- Drive 副本上傳失敗時，原件還在，feed 照常；stderr 摘要的 `drive.status` 會是 `STOPPED` 或 `NOT_COPIED`。上傳失敗不重送，交 HA 讀回處理。

feed stderr 每次一行摘要：`status` 固定是 `"BATCH_RECEIPT"`（方便搜尋），A 的結論在 `receipt_status`，A 異常結束時附 `stderr_tail`。樣本見 [samples/qop28-batch-receipt/sample-a-hook-summary.json](samples/qop28-batch-receipt/sample-a-hook-summary.json)。

## 3. 回執格式 `drive-batch-receipt/v1`

完整樣本：[sample-a-receipt-complete.json](samples/qop28-batch-receipt/sample-a-receipt-complete.json)（假 Drive、EP60 fixture，可派）、[sample-ep78-live-real-summary.json](samples/qop28-batch-receipt/sample-ep78-live-real-summary.json)（12/8 對正式 Drive 只讀實跑 EP78，不可派，只留計數）。

| 欄位 | 意思 |
| --- | --- |
| `schema` | 固定 `drive-batch-receipt/v1` |
| `mode` | `live`（正式讀 Drive）或 `replay`（讀存檔，永遠不可派） |
| `status` | `COMPLETE`、`INCOMPLETE`、`ERROR` |
| `complete` | 到齊且交接完成才是 true |
| `dispatch.eligible`、`dispatch.reason` | **可派的唯一判準是 `mode == "live"` 且 `dispatch.eligible == true`**。reason：`BATCH_COMPLETE`、`BRIEF_NOT_ON_DRIVE`、`BATCH_CONFLICT`、`BATCH_INCOMPLETE`、`PACKET_NOT_HANDED_OFF`、`BRIEF_NOT_PRODUCED`、`ERROR`、`REPLAY_ONLY` |
| `episode`、`air_date`、`slot_type`、`phase` | 本集與 brief 身分（`slot_type` 是 `wed` 或 `fri`） |
| `batch_key` | 批次身分，見第 4 節 |
| `expected`、`verified` | 應到份數（brief＋經 Drive 傳的輸入）、已核對份數 |
| `brief` | brief 的本機 SHA、bytes、在 Drive 上的狀態與 ID |
| `items[]` | 每份輸入一列：`role`、`path`、`bytes`、`sha256`、`route`（`inbox`／`method`／`boundary`）、`status`（`VERIFIED`、`VERIFIED_FRIDAY_PUBLISH`、`NOT_TRANSPORTED`、`MISSING`、`MISMATCH`、`DUPLICATE_NAME` 等）、`drive_ids` |
| `missing[]`、`conflicts[]` | 缺的、不符的，直接列出路徑 |
| `packet` | 固定 ID 的 `session-packet.json` 是否指向本集、`phase=writing` |
| `handoff` | feed 自己的 ledger 是否證明交件完成：`status`（`VERIFIED` 才算）、`latest`（最新一輪的 key）、`feed_number`、`transport`（`drive-api/v1`）、`packet_raw_sha256`、`brief_delivered_by` |
| `listing`、`method_listing` | 讀取來源（`drive-api`）、資料夾 ID、檔數、有 SHA 的檔數 |
| `drive_writes` | 永遠是 0（A 本身不寫 Drive；副本是另一步） |
| `checked_at_utc`、`checked_at_taipei` | 檢查時間 |
| `error` | 只有 `ERROR` 時有 |

A 的 exit code：0 可派（live）、2 錯誤、3 未到齊或未交接、5 當天沒有集數（不寫檔、不上傳）、6 重播到齊（永不派）。

## 4. 批次身分與週五兩批（只交資料定義，派稿語義由整合端決定）

- `batch_key` = SHA-256（`{"episode", "brief_sha256", "inputs": 依路徑排序的 [path, bytes, sha256]}` 的 canonical JSON）。只跟 brief 內容有關；同一份 brief，每次檢查都是同一個 `batch_key`。A 不記錄派過沒有，也不加派稿鎖。
- feed 的 ledger key：週三 `['{date}-wed-supplement', '{date}-wed']`（15:35 首批，若首批缺研究重點且同程序補送，補送最晚至 17:10）；週五 `['{date}-fri-2', '{date}-fri-supplement', '{date}-fri-1', '{date}-fri']`（15:35 首批，補送最晚至 16:30，18:40 第 2 批）。15:35 沒交出第 1 批時，18:40 會晚交第 1 批（ledger 記 `feed_number: 1`、`fallback_first: true`）。
- 一次執行只跑一次到件回執（`after_feed`），放在補送有結果之後；只要首批是 `DONE`／`ALREADY_DONE`，即使補送 `NO_NEW_FILES`、`STOPPED` 或中途丟例外仍會執行。補送 `DONE` 時，`handoff.latest` 為 `<date>-<slot>-supplement`，brief 可由補送證明；補送 `STOPPED` 或 `UPLOAD_INTENT_UNKNOWN` 時，因最新一筆未完成，`handoff.status` 回 `FEED_NOT_DONE`。
- 週五第 2 批只帶新檔和改過的檔，`session-packet.json` 原地改寫（綁 `previous_feed_packet_sha256`）。A 的 `handoff.latest` 是當天最新一輪的 key；brief 可以由第 1 批或補送證明（`brief_delivered_by`）。
- 第 2 批若沒有換 brief，兩次回執的 `batch_key` 相同、`handoff.latest`／`feed_number` 不同；換了 brief 才會變成新的 `batch_key`。要不要派兩次，由整合端決定。

## 5. 現行 feed ledger（JP-23）

`~/.local/state/jcv-podcast/drive-feed/state/<key>.json`。欄位定義見 [drive-feed-api-upload.md](drive-feed-api-upload.md) 的「ledger 欄位」。去敏樣本：[sample-jp23-ledger-done.json](samples/qop28-batch-receipt/sample-jp23-ledger-done.json)（假 Drive）。A 讀的欄位：頂層 `status`、`date`、`slot`、`feed_number`；`upload.status`、`upload.episode`、`upload.packet_id`、`upload.packet_raw_sha256`、`upload.verified_files[].drive_id／sha256／readback_sha256`、`upload.transport`。

12/8 為止，正式 feed 在 Mac mini 還沒有任何一輪 DONE（11/27、12/2、12/4 都是 STOPPED）。第一次預計是 12/9（三）15:35 EP79。

## 6. 讀取與授權

A 用 `--drive-api` 讀 Drive：資料夾清單、inbox 檔案下載、依固定 ID 讀 packet，都走 feed 上傳器的唯讀 GET 函式，用同一份 OAuth（`~/.config/jcv/podcast-drive/oauth.json`）。不需要 rclone 授權。Drive 回傳的 `sha256Checksum` 就是伺服器端 SHA-256；12/8 實測正式 inbox 393 個檔都有。

## 7. 不在這裡做的事

- 同批只派一次、派稿認領、失敗接續、n8n 工作流與 gate：整合端負責。
- 「A 回可派」只代表 Drive 上這一批到齊、feed 交件完成；不代表下游已收到或已寫稿。
- 已知限制（#215 原有）：brief 若綁了不在 `tools/`、`vendor/` 底下的 `.html`、`.png`、`.mjs` 等輸入（放料端只放進 materials 樹），A 目前算它缺件（`UNSUPPORTED_ROUTE`），那一批就不會到 COMPLETE。結果是「不派」，屬於保守的那一邊。12/8 對 EP78 實跑沒有這類輸入。若之後出現，由上游另開修正。
- 週三 DONE 後若 A 判未到齊（例如 feed 是 `READY_PARTIAL`、帶缺件交出），之後補傳不會自動重查。現有的重查方式是 HA 手動跑第 1 節的指令，或走 feed 的 `--resume-prepare-key`／`--recover-key`。如果整合端需要自動重查，最小變更候選：讓 Mac mini 既有每 5 分鐘一次的 `drive-receive` 工作，在 feed DONE 之後、當天 23:50 之前，順便跑一次 A。這一項交整合主責統一安排，上游不自行加排程。

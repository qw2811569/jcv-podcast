# Drive feed：改走 Drive API 上傳（JP-23）

從這版起，`podcast/tools/drive-cycle.py` 的上傳步驟不再派模型、不再呼叫 Codex 或 ChatGPT 的 Drive 連接器。整條 feed 不碰模型。

- 上傳：`<目前的 python> -I <release>/podcast/tools/lib/drive_api_uploader.py upload --manifest <attempt>/upload-manifest.json --receipt <attempt>/upload-receipt.json`。不傳 `--credentials`，用上傳器預設的 `~/.config/jcv/podcast-drive/oauth.json`（0600，資料夾 0700）。`<attempt>` 是 `<run>/drive-api-1/`。
- 讀取：method 預檢、週五第二批的 packet 寫前核對、DONE 後的獨立 readback，都用同一支上傳器的唯讀 GET 函式（`drive-cycle.py` 的 `ApiReader`，沒有任何寫入方法）。
- 失敗通知（`publish_failure_notice`）也已改走同一支 `drive_api_uploader.py`（`create_or_reuse_exact`，只建立或重用同名同 SHA 的檔），並以 `ApiReader` 做 readback 恢復；不再呼叫 `codex_apps`／`native_drive()`。
- 原本給模型的 `deploy/briefs/podcast-drive-feed.md` 和 `launch-codex.sh` 不再是執行依賴。舊收據（Apps 事件重播）仍可照原規則驗證。

## 流程

1. 照舊產出 manifest，跑 method 預檢（Drive API 唯讀），凍結 feed-status，寫 `UPLOAD_INTENT_UNKNOWN`。
2. `finalize_manifest`：在 START-HERE 末端加一行 `週評缺件：…`，寫成 `START-HERE-final.md` 和 `final-upload-manifest.json`。只換 note 的 local_path／bytes／sha256；原料、packet 和原 manifest 一個 byte 都不改。controller 不經模型，所以不摘週評主命題，改請 app 自己讀 market-narrative。
3. `api_upload_manifest`：把 final manifest 轉成上傳器格式。轉換規則只會更嚴，不會放寬：

| feed 列 | 上傳器 operation | 同名已存在、內容不同時 |
|---|---|---|
| 原料、卡料、卡料 manifest（`upload_or_reuse_exact`） | `create_or_reuse_exact` | STOP；不開版本檔名 |
| 第 1 批的 START-HERE、`feed-status.json`（`update_or_create_unique`） | `update_or_create_unique` | 同 ID 原地更新，先存 before raw |
| method（計畫內的既有 ID） | 第 1 批 `update_existing_id`（綁計畫的 before SHA）；第 2 批 `existing_id_exact` | 第 1 批更新，第 2 批 STOP |
| `session-packet.json`（`1YEcdo…`，最後一列，publish_last） | `update_existing_id`；第 2 批另綁 `previous_feed_packet_sha256` | 同 ID 原地更新 |

   除了上表三類，任何檔都不會被 update。不能 create 第二個 packet，不能改名、搬移或刪除。目的地只限 inbox（含 `card-materials/<ep>/originals/` 子樹）和 method 資料夾。測試 inbox 和其他 ID 一律拒絕。
4. 跑上傳器，依 exit code 處理：

| 結果 | ledger `status` | 說明 |
|---|---|---|
| exit 0、收據 DONE、獨立 readback 通過、離線重播通過 | `DONE` | 四個條件都要成立 |
| exit 2，收據是 `STOPPED/NOT_WRITTEN`、`created == []`、沒有未知寫入 | `RETRYABLE`（`upload.reason=DRIVE_API_NOT_WRITTEN`） | 走現有「證明沒上傳」的規則：同 key 不重跑；週五 18:40 可依原規則晚交首批；失敗通知記 `PROVED_NONE` |
| exit 3、其他 exit、沒有收據、逾時，或 DONE 後任何一項檢查不符 | `STOPPED` | `DRIVE_API_RESULT_UNKNOWN_READBACK_REQUIRED` 或 `DRIVE_API_DONE_NOT_PROVEN: <原因>`；要先 readback，不盲目重送 |

5. 獨立 readback（`independent_readback`）：每個 folder 和每個檔都重新取 metadata，核 parent（必須是預期的 ID）、name、MIME、bytes；下載 raw 算 SHA-256；並在 parent 的完整清單裡確認同名只有這一個 ID。結果凍結成 `<attempt>/drive-api-readback.json`。

## ledger 欄位（`state/<key>.json` 的 `upload`）

原有欄位都保留，意義不變：`status`、`episode`、`source_manifest_sha256`、`final_manifest_path`、`final_manifest_sha256`、`packet_id`、`packet_raw_sha256`、`verified_files`（每列有 `drive_id`）、`verified_methods`（每列有 `file_id`、`drive_id`、`before_sha256`）、`external_mutations`、`gaps`、`method_gaps`。有卡料綁定時另有 `card_materials_*`、`card_material_folders`、`verified_card_materials`。

新增欄位：
- `transport: "drive-api/v1"`：沒有這個欄位的就是舊的 Apps 收據，仍用事件重播驗證；其他值一律拒絕。
- `api_manifest_path`／`api_manifest_sha256`、`receipt`／`receipt_sha256`、`readback_path`／`readback_sha256`：三份凍結證據，`first_feed` 和 `--recover-key` 離線驗證時，都會重新核對 SHA，並從 final manifest 重新推導上傳器 manifest 比對。
- `api_exit_code`、`write_state`、`error`、`log`；`model_attempts: []`，表示沒有派模型。
- `verified_*` 每列加 `parent_id`、`mime_type`、`operation`（`CREATED`／`REUSED`／`UPDATED`）。

`RETRYABLE` 時的 `upload` 有 `transport`、`reason=DRIVE_API_NOT_WRITTEN`、`pre_execution=true`、`write_state=NOT_WRITTEN`、`api_exit_code=2`、`external_mutations=0`。

上傳器的 operation 模式（每列都帶 `operation` 時才啟用）另見 `podcast/tools/lib/drive_api_uploader.py` 檔頭說明。沒有 `operation` 的 manifest 仍是 JP-21 的 mirror 模式（可開版本檔名），行為不變。

## 測試注意（mac-mini）

這台 Mac 的真實 HOME 底下有正式憑證。2026-12-08 07:20–07:23，一輪本機測試沒有把新的讀取路線換成假的，結果真的寫進了正式 inbox。所以凡是會載入 `drive-cycle.py` 的測試檔，一開始就要把 `HOME` 換成暫存資料夾，並把 `DRIVE_API_BASE` 指到 loopback。端到端測試（`podcast/tools/drive-feed-api.test.py`）用 JP-21 的假 Drive 伺服器和假的 `oauth.json`。跑測試前後各列一次 `~/.local/state/jcv-podcast`、`~/.local/share/jcv-podcast` 的檔案清單比對。

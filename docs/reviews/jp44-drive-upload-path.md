# JP-44 無模型 Drive 上傳調查

目前未找到 #139 可直接重用的公開無模型檔案轉換入口，所以上傳尚未修復；本次依停工條款交付調查與選項。本人只需選擇下一條無模型路線，現在不用操作正式機。產品程式與部署包均未修改。

2026-11-17 Assistant 已裁示不採單次模型上傳，因本人要求正式機除持倉看板外不使用 AI；最後續令明定沒有公開入口時列選項、補 proof 並走 Ready。本次 Ready 驗收的是調查交付，不是逐字稿上傳修復或重新部署完成。

## 兩條路的差別

RPC 是程式呼叫工具的訊息；connector 檔案參照是遠端工具能取得檔案內容的物件，單純本機路徑字串不能代替它。

| 對照 | 開發機 drive-feed | #139 逐字稿 |
| --- | --- | --- |
| 入口 | `drive-cycle.py` 內的 `upload()`／`attempt()` | `TranscriptDrive.put()` |
| 執行方式 | 既有 `launch-codex.sh --local` 啟動 Codex agent，再呼叫 `codex_apps` 工具 | Python 啟動 `codex app-server --stdio`，直接呼叫 `mcpServer/tool/call` |
| 寫入工具 | `google_drive.upload_file`／`google_drive.update_file` | 相同工具 |
| 原始 `file_uri` | 本機絕對路徑字串 | 本機絕對路徑字串 |
| 檔案如何送出 | agent 工具流程另讀本機 bytes、上傳到 OpenAI 檔案儲存，再將參數改成 connector 檔案參照 | 目前 Python 只送 JSON 路徑字串，沒有檔案轉換步驟 |
| 可重用程式 | manifest 驗證、既有 launcher、上傳 brief、事件 verifier；上傳動作由 agent 完成 | `NativeDrive` 可沿用 listing／metadata／raw 讀回，並不是可直接 import 的 uploader |
| 環境限制 | 主程式要求 `jcv-code-dev`／`serious-courage-498515-g0`；依賴開發機 P1 launcher 與 identity adapter | 正式逐字稿 worker 的既有 Drive 交換為無模型流程 |

來源：[drive-cycle.py](../../podcast/tools/drive-cycle.py)、[上傳 brief](../../deploy/briefs/podcast-drive-feed.md)、[TranscriptDrive](../../podcast/tools/lib/transcript-drive-adapter.py)、[Apps client](../../podcast/tools/lib/drive-session/readonly-apps-client.py)。`lib/drive-session/` 的卡料 builder、正式 reader、Bridge helper 與唯讀 Apps client 沒有另一個固定程式 uploader。11/13 的 `uploader-local.py` 是該輪 agent 產生的本地核對／收據 helper，實際寫入出現在原生 `mcp_tool_call` 中。

## 成功原件與正式失敗原件

本輪唯讀重核開發機 11/13 `fri-1/model-1/upload-receipt.json`、`launcher.log` 及其 `drive-events.json`。事件檔 SHA `71025ed9600a16e8f15eb1c7134326e4e9ca3557ddec582399d6727cee2ff42c` 與收據相符；70 筆檔案核回列的預期 SHA 與 readback SHA 相同，另有 10 筆目錄。420 個 frozen 事件中的 74 次 mutation，逐筆與原生 agent log 的工具名、參數、成功結果一致：61 次 upload、4 次 update、9 次 create folder。這是重核舊原件，沒有重新連 Drive；70 筆檔案不等於 70 次新增上傳。

65 次 upload／update 的原生工具參數全是絕對路徑字串，第一筆實際 `file_uri` 如下：

```text
/home/chenkuichen/.local/state/jcv-podcast/drive-feed/runs/2026-11-13-fri-1/20261113T073501096718Z/06-packet/cards/card-materials/ep72/originals/ep70/deliverables.json
```

該 log 沒有捕捉轉換後送給 connector 的網路 payload，因此不能將下面的原碼物件格式冒稱 11/13 的實際 wire 原件，也不能把結果的 `accepted_input: file_uri` 當成可重用檔案參照。

JP-42 的 `11-drive-write-probe.json` 只保存一次 upload 嘗試、`file_uri` 片段與 error SHA，完整錯誤已遺失；`12-drive-probe-readonly-reconcile.json` 記固定資料夾仍為六個既有檔，測試檔未找到。本輪只讀提供的收據，沒有再連正式機。

repo 另有 11/11 的[同類原生負件](vm-wakeup-20261111/native-result.json)，錯誤是 `INVALID_ARGUMENT: file_uri [type]: Expected type ['object'], got str`。本輪 fake transport 亦重現 #139 只發一次 direct RPC、不重試；當 structured error 與 text 診斷並存時，程式只保留前者，會丟掉 error code 與額外診斷。完整去秘密錯誤保存仍待後續實作。

## 公開介面與同版原碼

本輪從開發機已安裝的 `codex-cli 0.167.2` 離線匯出協定，沒有啟動 app-server、thread 或模型：

```text
TMPDIR=/var/tmp/jp44 /home/chenkuichen/.local/bin/codex app-server generate-json-schema --experimental --out .tmp/jp44/app-server-schema-0.167.2
exit 0
```

470 份 schema 中，`ClientRequest.json` 完整列出 180 個 client RPC，包含實驗方法。逐一核對方法清單，另核相關候選參數後，沒有找到宣告為本機檔案上傳／connector 參照轉換的方法。

| 候選 | 實際契約與結論 |
| --- | --- |
| `mcpServer/tool/call` | `threadId`、`server`、`tool`、任意 JSON `arguments`／`_meta`；沒有宣告檔案轉換欄位，不猜自訂開關 |
| `fs/readFile` | 只回傳 `dataBase64`，沒有上傳或產生遠端參照的契約 |
| `thread/attachment/add` | 保存 type／key／payload 的 thread 資源關聯，例如 pull request；不是檔案轉換 |
| connector `openai/fileParams` | upload／update 的 metadata 標示 `file_uri` 是檔案參數；不是取得轉換結果的 RPC |
| `feedback/upload` | 診斷回報，不回傳可交給 Drive 的檔案參照 |
| config 的 `uploads` | 瀏覽器來源政策的 allow／deny 設定，不是檔案上傳方法 |

JP-42 的官方 app-server 文件收據 SHA `957e6d9a0c8dd9d8f4b672167e2c0bdd0c3ef7eaffc0ce78ae87e694d5267d05` 也未提供此轉換契約。schema 未宣告本身不證明所有未文件化實作都不存在，因此本輪另核原碼。

Assistant 於 11/17 10:00、10:07、10:13 三批用 Moli 沙箱外代抓 `rust-v0.167.2` 原碼及 Google 文件，worker 只讀回 `.tmp/jp44/fetch/`。七份所需 Rust 原碼與三份 Google 頁均 HTTP 200；舊 `app-server/src/codex_message_processor.rs` 的 HTTP 404 原件保留。Moli exit 0 不等於 HTTP 成功。

已確認的呼叫鏈：

```text
直接 RPC：
app-server request_processors/mcp_processor.rs
  mcp_server_tool_call → call_mcp_server_tool
  → CodexThread.call_mcp_tool(server, tool, arguments, meta)
  → session.services.mcp_runtime.latest_call_tool(..., arguments, meta, ...)

agent 工具：
core tools/handlers/mcp.rs 的 McpHandler.handle_call
  → core mcp_tool_call.rs 的 handle_mcp_tool_call
  → prepared_call.call_with_preparation 的準備階段
  → rewrite_mcp_tool_arguments_for_openai_files
  → 讀本機 file stream → upload_openai_file
  → 以真正上傳結果建立 connector 檔案參照，再執行工具
```

原碼依據：[direct RPC handler](https://github.com/openai/codex/blob/rust-v0.167.2/codex-rs/app-server/src/request_processors/mcp_processor.rs#L737)、[CodexThread wrapper](https://github.com/openai/codex/blob/rust-v0.167.2/codex-rs/core/src/codex_thread.rs#L1351)、[agent 準備階段](https://github.com/openai/codex/blob/rust-v0.167.2/codex-rs/core/src/mcp_tool_call.rs#L534)、[檔案轉換函式](https://github.com/openai/codex/blob/rust-v0.167.2/codex-rs/core/src/mcp_openai_file.rs#L132)。直接 RPC 的這兩層原樣轉交參數，沒有進入已確認的 core rewrite；本輪未擴審底層 `codex-mcp` crate 的全部實作，不宣稱所有內部或未公開路線都不存在。

`rewrite_mcp_tool_arguments_for_openai_files()` 是 `pub(crate)` 內部函式，需要 `Session`、`StepContext`、ChatGPT auth 與可讀本機檔案的執行環境。它本身沒有模型推論呼叫，但不是現有 Python 可直接呼叫的公開方法。轉換後必有 `download_url`、`file_id`；只有工具宣告允許時才加 `mime_type`、`file_name`，值必須來自真正上傳結果，不能自行拼造。上游 Rust 測試有 wiremock 正例，本輪只讀原碼，沒有完整 workspace，也沒有宣稱親跑該測試。

此同版指本輪開發機 0.167.2；不代證 11/13 成功上傳時的 CLI 版本，也不代證 JP-42 正式機歷史 0.161.0 已升級或相同實作。沒有修改 Codex binary、讀取登入值、另寫私有 OpenAI 上傳 API 或新增認證。

## 根因判斷

**已實證**：成功 feed 使用 agent 工具路線；#139 只送路徑字串；目前公開介面沒有可依契約接入的無模型轉換方法；同版原碼顯示 agent 明確執行檔案轉換、direct RPC wrapper 則把參數交給 runtime。既有同類負件回型別錯誤，#139 的錯誤擷取也確實會遺漏額外診斷。

**有證據支持的推論**：JP-42 很可能也缺少本機檔案轉換，導致 connector 收到字串而非檔案參照。因完整錯誤已遺失，不能宣稱已確診它就是 11/11 的同一錯誤；也不能只說「遠端讀不到本機路徑」就當成完整根因。

因此本票不硬改成模型上傳，不移除開發機 host guard，不新增猜測的 `_meta` 旗標或假 file-reference。要保留無模型，就先選一個可用且有授權的傳輸／認證入口。

## 無模型選項與本人需要做的事

| 選項 | 需要的憑證，只列名字 | 權限限制 | 本人需要做什麼 |
| --- | --- | --- | --- |
| 使用者 OAuth 直接呼叫 Drive API，若保留現有資料夾可優先評估 | 候選秘密名 `JP44_DRIVE_OAUTH_CLIENT_ID`、`JP44_DRIVE_OAUTH_CLIENT_SECRET`、`JP44_DRIVE_OAUTH_REFRESH_TOKEN`；這些尚未提供 | 先驗能存取指定資料夾及既有 ID；`drive.file` 只涵蓋該應用程式建立或經使用者選取／授權的檔案，不自動繼承另一個 connector 的權限。若不足而要用較廣的 `drive` scope，須另行明確選擇，不能直接擴權 | 選此路線；由本人或帳號 owner 完成一次 Google 授權，若用 `drive.file` 再明確授權既有目標檔案。不需貼秘密到聊天 |
| VM service account 直接呼叫 Drive API | 正式 VM 附掛的 service account 身分與 metadata／ADC 取 token 入口；若可用，無需新增長期 key | 還要有 Drive scope、資料夾及既有檔案權限。service account 沒有 storage quota，不能擁有一般 My Drive 新檔，需上傳 shared drive 或以 OAuth 代表使用者；shared-drive API 要帶 `supportsAllDrives=true`。現有逐字稿資料夾是否屬 shared drive 未知 | 由 owner 確認是否已有合適 shared drive 與 service account 權限；若要改目的地／搬資料或代表使用者操作，另行裁示，本票不自行搬動 |
| 保留 connector，等待受支援的無模型檔案轉換入口 | 既有 Codex／Drive connector 登入，加上明確公開的轉換 RPC／SDK 契約與正例 | 目前缺轉換介面；不能擷取 connector 憑證或把內部 Rust 函式當公開 API | 選擇等待；現在不必重新登入或授權，但逐字稿自動上傳維持未修復 |

權限依據：[Google Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)、[service account 儲存限制](https://developers.google.com/workspace/drive/api/guides/handle-errors#storageQuotaExceeded)、[shared-drive 參數](https://developers.google.com/workspace/drive/api/guides/enable-shareddrives)。既有 Google uploads 收據 SHA `646bcb36c7293bbbcf7e0793ae29d2936004e6f55eb314d7babc50ed973ff6ef` 支持 multipart POST create、PATCH update；這是 API 契約，不能證明目前已有有效授權。

本輪只在開發機查存在性，不讀憑證值：`~/.config/gcloud/credentials.db` 存在；ADC JSON、rclone config 不存在，`GOOGLE_APPLICATION_CREDENTIALS` 未設定，`herdr-secret list` 沒有 Drive 憑證。**正式機目前有沒有可重用 Google Drive 憑證、scope 與目標權限仍未知**，不能由開發機檔案或 GCP 登入推定。

## 本輪驗證與未施工項目

開工 HEAD／base 是 `5867e8c7bfda8cdf7405630ab5cc1be7bfb08c84`，physical cwd／host 符合本票。共用頁 revision 139／state SHA 與 brief 相同；本輪 check 因沙箱鎖檔唯讀 exit 3，依授權沿用 Assistant PASS。tools 圖索引是 10/30 的其他工作樹快照，coverage 為 `freshness: missing`，所以改讀目前來源。

本票 `.tmp/jp44/` 保存腳本、實際輸出、逐來源 bytes／SHA，proof 另附必要原件；不將 proof 檔案放入 commit。以下為已執行命令及結果摘要：

```text
TMPDIR=/var/tmp/jp44 PYTHONDONTWRITEBYTECODE=1 python3 .tmp/jp44/check-upload-evidence.py
exit 0
feed_native_mutations_match_frozen_receipt: PASS
drive_cycle_rejects_formal_host_before_uploader: PASS
transcript_direct_rpc_repro_and_partial_error_loss: REPRODUCED
production_commands=0, live_drive_calls=0, model_launches=0

TMPDIR=/var/tmp/jp44 PYTHONDONTWRITEBYTECODE=1 python3 .tmp/jp44/audit-no-model-interface.py
exit 0，六項介面／原件核對通過

PYTHONDONTWRITEBYTECODE=1 python3 scripts/ci/check_changed_syntax.py .tmp/jp44/changed-paths.json
Syntax PASS: 4 files; no producer executed

git diff --check
exit 0
```

前三項是成功原件核對、假的正式 host 拒絕、假的 provider 錯誤重現，**不是修前失敗／修後成功的上傳正例**。因受支援入口未找到，本輪未施工，也未新增「create→同 ID update→raw bytes」修復測試。獨立審查與最終 head 的一次 hosted CI 另記於 Herdr proof。

本次 commit 只改這份調查文件；產品程式、runtime manifest、deploy package、unit、state、鎖、Drive、Notion、podcast/data、podcast/ep*、registry 均未修改。

## 後續實作與重新部署驗證

選定無模型入口後，才另行接入 #139，保留既有檔名／資料夾白名單、同 ID 更新、獨立 raw 核回。離線 fake transport 必須驗 create→同 ID update→raw bytes 比對，以及工具錯誤時不重試、不換檔名、去秘密後保存完整 provider envelope；目前缺少的錯誤診斷也要一起補上。

重新部署時，JP-42 操作卡第 5 項必須使用**新的上傳程式**重跑：

1. 由另案授權的部署 owner 核正式 host、程式版本／逐檔 SHA、依賴、認證入口及實際權限；不把 Git HEAD 當現裝版本，不搬憑證。
2. 保留 JP-42 的失敗與未知結果，唯讀重核指定資料夾／測試檔名稱，確認沒有未知同名新增；不重設舊 mutation 額度。
3. 在固定逐字稿資料夾 create 無秘密測試檔，保存寫前 intent、真工具參數、完整去秘密結果與回傳 ID。任何錯誤／timeout 即停，不重送、不換名。
4. 以該 ID 讀 metadata，核名稱／parent／MIME，再下載 raw 比原 bytes／SHA；不能只靠同名或成功字樣。
5. 用第二份已釘 bytes update **同一 ID**，重新 metadata／raw 核回，確認 ID 不變且新 bytes／SHA 相同；保留測試檔與原 ID，不改分享。
6. 全部通過才接原操作卡的安裝／timer gates；自然日逐字稿、Notion、本人採用仍各自驗收。

## 尚未證明

- 正式機真寫入、同 ID 更新與 raw bytes 核回。
- #139 修正版上傳、完整去秘密錯誤收據與修復正反例。
- 正式機可重用 Google 憑證、Drive scope、資料夾權限及直接 API 能力。
- JP-42 遺失的完整 provider 錯誤、11/13 轉換後的實際 wire payload。
- 所有未公開路線或底層 codex-mcp crate 的完整行為；沒有把「未找到受支援入口」寫成所有無模型 API 都不可能。
- 新版部署、timer、自然日逐字稿、Notion、通知與本人採用。

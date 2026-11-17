# JP-44 上傳路調查與停工原因

目前未找到可由固定程式呼叫的本機檔案轉換入口，所以 #139 上傳尚未修復。Assistant 已選擇保留無模型上傳；本人目前不需操作正式機，待 Assistant 依下列憑證依賴與選項轉交決定。

2026-11-17 續令：正式機除持倉看板外不使用 AI，不採單次模型上傳。後續調查只讀、離線，不寫 Drive、不碰正式機；本報告不再把 agent 上傳列為待選方案。

## 兩條路的差別

RPC 是程式呼叫工具的訊息；agent 是由模型執行一輪任務、再呼叫工具的 Codex 工作。兩條路的工具名稱與 `file_uri` 表面相同，但執行入口不同。

| 對照 | 開發機 drive-feed | #139 逐字稿 |
| --- | --- | --- |
| 入口 | `drive-cycle.py` 的 `main()` 內部 `upload()`／`attempt()` | `TranscriptDrive.put()` |
| 執行方式 | 既有 `launch-codex.sh --local` 啟動 Codex agent，agent 呼叫 `codex_apps` | `readonly-apps-client.py` 啟動 `codex app-server --stdio`，Python 直接呼叫工具 RPC |
| 寫入工具 | `google_drive.upload_file`／`google_drive.update_file` | 相同工具 |
| 呼叫參數 | `file_uri` 是本機絕對路徑；agent 工具流程負責檔案轉換 | Python 只把路徑字串放進 `mcpServer/tool/call` 的 `arguments`，沒有讀取並轉送 bytes 或取得 connector 檔案參照的步驟 |
| 內容如何送出 | 既有 runbook 指出 agent tool handler 會執行 OpenAI file upload rewrite，即讀取本機檔案並轉成 connector 可用的檔案參照；本輪成功原件可證明該入口工作，未檢查 CLI 內部網路封包或重驗轉換實作 | 原始碼可直接確認只送 JSON 路徑字串；不等於已把檔案交給遠端 connector |
| 可重用部分 | manifest 驗證、launcher、上傳 brief、frozen event verifier；上傳動作由 agent 完成 | `NativeDrive` 的 listing／metadata／raw 可以沿用；它本身是唯讀 adapter |
| 執行環境限制 | 主程式先要求 `jcv-code-dev`／`serious-courage-498515-g0`；依賴開發機 P1 launcher 與 identity adapter | 正式逐字稿 worker，現行設定為無模型 Drive 交換 |

來源：[drive-cycle.py](../../podcast/tools/drive-cycle.py)、[上傳 brief](../../deploy/briefs/podcast-drive-feed.md)、[TranscriptDrive](../../podcast/tools/lib/transcript-drive-adapter.py)、[Apps client](../../podcast/tools/lib/drive-session/readonly-apps-client.py)、[既有 transport 調查](../runbooks/dev-channel-vm-wakeup.md)。`lib/drive-session/` 的 `card-materials.mjs` 負責準備本機原件；`formal-reader.py`、`readonly-apps-client.py` 與 `bridge-exec.mjs` 是讀取／傳回正式原料的工具，沒有另一個可直接 import 的固定程式 uploader。11/13 的 `uploader-local.py` 是該輪 agent 產生的收據／本地核對輔助程式，實際 mutation 仍在原生 `mcp_tool_call` 中。

## 本輪核對的實證

開工 HEAD／base 都是 `5867e8c7bfda8cdf7405630ab5cc1be7bfb08c84`。physical cwd 是本票工作樹，host 是開發機。共用頁 revision 139／state SHA 與 brief 相符；本輪 `shared-context.py check` 因沙箱無法建立鎖檔 exit 3，沿用 brief 中 Assistant 的 PASS 收據，沒有宣稱親跑 PASS。

`codebase-memory` 的 tools 獨立索引生成於 2026-10-30、root 是其他 release 工作樹；coverage 對本票三個具名來源回 `freshness: missing`，因此本輪以目前工作樹原始碼核對，不以舊圖索引證明呼叫關係。

1. 本輪唯讀核對 11/13 `fri-1/model-1/upload-receipt.json`、`launcher.log` 與其 `drive-events.json`。事件檔 SHA 是 `71025ed9600a16e8f15eb1c7134326e4e9ca3557ddec582399d6727cee2ff42c`，與收據一致。70 筆檔案核回列的預期 SHA 與 readback SHA 全相同，另有 10 筆目錄。420 個 frozen 事件中的 74 次 mutation，逐筆與原生 agent log 的工具名、參數及成功結果相同：61 次 upload、4 次 update、9 次 create folder。這是本輪重核舊原件，沒有重新連 Drive；70 筆檔案不等於 70 次新增上傳。
2. JP-42 `11-drive-write-probe.json` 只保留一次 `google_drive.upload_file` 嘗試、`file_uri` 片段與 error SHA，沒有完整 provider 錯誤。`12-drive-probe-readonly-reconcile.json` 記固定資料夾仍為六個既有檔，測試檔未找到。這兩件是提供的正式收據，本輪只讀回，沒有再連正式機。
3. repo 已有 11/11 的另一份原生負件，明列同類直接 RPC 錯誤 `INVALID_ARGUMENT: file_uri [type]: Expected type ['object'], got str`，並將缺項記為 model-free local-file conversion。[原件](vm-wakeup-20261111/native-result.json) 保存當時結果。
4. 本輪以假的 metadata 回覆 `jcv-dev` 呼叫真 `require_development_host()`，得到 `DEVELOPMENT_HOST_REQUIRED`。這證明既有 feed 主程式會拒絕正式機，不是本輪連正式機測出的錯誤。
5. 本輪以假的 transport 呼叫真 `TranscriptDrive.put()`，確認只發一次 direct RPC、不重試；當 `structuredContent.error` 與 `content[].text` 同時存在時，只留下前者，`error_code` 與額外診斷被丟掉。完整錯誤保存也仍待修。

## 根因判斷與信心界線

**已實證**：drive-feed 成功走 agent 工具流程；#139 直接送 RPC；目前 feed 主程式只允許開發機；11/11 同類直接 RPC 留有型別錯誤；#139 的錯誤擷取會遺漏同份 envelope 的其他欄位。

**有來源支持的推論**：JP-42 很可能也缺少 agent 的本機檔案轉換步驟，所以路徑字串未被改成 connector 預期的物件。因 JP-42 完整錯誤已遺失，不能斷言它一定就是 11/11 的同一錯誤，也不能只說「遠端讀不到本機路徑」就當作正式確診。

**尚未證明**：正式機能否經既有 launcher 使用 agent 上傳。現有 feed 主程式一定拒絕正式 host，但這不等於 Codex agent 上傳技術在正式機永遠不可用；本輪沒有查正式機 launcher、認證或模型能力。現有文件未提供已驗可用的無模型 file-reference RPC，本輪亦未證明所有 API 方案都不可行。

## 為什麼停下

brief 明定「若查下來發現 drive-feed 那條路在正式機也一定用不了（例如需要只有開發機有的東西），停下，寫清楚原因和可行選項，不要硬改」。目前能直接呼叫的 feed 主程式確實受上述 host guard 限制，且上傳是 agent 工作，沒有可直接換入 `TranscriptDrive` 的 Python 傳 bytes 函式。

因此沒有移除 host guard、複製開發機依賴、改用新的 Drive REST client，或把 agent 成功當作無模型程式已可用。這份停工結論限於**無法直接重用現有入口**，不宣稱正式機上的 agent 路線必然失敗。

## 無模型入口的離線續查

本輪從開發機已安裝的 `codex-cli 0.167.2` 匯出協定，沒有啟動 app-server、thread 或模型：

```text
TMPDIR=/var/tmp/jp44 /home/chenkuichen/.local/bin/codex app-server generate-json-schema --experimental --out .tmp/jp44/app-server-schema-0.167.2
exit 0
```

470 份 JSON schema 中，`ClientRequest.json` 完整列出 180 個 client RPC（包含實驗方法）。逐一核對方法清單，另核相關候選的參數後，**沒有找到宣告為本機檔案上傳／connector 參照轉換的方法**。唯一名稱含 upload 的是 `feedback/upload`，用途是提交診斷回報，回應沒有可交給 Drive 的檔案參照，不是本流程的上傳入口。

| 候選入口／欄位 | 本輪實際讀到的契約 | 判斷界線 |
| --- | --- | --- |
| `mcpServer/tool/call` | 只有 `threadId`、`server`、`tool`、任意 JSON `arguments` 與 `_meta` | 沒有宣告本機轉換欄位；任意 JSON 不代表任意自訂轉換開關會生效，不猜旗標或物件格式 |
| `fs/readFile` | 輸入本機 path，輸出僅有 `dataBase64` | 能讀 bytes，沒有上傳或產生遠端參照的契約；不能把 base64 當成 file-reference |
| `thread/attachment/add` | 輸入 type／key／任意 payload，回存 thread 關聯 | JP-42 官方文件收據明說這是資源關聯，例如 pull request；沒有轉換檔案的契約 |
| connector `_meta["openai/fileParams"]` | 11/11 原生工具 schema 對 upload／update 都標示 `["file_uri"]` | 這是工具 schema 的 metadata，指出檔案參數的位置；與舊 runbook 的 host 轉換描述相符，但本輪尚未核原碼或確認 direct RPC 如何處理它 |
| 設定中的 `uploads` | `BrowserUseOriginPolicyConfig` 的 allow／deny 權限設定 | 管瀏覽器上傳權限，不是產生 connector 檔案參照的方法 |

JP-42 的官方 app-server 文件原件是 `.tmp/jp42/receipts/docs-fetch-openai-appserver.json`，SHA `957e6d9a0c8dd9d8f4b672167e2c0bdd0c3ef7eaffc0ce78ae87e694d5267d05`；本輪讀的是該收據，沒有重新上網。文件也沒有 `file_uri` 轉換的敘述。這與本輪 schema 的結果一致，但**沒有宣告不等於所有未文件化實作都不存在**。

11/13 原生 agent log 中 61 次 upload 加 4 次 update，共 65 次呼叫的 `file_uri` 全是絕對路徑字串。例如第一筆實際參數如下，沒有把它改寫為推測的物件：

```json
{"file_uri":"/home/chenkuichen/.local/state/jcv-podcast/drive-feed/runs/2026-11-13-fri-1/20261113T073501096718Z/06-packet/cards/card-materials/ep72/originals/ep70/deliverables.json"}
```

這是 agent 工具層的原始參數，**轉換後送給 connector 的網路 payload 未被該 log 捕捉**，因此無法從它取得物件欄位或可重用 file-reference。也沒有把成功結果中的 `accepted_input: file_uri` 誤認為上傳參照本身。

正式機在 JP-42 的歷史版本是 0.161.0；本輪沒有以開發機 0.167.2 代證正式機相同能力。以下同版原碼補查針對開發機 0.167.2 的實作，不代表正式機已升級。

## 同版原碼補查

Assistant 在 2026-11-17 10:00:46–10:00:48（台北）以 Moli 沙箱外代抓，worker 只讀 `.tmp/jp44/fetch/` 的收據與原件。兩個 core 原件 HTTP 200；`app-server/src/codex_message_processor.rs` HTTP 404，失敗原件保留，Moli 的 exit 0 不等於 HTTP 成功。

- `rust-v0.167.2/codex-rs/core/src/mcp_openai_file.rs`：從 Moli HTML 的 pre 區塊還原文字，25,928 bytes，SHA `01336ee1005e93ea911c8d98a9701eb54b580d7900f544ea64cb747d17be71f0`。
- 同版 `core/src/tools/handlers/mcp.rs`：還原文字 36,306 bytes，SHA `d2685131da1da1402fd7a2282d06a7ab13cbc8087a2c96719b044305983ac1f9`。這些是解析後原碼的大小／SHA，不是外層 Moli JSON 的大小／SHA。

本輪已從原碼實證以下事項：

1. `rewrite_mcp_tool_arguments_for_openai_files()` 是 `pub(crate)` 的 Rust 內部函式，接受 `Session`、`StepContext`、declared file fields 與 optional hosted upload context；不是本輪 RPC schema 中可直接呼叫的方法。
2. `build_uploaded_argument_value()` 會核 ChatGPT auth、primary turn environment、讀取權限、檔案 metadata／大小，接著讀 file stream，呼叫 `upload_openai_file()`。**這段函式本身沒有模型推論呼叫**；需要 turn context 不等於必須另花一輪模型費用。是否可由既有無模型入口建立所需 context，仍須核 direct RPC handler。
3. 上傳成功後，原碼第 251–273 行建立包含 `download_url`、`file_id` 的物件；只有被宣告允許時才加 `mime_type`、`file_name`。這補上物件格式的原碼依據，卻沒有補出 11/13 的實際網路 payload，也不提供可自造的有效值。
4. `McpHandler.handle_call()` 在第 282 行呼叫 `crate::mcp_tool_call::handle_mcp_tool_call()`，傳入 session、step context、工具身分、prepared call 與原始 arguments。因此完整轉換呼叫鏈還缺 `core/src/mcp_tool_call.rs`；不能只憑 handler 的 import 宣稱已證明 direct RPC 會略過 rewrite。
5. `mcp_openai_file.rs` 的上游測試使用 wiremock，列出建立 file record、PUT bytes、完成 upload 後取得下載位置的序列；worker 本輪只讀測試原碼，沒有完整 Rust workspace／依賴，也沒有執行這些上游測試。

為找正確 app-server 路徑，本輪唯讀掃描已安裝同版 binary 的靜態字串，找到 `app-server/src/request_processors/mcp_processor.rs`，並保存 `.tmp/jp44/app-server-binary-paths.txt`。這是實際 binary 中的路徑證據，不是猜另一版的檔名。已寫 status 請 Assistant 代抓以下同版網址：

- `https://raw.githubusercontent.com/openai/codex/rust-v0.167.2/codex-rs/app-server/src/request_processors/mcp_processor.rs`
- `https://raw.githubusercontent.com/openai/codex/rust-v0.167.2/codex-rs/core/src/mcp_tool_call.rs`

目前判斷仍限於「未找到公開、受支援的無模型檔案轉換入口」。內部轉換函式已找到，卻尚未證明 Python direct RPC 能使用它；不以模型流程中的成功、schema 沒列欄位，或內部函式不叫模型任一單點硬下結論。

## 不使用模型的選項與缺少的憑證

下表是供 Assistant 轉交的選項，沒有實作、新增憑證或登入。既有 Google upload 官方文件收據 `.tmp/jp42/receipts/docs-fetch-google-uploads.json`（SHA `646bcb36c7293bbbcf7e0793ae29d2936004e6f55eb314d7babc50ed973ff6ef`）說明可用 Drive API multipart `POST` create、`PATCH` update 傳 raw bytes；這證明 API 的用法，**不證明目前帳號已授權**。

| 選項 | 需要的憑證與權限，只列名字 | 目前是否具備／待驗 |
| --- | --- | --- |
| 由正式機直接呼叫 Google Drive API，使用使用者 OAuth | 可寫入指定資料夾與既有 ID 的 OAuth grant；若用 refresh-token 模式，建議秘密名 `JP44_DRIVE_OAUTH_CLIENT_ID`、`JP44_DRIVE_OAUTH_CLIENT_SECRET`、`JP44_DRIVE_OAUTH_REFRESH_TOKEN`，這些是候選名字 | 本票已提供秘密中沒有 Drive 憑證；正式機的 OAuth grant／scope／token 入口未知。需先由正式 owner 查現有授權可否重用；不把 GCP 登入或 connector 登入當作已足夠 |
| 由正式機直接呼叫 Drive API，使用該 VM 的 Google service account | 已附掛 service account 身分及取 token 能力，Drive API scope、目標資料夾／既有檔案權限，並驗 shared-drive／檔案 ownership 與儲存條件；若可用 metadata／ADC 取 token，無需新增長期 key | 本輪未連正式機，身分、scope、Drive grant、ownership 條件全部未知。這是權限／環境接線選項，不是本票已證可用的修法 |
| 保留現有 connector，等待受支援的無模型檔案轉換入口 | 既有 Codex／Drive connector 授權，加上明確可呼叫的轉換 RPC／SDK 契約與同版正例 | 既有 connector 的讀取與 agent 上傳有歷史原件；本輪未找到供固定程式使用的轉換契約。需先補此依賴，不自造 file-reference 或擷取 connector 憑證 |

開發機只查名稱／存在性，沒有開啟任何憑證內容：

- `~/.config/gcloud/credentials.db` 存在；只能證明有該檔，不能證明有 Drive scope 或目標資料夾權限。
- `~/.config/gcloud/application_default_credentials.json`、`~/.config/rclone/rclone.conf` 不存在；`GOOGLE_APPLICATION_CREDENTIALS` 未設定。
- `herdr-secret list` 沒有列出 Drive 憑證。以上均是開發機／本票所見，不是正式機盤點，**正式機有沒有可重用 Google Drive 憑證仍是未知**。

若選直接 API，#139 才能進入下一個實作階段：保留現有檔名白名單、同 ID 更新與獨立 raw 核回，替換最小傳輸層，離線 fake transport 驗 create→同 ID update→raw bytes，以及錯誤不重試、不換名、去秘密後保留完整錯誤。要用哪個認證入口與授權哪個 scope 仍需決策，本輪沒有以假的 API 正例當作已有憑證或正式成功。

目前只有本調查文件進 commit；產品程式、runtime manifest、deploy package、unit、state、鎖、Drive、Notion、`podcast/data`、`podcast/ep*` 與 registry 均未修改。未完成上傳替換、修正版正反例測試、CI、review 或 Ready；不以報告提交代稱 JP-44 修復完成。

## 本輪離線檢查

檢查程式與逐來源 bytes／SHA 留在本票 `.tmp/jp44/check-upload-evidence.py`、`.tmp/jp44/evidence.json`，不進 commit。命令使用 `TMPDIR=/var/tmp/jp44`，不在 `/tmp` 建檔，也未建立或變動開發 runtime。

```text
TMPDIR=/var/tmp/jp44 PYTHONDONTWRITEBYTECODE=1 python3 .tmp/jp44/check-upload-evidence.py
exit 0
feed_native_mutations_match_frozen_receipt: PASS
drive_cycle_rejects_formal_host_before_uploader: PASS
transcript_direct_rpc_repro_and_partial_error_loss: REPRODUCED
production_commands=0, live_drive_calls=0, model_launches=0
```

續查另執行 `TMPDIR=/var/tmp/jp44 PYTHONDONTWRITEBYTECODE=1 python3 .tmp/jp44/audit-no-model-interface.py`，exit 0。六項靜態原件核對通過，包含完整方法列舉、tool-call／fs-read／attachment 契約、connector 檔案參數 metadata、65 筆 native 路徑字串。輸出與逐來源 SHA 在 `.tmp/jp44/no-model-audit.json`，這些是介面核對，不是轉換功能已通過的測試。

這些是調查核對與現況重現，沒有「修前失敗、修後通過」的修復正例。後續實作必須另補 fake transport 的 create→同 ID update→raw bytes 比對，以及錯誤不重試、不改檔名、完整去秘密 envelope 留存的反例。

## 重新部署驗證清單

即使後續離線修復通過，JP-42 操作卡第 5 項仍須以**新的上傳程式**重新執行，不能沿用本報告、11/13 開發機成功或舊 schema 放行。

- 由另案授權的部署 owner 核正式 host、程式提交／每檔 SHA、實際依賴、認證入口與設定；不把 Git HEAD 當現裝版本，不搬憑證。
- 保留 JP-42 原失敗與未知結果，唯讀重新核固定逐字稿資料夾及原測試檔名稱，確認沒有未知的同名新增；不重設舊 mutation 額度。
- 以新程式在固定逐字稿資料夾 create 一個無秘密測試檔，保存寫入前 intent、真工具參數、完整去秘密結果與回傳 ID。任何錯誤／timeout 就停，不重送、不換檔名。
- 以回傳 ID 讀 metadata，核名稱／parent／MIME，再下載 raw 比較原 bytes／SHA；不能只靠同名或成功字樣。
- 換第二份已釘 bytes，update **同一 ID**，再 metadata／raw 讀回，核 ID 不變且新 bytes／SHA 相同；保留測試檔與原 ID，不改分享。
- 只有 create、同 ID update、raw 核回全通過，才可接續原操作卡的安裝／timer gates；之後的自然日逐字稿、Notion、本人採用仍各自驗收。

## 尚未證明

- #139 的修正版上傳、完整錯誤收據及所要求的正反例測試。
- 正式機真寫入、同 ID 更新與 raw bytes 核回。
- 同版 app-server `request_processors/mcp_processor.rs` 與 core `mcp_tool_call.rs` 的完整呼叫鏈；第二批 Assistant 代抓尚待。
- 正式機可重用的 Google 憑證、Drive scope、資料夾權限與直接 API 寫入能力。
- 新版部署、排程、自然日逐字稿、Notion、通知或本人採用。
- 最終 head 的 hosted CI；目前沒有修正版最終 head，不啟動 CI。

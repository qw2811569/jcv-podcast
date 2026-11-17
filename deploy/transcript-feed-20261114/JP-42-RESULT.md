# JP-42 正式部署執行收據

沒裝，因為 Drive 上傳在正式機失敗。本人不用再操作；本次交付停止報告，修復與重新部署另行決定。#139 使用相同傳檔路徑，新逐字稿排程未安裝，沒有可驗的下次 05:00；12 唯讀對帳確認固定資料夾仍為原有六檔，沒有留下測試檔。

唯一操作依據是同目錄 [RUNBOOK.md](RUNBOOK.md)。本票沿用 2026-11-16 13:53 的部署與 Drive 無秘密測試檔授權，沒有擴大到權限修復、恢復舊排程、Notion、開發 feed 或整包 release。manifest 是逐檔內容指紋清單；pin 是執行入口預期的固定指紋；timer 是定時啟動工作的排程器。

## 本次已確認

- 開發工作樹：`task-42-139-137`，分支 `task/42-139-137`；開工時沒有 staged 或 unstaged 修改。
- 開發端共用頁為 revision 139、state SHA `bf7e7fffc494317493b09fc732270e21fac74889465cb899cdafd282db0daaba`。本機 `check` 因 `.shared-context.lock` 唯讀而 exit 3，依 brief 沿用 Assistant 13:53 的 PASS，不把本機失敗寫成親跑 PASS。
- 正式 native 身分：instance `jcv-dev`、instance ID `6713727124463636319`、project `jcv-dev-joyce-20260605`。正式 `check` exit 0／PASS，revision 與 state SHA 都相同。
- 11/16 14:02 正式讀回的程式版本是 `2f7dde62532a54758a7dd4c31fc6d61fd06f42a7`；Git HEAD 另為 `05e80e06458efb78c07e17915358c9bf1606d606`。不能把 Git HEAD 當現裝程式版本，也不把昨日快照冒稱 11/17 已重新連線驗證。
- 正式原 manifest SHA `ae2d1ed68d8f706e2bb7718d4e3a02616308adbceda356a03698acc73ccea8e4`，465 筆逐檔重算，drift 為空。config SHA `5db19995fa2ea9dc328b512fb261b89e0d753954a0e02e79b0ffbda199f18fd5`，兩個 pin 檔內的 manifest/config 值相同；10 已列出有效入口與 pin 來源，五條 lane 與 receiver 均完成 verify-only（只核設定，不執行工作）；沒有把歷史 rescue unit 的舊 pin 當新版本同步成功。
- 本工作樹重建 05:00 包：3 筆更換、5 筆新增、462 筆相同、0 筆移除，合計 470 筆。新 manifest SHA `b48283957738987197b4e836d2b9c183f29c25b40c298777b73b991ce18b5d2c`，與操作卡相同；seal SHA `39943e43cedd108799c3ae6dfbc7e3e15131f61611ef9afbf8e13b8a174bf0cc`，每個 artifact 重算都相符。
- 離線 checker exit 0：470 筆、471 個隔離解包檔案、五 lane verify-only、依賴閉包、29 項逐字稿與 2 項週五測試通過。checker 的外部資料與 ASR／Drive 測試是合成資料，不能代證正式模型、Drive 能力或自然交件。本票沒有跑 CI。

## 正式前置八項

| 操作卡項目 | 本票結果與限制 |
| --- | --- |
| 1. before 契約 | 06 重新核正式 context PASS rev139／同 SHA，release 2f7、465 筆無漂移、config SHA、Git HEAD 相符。10 重核 pin 檔並列出 units／drop-ins／有效入口與 pin 來源，五 lane／receiver verify-only 通過；新版 pins 尚未安裝。 |
| 2. 讀取權限 | 05 完整採證列出並檢查 34,272 個路徑、列舉完整、目錄錯誤與 symlink 問題均為 0；兩把 advisory lock 的 r+ 能力均 PASS。僅兩個 EP70 舊 Notion 同步檔不可讀；06 與實際程式查核確認本次用不到，依最新指示不擋，不 chown／sudo／讀內容。 |
| 3. Python／Node／Apps | 07 通過：outer Python 3.10.12、ASR venv Python 3.12.15（faster_whisper 1.2.1／opencc／av 16.1.0 imports 成功）、Node v24.13.1、codex-cli 0.161.0；真實 executable／SHA 在收據。 |
| 4. large-v3 | 07 通過：既有 snapshot `edaa852ec7e145841d8ffdb056a99866b5f0a478`，7 檔完整 bytes／SHA／links 已核；model.bin 3,087,284,237 bytes，連結實檔仍在已核 Hugging Face cache 內。沒有下載或換模型。 |
| 5. Drive 能力 | 08 唯讀通過：固定 folder 標題 `transcript-correction-20261107`，listing 6 檔、低於 top_k 100 且無截斷標記、無重名；EP71／EP72 的 8 檔均 ABSENT。原生 upload/update schema 明示 absolute local file path。11 真測只有一次 upload 請求即失敗，結果未知，update／raw 核回未完成；模型回合與分享操作均 0。不能以 schema 代證可用。 |
| 6. timer／競爭 writer | 09 現場：六個舊 timer enabled／active，postrecord disabled、新 transcript-drive 不存在；有效環境 pin／入口摘要已讀，10 重核時服務無 busy／Podcast 程序為空，五 lane／receiver verify-only 通過。本票未啟停它們。 |
| 7. lock／state | 10 現場：producer／receiver 均未持鎖，production lock 不存在；Git 外新 worker.lock 與兩個 job/state roots 均不存在。沒有清鎖、清 state 或重設次數。 |
| 8. 外部閉包／資源 | 07 資源通過：8 核、MemAvailable 11,545,248 kB、磁碟可用 48,429,383,680 bytes，既有備份根可寫。09 真正式 root 的 missing／unresolved 均 0，因十個 runtime 資料被列為 unshipped 而停止；10 只分類這十個精確 runtime-data 路徑，unshipped／missing／unresolved 均為 0，正式五 lane／receiver verify-only 通過；09 原負件保留。 |

六個舊 timer 是 `drive-receive`、`postclose`、`recording-preflight`、`release`、`biaotai-preview`、`mainline-deadline`；11/16 與 11/17 均有上述原生快照，不推定由誰或何時恢復。active 表示排程器啟動等候，不能據此認定服務或製稿工作正在執行。

## 步驟與負件

以下時間均為台北時間；11/16 為本票執行，11/17 的正式收據為 Assistant 沙箱外代跑，本票只讀回核對。

| 步驟 | 起訖／讀回時間 | exit | 原件 |
| --- | --- | --- | --- |
| 重建 05:00 包 | 11/16 14:02:43.913–14:02:52.351 | 0 | `.tmp/jp42/receipts/01-package.json` |
| 正式 native／before 檔案核對 | 11/16 正式輸出時間 14:02:06.093 | 0 | `.tmp/jp42/native-before-command.json`；這條命令沒有獨立正式端結束時間 |
| 離線驗包 | 11/16 14:04:53.241–14:05:06.473 | 0 | `.tmp/jp42/receipts/02-check.json` |
| 第一次唯讀權限採證 | 11/16 14:04:53.181–14:04:58.856 | 2 | `.tmp/jp42/receipts/03-permissions.json` |
| 修正資料夾連結分類後採證（Assistant 代跑） | 11/17 02:56:17.299–02:56:18.629 | 1 | `.tmp/jp42/receipts/04-permissions-directory-link.json`；stdout 空白，gcloud 重新登入失敗，未連正式機 |
| 登入後唯讀權限採證（Assistant 代跑） | 11/17 04:38:00.412–04:38:08.996 | 2 | `.tmp/jp42/receipts/04b-permissions-directory-link.json`；列舉 34,271 路徑，於第一個 root:root 0600 檔停止 |
| 完整唯讀權限採證（Assistant 代跑） | 11/17 04:41:42.956–04:42:03.278 | 2 | `.tmp/jp42/receipts/05-permissions-all.json`；`READ_ONLY_AUDIT_COMPLETE_WITH_FINDINGS`，34,272 項全部檢查，只有兩檔不可讀 |
| 正式 before／brief 引用核對（Assistant 代跑） | 11/17 05:04:13.414–05:04:13.890 | 0 | `.tmp/jp42/receipts/06-live-reference-preflight.json`；`REFERENCE_AUDIT_PASS`，27 份 brief／5,159 具名路徑，匹配與錯誤均為 0 |
| 正式 runtime／large-v3／資源檢查 | 提權逾五分鐘未返回；未有 native 收據 | 未有 | 已停止等待並交 Assistant 代跑，目標 `.tmp/jp42/receipts/07-model-runtime-resources.json` |
| 07 實際執行（Assistant 代跑） | 11/17 05:55:24.583–05:56:10.917 | 0 | `MODEL_RUNTIME_RESOURCES_PASS` |
| 08 Drive 唯讀（Assistant 代跑） | 11/17 05:56:23.753–05:56:36.293 | 0 | `DRIVE_READONLY_PREFLIGHT_PASS_WRITE_STILL_UNPROVEN` |
| 09 最後唯讀前置（Assistant 代跑） | 11/17 06:01:04.101–06:01:10.235 | 2 | `STOPPED / FORMAL_CLOSURE_NOT_CLEAN`；missing 0、unresolved 0、unshipped 10；未跑到五 lane／receiver |
| 10 精確 runtime-data 分類後重核（Assistant 代跑） | 11/17 07:02:22.308–07:02:30.791 | 0 | `FINAL_READONLY_PREFLIGHT_PASS`；五 lane 均 ok，receiver `VERIFIED_ONLY` |
| 11 Drive 真寫入測試（Assistant 代跑） | 11/17 07:02:45.406–07:02:58.041 | 2 | `STOPPED / DRIVE_WRITE_TOOL_ERROR:google_drive.upload_file`；僅一次 upload，結果 `REQUESTED_UNCONFIRMED`，沒有 update 或成功 raw 核回 |
| 12 寫入結果唯讀對帳（Assistant 代跑） | 11/17 08:01:43.908–08:01:54.794 | 0 | `PROBE_NOT_FOUND_BASELINE_LISTING_UNCHANGED`；原有六檔 ID／title 不變，新增、缺少、改名、同名測試檔均 0；寫入／模型回合／分享操作均 0 |

第一次採證枚舉 34,097 個路徑，檢查到第 740 個時，對 `podcast/data/card-jobs/ep62/r063-copy/baseline-before-r063/node_modules` 開一 byte 得到 `[Errno 21] Is a directory`。它是指向正式 repo 內 `node_modules` 的資料夾連結，這是本票採證腳本分類錯誤，不是正式檔案的權限失敗；沒有修改正式檔案或連結。採證腳本只在本票 `.tmp/jp42/`，既有部署工具與封包均未修改。

04 收據 SHA 為 `c6e71603ed91ea21acb901fb3f149293048cd492c6c37c7348781449c0232857`。本票讀回確認 exit 1、stdout 0 bytes，stderr 含 `Reauthentication failed. cannot prompt during non-interactive execution`。Assistant 交接確認此呼叫未連上正式機；這是 gcloud 憑證需要本人重新登入，不是正式檔案權限檢查失敗。

先前把長時間等待歸因於 login shell／`login=false` 的說法撤回。Assistant 11/17 更正：Codex 提權核准後指令沒有真正啟動，系統未見子程序，但畫面持續顯示 Working 約 8 小時；這項系統診斷來自 Assistant，本票沒有自行重現。先前未返回的採證 cells 均已取消，未把等待時間當成功或安裝次數。後續提權呼叫若超過 5 分鐘未返回，停止乾等，按 Assistant 指示以 `herdr-task status` 寫明「需 Assistant 代跑：完整指令」，交由 Assistant 在外部執行並交回收據。

## 兩個 root 檔與窄版實際讀取範圍

05 原件 SHA `fd35ae8000dd95ad42f4709e3cefa6a69f0c4ab3a30e7c2b7e53ce5a6b959413`。不可讀的只有 `podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/` 下的 `notion-append-prefix.json`（inode 6492808）與 `notion-append-sync-state.json`（inode 6492822）；本票沒有讀到它們的內容，bytes SHA 未知，不以 metadata 冒充內容完整性證明。

按 11/17 Assistant 最新指示，先核真實 runtime 是否使用，未使用才在 proof 記為本次不擋；不 chown、不 sudo、不變更這兩檔。這是本票的最新有界授權，不修改 RUNBOOK 的通用規則或放寬真正必要輸入。

- 核對的是重建封包 manifest SHA `b482…5d2c` 對應的 470 筆實際檔案，不以浮動 release HEAD 代替。兩檔與 `podcast/data/notion-transcript-sync/` 均不在該清單，`verify_runtime` 逐檔 pin 驗證不會開它們。
- 每日 Drive 正常呼叫鏈為 `main → verify_runtime(target='drive') → tick → run_episode → recognize_audio → tools/transcribe.py → vendor/transcription/transcribe.py`；本地 job、audio、ASR、spool 與 status 在指定 Git tree 外 `state_root`。它只借用舊 worker 的驗證、RSS、ASR、雜湊與寫入狀態 helper，不呼叫 Notion 的 `run_job`／`resolve_page`／append 流程，也不掃 `data/notion-transcript-sync` 或舊 `data/postrecord-jobs`。
- #137 的 registry helper 在實際 caller 中只對 `episode-registry.json` 使用相容簽章處理；它不掃 Notion 同步目錄。standalone `formal-reader.py` 不遞迴掃該目錄，但 `collect` 會讀 brief 的 `required_inputs[].path`，也會跟隨 research／writing brief 內明列的其他 `path`。因此不能只以「沒有路徑字串」宣稱它永遠不會讀兩檔。
- 06 由 Assistant 沙箱外代跑後已讀回：正式 native identity、shared-context／before 契約通過；27 份 research／writing briefs 共 5,159 個具名路徑，對該目錄或兩個 root 檔的匹配為 0、brief 錯誤為 0。06 收據 SHA `167f5c8b34238758417088f62f8b512a08494aafcf226c1597c54da15fa69aef`，每份 brief 的 bytes／SHA 均保留在原件。
- **判定：兩檔不是本次窄版的必要輸入，不擋部署。** 依 11/17 Assistant 明示裁示，不 chown、不 sudo、不讀內容；只留原不可讀負件與 metadata，bytes SHA 仍未知。兩檔不屬於程式回退 write-set，不能因此省略其他 runtime／config／pins／units 的備份與正式驗證。未來若 brief 新增具名引用，仍會按真正必要來源驗證，並沒有全域忽略這個目錄。

## 09 真正式閉包負件與 10 有界分類修正

09 原件 SHA `4ccab9927d16f987fb2600436c98580d3c264b5a2d6c053dd45a940666d80ccf`。同一 checker 在真工作樹遇到存在的設定／狀態 JSON，就把它們加入依賴檔案；乾淨封包沒有這些現場資料。Assistant 於 11/17 明示批准：只在本票 `.tmp` gate 逐筆分類這十個 runtime-data，不放寬其他判斷。

| 精確路徑 | 本次分類原因／09 真實 consumer |
| --- | --- |
| `.podcast-local.json` | 主機專用設定；workspace-roots／正式 worker 讀取。另備份、合併片段與重 pin，不出貨為 source。 |
| `podcast/.cache/official/tpex_master.json` | EP64 rescue 讀取的市場主檔快取，屬現場資料。 |
| `podcast/.tmp/post-close/cowork-handoff-latest.json` | write-cowork-handoff-receipt 產生、handoff／health consumer 讀取的回執。 |
| `podcast/.tmp/post-close/latest.json` | 最近盤後工作回執，由 witness／handoff／lane health 讀取。 |
| `podcast/.tmp/weekly-scorecard/last-attempt.json` | post-close-trigger 讀取的週對帳執行狀態。 |
| `podcast/data/author-jobs/ep64/latest.json` | EP64 author 歷史工作回執，rescue-authority 讀取。 |
| `podcast/data/card-jobs/ep64/latest.json` | EP64 card 歷史工作回執，rescue 讀取。 |
| `podcast/data/industry-map/latest.json` | prepare-industry-map 的動態執行狀態。 |
| `podcast/data/notion-sync-state.json` | sync-transcript-to-notion 的既有狀態；本票不修改。 |
| `podcast/data/vm-runtime/postclose/latest.json` | run-temporary-vm-lane 產生的盤後執行回執。 |

原 09 腳本與原件不改。新檔 `.tmp/jp42/native-final-readonly-preflight-runtime-data.py` 保留原 checker bytes（SHA `e5411bf635157704246d4f242625f6ec3af3910d18e52ae22828141cb1cd3343`），只把這十個精確 `.json` 路徑從 source 出貨差異重新分類；實檔仍須存在、可讀且不得 symlink 逃逸，記當下 bytes／SHA／source edges。其他 unshipped、missing、unresolved、manifest drift、pins、locks 與 native verify-only 門均保留；不修改正式 `runtime-external-inputs.json` 或程式。

本機 regression exit 0：10a 原件保留；10b 進一步固定正式 before 的 465 筆 baseline，驗十個精確例外可分類，未知程式、提前出現的 target 程式、未知 JSON、missing、unresolved 全數拒絕，production commands 0。原件 `.tmp/jp42/receipts/10b-local-classification-baseline.json`；這不代正式 10 通過。10 其後由 Assistant 代跑，exit 0／`FINAL_READONLY_PREFLIGHT_PASS`，原件 SHA `5d9fd17c948829044eba433837c3254f9ec5d8b73421402ea35b4981ade046cc`。五 lane 全部 ok，receiver `VERIFIED_ONLY`；沒有 busy service、Podcast 程序、持有的兩把鎖或 production lock。

## Drive 真測失敗與 #139 呼叫鏈判定

11 原件 SHA `6c0c38b1bbd5c984e90324fa1d56da7a7235c79069cd797086ace05d2ee3710e`。正式身分仍為 jcv-dev／jcv-dev-joyce-20260605；只有一次 `google_drive.upload_file` 呼叫，07:02:56.812 送出、07:02:57.392 返回工具錯誤，結果保留為 `REQUESTED_UNCONFIRMED`。沒有重試、沒有 update、沒有分享操作或 model turn。`intent.json` 留在正式 `~/.cache/jp42/drive-write-probe-20261117/`，不刪、不改名重交。

可證的完整錯誤鏈是：正式本機檔案已建立 → `file_uri`（工具的檔案來源欄位）絕對路徑字串經 `mcpServer/tool/call` 送出 → `google_drive.upload_file` 回覆 `isError` → probe 記為 `DRIVE_WRITE_TOOL_ERROR:google_drive.upload_file` 並停止 → update／raw 核回未執行 → 12 重新列固定資料夾確認未留下測試檔。**本次 provider（上傳工具背後的服務）的完整錯誤正文與最底層原因未能取得**：本票 probe 沒有保存完整 provider 錯誤正文，只保存 SHA `2445481a049745d8e23b3d34ad1c4b41db9f75e59a399778781cb264e7ff98a2` 與 `file_uri` 片段。因此目前能證明「這條正式傳檔路徑失敗」，不能證明「絕對路徑一律不支援」、也不能把歷史錯誤正文冒稱本次原文；不為補錯誤而重跑寫入。

| 核對面 | #139 每日程式 | 11 真測 |
| --- | --- | --- |
| 本機檔案 | `state_root/spool/<name>`，寫實際 bytes，傳 `str(local.resolve())` | 正式 `.cache/jp42/drive-write-probe-20261117/jp42-drive-write-probe-20261117.txt`，絕對路徑字串 |
| 傳送介面 | `mcpServer/tool/call` → `server=codex_apps` → `google_drive.upload_file` | 完全相同 RPC／server／tool |
| 傳入欄位 | `file_uri`、`mime_type`、`file_name`、`parent_folder_id` | 相同欄位；檔名、spool 與測試內容不同 |
| 下層 transport | 窄包沿用正式基底 NativeDrive／readonly Apps client | 11 已重算相同兩檔 SHA，且同正式 cwd／PATH |
| 更新 | `google_drive.update_file`，傳同 ID 與絕對路徑 | 準備相同介面，但 create 已失敗，所以未執行 |

實查重建封包 `transcript-drive-adapter.py` 與 #139 source `44a02b28…` 完全相同，檔案 SHA `22d4aba9fed04d7502c4368fb4faf784601ae3abf7140beb5b1af4f967f0138c`；`put()` 第 70–96 行沒有另一條傳檔路徑。下層 `AppServer.rpc()` 只把參數序列化成 JSON 送進 app-server，沒有把檔案內容轉成服務端 file reference（服務可讀取的檔案物件）。完整 #139 與窄包基底的下層差異只有搜尋與 `apps_only` 啟動，`rpc()` AST（解析後的程式結構）相同，沒有漏裝一個已修好的 uploader。機械查核原件為 `.tmp/jp42/upload-path-analysis.json`，不執行正式命令。

**判定：#139 會使用此次未通過的同一條傳檔路徑，沒有已驗證可用的替代，所以不安裝、不啟 timer。** `run-postrecord-drive.py` 的 status 上傳失敗會留下錯誤，但仍可能往下做 ASR；因此不能先啟用，等每日工作自行撞錯。測試失敗發生於 runtime 換檔前，不需要程式回退，12 已獨立讀回固定資料夾沒有測試檔；11 原 intent 仍保留未知結果，不改寫歷史失敗。

### file_uri 的正確契約與處理選項

- 08 現場 schema 明示前端 `file_uri` 要傳本機絕對路徑；11 與 #139 都照這個型態。現有文件沒有支持把它改成 `file://`、`data:` 或自行拼 object；這些不能當修法。
- [OpenAI App-server 文件](https://developers.openai.com/codex/app-server/) 說明 `mcpServer/tool/call` 會呼叫 thread 的 MCP 工具，沒有說此 RPC 會完成本機檔案上傳轉換。Assistant 代抓原件 `docs-fetch-openai-appserver.json` exit 0，頁面沒有 `file_uri` 說明；這是文件涵蓋限制，不能推成所有未記載功能不存在。
- 另有 **11/11 開發機歷史負件** `docs/reviews/vm-wakeup-20261111/native-result.json`：相同直接呼叫曾回 `Expected type ['object'], got str`，當時判定缺少互動 agent 流程的檔案轉換；它支持此風險方向，不能代本次正式完整錯誤或正式成功驗證。那次互動寫入成功也不能代無模型正式排程成功。
- 可行且有官方依據的另一方向是 [Google Drive API 上傳文件](https://developers.google.com/workspace/drive/api/guides/manage-uploads)：送實際檔案 bytes 到 HTTP request body，或由 Python `MediaFileUpload` 讀檔送出；create 後以 PATCH 更新原 ID。這需要正式端已授權的 Drive API 憑證入口與權限，**目前未驗得，不能把 gcloud 登入視為已具 Drive 寫入權**。

下一步交 Assistant 轉本人決定是否另開傳檔窄修：先查是否有受支援、無模型的 Apps 檔案轉換入口；若沒有，選正式 Drive API bytes writer，或明示核准既有 launcher 的單次模型寫入與成本。這些都是新程式／授權範圍，本票不自行實作，不搬憑證、不安裝整包、不重試 11。修正後須重建封包、重新批准不同 manifest，並在同正式 host 完成 create→同 ID update→fresh raw SHA 讀回，才可接回部署；不能修改現有已封版包來湊操作卡 SHA。

### 未知寫入結果的唯讀對帳

12 由 Assistant 沙箱外代跑，本票讀回；原件 SHA `677a834005042b55e5a7c8a33e12f41a62a307b8b0b54b60781de92f24a4ea9f`。正式身分與 transport 指紋相同，固定 folder 完整列出六檔（`below_top_k_no_flags`，top_k 100）；相較 08，新增、缺少、改名均 0，同名測試檔 0，狀態 `PROBE_NOT_FOUND_BASELINE_LISTING_UNCHANGED`。所以這次對帳確認失敗寫入沒有在該資料夾留下檔案；範圍限於此次讀回時間與固定資料夾，不冒稱所有 Drive 位置或過去任一瞬間都不存在。沒有可報的測試 Drive ID 或遠端 raw SHA。

對帳沒有寫入、刪檔、分享或 model turn，也不改 intent。本機測試檔 49 bytes，SHA `49b372f3bd9dd6d49eafb26d2b391baa470d36cceea560e2b8390826010ac441`；這是本機內容，不能冒充 Drive 讀回。intent SHA `f66d581b5314e07309351b03d642e453145f307bfc604ad3622e8755ca97dc76`，前後不變，仍為 `REQUESTED_UNCONFIRMED`／`DRIVE_WRITE_TOOL_ERROR`，保留這份失敗歷史。

### 修正後重新部署的必要驗證

1. 先獲得新傳檔實作、正式端授權入口與新封包的明確批准。不能只把本機路徑換成另一種字串；若用 Drive API，必須由 SDK／HTTP 真正讀取並傳送原始 bytes，不把憑證搬到開發機或報告。
2. 在本機用修正後真正會走的 adapter 驗 create／同 ID update、重名與內容衝突、寫入結果未知後先對帳、錯誤不盲目重交；合成測試只驗程式分流，不代正式能力。
3. 在同一正式 host、相同授權與相同執行入口，用已批准的無秘密測試檔完成 create→fresh metadata／raw SHA→同 ID update→fresh metadata／raw SHA，留存原 ID、不改分享，保留完整且不含秘密的 provider 錯誤與每步收據。不能拿互動模型寫入成功代無模型 timer 能力。
4. 檢查修正後的封包閉包、逐檔 manifest 差異、離線測試與新 seal；保留本次封版包，不更改既有操作卡 SHA。重新讀正式 context／runtime／config／pins／units／locks／模型與 Drive 狀態後，依新批准操作卡做備份、窄版安裝、config 片段合併、全部有效 pins 與五 lane／receiver verify-only；任一步失敗按原卡回退，不重裝湊成功。
5. 最後才啟新 timer，驗 enabled／active／NextElapse 為 05:00 Asia/Taipei、Persistent=false，再等待第一個自然執行，驗正式音檔→large-v3→SRT 尾差→四件 Drive raw SHA／status。EP71／EP72 補件、週五 feed、Notion／本人採用各自驗，不由部署或這份停止報告代證。

## 尚未進入的安裝與驗收

本次正式 backup attempt 尚未建立，因此沒有本次備份路徑、備份成功或回退成功可宣稱。未上傳／stage runtime 封包，未停止 timers，未取 producer／receiver／worker lock，未換任何 runtime 檔、config、release、pin 或 unit；未 enable/start 新 timer，也未手動 `--tick`。沒有呼叫舊 v3／v4 controller、sudo、chown／chmod 或舊 attempt 恢復操作。唯一正式寫入嘗試是已授權的 11 Drive 測試，不是 runtime 安裝。

尚未證明：本次 provider 完整錯誤正文／精確底層原因、Drive create→同 ID update→raw SHA 完成、正式 470 筆重算、config 只多 `postrecord_drive`、所有有效 pins 同步、新 timer 的 enabled／active／NextElapse、第一次自然 05:00 交件、EP71／EP72 補件、開發端週五 feed、Notion／本人採用。07 模型資源、08 Drive 唯讀、10 五 lane／receiver verify-only 已完成，不能再列為未執行，也不能代真寫入或自然交件。

## Proof 與接續原件

- 同一份 recipe artifact：`139-137-proof-7ff1`；本次更新納入 10 正式通過、11 真測負件、#139 exact source／RPC 比對、官方文件界線與 12 成功對帳。歷史登入、權限、閉包負件均保留；停止報告的 Ready 不代表部署成功。
- 重建包：`.tmp/deploy-transcript-feed-20261114/package-new/`；隔離檢查：同層 `check-new/`。採證、分析與 proof 檔留在本票 `.tmp/jp42/`，不進 commit；設定內容、憑證與 Environment 全文沒有搬回或輸出。
- 01–12 已有收據，均不覆寫、不重跑；11 的 intent 與未知結果保留，12 只補獨立對帳結論，不再試上傳。
- 依 11/17 Assistant 最新指示，交付範圍改為「停止報告」，走原定一輪獨立唯讀 review 後送 Ready；Ready 不代表部署成功。需要程式／部署工具修正時仍依 brief 停下，不在本票擴修。
- proof v10 的手機 390×844、桌面 1280×800 截圖已由 Assistant 代跑，本票親自開圖核對，內容可讀、無水平截斷；手機三欄表格偏擠，本次改為逐項敘述。原圖保留為 `.tmp/jp42/phone-proof-assistant.png`、`desktop-proof-assistant.png`，在 proof 明示是 v10 的顯示檢查，不能代正式部署畫面。本票另以任務瀏覽器讀回 v11，親自檢查手機 390×844 與桌面 1280×800，均可讀、無水平截斷；截圖 `.tmp/jp42/phone-proof-v11.png`、`desktop-proof-v11.png`。

12 的歷史只讀命令（已成功，保留追溯；不要重跑或覆寫收據）：

```bash
python3 -B /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/run.py 12-drive-probe-readonly-reconcile remote /home/chenkuichen/.local/share/shepherdr/worktrees/jcv-podcast/task-42-139-137/.tmp/jp42/native-drive-probe-readonly-reconcile.py
```

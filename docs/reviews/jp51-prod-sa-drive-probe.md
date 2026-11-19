# JP-51 正式機服務帳號 Drive 唯讀探測

正式機目前不能用現有服務帳號直接上傳逐字稿，單改資料夾分享權限也不夠。本人現在不用改權限，只需選擇後續路線；本票沒有修上傳或變更正式設定。

服務帳號是 VM 附掛的程式身分，不是本人 Google 帳號。scope 是取用 API 的授權範圍；本輪實測屬 **C：沒有 Drive scope**。另外，Assistant 用本人帳號代查，回報目標在 My Drive（個人雲端硬碟），所以原目的地還有服務帳號不能擁有新檔的限制。兩個條件都未解，不能直接開上傳實作當成路線已通。

## 本輪直接證據

授權為 JP-51 brief／`TOOL-20261118-transcript-prod`。Assistant 代跑本票 `.tmp/jp51/probe.py`，以 stdin 傳入 `python3 -B -`；worker 只核回收據，沒有自行連正式機或重跑探測。

- 探測開始：2026-11-19 12:00:44（Asia/Taipei；原件為 `2026-11-19T04:00:44.562019+00:00`）。
- metadata server（VM 提供身分與授權資料的入口）核回 `jcv-dev`／`jcv-dev-joyce-20260605`。
- 執行者是 `chenkuichen`，uid／euid 均為 1001，非 root。
- 附掛服務帳號：`226661152097-compute@developer.gserviceaccount.com`。
- 目標資料夾：`1ltyzc0kflbXpT1b-7QyjGjf63-IfLfUQ`，與既有 `TranscriptDrive` 的固定目的地相同。

| 讀取請求 | HTTP 狀態 | 收據結果 |
| --- | --- | --- |
| metadata：instance/name | 200 | `jcv-dev` |
| metadata：project/project-id | 200 | `jcv-dev-joyce-20260605` |
| metadata：服務帳號 email | 200 | 上述附掛服務帳號 |
| metadata：scopes | 200 | 只有 `https://www.googleapis.com/auth/cloud-platform`，沒有 Drive scope |
| metadata：access token | 200 | `token_acquired=true`；token 只在記憶體使用，原件不含其值 |
| Drive：`files/{folder_id}`，含 `supportsAllDrives=true` 與指定 fields | 403 | `Request had insufficient authentication scopes.` |
| Drive：資料夾 children list，含兩個 shared-drive 相容參數、`pageSize=5` | 403 | `Request had insufficient authentication scopes.` |
| Drive：`drives/{driveId}` | 未呼叫 | folder metadata 被拒絕，未取得 `driveId`，所以沒有可查的 ID |

兩個 Drive 錯誤都保留 `status=PERMISSION_DENIED`、`reason=ACCESS_TOKEN_SCOPE_INSUFFICIENT`；內層 `errors[].reason=insufficientPermissions`、訊息為 `Insufficient Permission`。`cloud-platform` 不能在這次請求中代替 Drive scope，這是當前 token 的真實 403 結果。

收據記錄 `completed=true`、`drive_writes=0`、`retries=0`，共七個 GET。`completed` 只表示探測步驟走完，並不表示 Drive 可讀或可寫。11/18 的 SSH 認證失敗沒有執行正式探測；11/19 恢復登入後才取得這份收據。

本次服務帳號沒有讀到資料夾 metadata，因此 `driveId`、owners、`canAddChildren` 等欄位仍未知。**403 不能判定資料夾沒分享、資料夾不存在，或它屬於 My Drive。**

## 為什麼只共用資料夾仍不夠

Assistant 在 2026-11-19 本對話另回報：以本人帳號唯讀查得資料夾名為 `transcript-correction-20261107`，擁有者為個人 Gmail，位於 My Drive，並非 shared drive（由組織共同擁有內容的共用雲端硬碟）。這是 Assistant 的另一個身分代查結果，不是上述服務帳號探測讀到的資料；本票未收到那次查詢的原始 metadata JSON，也未自行重查。

Google 官方文件明載：

> Service accounts don't have storage quota and can't own any files.

因此，將 My Drive 資料夾分享給服務帳號，並不會替服務帳號增加儲存空間，也不會讓它建立的新檔自動由資料夾擁有者持有。Google 列出的路線是上傳到 shared drive，或用 OAuth 2.0（代表使用者取得授權）以上傳者本人身分操作。[Google Drive 儲存限制](https://developers.google.com/workspace/drive/api/guides/handle-errors#storageQuotaExceeded)

官方頁由 Assistant 本輪以 Moli 代抓，HTTP 200；worker 已在原件找到上述句子。這是 API 限制的文件依據，不是本輪出現 `storageQuotaExceeded` 的證據；本輪真正收到的錯誤只有授權範圍不足。依代查結果與官方限制推論，**保持現有 scope 與 My Drive 目的地的服務帳號直傳不可行**；不能說服務帳號在所有配置下永遠不可行。

## 後續路線與本人要做的事

| 路線 | 成立條件與限制 | 本人要做什麼，只一件事 |
| --- | --- | --- |
| 本人帳號的 claude.ai Drive 連接器上傳，再由 Claude app 校對 | Assistant 指定的候選流程，改由使用者身分擁有新檔；仍需確認該端連接器確實能上傳並可存取此資料夾。本票未呼叫或驗證，不能宣稱正式機自動上傳已接通 | 選擇是否採用這條候選流程 |
| 保留正式機服務帳號直傳，但改用 shared drive | 依 brief，須另案批准停 VM、調整 access scope 再啟動，並準備 shared drive／成員寫入權限；正式服務會暫停。只有兩層條件都滿足後，才另票驗收與實作，不能只補分享 | 裁示是否接受停機與權限變更，另開工作 |

現況屬 C，不是 A。B 的資料夾歸屬限制另由 Assistant 的代查結果補充；只處理 scope 仍不能保證原資料夾可建立新檔。本票不執行任何一條替代路線，也不要求本人再次登入。

## 驗證、原件與範圍

只有此報告進 commit；收據與 proof 留在本票 `.tmp/jp51/` 及 Herdr artifact。沒有改產品程式、runtime manifest、unit／timer／state／lock、IAM／VM 設定、Drive／Notion、分享或密鑰。

| 原件 | SHA256 |
| --- | --- |
| `.tmp/jp51/receipt.json` | `f8dea019b365c53a2c010ef604f80b82ad3e272b8a5818c050bfd22f013397e8` |
| `.tmp/jp51/probe.py` | `5cc3d8e1e5534c3949a912c48ba324df1c059b17ac342b8fadcf32c92d77011d` |
| `.tmp/jp51/google-drive-errors.json` | `91c4a000b43d43191f23857c1cb6b6bff79e109ce143753556593d6c475c37b8` |

腳本離線防護檢查七項通過，涵蓋 root／錯機／錯專案拒絕、403 原文保存、無重試、條件式 shared-drive 讀取與 token 不輸出；它們是合成回覆，不能代替正式權限證據。文件變更依 repo 的 syntax-only 檢查，另核收據欄位、JSON／秘密樣式與 `git diff --check`；實際輸出、指定一輪獨立審查及 viewer 檢查見本票 proof。未執行會寫集目錄的完整 `npm test`。

共用頁為 revision 139／state SHA `bf7e7fffc494317493b09fc732270e21fac74889465cb899cdafd282db0daaba`。本輪 shared-context check 因沙箱鎖檔唯讀 exit 3，依 brief 沿用 Assistant 2026-11-17 PASS，沒有把它寫成本輪 PASS。

## 尚未證明

- 正式機服務帳號對目標資料夾的實際分享權限、`canAddChildren`、`driveId`；目前被 scope 提前擋住。
- Assistant 本人帳號代查的原始 metadata JSON；報告保留其回報來源，未冒充 worker 自行查得。
- 任何真實新檔建立、同 ID 更新或檔案內容核回；本票完全沒有 Drive 寫入。
- 本人帳號 claude.ai 連接器的實際上傳能力、替代流程接線與 Claude app 校對結果。
- VM scope／共用雲端硬碟配置變更、新版部署與自然日逐字稿自動完成。

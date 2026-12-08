# Drive API 上傳器與授權設定

JP-21。上傳改成程式直接呼叫 Google Drive v3 REST API，用正式環境自己的 OAuth 授權，整條路不碰任何模型、不吃 ChatGPT 額度。
程式在 `podcast/tools/lib/drive_api_uploader.py`，只用 Python 標準函式庫。
**JP-22 已把 mirror 的上傳換成這支上傳器（結果對應見 `deploy/blocked-data-mirror.md`）；feed 尚未接上。**
授權由 HA 帶本人做（HA 12/8 補規格）；本文件寫明程式讀什麼、為什麼要這個 scope，以及取得授權時的參考與易踩點。

## 授權檔（HA 規格）

| 項目 | 值 |
| --- | --- |
| 預設路徑 | `~/.config/jcv/podcast-drive/oauth.json`；可用 `--credentials <路徑>` 覆蓋 |
| 檔案權限 | `0600`，擁有者＝跑上傳器的使用者 |
| 資料夾權限 | `0700`，擁有者同上 |
| 內容 | `{"client_id","client_secret","refresh_token","token_uri","scope"}` |
| `scope` | 完整的 `https://www.googleapis.com/auth/drive` |
| `token_uri` | `https://oauth2.googleapis.com/token` |

程式怎麼用它：
- 先檢查再讀：路徑在 repo 裡、是 symlink、不是一般檔、檔案不是 0600、資料夾不是 0700、擁有者不對、缺任一欄位、`scope` 不含完整 drive、`token_uri` 不是 Google 的端點，一律拒絕，而且**在送出任何網路請求前**就停（收據 `write_state=NOT_WRITTEN`，exit 2）。
- 用 `refresh_token` 向 `token_uri` 換 access token；回應的 scope 若沒有完整 drive（例如只有 `drive.file`）也拒絕（`TOKEN_SCOPE_MISSING`）。
- access token 只在記憶體裡（約 1 小時效期，快到期自己再換），不寫檔、不印、不進收據。
- 不印、不記錄任何 token、client secret 或檔案內容；錯誤訊息只帶 Google 回的錯誤代碼（例如 `invalid_grant`）。

## 為什麼是完整 `drive`，不是 `drive.file`

| scope | 能不能用 | 理由 |
| --- | --- | --- |
| `drive.file` | **不能** | 只看得到「這個 OAuth 用戶端自己建的、或使用者用 Picker 開給它的」檔案（Google Drive API scope 文件原文：*Create new Drive files, or modify existing files, that you open with an app or that the user shares with an app while using the Google Picker API or the app's file picker*）。`allowed_root`（`1VyvBe_EbxINykSCosZ7PgX8FB5_FJgyE`）和底下的資料夾、舊檔都是 **ChatGPT 的 Drive 連接器**建的，屬於另一個 app。用 drive.file 時讀 allowed_root 會找不到；就算能寫，列舉也只回本程式自己建的檔，舊檔「看不到」，等於**列舉不完整卻看起來正常**，會在舊檔旁另建同名檔，違反「同名先核 SHA、不另建同名檔」的契約。 |
| `drive.readonly` + `drive.file` | 不採用 | 讀得到舊檔，但能否在別的 app 建的資料夾裡新增檔案，官方文件沒寫清楚，要真機試；也還是兩個 scope。 |
| `drive` | **採用** | 能完整列舉 allowed_root 底下既有的資料夾與檔案、下載原 bytes 核 SHA、在既有資料夾下新增。這是 Google 分類的 restricted scope（權限大），所以由程式自我限縮。 |

程式的自我限縮（測試涵蓋）：
- 只在 manifest 的 `allowed_root` 底下工作；逐層沿上一步核實的唯一 parent ID，不做名稱全域搜尋。
- 程式裡沒有 update、PATCH、DELETE、覆寫、移動、改名；只有列舉／讀 metadata／下載，以及建資料夾／新增檔案。
- 只要求 Drive 這一個權限，不要 email、profile 或其他 Google 服務。

## 取得授權時的參考（HA 帶做用）

- **Google Cloud**：用正式環境自己的 GCP 專案（以共用頁為準），只啟用 Google Drive API；OAuth 用戶端類型選「電腦版應用程式（Desktop app）」；資料存取只加 `https://www.googleapis.com/auth/drive`。
- **易踩點：7 天失效**。同意畫面是「外部」且發布狀態還在「測試中」時，Google 發的 refresh token 7 天就失效（Google OAuth 文件寫明），正式排程會在第 8 天斷。要改成「正式版（In production）」；未送審時同意畫面會出現「Google 尚未驗證這個應用程式」，從「進階」繼續即可。Workspace 帳號用「內部」則沒有這個問題。
- **登入帳號**：要用 ChatGPT Drive 連接器現在連的那個帳號（allowed_root 的擁有者），否則看不到那個資料夾。
- **其他失效原因**：本人在 <https://myaccount.google.com/permissions> 撤銷；6 個月沒用；同一帳號對同一用戶端發超過 100 個 refresh token 時最舊的會被作廢（不要反覆重新授權）。
- **可選的取得工具**：上傳器附 `authorize` 子命令（本機回呼 127.0.0.1＋PKCE，只要求 drive scope，`access_type=offline`、`prompt=consent`），直接寫出上面規格的檔案：
  ```bash
  python3 podcast/tools/lib/drive_api_uploader.py authorize --client-secrets <下載的 Desktop app 用戶端 JSON>
  ```
  預設寫到 `~/.config/jcv/podcast-drive/oauth.json`，資料夾不存在就建成 0700、檔案建成 0600；檔案已存在或路徑在 repo 裡就拒絕，不覆蓋；不印任何 token 或 secret。
  機器沒有瀏覽器時加 `--no-browser --port 8765`，另一台用 `ssh -L 8765:127.0.0.1:8765 <host>` 轉發後，在有瀏覽器那台打開它印出的網址。
  用完後下載的用戶端 JSON 刪掉或移出 repo。

## 上傳器怎麼跑（mirror 每槽自動執行；不要手動對正式資料夾跑）

```bash
python3 podcast/tools/lib/drive_api_uploader.py upload --manifest <batch>/manifest.json --receipt <batch>/upload-receipt.json
```

manifest 就是 mirror 現在產生的格式：`{"allowed_root": "...", "files": [{relative_path, local_path, bytes, sha256, mime}], "receipt": "..."}`。
`--receipt` 省略時用 manifest 的 `receipt`；兩者都給又不同就停。

| exit | 收據 `status` / `write_state` | 意思 | 下一步 |
| --- | --- | --- | --- |
| 0 | `DONE` | 每個檔都核過 parent、MIME、大小、原 bytes SHA | 收據與現行格式相同：`{"status":"DONE","files":[{relative_path,file_id,parent_id,bytes,sha256,readback_sha256,operation,mime_type}]}`（`mime_type` 是 brief r2 起現行 mirror 驗收要求的欄位） |
| 2 | `STOPPED` / `NOT_WRITTEN` | 確定這次沒在 Drive 建任何東西（含授權檔、manifest、本機 bytes、被 Google 明確拒絕的寫入） | 修正原因後可重跑 |
| 3 | `STOPPED` / `CONFIRMED_PARTIAL` | 建了東西，全列在 `created`（含 ID），沒有結果不明的寫入 | 先唯讀核回，不盲目重送 |
| 3 | `STOPPED` / `UNKNOWN` | 有一次寫入結果不明（上傳中途斷線、5xx），寫在 `unknown_write` | 先唯讀核回該父層同名檔，不盲目重送 |

- 收據已存在就直接拒絕（exit 2），不覆蓋舊收據；收據以 link 原子寫入。
- 讀取（列舉／metadata／下載）遇到 429／5xx／斷線有限次重試；寫入一律只送一次。
- 上傳用 resumable：開 session 不會建檔，只有送 bytes 那一步會建檔；所以開 session 失敗算 `NOT_WRITTEN`，送 bytes 時斷線算 `UNKNOWN`。
- 同名檔：下載原 bytes 核 SHA；相同沿用舊 ID（`REUSED`）；不同另開 `<stem>-sha256-<完整sha><suffix>`（例：`T86.meta.json` → `T86.meta-sha256-<sha>.json`，與 `report-mirror-drive-readback.py` 採認的命名相同）；版本檔已同 SHA 就沿用，版本檔是別的 bytes 就停。
- MIME 由副檔名決定，與 mirror `mime_for` 相同：JSON=`application/json`、PDF=`application/pdf`、其他=`text/plain`；manifest 的 `mime` 不符就停；沿用的舊檔 MIME 不符也不算 DONE。

## 測試

```bash
python3 -m unittest discover -s podcast/tests -p 'test_drive_api_uploader.py' -v
```

測試只連本機假 Drive 伺服器（`127.0.0.1` 隨機 port），不連 Google、不讀任何真憑證。
程式只接受 Google 正式端點；端點覆寫只允許 `http://127.0.0.1`／`localhost`。

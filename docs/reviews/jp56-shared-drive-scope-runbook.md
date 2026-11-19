# JP-56 正式機逐字稿直傳共用雲端硬碟：準備頁

照這頁做完，正式機的服務帳號才有權限把逐字稿寫進共用雲端硬碟。但逐字稿要每天自動送到，還差兩件程式工作：上傳程式改成用服務帳號，以及在正式機裝上逐字稿 timer。停機改權限只是第一步，做完的隔天早上逐字稿還不會自己出現。

本人現在要動手的只有第一段：用 cctech-support.com 公司帳號建一個共用雲端硬碟、加兩個成員、建一個新資料夾，再把資料夾 ID 交給 Assistant，大約 10 分鐘。第二段停機由 OPS 代跑，跑之前 Assistant 會先用選項卡請本人核准。本票只寫準備文件，沒有停機，沒有改 scope、IAM 或分享，也沒有寫 Drive。

名詞先講清楚：

- **服務帳號**：VM 自己的程式身分，不是人的 Google 帳號。這裡指 `226661152097-compute@developer.gserviceaccount.com`。
- **access scope**：VM 層級的授權範圍，決定這台機器上的程式可以叫哪些 Google API。現在只有 `cloud-platform`，沒有 Drive，所以 JP-51 呼叫 Drive 直接被擋（403）。
- **共用雲端硬碟（shared drive）**：檔案歸組織所有，不歸個人。服務帳號沒有自己的儲存空間，也不能擁有 My Drive 裡的新檔，所以只能寫進共用雲端硬碟（JP-51 已引官方文件）。

## 一、本人要親手做的事

### 1. 確認用哪個帳號建

要用 **cctech-support.com 的公司帳號**來建，不能用個人 Gmail。官方說明是：

> Shared drives are only available for work or school accounts
>
> You can create shared drives only if your edition supports them and your administrator allows you to create them.

（[Create a shared drive](https://support.google.com/a/users/answer/9310249)）

逐字稿資料夾現在的擁有者是個人 Gmail，那是個人帳號，所以建不了。官方另寫明，Business 和 Enterprise 版預設所有人都能建（[Set up shared drives](https://support.google.com/a/answer/7337469)）。cctech-support.com 是哪個版本，本票沒有查。

### 2. 建共用雲端硬碟

1. 用公司帳號開 <https://drive.google.com>。
2. 點左側的「共用雲端硬碟」（Shared drives）。**如果左側沒有這一項**，代表這個版本不支援，或管理員關掉了建立權限。這時停下來，找 Workspace 管理員處理。
3. 點左上的「新增」（New），名稱建議「韭菜之聲-逐字稿」，再點「建立」。

### 3. 讓組織外的人可以加入

服務帳號和個人 Gmail 對 cctech-support.com 來說，都是「組織外」的身分。官方規定，管理員必須打開「Allow users outside *your organization* to access files in shared drives」，這兩個身分才加得進來。這個選項沒開的話，連共用雲端硬碟的管理員也不能加外部成員（[Manage shared drives as an admin](https://support.google.com/a/answer/7662202)）。

- 加成員時如果被擋，請 Workspace 管理員到 Admin console → Apps → Google Workspace → Drive and Docs → Sharing settings，打開上面那個選項。
- 共用雲端硬碟自己的設定裡，也要允許組織外的人存取。

### 4. 把服務帳號加成「內容管理員」

內容管理員（Content manager）可以上傳、編輯、移動和刪除檔案，但不能管成員。程式要建新檔，也要更新 `transcript-status.json`，這個角色剛好夠用。

1. 進入剛建好的共用雲端硬碟，點上方的「管理成員」（Manage members）。
2. 貼上 `226661152097-compute@developer.gserviceaccount.com`。
3. 角色選「內容管理員」。官方說明新成員的預設角色就是它（[Add members](https://support.google.com/a/users/answer/9310249#shared_drive_create)）。
4. 取消勾選「通知使用者」，因為服務帳號不收信。
5. 點「傳送」。

### 5. 把個人 Gmail 加成成員

個人 Gmail 要加進來，才看得到新的逐字稿。如果 Claude app 是用這個帳號讀 Drive，也一定要加。

1. 同樣在「管理成員」裡貼上個人 Gmail，先選「內容管理員」。
2. 官方有一句：「Google Workspace 版本不含共用雲端硬碟的人，只能加成檢視者」。這句有沒有包括個人 Gmail，官方頁沒寫清楚。如果介面只讓你選「檢視者」，照樣可以看逐字稿，只是不能在裡面編輯。請把實際選到的角色告訴 Assistant。

### 6. 逐字稿資料夾：建議新建，不搬舊的

| | 搬舊資料夾進去 | 在共用雲端硬碟裡新建（建議） |
| --- | --- | --- |
| 需要的權限 | 要有共用雲端硬碟的「管理員」權限才能把 My Drive 資料夾搬進去 | 內容管理員以上就能建 |
| 會不會失敗 | 官方寫明「items owned by another organization」搬不動。不能搬的項目達 25 個或 10% 以上，整個搬移會被拒；比例沒那麼高時，搬不動的檔會留在原擁有者的 My Drive，共用雲端硬碟裡只剩捷徑（[Move content to shared drives](https://support.google.com/a/answer/7374057)）。舊資料夾的擁有者是個人 Gmail，不屬於 cctech-support.com，所以**推論**很可能被拒或只搬一半，本票沒有實測 | 不會遇到擁有者問題 |
| 檔案 ID | 搬成功的話，ID 照理不變；但本輪沒找到官方明文，所以列在「尚未證明」 | 新資料夾一定是新 ID |
| 程式要改 | 上傳方式本來就要換（見下），所以改程式省不掉 | 多換一個資料夾常數 |

建議新建，原因有二。第一，搬移可能只搬一半，留下一堆捷徑，很難收拾。第二，上傳程式本來就要換成服務帳號，順便換資料夾 ID 不多花工夫。舊資料夾 `1ltyzc0kflbXpT1b-7QyjGjf63-IfLfUQ` 保留不刪，EP71／72 的舊檔照樣讀得到。

新建步驟：

1. 在共用雲端硬碟裡點「新增」→「資料夾」，名稱建議 `transcripts`。
2. 打開資料夾，網址列裡 `folders/` 後面那一串就是資料夾 ID。把 ID 交給 Assistant。

**程式端之後要改的地方**（本票只列出來，不改）：

1. [`podcast/tools/lib/transcript-drive-adapter.py`](../../podcast/tools/lib/transcript-drive-adapter.py)：
   - 把 `CACHE_FOLDER` 換成新 ID。
   - `put()` 現在是透過 `codex app-server` 呼叫 `codex_apps` 的 `google_drive.upload_file`／`update_file`，這是 connector（代表某個人帳號），不是服務帳號。JP-44 已查明這條路送的是路徑字串，所以會失敗。要改成：用 metadata server 拿服務帳號 token，直接呼叫 Drive API（multipart 建檔、同 ID 更新），而且每個請求都帶 `supportsAllDrives=true`。
   - `listing()`／`metadata()`／`raw()` 現在走 `NativeDrive`（同一個 connector 身分）。建議一起換成服務帳號，列檔時加 `includeItemsFromAllDrives=true` 和 `corpora=drive`，免得讀和寫用到兩種身分。
2. [`deploy/postrecord-drive.example.json`](../../deploy/postrecord-drive.example.json) 的 `cache_folder_id`。
3. [`podcast/tools/run-temporary-vm-lane.test.mjs`](../../podcast/tools/run-temporary-vm-lane.test.mjs) 第 140 行的資料夾 ID 斷言。
4. 文件：[`docs/runbooks/podcast-transcript-drive.md`](../runbooks/podcast-transcript-drive.md) 第 19、40 行，以及 [`deploy/transcript-feed-20261114/RUNBOOK.md`](../../deploy/transcript-feed-20261114/RUNBOOK.md) 第 72 行。
5. 正式機部署時，`.podcast-local.json` 的 `postrecord_drive.cache_folder_id` 要填新 ID。正式機現在還沒有這個區塊。
6. repo 裡找不到 Claude app 端寫死舊資料夾的地方。如果 app 的專案說明寫了舊資料夾，要另外改，本票沒有查 app 端。

## 二、正式機停機改 access scope（OPS 外層代跑，本票不跑）

### 現況（2026-11-19 唯讀實查）

| 項目 | 實查結果 | 依據 |
| --- | --- | --- |
| 狀態 | `RUNNING`，機型 e2-custom-8-16384 | `instances describe` |
| 服務帳號／scope | `226661152097-compute@…`，只有 `https://www.googleapis.com/auth/cloud-platform` | 同上 |
| 外部 IP | `34.80.207.76`，是保留的固定 IP `jcv-dev-ip`（`status: IN_USE`，掛在 jcv-dev 上）。**停機不會換 IP** | `addresses list`。官方說明只有臨時 IP 會在停機時釋放：「an ephemeral IP address is released if you stop or delete the resource」（[Static external IP](https://cloud.google.com/compute/docs/ip-addresses/configure-static-external-ip-address)） |
| linger | `/var/lib/systemd/linger/chenkuichen` 存在，代表沒人登入，使用者的 timer 也會在開機後自動起來，**不用另外設定** | ssh `ls` |
| 開機會自動起的服務 | 系統層有 `nginx`、`pm2-chenkuichen`（會帶起 `agent-bridge`、`jcv-api`、`jcv-deploy-webhook` 三支；`~/.pm2/dump.pm2` 存檔時間 10/22，名單和現在跑的一致）、`invest-class-presenter-sync`、`pen-game`、`stock-game-929`、`stock-game-929-v2`，以及 46 個系統 timer。使用者層有 6 個 podcast timer | `list-unit-files --state=enabled`、`pm2 ls` |
| 上次開機耗時 | 1 分 48 秒（kernel 1.5 秒＋userspace 1 分 46 秒） | `systemd-analyze` |
| 逐字稿 timer | 正式機**沒有** `jcv-podcast-transcript-drive.*`，`jcv-podcast-postrecord.timer` 是 `disabled` | `systemctl --user list-unit-files` |

原始輸出放在本票 `.tmp/jp56/`（不 commit）。

### scope 選 `drive`，不選 `drive.file`

- `drive.file` 的官方定義是：只能動「app 自己建的檔，或使用者用 Picker 選給 app 的檔」（[Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)）。服務帳號旁邊沒有人會去按 Picker，本人在網頁上建的資料夾也不是它建的。官方沒有寫明 `drive.file` 能不能把檔案放進這種資料夾。
- 現有程式每次上傳前，會先把整個資料夾列一遍，用同名檔對帳（`put()` 裡的 `find()`），所以要看得到不是自己建的檔。
- 改 scope 一次就要停機一次。拿 `drive.file` 去賭，賭輸了得再停一次。
- `drive` 字面上是「全部雲端硬碟」，但服務帳號自己的雲端硬碟是空的，也沒有儲存空間。它實際碰得到的，只有別人分享給它的地方，也就是這個共用雲端硬碟。**真正的邊界是共用雲端硬碟的成員名單，不是 scope。**
- 風險要講清楚：scope 是整台 VM 共用的。正式機上任何能拿到 metadata token 的程式或登入的人，都能寫這個共用雲端硬碟。所以不要把服務帳號加進別的雲端硬碟或資料夾。
- `cloud-platform` 一定要留著。官方說 `--scopes` 要傳逗號分隔的完整清單（[Change the attached service account](https://cloud.google.com/compute/docs/instances/change-service-account)），只寫 Drive 的話會把 `cloud-platform` 拿掉。
- 另一個推論，沒有查到官方明文：受限 scope 的 OAuth 驗證是給「請使用者按同意」的 app 用的，VM 服務帳號不走同意畫面，應該不用送驗證。

### 停機窗建議

正式機排程逐條實查的結果（全部換算成台北時間）：

- **P3 podcast（使用者層）**
  - 週四 20:00 錄前預檢、週四 18:30 postclose。
  - 週五 09:30／12:30 預檢；週五 13:35–20:55 每 5 分鐘一次 drive-receive；週五 15:30–18:00 postclose；週五 16:10–18:25 表態預告。
  - 週六 00:05–01:35 mainline-deadline。
  - 週二、週三也有同類時段。
  - `jcv-podcast-release.timer` 不看日曆，每 5 分鐘跑一次。
- **P1 持倉看板與資料（系統層）**
  - 平日：15:10–22:40 有好幾支（22:00 籌碼／收盤收集、22:30 籌碼檢核、21:30 日報確認、21:00 融資預熱）。
  - 每天：00:05／00:15 IMAP 帳本、02:00 主機健康、03:00 每日快照、03:30 持倉價格索引、04:30 benchmark、06:00 估值計算與 FinMind 健康。
  - 平日 07:30 除權息預告、08:30 晨報。
  - 週六 10:00 IMAP。
  - IMAP 監看每 10 分鐘一次。
- **產業地圖 watchdog／publisher**：正式機的使用者 timer、系統 timer 和 crontab 都查不到這兩個名字。開發機上也只查到 IMAP 相關的排程。在正式機上看不到排程，所以無法避開，列在「尚未證明」。
- **drive-feed、逐字稿、postrecord**：正式機沒裝（見上表）。

建議兩個窗口：

1. **週四 23:10–23:50（首選）**：P1 晚上那一批在 22:40 前就排完了，下一支是 00:05 的 IMAP 帳本；隔天週五的錄音日排程從 09:30 才開始。今天正好是週四，本人如果今晚核准，最快今晚就能做。
2. **週六 07:00–09:30（備案）**：06:00 那一批跑完以後，到 10:00 IMAP 之前都沒有排程。

停機期間錯過的 `Persistent=yes` timer，例如每 10 分鐘的 IMAP 監看，開機後會各補跑一次。這是正常現象，只是監看，沒有影響。**週五整天和週六凌晨不要停**，那是錄音日和收尾時段。

### 預估停機時間：服務中斷約 5 分鐘，最差約 8 分鐘

| 步驟 | 依據 | 耗時 |
| --- | --- | --- |
| stop | 同區 jcv-staging 在 11/12 停機兩次，分別花了 26 秒和 2 分 15 秒 | 0.5–2.5 分 |
| set-service-account | 只改 VM 設定，不碰磁碟；本輪沒有實測 | 估約 10 秒 |
| start（API 動作） | 同區 jcv-ci-1 開機 13 次，每次 7–9 秒 | 約 10 秒 |
| 開機到服務起來 | 正式機上次開機 1 分 48 秒 | 約 2 分 |
| pm2／nginx 回穩與驗證 | 本輪沒有實測 | 1–3 分 |

窗口留 40 分鐘，是為了驗證和萬一要回退。上面兩台測試機的機型不同，這些數字只是參考，不代表正式機一定這麼快。

### 確切指令（每次一個，照順序）

**開始前的唯讀檢查**：先確認沒有正在跑的 jcv 服務。如果有，就等它跑完，不要直接停。

```bash
gcloud compute ssh chenkuichen@jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --command='systemctl list-units "jcv-*" --type=service --state=active,activating --no-pager'
gcloud compute ssh chenkuichen@jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --command='systemctl --user list-units "jcv-*" --type=service --state=active,activating --no-pager'
gcloud compute instances describe jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --format='json(serviceAccounts,status,scheduling)'
```

最後一條的輸出要存成「改前」收據。

**下面四步會改變正式機狀態，一定要本人核准後才跑。**

```bash
# 1. 停機（會中斷正式服務）
gcloud compute instances stop jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b

# 2. 確認已停：輸出必須是 TERMINATED
gcloud compute instances describe jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --format='value(status)'

# 3. 同一個服務帳號，保留 cloud-platform，加上 drive
gcloud compute instances set-service-account jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --service-account=226661152097-compute@developer.gserviceaccount.com --scopes=https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/drive

# 4. 開機
gcloud compute instances start jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b
```

**開機後驗證**（全部唯讀，每一條都要過）：

```bash
# a. RUNNING、IP 仍是 34.80.207.76、scopes 有兩條
gcloud compute instances describe jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --format='json(status,serviceAccounts,networkInterfaces[].accessConfigs[].natIP)'
# b. VM 內部看到的 scope 也有 drive
gcloud compute ssh chenkuichen@jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --command='curl -s -H "Metadata-Flavor: Google" http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/scopes'
# c. 沒有起不來的服務
gcloud compute ssh chenkuichen@jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --command='systemctl --failed --no-pager'
# d. pm2 三支都是 online
gcloud compute ssh chenkuichen@jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --command='bash -lc "pm2 ls --no-color"'
# e. nginx 是 active
gcloud compute ssh chenkuichen@jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --command='systemctl is-active nginx'
# f. 6 個 podcast timer 都在，NEXT 有值
gcloud compute ssh chenkuichen@jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --command='systemctl --user list-timers --all --no-pager'
```

scope 改變算環境變更。照共用頁規則，由做這次變更的 OPS 跑 native receipt refresh，再跑 `shared-context.py check`。

### 回退

- **scope 設錯**（例如漏了 `cloud-platform`）：照同樣步驟停機，把第 3 步換成下面這條（就是原狀），然後再開機、跑驗證。

  ```bash
  gcloud compute instances set-service-account jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --service-account=226661152097-compute@developer.gserviceaccount.com --scopes=https://www.googleapis.com/auth/cloud-platform
  ```

- **開不起來，或服務起不來**：`set-service-account` 不碰磁碟，也不碰 IP，所以第一步是看開機紀錄（唯讀）：

  ```bash
  gcloud compute instances get-serial-port-output jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b
  ```

  如果是 scope 引起的，就照上一點改回原狀。如果是個別服務的問題，照該服務原本的回退流程處理，不在這裡臨時修。
- **共用雲端硬碟那邊**：本人在「管理成員」裡把服務帳號移除，它就立刻失去寫入權限，不用停機。

## 三、改完後驗收

### 1. 服務帳號寫一份測試檔，再讀回來

草稿是 `.tmp/jp56/write-probe.py`（SHA256 `d8b5a92538b7fc0eac5a5463869cf1c7b15dd65327409d7a00b328f2ac14db40`，只做過語法檢查，**沒有執行**，也不 commit）。它沿用 JP-51 探測的規矩：

- root、錯的主機、錯的專案、錯的服務帳號一律拒絕。
- token 只放在記憶體。
- 每個請求只送一次，不重試，最後只印一份 JSON 收據。

核准後由 OPS 在正式機以 `chenkuichen` 身分跑：

```bash
gcloud compute ssh chenkuichen@jcv-dev --account=joyce.lee@cctech-support.com --project=jcv-dev-joyce-20260605 --zone=asia-east1-b --command='FOLDER_ID=<新資料夾 ID> python3 -B -' < .tmp/jp56/write-probe.py
```

它會依序做這些事，任何一步不對就停下，不往下寫：

1. 確認 VM 的 scope 裡有 `drive`。
2. 讀資料夾資訊，`driveId` 必須有值（代表真的在共用雲端硬碟裡），`canAddChildren` 必須是 true（代表可以放檔）。
3. 確認資料夾裡沒有同名檔。
4. 建一份無秘密的小檔 `jp56-write-probe-<UTC>.txt`。
5. 用同一個 ID 讀回資訊和內容，比對名稱、上層資料夾、`driveId` 和 SHA256。

**通過的條件**：exit 0、`readback_ok: true`、`drive_writes: 1`。

**清理**：預設保留測試檔和它的 ID，照 JP-42 的慣例，留著當證據。要清的話加上 `TRASH_AFTER=1`，它會把同一個 ID 丟進這個共用雲端硬碟的垃圾桶，30 天後自動永久刪除（內容管理員有權丟垃圾桶）。本人也可以直接在網頁上刪。

### 2. 隔天自然到件的檢查點

先講清楚：**只改 scope，不會讓隔天早上的逐字稿自己出現**。正式機現在沒裝逐字稿 timer，上傳程式也還是走 connector。要等第一段列的程式改完、部署好、timer 也啟用以後，才看第一個 06:00：

- **timer**：`jcv-podcast-transcript-drive.timer`，每天 06:00（台北，`Persistent=false`），執行 `run-postrecord-drive.py --tick`。06:00 是開始時間，不保證 06:00 前做完。
- **正式機收據**：
  - `~/.local/state/jcv-podcast/transcript-drive/attempts/<UTC>-<id>.json`
  - 同目錄的 `transcript-status.json`
  - 每集的 `state.json`
  - `journalctl --user -u jcv-podcast-transcript-drive.service`
- **Drive 上看到這些才算過**：新資料夾裡每一集都有四件，分別是 `ep<NN>-audio.srt`、`ep<NN>-correction-input.txt`，以及它們各自的 `.meta.json`。meta 記的 SHA256 要和檔案一致；`transcript-status.json` 要更新成這次的嘗試時間，那一集標成「新交」或「已有」。只看到 timer 是 active、或只看到收據，不算過。

### 3. 尚未證明

- cctech-support.com 是哪個 Workspace 版本、管理員有沒有開放建立共用雲端硬碟、有沒有允許組織外的成員。
- 個人 Gmail 加進共用雲端硬碟時，能不能選「內容管理員」。
- `drive.file` 能不能寫進人工建的共用雲端硬碟資料夾。本頁直接選 `drive`，所以沒有驗。
- 搬移舊資料夾會不會被拒、搬成功後檔案 ID 會不會變。本頁建議新建，所以沒有驗。
- 正式機實際停機和開機要多久。本頁用的是測試機數字加正式機上次開機的紀錄。
- 正式機上產業地圖 watchdog／publisher 的排程在哪裡。
- 服務帳號實際寫入、同 ID 更新和讀回。write-probe 還沒跑。
- 服務帳號版的上傳程式、逐字稿 timer 部署，以及第一個自然 06:00 到件。
- Claude app 端有沒有寫死舊資料夾，app 讀不讀得到新的共用雲端硬碟。

## 本票範圍與證據

- 只 commit 這份文件。正式機只跑過唯讀指令：`instances describe`、`addresses list`、`operations list`，以及 ssh 的 `list-timers`、`show` timer 日曆、`ls linger`、`list-unit-files`、`pm2 ls`、pm2 dump 名單（只讀名稱，不讀 env）、遮掉值的 crontab、`systemd-analyze`。
- 沒有停機，沒有改 scope、IAM 或分享，沒有建共用雲端硬碟，沒有寫 Drive，也沒有改正式機的任何檔案或 timer。
- 官方文件在 2026-11-19 用 Moli 抓取，原文和 SHA256 存在本票 `.tmp/jp56/fetch/`。
- 共用頁 revision 139、state SHA `bf7e7fff…daaba`；本輪 `shared-context.py check` 結果是 PASS。

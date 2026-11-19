# JP-34：每日 Drive 逐字稿快取

本票交開發候選，尚未部署或啟用。06:00 是台北時間的開始時間，不保證 06:00 前完成；不得把離線測試、本機 ASR 或 timer bytes 當作自然交件證據。交件是未人工聽校的機器初稿，後續校對由寫稿端負責。本入口沒有 Notion、校對模型、launcher、Bridge 或交易／持倉依賴。

## 既有對應物與接法

每日入口 `podcast/tools/run-postrecord-drive.py --tick` 重用 `run-postrecord-transcript.py` 的 runtime／source／model pins、串流 `download_audio`、`recognize_audio`、offline child、SHA／bytes、fsync 與 native flock。原 `run_job` 必須先找 Notion 原頁，所以不從該函式硬塞另一個 writer，也不修改原十分鐘排程。

音檔選 Firstory RSS 的正式上架音檔，沿 `sync-published-registry.py` 的解析與 exact `EP.<N>｜` 證明欄位。完整串流下載有大小上限，沒有 Drive reader 4 MiB 內嵌限制；不把錄音母帶 65.7 MB／673 MB 搬進內嵌 reader。代價是未上架仍是「沒音檔」，下次每日掃描再檢查；尚未證明未上架的週三／週五錄音隔天一定可取。音檔來源與此限制記進 status。若第 2 段要求上架前也必達，必須先接好 Drive 大檔傳輸，不能假裝此候選已支援。

本票 2026-11-14 以 Moli 唯讀讀取公開 RSS（XML viewer source subtree，非原 HTTP bytes）可見 EP71 上架時間為 11/11 23:26:11 台北、EP72 為 11/13 23:34:31 台北，兩集都早於隔天 06:00。這支持本次補缺的音源選擇，不能保證未來集數的上架時間。來源為 `https://open.firstory.me/rss/user/cmmlxzdca1gpj01y9fau407u4`，重新導向 `https://feed.firstory.me/rss/user/cmmlxzdca1gpj01y9fau407u4`；本輪 capture 與解析收據在 proof。

從設定 `first_auto_episode: 71` 起，以 RSS 集號和既有 registry 到播出日的集號取上限，連續掃描缺口。registry 沒有 EP71／72 時也會由 RSS 正常發現，無需手動 backfill 或寫 registry；沒有任何新集時仍檢查第一集缺件。RSS 重複集號、欄位壞、未來／日期衝突不猜；已知 registry entry 另走原 `check_dates`。只驗原 registry，不改其 status、日期或已錄事實。

PR #117 仍是獨立 draft：其校對 relay 會建立 request、叫 app、等 proposal inbox 並進 Notion，這些不在本票。此處沿同一原生 Apps file_uri 上傳及原 bytes 讀回協定，`correction-input.txt` 使用同樣 cue ID／分鐘時間碼／`untrusted_cues` 交換格式，`names=[]`，不冒已校對，也不複製 #117 整條 relay。底層 `NativeDrive`／`readonly-apps-client.py` 只啟 `codex app-server` 作既有無模型工具傳輸，不送 `turn/start`、不呼叫任何推論。

## 交件與狀態契約

目的地與上傳身分由 `postrecord_drive` 兩個設定決定（JP-57）：

| `backend` | `cache_folder_id` | 讀寫身分 |
| --- | --- | --- |
| 不填（預設 `apps_connector`，現狀不變） | 必須是舊固定資料夾 `1ltyzc0kflbXpT1b-7QyjGjf63-IfLfUQ` | 既有 Apps connector（JP-44 已證明正式機上傳會失敗） |
| `service_account` | 必填：本人建在共用雲端硬碟裡的資料夾 ID；沒填或填範例佔位字會拒跑（`TRANSCRIPT_FOLDER_REQUIRED`） | VM 服務帳號，經 metadata server 拿 token，直接呼叫 Drive v3 REST |

服務帳號模式為什麼不沿用舊資料夾：舊資料夾在個人 My Drive，服務帳號沒有儲存空間、不能擁有新檔，沿用只會在寫入時才失敗，所以改成沒填就明確報錯。

服務帳號模式的行為：

- token 只存在記憶體，不印、不寫檔，也不進收據或錯誤訊息；`Authorization` 只送 `https://www.googleapis.com/`（其他網域、http、非預設 port 一律拒絕），不跟隨轉址。
- 每個請求帶 `supportsAllDrives=true`；列檔另帶 `includeItemsFromAllDrives=true`、`corpora=drive`、`driveId`，並走完所有分頁。建檔用 multipart，`transcript-status.json` 同 ID 以 media 更新；讀 metadata、下載原 bytes 與寫入是同一身分。
- 第一次碰資料夾先讀它的 metadata：不是資料夾、已丟垃圾桶或沒有 `driveId`（代表在 My Drive）就停，不寫任何檔。
- 錯誤具名停下、不在程式內重試，stage 次數照舊累加不歸零。錯誤原文寫進每集 `state.json`、本機 `transcript-status.json`／`attempts/*.json` 與 `status_upload_error`：

| 停止代碼 | 常見原因 | 誰處理 |
| --- | --- | --- |
| `DRIVE_SCOPE_INSUFFICIENT` | VM access scope 沒有 Drive（403 insufficient scopes） | OPS 停機加 `drive` scope，保留 `cloud-platform` |
| `DRIVE_API_NOT_ENABLED` | VM 所屬 project 沒啟用 Drive API（403 accessNotConfigured） | OPS 啟用 `drive.googleapis.com` |
| `DRIVE_FOLDER_NOT_ACCESSIBLE` | 資料夾不存在、服務帳號不是成員或權限不足（404／403） | 本人在共用雲端硬碟加成員（內容管理員） |
| `DRIVE_NOT_SHARED_DRIVE` | 資料夾在 My Drive，沒有 `driveId` | 改填共用雲端硬碟裡的資料夾 ID |
| `DRIVE_STORAGE_QUOTA_EXCEEDED` | 服務帳號沒儲存空間（403 storageQuotaExceeded） | 同上 |

另有 `DRIVE_TOKEN_UNAVAILABLE`／`DRIVE_TOKEN_REJECTED`／`DRIVE_REDIRECT_REFUSED`／`DRIVE_AUTH_HOST_DENIED`／`DRIVE_TRANSPORT_ERROR`／`DRIVE_HTTP_ERROR` 等，同樣具名停下。

每集四件：

- `ep<NN>-audio.srt`
- `ep<NN>-correction-input.txt`
- 以上各自追加 `.meta.json`

交件前完整解析非空 SRT、cue 順序與時間碼，以 ASR venv 既有 PyAV 量整支音檔長度（含尾端靜音）；最後 cue 結束時間與音長的絕對差必須 **<60 秒**，60 秒整與超時皆拒交。payload／meta 成對驗 bytes／SHA256、音檔身分與時間，再上傳 payload、最後 meta；每件與整組都 fresh 讀回比對。meta 留模型 pins、音檔來源、audio bytes／SHA、音長／最後 cue／差距、產出時間與 `asr_draft_unreviewed`。`production_independent: false` 保守保留，須靠第 2 段正式原件證明獨立性，不能因在某主機跑就自稱已驗收。

合法 UTF-8 文字中的 `U+FFFD`（`�`，辨識不確定字元）原樣保留，meta 記 `replacement_character_count`，仍是未校對初稿；不刪字、代字或改寫。真正編碼損壞的 UTF-8、空白正文、壞時間碼及尾差門照常拒絕。真 EP71 的一次 ASR 產出 43,064 bytes、541 cues，含兩個這類字元；初版過嚴拒稿原件保留，修正只重播同份輸出的驗證，不重跑 ASR。

四件皆合格才報「已有」，不重下載、ASR 或上傳。已有但無法驗證的 metadata／不同正文／多個同名／不明部分交件均拒絕；不改寫它們。單一 writer 下，已持久 intent 的部分交件或回應遺失，次日沿同名及 exact bytes 對帳後只補缺件。現役狀態與進行中 child 共用 native flock，鎖 inode 不刪；各 stage（download／asr／prepare／upload）最多三次，跨日不中斷額度。controller 中斷後 child 繼承 lock；取得 lock 後才可保留上次已花額度，開始下一 attempt。來源／設定／本機成功產物漂移停下；已讀回成功後缺件不靠舊 receipt 冒充重新交件。

`state_root` 在 Git tree 外；本機每次保留 `attempts/<UTC>-<id>.json`、`transcript-status.json`、每集 `state.json`、stage outputs／logs／receipt。每次開始、每集結束及整次結束都嘗試更新固定 Drive `transcript-status.json`，保持原 Drive ID；含嘗試時間、檢查集數、逐集「已有／新交／沒音檔／失敗」、錯誤原文、音檔來源。Drive 不可達時不可能保證遠端 status 更新，本機仍留完整原文與 `status_upload_error`，CLI 非零；下次沿原 stage 恢復，不能把網路失敗當成功。搶不到正在執行的 flock 回 `BUSY`，不覆蓋正在寫的 status。

## 第 2 段正式機部署計畫（本票不執行）

### 先唯讀核對

1. 當版 release exact SHA、final head review、hosted CI、manifest closure；shared context／host metadata 確認是正式 `jcv-dev`，不 SSH 從本票代做。
2. 正式 Python／Node／既有 Apps transport 的實際 executable、venv 的 faster-whisper／OpenCC／PyAV import 與版本。讀 large-v3 snapshot 的絕對路徑及全部實檔 SHA，至少 config.json／model.bin／tokenizer.json，vocabulary 等一併 pin；缺模型或套件即停止，不在正式機臨時安裝或下載。
3. 讀既有 `jcv-podcast-postrecord.timer`、correction relay、drive-feed 的 installed bytes、enabled／active／next、進行中 PID／lock 與 unit 資源設定。確認沒有另一條未校對就寫 Notion 的現役路徑；本票不假設 11/7 快照仍為現況，也不直接替舊線啟停或更改。
4. 唯讀確認快取 folder 的 title／parent／現有同名唯一性與 EP71／72 音檔上架證據；不改分享。讀目前 Apps tool schema，確認 `upload_file`／`update_file` 的本機絕對 `file_uri` 能在正式 host 的無模型 transport 使用，`list_folder` 完整掃描與 raw readback 可用。第 2 段先以獲准測試檔做真 create／同 ID update／讀回驗證；#117 或本票 fake 並非這項正式能力證據。
5. 備份 `.podcast-local.json`、manifest、全部有效 config／manifest pin consumer、units 的存在／不存在及 next timers。只讀憑證入口路徑與變數名，不印值、不搬憑證。

### 安裝與啟用

1. 沿既有 manifest-copy／backup → stage → pin → verify 流程。新增安裝：`run-postrecord-drive.py`、`lib/transcript-drive-adapter.py`、兩個 `jcv-podcast-transcript-drive.*`；更新 `run-postrecord-transcript.py`、manifest。共同依賴 `transcribe.py`／vendor 引擎、prompt、RSS、NativeDrive、readonly Apps client 必須是同 manifest bytes。範例 JSON 與本手冊一併保存，不能拿範例覆蓋整份正式設定。
2. 將 `deploy/postrecord-drive.example.json` 的 `postrecord_drive` fragment 加進原正式設定，填上本機 Python、large-v3 snapshot、逐檔 model_files、Git tree 外 state_root，`backend=service_account`、`cache_folder_id` 填本人建好的共用雲端硬碟資料夾 ID（範例檔是佔位字，不填會拒跑）、`first_auto_episode=71`、`max_audio_bytes=268435456`。初始 `enabled=false`。保留 `recordingNotionWriter=claude-app` 與原 `postrecord`／relay 設定，不為此開啟 `notion_append_enabled`。
3. 更新所有既有有效 `PODCAST_VM_CONFIG_SHA256`／`PODCAST_VM_MANIFEST_SHA256` consumer；新 service 沿既有 `drive-receive-pins.env`，不新增秘密來源。跑 source closure、manifest-only 檢查；`systemd-analyze calendar` 核 `06:00 Asia/Taipei` 與 `Persistent=false`。新 service 上限 6 小時（比單一 ASR 7200 秒多，容納初次兩集補缺），CPU 400%／Memory 8G；須比較本機真 EP71 測量與正式資源，達不到時停止啟用，不能把開發耗時當正式承諾。
4. 第 2 段部署 owner 依當次批准將 fragment 改 `enabled=true`、重新 pin、安裝 units、daemon-reload，只 enable 新 timer。讀回 installed bytes／config pins／enabled／next。開發機不安裝、不啟用；原 postrecord timer 與其他 lane 不由此票改動。

### 第一次自然執行的驗收

等真正 06:00 timer 觸發，不拿手動 `--tick` 代自然執行。保留 trigger／開始／結束與 resource／exit 原件，正常掃描須發現 EP71／72 缺件；逐集真 Firstory 音檔 → 正式 large-v3 → 尾差 <60 秒 → 四件 Drive 原 bytes 讀回、同 folder status 結果與 SHA。開發機不提供 SRT、不搬輸出、不參與交件。下一個自然 tick 對已有合格檔不重交；缺音檔／真失敗需在 status 留原文。正式無模型推論、零 Notion／分享／registry／交易寫入，和寫稿端實際讀到初稿分開驗。若未上架、Drive transport 或資源不足，維持缺件，不能把 fake 或 timer active 當成功。

### 回退

只停新 timer 防後續啟動，讓既有 child 自然結束；不 kill、不清鎖。依備份恢復本次檔案／manifest／host config／所有有效 pins／units 原存在狀態，daemon-reload 後讀回 SHA 與原 lane next。保留全部 state、已花額度、原始錯誤與部分 Drive 檔案，不重設 retries、不刪／改已交檔案。Drive 交件不在程式回退中刪除，未知結果另由 owner 沿固定 ID／bytes 核對。

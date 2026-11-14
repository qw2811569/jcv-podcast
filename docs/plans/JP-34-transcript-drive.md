# JP-34：錄後逐字稿每日交 Drive

## 目標與邊界

開發機完成候選程式、離線驗證與真 EP71 本機 ASR 測量；第 2 段才部署。不得寫真 Drive／Notion、操作正式機、啟用 timer、修改 registry／podcast/data／ep* 或開發 runtime。Herdr 負責 PR、CI 與合併流程，獨立唯讀 review 依 Herdr 當次授權額度執行。

## 既有對應物與選擇

- `run-postrecord-transcript.py`：重用 runtime／source／model pin、`download_audio`、`run_command`、ASR、`identify`、`durable_json`、native flock；其原 `run_job` 會先 resolve Notion 原頁，所以每日 Drive 入口不呼叫它。
- `sync-published-registry.py`：重用 RSS 解析、exact 集號、上架證明欄位；不寫 registry。從 EP71 起掃 RSS 與既有 registry 已到播出日的集數，補齊其中缺號。選 Firstory 上架音檔：沿用完整串流下載，避開 Drive reader 4 MiB 上限；未上架記「沒音檔」，不冒已取得錄音母帶。06:00 是開始時間，非交完保證。
- `lib/drive-native-adapter.py`／`lib/drive-session/readonly-apps-client.py`：重用無模型 Apps transport、完整 folder listing、metadata 與原 bytes readback；新 adapter 僅允許指定快取資料夾的逐字稿與 status，不改權限。
- PR #117（讀取當時 head `0398c033b3fa9d6d83dd85295467ff4aacca8f11`，仍 draft）：其 relay 是 ASR 後 app 校對、wake 與 proposal inbox，和本票交機器初稿不同。沿用相同 file_uri upload／readback 協定與 correction-input 的 cue 格式，不引入 launcher、Bridge、校對與 Notion stage，也不合入整張未核准 PR。
- P3 `podcast/tools` 獨立索引 2026-10-30，原 root 已不存在，coverage 顯示本票檔案 missing；本票結構判斷全部回退工作樹原碼與 rg。
- `previous-friday-inventory.json`：沿既有全工具分類門，登記新 worker 與測試只讀本集 registry 欄位、adapter 不讀欄位；不變更節目 registry，也不放寬上一個週五的查找規則。PR CI 首次發現漏登三檔，原失敗留 proof，修正後重跑同一分類門。

## 實作單位

- U1（本票 owner）：`run-postrecord-transcript.py` 最小抽出共用 ASR、允許獨立 Drive runtime 設定；原 Notion 預設與 guards 保留。驗：原 worker regression、新入口開發 host 拒絕、model/source pin 拒絕。
- U2（本票 owner）：`run-postrecord-drive.py` 與窄 Drive adapter。每日一個 flock、每集持久 stage／最多三次、同名讀回恢復、合格完整四件才算已有；先驗非空、完整時間碼與音檔尾差絕對值 <60 秒，再交件。status 每次本機 fsync 並同步 Drive，交件前後皆有收據；失敗留原文與來源，不能覆蓋未知或不同原稿。驗：fake RSS／下載／ASR／Drive 正常與負件，跨日重試、讀回不符與中斷恢復。
- U3（本票 owner）：候選 06:00 Asia/Taipei service／timer、disabled example、runbook 第 2 段部署／回退計畫、source manifest pins、既有 CI 加入離線測試。驗：calendar、closure、manifest-only install 與 workflow checks。
- U4（本票 owner）：真 EP71 本機 ASR，輸出只在本票 ignored proof 目錄；記時間、音檔 bytes／SHA、模型 pins、最後 cue 與全音長差。執行 `.jcv/workflow.json` 全部 checks（原 checkout 的唯讀檔；本 worktree 未含該 untracked 設定），TMPDIR 用 Git tree 外短路徑，不跑會建 ep 目錄的完整 npm test。本輪 `/tmp` 的保護用 `.git` 會觸發既有隔離門，已核 `/var/tmp` 所有祖先無 `.git`，沙箱外 checks 改用 `/var/tmp/j34-*`，原失敗輸出保留。

## 驗收與恢復

每項需求對應新離線測試、原 worker regression、closure、workflow checks 與 proof 原始 log；真音檔測量另帳，不等於自然排程或真 Drive。最終 head commit 後依授權額度唯讀 review，修完 major 以上才 ready；最終 head 僅一次 hosted CI，不重跑失敗的舊 head。artifact 記錄 PR／CI 連結、Assistant 代跑環境 PASS 收據與其來源、所有測量／輸出及 Not proven。

程式不部署。第 2 段先核正式模型／執行檔／config pins／Drive 能力／現役 timer；部署 owner 備份後只裝具名檔案與更新全部 pin consumers，確認沒有另一條未校對 Notion writer 才啟每日入口。失敗還原本次檔案與 pins、停新 timer，保留 state／lock／Drive 部分交件，不能清額度或重貼。

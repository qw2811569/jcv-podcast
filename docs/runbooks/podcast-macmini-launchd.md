# Mac mini 六條 lane：launchd 候選、macOS 入口、封版、啟用條件與停用卡（JP-109）

**狀態：候選，正式切換 HOLD。** 本 PR 提供以下內容：
- 六條 lane 的 macOS 正常入口
- 由 v9 衍生的 macOS 封版 manifest 與封包工具
- launchd scheduler 候選
- 合成驗收
- 這張卡

本 PR 沒有安裝正式 label，沒有讀快照或憑證，也沒有碰正式資料或 GCP。

- release base：`44aecc7411e314104372b792701e33abf77d49a4`；v9 runtime TARGET：`120da3cd7ae0771099fe41a37d108ab40c14403a`。兩版六個 timer 檔相同。
- 主要檔案：

| 檔案 | 用途 |
|---|---|
| `deploy/launchd-macmini/lanes.json` | 排程、入口、外送期限 |
| `deploy/launchd-macmini/com.jcv.podcast.lane-scheduler.plist` | LaunchDaemon 候選，`Disabled=true` |
| `deploy/launchd-macmini/scheduler.macmini.example.json` | 主機設定範例，`enabledLanes: []` |
| `deploy/drive-candidate-runtime.macmini.json` | Drive 的 macOS contract |
| `deploy/macmini-runtime-manifest.json` | macOS 封版 manifest |
| `deploy/build-macmini-runtime.py` | 封版與 materialize 工具 |
| `podcast/tools/macmini-lane-scheduler.mjs` | scheduler |
| `podcast/tools/lib/macmini-clock.py` | 雙單調時鐘與 flock |
| `podcast/tools/lib/outbound-slot-gate.mjs` | 外送前重驗 |

## 1. 六條排程對照（Asia/Taipei）

`macmini-lane-scheduler.test.mjs` 逐一解析 v9 `deploy/systemd-user-formal/*.timer`，比對週日到週六每一個時槽，兩邊完全相同才通過。

| Lane | v9 systemd | macOS 入口 | 外送期限 |
|---|---|---|---|
| `release` | `OnActiveSec=20s`＋每 300 秒 | `run-temporary-vm-lane.mjs --mode production-macmini release`，對齊台北每 5 分鐘整點；不跑 20 秒首輪（計畫選定） | 時槽＋30 分 |
| `postclose` | 週二 18:30、20:30；週三 15:01、15:10–18:00 每 10 分；週四 18:30；週五 15:30–18:00 每 10 分 | `… --mode production-macmini postclose` | ＋240 分 |
| `recording-preflight` | 週三、週五 18:52、21:20 | `… recording-preflight` | ＋60 分 |
| `drive-receive` | 週三、週五 13:35–20:55 每 5 分（21:00 不含） | `run-drive-receive-tick.py --runtime-contract deploy/drive-candidate-runtime.macmini.json`，上限 20 分 | ＋20 分 |
| `biaotai-preview` | 週五 16:10、16:40、17:10、17:40、18:10、18:25 | `… biaotai-preview` | ＋60 分 |
| `mainline-deadline` | 週六 00:05、00:35、01:05、01:35 | `… mainline-deadline` | ＋30 分 |

以下維持停用：`postrecord`、4.3、`lane-health`、`transcript-drive`、`tuesday-scorecard`、`drive-feed` 與其他舊 job。scheduler 只接受上面六條，`disabledLanes` 必須正好是這六個停用名。`production-macmini` 模式下，postrecord 與 tuesday-scorecard 的入口本來就只認 `production-vm`，所以不會執行。外送期限是候選值，需在審查時確認。

## 2. macOS 平台接線（只改平台，業務不變）

- **五條共用 lane**：`run-temporary-vm-lane.mjs` 新增 `production-macmini` 模式，啟動前依序要求：
  - 主機是 darwin／arm64。
  - `writerHost` 等於主機短名。
  - `.podcast-local.json` 有 `recordingNotionWriter: "claude-app"`，即 Claude 是唯一的錄音 Notion writer。
  - 封版 manifest（`deploy/macmini-runtime-manifest.json`）與設定都由主機 pin 釘住，缺一就拒絕。
  
  Linux `production-vm` 與 `temporary-development-vm` 行為不變。子程序另外帶 `PODCAST_RUNTIME_MODE=production-macmini`、`PODCAST_OFFICIAL_RELAY=disabled` 與 `PODCAST_DISABLE_DESKTOP_ALERT=1`。
- **外送前重驗**：scheduler 交給每輪 lane 三樣東西：時槽、外送期限，以及啟動時主機的累計睡眠量（取自兩個單調時鐘）。
  - runner 在啟動業務指令前先重驗一次，失敗就記 `SLOT_GATE_CLOSED`，不啟動。
  - Telegram 傳送（`telegram-transport.mjs`）在呼叫網路前再驗一次。主機睡過或已過期限時，回 `failed` / `OUTBOUND_GATE_*`，表示已知未送出，沿用原本的去重與恢復。
  - 人工執行（沒有時槽）與非 Mac 模式不受影響。
- **VM relay**：`official-vm-transport.mjs` 在上述 env 下一律不提供 relay，`market-fetch.mjs`、`collect-candidate-financials.mjs` 只走官方直取。直取失敗時沿用原本的缺件處理，不再 ssh `jcv-dev`。
- **Drive**：Python tick 和 Node 07 都核對同一份 `deploy/drive-candidate-runtime.macmini.json`：
  - 不連網的身分：主機短名＋darwin＋arm64。
  - macOS 封版 manifest pin、設定 pin（`production-macmini`／`writerHost`／`claude-app`）。
  - 根目錄不可重疊、不可有 symlink。
  - production profile 的時窗必須等於原時窗。
  
  `--verify-only` 在 macOS contract 下完全離線。其他規則都照原樣保留：Codex 路徑改用 contract 的 `codex_binary`（Linux 預設不變）；鎖仍從 discovery 涵蓋到 07；07 另持 production lock；20 分鐘上限、跨窗檢查與去重鍵都不變。每次讀 Drive 前、每次 07 前都檢查主機有沒有睡過，睡過就回 `HOST_SLEPT`、不交付。Linux contract 與 GCP 身分驗證原樣保留。
- **路徑含空白**：36 個 manifest 內的 `new URL(import.meta.url).pathname` 改成 `fileURLToPath`。修正前，`Application Support` 這類含空白的路徑會變成 `%20`。

## 3. 封版（v9 衍生）

`deploy/build-macmini-runtime.py`：

- 檔案集合：v9 vm manifest ∪ 目前 vm manifest ∪ macOS 增補。逐檔取用規則如下：
  - 工作樹與 release base 不同的檔，用本 PR 的版本。
  - 其餘用 v9 的 bytes。`episode-types.json`、`cowork-workflow.md` 都明列取 v9，記在 `v9_pinned_sources`。
- manifest 列出 `derived_from` 與 `changed_from_v9`（每檔的 v9 sha、新 sha、來源）。本 head 共 486 檔，49 檔與 v9 不同。
- `--check`：重新計算，必須與提交的版本完全相同（CI 會跑）。
- `--materialize ROOT`：只接受正式根 `~/Library/Application Support/jcv-podcast`，且 `runtime/` 不可已存在。逐檔驗 sha 後寫入。
- `--acceptance`：只能用在非正式根。會改寫 Drive contract 的根目錄、時窗與 profile，並把副本重新封版、標記為 acceptance。
- `--npm-ci-offline`：只用本機 npm cache 安裝 arm64 依賴（`--ignore-scripts`），不搬 Linux 的 node_modules、venv 或 binaries。
- `deploy/vm-runtime-manifest.json` 已依改動更新 sha，並補上 closure 需要的新檔。drive-feed 的 `FILES` 也補了 Telegram 傳送依賴的兩個檔。

## 4. scheduler 行為（取代 systemd `Persistent=false`）

- **不用 `StartCalendarInterval`**。由單一 label 起一支前景 scheduler，每秒觀察一次。
- **兩個單調時鐘**：`awake` 在睡眠時停止（macOS 用 `CLOCK_UPTIME_RAW`），`total` 睡眠時照走（macOS 用 `CLOCK_MONOTONIC_RAW`）。只要兩次觀察之間累計睡眠增加超過 50 ms，就算睡過，即使只睡 1 秒、落在間隔容差內也算。另外三種情況也只重建時間基準：牆鐘與 `total` 相差超過 1.5 秒、觀察間隔超過 5 秒、牆鐘倒退。被跨過的時槽一律不補跑。
- **先登記再啟動**：時槽以 `O_EXCL` 登記。登記後拿一次新的觀察，重驗清醒、連續、總開關與寬限，失敗就記 `SKIPPED_PRELAUNCH_RECHECK`，不啟動。登記前確認剩餘空間至少有 `minFreeBytes`（預設 2 GiB），不足就記 `SKIPPED_LOW_DISK`。
- **單一實例**：時鐘 helper 終身持有 `state/scheduler/scheduler.lock` 的 OS flock。第二支 scheduler 拿到 `SCHEDULER_ALREADY_RUNNING` 後退出。helper 一旦消失，scheduler 停止全部 lane 並以 exit 3 退出。
- **後代歸零**：
  - 逾時或停止時，先對整個程序群組送 `SIGTERM`，`drainSeconds` 後送 `SIGKILL`。
  - 不論 leader 怎麼結束，都要確認群組已清空（`reapSeconds` 內輪詢），lane 才釋放。
  - 清不掉就記 `DESCENDANTS_SURVIVED`，lane 保持忙碌。
  - 重啟時接管的孤兒群組沿用原本的逾時。`stop()` 也會終止孤兒並確認清空：沒有殘留才記 `SCHEDULER_STOPPED`，有殘留則記 `SCHEDULER_STOP_INCOMPLETE` 並以 exit 4 退出。
- **log 上限**：子程序輸出經過 pipe，每輪最多寫 `runLogMaxBytes`（預設 20 MiB），超過的部分只讀掉並計數。檔案超過 `logMaxBytes` 轉成 `.1`。
- **路徑守門在任何寫入之前**：CLI 先驗設定才建目錄或拿鎖。production 的檢查項目：
  - 必須有 `approvedRoot`：真實目錄、屬本人、群組與其他人不可寫、與 `/System/Volumes/Data` 同一 device，以排除磁碟映像。
  - 所有資料路徑都要在 `approvedRoot` 底下，每一層都不可是 symlink。
  - 不可放在 `/Volumes/**`、快照或 git worktree 底下。
  
  acceptance profile 禁止 `envFile`。
- **子程序環境**：只帶白名單變數。保留鍵（如 `PATH`、`PODCAST_RUNTIME_MODE`、`PODCAST_OUTBOUND_NOT_AFTER`）不可被 env 檔覆蓋。env 檔必須是 600 權限、屬本人，父目錄不可讓群組或其他人寫入，值不寫 log。
- **`--run-now <lane>`**：只限 acceptance profile。沿用同一條「登記 → 重驗 → 啟動」路徑，供合成驗收使用。

## 5. 正式啟用前置（全部要有收據，缺一不啟用）

1. HA 停機與快照收據：六條 lane 的 effective timer／service／drop-in 與 enabled 狀態、與 v9 的差異；舊 timer 已停、在途工作已退出、VM 已關。
2. 容量與固定根：在 `~/Library/Application Support/jcv-podcast/` 核 APFS UUID、Internal／Fixed、owner 與權限。2026-11-29 量到 Data volume 可用約 32 GiB，還原需求未知，**容量未驗**。不足就列差額並維持 HOLD。
3. 在同一 head 執行 `build-macmini-runtime.py --check`，再 `--materialize` 到正式根，並以 `--npm-ci-offline` 或 HA 核可的方式安裝依賴。
4. HA 原樣離線還原正式資料與秘密（mode 600、受控父目錄），並核對還原前後的 count／bytes／SHA、已錄／已發布標記、Drive receipt 與通知狀態。
5. `.podcast-local.json` 由 HA 設定：`mode: production-macmini`、`writerHost: Mac-mini`、`recordingNotionWriter: claude-app`、`enabledLanes`。pin 檔（`PODCAST_VM_MANIFEST_SHA256`、`PODCAST_VM_CONFIG_SHA256`）放 `config/private/lane-pins.env`，權限 600。
6. Mac mini 的 Codex（`codex_binary`）要能用 Google Drive App 唯讀讀取。這需要登入憑證，執行者未驗。
7. 同 head CI 全綠、本機六條 dry-run、獨立 Codex L3 審查 0 blocker／0 major。

啟用步驟（HA 依正式請求執行，本 PR 不執行）：

```sh
R="$HOME/Library/Application Support/jcv-podcast"
node "$R/runtime/podcast/tools/macmini-lane-scheduler.mjs" --config "$R/config/scheduler.json" --check
sudo install -m 644 -o root -g wheel com.jcv.podcast.lane-scheduler.plist /Library/LaunchDaemons/
sudo plutil -lint /Library/LaunchDaemons/com.jcv.podcast.lane-scheduler.plist
# 先把要開的 lane 寫進 scheduler.json 的 enabledLanes，再建開關，最後 enable
touch "$R/state/scheduler/ENABLED"
sudo launchctl enable system/com.jcv.podcast.lane-scheduler
sudo launchctl bootstrap system /Library/LaunchDaemons/com.jcv.podcast.lane-scheduler.plist
sudo launchctl print system/com.jcv.podcast.lane-scheduler
```

scheduler 從下一個有效時槽開始。實際自然觸發、consumer 回執與外部送達各自驗收，不能用 scheduler receipt 代證。

## 6. 停用／復原卡

失敗或撤回時照順序做，每一步都要讀回結果：

1. 關總開關：`rm "$R/state/scheduler/ENABLED"`。之後的時槽記 `SKIPPED_SCHEDULER_DISABLED`，不登記，也不啟動。
2. 等在途工作結束：對照 `slots/*/*/*.claim.json` 與 `.result.json`。需要立即停止就直接做第 3 步，scheduler 收到 `SIGTERM` 後會依第 4 節的方式終止所有群組（含孤兒），確認清空才記 `SCHEDULER_STOPPED`。
3. 停 label：
   ```sh
   sudo launchctl bootout system/com.jcv.podcast.lane-scheduler
   sudo launchctl disable system/com.jcv.podcast.lane-scheduler
   sudo launchctl print system/com.jcv.podcast.lane-scheduler        # 應回 not found
   sudo launchctl print-disabled system | grep com.jcv.podcast.lane-scheduler
   pgrep -fl 'macmini-lane-scheduler|macmini-clock|run-temporary-vm-lane|run-drive-receive-tick'   # 應為空
   tail -2 "$R/logs/scheduler.log"                                   # 應為 SCHEDULER_STOPPED survivors 0
   ```
4. 保留 `state/`、`logs/`、還原資料、鎖與所有 receipt，不刪任何檔。
5. 結果是下列狀態的時槽，照原件對帳（通知 ledger、Drive receipt、Claude app 寫的 Notion 回執），對完之前維持 HOLD：
   - `INTERRUPTED_UNKNOWN`
   - `TIMEOUT`
   - `TERMINATED`
   - `DESCENDANTS_SURVIVED`
   - `SLOT_GATE_CLOSED`
   - `HOST_SLEPT`
   - `OUTBOUND_GATE_*`
6. GCP 與舊 writer 維持停用。復原只能走新的 HA 正式請求，並重新完成第 5 節全部前置。不得手動補跑錯過的時槽。

## 7. 合成驗收

- `node --test podcast/tools/macmini-lane-scheduler.test.mjs podcast/tools/macmini-runtime.test.mjs`、`python3 podcast/tools/macmini-drive-receive.test.py`、`python3 deploy/build-macmini-runtime.py --check`：都掛在 fast CI 的 dependency calendar 步驟，並在 `ci-workflow-shape.test.mjs` 補了 witness。`package.json` 被 v9 manifest 釘住，所以不改。
- `deploy/launchd-macmini/acceptance-six-lanes.sh <證據目錄>`：只限 macOS。流程如下：
  1. 把封版 runtime materialize 到含空白的拋棄式根目錄，用本機 cache 安裝依賴，寫入合成設定與 registry。
  2. 在 `sandbox-exec` 裡用 `--run-now` 逐條跑真入口。sandbox 只允許 loopback 網路，寫入只限拋棄式根目錄。
  3. Drive 走 loopback app-server 替身，流程為「真 tick → discovery → 07 → 本機收據」，再重跑一次驗證去重。
  4. 收集 sandbox 拒絕紀錄與原件 hash 前後對照。
- `deploy/launchd-macmini/acceptance-loopback.sh <證據目錄>`：只限 macOS。用 GUI domain 的拋棄式 label 讓 launchd 實際跑過一個 release 時槽，必須得到 `COMPLETED`、exit 0、群組清空才算通過。system 或 GUI domain 已有正式 label，或已裝正式 plist 時，直接中止。

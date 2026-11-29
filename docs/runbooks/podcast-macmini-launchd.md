# Mac mini 六條 lane launchd 候選、啟用條件與停用卡（JP-109）

**狀態：候選，正式切換 HOLD。** 本 PR 只提供 launchd 候選、scheduler、合成驗收與這張卡。未安裝正式 label，未讀快照或憑證，未碰正式資料或 GCP。

- release base：`44aecc7411e314104372b792701e33abf77d49a4`；v9 runtime TARGET：`120da3cd7ae0771099fe41a37d108ab40c14403a`。兩版的六個 timer 檔內容相同。
- 檔案：`deploy/launchd-macmini/lanes.json`（排程與入口）、`deploy/launchd-macmini/com.jcv.podcast.lane-scheduler.plist`（LaunchDaemon 候選，`Disabled=true`）、`deploy/launchd-macmini/scheduler.macmini.example.json`（主機設定範例，`enabledLanes: []`）、`podcast/tools/macmini-lane-scheduler.mjs`、`podcast/tools/macmini-lane-scheduler.test.mjs`、`deploy/launchd-macmini/acceptance-loopback.sh`。

## 1. 六條排程對照（Asia/Taipei）

`macmini-lane-scheduler.test.mjs` 逐一解析 v9 `deploy/systemd-user-formal/*.timer`，比對週日到週六每一個時槽，兩邊完全相同才通過。

| Lane | v9 systemd | macOS 候選 | 差異 |
|---|---|---|---|
| `release` | `OnActiveSec=20s`＋`OnUnitActiveSec=300s` | 台北時間每 5 分鐘整點槽（:00、:05…） | 不跑啟用後 20 秒首輪，從下一個 5 分鐘槽開始（計畫選定）。systemd 的 300 秒是從上一輪開始算；launchd 版固定對齊牆鐘。|
| `postclose` | 週二 18:30、20:30；週三 15:01、15:10–18:00 每 10 分；週四 18:30；週五 15:30–18:00 每 10 分 | 同 | 無 |
| `recording-preflight` | 週三、週五 18:52、21:20 | 同 | 無 |
| `drive-receive` | 週三、週五 13:35–20:55 每 5 分（21:00 不含） | 同，但 **`hold: DRIVE_MACOS_CONTRACT_PENDING`** | 時槽照算，但不登記、不啟動。原因見第 4 節。|
| `biaotai-preview` | 週五 16:10、16:40、17:10、17:40、18:10、18:25 | 同 | 無 |
| `mainline-deadline` | 週六 00:05、00:35、01:05、01:35 | 同 | 無 |

保持停用：`postrecord`、4.3、`lane-health`、`transcript-drive`、`tuesday-scorecard`、`drive-feed` 及其他舊 job。scheduler 只接受上面六條，`lanes.json` 的 `disabledLanes` 必須正好是這六個停用名，否則拒絕啟動。

## 2. 排程行為（取代 systemd `Persistent=false`）

- **不用 `StartCalendarInterval`**：launchd 會把睡眠中錯過的時點合併，醒來後補跑，會讓錯過的窗變成遲到外送。改由單一 label 起一支前景 scheduler 每秒觀察一次。
- **時區**：時槽用固定 +08:00 計算，不看主機 `TZ`；啟動時用 tzdata 核對 Asia/Taipei 仍是 +08:00，不符就拒絕啟動。測試在 `America/New_York`、`UTC`、`Pacific/Kiritimati` 下得到相同時槽。
- **只在清醒跨過時槽起點時觸發**：前後兩次觀察都要連續，才觸發夾在中間的時槽。下列情況只重建時間基準，跨過的時槽一律不補跑：
  - 觀察間隔超過 `maxGapSeconds`（預設 5 秒；睡眠、暫停、重開）。
  - 牆鐘與 `process.hrtime` 差超過 `skewToleranceMs`（預設 1500 ms，時鐘跳動）。
  - 牆鐘倒退。
  
  醒來落在同一分鐘內也不跑該槽。Node 沒有 `mach_continuous_time`，所以睡眠判定靠間隔規則，不論 hrtime 是否計入睡眠都成立。
- **先登記再啟動**：`state/scheduler/slots/<lane>/<台北日期>/<HHMM>.claim.json` 用 `O_EXCL` 建立，成功才啟動。重複載入、重啟或兩個 scheduler 同時觸發時，只有一個能啟動。已登記的時槽不會再跑。
- **撞忙不補**：同一 lane 上一輪還在跑時，新時槽登記為 `SKIPPED_BUSY`，不排隊。scheduler 不拿業務鎖，也不在外層重拿內層鎖。業務入口原本的互斥維持不變：release／postclose 用 Darwin `lockf`，Drive 用 Python `flock`，寫入用 `withProductionLock`。
- **中斷後不重跑**：啟動時掃前一天與當天，有 claim 卻沒有 result 的時槽：
  - 原子程序群組仍在：記 `ORPHAN_STILL_RUNNING`，該 lane 視為忙碌，等它結束後記 `INTERRUPTED_UNKNOWN`。
  - 原子程序群組已不在：直接記 `INTERRUPTED_UNKNOWN`。
  
  兩種情況都不重啟。結果未知的外部動作照原件對帳。
- **程序與 log**：每條 lane 用獨立程序群組（`detached`）。逾時或停止時，先對整個群組送 `SIGTERM`，`drainSeconds` 後送 `SIGKILL`。leader 結束後若群組仍有後代，記 `descendants_remaining: true` 並清掉。`umask 077`，receipt／log 為 0600、目錄為 0700。log 超過 `logMaxBytes` 時轉成 `.1`。Drive 沿用 20 分鐘上限。
- **子程序環境**：只帶白名單：`TZ=Asia/Taipei`、固定 `PATH`、`PODCAST_DISABLE_DESKTOP_ALERT=1`、`PODCAST_NOTIFY_ISOLATE_SECONDARY=1`、`PODCAST_SCHEDULER_LANE/SLOT`。pin 從 `envFile` 讀入，其餘環境不繼承。`envFile` 必須是本人帳號擁有的普通檔、mode 600，父目錄不可讓群組或其他人寫入。值不寫 log，也不寫 receipt。
- **總開關**：`enableFlag` 檔不存在時，所有時槽記 `SKIPPED_SCHEDULER_DISABLED` 且不登記。啟動前會再檢查一次開關。
- **路徑守門**（production profile）：只接受 darwin／arm64。`executionRoot`、`stateRoot`、`logRoot`、`tmpDir` 不可放在 `/Volumes/**`（含 `/Volumes/jcv-prod-snapshot`、`JCV-Projects` 磁碟映像），上層也不可有 `.git`（開發 worktree）。acceptance profile 禁止 `envFile`，不讀任何秘密。
- **不取代**：Linux `lane-health-watch --begin/--lane` hook 不接；以 scheduler receipt 取代。`run-temporary-vm-lane.mjs` 的 lane receipt 與 postclose 通知行為不變。

## 3. 正式啟用前置（全部要有收據，缺一不啟用）

1. HA 停機與快照收據：列出六條 lane 的 effective timer、service、drop-in 與 enabled 狀態，並附與 v9 的差異。另證明舊 timer 已停、在途工作已退出、VM 已關。
2. 容量與固定根：在 `~/Library/Application Support/jcv-podcast/` 核 APFS volume UUID、Internal／Fixed、登入前可用、owner 與權限。2026-11-29 讀到的 Data volume（`BF5FF9EF-B5C8-4538-901A-089F1F9E7481`，Internal，Fixed）可用約 32 GiB（container free 34.3 GB）。還原需求未知，容量未驗。不足就列差額並維持 HOLD，不清資料騰空間。
3. macOS 封包：由 v9 TARGET 建置並另封 manifest，加入本 PR 的 scheduler 與 `deploy/launchd-macmini/*`。普通檔逐檔 materialize 到 `runtime/`，releases 另存 `releases/<sha>`。不搬 Linux binaries、node_modules、venv。
4. 業務入口的平台接線（見第 4 節）完成，並經獨立審查。
5. HA 原樣離線還原正式資料與秘密（mode 600、受控父目錄）。核對還原前後的 count／bytes／SHA、已錄／已發布標記、Drive receipt 與通知狀態。
6. 同一 head 的 CI 全綠、本機六條 dry-run 通過、獨立 Codex L3 審查 0 blocker／0 major。

啟用步驟（由 HA 依正式請求執行，不由本 PR 執行）：

```sh
R="$HOME/Library/Application Support/jcv-podcast"
node "$R/runtime/podcast/tools/macmini-lane-scheduler.mjs" --config "$R/config/scheduler.json" --check
sudo install -m 644 -o root -g wheel com.jcv.podcast.lane-scheduler.plist /Library/LaunchDaemons/
sudo plutil -lint /Library/LaunchDaemons/com.jcv.podcast.lane-scheduler.plist
# 先只把要開的 lane 寫進 scheduler.json 的 enabledLanes，再建開關，最後才 enable
touch "$R/state/scheduler/ENABLED"
sudo launchctl enable system/com.jcv.podcast.lane-scheduler
sudo launchctl bootstrap system /Library/LaunchDaemons/com.jcv.podcast.lane-scheduler.plist
sudo launchctl print system/com.jcv.podcast.lane-scheduler
```

scheduler 從下一個有效時槽開始。實際自然觸發、consumer 回執與外部送達各自驗收，不由 scheduler receipt 代證。

## 4. 本 PR 未接的業務入口差異（啟用前必修）

- `drive-receive`：`run-drive-receive-tick.py` 的 `verify_release()` 寫死 `host == 'jcv-dev'`、GCP metadata identity、`deploy/drive-candidate-runtime.production.json` 的 Linux 路徑。`--verify-only` 也會連 GCP metadata。需要經審查的 macOS contract，以及真正離線的驗證入口，Python tick 和 Node 07 都要驗。在那之前，`lanes.json` 對此 lane 設 `hold`。
- Drive client 寫死的 Codex 路徑、`app-server`，以及 arm64 Node／Python 的釘選：未改。
- `market-fetch.mjs`、`collect-candidate-financials.mjs` 的 VM relay 在 macOS 要明確關閉：未改。
- `Application Support` 路徑含空白，用 URL `.pathname` 取路徑的入口會得到 `%20`：scheduler 已在含空白的路徑下測過，業務入口未測。
- 各外送入口在實際動作前重驗 writer、時窗與睡醒狀態：未改。scheduler 只保證不會在錯過窗後啟動；入口內的長跑工作跨過睡眠時，由入口自己的時窗檢查負責。
- `.podcast-local.json` 的 `writerHost`：production-vm gate 比對 `os.hostname()` 的短名，Mac mini 為 `Mac-mini`。正式值由 HA 還原時設定，本 PR 不碰。
- `podcast/cowork-workflow.md:234` 兩個 exact ref 都引用 `publish-shared-research.mjs --vm`，Git tree 找不到原件。依 Claude 交接單由 HA 停用舊入口，本 PR 不改研究層。

## 5. 停用／復原卡

失敗或要撤回時，照順序做，每步讀回：

1. 關總開關：`rm "$R/state/scheduler/ENABLED"`。之後的時槽記 `SKIPPED_SCHEDULER_DISABLED`，不登記也不啟動。
2. 等在途工作有界結束：`ls "$R/state/scheduler/slots"/*/*/*.claim.json` 對照 `.result.json`。真要立即停止，就做第 3 步，scheduler 收到 `SIGTERM` 後會對各群組先送 `SIGTERM`，30 秒後送 `SIGKILL`，並記 `TERMINATED`。
3. 停 label：
   ```sh
   sudo launchctl bootout system/com.jcv.podcast.lane-scheduler
   sudo launchctl disable system/com.jcv.podcast.lane-scheduler
   sudo launchctl print system/com.jcv.podcast.lane-scheduler   # 應回 not found
   sudo launchctl print-disabled system | grep com.jcv.podcast.lane-scheduler   # 應為 disabled
   pgrep -fl 'macmini-lane-scheduler|run-temporary-vm-lane|run-drive-receive-tick'   # 應為空
   ```
4. 保留 `state/`、`logs/`、還原資料、鎖與所有 receipt，不刪任何檔。
5. 結果是 `INTERRUPTED_UNKNOWN`、`TIMEOUT`、`TERMINATED` 的時槽，照原件（通知 ledger、Drive receipt、Notion 由 Claude app 寫的回執）對帳，對完前維持 HOLD。
6. GCP 與舊 writer 維持停用。復原只能走新的 HA 正式請求，重新跑第 3 節全部前置；不得手動補跑錯過的時槽。

## 6. 合成驗收

- `node --test podcast/tools/macmini-lane-scheduler.test.mjs`：已列入 fast CI「P3 CI dependency calendar and isolation contracts」步驟（`ci-workflow-shape.test.mjs` 有 witness）。不放進 `package.json` 的 `test:ci`，因為 `package.json` 由 v9 runtime manifest 釘住，改動會讓 manifest pin 失配。只用 fixture／fake clock 與本機子程序，不連網、不讀秘密。涵蓋：
  - 六條 lane 逐週與 v9 timer 對照。
  - 週五跨午夜、主機時區偏離。
  - 睡過一格或多格、同分鐘醒來、時鐘跳動。
  - 重啟與並行 scheduler 只啟動一次、撞忙、總開關。
  - 遲到、登記寫入失敗（磁碟滿同類）、中斷與孤兒程序。
  - 逾時清整個群組、leader 留下後代、停止時 drain。
  - 含空白路徑、檔案權限、env 檔權限，以及 scheduler 原始碼不含網路模組。
- `deploy/launchd-macmini/acceptance-loopback.sh <證據目錄>`：只限 macOS。以拋棄式 GUI-domain 測試 label（`com.jcv.podcast.jp109-acceptance`）和 fixture lane，實際讓 launchd 跑過一個 release 時槽，讀回 `launchctl print`，再 bootout。正式 label 已存在時直接中止。

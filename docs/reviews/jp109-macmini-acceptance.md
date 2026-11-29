# JP-109 Mac mini 合成驗收原始紀錄（第 2 輪，2026-11-29）

**結論：六條 lane 的 macOS 正常入口已接通並封版。Drive 走完「真 tick → discovery → 07 → 本機收據」，去重成立。scheduler 第 1 輪審查列出的缺陷已補，正式切換維持 HOLD。MLX 依賴可用，但本機沒有模型，轉錄未驗。**

本輪對正式端為 `READ_ONLY`、writes 0。沒有讀快照、`.env*`、token 或金鑰；沒有連 Drive、Notion、通知或 GCP；沒有安裝正式 label，也沒有下載 MLX 模型。

- 主機 `Mac-mini.local`，macOS 26.6.2，arm64，Node v24.13.1 arm64，`/usr/bin/python3` 3.9.6 arm64。
- base `44aecc74…`；v9 TARGET `120da3cd…`。

## 1. 第 1 輪審查項目與處理

| 項目 | 處理 | 證據 |
|---|---|---|
| Blocker：六條 macOS 入口與封版 | 五條用 `production-macmini`（darwin/arm64、writer、Claude 單一 Notion pin、macOS manifest 與設定 pin）。Drive 的 Python tick 與 Node 07 都驗同一份 macOS contract，完全離線。VM relay 關閉。36 處 `%20` 路徑已修。另有 v9 衍生封版與 `materialize` 工具 | 第 3、4 節；`macmini-runtime.test.mjs`、`macmini-drive-receive.test.py` |
| Major 1：睡醒補跑 | 用兩個單調時鐘（`CLOCK_UPTIME_RAW`／`CLOCK_MONOTONIC_RAW`）判斷，1 秒短睡也會擋下。登記後用新觀察重驗。lane 內的外送前重驗見 runbook 第 2 節 | 測試：short sleep、claim-to-launch recheck、outbound gate、telegram gate |
| Major 2：單實例競態 | 改用 OS flock，由時鐘 helper 終身持有；helper 消失時 scheduler 停止 | 測試：`flock admits exactly one scheduler` |
| Major 3：後代歸零 | 群組確認清空才釋放 lane，清不掉記 `DESCENDANTS_SURVIVED`。孤兒群組沿用原逾時。`stop()` 也終止孤兒並回報 survivors | 測試：timeout reap、unreapable、orphan timeout、stop drains；launchd 讀回 `SCHEDULER_STOPPED survivors 0` |
| Major 4：路徑守門晚於寫入 | 先驗設定才建目錄或拿鎖。檢查項目：`approvedRoot` 是真實目錄、與 Data volume 同 device、每層非 symlink、無 worktree | 測試：config guards（CLI 失敗時不會建立 state root） |
| Major 5：子程序 log 無上限 | 改走 pipe，每輪設 cap，超出的部分只計數不寫入；登記前確認剩餘空間 | 測試：200000 bytes 只寫 1000、`SKIPPED_LOW_DISK` |
| Minor 6：驗收腳本 | 同時檢查 system 與 GUI domain 的正式 label 及正式 plist；必須得到 `COMPLETED`、exit 0、群組清空 | 第 5 節 |

## 2. 測試（同一份程式）

- macOS：
  - `node --test podcast/tools/macmini-lane-scheduler.test.mjs` 連跑 3 次，每次 19/19 pass。
  - `node --test podcast/tools/macmini-runtime.test.mjs`：6/6 pass。
  - `python3 podcast/tools/macmini-drive-receive.test.py`：3 tests OK。在 darwin/arm64 上，07 走真 CLI 和真主機身分。
- Linux（`tools/linux-test`，Ubuntu 24.04、Node 24）：
  - `npm run -s test:ci`：927/927。
  - CI 的 dependency calendar 步驟同組 10 檔：326/326。
  - `build-macmini-runtime.py --check`：PASS。
  - 以下均 OK：`macmini-drive-receive.test.py`（Linux 只注入離線身分）、`runtime-manifest.test.py`、`drive-receive-tick.test.py`、`drive-flow-integration.test.py`、`install-drive-feed.test.py`、`postrecord-drive.test.py`、`run-tuesday-scorecard-tick.test.py`。
  - `deploy/prod-controller/test_controller.py`：54/54。
  - `official-vm-transport`／`official-transport-integration`／`drive-candidate-delivery`：39/39。
- macOS 上的環境性假紅，與本 PR 無關：`drive-receive-tick.test.py` 用到 `systemd-analyze`；`lane-health-watch.test.mjs` 在 base 上本來就有 28 項失敗。兩者在 Linux 都通過。

## 3. 封版

`python3 deploy/build-macmini-runtime.py --check` 的結果：

```
{"status": "PASS", "files": 486, "changed_from_v9": 49,
 "v9_pinned_sources": {"podcast/tools/episode-types.json": "v9", "podcast/cowork-workflow.md": "v9"}}
```

- 正式 manifest 不含 node_modules、venv 或 Linux binaries。
- 依賴以 `npm ci --omit=dev --ignore-scripts --offline` 從本機 cache 安裝 arm64 版：ajv、parse5、playwright 等 10 個套件，package-lock sha256 `690bd58a…9373`。
- `deploy/vm-runtime-manifest.json` 已同步更新，closure 檢查結果為 `PASS`。

## 4. 六條正常入口（`deploy/launchd-macmini/acceptance-six-lanes.sh`）

驗收環境：
- 根目錄：`~/.cache/jp109-r2/20261129155951/Application Support/jcv-podcast`，路徑含空白。
- 由封版 materialize，acceptance manifest sha256 `17bd69be…f262`。
- 合成 `.podcast-local.json`：`production-macmini`、`writerHost` 為 `Mac-mini`、`recordingNotionWriter` 為 `claude-app`。
- 合成 registry：ep67。
- 隔離 HOME、workspace，以及空的 env 檔（沒有 Telegram 憑證）。
- 每條都在 `sandbox-exec` 裡經 scheduler `--run-now` 執行，走「登記 → 重驗 → 啟動」。網路只放行 loopback，寫入限拋棄式根目錄。

| Lane | scheduler 結果 | lane 業務結果 |
|---|---|---|
| release | COMPLETED exit 0 | `NOT_DUE`（週日）；card_audit `AUDITED`，model_calls 0 |
| postclose | COMPLETED exit 0 | 盤後 witness `SKIPPED`／phase `calendar`（非盤後日） |
| recording-preflight | COMPLETED exit 0 | `NOT_DUE` |
| drive-receive（第 1 次） | COMPLETED exit 0 | `DELIVERED`，selected_revision 2 |
| biaotai-preview | COMPLETED exit 0 | `NOT_DUE` |
| mainline-deadline | FAILED exit 4 | 入口已執行到業務檢查，回 `INPUT_BLOCKED`：缺 `data/strategy-evaluation/research-mainline-shadow-index.json`，這是要由 HA 還原的正式資料，本輪不讀。通知 outcome 為 `disabled`（桌面通知關閉、沒有 Telegram 憑證），沒有外送 |
| drive-receive（第 2 次） | COMPLETED exit 0 | `DELIVERED`，簽章相同：`drive-candidates/ep67/r2` 只有一份 `receipt-<sig>.json`，候選稿 bytes 不變 |

- Drive 讀取：loopback app-server 共收到 `list_folder` 10 次、`get_file_metadata` 9 次、`fetch` 5 次，沒有任何寫入類工具。收件、候選稿與 `receipt.json` 都在 runtime 的 `podcast/data/drive-*`，內容與 tracked EP67 原件 bytes 相同。
- 外送與寫入：sandbox 擋下的 network-outbound 0 次、file-write 0 次。這只計本輪啟動的 node／python／shell／git 程序。
- 原件：486 個封版檔在全部執行後與 manifest 逐檔相同，`changed: []`。
- 寫入範圍：`podcast/data/{drive-*,vm-runtime,production-notify}`、`podcast/.tmp/post-close`、`state/scheduler`、`logs`，全部在拋棄式根目錄內。

## 5. 真 launchd 讀回（`deploy/launchd-macmini/acceptance-loopback.sh`）

- 測試 label：GUI domain 的 `com.jcv.podcast.jp109-acceptance`，lane 指令換成 fixture。執行前已確認 system 與 GUI domain 都沒有正式 label，也沒有正式 plist。
- `plutil -lint`：候選 plist 與測試 plist 都 `OK`。`launchctl print` 顯示 running、umask 77。
- 16:00 台北 release 時槽：`COMPLETED`、exit 0、`group_exited: true`，耗時 3052 ms。
- scheduler 沒有開網路 socket。bootout 後 label 已不在，scheduler 與時鐘 helper 都已結束；log 最後一行為 `SCHEDULER_STOPPED survivors 0`。

## 6. MLX（沿用第 1 輪；本輪不下載）

依賴可用：mlx 0.29.3、mlx-whisper 0.4.3、Metal、opencc、ffmpeg。`mlx-community/whisper-large-v3-turbo` 不在本機，以離線模式拒絕執行，沒有產出。**效能與輸出契約未驗。**

## 7. 未驗清單

1. 快照實際啟用清單、effective units／drop-in 與 v9 差異；正式容量（Data volume 約 32 GiB，需求未知）；還原前後核對。
2. Mac mini 上 Codex app-server 的 Google Drive App 唯讀存取：需要登入憑證，只驗了 loopback 替身。
3. 業務時段的實跑：本輪是週日合成資料，release、postclose、preflight、biaotai 都回 `NOT_DUE`／`SKIPPED`。到期分支、實際外送的正常路徑，以及 `mainline-deadline` 在有正式 index 時的結果，都要等 HA 還原正式資料後的 dry-run。
4. 真實睡眠／喚醒：雙時鐘判定只在 fake clock 下測過，`macmini-clock.py` 的實際時鐘有讀過，但 Mac mini 沒有實際睡眠。
5. system domain LaunchDaemon（`UserName`）的實際載入：需要 sudo，屬正式安裝。
6. 外送期限（release 30、postclose 240、preflight 60、drive 20、biaotai 60、mainline 30 分鐘）是候選值，要本人或審查確認。
7. MLX 模型與輸出契約。
8. 正式切換、自然觸發、consumer 回執與外部送達。

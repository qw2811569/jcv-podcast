# JP-109 Mac mini 合成驗收原始紀錄（2026-11-29）

**結論：scheduler 與 launchd 候選在 macOS 合成驗收通過；正式切換 HOLD；MLX 依賴可用，模型缺，轉錄未驗。** 本輪 `READ_ONLY` 對正式端，正式端 writes 0。未讀快照、`.env*`、token 或金鑰，未連 Drive、Notion、通知或 GCP，未安裝正式 label。

- 主機：`Mac-mini.local`，macOS 26.6.2（25G83），arm64；Node v24.13.1 arm64（libuv 1.51.0）。
- base `44aecc7411e314104372b792701e33abf77d49a4`；runtime TARGET `120da3cd7ae0771099fe41a37d108ab40c14403a`；兩版的 `deploy/systemd-user-formal/` 六個 timer 相同（`git diff 44aecc74 120da3cd` 沒有改動 timer）。

## 1. 單元與整合測試（fixture、fake clock、本機子程序）

macOS：`TMPDIR=$HOME/.cache/p3t node --test podcast/tools/macmini-lane-scheduler.test.mjs`，連跑 3 次，每次 `pass 16`、`fail 0`。

Linux（`tools/linux-test`，Ubuntu 24.04，Node 24）：

```
node --test podcast/tools/macmini-lane-scheduler.test.mjs → tests 16, pass 16, fail 0
npm run -s test:ci → tests 927, pass 927, fail 0
fast「dependency calendar」步驟同組 9 檔（含本測試）→ tests 317, pass 317, fail 0
python3 podcast/tools/runtime-manifest.test.py → OK；run-tuesday-scorecard-tick.test.py → OK；scripts/ci unittest → OK
```

## 2. 一週時槽 dry-run（`--plan`，2026-12-01～12-07，台北時間）

```
release 2016（7×288） postclose 38 recording-preflight 4 biaotai-preview 6 mainline-deadline 4 drive-receive 178（hold，不啟動）
2026-12-04 Fri 2355 release
2026-12-05 Sat 0000 release
2026-12-05 Sat 0005 mainline-deadline
```

## 3. 真 launchd 讀回（`deploy/launchd-macmini/acceptance-loopback.sh`）

拋棄式測試 label `com.jcv.podcast.jp109-acceptance` 放在 `gui/501`。執行根為 `~/.cache/jp109-acc/20261129150541/Application Support/jcv-podcast`，路徑含空白。六條 lane 都改成 fixture 命令。

- `plutil -lint`：候選 plist 與測試 plist 都 `OK`。
- `launchctl print`：`state = running`、`umask = 77`、`last exit code = (never exited)`。
- 15:10:00 台北 release 時槽：`LANE_STARTED` 在 07:10:00.047Z，`COMPLETED exit_code 0`，`descendants_remaining false`，耗時 3105 ms。fixture 讀到 `TZ=Asia/Taipei`、umask `77`，cwd 為含空白的 runtime `podcast/`。週日沒有其他 lane 時槽。
- 檔案權限：claim／running／result 與四個 log 都是 `-rw-------`。
- scheduler 的網路 socket 數（`lsof -i`）：0。
- `launchctl bootout` 後 label 已不在、scheduler 程序已不在，log 留下 `SCHEDULER_STOPPED`。測試 label 只用 bootstrap 載入，不放進 `~/Library/LaunchAgents`。
- 第一次試跑（20261129150156）也在 15:05 完成同樣流程；腳本在 `lsof` 無結果時因 `pipefail` 提早退出，已修正後重跑上面這次。

- 單一實例：同一 stateRoot 再起第二支 scheduler，回 `SCHEDULER_ALREADY_RUNNING`，exit 2。`scheduler.pid` 指向不存在或非 scheduler 的 PID 時，視為殘檔，正常啟動，`SIGTERM` 後 exit 0。

## 4. MLX 轉錄（只驗手動接線）

- 短樣本：macOS `say -v Meijia` 合成的非敏感中文 5.99 秒，16 kHz mono wav，sha256 `aadd804fb0e3dfb422b7740b95b61fe832827c7b5ff1c695d59a1453c627cf28`。
- 可用依賴（`/usr/bin/python3` 3.9.6 arm64，使用者 site-packages）：`mlx 0.29.3`、`mlx-whisper 0.4.3`、Metal `True`、GPU matmul 正常、`opencc-python-reimplemented 0.1.7`（`s2twp` 正常）、`ffmpeg` 解碼 0.028 秒。Homebrew `python3` 3.14 沒有 `mlx_whisper`。
- 模型：`mlx-community/whisper-large-v3-turbo` 不在本機 HF cache。cache 只有 `Systran/faster-whisper-large-v3` 等非 MLX 模型。
- `HF_HUB_OFFLINE=1 transcribe-mlx.py sample.wav --out-dir out`：拋出 `LocalEntryNotFoundError`，`out/` 沒有任何輸出，沒有下載。
- **未驗**：冷／熱啟動耗時、音長比、記憶體與磁碟峰值、`.mlx-turbo.srt/.txt/.json` 契約（繁中、時間碼、來源 SHA、模型識別、segment 數、拒絕覆寫）。要等模型由本人或 HA 決定備妥後才能驗。MacBook 現成入口未評估，因為 Mac mini 依賴可用，阻點只有模型。

## 5. 容量（唯讀）

- `/System/Volumes/Data`：APFS，UUID `BF5FF9EF-B5C8-4538-901A-089F1F9E7481`，Internal、Fixed、SSD，可用 32 GiB（container free 34,344,951,808 bytes）。
- `~/Library/Application Support/jcv-podcast/` 尚不存在；`JCV-Projects` 是 disk image（`/dev/disk5s1`），不列入正式容量。
- 還原需求未知，**容量未驗**。

## 6. 未驗清單

1. 快照的實際啟用清單、effective units、drop-in 與 v9 的差異（等 HA 收據）。
2. 正式容量、固定根的 owner／登入前掛載，以及還原前後的 count／bytes／SHA。
3. Drive receive 的 macOS contract 與離線驗證入口（lane `hold`）：discovery → 07 → 本機回執的端到端未跑。
4. 業務入口：VM relay 關閉、Codex 路徑、URL `.pathname` 空白，以及外送前的睡醒／時窗重驗（詳見 runbook 第 4 節）。
5. 五條共用 lane 的真入口（`run-temporary-vm-lane.mjs --mode production-vm`）在 Mac mini 上的實跑：需要正式 `.podcast-local.json` 與 pin，本輪不讀。
6. 真實睡眠／喚醒：只在 fake clock 下驗過，Mac mini 未實際睡眠。`process.hrtime` 在 darwin 是否計入睡眠，不影響判定（以觀察間隔規則為準），但未實測。
7. system domain LaunchDaemon（`UserName`）的實際載入：要 sudo，屬正式安裝，本 PR 不做；只驗了 GUI domain 測試 label。
8. MLX 模型與輸出契約（第 4 節）。
9. macOS 封包 manifest 與 materialize 流程：本 PR 不改 `deploy/vm-runtime-manifest.json`。
10. 正式切換、自然觸發、consumer 回執與外部送達。

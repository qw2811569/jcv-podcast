# JP-52 週三、週五放料停止告警

## 改檔摘要

- `podcast/tools/drive-cycle.py` 對兩日的 `STOPPED` 和 `ALREADY_STOPPED` 呼叫既有通知器。週五兩個時段各有自己的 key。只帶日期、時段、集數、停止代碼與有取得的 Google 短碼。舊收據缺短碼時不補猜。
- `deploy/drive-feed-launchd-wrapper.py` 在可信門、SUMS 與入口複驗都通過，卻讀不到設定時，兩日都走相同告警。可信門拒件仍不載入 release。原子預檢收據與中斷後不重送規則保留。
- `deploy/install-drive-feed.py` 只修正舊 state 缺設定時的警語。沿用正式 podcast 的通知設定，無須建立 state 連結。未讀寫憑證，未改 `send-ops-alert.mjs`、排程、上傳判定或 Linux 路徑。
- `drive-cycle.test.py`、`friday-flow.test.py`、`install-drive-feed.test.py` 覆蓋兩日停機、重跑去重、目錄拒件、隱私及收據。測試只用隔離資料及假傳輸。

## macOS 安裝草稿（限 HA 核准切換時執行）

1. 依 [drive-feed 安裝文件](../drive-feed-install.md) 的 SSD 流程，核對同一完整 SHA 的審查、CI 及乾淨來源。避開週三、週五 15:00–19:30，確認沒有執行中或結果待查的工作。留存舊 plist 原件、載入狀態、release SHA、目錄 pin、manifest 和 SUMS。
2. 核對正式根 `/Volumes/JCV-Projects/runtime/jcv-podcast/podcast` 是無 symlink 的實體目錄，權限為 0700 或 0755。只核 metadata。舊 state 的 `MAC_TELEGRAM_CHANNEL_NOT_CONFIGURED` 不能判定正式通道是否可用。
3. 在核准的來源目錄，以核准 SHA、現用 workspace 和 LaunchAgents 外的全新絕對路徑產生候選。先乾跑。

   ```sh
   /opt/homebrew/bin/python3 deploy/install-drive-feed.py --platform macos --dry-run \
     --repository "$PWD" --release-sha "$REVIEWED_SHA" \
     --workspace-root "$WORKSPACE_ROOT" --unit-output "$CANDIDATE_DIR"
   ```

4. 乾跑的 `PENDING_HA_INSTALL` 不可啟用。核准後移除 `--dry-run` 準備新 release 和 plist，核對目錄 pin、wrapper、manifest、SUMS、設定入口與原排程。由 HA 以原 job 身分核對 `--probe-config` 和 `--probe-launch`，通過後才替換並重載既有 LaunchAgent。保留舊 pin，不加排程。
5. 由下一次自然執行驗收。停止時比對 stdout 與 `~/.local/state/jcv-podcast/drive-feed/runs/<slot-key>.*.alert.json` 的 `notification.action`。wrapper 設定拒件另查 `preflight/<slot-key>.alert.json` 的 `receipt.notification`。通知器目前成功回 `notified`，表示傳輸接受，未證明已讀。成功後一小時內同標題與內文回 `deduped`，滿一小時可再提醒。失敗可再試。根不可用回 `root_unavailable`，程序例外查 `notification_error`。停止狀態與 exit 3 保留。

## 退回草稿

在同樣的安全時段確認無執行中工作。由 HA 停用新載入項，核對舊版目錄身分與 SUMS，還原舊 plist 原件和原載入狀態。核對舊路徑、SHA、probe 及下次觸發時間。保留 state、鎖、cutover、歷次收據與兩版 release。結果不明先讀回核對，不重傳、不清鎖。退回後週三可能再次漏報，須另看本機紀錄。

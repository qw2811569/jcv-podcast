# 既有告警與 postclose units 接線

`prepare-production-ops-units.mjs` 只準備離線安裝封包，或唯讀核對 installed／loaded 設定。它不安裝到 user manager、不啟用 timer、不呼叫 watcher／producer，也不送通知。正式 source 有新 unit 不等於已接線；正式啟用由部署 owner 沿既有維護交易另行完成。

## 準備安裝封包

先由部署 owner 封定同一 commit、runtime manifest SHA 與正式主機自己的 `.podcast-local.json` SHA。不得拿開發機 config／token 覆蓋正式機。以下 `<...>` 都由當次 native receipt 帶入，不重用歷史固定值：

```text
node podcast/tools/prepare-production-ops-units.mjs --stage <不存在的絕對封包目錄> --manifest-sha256 <當版manifest的64位SHA> --config-sha256 <正式config的64位SHA>
```

工具驗 manifest 全部 source bytes 與路徑後，在新目錄輸出六個檔案。四份 unit 原樣取自 `deploy/systemd-user-formal/`：`jcv-podcast@.service`、`jcv-podcast-postclose.timer`、`jcv-podcast-lane-health.service`、`jcv-podcast-lane-health.timer`。另產生 template 與 health service 各自的 `.service.d/runtime-pin.conf`；獨立 service 不會繼承 template pins。stdout 是路徑／SHA 收據，不含 config bytes 或憑證。封包已存在、source 漂移、缺 pin 或 symlink 路徑均拒絕。

封包不是 live installer。部署 owner 必須先完成共用 profile 兩端同 revision／SHA、native 身分、維護窗排隊、原有十 timer 及 health timer 狀態／installed units／drop-ins 備份、service 與 writer idle、原鎖與內容保全等既有前置；有未知 writer 或 drift 就停止。不得用本工具跳過這些門檻。

在既有維護交易內，僅將六個封包檔案按原相對路徑原子安裝到該主機 user unit root。既有 template pin 如含其他設定，先檢視；不得整份覆蓋而遺失非本次 ownership 設定。對既有額外 drop-in 保留原件；本工具只接受每個 service 唯一的 runtime-pin.conf，timer 不得有 drop-in。發現其他 drop-in 就停止交 owner 審查，不刪檔硬過。檔案／父目錄 alias 停止，不沿 symlink 寫入。兩個 pin 必須一致且與正式 config／manifest bytes 相符。此步尚不 enable／start health timer。

## daemon-reload 後的唯讀驗證

完成當次已授權 `systemctl --user daemon-reload`，執行：

```text
node podcast/tools/prepare-production-ops-units.mjs --verify-only --manifest-sha256 <當版manifest的64位SHA> --config-sha256 <正式config的64位SHA>
```

預設核對 `~/.config/systemd/user`；非標準 unit root 以 `--unit-root <絕對路徑>` 明確指定。工具不讀 config 原件，這兩個 SHA 必須由部署 owner 先與正式 bytes 對帳；它不能代替原 host／mode／config／source gate。

唯讀驗證要求六檔 disk bytes exact，十 lane 與 health service 的雙 pin／通知隔離環境與 ExecStartPre／ExecStart／ExecStopPost exact，且忽略 watcher hook 錯誤的語意不變；兩個 timer 的 loaded target 與補跑／5min schedule exact，`NeedDaemonReload=no`。只發十三次 `systemctl --user show`，加一次 `show-environment` 唯讀 manager 環境檢查；回報安全狀態／NextElapse，不輸出原 Environment 或 manager 值。loaded Environment 必須完全等於 source 的全部 Environment 加兩個 pin，未知 key／不同值均拒絕；service 的 DropInPaths 必須只有 template 或 health 自己的 runtime-pin.conf，timer 必須無 drop-in。manager 環境任何 PODCAST_*／TELEGRAM_* key 都拒絕，避免停用 Telegram、換 chat 或改 envFile 的繼承值繞過 unit Environment 讀回；不自動清理 manager 環境。Exec 同時核 path、argv 與 ignore_errors。原 source 的週三／五補跑時格、18:00 末輪及日期／雙市場 gates 不變。

再依既有流程跑全部十 lane `run-temporary-vm-lane.mjs --mode production-vm --verify-only <lane>`，逐一解析 `.ok === true`；健康檢查的 production gate 走同一個 postclose lane gate，不能直接執行 watcher 充當唯讀驗證。保存 loaded readback 與原內容／dirty／鎖保全證據後，才由 owner 按當次授權恢復十 timer 原狀並啟用既有獨立 health timer。保留 enable/active 及 NextElapse 原生收據；工具不替 owner 啟用。

## 真案例與回退

- 自然 lane 連敗需保留 invocation、原 exit 與 watchdog receipts；官方 pending／真 flock busy 要有當輪證據並保持靜默，有效錄音停止錄前催促。不要為測試製造節目故障。
- 真 Telegram 只用既有 channel 與主機本地憑證，記 transport accepted、同事件去重、實際恢復後新故障可重送。accepted 不等於本人已讀；本工具無法證明 transport 成功。
- 下一個真交易日核官方待料→後輪成功、完整年份／星期與雙市場 gate、既有 witness 未覆寫；18:00 仍缺料時另核具名提醒。沒有自然案例就維持待驗證，不造成功。
- 若 source／loaded／gate 不符，維持新 health timer 未啟用；保留失敗原件。只在既有 writer idle 與本次維護權限仍成立時，還原本次備份的 installed units／drop-ins（原缺檔則還原缺檔），daemon-reload、讀回舊 pins／十 gate，再精確恢復原 timer 狀態。不回灌節目 runtime、不刪鎖、不修改已錄／發布事實。

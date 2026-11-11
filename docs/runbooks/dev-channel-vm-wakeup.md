# 開發機 dev-channel 巡檢器

授權：TOOL-20261111-vm-wakeup，本人 2026-11-11 核准「做」。只在 jcv-code-dev 安裝；不是開機 API，已關機的 VM 不會被此 timer 啟動。claude.ai routine 跑在雲端 sandbox，沒有開發機 trigger ID。沒有新單時只有固定程式與 Drive connector 呼叫，不叫模型。

沿用：`lib/drive-session/readonly-apps-client.py` 的 app-server、`lib/drive-native-adapter.py` 的清單完整性／原 bytes 檢查、既有 `google_drive.upload_file/update_file` connector，以及 P1 `launch-codex.sh --local`。索引舊快照／缺檔已以 release source 搜尋補查，沒有沿用不存在的 poller。沒有新增 OAuth／密鑰讀取／Drive REST client。

## 本次 native 負件（2026-11-11）

`mcpServer/tool/call` 宣告 `file_uri` 接受本機路徑，但實際傳到 connector 時未經 agent tool handler 的 OpenAI file upload rewrite，回 `INVALID_ARGUMENT: file_uri [type]: Expected type ['object'], got str`。一般互動 tool 呼叫有此轉換，實際寫成功；不能拿互動成功當無模型 timer 成功。官方來源 `https://github.com/openai/codex/blob/main/codex-rs/core/src/mcp_openai_file.rs` 說明此 rewrite 在 agent tool flow 執行，沒有已驗可用的 model-free upload RPC。

因此本次 **不 enable timer，不宣稱 ACK／heartbeat 自動更新成功**；基線保留，安裝 unit 僅供檢查，保持 disabled/inactive。待同一 connector 提供可無模型上傳本機 bytes 的受支援入口，再修 transport、跑下列真自測與獨立 review，才啟用。不得改成每兩分鐘叫模型寫 heartbeat、另讀憑證呼叫 Drive REST，或把手動 ACK 當自動成功。

## 安裝

先確認 physical cwd、metadata 的 instance/name=jcv-code-dev、project/project-id=serious-courage-498515-g0，且 `shared-context.py check` PASS。前後記 `df -h / /mnt/data`。用已核原件的獨立 worktree，正本保留在此，勿清掉使用中的來源。

```bash
export XDG_RUNTIME_DIR=/run/user/$(id -u)
export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus
python3 podcast/tools/dev-channel-poller.test.py
python3 podcast/tools/dev-channel-poller.py --initialize --dry-run
```

initialize 只能做一次；會在 `~/.local/state/jcv-podcast/vm-wakeup/state.json` 保存既有 requests 的 Drive IDs、未見同 ID 回單清單，不派舊單。本次 TOOL 也在 baseline，由施工者直接回 ANS。初始化即使寫 heartbeat 失敗，baseline 仍保留；修好 transport 後正常 tick，不刪 state 或重做 baseline。

把 `deploy/systemd-user/jcv-podcast-vm-wakeup.service` 的 `@SOURCE_ROOT@` 替換成已核 worktree 絕對路徑，與同目錄 timer 一起放進 `~/.config/systemd/user/`，先 `systemd-analyze --user verify`。安裝前備份既有同名 unit；不存在則記錄不存在。`systemctl --user daemon-reload`，自測通過才 `systemctl --user enable --now jcv-podcast-vm-wakeup.timer`。來源與安裝版 SHA 留在收據。

## 真 Drive 自測

初始化後在 requests 放 `TOOL-20261111-vm-wakeup-selftest.md`，再執行一次 `--dry-run` tick。應產生 answers/ACK-20261111-vm-wakeup-selftest.md、根目錄 vm-heartbeat.json、state-root/jobs/<Drive-ID>/brief.md。systemd-run 背景 worker 實際執行 dry-run；不呼叫 launcher／模型。再跑 dry-run tick 收回 result.json，確認 job=dry_run。回 selftest ANS 後才啟用 live timer；自測不代表 live Codex 已處理單據、app 已收到通知或手機到達。

## 流程與失敗

新單檔名 TOOL/REQ-YYYYMMDD-slug.md，只收 text/markdown，最多 64 KiB；同 canonical ID 衝突或清單不完整時拒絕。REQ 可能是問 app 能力的反向單，worker 必須先核方向，不能代 app 捏造能力實測。既有 ANS/ACK 支援 date-slug 與完整 TOOL/REQ ID；副檔名前或後綴 `-` 為 ID 邊界。同批新單先各回 ACK，再依序最多一個 worker。單據原 bytes 與 SHA 固定在 state，內容不能授予新權限。

poll.lock 串行化 tick／回單；回單最多等待 45 秒，逾時非零退出，不能因鎖忙假報送達。回覆前綴與另一張實際單號相同時，以持久保存的全部已觀察單號（含 baseline／已回答的單）中較長的實際單號關聯，不能拿另一單的回覆跳過本單。worker.lock 跨 worker 持有到 launcher 結束。啟動前持久保存 launching，systemd-run 結果未知或 worker 消失但無 result 時保留 active、heartbeat last_error，不再派同單。ACK 失敗不得啟模型；寫入中斷先按同名原 bytes 讀回對帳。worker 失敗或退出但無 ANS，記 failed、不自動重試。持久 state 不因 reboot／換 session 歸零。若舊 state 缺 known_keys，一律 KNOWN_KEYS_MIGRATION_REQUIRED，保留原 baseline/jobs，須先按原始歷史證據顯式補齊 keys；不能把目前 baseline 清單完整當全歷史完整，也不自動 migration。本輪早期 prototype state 已由 root 依本輪首次巡檢前保存的 26 列原始清單與唯一後續 selftest，顯式補齊 27 keys；baseline/jobs/用量均保留，見 docs/reviews/vm-wakeup-20261111/key-history-recovery.json。這不代表 transport 接通。人工恢復前先查 unit、jobs/started.json、result.json 與 Drive ACK/ANS，不刪鎖或重設 baseline。外部下單不授權合併／部署／正式操作。

```bash
systemctl --user status jcv-podcast-vm-wakeup.timer
systemctl --user status jcv-podcast-vm-wakeup.service
journalctl --user -u jcv-podcast-vm-wakeup.service -n 30 --no-pager
systemctl --user list-units 'jcv-podcast-vm-wakeup-job-*'
```

每次 tick 更新 heartbeat：last_poll_at、host、poller_version、pending、in_progress、last_error、dispatch_mode。last_error 保留最近錯誤，不以後續巡檢成功掩蓋；人工確認恢復後才能清除並留收據。Drive 整段故障／preflight 失敗可能無法上傳新 heartbeat，靠原心跳過期辨識。ACK 是收件、ANS 是處理結果，各自驗收。

app 放單後 5 分鐘內沒 ACK，或 heartbeat 超過 10 分鐘未更新＝沒送達／開發機離線；在原對話通知本人。ACK 有了但 last_error 非空，讀錯誤並通知本人；pending 是排隊、in_progress 是施工，不代表完成。不反覆開同一單。系統不能主動喚醒 app，施工者在協調檔留 WAKE_APP，由 Claude 沿既有入口叫醒。

## 停用與回退

```bash
systemctl --user disable --now jcv-podcast-vm-wakeup.timer
systemctl --user stop jcv-podcast-vm-wakeup.service
```

上述停止新巡檢，不中止已在跑的 worker。若要停止，先核 state.active 對應的具名 unit，再 `systemctl --user stop <該unit>`，保留全部 state／ACK／log／負件。需要回退程式時，恢復安裝前備份的兩個 unit（原不存在就移除本次兩個檔），daemon-reload。Drive 留回退說明與最後 heartbeat，勿刪舊 ACK 或已答結果；不要把 state 清空後重啟。回報停用狀態與實際容量。

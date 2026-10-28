# IMAP Telegram sender 交付

2026-10-13(Tue)。本次入口授權：任務 brief 引用 IMAP-R016（P4 帳本第 16 行）；本任務未讀寫 P4 checkout，也未另造裁示。共用環境 revision 13 / check PASS；physical repo `/home/chenkuichen/app/jcv-podcast`，VM metadata 與 hostname 均為 `jcv-code-dev`。範圍是開發機新增程式與假 transport 驗證。

**程式與本機測試完成；未部署、未送任何真實訊息、未做本人實收驗收。** 本機設定 `--check` 回 `ready / available:true`，只證明能讀現有 P3 設定及憑證，沒有 Telegram API 呼叫。單純 CLI 不能隔離同 Unix 帳號的檔案讀取，因此另交付 P3 Unix socket broker；P4 硬隔離驗收仍須完成下方不同帳號／socket 權限接線。

## 給 P4 可直接轉貼

P3 已提供本機 IMAP sender。隔離入口完成接線後，P4 用自己的 Unix 帳號呼叫 `node /home/chenkuichen/app/jcv-podcast/podcast/tools/send-imap-alert.mjs --socket /run/jcv-imap-alert/sender.sock --event-id deadline-missed:early:2026-10-13 --text-file /absolute/path/alert.txt`；也可用 `--stdin` 取代 `--text-file`。`--check --socket /run/jcv-imap-alert/sender.sock` 唯讀檢查 P3 設定，傳送參數再加 `--dry-run` 可驗輸入／去重／額度且不送、不寫帳本。eventId 是 1–160 個 ASCII 字元，第一字元須英數，其餘可用英數、底線、冒號、點與連字號；同一事件 ID 永久只嘗試送一次。文字上限 3893 個 UTF-16 code units，加固定前綴「【產業地圖】」後總長不超過 3900；UTF-8 純文字、不可有控制／bidi 字元，不啟用 HTML／Markdown parse_mode。stdout 僅一行安全 JSON，exit 0 為 sent／deduped／dry_run／check-ready，exit 2 為 error，exit 3 為 disabled，exit 4 為 rate_limited。sent 只代表 Telegram transport 接受，deduped 要看 prior_status；claimed／error 代表前次結果不確定或失敗，不可當成本人實收。P4 不傳 bot token、chat id、env_file 或其他憑證，也不讀 P3 收據目錄。此 socket 尚未啟用；目前只能用 P3 本機 `--check` 或 `--dry-run` 驗證。

## 入口與配置

新增程式：

- `podcast/tools/send-imap-alert.mjs`：P3 直接 CLI／import API，也可用 `--socket` 作為 P4 client。CLI 不能覆寫 podcast root、env_file、bot 或收件人。
- `podcast/tools/serve-imap-alert.mjs`：P3 持有的 Unix socket broker；僅接受 check／send／dry_run 以及 event_id／text，拒絕 RPC 的額外欄位。
- `podcast/tools/lib/imap-alert-client.mjs`：Unix socket RPC client，不讀 credentials；回覆有欄位／值白名單，不能轉印任意 socket JSON。

沿用 `lib/telegram-channel-config.mjs` 與 `lib/telegram-transport.mjs`，與 production-notify／send-ops-alert 是同一組實作。讀 `podcast/data/production-notify/telegram-channel.json` 所指定的原 `env_file`，以空 env 讀 credentials，刻意禁止 P4 環境變數換 bot 或收件人。不修改原設定、憑證與 production-notify 的 state/log。

旗標不存在或 `enabled:false` 回 disabled；設定壞掉、原 env_file 缺件／讀不到／缺 token 或 chat 回 error。`PODCAST_DISABLE_TELEGRAM_ALERT=1` 或 `PODCAST_DISABLE_IMAP_ALERT=1` 停用。dry-run 不讀 credentials；通道可用性要另跑 check。

P3 直接使用範例（本次只執行 check，以下 dry-run／傳送範例未拿真訊息實跑）：

```bash
node /home/chenkuichen/app/jcv-podcast/podcast/tools/send-imap-alert.mjs --check
node /home/chenkuichen/app/jcv-podcast/podcast/tools/send-imap-alert.mjs --event-id earlyMismatch:2026-10-13:episode1 --text-file /absolute/path/alert.txt --dry-run
```

eventId 由 P4 依「事件種類＋資料日＋本次事件序號」穩定產生；重複輪詢不能換 ID。恢復使用另一個 ID，再次故障使用新的事件序號。deadline missed、earlyMismatch、到期、連續失敗與恢復沿本人授權送；可選摘要由 P4 明確啟用，本次未新增任何摘要／監看 timer，也不由 sender 判定交易日或期限。

## 去重、限速與收據

- 收據位置：`podcast/data/imap-alerts/events.jsonl`，append-only；固定欄位含 schema、event_key（eventId 的 SHA-256）、text_sha256、at（ISO 年月日）、status，以及安全 error／semantics 或 retry_after_seconds。無原 eventId、文字、token、chat id、env_file、API URL。
- 目錄建立為 0700，帳本與 `sender.lock` 為 0600。runtime state 不放 review／暫存，也不列為部署 pin。本次未建立真實 `data/imap-alerts/`，測試收據只在隔離 `/tmp` fixtures。
- 全部 IMAP 呼叫共用一把 OS FD lock：Linux flock／macOS lockf；busy 回 error/BUSY，P4 可稍後用原 eventId 重試。SIGKILL 後 kernel 釋放鎖，不刪鎖、不以時間搶鎖。macOS 分支沿既有模式，這次 native 驗證僅 Linux。
- transport 前先 append claimed，fsync 帳本與目錄。sent／error 後追加結果，不覆寫舊行。跨程序同事件及不同事件均受同把鎖保護。
- claimed、sent、error 都永久消耗該 eventId；包括 timeout／network error／claim 後程序中斷。Telegram 不提供此介面的冪等保證，因此選擇 at-most-once 嘗試，**不能保證每個事件都實收，也不能自動重送 ack 不確定事件**。需要人工查核後另發事件時，用明確新的事件序號，不刪帳本。
- 額度是所有 IMAP 事件共用的 rolling 60 分鐘最多 6 次、rolling 24 小時最多 30 次；失敗／中斷的 claimed 也計次。跨台北午夜不重置；不計原 Podcast 通知。
- 超額追加 rate_limited 記錄並回 retry_after_seconds；不消耗該 eventId，下次可重試。deduped 不追加記錄、不計額度。dry-run 完全不寫，但會唯讀回報去重／限速結果。
- 壞帳本、未完整 JSON 行、symlink state／ledger、未來收據（時鐘倒退）一律 fail closed。不得刪帳本來恢復傳送。
- 普通傳送 stdout 範例：`{"status":"sent","event_key":"<64字元SHA256>","error":null,"semantics":"transport_accepted_not_read"}`。沒有原 eventId，P4 以自己呼叫的 ID 對應結果。

## 不同帳號的隔離接線（待辦，未執行）

P4 與 P3 若同為 `chenkuichen`，任何 helper 都無法保證 P4 讀不到該帳號的 0600 憑證。可交付的隔離路徑是：broker 在 P3 帳號跑；P4 監看在另一個 Unix 帳號跑；兩者只共用一個 socket 專用群組，P4 不加入 P3 原檔案群組、不取得 P3 UID／sudo／proc 讀取權限。

建議 systemd system service 模板如下，**目前未安裝**。接線人須先核定專用群組與 P4 帳號，建立 P3 持有的 0700 `data/imap-alerts/`，再由現有授權流程安裝；不要把 P3 credentials 複製進 unit 或 P4。Node 的絕對路徑為本次開發機實際路徑，其他主機部署前須重新確認。

```ini
[Unit]
Description=P3 IMAP Telegram broker
After=network-online.target

[Service]
Type=simple
User=chenkuichen
Group=imap-alert-callers
WorkingDirectory=/home/chenkuichen/app/jcv-podcast
RuntimeDirectory=jcv-imap-alert
RuntimeDirectoryMode=0750
UMask=0077
ExecStart=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node /home/chenkuichen/app/jcv-podcast/podcast/tools/serve-imap-alert.mjs --socket-file /run/jcv-imap-alert/sender.sock
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=read-only
ReadWritePaths=/home/chenkuichen/app/jcv-podcast/podcast/data/imap-alerts
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6

[Install]
WantedBy=multi-user.target
```

broker 將 socket 設 0660；父目錄須 P3 owner、socket 專用群組、0750，P4 能穿越及連線但不能改 socket 路徑。broker 不自動刪既有 socket；殘 socket 需先確認無活程序再由 operator 處理。RPC 每請求 16 KiB、每回覆 4 KiB、最多 16 連線／4 排隊請求；client 15 秒 timeout。broker 不開 TCP。

隔離驗收須以實際 P4 UID 證明：能連 socket、不能讀原 env_file／旗標及 IMAP 帳本，不能替換 P3 設定／socket；接線測試仍先用假 transport。以上 native 帳號／服務驗收尚未做，本次 socket 測試是同 UID 的功能 fixture，不能拿它宣稱隔離已驗收。

## 測試與 pin

先 red：`red-test.log`（sender 尚未存在，ERR_MODULE_NOT_FOUND），`red-broker-test.log`（broker／client 尚未存在，exit 1）。再 green：新增 sender 17 項＋broker 5 項，以及既有通知相關 102 項，共 **124/124 PASS，0 skipped，exit 0**；證據 `green-tests.log`。

```bash
node --test podcast/tools/send-imap-alert.test.mjs podcast/tools/imap-alert-broker.test.mjs podcast/tools/lib/production-notify-telegram.test.mjs podcast/tools/lib/telegram-channel-config.test.mjs podcast/tools/send-ops-alert.test.mjs podcast/tools/podcast-friday-drill.test.mjs podcast/tools/run-podcast-production-tick.test.mjs podcast/tools/lib/production-lock.test.mjs podcast/tools/lib/research-mainline-preflight.test.mjs
```

測試包括 fake transport／fake HTTPS 的真正 Telegram transport 路徑、兩個 CLI 子程序透過 socket 去重、持鎖子程序 SIGKILL 後的釋鎖與 claim 去重、rolling 額度、失敗計次、corrupt ledger、symlink、輸入／UTF-8／長度限制、唯讀 check／dry-run、RPC 不允許覆寫設定、timeout／惡意回覆遮蔽。全部無真實 Telegram 發送。

本機 `config-check.json` 記錄 `ready / available:true / configuration_only_no_network`；env_file 權限唯讀檢查為 0600，未輸出路徑、token 或 chat id。這不證明本人實收。

`runtime-pins.json` 列完整 SHA-256。請由主責新增下面三個 runtime pin，並保留既有兩個依賴 pin：

| 類型 | 路徑 |
| --- | --- |
| 新增 | podcast/tools/send-imap-alert.mjs |
| 新增 | podcast/tools/serve-imap-alert.mjs |
| 新增 | podcast/tools/lib/imap-alert-client.mjs |
| 既有、不變 | podcast/tools/lib/telegram-channel-config.mjs |
| 既有、不變 | podcast/tools/lib/telegram-transport.mjs |

要加進 `test:podcast-runtime` 的測試檔名：

- `podcast/tools/send-imap-alert.test.mjs`
- `podcast/tools/imap-alert-broker.test.mjs`

本次沒有改 `package.json`、`deploy/vm-runtime-manifest.json` 或其他人的 dirty 檔，沒有 commit／push、部署或正式機操作。此 delivery 即本任務的精簡交接，不寫外部 P1 checkout。

## 剩餘驗收

1. 主責把上列兩個測試加入固定清單、三個 runtime 檔加 pin，再驗正式候選包的 import closure／完整 runtime gate。
2. 接線人確認 P4 與 P3 不同 UID，安裝 socket 入口與權限，完成實際 P4 帳號的隔離與假 transport 驗收；不可讓 P4 直接以 P3 UID 讀 credentials。
3. 本人同意後由 Claude 執行一次本人實收測試，保留 transport 結果及本人回覆；本次沒有做，也不由 Codex 自動送。
4. P4 自行接監看事件、穩定 eventId、退出碼處理與 retry_after_seconds。對 error／claimed 的 deduped 不標為成功告警；摘要／排程不在本次 scope。

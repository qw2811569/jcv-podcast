# 製作通知 held／unknown 人工恢復

適用 `production-notify.mjs` 的主通道、secondary／isolated worker、health 通道。此頁與 CLI 只供已授權的 operator 在原主機操作；本 PR 沒有授權正式機操作。CLI 不載入 credentials、不送通知、不呼叫模型、不改內容或 Drive／Notion。

## 狀態與告警

- `sent` 只證 transport 接受，語意為 `transport_accepted_not_read`，不證本人已讀。
- transport 前先存 `pending`；sender 被殺會保留 pending 與鎖。`TIMEOUT`、`NETWORK_ERROR`、`TRANSPORT_THREW`、`SECONDARY_DEADLINE` 均視為 unknown，同 signature 不自動重送。
- primary `send_unknown` 或 `NOTIFY_LOCK_BUSY` 轉為 `action=held`。`held-alerts/` 以 key＋signature 原子建立首次告警紀錄。首次 `alert_required=true`，tick 回 3 請 shell 發通用告警；後續 `false`，卡關 tick 回 4，已完成 lane 不再因相同 held 回 3。這是告警去重，不代表 unknown 已送達。CLI ack 不刪告警原件；新 signature 自有首次告警。
- secondary 的 12 秒 deadline **包含取鎖等待**。沒取到鎖不呼叫 transport、不製造 pending，也不移鎖；有開始傳送但逾時就存 `unknown/SECONDARY_DEADLINE`。晚到的 sent 不會覆寫 unknown。unknown 的 failed_sends 不增加；明確拒絕仍沿既有重試節奏。

## 1. 先查原件與程序

以下 `PODCAST_DIR` 必須是所在主機的真 podcast 目錄；不要照抄其他 VM 路徑。`inspect` 只印 key、signature、outcome、semantics、時間、鎖路徑與 PID 存活狀態，不印訊息本文或設定／env。

```bash
node podcast/tools/podcast-notify-recovery.mjs inspect --podcast-dir "$PODCAST_DIR" --key preflight:ep69
node podcast/tools/podcast-notify-recovery.mjs inspect --podcast-dir "$PODCAST_DIR" --key preflight:ep69 --scope secondary --channel telegram
```

以回傳 PID 在同一 host 查 `ps -p PID -o pid,ppid,lstart,etime,args`、`readlink /proc/PID/cwd`，再按原 operator 流程停妥 producer／timer、所有 sender／isolated worker，確認沒有在途傳輸。不要輸出 `/proc/PID/environ`、token 或 credentials。PID 還活著／可能重用／無權核對，一律保持鎖；鎖年齡不構成移除理由。不讓自動排程與人工恢復同時執行。

保存非秘密查核原件於 `EVIDENCE_FILE`（絕對路徑、regular file、≤1MiB）。它應記 host、查核時間、程序與 transport／接收端查核依據，不含秘密。不確定送達就維持 unknown；重新送一則測試訊息不能證明舊訊息被拒絕。

## 2. 只在原 PID 確實不存在時明確移鎖

```bash
node podcast/tools/podcast-notify-recovery.mjs release-lock --podcast-dir "$PODCAST_DIR" --key preflight:ep69 --expect-pid PID --quiesced --evidence "$EVIDENCE_FILE"
```

secondary 加 `--scope secondary --channel telegram`；若死在 state merge 鎖，先 inspect／release `--scope state`，其餘參數相同。health 使用原 key `health:INCIDENT_KEY` 與 secondary scope。CLI 核 exact PID、`kill(pid,0)` 必須回 ESRCH、移除前再比 inode／bytes；活 PID、EPERM、無效／symlink 鎖拒絕。`--quiesced` 是 operator 已停妥程序的明示聲明，CLI 不代停服務、不殺程序、不按 PID／時間自動搶鎖。

移鎖不修改 pending／unknown，不重送。若 sender 正在同步寫鎖時被殺，留下空鎖或非 PID 內容，CLI 會拒絕；保存原 bytes 並交原 owner 做具名修復，不猜 PID。

## 3. 依接收端證據 ack unknown

重新 inspect 取當版完整 64 位 signature。只有確認 transport 接受才用 `accepted`；只有確認未接受才用 `not-accepted`。未能判定就不 ack，也不把「手機沒看到」當拒絕證據。

```bash
node podcast/tools/podcast-notify-recovery.mjs ack-unknown --podcast-dir "$PODCAST_DIR" --key preflight:ep69 --signature SIGNATURE --resolution accepted --quiesced --evidence "$EVIDENCE_FILE"
node podcast/tools/podcast-notify-recovery.mjs ack-unknown --podcast-dir "$PODCAST_DIR" --key preflight:ep69 --scope secondary --channel telegram --signature SIGNATURE --resolution not-accepted --quiesced --evidence "$EVIDENCE_FILE"
```

ack 使用同一 key 鎖；primary 再取 state merge 鎖，不等待、不搶占。只接受 exact signature 的 pending／unknown（含舊版 failed＋未知錯誤）。`accepted` 改為 sent 但仍不證已讀；`not-accepted` 改為 failed／`OPERATOR_CONFIRMED_NOT_ACCEPTED`，下一個原排程才可合法重試。CLI 本身永不送出。primary 與 secondary 收據必須各自查核／ack，不互相代證。

每次移鎖／ack 先寫 `data/production-notify/recovery/UUID.json` 的 PREPARED 原件，包含舊收據、evidence path／SHA256，再執行修改並寫 APPLIED。失敗時保留 PREPARED，由 operator inspect 現況與 audit 再判斷，不盲目重跑。回退也須依這份 before 與當版 signature 人工裁定，不直接覆蓋整個 state.json。恢復後 inspect 讀回 audit／狀態，再按原 operator 流程恢復排程；不把 CLI exit 0 當手機已到達。

## preflight 原件根目錄

owner receipt 與其 source 的允許根為 host-local `ownerDependencyPath` 的父目錄；candidate 的允許根為 `candidateStatePath` 的 `../../..`（候選根，結構 `ROOT/epN/rR/delivery-state.json`）；canonical 僅在 podcastDir 下。設定的根先 realpath，原件 realpath 必須落於該根內。祖先 symlink 或根內 alias 可以使用，指向根外的 symlink 拒絕，原件仍須 regular file 且≤1MiB。owner 若採外部對話原件，應由原 owner 將批准的非秘密原件與收據置於同一批准根；缺件維持 UNKNOWN，不推定本人未回答。

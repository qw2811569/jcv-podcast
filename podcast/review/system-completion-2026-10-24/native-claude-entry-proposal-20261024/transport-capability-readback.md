# Native transport 能力只讀盤點

狀態：READ_ONLY_CAPABILITY_NOT_NATIVE_SCHEDULE_CREATED。觀察 UTC：2026-10-24T14:19:11.366310+00:00。

本人已選原生排程＋手機互動；每 run 新 session 允許，max writer=1。三步與 Drive echo 16 checks 保留完成，不重做；P2 手機站選配。既有單一 Code Cloud session_01F2FuA8tiJ6Ssfsa5Vph4yw 不是 Cowork scheduled-task 收據。

## 已有與缺少

- RootR2 `podcast/tools/ep65-distribution.py:282` 的 `Rclone.call/lookup/verify_remote` 已有 copyto、lsjson、cat 與完整遠端 bytes/SHA 核對；目前 CLI/config 固定 EP65。`backup-raw.mjs` 有 rclone copy/check，但用途是 raw backup。兩者可重用 transport，未接成 C08 generic packet/raw3。
- C08-native-web-20261024 現有往返走本對話 Drive app connector：upload_file、list_folder、get_file_metadata、fetch(download_raw_file=true)。這不是 P3 headless credential。未驗得 C08 的 rclone_binary/rclone_config 實體設定，本機 PATH 未找到 rclone；未執行 provider。
- `lib/podcast-web-session.mjs` 有 inspectWebNormalSource、exportWebNormalPacket/readWebNormalPacket、stageWebNormalRaw3/readNormalLineage；固定 authority 與 r0/r1 reservation 保留。WEB_NORMAL_ENABLED_BY_DEFAULT=false，planCanonicalCutover 仍 canonical_consumer_enabled=false/WAITING；不能冒採用。
- `cowork-session-guard.mjs` 的 acquireGuard/releaseGuard 是同集實體互斥，run-podcast-inbox-job 既有 consumer 使用它。尚無 native run 開始前的 Drive request→VM guard grant/BUSY→packet 回覆接線；raw3 reservation 不是寫稿前 writer grant。
- P1 既有 scripts/launch-claude.sh 呼叫原生 Claude Code CLI；installed OpenCLI 的 Claude adapter 只有 ask/detail/history/new/read/send/status，未提供 Cowork scheduled-task API。建立與讀回原生任務仍需已登入 UI 能力；未猜 endpoint、未呼叫 Cloud/Claude。

## 設定與變數名稱（沒有 credential 值）

- P3 主樹設定：`/home/chenkuichen/app/jcv-podcast/.podcast-local.json`；欄位 workspaceRoot、envFile。
- 明示 workspace 路徑：`/home/chenkuichen/app/test`；env file 路徑：`/home/chenkuichen/app/test/.env.local`。
- workspace-roots.mjs 的入口變數：PODCAST_WORKSPACE_ROOT、PODCAST_ENV_FILE。
- Rclone config 欄位：rclone_binary、rclone_config、remote、folder_id；CLI --rclone-bin、--rclone-config。現有 operator 變數名 EP65_EXISTING_RCLONE_BINARY、EP65_EXISTING_RCLONE_CONFIG；未填值、未讀 credential 檔。
- Backup 入口變數：PODCAST_RAW_REMOTE；不是 C08 exchange 設定。
- P1 launcher 相關變數名：MODEL_HANDOFF_WORKSPACE_ROOT、MODEL_HANDOFF_RUNTIME_ROOT、CLAUDE_MODEL、CLAUDE_LOCAL_OUTPUT_FORMAT。env file 內可見 Bridge 變數名 AGENT_BRIDGE_REMOTE_URL、AGENT_BRIDGE_REMOTE_TOKEN、AGENT_BRIDGE_REMOTE_DEFAULT、AGENT_BRIDGE_DASHBOARD_PIN；僅列名稱，未輸出值。

## 現有 Browser Bridge metadata

依 installed OpenCLI daemon.js 的既有 GET /status，對 http://127.0.0.1:19825/status 帶 X-OpenCLI:1 讀取；這是 CSRF 識別 header，不是登入 credential。以下是本次 response 原值：

```json
{
  "ok": true,
  "pid": 3920819,
  "uptime": 798214.057619891,
  "daemonVersion": "1.8.3",
  "extensionConnected": false,
  "profileRequired": false,
  "profileDisconnected": false,
  "profiles": [],
  "pending": 0,
  "commandResultUnknown": 0,
  "memoryMB": 42.8,
  "port": 19825
}
```

extensionConnected=false、profiles=[]、pending=0；controller 仍看不到本人已登入 Claude UI。沒有開 browser/tab、doctor、重啟、安裝、升級或搬 cookies。

## 最小接線方向，尚未執行

沿現有 P3 producer/guard 補 request→grant/BUSY，grant 綁實際 subject/packet/owner 後才啟 native authoring；同 intent/session 更換不得重設 r0/r1。將既有 bounded transport 接 packet export 與 raw3 staging，保完整原始 bytes、Drive IDs、mapping/readback 與同 authority。canonical consumer 的同 lineage 採用是另一個明示缺口，不能複製 raw3 另開額度。原生排程待已登入 UI 能力建立並讀回，不能由 Code Cloud 或此盤點代稱已建。此方向不新增登入站/平台，不暗塞 S2 X source scope，不代本人採用。

本次只新增本盤點與配對 pins；0產品/tests/index/refs變更、0外送/新Claude/Cloud/Pi/provider。原 proposal.md、pins.json、owner-route-choice.json 保原。因既有 pins.json 已存在，新增配對檔名 transport-capability-readback.pins.json，避免覆寫。

# 開發機 dev-channel 巡檢器

授權：TOOL-20261111-vm-wakeup，本人 2026-11-11 核准「做」。只在 jcv-code-dev 安裝；不是開機 API，已關機的 VM 不會被此 timer 啟動。claude.ai routine 跑在雲端 sandbox，沒有開發機 trigger ID。沒有新單時只有固定程式與 Drive connector 呼叫，不叫模型。

沿用：`lib/drive-session/readonly-apps-client.py` 的 app-server、`lib/drive-native-adapter.py` 的清單完整性／原 bytes 檢查、既有 `google_drive.upload_file/update_file` connector，以及 P1 `launch-codex.sh --local`。索引舊快照／缺檔已以 release source 搜尋補查，沒有沿用不存在的 poller。沒有新增 OAuth／密鑰讀取／Drive REST client。

## 第一輪 native 負件（保留）

`mcpServer/tool/call` 宣告 `file_uri` 接受本機路徑，但實際傳到 connector 時未經 agent tool handler 的 OpenAI file upload rewrite，回 `INVALID_ARGUMENT: file_uri [type]: Expected type ['object'], got str`。一般互動 tool 呼叫有此轉換，實際寫成功；不能拿互動成功當無模型 timer 成功。官方來源 `https://github.com/openai/codex/blob/main/codex-rs/core/src/mcp_openai_file.rs` 說明此 rewrite 在 agent tool flow 執行，沒有已驗可用的 model-free upload RPC。

第一輪因此維持 disabled/inactive；互動成功不代自動成功。第二輪本人授權採下述方案 c，保留負件、baseline、jobs 與累計用量，不重設狀態。

## 第二輪：無模型讀取，新單單次模型寫入

2026-11-11(Wed) 原生 inventory 共 45 個 Drive 工具；完整清單與 inputSchema 在 [connector-native-tools-r2.json](../reviews/vm-wakeup-20261111/connector-native-tools-r2.json)，互動工具宣告另存 connector-tools-r2.json。create_file 只有原生 Workspace 類型與標題；upload/update 需要 file reference，沒有 raw text content 參數。batch_update_document 可寫原生 Doc，不能保留既有 .md/.json 的原 bytes／檔案 ID。

同版 codex-cli 0.167.1 的 106 個公開 RPC 方法及 attachment schema 見 [rpc-schema-r2.json](../reviews/vm-wakeup-20261111/rpc-schema-r2.json)。沒有公開的上傳／file-reference RPC；thread/attachment/add 的輸入輸出只是 thread 的 arbitrary payload，ephemeral thread 測試回 -32602，未取得 file reference。該次錯誤本身不證明所有 attachment 用途均不可行；結論限於目前公開介面沒有可接本流程的受支援入口。

CLI 正常 tick 採 model-writes：每 2 分鐘只讀 requests/answers、更新本機 heartbeat.json；沒有新單就沒有 Drive 寫入、沒有模型。新單 durable queue 後最多啟一輪既有 launcher，由該輪 Codex 用互動 connector 寫 ACK，跑 --verify-ack-job 逐 bytes 核回，才處理原單。該輪附帶更新一次 Drive heartbeat 快照，再寫 ANS；--verify-delivery-job 核 ACK／heartbeat／ANS。worker 結束還會獨立讀回；exit 0 而 bytes 不符仍記失敗，不重派。舊 --answer-job 仍是原無模型上傳入口，不能在此方案使用。

**定時 Drive 心跳未啟用，等本人選擇成本／頻率。** vm-heartbeat.json 的 publication_mode=per_request_only、periodic_drive_heartbeat=false；它是新單附帶快照，閒置時不刷新。不能再用「10 分鐘沒刷新」單獨斷言離線。放新單後 5 分鐘沒 ACK，先按未確認送達處理並在原對話回報；啟動模型也可能超過 5 分鐘，不能據此肯定 VM 關機。ACK 只代表收件，ANS 才是結果。本機持續心跳位於 ~/.local/state/jcv-podcast/vm-wakeup/heartbeat.json，app 無法直接讀它。

成本的假設、每日次數及官方來源見 [heartbeat-cost-r2.json](../reviews/vm-wakeup-20261111/heartbeat-cost-r2.json)。目前新單附帶更新不增加模型啟動次數；獨立定時心跳會增加模型用量。現有 launcher 固定 gpt-6.1-sol/high；未偷偷切換模型、沒有新 OAuth、SA key 或 rclone。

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

第二輪放新單 `TOOL-20261111-vm-wakeup-selftest-r2.md`，正常 tick 經 systemd-run 真啟一次 launcher，只做 ACK／新單附帶 heartbeat／ANS，不改 repo 或執行真工程。確認三檔原 bytes、派工 brief、result.json 與第二次 tick 收回 answered；相關離線測試、秘密掃描及獨立 review 通過後才 enable timer。--dry-run 保持零模型，只驗派工路徑，不能代第二輪真寫入證明。上一輪測試單已有失敗 ANS，維持 answered，不刪 state 重派。

## 流程與失敗

新單檔名 TOOL/REQ-YYYYMMDD-slug.md，只收 text/markdown，最多 64 KiB；同 canonical ID 衝突或清單不完整時拒絕。REQ 可能是問 app 能力的反向單，worker 必須先核方向，不能代 app 捏造能力實測。既有 ANS/ACK 支援 date-slug 與完整 TOOL/REQ ID；副檔名前或後綴 `-` 為 ID 邊界。同批新單先入本機 queue，再依序最多一個 worker；每張 ACK 由該張的唯一 worker 寫入，排隊時間可能使後面單據超過 5 分鐘才收到 ACK。單據原 bytes 與 SHA 固定在 state，內容不能授予新權限。

poll.lock 串行化 tick／回單；回單最多等待 45 秒，逾時非零退出，不能因鎖忙假報送達。回覆前綴與另一張實際單號相同時，以持久保存的全部已觀察單號（含 baseline／已回答的單）中較長的實際單號關聯，不能拿另一單的回覆跳過本單。worker.lock 跨 worker 持有到 launcher 結束。啟動前持久保存 launching，systemd-run 結果未知或 worker 消失但無 result 時保留 active、heartbeat last_error，不再派同單。ACK 由唯一 worker 模型寫入，ACK 原 bytes 核回失敗就停止處理原單；寫入中斷先按同名原 bytes 讀回對帳。worker 失敗或退出但無 ANS，記 failed、不自動重試。持久 state 不因 reboot／換 session 歸零。若舊 state 缺 known_keys，一律 KNOWN_KEYS_MIGRATION_REQUIRED，保留原 baseline/jobs，須先按原始歷史證據顯式補齊 keys；不能把目前 baseline 清單完整當全歷史完整，也不自動 migration。本輪早期 prototype state 已由 root 依本輪首次巡檢前保存的 26 列原始清單與唯一後續 selftest，顯式補齊 27 keys；baseline/jobs/用量均保留，見 docs/reviews/vm-wakeup-20261111/key-history-recovery.json。這不代表 transport 接通。人工恢復前先查 unit、jobs/started.json、result.json 與 Drive ACK/ANS，不刪鎖或重設 baseline。外部下單不授權合併／部署／正式操作。

```bash
systemctl --user status jcv-podcast-vm-wakeup.timer
systemctl --user status jcv-podcast-vm-wakeup.service
journalctl --user -u jcv-podcast-vm-wakeup.service -n 30 --no-pager
systemctl --user list-units 'jcv-podcast-vm-wakeup-job-*'
```

每次 tick 更新本機 heartbeat；Drive 只由新單的唯一 worker 附帶更新快照：last_poll_at、host、poller_version、pending、in_progress、last_error、dispatch_mode。last_error 保留最近錯誤，不以後續巡檢成功掩蓋；人工確認恢復後才能清除並留收據。Drive 整段故障／preflight 失敗可能無法上傳快照；本機錯誤仍保留。ACK 是收件、ANS 是處理結果，各自驗收。

## JP-18：2026-11-13 掃描與復原修正（1.3.0 優先於上述舊失敗規則）

實測卡點是 answers 剛好 100 筆：舊 list_folder 以 100→200 擴大查詢，兩次均回 100 就報 NO_PROGRESS。增加兩份真回覆後，原工具可回 102 筆，所以不能把這次故障說成已證明 provider 固定上限 100。另捕獲原 user service 的 pids.peak=128、pids.events max>0；Drive-only 子程序停用不需要的四個 MCP 後，同一 128-task unit 原生峰值 63、拒絕次數零。只覆寫該子程序參數，不修改 config.toml、unit 或模型 launcher。

收件與回覆改用 google_drive.search 的 parent＋名稱條件及顯式 document 分頁，原樣傳回 provider cursor；不設修改時間截止，因此舊日期新放入的單也不會被漏掉。完整末頁剛好 100 筆可依已驗的分頁契約結束；未知 schema、重複 ID／cursor、不完整旗標或超過 64 頁仍失敗。contains 會包含 `_old-ANS-...`，所以讀完全部分頁後再按真正前綴篩選。JSON 不在 document search 中；heartbeat 固定核原 ID 的名稱、MIME、parent 與原 bytes，不列整個根目錄，也不新建替代檔。

poll_once 包住環境 preflight、Drive 建連、掃描與關閉，故建連失敗也會更新本機 last_error。poll-health.json 保留連續失敗次數與告警結果：第三輪同一事故寫一行 WARNING 到 session-coordination.md 並呼叫 herdr-task alert；同一 error 到恢復前只嘗試告警一次。不同錯誤可各告警一次。timer 的 env -i 沒有 HC_TERMINAL_ID，因此經 hc run --no-parent --no-notify 建立短命程式終端後執行 alert；Core 給真實 caller context，不借用舊 agent ID、不啟動模型、不改 unit。CLI 結果未知／失敗保留 exit_code 或錯誤類別，不盲目重送。完整掃描與 worker 對帳恢復、且沒有未解 failed job 後，自動留 recovery_history／原 state bytes／state_before_sha256，再清 last_error；先前發過 WARNING 才補一行 RECOVERED，短暫一、兩輪失敗不洗版。

running 單只有在原生 unit inactive／failed、MainPID=0、cgroup 無程序，且 worker.lock 可取得時才可復原。鎖內重新讀完整 answers；若已出現 ANS，停止重派。已有 ACK 必須再核原 bytes。復原先備份 state，持久保存重試額度與 recovering intent，才把整個舊 jobs/<id> 目錄原子移到 recovery/<id>/automatic-N；ACK／舊 log／result 全保留，沒有刪鎖、清 baseline 或重設已用額度。中途斷掉沿同一 intent 完成，不另扣一次。每單最多兩次自動重跑，額度同時核 job 與 recovery_history；未知舊次數拒絕推定為零。用完就 failed 並立即告警，不再派該單。已 failed 或 launching 結果未知的單不擅自改回 queued；已有 ANS 而結果不明也保留阻點，不冒稱交付。

無新單、無合法待復原工作時仍為零模型；每個已授權 attempt 只走一次既有 launcher。Drive 心跳仍是每單附帶快照，並非持續在線訊號；本機 heartbeat 才是即時巡檢狀態。五張 JP-18 回單與 archive 提案已交，沒有搬刪 Drive 檔；這些單次提案沒有加入未來所有工單的常駐提示。

### PR #122 合併後的來源切換（僅交接，Assistant 執行）

WorkingDirectory 應指向 `/home/chenkuichen/.local/share/jcv-podcast/vm-wakeup/releases/<MERGED_SHA>`，ExecStart 也改用該目錄的 `podcast/tools/dev-channel-poller.py`。這應是包含 #122 的已合併 SHA 所建立的完整、detached Git worktree，保留 launcher 讀取 repo／origin 的能力；不能只複製 Python 檔，也不能繼續指 feat 工作樹。

Assistant 先驗合併 commit、相關 checks、來源檔與此路徑；停止 timer、等 service／worker 全部結束，備份現行 unit，再渲染來源路徑、驗 unit、daemon-reload、start timer。保留同一 STATE 與鎖檔；至少兩輪自然 tick exit 0、last_error 空且沒有重派已答單才算切換。失敗退回原 unit／來源，不刪 state。JP-18 作者不合併、不改已安裝 unit，也未建立或切到上述目錄。

app 放新單後 5 分鐘內沒 ACK，按未確認送達回報本人；不以快照過期單獨斷言離線。ACK 有了但 last_error 非空，讀錯誤並通知本人；pending 是排隊、in_progress 是施工，不代表完成。不反覆開同一單。系統不能主動喚醒 app，施工者在協調檔留 WAKE_APP，由 Claude 沿既有入口叫醒。

## 停用與回退

```bash
systemctl --user disable --now jcv-podcast-vm-wakeup.timer
systemctl --user stop jcv-podcast-vm-wakeup.service
```

上述停止新巡檢，不中止已在跑的 worker。若要停止，先核 state.active 對應的具名 unit，再 `systemctl --user stop <該unit>`，保留全部 state／ACK／log／負件。需要回退程式時，恢復安裝前備份的兩個 unit（原不存在就移除本次兩個檔），daemon-reload。Drive 留回退說明與最後 heartbeat，勿刪舊 ACK 或已答結果；不要把 state 清空後重啟。回報停用狀態與實際容量。

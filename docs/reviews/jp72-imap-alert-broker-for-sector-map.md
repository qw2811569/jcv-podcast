# JP-72 產業地圖監看如何使用 P3 Telegram 轉送

正式機可以用 P3 現有的轉送程式提供 `/run/jcv-imap-alert/sender.sock`，但本版沒有可安裝的 broker 服務單元，OPS-38 既有讀回也記載入口不存在。程式會送到 P3 既有 Telegram 設定指定的聊天室，正式機目前設定的收件人還要確認。本人現在不用動手。等 P3、P4 主責另案核定正式入口後，再由本人決定是否讓產業地圖通知進同一個聊天室。〔OPS-38 §55、73–74；[P3 服務範本](../../podcast/review/imap-alert-sender-2026-10-13/delivery.md#L43-L77)；[收件設定](../../podcast/tools/send-imap-alert.mjs#L32-L48)〕

## OPS-38 會怎麼呼叫

- 主監看 `jcv-imap-monitor.service` 和獨立心跳 `jcv-imap-monitor-heartbeat.service` 都以 `jcv-imap-monitor` 帳號執行。OPS-38 草案為兩個既有服務各加一份 drop-in，也就是覆寫啟動設定的小檔案。兩份各清除原本禁止露出 sender 的啟動前檢查，唯讀掛入 broker 目錄，再透過 `--enable-live-socket --deployment-approved` 開啟傳送。主監看保留原本的 reader 入口，心跳只用 broker。〔OPS-38 §61、92–97；OPS `imap-monitor/assets/jcv-imap-monitor.service:13–19`、`jcv-imap-monitor-heartbeat.service:8–14`；OPS 兩份 `imap-monitor/sender/*.service.conf:1–5`〕
- P4 監看直接以 Unix socket（同一台主機內程式互通的入口）送一行 UTF-8 JSON，結尾加換行。傳送欄位是 `action: "send"`、`event_id`（持久待送清單裡的固定事件 ID）和 `text`（告警文字）。OPS 啟用前以監看 UID 送一行 `{"action":"check"}`，先核 socket 與對端 UID，再要求 `ready`、`available=true`、`configuration_only_no_network`。傳送由 P3 broker 讀本機憑證並呼叫 Telegram，P4 無須執行 P3 CLI 或持有 Telegram 憑證。〔P4 `scripts/imap/production-monitor.mjs:16,358–382`；P4 `docs/specs/imap/2026-11-15-production-monitor-handoff.md:33–36,63,78–79`；OPS `imap-monitor/sender/native.py:27–56`；[P3 RPC](../../podcast/tools/serve-imap-alert.mjs#L37-L62)〕
- OPS-38 沿用已封存的 JC-53 監看包；P4 checkout 用來核對呼叫路徑，與封存包的對應依 OPS-38 交付說明及其離線結果。啟用草案只放行啟用後首次入列的事件，既有待送項目不補送。〔OPS-38 §57、61–69、95〕

## Broker 部署盤點

| 盤點項目 | 本版證據 |
| --- | --- |
| 開發機與正式機 | 歷史交付在 `jcv-code-dev` 做過同 UID 的 socket 測試與設定唯讀檢查。範本內的 Node 絕對路徑取自該開發機，其他主機要重核。實際用途是讓 P3 及 P4 在同一台機上互通。OPS-38 要在正式 `jcv-dev` 接線。現有證據只有開發驗證、待部署範本及 OPS-38 當次未找到正式 socket。 [10/13 開發交付](../../podcast/review/imap-alert-sender-2026-10-13/delivery.md#L3-L9) · [未安裝範本與隔離驗收](../../podcast/review/imap-alert-sender-2026-10-13/delivery.md#L43-L77) · OPS-38 §9、55 |
| unit、socket、權限 | P3 只有文件中的 systemd system service 範本，沒有已定的 unit 檔名或 `.socket` unit。範本用 `User=chenkuichen`、`Group=imap-alert-callers`，由 systemd 建 `RuntimeDirectory=jcv-imap-alert`，父目錄模式 `0750`。`ExecStart` 呼叫 `serve-imap-alert.mjs --socket-file`，Node 建 socket 並設 `0660`。兩者要由 P3 帳號和專用群組持有。程式只聽本機 Unix socket，路徑已有檔案就停止，交維運查證。 [服務範本](../../podcast/review/imap-alert-sender-2026-10-13/delivery.md#L43-L77) · [拒絕既有路徑](../../podcast/tools/serve-imap-alert.mjs#L22-L29) · [建立 socket](../../podcast/tools/serve-imap-alert.mjs#L65-L69) · [啟動參數](../../podcast/tools/serve-imap-alert.mjs#L92-L101) |
| 部署清單與安裝腳本 | `deploy/vm-runtime-manifest.json` 登記 broker、sender、RPC client 及 Telegram 設定和傳送程式。對 P3 追蹤檔查找兩支腳本、socket 路徑與 `imap-alert-callers`，`deploy/` 只有程式的 manifest 條目。既有 Drive feed、IG patrol installer 各有自己的 unit 清單，IMAP reader installer 管的是另一個讀取服務。找不到 P3 broker 的 unit 或 installer。 [unit 清單](../../deploy/vm-runtime-manifest.json#L17-L110) · [RPC client](../../deploy/vm-runtime-manifest.json#L953) · [Telegram 依賴](../../deploy/vm-runtime-manifest.json#L1357-L1362) · [sender 和 broker](../../deploy/vm-runtime-manifest.json#L1709-L1720) · [Drive installer](../../deploy/install-drive-feed.py#L20-L25) · [IG installer](../../deploy/install-ig-patrol.py#L13-L15) · [reader installer](../imap/ops/install-reader.py) |
| P3 呼叫者與測試 | 在本版 P3 追蹤檔內，服務程式匯入 `checkImapAlert` 和 `sendImapAlert`，本機 CLI 可直接讀設定或用 `--socket` 轉成 RPC，`--socket` 必須給明確路徑。實際自動呼叫者在 P4。P3 程式內其餘直接引用來自 `imap-alert-broker.test.mjs`、`send-imap-alert.test.mjs`。兩套都列入 `test:podcast-runtime` 和 `test:ci`。其餘 P3 命中是交付文件、清單、測試編排、舊紀錄或雜湊。 [broker dispatch](../../podcast/tools/serve-imap-alert.mjs#L56-L62) · [sender CLI](../../podcast/tools/send-imap-alert.mjs#L229-L248) · [broker 測試](../../podcast/tools/imap-alert-broker.test.mjs#L14-L62) · [sender 測試](../../podcast/tools/send-imap-alert.test.mjs#L200-L235) · [測試入口](../../package.json#L23-L25) · [交付與接線手冊](../../podcast/review/imap-alert-sender-2026-10-13/delivery.md#L79-L113) |

## 啟用票要核哪些事

1. **正式機要補服務安裝。** 本版缺可部署的 broker unit，另案要先查正式有效單元、程式版本、Node 路徑和資料落點，才能確定是新裝 system service 或接續已核准的既有單元。還要確認服務能執行 Linux 的 `/usr/bin/flock`，並可透過 HTTPS 連到 Telegram。唯讀 `check` 只驗設定與憑證，缺鎖工具會讓傳送在認領前報錯，連線失敗則可能已消耗事件 ID。P3 帳號須能讀自己的主設定和憑證檔，並能寫專用的 `podcast/data/imap-alerts/`（範本要求事先建 `0700`）。服務在正式機常駐等待請求，無須新增開發機 timer，符合 11/20 把排程留在正式機的方向。通知程式寫的是產業地圖告警帳本，R074 規範的 Drive 候選稿與 Notion 節目頁由 Claude app 寫，兩條流程沒有寫入交集。〔[服務範本](../../podcast/review/imap-alert-sender-2026-10-13/delivery.md#L43-L77)；[鎖定工具](../../podcast/tools/send-imap-alert.mjs#L112-L123)；[帳本與傳送](../../podcast/tools/send-imap-alert.mjs#L145-L185)；[HTTPS 出站](../../podcast/tools/lib/telegram-transport.mjs#L60-L71)；[11/20 裁示記錄](u2-transport-inventory.md#L20)；[R074](../../podcast/cowork-workflow.md#L3-L7)〕
2. **沿用專用 socket 群組，把憑證留在 P3。** 兩個 OPS 基礎 unit 已宣告 `SupplementaryGroups=… imap-alert-callers`。若正式有效設定相符，P4 端無須再加入其他群組。仍要核對實際 UID、群組、socket 和父目錄模式，以及 drop-in 能否讓兩個受限服務看見入口。啟用前要以實際監看身分證明能連 socket，且讀不到 P3 的旗標、憑證與帳本，也不能替換目錄或 socket。權限只開給核准的 socket 群組。〔OPS `imap-monitor/assets/jcv-imap-monitor.service:13–19`、`jcv-imap-monitor-heartbeat.service:8–14`；OPS `imap-monitor/sender/native.py:27–56`；[P3 隔離條件](../../podcast/review/imap-alert-sender-2026-10-13/delivery.md#L43-L77)〕
3. **收件人要在正式機確認。** P3 broker 查 `podcast/data/production-notify/telegram-channel.json`，須有 `enabled: true` 及指向本機絕對路徑的 `env_file`。讀取的秘密鍵名是 `TELEGRAM_BOT_TOKEN` 與 `TELEGRAM_CHAT_ID`，以檔內設定為準，broker 以空環境讀取，呼叫方帶入的環境變數無效。`PODCAST_DISABLE_TELEGRAM_ALERT=1` 或 `PODCAST_DISABLE_IMAP_ALERT=1` 停用；旗標缺失或明示停用會回 `disabled`，設定或憑證不合規會回錯。程式沒有寫死的聊天對象。還原手冊的預期是本人的 chat，但目前究竟是本人私聊或群組、誰能看見，需由 P3 主責在正式機確認。若另由 Herdr 管秘密，其登記名稱也須由主責確認，程式鍵名不足以證明已登記。〔[旗標規格](../../podcast/tools/lib/telegram-channel-config.mjs#L10-L36)；[broker 設定](../../podcast/tools/send-imap-alert.mjs#L32-L49)；[憑證鍵與 chat_id](../../podcast/tools/lib/telegram-transport.mjs#L8-L24)；[還原手冊](../ops/RESTORE.md#L35)；P4 handoff 第 63 行〕

## 產業地圖的訊息會進哪裡

Broker 程式沒有寄件者 UID、repo 或事件種類白名單。任何能通過 OS socket 權限的程序，都能送格式合格的告警。它只允許 `check`、`send`、`dry_run`，拒絕額外欄位。整筆請求上限 16 KiB，含 JSON 外層與換行。傳送要有 1–160 字元的 ASCII 事件 ID，首字為英數，其餘可用英數、`_`、`:`、`.`、`-`。文字是非空 UTF-8 純文字，上限 3893 個 UTF-16 code units，拒絕指定控制及雙向排版字元，以及包含當前憑證值的文字。傳送附固定的「【產業地圖】」前綴，無 HTML／Markdown 解讀。〔[RPC 格式與處理](../../podcast/tools/serve-imap-alert.mjs#L13-L62)；[RPC 位元組上限](../../podcast/tools/lib/imap-alert-client.mjs#L4-L8)；[文字與 ID 限制](../../podcast/tools/send-imap-alert.mjs#L13-L29)；[憑證值與前綴](../../podcast/tools/send-imap-alert.mjs#L159-L182)；[Telegram 送出欄位](../../podcast/tools/lib/telegram-transport.mjs#L71)〕

原 Podcast 的運維告警和製作通知也讀同一個旗標，但可由各自的執行環境覆寫憑證。若這些通知也使用同一份有效聊天室設定，產業地圖推播就會和 Podcast 告警出現在同一個聊天室。產業地圖用自己的 `events.jsonl`，每個穩定 ID 最多嘗試一次，所有能用此 broker 的 IMAP 呼叫共用滾動每小時 6 次、每天 30 次的上限，與 Podcast 帳本和額度分開。`sent` 只表示 Telegram 接受，手機實收需另外確認。〔[原運維告警](../../podcast/tools/send-ops-alert.mjs#L37-L61)；[原製作通道](../../podcast/tools/lib/production-notify.mjs#L413-L425)；[IMAP 帳本路徑與限速](../../podcast/tools/send-imap-alert.mjs#L98-L109)；[傳送收據語意](../../podcast/tools/send-imap-alert.mjs#L170-L185)〕

建議本人確認收件範圍後，由 P3 與 P4 另開正式接線票沿用現有程式，因為它已有產業地圖專用入口、訊息前綴和獨立帳本。

## 尚未證明

- 正式主機上的 unit 是否曾安裝、目前是否在跑、broker 實際版本、socket 身分和監看帳號權限。OPS-38 記載的是當次讀回。
- 正式旗標、停用開關、憑證可用性、實際 Telegram bot／聊天室與成員。這票未讀正式憑證。
- 兩個正式服務能透過 drop-in 完成設定檢查、自然排程傳送及恢復，或本人手機實收。
- 本票共用環境檢查因 `.shared-context.lock` 為唯讀而未通過，環境角色與 OPS-38 正式觀察引用既有文件。

證據版本為 P3 `4a1aa20b191061e3aff258ce68dcea2955403836`、jcv-ops `8a7eaee` 及 P4 本機 `733676cabe4be288da5fecfb93cdd38f8d54b56a`。文內 OPS-38 是 `jcv-ops/docs/ops38-stop-notifications.md`，§ 後數字是行號。OPS 路徑相對於 jcv-ops，P4 路徑相對於 jcv-courses。

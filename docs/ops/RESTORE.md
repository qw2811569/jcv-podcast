# jcv-podcast 備份與復原（mac-mini）

2026-12-14 核對。共通規則見 `/Volumes/JCV-Projects/tools/WORKFLOW.md`。

**`qw2811569/jcv-podcast` 是公開 repo（PUBLIC）。秘密、持倉、未播稿、Drive ID、股票代號都不進 repo。** 分支、PR、附件和 GitHub Release 也不能放。只提交可公開的程式、文件、schema 和合成測試資料。私有資料與執行狀態須另存於核准的私有備份，不能靠重新取得 repo 復原。

- 2026-10-15 本人指示「記住所有repo該怎麼備份或運用github就運用，不然到時候我vm額度沒了，要切換帳號就沒東西可以復原」。
- 音檔不備份（本人 2026-10-15「音檔不用備份上去吧」），需要時從 Firstory 重新下載。

## 先確認要復原哪一份

| 用途 | 位置與核對方式 |
| --- | --- |
| 開發 | `/Volumes/JCV-Projects/app/jcv-podcast`。從 `release/p3-drive-flow-v3` 取回已核准的 commit，以 `git rev-parse HEAD` 對照完整 SHA。 |
| 正式執行 | `/Volumes/JCV-Projects/runtime/jcv-podcast` 是 SSD 上的獨立複本。核對正式換版收據，不能用開發分支最新版本推定正式版。 |
| 正式資料 | 正式根下的 `podcast/` 存各集目錄，`podcast/data/` 存執行資料與收據。換程式時保留原資料，不整樹覆蓋。 |
| 備料程式 | 下表三個 `releases/` 目錄各按完整 SHA 分版。用各自的安裝收據核對版本，不能依目錄時間挑最新版。 |
| 備料狀態 | `~/.local/state/jcv-podcast/`。保留原批次、執行紀錄與送件狀態，避免重複投遞。 |

## launchd 排程與日誌

排程檔案放在 `~/Library/LaunchAgents/`。下表列檔名與用途。檔案存在只能證明已放置，載入與執行結果須另驗。

**候選看門狗** `local.jcv.podcast.lane-health.plist` 獨立於下表的製作工作，尚未納入 CD 巡查。僅在 HA 有安裝紀錄時，依[換版卡](../../deploy/lane-health/README.md)連同主機 wrapper 的分流復原，核對 `lane-health.log` 和每五分鐘的巡查結果。

下表各支由正式根下的 `.host-runtime/bin/jcv-podcast-lane.sh` 啟動，日誌在 `~/Library/Logs/jcv-podcast/`。

| LaunchAgent 檔名 | 用途 | 日誌 |
| --- | --- | --- |
| `local.jcv.podcast.postclose.plist` | 盤後收料與行情更新 | `postclose.log` |
| `local.jcv.podcast.biaotai-preview.plist` | 週五表態早版掃描 | `biaotai-preview.log` |
| `local.jcv.podcast.recording-preflight.plist` | 錄音前檢查 | `recording-preflight.log` |
| `local.jcv.podcast.mainline-weekly.plist` | 週五 18:30、20:10、21:10 結算到期週、準備日曆、核對寫稿端選股／21:10 發行及預檢（[安裝順序與退回](../../deploy/mainline-weekly/README.md)，依 HA 安裝紀錄復原；有 v4 紀錄後不能退回，只能往前修） | `mainline-weekly.log` |
| `local.jcv.podcast.mainline-deadline.plist` | 核對歷史漏登與未結算項目 | `mainline-deadline.log` |
| `local.jcv.podcast.drive-receive.plist` | 接收 Drive 候選稿並存檔 | `drive-receive.log` |
| `local.jcv.podcast.release.plist` | 巡查日曆、補跑週五材料，不負責程式換版 | `release.log` |

其餘三支各有獨立版本。後兩支共用鏡像資料與日誌目錄。

| LaunchAgent 檔名 | 用途 | 版本目錄 |
| --- | --- | --- |
| `jcv-podcast-drive-feed.plist` | 備料並投遞至 Drive | `~/.local/share/jcv-podcast/drive-feed/releases/` |
| `jcv-podcast-blocked-data-mirror.plist` | 將受限資料鏡像至 Drive | `~/.local/share/jcv-podcast/blocked-data-mirror/releases/` |
| `jcv-podcast-weekly-market.plist` | 準備每週市場資料 | `~/.local/share/jcv-podcast/weekly-market/releases/` |

- Drive 投遞的狀態、逐輪紀錄與日誌分別在 `~/.local/state/jcv-podcast/drive-feed/` 下的 `state/`、`runs/`、`logs/`。
- 鏡像與週資料使用 `~/.local/state/jcv-podcast/blocked-data-mirror/`。在其 `logs/` 下按 `blocked-data-mirror` 或 `weekly-market` 檔名前綴分辨日誌。

## 換機或換帳號

1. **先保留舊資料。** 記下核准版本、私有備份日期與清單。由 HA 在 SSD 隔離位置核對備份清單及資料校驗碼，對照最近一次收件、送件和已錄／已發布紀錄。缺件或狀態不明就停止，不清鎖、不重送、不用空白狀態取代原件。
2. **分開復原程式和帳號。** 依上表核對開發版、正式版和備料版本。由本人或原發行者重新授權下列項目，不從舊機複製憑證。設定檔、env 和憑證只核對名稱與位置，不開啟、不列印、不雜湊。
3. **正式機交 HA 處理。** 將目標 SHA、資料範圍、前版、退回方式與驗收項目寫入 `/Volumes/JCV-Projects/tools/prod-requests/`。正式機換版須先取得本人同意，再由 MacBook Home Assistant（HA）執行。週三、週五 15:00–19:30（台北時間）不讀正式根、不換版。週五研究主線晚輪另禁換版至 23:00，若仍在執行則等本輪結束。
4. **逐項驗收。** 由 HA 核對程式版本、資料清單、排程載入及各自的自然執行結果。比對日誌、批次與收送回執，確認沒有漏件或重送。若版本不符或檢查失敗，保留原件與紀錄，交 HA 依換版前收據處理。合併、排程載入或單次成功都不能代替整體復原驗收。

### 主機設定與重新授權

| 項目 | 名稱與位置 | 重新取得方式 |
| --- | --- | --- |
| 主機設定 | 正式根下的 `.podcast-local.json`、`~/.config/jcv-podcast/dev-hosts.json` 與 `~/.config/jcv-podcast/mac-pins.runtime-jcv-podcast.env` | 由 HA 依核准版本和新主機重建本機設定、主機允許清單與版本校驗設定。 |
| Google Drive | `~/.config/jcv/podcast-drive/oauth.json` | 本人用核准帳號重新完成 Google OAuth 授權。 |
| 執行環境 | `~/.config/jcv-podcast/runtime.env` | 由 HA 依核准的服務清單重建。各服務使用的檔案以主機指定位置為準。 |
| FinMind | `PODCAST_ENV_FILE` 或主機設定的 `envFile` 所指環境檔，鍵名 `FINMIND_TOKEN` | 本人從 FinMind 帳號重新取得。 |
| Telegram 通知 | 行程環境或通知設定的 `env_file`，鍵名 `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID` | 本人透過 BotFather 重發，重新確認通知對象。 |
| Notion 整合 | 行程環境的 `NOTION_TOKEN` 或 Notion MCP 的 `OPENAPI_MCP_HEADERS` | 本人在 Notion 重發整合憑證並重新授權目標資料庫。Drive 候選稿的節目頁仍只由 Claude app 寫入。 |

## 換版與日常備份

Podcast **CD 尚未開通**。發行分支上的 [CD 合約](../../deploy/cd.json) 與 [HA 操作卡](../../deploy/cd/DEPLOY.md) 說明日後的啟用、演練與退回程序。正式根下的版本庫、目前版本連結與交易日誌屬於 CD 啟用流程。現階段仍依上面的人工換版流程處理。

變更排程、版本或資料位置時，同步更新本檔。私有備份另留版本、時間、檔案清單與還原驗證結果。公開文件不貼設定內容、原始日誌或真實收據。

## 舊 VM 時代（已停用，僅供查歷史）

GCP 開發 VM `jcv-code-dev` 已於 2026-11-25 停機。舊 systemd user 排程、臨時製作模式與 Linux 安裝步驟不適用於 mac-mini，不要重新啟用。

2026-10-15 的快照分支 `backup/p3-dev-snapshot-20261015`、執行資料封存 `p3-backup-runtime-20261015` 和舊 self-media 歷史封存 `p3-backup-history-20261015` 僅供追溯。11 月清理舊工作樹的記錄見 [JP-84 封存收據](../reviews/jp74-items-8-9-10-receipt.md)。這些舊封存未核實現仍可取用，不要直接覆蓋現行程式或資料。

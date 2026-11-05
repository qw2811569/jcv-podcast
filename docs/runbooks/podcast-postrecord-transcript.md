# 正式端錄後逐字稿

2026-11-06(Fri) 02:20 本人裁示：僅逐字稿允許正式程式直接追加原 Notion 頁尾，保留頁面既有內容，寫後全文讀回。其他 Notion 內容仍由 Claude app 寫；`recordingNotionWriter: claude-app` 保留。部署時間為 2026-11-07(Sat) 上午，另 lane 執行，且原 Claude 最新交接要求先確認 EP70 已發布。本 PR 僅交分支，須 Claude 審過才合併；不代表已部署或正式到端通過。

`run-postrecord-transcript.py --tick` 沿既有 Firstory RSS、local faster-whisper large-v3、`build-transcript.mjs --root`、閱讀投影與 `sync-transcript-to-notion.mjs --append-only`。不新增 Notion 客戶端、不啟動模型 agent、不安裝套件、不修改 registry／錄音／發布事實，也不新建節目頁。產物標「正式上架音檔，非錄音母帶」「ASR 初稿未聽校」；自動寫回不等於人工聽校。

## 選集與原頁

正常新集 registry 可為 `published` 或 `in_production`；backfill 仍須 `published`，且 RSS 以 `EP.<N>｜` exact 前綴唯一比對，guid、pubDate、enclosure 與 registry air_date 通過原 `prove()`；不能只靠 registry 字串。`in_production` 尚無該集 RSS item 或 pubDate 尚未到（且通過 `check_dates`）是正常等待，不告警；已發布集證明失敗、重複 item、缺欄或日期早於 air_date／超過一天的未來日期仍告警。正常自動集數從 `first_auto_episode: 70` 起，欠稿另列 `backfill: [ep66, ep69]`。EP64、EP65、EP67、EP68 永遠排除，設定也不能把它們加入 backfill。不需逐集填 page ID。

原頁只在「主題與內容」database `2f241c31-5276-80b9-aacb-dec0a438b0a8` 查詢；使用該 database 的 title property 與 `starts_with: EP.<N>｜`，讀完所有分頁，並重核每筆 parent、標題前綴及 UUID。0 筆或多筆即 BLOCKED 並通知，不能用全 workspace search、RSS 全標題或 IG 同名頁替代。

已知頁面供部署唯讀核對：EP65 `40041c31-5276-80b6-95f2-cd14d14e6f00`、EP66 `40241c31-5276-805e-92be-e25666a9424a`、EP69 `40e41c31-5276-8168-a384-d3d380d208b6`。EP69 的 Notion 全標題與 RSS 不同，僅比對正確集號前綴。EP65 在上架後於 2026-10-26(Mon) 編輯過，當時內容未確認；本輪已於 2026-11-06(Fri) 03:48 +0800 經 Bridge 唯讀核對：正式 API 版本 `2022-06-28`，三集 database query／page／blocks 均 HTTP 200、各唯一命中上述 ID、parent 皆為指定 database。EP65 已有逐字稿（82 個頂層／84 個遞迴 blocks、末塊 paragraph、9 個含時間碼 blocks），EP66／69 為 56／58 個 blocks、末塊皆 paragraph，未見逐字稿。EP65 因已有逐字稿永久排除，不進 backfill／ASR／追加流程，避免重貼或誤報。原始唯讀收據 `.tmp/transcript-gap-20261106/notion-live-check.json`，零 Notion／Drive 寫入。既有不同逐字稿、不明頁尾或前綴漂移均交原 append-only consumer 拒絕，禁止硬加或切換覆寫模式。

## 正式設定

設定完整範例見 `deploy/podcast-local.production.example.json`。部署 owner 保留正式原設定，只加入 `postrecord`，不可拿範例整份覆蓋。必要欄位如下。

| 欄位 | 語意 |
|---|---|
| `enabled: true` | 啟用本 worker |
| `notion_append_enabled: true` | 僅放行本 worker 的逐字稿 append stage；不改其他 lane |
| `first_auto_episode: 70` | 整數，最低 70 |
| `backfill` | 只允許 ep66／ep69 |
| `python`、`node` | 正式端現有 executable 絕對路徑 |
| `model` | 正式端現有 large-v3 的絕對 snapshot 路徑，不填模型名稱 |
| `model_files` | 正式模型完整檔案清單與逐檔 SHA256；至少 config.json、model.bin、tokenizer.json，vocabulary／其他實檔也納入 |
| `notion_config` | 正式端自己的 Notion TOML 設定入口，不搬憑證、不印值 |
| `max_audio_bytes` | 預設 268435456，硬上限 512 MiB |

啟動先驗 `production-vm`、writer host、`recordingNotionWriter`、host config pin、manifest pin 及全部 source bytes，再驗本機 model pins。ASR 固定 offline，`OMP_NUM_THREADS=4`／`MKL_NUM_THREADS=4`；音檔及 redirect 都只收 HTTPS，拒絕 URL 帳密。HTTP loopback 僅限 Python 測試 API 且必須替代 ASR，CLI／設定無入口。

## 狀態與 append 保護

任務留在 `podcast/data/postrecord-jobs/<ep>/<generation>/`，同集 native flock 排他，lock inode 不刪。直接 Python／Node child 繼承 lock fd。每 stage 開始／結束 fsync，download／ASR／build／notion 各最多三次，耗盡 BLOCKED；Notion 前綴／不同逐字稿／不明頁尾等 APPEND guard 拒絕則立即 BLOCKED 並通知，不等三次。成功 stage 不重跑。來源／設定／原集 corrections 或已成功產物漂移皆停，不換 generation 歸零。build 僅寫隔離 root，原集 transcript、authority、本人修訂均保留。

build 另產 `source-narration.txt` 與逐行來源 audit，沿 EP67／68 原流程只移除已識別的 heading／blockquote metadata，時間碼旁白逐字保留；不拿含 ASR metadata 的完整 Markdown 當同步工具的原始旁白輸入。未知正文行會拒絕，不改同步工具的旁白數／抽樣門。

Notion stage：

1. 原工具 check，建立 generation 共用、create-only `notion-prefix.json`，保留原頁前綴 block tree／順序／SHA。
2. 僅當 check 是 `append`，執行 `--apply --expect-prefix-snapshot-sha256 <實檔SHA>`；若已 `synced`，不再 apply。
3. 另開 fresh 目錄、另一次原工具 check，從 API 重抓完整頁及所有子區塊。只有同 page／canonical bytes／prefix SHA 且 `live_state=synced` 才記 `NOTION_READBACK_VERIFIED`。

每批 PATCH 前再次讀原頁前綴與已追加部分，途中漂移就拒絕下一批；失敗不刪除或 archive 部分追加。Notion API 沒有原子 CAS，最後一次讀與 PATCH 間仍有競態，須維持同頁單 writer；事後全文讀回能揭露漂移，不能倒稱原子交易。已 `NOTION_READBACK_VERIFIED` 的任務直接略過，不再 append。重試沿固定 snapshot：完整寫入但回應遺失可藉 fresh check 確認 synced；部分寫入遇到不同尾端就停，不能自動清掉重貼。

`--episode ep<N> --verify-notion` 僅允許 readback，不執行 apply。中斷仍保留 running attempt，下一輪 BLOCKED 並通知；owner 確認原 child 已自然結束、檢查 retained logs 後，才用同票 `--episode ep<N> --resume-interrupted` 接下一 attempt。不得刪 lock 或重設 attempt。page discovery 先持久化 `admission.json` 的 attempt 再請求 API，中斷也消耗 attempt；只有唯一頁數、parent、title／database 等確定性錯誤立即 BLOCKED。網路／Notion 5xx／未知 boundary 錯誤待下次 tick 重試，最多三次，耗盡 BLOCKED 並通知。成功不清掉既有失敗額度。

清除 BLOCKED：先由 owner 確認原 child 自然結束，備存 state／admission／logs 並核對原頁，修正真正原因。尚未建立 state 的確定性 admission 拒絕，若原額度未耗盡，可經具名修復授權只把 `admission.json` 的 `status` 改為 `RETRY_WAIT`，保留 attempts、原因與歷史證據，再沿原 tick 接續。若已有 state 且 admission 亦 BLOCKED，仍須先依同樣條件解除 admission hold；已有 state 的中斷或可恢復 hold 再用原 `--episode ep<N> --resume-interrupted`，原 generation、outputs、snapshot 與累計額度不變。耗盡三次不能靠清檔或改 status 重開；須另案裁定恢復方案及額度。不同逐字稿／部分追加／來源漂移不得以解除 BLOCKED 硬加；保留原頁及現場交 owner。不得刪 job／lock／通知收據或將 attempts 歸零。

## 通知

沿 G1 的 `send-ops-alert.mjs`／Telegram transport，使用正式既有 `data/production-notify/telegram-channel.json` 與它指向的 host-local env_file。部署前只讀核 enabled 與入口可讀，不印 token。文字為「EP70 逐字稿已進 Notion」或「EP70 逐字稿卡住：原因」。

BLOCKED／重試耗盡、新集（集號 ≥ first_auto_episode）RSS 上架逾十二小時仍未讀回，以及成功，各以同集同狀態持久去重；backfill 永遠不送 OVERDUE。掃描會先查所有已選集的逾時，再處理一個昂貴任務。收據位於 `data/postrecord-notifications`，另有 ops transport receipts。只有 transport accepted 才記 notified，並非本人已讀。失敗／未設管道在 stderr 留 `POSTRECORD_NOTIFICATION_UNDELIVERED`，後續 tick 再試；送出途中中斷留 unknown，避免盲目重發，部署 owner 須查這類紀錄。runtime pin／設定／RSS 讀取失敗亦沿相同通道通知系統故障；「系統」收據另含台北日期，每日最多通知一次，跨日可再報，集數收據仍永久去重。

## 週六部署登記與驗收

沿 Codex-76 的 backup → stage → pin → verify → rollback 流程及 G15 退休保護，不新增 installer，不把本機 source 刪檔視為正式已退役。以下都由另一部署 lane 在正式機沿既有 Bridge operator 完成，本票沒有執行。

- 先讀當版 release exact SHA、Claude 同 head review／CI、EP70 真發布原件、shared context check／metadata 身分；核正式 live locks、timer bytes／next、config／manifest pins及完整還原包。18:15／19:40 lane、舊待驗收與原負件保留。
- 讀回 large-v3 snapshot、逐檔 SHA、venv import／locked 版本與真可執行入口、node、Notion 設定路徑、Telegram enabled／env_file 可讀。正式禁止安裝；缺模型或依賴即停止並回報。
- 依現有 manifest-copy 安裝路徑，將兩個新 unit 納入該次具名 inventory／backup／restore 清單，不能重用舊控制器固定 units 清單而漏裝。不要重裝 G15 退休 units；其 legacy 欠卡報告由原 Claude 主控接手，本票原件 `.tmp/transcript-gap-20261106/legacy-owed-cards.md`。
- 新 service／timer 源檔在 `deploy/systemd-user-formal/`，與既有 user units 同目錄安裝。使用原 `~/.config/jcv-podcast/drive-receive-pins.env`，不是新造 credentials 或另一個 pin authority。host config 改後更新所有既有有效 config／manifest pin consumer；`configuration_sha256` 是正式原設定的 pin，不是 example 的 SHA。
- service 固定 `Type=oneshot`、`TimeoutStartSec=7500`、`KillMode=control-group`、`Nice=10`、`CPUQuota=400%`、`MemoryMax=8G`。timer 每十分鐘，`Persistent=false`，週三／週五台北時間 `[13:00,22:00)` 無啟動點；無 OnActiveSec 補啟動，CLI 亦擋該時段直接執行。最後啟動點為 12:50，7500 秒上限於 14:55 結束，早於 Wed postclose 15:01；不改 timeout／資源限制。
- `systemd-analyze calendar` 核所有三條 expression 與 Wed／Fri 邊界、真 NextElapse；`systemctl --user show` 讀回各 resource／timeout／pin；其他 lane bytes／next 應與部署前一致。
- 正式 source closure／manifest verify、readonly discovery 兩個 backfill 頁面（EP66／EP69）確認後，才依部署授權啟新 timer。先取得一集真 RSS → 下載 → large-v3 → 閱讀投影 → 原頁 append → fresh 全文讀回的正式收據；且開發環境不可提供 SRT 或搬檔。另驗失敗通知／去重與成功通知 transport receipts。正式 readback／通知／本人已讀與人工聽校分開記。

本機 EP66 真音檔測量、ffmpeg 缺席證據與必要 checks 詳見本 PR body 及 `.tmp/transcript-gap-20261106/`；這些不代正式端到端。deploy lane 必須核測量結論是否適合 7500 秒，超時就停止該次啟用，不自行加長本人指定 timeout。

## 回退

沿部署前還原包恢復本次 release／source manifest／host config／全部有效 pin consumers 及新增 unit 的原有／不存在狀態；僅停用新 postrecord timer，讓進行中 child 自然結束，不 kill、不清鎖。daemon-reload 後讀回 restored bytes、原 lane timers／next與 config pins。保留 `data/postrecord-jobs`、通知收據及失敗現場，不重設 retries，不改已錄／已發布事實，不刪／覆寫已追加 Notion 內容或本人編輯。部分追加或未知結果須由 owner 核原頁，再走另票救援。

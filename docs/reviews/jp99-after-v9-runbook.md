# JP-99：v9 之後的時段、依據與用時

[正式機操作卡](jp99/RUNBOOK.md)。JP-99 只在 `Mac-mini.local` 施工。共用頁及驗證工具不在這台，依 AGENTS.md 的 mac-mini 例外經 SSH 讀正式機，紀錄為 `READ_ONLY writes 0`。沒有改正式機、Notion、mac-mini 的 drive-feed 或 `~/.local/state`。

## 週六修正版（11/28，取代下方 11/27 時段）

- 4.2 與錄前換檔改在 **11/28（六）06:44–06:56**：06:48:00 前停表、06:50:00 前開始換檔、06:50:25 前開始驗載入 pin、06:51:25 前恢復六支、06:52:00 前取得 `JP99_APPLIED`；06:54:00 前可開始手動回退，06:56:00 硬截止（非 11/28 一律拒絕）。進場逐字核五支日曆 NEXT（收稿 12/2 13:35、`biaotai-preview` 12/4 16:10、`mainline-deadline` 12/5 00:05、`postclose` 12/1 18:30、錄前 12/1 20:00；Linux `systemd-analyze calendar --base-time` 以 06:50 核過，換後錄前 12/2 18:52），並要求 `release` 下一個 monotonic tick 超過 60 秒。
- 4.3 交 JP-102：07:14–07:26 專留 JP-102，07:26–07:42 Turbo dry-run EP73–76，07:44:00–07:46:00 前啟用、NEXT 07:50，首輪起跑後即停用、08:00 前驗回。
- 封包放候選區 `/Volumes/JCV-Projects/tools/prod-requests/jcv-podcast-after-v9-sat-candidate/`，不覆蓋原 `jcv-podcast-after-v9/`；未經同 head R3 驗收勿部署。

### 第 2 輪審查修正

- **Major（停表後 `release` 起跑、drain 逾時）**：`restore` 核過 v9 身分、備份、postrecord 停用與四檔安全性後，若四檔**全都逐 byte 等於備份**，只確認六支 timer 無未完成 job，就直接 `start` 原六支並完整驗收（六支 active、`NeedDaemonReload=no`、五個舊日曆 NEXT、`release` monotonic NEXT）；不再 stop、不 drain、不換檔、不 reload，已起跑的 `release` 自然退出。任一檔已換才走原停表、排空、換回、reload。修正中另找到：EXIT trap 內的裸 `return` 會沿用觸發 trap 的失敗碼，已改為明確回傳；`rollback_budget` 也加上日期門，非 11/28 不給預算。
- **Minor（EP76 未來日期）**：RSS 有 EP76 時，先依 TARGET `evidence_for` 與 `check_dates` 核 registry `air_date`、`pubDate`、guid／enclosure；只有確實缺該集、或日期合理但未到才回 `JP99_EP76_WAITING_RSS`。重複、畸形、registry 缺項、早於播出日、晚於現在一天以上都停。
- **Linux 驗證**（`linux-test`，systemd stub，不連正式機）：主回歸在最後一次 `idle` 後注入 `release` 起跑使 drain 逾時，斷言四檔原 bytes、stop 1 次（無第二次）、publish 0 次、start 1 次且驗收通過；另測手動恢復、未完成 job、漏 timer、錯 NEXT、需 reload、部分換檔走回換、部分換檔加 drain 逾時、未知 bytes、備份壞、進場 NEXT 與 headroom。假時鐘測七個秒級門檻前一秒過、整點拒絕、週五拒絕與回退預算收緊（100→57→1→拒絕）。helper 測試 6 項通過（含 EP76 兩天後、早於播出日、重複、缺 guid／enclosure、registry 漂移）。
- 封包五檔 SHA256（與本 commit 檔案逐 byte 相同）：
  - `RUNBOOK.md` `a9605c8d8611461a78c85303d032fdb7cffe446adeb2eb34041b143db5d532a6`
  - `after-v9.sh` `d56ddbc6e7395fb937c70eb53baf9bd4872e858b6597c48e77d3b88e9f62143a`
  - `config.py` `8407f293ec18e7520c48dfa9faf803cacddf0ffe4c465dc5499e4583d2d628da`
  - `dry-postrecord.py` `75a8352b203d5a466ac3acb237fd31dca7aac44d191ef54fd150de4a3e78106c`
  - `verify-effective.py` `fbc5a8a124563bd0c55f476fe607a10df03480479f48c25c92fb63f727abb5b4`

## 原 11/27 版：今晚做什麼

- v9 `DEPLOYED_VERIFIED` 後，11/27 22:14–22:26 換錄前排程和 4.2 設定。錄前 timer 從 `bf51ce2a…` 換成 `f66a127e…`，週三、週五各 18:52、21:20，下一次 12/2 18:52。按 [v8 表格與 §7](p3-next-deploy-target-v8.md) 的界線，只換已裝 timer，不改 service。這台找不到 v8 封包的 RUNBOOK 原件，以 repo 結論、TARGET 檔和 Linux 日曆檢查重核做法。
- v9 的正式 runtime TARGET `120da3cd7ae0771099fe41a37d108ab40c14403a`，不是 PR #191 head。`d561f472` 到 TARGET 的 JP-58 五檔只有 `sync-transcript-to-notion.mjs` 不同（新增兩個 `export`，頁尾追加判斷未變，SHA `4e025177b632874e4430e434bc0bebf08fa30471c4fbbc9febc481841918fb24`）。runtime 封包逐一核對 manifest 479 檔，涵蓋逐字稿依賴。現裝 postrecord service／timer 的 SHA 已與 TARGET 相符，正式機 11/27 查到 disabled/inactive、不需重裝；現場再核。
- 4.2 保留 manifest `9914ccf31bfeb255fbc5e2d9f24411b2db1e68f0c0e15a255f2adfbd0adc3665`，只換設定 SHA `5db19995…` → `c0b3087b…` 及其兩個 pin。新 SHA 在正式機舊設定上以唯讀方式推算，沒有印設定。v9 attempt `p3-120da3cd-v9` 應已是 `DEPLOYED_VERIFIED` 且沒有錯誤，release receipt 必須同 attempt、TARGET 與 manifest。換檔後將有預期的設定／timer drift；**不再使用 v9 控制器回退**。卡內有獨立四檔回退與讀回。未查到終態前不能動。
- 4.3 建議 11/28 07:44–07:56。星期五 22:44–22:56 開，最快 22:50 開工，三集舊稿會排在 EP76 前面，有機會跨過週六 00:05 mainline-deadline；週六上午不用和它搶資源。若週五 22:14–22:26 開，也只能先跑舊集，且把第一次寫入擠進 4.2 換檔窗口。先驗收指紋與 dry-run，不用手動觸發寫入。

## 逐字稿是否還缺

比對 11/27 本人提供 Notion 匯出與正式機既有收據。只核標題與收據欄位，沒有寫 Notion。

| 集數 | 匯出 | 正式機證據（台北） | 決定 |
| --- | --- | --- | --- |
| EP70 | 校對版 | `data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-only-summary.json`，11/07 11:30:07，頁 ID 對得上，`live_state=append`；11/19 23:13:48 舊 sidecar `EXISTING_TRANSCRIPT_KEPT` | 不再補 |
| EP71 | 未校對 | 舊 sidecar `data/postrecord-jobs/ep71/state.json`，11/20 00:08:24 `NOTION_READBACK_VERIFIED`；summary `live_state=synced`，頁 ID 對得上 | 不再補 |
| EP72 | 未校對 | 舊 sidecar `data/postrecord-jobs/ep72/state.json`，11/20 01:35:50，同上 | 不再補 |
| EP73–75 | 未見逐字稿 | 正式 registry=`published`，11/27 實查各集 RSS `PROVEN`、音檔 HEAD 200，無正式 job state | 由 4.3 自動依序補，不另外手跑 |
| EP76 | 尚未核當晚頁尾 | 查時 registry=`in_production`，RSS 尚無該集 | 等 RSS 提供已到時的上架證據；之後按集數排隊，不用人工把狀態改成 `published` |

`selected_episodes` 選出 `episode >= 73`、`published`／`in_production` 的集數，再按集數排序。`run_tick` 要過 RSS 證明，一輪最多處理一集；前面若失敗或待重試，EP76 可能再往後。積欠超過 12 小時可能先通知。若頁尾忽然已有逐字稿，照 dry-run 和現場收據核對，不重寫。

## 八集舊稿另開票

正式 repo 的 `podcast/epNN/` 下沒有找到 MP3/WAV/M4A/FLAC/AAC/OGG。Firstory 從正式機可讀，八集的對應 enclosure 都回 `200 audio/mpeg`；本次沒下載音檔或驗完整內容。RSS duration 以秒計，HEAD 只核可取得性。

| 集數 | 正式 registry | RSS 長度 | HEAD bytes |
| --- | --- | --- | ---: |
| 34 | 缺條目 | 22:03 | 21170963 |
| 35 | 缺條目 | 18:24 | 17665121 |
| 37 | 缺條目 | 35:04 | 33673005 |
| 40 | `published`、`PROVEN` | 16:58 | 16296723 |
| 46 | `published`、`PROVEN` | 24:57 | 23967946 |
| 47 | `published`、`PROVEN` | 18:43 | 17981935 |
| 48 | `published`、`PROVEN` | 24:11 | 23232587 |
| 53 | `published`、`PROVEN` | 20:41 | 19859022 |

同一套下載與轉稿技術可沿用，**目前 v9 設定不能直接跑**。`validate_selection` 要求 `first_auto_episode >= 70` 且 `backfill` 只允許 EP66／69；手動 CLI 和 dry-run 都用同一選集門檻。另票先補三集 registry 證明，為八集加具名允許清單，在隔離路徑逐集核頁面及 dry-run；不要把自動排程起始集數往前改。八集音檔約 181 分鐘。用 EP71／72 約 1.3–1.4 倍音長估算，純轉稿約 3.9–4.2 小時，再留頁面驗收與重試，排半天到一天。估算不含另外持續校對。

## 到底要多久

| 樣本 | ASR `started_at` → `ended_at` | systemd 啟動 → Notion 讀回 |
| --- | ---: | ---: |
| EP71 | 32 分 35 秒 | 33 分 07 秒 |
| EP72 | 25 分 37 秒 | 26 分 08 秒 |

原件是舊 sidecar（`~/.local/share/jcv-podcast-jp58/d561f472fe04`）的 `podcast/data/postrecord-jobs/<ep>/state.json`、`notion-1/readback-*/notion-append-only-check-summary.json`，以及 `journalctl --user -u jcv-podcast-jp58-ep71.service -u jcv-podcast-jp58-ep72.service _COMM=systemd`。journal 的 CPU time 是多核心累計，不是牆鐘用時。EP70 校對版有 11/07 手動追加時間，沒有找到正式機首次 ASR 起訖；11/19 的 17 秒只是保留既有稿。

- **上架到 Notion 頁尾**：兩個人工補寫樣本的 RSS → 頁尾差 8 天 42 分／6 天 2 小時 1 分，多數時間是還沒排補寫，不能當自動轉稿速度。無積件、非禁跑窗、首次成功的估計是 **26–43 分鐘**（實測工作 26–33 分，加最多 10 分等首輪）。正式 timer 未開，沒有自然觸發的實測可以代證。**錄完到上架查不到**，缺同集錄畢時刻。
- **EP70–72 合計**：舊執行合計約 59 分半（EP70 跳過，兩集成功，排程間空檔不計）；本次不做，新增 0 分鐘。EP73–75 預留約 1.5–2.2 小時，含一輪一集的等待；若 EP76 屆時已上架且首次成功，四集預留 2–3 小時。碰到禁跑窗或重試會更長。

## 封包與驗證

- mac-mini `$PWD` 是 JP-99 worktree 時，`python3 -B docs/reviews/jp99/package.py build "$PWD" /Volumes/JCV-Projects/tools/prod-requests/jcv-podcast-transcript/runtime-120da3cd.tar.gz` 從本機 Git 以固定 TARGET 產生側包，目的檔必須不存在。核過 manifest+479 檔；archive SHA `adad53f154b5105ddd63e6ad801822287ee33717a793643c289d0df70b834d2a`，sidecar 設定推算 SHA `95c83841e71401d52e2e025f5d10eae21cf9a6303c1fe91d51db566c8efd3b76`。只留本機備查，不傳、不安裝、不實寫。
- 全 worktree 快速索引超出 4 GiB 預算，改以 `podcast/tools` 快速索引 `jp99-tools` 查 `main → verify_runtime/dry_run/run_tick → run_job`，以及 `loadNotionHeaders` 的讀頁尾／追加呼叫方；跨 Python／Node 入口和選集限制直接核 TARGET 原始碼。
- Linux 模擬驗證新設定／雙 pin／錄前單元、手動回退、強制 `daemon-reload` 失敗觸發 EXIT trap，四檔逐 byte 復原、六支 timer 回復（systemd stub）。`systemd-analyze calendar` 核排程；隔離的 `dry_run` 與 `pinned_runtime` 各通過一項。試跑全逐字稿 63 項碰到真實週五錄音禁跑窗，4 fail／4 error；本次不改 worker，也不把該輪列為通過。正式 SSH 只讀，未實際跑 4.2／4.3、未從正式 sidecar 連 Notion。

### 第 1 輪審查修正

- 4.3 仍照 JP-58 核准範圍追加頁尾。卡內標明：啟用即放行首輪寫入，停用只擋下一輪。EP76 先核 RSS；所有 dry-run 都直接呼叫固定 TARGET 的唯讀函式，避開原 CLI 的 `notify_event`，包括錯誤時。
- 4.2 換檔後，復開 timer 前，取五支 lane 載入的 pin 以及 receiver 所用的實際 EnvironmentFile，分別跑 `--verify-only`。回退不要求六支都在跑；以舊 NEXT、`NeedDaemonReload=no` 及六支恢復判定，整趟有硬上限與當晚截止時間。
- Linux 隔離驗證：原六支未全開仍可回退；NEXT 錯、需 reload、逾時均不得印成功；故障注入後復原四檔。EP76 尚未上架不查 Notion，已上架使用同份 RSS；dry-run 失敗不呼叫告警，六組 pin 驗證通過且拒絕覆寫與舊 pin。逐字稿 63 項在第 1 版固定非錄音窗後全過；本輪沒有改動正式 worker。正式機及 Notion 均未操作。

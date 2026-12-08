# Dev-channel blocked-data-mirror

只在開發機 jcv-code-dev；不寫正式機、Notion、inbox、method。上傳（JP-22 起）由同一 release 的 `podcast/tools/lib/drive_api_uploader.py` 直接呼叫 Google Drive API（見 `deploy/drive-api-uploader.md`），不再啟動 Codex／launcher、不組 brief、不吃 ChatGPT 額度；mirror 只產 manifest、執行上傳器、驗收回單，不讀授權檔（授權檔路徑用上傳器預設值）。

## 既有對應物

| 功能 | 直接沿用／對齊 |
|---|---|
| 交易日（含颱風） | `lib/research-mainline-strategy.mjs` 的 TWSE holidaySchedule parser + `lib/market-closure.mjs` 雙市場休市公告；helper 直接 import，沒有另算日曆 |
| 休市表年度 | OpenAPI 每年 11 月換成隔年；日期年度對不上時照年度取官網同一份表，官網給不出才用 `lib/twse-holiday-calendar.mjs` 封存、SHA 釘住的同年度原件，都沒有就停（JP-85，`docs/reviews/twse-calendar-year-rollover.md`） |
| 法說名單 | `lib/editorial-intake.mjs` 的 `parseMopsConferenceHtml`；先讀 codex43 feed receipt 的 OTC/SII 202610 原清單，實跑重新讀官方當月清單 |
| 追蹤名單 | `parseTrackingUniverse` 直接讀 P1 canonical `docs/podcast/tracking-universe.md`；只讀，不修改 P1 |
| 主題公司 | 顯式 `--content-root` 中 active episode 的 audience／editorial-intake `stock_id`/`code`；可用 `--topic-stocks` 補當週主題。不能從過期 registry 宣稱主題完整 |
| PDF 請求 | `collect-research-documents.mjs::fetchPdf` 的 MOPS 官方 FileDownLoad POST 表單、檔名檢核與 `%PDF-` 檔頭；改用誠實 UA，不沿用舊 browser UA／alternate relay |
| 節流 | P1 `api/_lib/retry-with-backoff.js` + P3 `lib/market-fetch.mjs`：序列、1.2s、最多3 attempts、1s/3s backoff，90s timeout 是既有經驗值但不是延遲保證；WAF／robots terminal |
| Drive | JP-21 Drive API 上傳器（JP-22 接上，取代原 launcher + google_drive raw tools）；只允許 data-cache ID `1VyvBe_EbxINykSCosZ7PgX8FB5_FJgyE` 以下 |

## 手動一次與排程

```bash
python3 podcast/tools/blocked-data-mirror.py --content-root /PATH/TO/mirror/content --feed-runs-root /PATH/TO/drive-feed/runs --root /PATH/TO/state --date 2026-10-30
python3 podcast/tools/blocked-data-mirror.py --content-root /PATH/TO/mirror/content --feed-runs-root /PATH/TO/drive-feed/runs --root /PATH/TO/state --upload-batch /PATH/TO/state/batches/BATCH
```

正式排程不帶 `--date`。Mon..Fri 08:10～20:40 每30分鐘檢查法說；T86 在18:10後且 canonical calendar 確認為交易日才抓，每日一批，不以API空值猜休市。MOPS 清單只有起始時間，因此法說開始後每30分鐘（失敗後依backoff）找官方已列出的簡報，目標為會後2小時內；尚未上傳、網站封鎖、launcher／Drive 延遲會留下缺件，不能保證實際到達或宣稱已驗2小時 SLA。

資料在 `<root>/data-cache/`，原檔 bytes 不變；同 SHA 沿用，不同 SHA 另存完整 SHA 版本。每份 `.meta.json` 記來源、POST表單、Asia/Taipei時間、HTTP狀態、bytes、SHA。失敗原 body 在本機 `state/failures/` 另存 `.error-body.txt` 與原錯誤，避免 HTML 被當成 PDF／T86。WAF不換網域、不偽裝、不清鎖。

週末不執行，48小時窗遇週末等週一檢查（首個逾期槽先再抓一次，失敗才結案）；T86不在非交易日執行；手動首次批次明確是歷史補鏡像，不冒稱法說當日及時交付。`--content-root` 必須是現行正式機 formal-reader 快照中逐檔核 SHA 的當集輸入，`--expect-episode` 與 registry active 必須相同。缺 registry、集數不符或三種 intake（canonical／late-start／preclose）皆缺時，collection 停止外部抓取，留下 `EPISODE_INPUT_MISSING` gap 及 universe.json sources，不拿舊集或部分主題繼續。

上傳 manifest 凍結本批新增原件，父層唯一 ID、raw SHA 逐檔核回後才 DONE。有不明 upload intent 時下一次不再上傳，保留原批次給控制器沿同 ID 唯讀核回，不能刪 intent 當作新額度。每批驗完僅寫一條協調檔 `WAKE_APP`，由 Claude 叫醒，Codex 不呼叫 fire_trigger。

## 安裝門

先真批次上傳與逐檔SHA驗收 → focused／CI綠 → PR Claude exact SHA ACCEPT → merge release，才準備釘住 merged commit 的檔案閉包（清單以 `deploy/prepare-blocked-data-mirror.py` 的 `FILES` 為準；含既有 workspace-roots.mjs）：

```bash
python3 deploy/prepare-blocked-data-mirror.py --repository /PATH/TO/repo --commit FULL_MERGED_SHA --content-root /PATH/TO/mirror/content --feed-runs-root /PATH/TO/drive-feed/runs --unit-output /PATH/TO/new-unit-candidates
systemd-analyze --user verify /PATH/TO/new-unit-candidates/*.service /PATH/TO/new-unit-candidates/*.timer
```

prepare 只從 Git 讀原 bytes，產不可覆寫 pin 與 unit 候選，不安裝或啟動。核對 live host、shared-context PASS、兩個候選與SHA後，由本票主控複製到 `~/.config/systemd/user/`、`systemctl --user daemon-reload`、`enable --now jcv-podcast-blocked-data-mirror.timer`，讀回 `systemctl --user show ... -p NextElapseUSecRealtime` 與生效unit。本票未ACCEPT時 `timer_next=NOT_INSTALLED`。

停用：`systemctl --user disable --now jcv-podcast-blocked-data-mirror.timer`，讓已啟動 oneshot 自然結束，不刪 state、原件或 Drive 資料。保留舊 pin／unit 候選供還原。

## r2 狀態、時間窗與增量規則

`T86-<日期>.json` 只代表已驗成功。失敗原文與 attempt 數留在 `state/`，當日18:10、18:40、19:10、19:40、20:10、20:40可重試；20:40後不再發T86請求。只在 canonical calendar 的交易日執行，包含已核颱風休市例外。

法說從官方開始時間起每30分鐘檢查，目標為法說後2小時內取得；官方只有開始時間，因此採開始時間作更早的保守起算點，沒有臆造結束時間。失敗的外層重試backoff為30／60／120分鐘（上限120分鐘），最多到開始後48小時，首次超時執行先再抓一次，失敗才寫一次final_failure meta並停止重試。timer為Mon..Fri 08:10～20:40 每30分鐘執行；夜間及週末不喚醒，未到48小時的事件等下一個slot重試，已到48小時先再抓一次，成功收件或失敗結案後不再重試；T86仍受上述獨立時間窗限制。官方尚無檔名也留pending，正常清單下次更新可帶入檔名。已知事件在state留存，清單暫時失敗仍可沿原官方端點重試已知PDF。

pending失敗meta與原body在本機 `state/failures/` 留原文，固定身分不含抓取時間，只有HTTP／error／body／pending→final狀態真的改變才更新同一個檔；pending不產不可變新版本、不上傳、不叫醒；結案時另把一次性的final-failure meta寫到data-cache相同相對路徑，只上傳meta（bytes／sha256=null、保留錯誤原文），不產原件、不叫醒。attempt／last_attempt／next_attempt另存state，不能靠meta檔名充當重試狀態。

每週名單是 `data-cache/mops/<週一日期>/universe.json`＋meta，含P1追蹤池與明確主題代碼、來源相對路徑與官方法說清單；PDF meta的 `universe_sources` 只指這個相對路徑（名單變更時指SHA新版本）。不再要求app讀VM路徑。r1已交PDF的舊meta保留，只補新版meta，原PDF bytes不變。

manifest由 `state/uploads.json.pending` 減去逐檔DONE readback後產生，只列尚未交付的新增／新版原件及meta，MIME由程式依副檔名指定。沒有新檔不啟動launcher；只新增失敗／失敗狀態改變時不傳、不WAKE；同批有新增有效原件並逐SHA／mimeType核回才交一次WAKE。metadata單獨補正不冒稱新PDF。

r3：舊PDF ID `1kCocCv7C7svg1TJpRNHCkd_7pN8VDKlx` 的MIME誤標已由Claude在Drive description註明「實際是PDF，以.meta.json為準」，依裁示保留原檔並結案，不修MIME、不重傳。日常上傳沒有update例外。

## VM叫醒交接

入口原件在 **Drive dev-channel 根目錄的 `app-wakeup.md`**。開發機放好tools／data-cache／answers／requests後交一條協調檔訊息：

`codex:p3-devch-tools WAKE_APP text="一兩句說放了什麼及相對路徑"`

由原Claude沿既有對話呼叫 `fire_trigger(trigger_id=trig_01T4vNWUTpMmvvtZqsqfgRd4, text=...)`，Codex沒有該工具，不另開模型或用替代排程。每批data-cache只叫一次，app回 `answers/ANS-YYYYMMDD-<短名>-app-check.md`。實際fire、app-check及手機結果各讀原件，不從WAKE_APP行推論成功。

## r4 結案、續傳與合併

T86在20:40最後一槽仍失敗就寫一次data-cache final-failure meta；若該槽因停機漏跑，下一個工作日時依原日期結案。PDF在官方開始後48小時的首個執行槽先再抓一次，失敗才結案；週末等到週一同樣適用。pending身分使用event_id＋日期＋時間＋檔名；list_sha256只保留於成功的provenance，不使失敗meta或backoff重置。失敗meta不版本化；只有新增有效原件才交WAKE_APP。

每個新原件／meta立即逐檔記pending；collect回單或intent尚未寫完就中斷時，下次從data-cache原bytes重建pending。只有精確DONE（SHA／bytes／MIME）才逐檔移到done；舊批次DONE也讀回採認，未完成intent維持停寫等待原批次唯讀核回，不重送。沒有pending就不啟launcher；只有final-failure meta的批次可以交缺件，但不交WAKE。

PR #83歷史仍含先前27MB大檔，禁止改寫歷史／force push。Claude exact SHA ACCEPT且同head CI全綠後，以squash merge合入release，使大檔不進release歷史；驗merged tree與釘住閉包後刪遠端來源分支。既有GitHub Release資產及SHA保留。排程只能在上述合併門後安裝。


## r6 首次安裝與相容收據

安裝 timer 前，先從本票 r1/r2 本機 data-cache 保留原 bytes 複製到 runtime 的 data-cache（不覆寫異 SHA），再用 r1/r2 已獨立核 SHA 的讀回收據種入 `state/uploads.json`：

```bash
python3 /PATH/TO/merged-pin/podcast/tools/blocked-data-mirror.py --root /PATH/TO/runtime --seed-readback /PATH/TO/r1-raw-readback.json /PATH/TO/r2-raw-readback.json
```

seed 只採認 DONE／VERIFIED_RAW_SHA／RAW_SHA_BYTES_PARENT_MIME_VERIFIED，每檔核 local bytes、readback_sha256、bytes、file_id、parent_id，既有誤 MIME 的指定舊 PDF 依 r3 結案保留，不更新、不重傳。初始 `pending=0` 才安裝；沒有新原件時不啟動 launcher、不寫 WAKE。seed 是一次性的歷史 raw 收據採認；日常舊批次若缺 mime 一律不採認並在 uploads state 記 `LEGACY_MANIFEST_MIME_MISSING` gap，不能崩潰或默認 MIME 合格。

PDF 失敗 meta 與本機 sidecar 的路徑加 event_id／日期／時間的 SHA 身分，同公司同日同名兩場各自結案；若仍碰撞，保留既有檔、記 gap、保持 pending，其他事件繼續處理。list_sha256 仍只屬成功 provenance，不進失敗身分。首次跨過48h的槽先再試一次，失敗才 final；結案後不反覆抓或產生版本。

外部路徑沿用 `PODCAST_WORKSPACE_ROOT` 與 `PODCAST_ENV_FILE`。候選 unit 的 `env -i` 只保留這兩個路徑設定，部署者用 systemd 的 `Environment=` 明確提供絕對路徑；不把憑證內容放進 unit。不提供 workspace 時會明確報錯，不回退舊 P1 位置。本次只修改 repo 範本，不改已安裝 unit 或主機設定。


## G2：R05–R09（覆蓋上面舊版相容／主題接線說明）

既有對應物：R05／R06 沿 `legacy_mime`／`validate_upload`／同批 manifest、intent、readback；R07 沿 `pdf_state_path`／`final_failure`／`immutable`；R08 直接呼叫既有 `workspace-roots.mjs::resolveWorkspaceRoot`；R09 接既有 `wait-drive-session.py` 正常 ready→manifest→packet 與同次 formal-reader snapshot，不另起收料／寫稿系統。

- 舊 manifest 缺 MIME 時只有 receipt `status==DONE` 才留 gap 繼續；STOPPED／未完成／未知 intent 維持停寫。相容不採認成功、不重設 state。
- 新 manifest 有 MIME 而 readback 缺 `mime_type` 就 raise `READBACK_INCOMPLETE`。保留原 manifest／intent／receipt／file ID，沿原 uploader 的唯讀 metadata＋raw 工具核同 ID 的 parent、MIME、bytes、SHA，補回同批 receipt，再執行 `--content-root ... --upload-batch ...`。不以 manifest 值替 metadata，不刪 intent、不新開 batch；恢復只核回同批，不重抓或重傳。
- 碰撞的 final state 轉 pending 並繼續嘗試官方 PDF；真正 final sidecar保持終態。成功時新增 `*.meta.json.superseded.json`，supersedes 綁舊失敗路徑／SHA，resolved_by 綁成功 PDF 路徑／SHA／bytes。即使舊 meta 是不同 event 的碰撞，仍按路徑＋原失敗 SHA＋成功 PDF SHA 留穩定解決收據。所有舊 bytes 保留，app 按 delivery-contract 將已解決的失敗視為歷史。
- launcher、協調檔、預設追蹤池用同一個 canonical workspace resolver；`PODCAST_WORKSPACE_ROOT` 優先於 `.podcast-local.json.workspaceRoot`，缺設定、相對路徑或缺 launcher即停。安裝時從明確 repo/config 解析，unit 在 env -i 中保留該 workspace；不讀 token。

### 當集來源與自動換集

`wait-drive-session.py` 每個正常 feed ready 以原子寫入更新既有 `ready.json`，附同次 `formal_snapshot`／SHA 與 manifest SHA；snapshot 就是生成 session-packet／START-HERE 的那份。reader 原 pattern 增收 audience，正式機零 mutation。

mirror unit 不固定 EP。每次沿顯式 `--feed-runs-root` 按ready captured_at選最新自然 feed（非路徑字序，忽略候選列receipt），核 snapshot、manifest、packet 的 SHA／同集身分／正式 native identity，以 packet episode 自動抽取當集內容至顯式 `--content-root` 下的 SHA 子目錄。intake 依序取一份：`editorial-intake.json`（canonical，producer 現不產出）→ `editorial-intake.late-start.json` → `editorial-intake.preclose.json`；保留原名與 raw bytes。late-start／preclose 檔內 `phase` 必須與檔名相符（`late_start`／`preclose`），不符即拒，不拿盤後件充盤前或反之；`postclose-delta` 只是相對 preclose 的增量，不單獨充當候選底。採用哪份記在 `snapshot-source.json` 的 `intake` 及 universe sources 的 `intake_phase`。缺 audience 記 nonblocking gap。快照須至少新於最近一個已到的 Wed15:35／Fri18:40 台北 feed slot，且 packet 日期、slot、episode皆吻合。EP68→EP69 隨新 ready 自動更新，不靠人工重新安裝。

缺最新 ready、快照過期、packet／snapshot集數不符或三種 intake 皆缺時，只停當集主題部分，記 `EPISODE_INPUT_STALE`／缺件原由及 universe sources；T86和canonical追蹤池繼續。gap-only universe／meta不算有效新原件、不交WAKE；若另有真新增T86／追蹤池PDF，仍按原規則交付。歷史 topic 事件不在目前合法公司集合時不抓。

安裝必須包含 producer：合release後既有開發feed pin須含新版 waiter／formal-reader，再更新mirror；和G4共用feed重釘owner串行，不能只更新consumer後宣稱正常接通。

```bash
PODCAST_WORKSPACE_ROOT=/PATH/TO/explicit-workspace python3 deploy/prepare-blocked-data-mirror.py --repository /PATH/TO/repo --commit FULL_MERGED_SHA --content-root /PATH/TO/mirror/content --feed-runs-root /PATH/TO/drive-feed/runs --unit-output /PATH/TO/new-units
```

prepare只產pin（檔案以 `FILES` 為準）與unit候選，不啟動。核service inactive、保存原unit與runtime state／data-cache SHA清單，systemd verify後替換兩unit、daemon-reload、enable --now **timer**，不啟動service、不seed、不刪runtime。讀回ExecStart的動態content／feed root／workspace／merged pin、enabled／active／next，核既有state及已交10檔前後exact。保留舊pin／unit可回復；自然首跑、2小時、app／手機另驗。


## 2026-11-06 候選：融資與兩階段 feed

MI_MARGN／TPEx融資18:10起有界退避至23:40；最後一分鐘容許正常timer秒數誤差，日期／有限非負餘額驗證不放寬。TWSE只驗唯一信用交易統計表，明細表重複欄名不做dict折疊；官方原bytes留存。重試中的pending失敗只記本機state/failures/與state，不寫data-cache、不產attempt meta；沒有其他新檔就不啟動launcher。到期final_failure才沿既有final_failure()寫一份data-cache/<市場>/<原檔名>.meta.json，每日每市場最多一份，只含缺件與前次錯誤（bytes／sha256=null），不傳失敗raw、不交WAKE；已交付就不重傳。上一交易日漏跑結案仍保留原有.deadline.meta.json。成功後停止重抓。同日第二批snapshot未產生時，mirror可保留同slot首批，直到下一自然slot；不借用其他集或舊slot。

通過日期／餘額驗證的融資原bytes與sidecar併入mirror batch，沿現有upload()的launcher＋Drive Apps raw工具送至data-cache/twse/、data-cache/tpex/，逐檔讀回核SHA／bytes／parent／MIME。report.margin_upload具名列DONE／FAILED／NO_NEW_FILES；失敗仍保存report與intent，不以其他原來源的DONE代融資送達、不盲目重送。已驗成功的同份檔案不重傳，沒有新檔不啟動launcher。候選timer只改分支到23:40，未安裝；待既有驗收與部署授權。
# mac-mini 接線（JP-91）

Linux 原 systemd 介面不變。Mac 兩支均用 JP-90 的 `~/.config/jcv-podcast/dev-hosts.json`：本人擁有的 0600 普通檔、不接受連結或 ACL，`mac_io_platform_uuids` 要列本機 IOPlatformUUID。Linux 仍限定 `jcv-code-dev`。Mac 的工作區經 `--workspace-root` 指定，只讀 P1；feed runs、episode snapshot cache、協調 log 與共用 state 預設由 HOME 推導，不寫 P1 的 `.tmp`。

同一個 `mirror.lock` 涵蓋整個收集／上傳，兩支都用 Python `fcntl.flock`，不依賴外部 `flock`。任一支遇可重試的舊批次，當輪僅續跑該批，不新收集；同批跨輪最多計三次。多個舊 `RETRYABLE`、原件改變或結果未知都停查，不重置次數。

JP-22 上傳結果對應（`python3 -I <release>/podcast/tools/lib/drive_api_uploader.py upload --manifest <batch>/manifest.json --receipt <batch>/upload-receipt.json`）：
- exit 0：收據照舊走 `validate_upload`／`require_readback`，通過才算 DONE、記 done、交一次 WAKE。
- exit 2（確定沒寫入）：intent 存 `RETRYABLE`／`API_NOT_WRITTEN`＋上傳器錯誤代碼（`error`），不計入三次上限（`api_not_written_attempts` 另計）；上傳器的 STOPPED 收據移到該次 `upload-attempt-*/upload-receipt.not-written.json` 留證，下一槽續傳同一 manifest，每槽最多一次。stderr 印一行 `blocked-data-mirror: DRIVE_API_CREDENTIALS_ERROR <CREDENTIALS_*>`（授權檔問題）或 `DRIVE_API_NOT_WRITTEN <代碼>`。
- exit 3 或其他：intent 升 `UNKNOWN_REVIEW_REQUIRED`／`API_UPLOAD_READBACK_REQUIRED`，收據留原處，stderr 印 `DRIVE_API_UPLOAD_UNKNOWN`；先唯讀核回，不盲目重送。
- 舊的 `RETRYABLE`／`USAGE_LIMIT_BEFORE_UPLOAD` 批次（含 JP-20 重新分類者）直接用上傳器續傳原 manifest bytes，不重新收集、不改寫 manifest。

從乾淨工作樹，以完整 commit SHA 乾跑（不建立安裝檔、不啟動工作）：

```sh
for job in blocked-data-mirror weekly-market; do
  /opt/homebrew/bin/python3 -B "deploy/prepare-$job.py" --platform macos --dry-run \
    --repository "$PWD" --commit "$(git rev-parse HEAD)" \
    --workspace-root /Volumes/JCV-Projects/app/portfolio-dashboard
done
```

鏡像週一至五 08:10–23:40 每半小時；週榜週一至五 18:20–20:50 每半小時。主機時區須為 Asia/Taipei（launchd 依主機時區排程）；wrapper 驗 `SHA256SUMS` 並拒絕未列檔案和目錄，只允許在台北排定分鐘內開始，醒來錯過的時段不補跑。若醒來正好是另一個排定分鐘，最多執行當前排程。Mac 兩班若以 5700 秒總時限推算會碰到週三或週五的 15:30–19:30 保留時窗（含兩端），該輪記 `SKIPPED_DRIVE_FEED_WINDOW`，不收集、不上傳也不算重試；不開啟或探測 drive-feed lock。鏡像最後可跑 13:40、19:40 恢復；週榜 19:50 恢復。總時限包含驗檔；監督程序持有共用鎖直到確認子孫已停止。若重掃仍不明，記 `CLEANUP_UNCONFIRMED` 並保留鎖，待主控確認清理；後續 Mac 排程遇鎖競爭會非零離開。兩支各自寫共用 state 下的 `logs/`。準備器不執行 `launchctl`。

## 舊 state 與唯讀核對

```sh
umask 077
/opt/homebrew/bin/python3 -B podcast/tools/report-mirror-drive-readback.py > /path/to/review/mirror-readback.json
```

報告以備份中的 11/23 18:20 批次 manifest 為準，保留全部原件與 sidecar；唯讀列出 `data-cache` 並依層比對目錄、檔名（含 SHA 版本名）、大小、MIME、可得的 SHA 和原始 bytes。只有符合既有 `validate_upload` 的完整讀回才列為可交主控審查的依據；名稱及大小相同、列舉不全、缺檔、SHA 不明都不能解除。工具只印報告，永不產上傳收據、改 state 或寫 Drive。傳輸有原始檔大小上限，大檔可能需另行獨立唯讀取證。

主控先確認共用環境資料、舊機停寫，且沒有另一組 writer。保留備份，將其 `state/`、`batches/`、`data-cache/` 原樣複製到 `~/.local/state/jcv-podcast/blocked-data-mirror/`，不得覆蓋已有不同的 state。準備器首安驗證整份複本及未知批次的 manifest、intent 與每項 SHA，才寫共用 `cutover.json`，原備份不動。兩支都要先看同一份 marker。主控驗收後可啟用排程；11/23 批次未處理前，兩支的 `--upload` 都會停在 `UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED`，不重傳。收尾方式見下方 JP-96 一節；不帶 `--resolve-root` 時仍只印唯讀報告，不解除 intent。

### JP-96：11/23 批次收尾（HA 操作，不重送）

只處理 `weekly-20261123T182000254706+0800`，且 manifest／intent SHA 必須是 `8e0765a8…e6ea`／`65ad8c54…f7b5`（寫死在 `lib/mirror_cutover.py`）；其他批次不受影響、照舊停。依據是 HA 12/4 裁決，不是 11:23 的舊報告；工具每次都重新唯讀列舉。

- **唯讀（預設）**：`--resolve-root` 不帶 `--commit`，只印分類，`writes 0`。只開既有 `mirror.lock`，不建立也不寫入；缺鎖回 `KEEP_UNKNOWN`（`MIRROR_LOCK_MISSING`）。
- **寫入（需維護窗口）**：加 `--commit --owner-approval <json>`，持共用 `mirror.lock`、先驗 `cutover.json`，再新鮮列舉。結果只會有三種：
  - `RECEIPT`：8 項的父層、名稱、唯一 ID、MIME、大小、原始 bytes SHA 全符，寫精確 `upload-receipt.json`，不送檔。採認 uploader 的合法版本命名：原名檔確定是另一份內容（raw SHA 不同或大小不同），且唯一精確符合的是 `<stem>-sha256-<sha><suffix>`。
  - `ABANDON`：完整列舉下 8 項全是 `FILE_ABSENT`／`PARENT_ABSENT`，另寫 `readback-abandoned.json`（狀態 `ABANDONED_READBACK_CONFIRMED_NOT_ON_DRIVE`，不是 `DONE`）。原 intent、manifest、原件 bytes 不動。之後兩支排程不會把這 8 個「精確路徑＋SHA」排回 pending，也不會直接上傳舊批；新日期資料照常處理。
  - `KEEP_UNKNOWN`（exit 2）：部分存在、同名歧義、兩份都精確、另一候選讀不到、列舉不全、權限錯、讀不到完整 raw（例如 MI_INDEX 5,592,715 bytes 超過 adapter 4 MiB）。不寫任何檔，舊批照舊擋。
- 工具不啟動上傳器，也不改 intent。寫入以 link 原子提交、不覆寫；中斷後重跑只會得到同一結論（可能留下無作用的 `.resolution-*` 暫存），已提交的再跑回 `ALREADY_*`，不會再列舉。

批准檔（HA 依裁決原話填寫，鍵值須完全一致）：

```json
{"batch":"weekly-20261123T182000254706+0800",
 "manifest_sha256":"8e0765a80a1bbcfa5df541acabe5f6426e9a57813d60de4fb6ca9e8e6ec6e6ea",
 "intent_sha256":"65ad8c54fd235ae5d79f8bf967d96f2921c03bdcf4efad6c02e5ee8daefdf7b5",
 "approved_at":"2026-12-04T12:0?:00+08:00","source":"prod-requests/jcv-podcast-mirror-weekly-unknown-20261123.md HA 裁決","quote":"<原話>"}
```

步驟（只寫程序；本卡不授權任何服務操作，實際執行時間與路徑由 HA 依原卡核准）：

0. 根目錄：新 repo 內容與受信 release **不寫內碟**，不要沿用準備器預設的 `~/.local/share/...`。`SSD_ROOT` 由 HA 依原卡確認；原卡仍是 HOLD 就不裝，也不藉 JP-96 啟動整體搬遷。共用 state、`mirror.lock`、cutover 與非 repo 設定入口（env 檔、workspace、feed runs、content）維持 HA 核准的現況，不換位置、不讀取值。
1. 釘版來源（以下 `sha=<候選完整 SHA>`）：在 `SSD_ROOT` 下另 clone 一份乾淨、detached 在候選 SHA 的 checkout（`git status` 必須空白）。不用開發 worktree，也不把 checkout 當安裝。它只做兩件事：一次性的收尾工具，以及準備器的 `--repository`。排程一律跑準備器產出的 release。
2. 窗口：避開週三、週五 15:00–19:30。切換前先寫下**兩支排程各自的下一個自然槽**（mirror 週一至五 08:10–23:40 每半小時、weekly 週一至五 18:20–20:50 每半小時），窗口從現在到兩者中較早的那個槽為止。窗口要容得下兩支的排乾、切換、驗回，以及失敗時的退出或回退；容不下就跳過本窗口，等下一個空檔，不趕在自然槽前硬換。
3. 現況與備份（唯讀）：兩個 label `jcv-podcast-blocked-data-mirror`、`jcv-podcast-weekly-market` 各自記錄：
   - 生效 plist 原 bytes 複製到 SSD 備份，並記 `shasum -a 256`；
   - 載入狀態 `launchctl print gui/$(id -u)/<label>`（loaded 與否、`state`、`pid`、program arguments）存檔；
   - 共用 state 的 `state/`、`batches/`、`cutover.json` 複製到 SSD 備份，記 `mirror.lock` 的 inode。
   備份只用來比對證據與還原 plist，不用來蓋回 state。legacy 的 `local.jcv.podcast-weekly-market` 不在範圍，不記錄也不動。
4. 收尾（兩支閒置時）：先唯讀跑一次看分類，再帶 `--commit` 跑一次，兩份輸出都留存。拿不到鎖會回 `BUSY_SHARED_MIRROR_LOCK`，不寫。

   ```sh
   state="$HOME/.local/state/jcv-podcast/blocked-data-mirror"   # HA 核准的現行 state，不搬
   cd "$SSD_ROOT/src-$sha"
   /opt/homebrew/bin/python3 -I -B podcast/tools/report-mirror-drive-readback.py --resolve-root "$state"
   /opt/homebrew/bin/python3 -I -B podcast/tools/report-mirror-drive-readback.py --resolve-root "$state" \
     --commit --owner-approval /path/to/owner-approval.json
   ```

5. 產 release：兩支用**兩個不同的 SSD `--releases-root`**，各配一個**新的空** `--unit-output`（既有 plist 在原位時，準備器會回 `EXISTING_LAUNCH_AGENT_STOP`）。`--workspace-root`、`--env-file`、mirror 的 `--feed-runs-root`／`--content-root`，以及與預設不同的 `--python`／`--runtime-path`，都照第 3 步存下的現行 plist 明傳同一路徑（只取路徑，不讀 env 內容、不換設定）：

   ```sh
   cd "$SSD_ROOT/src-$sha"; out="$SSD_ROOT/unit-candidates/$sha"
   mkdir -p "$out"; mkdir "$out/mirror" "$out/weekly"   # 後兩個必須是新的空目錄
   /opt/homebrew/bin/python3 -B deploy/prepare-blocked-data-mirror.py --platform macos --repository "$PWD" --commit "$sha" \
     --releases-root "$SSD_ROOT/releases/blocked-data-mirror" --unit-output "$out/mirror" \
     --workspace-root <現行 PODCAST_WORKSPACE_ROOT> --env-file <現行 PODCAST_ENV_FILE 路徑> \
     --feed-runs-root <現行值> --content-root <現行值>
   /opt/homebrew/bin/python3 -B deploy/prepare-weekly-market.py --platform macos --repository "$PWD" --commit "$sha" \
     --releases-root "$SSD_ROOT/releases/weekly-market" --unit-output "$out/weekly" \
     --workspace-root <現行 PODCAST_WORKSPACE_ROOT> --env-file <現行 PODCAST_ENV_FILE 路徑>
   ```

   先各加 `--dry-run`，只印 plist、不寫檔；核對路徑是 `$SSD_ROOT/releases/<job>/$sha`，sums 參數（`ProgramArguments` 第 7 項）等於該 head 交付紀錄列出的 SHA256SUMS pin。正式產出後兩支要分開核對：
   - 輸出 JSON 的 `release_sha` 等於 `$sha`、`activated` 為 `false`；
   - 在各自 release 目錄跑 `shasum -a 256 -c SHA256SUMS` 全部 OK，且 `shasum -a 256 SHA256SUMS` 等於 plist 的 sums 參數；
   - 新 plist 與第 3 步的現行 plist 相比，只差 release 路徑與 sums 參數。
6. 換版（兩個 label 各做一次，一次一支，不用 `kickstart`）：
   1. 排乾：`launchctl print` 顯示沒有 `pid`、state 不是 running，且 `mirror.lock` 沒有持有者（`lsof` 唯讀查）。在途工作最多等 5700 秒的監督時限；逾時就停止換版、照原狀不動，不砍程序、不動鎖。
   2. 卸載：第 3 步記為已載入的才 `launchctl bootout gui/$(id -u)/<label>`，再以 `launchctl print` 確認已不在；原本未載入的不做 bootout。
   3. 替換：把第 5 步的新 plist 以原檔名、原權限放回原位，並記新檔 `shasum -a 256`。
   4. 載入：第 3 步記為已載入的才 `launchctl bootstrap gui/$(id -u) <plist>`；原本未載入的維持未載入。
   5. 驗回：放回位置的 plist SHA 等於第 6.3 步記下的新檔 SHA，plist 內容指向 `$SSD_ROOT/releases/<job>/$sha`、sums 參數相符。第 3 步記為已載入的，另以 `launchctl print` 核 program arguments 同樣指向新 release；原本未載入的只核檔案，並確認 `launchctl print` 仍查無此 job（維持未載入），不要求 loaded argv。兩支都核過才算換版完成。
   舊 pin `315b9e31` 遇到放棄紀錄仍停在 `UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED`，不會重送。
7. 驗收：只等自然槽，不手補歷史時槽，也不用 `kickstart`。**mirror 與 weekly 分開驗**，各看自己的下一個有效槽（weekly 目標週一 18:20；mirror 是週一至五 08:10 起每半小時）。各自的 log／批次收據要有新批次、新資料日期、逐檔 SHA，新 manifest 不含 11/23 的 8 項。單看一支的收據不能代表另一支已恢復。`SKIPPED_DRIVE_FEED_WINDOW`、exit 0 或取鎖成功都不算恢復。

回退（只還原 plist 與載入狀態，不動 state）：

- 依第 6 步同樣排乾；新 job 已載入的才 `bootout`。放回第 3 步備份的原 plist bytes，SHA 須等於第 3 步記下的**原** SHA。原本已載入的再 `bootstrap`，並用 `launchctl print` 驗回原 program arguments；原本未載入的維持未載入，只核檔案 SHA 與未載入狀態。
- 結論是 `RECEIPT`：舊 pin 會採認這份精確 `DONE` 收據並繼續排程。收據保留，不刪。
- 結論是 `ABANDON`：舊 pin 照舊停在 `UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED`，不重送。`readback-abandoned.json` 留在原處當稽核紀錄，不要刪也不要移走；要再前進就重新換上候選 release。若要推翻放棄結論，屬於新的本人裁決，不在回退範圍。
- 結論是 `KEEP_UNKNOWN`：沒有寫入，不需回退。
- 換版後新批次已產生的收據、`state/uploads.json` 都保留。不要用第 3 步的備份蓋回，也不要手動恢復舊帳。SSD 上的 release 保留，不刪。

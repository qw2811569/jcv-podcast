# Dev-channel blocked-data-mirror

只在開發機 jcv-code-dev；不寫正式機、Notion、inbox、method。上傳使用既有 P1 `scripts/launch-codex.sh --local BRIEF` → Drive Apps raw 上傳，新增程式只產 manifest、呼叫既有 launcher、驗收回單，沒有另一套 Drive API client，也不讀 token。

## 既有對應物

| 功能 | 直接沿用／對齊 |
|---|---|
| 交易日（含颱風） | `lib/research-mainline-strategy.mjs` 的 TWSE holidaySchedule parser + `lib/market-closure.mjs` 雙市場休市公告；helper 直接 import，沒有另算日曆 |
| 法說名單 | `lib/editorial-intake.mjs` 的 `parseMopsConferenceHtml`；先讀 codex43 feed receipt 的 OTC/SII 202610 原清單，實跑重新讀官方當月清單 |
| 追蹤名單 | `parseTrackingUniverse` 直接讀 P1 canonical `docs/podcast/tracking-universe.md`；只讀，不修改 P1 |
| 主題公司 | 顯式 `--content-root` 中 active episode 的 audience／editorial-intake `stock_id`/`code`；可用 `--topic-stocks` 補當週主題。不能從過期 registry 宣稱主題完整 |
| PDF 請求 | `collect-research-documents.mjs::fetchPdf` 的 MOPS 官方 FileDownLoad POST 表單、檔名檢核與 `%PDF-` 檔頭；改用誠實 UA，不沿用舊 browser UA／alternate relay |
| 節流 | P1 `api/_lib/retry-with-backoff.js` + P3 `lib/market-fetch.mjs`：序列、1.2s、最多3 attempts、1s/3s backoff，90s timeout 是既有經驗值但不是延遲保證；WAF／robots terminal |
| Drive | feed／EP68 的既有 launcher + google_drive raw tools；只允許 data-cache ID `1VyvBe_EbxINykSCosZ7PgX8FB5_FJgyE` 以下 |

## 手動一次與排程

```bash
python3 podcast/tools/blocked-data-mirror.py --root /PATH/TO/state --date 2026-10-30
python3 podcast/tools/blocked-data-mirror.py --root /PATH/TO/state --upload-batch /PATH/TO/state/batches/BATCH
```

正式排程不帶 `--date`。全天（含週末）每30分鐘檢查法說；T86 在18:10後且 canonical calendar 確認為交易日才抓，每日一批，不以API空值猜休市。MOPS 清單只有起始時間，因此法說開始後每30分鐘（失敗後依backoff）找官方已列出的簡報，目標為會後2小時內；尚未上傳、網站封鎖、launcher／Drive 延遲會留下缺件，不能保證實際到達或宣稱已驗2小時 SLA。

資料在 `<root>/data-cache/`，原檔 bytes 不變；同 SHA 沿用，不同 SHA 另存完整 SHA 版本。每份 `.meta.json` 記來源、POST表單、Asia/Taipei時間、HTTP狀態、bytes、SHA。失敗原 body 在本機 `state/failures/` 另存 `.error-body.txt` 與原錯誤，避免 HTML 被當成 PDF／T86。WAF不換網域、不偽裝、不清鎖。

週末仍跑法說窗，T86不在非交易日執行；手動首次批次明確是歷史補鏡像，不冒稱法說當日及時交付。`--content-root` 必須指向開發機現行 feed／episode 原件；缺主題檔時只有 canonical 追蹤池與顯式 topic-stocks，collection receipt 會列真正用到的來源，不能把歷史 registry 當今日主題確認。

上傳 manifest 凍結本批新增原件，父層唯一 ID、raw SHA 逐檔核回後才 DONE。有不明 upload intent 時下一次不再上傳，保留原批次給控制器沿同 ID 唯讀核回，不能刪 intent 當作新額度。每批驗完僅寫一條協調檔 `WAKE_APP`，由 Claude 叫醒，Codex 不呼叫 fire_trigger。

## 安裝門

先真批次上傳與逐檔SHA驗收 → focused／CI綠 → PR Claude exact SHA ACCEPT → merge release，才準備釘住 merged commit 的9檔閉包：

```bash
python3 deploy/prepare-blocked-data-mirror.py --repository /PATH/TO/repo --commit FULL_MERGED_SHA --unit-output /PATH/TO/new-unit-candidates
systemd-analyze --user verify /PATH/TO/new-unit-candidates/*.service /PATH/TO/new-unit-candidates/*.timer
```

prepare 只從 Git 讀原 bytes，產不可覆寫 pin 與 unit 候選，不安裝或啟動。核對 live host、shared-context PASS、兩個候選與SHA後，由本票主控複製到 `~/.config/systemd/user/`、`systemctl --user daemon-reload`、`enable --now jcv-podcast-blocked-data-mirror.timer`，讀回 `systemctl --user show ... -p NextElapseUSecRealtime` 與生效unit。本票未ACCEPT時 `timer_next=NOT_INSTALLED`。

停用：`systemctl --user disable --now jcv-podcast-blocked-data-mirror.timer`，讓已啟動 oneshot 自然結束，不刪 state、原件或 Drive 資料。保留舊 pin／unit 候選供還原。

## r2 狀態、時間窗與增量規則

`T86-<日期>.json` 只代表已驗成功。失敗原文與 attempt 數留在 `state/`，當日18:10、18:40、19:10、19:40、20:10、20:40可重試；20:40後不再發T86請求。只在 canonical calendar 的交易日執行，包含已核颱風休市例外。

法說從官方開始時間起每30分鐘檢查，目標為法說後2小時內取得；官方只有開始時間，因此採開始時間作更早的保守起算點，沒有臆造結束時間。失敗的外層重試backoff為30／60／120分鐘（上限120分鐘），最多到開始後48小時，超時只寫一次final_failure meta、不再抓PDF。timer全天（含週末）每小時10／40分執行，避免夜間、跨週與週末中斷這個48小時窗；T86仍受上述獨立時間窗限制。官方尚無檔名也留pending，正常清單下次更新可帶入檔名。已知事件在state留存，清單暫時失敗仍可沿原官方端點重試已知PDF。

失敗meta與原body只在本機 `state/failures/` 留原文，固定身分不含抓取時間，只有HTTP／error／body／pending→final狀態真的改變才更新同一個檔；不產不可變新版本、不上傳、不叫醒。attempt／last_attempt／next_attempt另存state，不能靠meta檔名充當重試狀態。

每週名單是 `data-cache/mops/<週一日期>/universe.json`＋meta，含P1追蹤池與明確主題代碼、來源相對路徑與官方法說清單；PDF meta的 `universe_sources` 只指這個相對路徑（名單變更時指SHA新版本）。不再要求app讀VM路徑。r1已交PDF的舊meta保留，只補新版meta，原PDF bytes不變。

manifest只列 `collection.json.new_files` 的本批新增／新版原件及meta，MIME由程式依副檔名指定。沒有新檔不啟動launcher；只新增失敗／失敗狀態改變時不傳、不WAKE；同批有新增有效原件並逐SHA／mimeType核回才交一次WAKE。metadata單獨補正不冒稱新PDF。

一次性修復唯一舊Drive ID `1kCocCv7C7svg1TJpRNHCkd_7pN8VDKlx` 的mimeType=application/pdf，必須顯式寫進手動manifest.mime_repair；改前／後raw SHA與bytes一致、記獨立收據。日常timer manifest沒有這欄，其餘所有檔禁止update。舊meta來源不直接覆寫，照新版檔名交付。

## VM叫醒交接

入口原件在 **Drive dev-channel 根目錄的 `app-wakeup.md`**。開發機放好tools／data-cache／answers／requests後交一條協調檔訊息：

`codex:p3-devch-tools WAKE_APP text="一兩句說放了什麼及相對路徑"`

由原Claude沿既有對話呼叫 `fire_trigger(trigger_id=trig_01T4vNWUTpMmvvtZqsqfgRd4, text=...)`，Codex沒有該工具，不另開模型或用替代排程。每批data-cache只叫一次，app回 `answers/ANS-YYYYMMDD-<短名>-app-check.md`。實際fire、app-check及手機結果各讀原件，不從WAKE_APP行推論成功。

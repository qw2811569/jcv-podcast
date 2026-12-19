# 週市場材料與 MI_INDEX 鏡像

`weekly-market-materials.py` 載入 [twse-fetch v1.1.2](../podcast/app-tools/twse-fetch/README-v1.1.2.md)，從 MI_INDEX 和 T86 計算每日完整母體，再按週累加外資與投信的買賣超粗估金額。四榜附日期、來源、SHA 與缺件清單，發布前仍須獨立查證。

預設按週一到週五各自的年份讀日曆。2026-12-28 至 2027-01-01 跨年，元旦休市，12/31 收齊四天即為完整週。2027-01-04 至 01-08 改用 2027 日曆。缺週內任一年度時回 `CALENDAR_UNAVAILABLE`，診斷留在 `state/weekly-results/weekly/`，不發布該週榜。跨年不要指定單檔 `--calendar-file`。

```bash
# 手動歷史驗證，不宣稱及時性；日期必須≤台北今日。
python3 podcast/tools/weekly-market-materials.py --root /PATH/TO/runtime --date 2026-10-30
# 已有核准 uploader 的正常管道；共用lock，busy保留下槽，不清鎖。
python3 podcast/tools/weekly-market-materials.py --root /PATH/TO/runtime --upload
```

週榜與原鏡像分開排程，Mon..Fri 18:20～20:50每30分鐘，預留原T86槽10分鐘。共用lock防止兩程序搶寫。每次補同週已到收盤日缺的MI_INDEX及T86，成功raw不重抓；壞raw不自動覆蓋；WAF原文保留state/failures並可於下槽正常重試，不繞封鎖。pending不發布；20:50最後槽失敗才透過mirror.final_failure交一次終態meta，後續成功沿mirror.supersede_failure新增不可變resolution（綁舊meta SHA及成功raw），保留舊meta與SHA版本；app按同批合法版本讀取。週榜狀態FULL_WEEK／WEEK_TO_DATE／UNAVAILABLE分開；來源不齊的週榜null／四表說明只留state/weekly-results；不把失敗診斷當有效新原件叫醒。公開端以final-failure meta及app工具null說明缺件，有可算週榜才寫data-cache/weekly。未知upload intent透過mirror.check_prior_batches統一阻止新批次；legacy DONE與現代缺MIME恢復都沿G2，不另寫第二套守門，沿原批次readback恢復，不盲重送。

## 準備候選包

在開發工作樹指定合併後完整 SHA、獨立暫存目錄與既有 workspace。下列命令只產生候選檔，不能拿產出的 Linux systemd unit 安裝到 macOS。

```bash
python3 deploy/prepare-weekly-market.py --repository "$PWD" --commit "$SHA" \
  --workspace-root "$WORKSPACE" --releases-root "$STAGE/releases" --unit-output "$STAGE/units"
(cd "$STAGE/releases/$SHA" && shasum -a 256 -c SHA256SUMS)
```

核對 `source-manifest.json` 的 release_commit、16 個來源檔及其長度和 SHA。另以 `SHA256SUMS` 驗證來源檔與 manifest。prepare 不啟動服務，重做同一版遇到檔案內容不符會中止。

## 正式機換版與回退（交 HA，僅說明）

1. 依 [正式機復原手冊](../docs/ops/RESTORE.md) 取得核准，在允許時段核對現用版、啟動路徑、工作目錄與主機檢查。原始碼的 CLI 仍限 `jcv-code-dev`。須先核實現行 mac-mini 如何套用已核准的主機設定，不能直接用這份 CLI 覆蓋正式版或略過檢查。若有差異，先核對差異及實裝檔的校驗清單再切換。
2. 週市場材料獨立放在 `~/.local/share/jcv-podcast/weekly-market/releases/<合併後完整 SHA>/`。保留舊目錄，整包換版。新版入口為 `podcast/tools/weekly-market-materials.py`，同包的 `podcast/app-tools/twse-fetch/` 必須包含 `twse-fetch-v1.1.2.py`、`trading-calendar-2026-v1.0.1.json` 和 `trading-calendar-2027-v1.0.0.json`。保留鏡像所需的 v1.0.2。共用的 `~/.local/state/jcv-podcast/blocked-data-mirror/`、鎖、原件與上傳狀態維持原樣。
3. 不新增 launchd 工作，不改時段。核對 `jcv-podcast-weekly-market.plist`，若寫死舊 release 路徑，只更新該路徑並重新載入。若經固定入口，僅切換其目標。驗證實際入口及下一輪日誌與週榜 JSON 的版本、日期和狀態。回退時恢復先前入口與版本，保留新舊原件。
4. `blocked-data-mirror.py` 每次只判斷指定日。OpenAPI 年份不符時，依日期查同年官方端點，再嘗試該年封存原件，缺件會中止。合成跨年週測試已覆蓋年度切換，不需更換獨立的鏡像排程。

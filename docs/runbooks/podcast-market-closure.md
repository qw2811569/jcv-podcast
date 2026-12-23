# 臨時休市日曆更新

正式來源是 `podcast/tools/lib/market-closure.mjs` 的逐日已確認對照。TWSE 年度日曆由 `parseResearchMainlineTradingCalendar` 讀原 bytes；臨時公告不能因行情 API 缺資料而自動補入。這兩份資料分別供錄音日基期與 research-mainline 交易窗使用，新增公告時需同時檢查兩條路徑。

1. 取得交易所公告原件，記完整 `YYYY-MM-DD(weekday)` 日期、公告 URL、取得時間與審核人。若公告只涵蓋單一市場，不能填入雙市場對照。
2. 審核後在 `CLOSED_AIR_DATES` 增加當日與最後完整交易日，保留 URL、取得時間和審閱收據。同一個改動要把 `WINDOW_CALENDAR_VERSION` 換成新版本名，並在 `calendarHashes` 加上新雜湊、保留舊版本那一行；只加日期不換版本，程式一載入就丟 `WINDOW_CALENDAR_VERSION_MISMATCH`，放料會起不來。更新測試用的官方日曆原件時，檢查週次、漏列與重複日；原件的 SHA 變更需按既有 pin 流程處理，不能改已封存行情。這一步只適用放料分支；主線要先讓 `owner-ruled-card.mjs` 認得舊版本名，否則已蓋舊版本名的圖卡會驗不過。
3. 跑 `node --test podcast/tools/research-mainline-v3-last-trading-day.test.mjs podcast/tools/research-mainline-v2-first-trading-day.test.mjs`。確認休市日期只回退至公告支持的交易日，未知日期仍為未知，整週休市仍停止計算。
4. PR 審查後再由 release owner 處理 manifest／正式 pin／verify-only。開發樹的測試與舊正式收據均不代表新版已部署。

2026-10-23(Fri) 薔琵颱風一筆的公告為 [TWSE 全市場休市公告](https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf)；2026-10-30(Fri) 20:28:26 +08:00 取得 HTTP 200 PDF，原始審閱收據在 `/home/chenkuichen/app/test/.tmp/session-coordination.md` 的 2026-10-30(Fri) 17:35:21 +08:00 `codex:p3-ep68-hotfix ACCEPT`。當次正式機 verify-only 歷史 PASS 見同檔 17:53:19；這次 PR 的整合 SHA 尚未接受正式驗收。

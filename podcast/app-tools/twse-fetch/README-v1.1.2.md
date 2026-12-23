# twse-fetch 1.1.2 跨年週榜

將 `twse-fetch-v1.1.2.py`、`trading-calendar-2026-v1.0.1.json`、`trading-calendar-2027-v1.0.0.json` 放在同一目錄。使用 Python 3.9 以上標準函式庫。以下從該目錄執行，鏡像須備齊每日原件與對應的 meta。

```bash
python3 -I twse-fetch-v1.1.2.py --start 2026-12-28 --end 2027-01-01 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out rollover.json
python3 -I twse-fetch-v1.1.2.py --start 2027-01-04 --end 2027-01-08 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out first-week.json
```

週榜從週一算到指定日，並逐日查完週一至週五的日曆，判斷是否涵蓋所有交易日。預設依日期選年，不必拆週。2026-12-30 為 `WEEK_TO_DATE`。元旦休市，12/28 到 12/31 四個交易日資料齊全時，算到 12/31 或 1/1 都是 `FULL_WEEK`。2027 首個完整週需 1/4 到 1/8 五天資料。

缺少週內任一年、檔案年份不符或日曆無法解析時，週榜回 `UNAVAILABLE`、`CALENDAR_UNAVAILABLE`、`data: null`，CLI 結束碼為 2。單年自訂檔可用 `--calendar-file`，該選項固定只讀指定檔，跨年請省略。個股日資料 `STOCK_DAY` 需自行提供 `--stocks`，週榜不需指定個股。

[四榜口徑、缺值與鏡像規則](README-v1.1.1.md#四榜口徑與缺值) 沿用 v1.1.1。週榜只涵蓋資料齊全的子母體，可能漏掉真實前十，不得當完整 Top10。套件準備與換版見[週市場材料維運說明](../../../deploy/weekly-market-materials.md)。

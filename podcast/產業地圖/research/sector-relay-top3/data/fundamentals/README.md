# 11 檔課程席位：基本面歷史原件

實取：2026-09-09(Wed) 13:04–13:06 Asia/Taipei。查詢區間：2021-01-01(Fri) 至 2026-09-08(Tue)。狀態：**44 個原件已存；不是歷史當時可得的 PIT 資料集。沒有計算分數、排名或報酬結果。**

名單來自六鏈 `competition.members` 中的台股直接席位，去重後為 2317、2382、6669、2330、3711、2383、6274、6213、1519、1513、1503。各鏈檔案 SHA 與席位對照記在 manifest 的 plan；這是目前教材樣本，不能當歷史全市場母體。

|資料集|原件數|原始列數|可用欄位／口徑|
|---|---:|---:|---|
|TaiwanStockMonthRevenue|11|754|revenue、revenue_year、revenue_month、create_time|
|TaiwanStockBalanceSheet|11|21,354|Inventories，各股 22 個季末；另保留全部原始 type|
|TaiwanStockFinancialStatements|11|3,801|Revenue、GrossProfit、CostOfGoodsSold，各股 22 季；全部損益原列保留|
|TaiwanStockPER|11|15,169|各股 1,379 個日期的 PER、PBR、dividend_yield；PBR 本批皆正值|

合計 41,078 列、420,334 bytes gzip；最大一包原始 JSON 372,717 bytes。44／44 raw 與 gzip SHA 均獨立重驗，自然鍵重複 0。含 manifest 與 grain-check 的整個資料夾約 1 MiB。

## 日期與修訂限制

月營收 `date` 是次月的索引標籤。例如 API `date=2021-01-01` 對應經濟月份 2020-12，原件保留這筆前導月份，研究須用 revenue_year/month 選經濟期間。財報 `date` 則是季末報表期間，不能當正式公告日。[FinMind 基本面文件](https://finmind.github.io/tutor/TaiwanMarket/Fundamental/)

`create_time` 是 FinMind 入庫日期，2026-04-21 前歷史欄位空白；該日起始填充值亦不是公告時間。本批每股 62 列空白，沒有觀察到晚於查詢截止日的 create_time，**這仍無法證明歷史可得版本或未經修訂**。原件是本次抓到的歷史資料，不是回到各個決策日重新抓取的原貌。[FinMind 欄位說明](https://finmind.github.io/tutor/TaiwanMarket/Fundamental/#taiwanstockmonthrevenue)

最後經濟月份為 2026-08：2317、2382、6669、2383、6274、6213。其他 2330、3711、1519、1513、1503 最後為 2026-07。不能把查詢截止日或資料集存在，解釋成每家公司已完整公布八月營收。

損益與資產負債表均從 2021-03-31(Wed) 到 2026-06-30(Tue)，每股 22 季。使用「月末＋45 日、季末＋120 日」只能稱研究的保守落後假設，不能升格成正式公開時點或修訂防護。

PER 是歷史觀測日資料，欄位值原樣保留，沒有計算估值百分位。不可將零／空值視為便宜；也沒有 forward EPS、預期差、產品級毛利或完整 DCF。[FinMind 技術面文件](https://finmind.github.io/tutor/TaiwanMarket/Technical/#perpbr-taiwanstockper)

## 季報 Revenue 的 grain 核對

`grain-check.json` 可直接機讀。`pair_columns` 定義每家公司 `all_pairs` 的欄位順序；所有 242 筆季度配對都保留。`verified_pairs` 只收季報 Revenue 與三個月營收和**完全一致**的 129 筆，不把近似值標成完全對帳。

11 家各有 16 筆非 Q1 季度，合計 176／176 的 Revenue 皆更接近當季三個月和，而非年初至今和，支持這批 Revenue 為單季口徑。Q1 單獨無法區分單季與累計。113 筆存在月報／季報差額，原因尚未逐一查證；最大差額為台燿 2025-06-30(Mon) 的 1.02505%。原始季報值保持不動，不用月報相加覆寫。

台積電、日月光投控、華城各 22 季都精確吻合。其他公司的單季量級獲得實證支持，但仍保留個別財報調整／修訂的對帳待辦。GrossProfit、Inventories 都來自相同公司與季末的原件欄位；`_per` 類型是比例，不能混當金額。EPS 不直接跨季加總，配股或分割可能造成股數基準不同。

## 重跑與安全限制

```sh
node --test docs/self-media/podcast/產業地圖/research/sector-relay-top3/fundamental-snapshots.test.mjs
node --env-file=.env.local docs/self-media/podcast/產業地圖/research/sector-relay-top3/fundamental-snapshots.mjs --collect
```

collector 已通過 10 項測試；Token 僅在 Node 環境變數與授權 header 使用，不入 URL、原件收據或 log。先完成 2330 三項基本面 probe，再做 PER range probe，接續其餘公司；probe 原件沿用 cache，總共 44 個唯一 API 呼叫，上限 48。每次 20 秒 timeout、無重試，HTTP／授權／安全挑戰／過大 body／總額度錯誤即停。失敗請求仍計入 attempts，重新執行不會自動重試。完整 cache 重跑只驗 SHA，不再發 API。

manifest SHA：`41ee717f68ebe26bfb93e30c1dd754db06aad598039d62db5efffcf96678e036`。
grain-check SHA：`350666c540ef77ac9cb0e0b0e413a6e6962211fdf4661ebe2f4fadfdfb62a520`。

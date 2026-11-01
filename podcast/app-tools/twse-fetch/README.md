# twse-fetch 1.0.0

輸入含頭尾的日期區間，抓官方盤後資料、列日期／錯誤與逐檔金額前十。Python 3.9+ 標準函式庫，無 requirements、無安裝；app 能力依 dev-channel/app-capabilities.md 的 Python 3.13／python3 -I 實測。程式不碰 Drive、Notion、密鑰，不呼叫其他程式或模型。

```bash
python3 -I twse-fetch-v1.0.0.py --start 2026-10-27 --end 2026-10-30 --stocks 2330,2317 --out result.json
python3 -I twse-fetch-v1.0.0.py --start 2026-10-30 --end 2026-10-30 --mirror-dir /PATH/TO/downloaded/twse --raw-dir raw --out result.json
```

`--stocks` 是 STOCK_DAY 的上市代碼清單，預設2330；不是全市場股票列表。`--mirror-dir` 直接放 `T86-YYYYMMDD.json` 及同名 `.meta.json`，需事先自行下載；工具只讀本機目錄，優先核 SHA、bytes、source_endpoint、fetched_at，錯誤／損壞就 null，不改走另一份資料來掩蓋錯誤。未有鏡像才直接抓官方。

輸出 `days[]` 每列包含 `data_date=YYYY-MM-DD`、完整西元年＋星期的 `date_label`；`sources` 有 `data`／`error`，以及 `source_endpoint`、`request_form`、`fetched_at`（Asia/Taipei）、HTTP status、bytes、sha256。每個 row／數字繼承所屬 source envelope 的日期與取得時間；Top10 的 `source_refs` 明確綁 MI_INDEX、T86 兩個 envelope。錯誤 `data=null`，保留錯誤原文與原 response_text；未知／非法數值不補0、不前填。`--raw-dir` 可保存依SHA命名的原bytes。部分來源缺件仍寫完整JSON，exit 2；全齊 exit 0。

| 功能 | 端點與既有對應物 |
|---|---|
| MI_INDEX 指數／類股／股票漲跌／成交分類 | P3 `collect-market-pack.mjs::collectTwse`：`rwd/zh/afterTrading/MI_INDEX?date=YYYYMMDD&type=ALL&response=json`；僅價格指數表、不混報酬指數，廣度只用「股票」欄；成交值保留官方分類，不冒稱 FMTQIK 全市場值 |
| BFI82U | 同 producer 的 `rwd/zh/fund/BFI82U?dayDate=YYYYMMDD&type=day&response=json`（用 dayDate） |
| T86 | P3 `build-research-market-history.mjs` 與 P1 `api/_lib/twse-market-data.js`：`rwd/zh/fund/T86?date=YYYYMMDD&selectType=ALLBUT0999&response=json`；股票股數，不是張數；驗官方回傳date |
| STOCK_DAY | P1 TWSE adapter 的官方 `rwd/zh/afterTrading/STOCK_DAY?date=YYYYMM01&stockNo=CODE&response=json`；每檔每月只抓一次，逐日取精確民國日期列，沒有目標日即null |
| futContractsDate | 本票先查 P1 `scripts/`、`api/`、`src/` 未找到同端點；依 app-capabilities 及官方實測表單新增標準庫 adapter，POST `www.taifex.com.tw/cht/3/futContractsDate`，commodityId=TXF；只取臺股期貨／外資／未平倉多空淨額口數，排除小型／微型；驗回傳表頭日期，表單回音不算資料日期 |
| 櫃買 openapi | P1 `scripts/lib/podcast-official-close.mjs` 的 `tpex_mainboard_daily_close_quotes`，Date=民國YYYMMDD；此端點只回最新日，舊日明列 DATE_MISMATCH，不改走已擋的dailyQ或補值 |
| 外資／投信逐檔前十 | P3 `build-research-market-history.mjs::parseResearchMarketDay` 股數口徑及 MI_INDEX 收盤欄，同欄名配對；四張榜＝外資／投信 × 買超／賣超，單日股數×當日收盤價（TWD），明確標「粗估」；外資排除外資自營商。母體為T86與MI_INDEX可配對的四碼上市證券，不冒稱雙市場普通股或真實成交金額，未配價逐檔null列missing |

Python 可攜版是上列同端點／同欄名／同單位的有界移植，不引入第二種指數、廣度或法人金額定義。P1保持唯讀。盤後分析教訓庫A未在本機／Drive具名搜尋找到，本票不假稱讀過；既有P1/P3事故、來源與實測坑已逐項對照，原教訓庫待Claude補來源做差異核對。

序列請求至少間隔1.2秒（P1最小1秒＋P3法說1.2秒），最多3 attempts；僅網路／408／425／429／5xx重試，等待1秒／3秒，Retry-After超過5秒就停。90秒timeout沿P3現況：既有註解明說量測不足，可能砍掉非常慢的官方回應，不能當延遲保證。WAF／robots、4xx、壞schema、日期錯置不重試、不偽裝UA、不換網域；UA為jcv-podcast-twse-fetch/1.0。不可同時啟多個工具程序對同站扇出。

資料來自官方單源，發布前仍須第二來源與當日新聞雙證；工具成功不代證已雙證。日期區間含週末／休市會留下官方缺件，不猜交易日。法說PDF與自動管道另見 `deploy/blocked-data-mirror.md`。

離線fixture：repo 執行 `python3 podcast/tools/dev-channel-tools.test.py`，禁止連網。實跑原件位於 `evidence/`：gzip為整理JSON；tar.gz為官方原bytes與原始第一次失敗輸出；final-official-raw.tar.gz為第二次真實transport原件（含T86鏡像），最終MI正規化由同bytes離線重播，含 parser 修復來源鏈；`live-summary.json` 為逐日逐源狀態，不把櫃買歷史缺口改綠。

版本：1.0.0；來源 commit：985b5777a074b173c11a635651e0d437a9e17bb7；P1唯讀查核HEAD：96b7ddecef006e700ed45da3534782f277695368。改版另開 `twse-fetch-vX.Y.Z.py`，不覆蓋已交付版本。Drive交工具只放主程式與README，evidence留PR，避免每次下載整包行情。

檔案SHA256（README自身SHA列在同批answers回單，避免自我雜湊循環）：

| 檔案 | sha256 |
|---|---|
| `evidence/20261027-20261030.json.gz` | `378a74afd43ee335b4337ab7657117e93c67972d32114342cb4f00e2cb6c1007` |
| `evidence/final-official-raw.tar.gz` | `d661e5433f5799e7741edc4d84eb87c69d5e6fe65a8c1c41fccb02a75fecf39d` |
| `evidence/live-summary.json` | `21d817d2b52da13a929b70f86edddbcdcc3ebdf5a63cd4adb31de2bc648a9158` |
| `evidence/network-probes.json` | `eacdd6a5045cff81b38a9a3692d42a5f7eadee533fbc96a76d382926f5f7a307` |
| `evidence/official-raw.tar.gz` | `c1f0c1ee6011d6ca060c2f09ea4dac6a2f6eec06fe295424faa4551d65acbeb4` |
| `twse-fetch-v1.0.0.py` | `737c607c7d1fad06f157ff5a466744b79e72628751b0a9d3f4d0350a6439b37e` |

# twse-fetch 1.0.2

輸入含頭尾的日期區間，抓官方盤後資料、列日期／錯誤與逐檔金額前十。Python 3.9+ 標準函式庫（台北固定 +08:00，不依賴 tzdata），無 requirements、無安裝；app 能力依 dev-channel/app-capabilities.md 的 Python 3.13／python3 -I 實測。程式不碰 Drive、Notion、密鑰，不呼叫其他程式或模型。

## 2027 年交易日曆

2026-12-14 取自[臺灣證券交易所市場開休市日期 OpenAPI](https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule)（民國 116 年）。29 列逐欄核對與 repo 留存的官方原件一致。用既有解析器產生 `trading-calendar-2027-v1.0.0.json`，`canonical_sha256` 指向該原件。

```bash
node podcast/tools/blocked-data-calendar.mjs calendar-profile podcast/tools/fixtures/twse-holiday-schedule/openapi-2027.json
```

全年 104 個週末日，另有 19 個平日無交易。2/2、2/3 僅結算交割，12/31 為隔年元旦補假。1/4、2/1、2/11 是交易日。
已發行的 Python 工具預設使用 2026 年檔案。查詢 2027 年時請指定 `--calendar-file trading-calendar-2027-v1.0.0.json`，只有日資料能分年查詢。

**週榜限制**　v1.1.1 每次都檢查週一至週五。2026-12-28 至 2027-01-01 橫跨兩年，即使只算到 12/31，指定任一年度檔都會回 `CALENDAR_UNAVAILABLE`，也無法拆週計算。現有 weekly-market 套件只帶 2026 日曆，預設執行時 2027 每週都會失敗。跨年週榜與 weekly-market 打包 2027 日曆由 JP-49 處理。

2027 年日曆檔 SHA-256 為 `da02c465e51fe4e16bd5e1f3103a0785091b9c7937feec3b2b3fe9e632a824d7`。

## 使用方式

```bash
python3 -I twse-fetch-v1.0.2.py --start 2026-10-27 --end 2026-10-30 --stocks 2330,2317 --out result.json
python3 -I twse-fetch-v1.0.2.py --start 2026-10-30 --end 2026-10-30 --mirror-dir /PATH/TO/downloaded/twse --raw-dir raw --out result.json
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

資料來自官方單源，發布前仍須第二來源與當日新聞雙證；工具成功不代證已雙證。週末／休市依隨附 canonical calendar profile 直接標 NON_TRADING_DAY，不發任何請求；年份不在profile內或日曆缺件則標 CALENDAR_UNAVAILABLE，也不發請求。法說PDF與自動管道另見 `deploy/blocked-data-mirror.md`。

離線fixture：repo 執行 `python3 podcast/tools/dev-channel-tools.test.py`，禁止連網；CI另外用Python 3.13跑同一套。發佈前仍須第二來源與當日新聞雙證，工具不代替稿件查證。

行情大原件已移到 [GitHub Release](https://github.com/qw2811569/jcv-podcast/releases/tag/codex72-official-evidence-20261101)，逐檔SHA在下表及 `evidence/release-assets.json`。repo evidence 只留 summary／network-probes／資產收據，不留gzip或tar。原件含v1.0.0第一輪失敗與第二輪真transport、以及v1.0.1重新實跑2026-10-27(Tue)～2026-10-30(Fri)的JSON與raw bytes；櫃買前三日回DATE_MISMATCH、當日成功，沒有補歷史資料。已推送的舊Git歷史保留，未force rewrite。

## v1.0.1 改動與可攜日曆

下載 `twse-fetch-v1.0.2.py` 與 `trading-calendar-2026-v1.0.1.json` 放同一目錄，README另存 `README-v1.0.2.md`，舊版不覆蓋。日曆由repo既有 `parseResearchMainlineTradingCalendar`、`isResearchMainlineTradingDay` 與 `confirmedDualMarketClosure` 透過 `blocked-data-calendar.mjs calendar-profile` 產生，原官方bytes在離線fixture核hash與整份投影相同；沒有第二套假日／颱風判斷。profile目前只涵蓋2026年，日曆或臨時休市有變就由開發端重產新版本檔名再交付。可用 `--calendar-file /PATH/TO/profile.json` 指定已核的新profile；不從API空值推論休市。

回應只有text/html或小於64KB才掃WAF字串，避免大JSON合法文字誤判；HTTPException與Content-Length不足按同一3-attempt上限重試，WAF仍終止該次抓取。壞JSON頂層回null附原文，不使整次崩潰。漲跌符號只認移除HTML後精確的+／-，其餘點數null且INVALID_OFFICIAL_SIGN；零也不猜符號。T86仍只讀參數指定的本機鏡像，工具不接Drive。

已讀app的 `ANS-20261101-twse-fetch-app-check.md`：app對MI_INDEX的WAF與Content-Length截斷皆屬真缺口。v1.0.1已補截斷偵測／重試；MI_INDEX鏡像是另單 `TOOL-20261101-twse-fetch-mirror-mi`，本版不宣稱解決app端MI_INDEX被擋或能產Top10。工具對WAF不換UA／網域；UA保持誠實識別。

版本：1.0.2；來源 commit：4ad759d678de7390693727b13b2580c9645f5afc（含r4 source）；v1.0.0 bytes保持不變。

檔案SHA256（README自身SHA列在同批answers回單，避免自我雜湊循環）：

| 檔案 | sha256 |
|---|---|
| `evidence/live-summary.json` | `21d817d2b52da13a929b70f86edddbcdcc3ebdf5a63cd4adb31de2bc648a9158` |
| `evidence/network-probes.json` | `eacdd6a5045cff81b38a9a3692d42a5f7eadee533fbc96a76d382926f5f7a307` |
| `evidence/r2-live-summary.json` | `18505c917ed3e3b78fd670c24146a53b7304fd12e6b307cd7dd774911c2ba543` |
| `evidence/release-assets.json` | `91171899210c145af0ce0054fa8aa6e5a6d419f5524d28766f0a9a7925d7019a` |
| `trading-calendar-2026-v1.0.1.json` | `04f7267c6947e4849109e46dede2bda96acf8a724fad5756713ef7a69f995a74` |
| `twse-fetch-v1.0.0.py` | `737c607c7d1fad06f157ff5a466744b79e72628751b0a9d3f4d0350a6439b37e` |
| `twse-fetch-v1.0.2.py` | `cbeb78dd8934d89f8b5337601952fac0bfe4226b3b6108e3f6612c82d69d5783` |

Release資產（僅存在GitHub Release）：

| 檔案 | bytes | sha256 |
|---|---:|---|
| `20261027-20261030.json.gz` | 9740933 | `378a74afd43ee335b4337ab7657117e93c67972d32114342cb4f00e2cb6c1007` |
| `final-official-raw.tar.gz` | 5728719 | `d661e5433f5799e7741edc4d84eb87c69d5e6fe65a8c1c41fccb02a75fecf39d` |
| `official-raw.tar.gz` | 12436894 | `c1f0c1ee6011d6ca060c2f09ea4dac6a2f6eec06fe295424faa4551d65acbeb4` |
| `r2-20261027-20261030.json.gz` | 7753510 | `1af19e27023beea7329d744387a9e1b69c3ae99952a7bc40c63367a5eca2adfb` |
| `r2-official-raw.tar.gz` | 4529765 | `77162e97a4a806541c0d86432a8fe73506f326ee2669af8bb7d4dc4cfe37c3ff` |
| `SHA256SUMS` | 270 | `e5a8419f2f41dec1b58a0074de84cef7f8408f236b9a434037a0a83c1d00bd0f` |

## v1.0.2 改動

T86鏡像的.meta.json頂層必須是JSON object；array、null、數字、字串與boolean一律data=null、error=MIRROR_META_NOT_OBJECT，不崩潰、不回退網路。v1.0.0與v1.0.1的程式／版本README保持原bytes。日曆仍使用同一份trading-calendar-2026-v1.0.1.json，不另算休市。README自身SHA由同批ANS列出；其餘配套檔案SHA見上表。

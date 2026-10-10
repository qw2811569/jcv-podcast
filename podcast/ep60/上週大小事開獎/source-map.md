# EP60 大小事後來呢 · 來源對照

更新至 2026-10-09(Fri)，行情截至 2026-10-08(Thu)。

## 原週封存證據（原事件窗不變）

本節記錄 EP60 原週已有資料。下方原先的會議紀錄推算與 CPI 抓取狀態，已由本次後續證據取代，不能當成更新日仍未公布。

承接 EP58《每週台股大小事》三格預告：`ep58/每週台股大小事/editorial.json` 的 preview-1、preview-2、preview-3。
原件存在 `raw/`，這裡列完整 sha256，與 `calendar-feed.json` 裡的值一致；股價原件在 data/raw，檔名就是 sha256。

| 卡上數字 | 原件（raw/ 檔名 · sha256） | 核對方式 |
|---|---|---|
| 外資 9/29 賣超 625.8 億；9/30、10/1、10/2 買超 308.6、219.4、26.2 億；四天合計 −71.7 億 | `twse-bfi82u-20260929.json` · 1cfaa42cae185dca1e1910ba3b43e6c3101dd11b41a24456973625b382f2a571<br>`twse-bfi82u-20260930.json` · 40c2244365defbb84d390a2464ad54b0eb6b8aa2e43b3fb81d8ccdc4fe480ec9<br>`twse-bfi82u-20261001.json` · d45e541a57b2915fca669db8c4c6dfbeba06512f034d3405957028fb1fda73b2<br>`twse-bfi82u-20261002.json` · 3f6c770c7baa138e00b0fcfb47de0877b2e1759f9da0a55f59aa6dfd79bd7ad2 | 「外資及陸資(不含外資自營商)」列的買賣差額，四天相加。中央社 9/30 當晚報 296.36 億（`cna-insti-20260930.html`）；證交所後來修訂，現行官方檔為 308.57 億 |
| 外資 9/30 當晚數字、10/2 三大法人（中央社交叉稿） | `cna-insti-20260930.html` · a67340853c5d78b66dee0140f97100deb0a0bee9c104401a3505cd8054ef5f31<br>`cna-insti-20261002.html` · a4627ff7cbc3e359fd79a9f354456cf0d253e5b1ff69aaed88b3c1665bb48b1e | 中央社 9/30 報外資買超 296.36 億（證交所後來修訂成 308.57 億）；10/2 報三大法人買超 95.57 億 |
| 外資 9/29–10/2 買超南電 4,093 張、欣興 5,404 張、景碩 4,229 張 | `twse-t86-20260929.json` · fcfcd1f853bedbd36c7a18201f4959aac31087c5341fdd720db8444713a23dbf<br>`twse-t86-20260930.json` · 7a94cb198fb6e9c909d3c8a181ee8799924188abe359c100fcb64e810df6c1cd<br>`twse-t86-20261001.json` · 39e2144a6453272815a48fabd32d1956d59de920feeb0744408dd087b57d6872<br>`twse-t86-20261002.json` · da1eae9c9bce9f5c60b40bcef756a9736982a1a8fde8defa06fa52abdb8696f3 | T86 欄「外陸資買賣超股數(不含外資自營商)」四天加總後 ÷1000 |
| 南電 1240→1460（+17.7%）、欣興 1185→1305（+10.1%）、景碩 962→1050（+9.1%）、台達電 1910→1885（−1.3%） | — | 上市收盤：data/raw/c31b468c3d4a8ef404ba8332d5c3a9bf649ae5278269a2db9f1331fd8c8d73f2.json（10/2）、data/raw/e8dafc437317a5a456c7ddf9e19dd63f3075f00d0dd17db5536e041784d4ff30.json（9/24 基準）。直接由收盤價計算，取一位小數 |
| 雙鴻 1710→1505（−12.0%） | — | 上櫃收盤：data/raw/70dfef8049b855093a61b3e114f7277e25b34bc94ae50579e79f5b28f7c682d6.json（10/2）、data/raw/cdc77506d601b67f6b167b57e9182373d4460523a077750f81319d52c150deae.json（9/24 基準） |
| 9 月營收檢查線：欣興 170 億、南電 54 億、景碩 47 億（檢查線，不是 9 月實績） | `twse-t187ap05-L.json` · 83480ff80b337e936821b45e2cef1c2a48ba92f112fb3e31027501810e8bccf5<br>`finmind-monthrevenue-abf-2026.json` · f56157a92c125be207c3dbd356a9f3be2adf83a133ed25b536257121de4d6bbb | 證交所彙總表資料年月 11508：當月＝8 月、上月＝7 月。欣興 177.46＋162.54→平均 170.00；南電 53.53＋54.40→53.96；景碩 48.10＋45.49→46.79。FinMind 交叉核對相同。原主張是 ep58/event-forward-register.json 的 september-revenue-abf-episil-20261010，checkpoint 2026-10-12 |
| 10 年期公債殖利率：9/25 5.17%、9/29 5.26%、9/30 5.29%、10/1 5.24% | `treasury-par-yield-2026.csv` · 468310f51dd15d0be0acdebf0137e6a6e9a32e008ca804e62f7d1b950042530a | 取欄名「10 Yr」，不用欄位位置 |
| PCE 8 月月增 0.3%（7 月修正後 0.1%）、核心 0.2%（7 月 0.1%）、年增 3.4%／3.0% | `bea-pio-aug-2026.html` · eac032c9ee852a591e54f19ce3bca92e4760b6768604adf64d020e230a47123b<br>`wichita-pce-aug-2026.html` · 1f706934363d0fc519313fd2b184c22e4f9242ab9f9990a96464beb94b80665a | BEA 表「Percent change from preceding month」與內文 |
| 聯準會 2% 目標（以 PCE 年增率衡量） | `fed-2pct-target-faq.html` · 32ba045abaf236f8716c33ba2db69d15efb0f2d659a32bcd2dade5d8860b3add | 聯準會 FAQ 原文 |
| 10/1 加權指數漲 413.36 點、收 48,353.49 點 | `twse-fmtqik-20261001.json` · f6a7a174a8a3a9e342548b98215def4c0eb7d9ec1b6d0e8517557099e5028b7e | 115/10/01 那一列 |
| ISM 新訂單 53.7→55.3、賣價 71.1→77.9、總指數 54.6→54.5 | `ism-pmi-sep-2026-ismworld.html` · 9a580768a3b24683a56066e951da7dfa62459db8b290dfdf7a64d4a406d924d3<br>`ism-pmi-sep-2026.html` · 2faee8b6473b40a437e5590d3d6b47b69e35688e171f7e9e536d4d46f1ef71b4<br>`fxstreet-ism-sep-2026.html` · 9edbb92974a3f78d954608a32724be1d262e18568f0704d091a15ae09afa8227 | ISM 官網以 Playwright 渲染抓取；PR Newswire 官方新聞稿與 FXStreet 交叉核對 |
| 9 月非農 +29k、失業率 4.2%（8 月 4.1%） | `bls-api-ces-lns-2026.json` · 7204495885d4ba9b233397d48ae8d49af161ab8498266fd5e3672ce237e24740 | CES0000000001：9 月 159,044 減 8 月 159,015。LNS14000000 直接讀。bls.gov 網頁擋自動抓取，所以改用官方 API |
| 預期 8.4 萬；7、8 月合計下修 6 萬；報告後殖利率回落 | `cnbc-jobs-sep-2026.html` · 50b3e9fefe3d79b8935b7a4eee6e710040552ff489b234c1f31792f904288140 | CNBC 原文。下修 6 萬是 BLS 新舊版本相比的結果，不能只用本次 API 的相鄰月份算出，所以直接引 CNBC 這句 |
| 聯準會 9 月 15–16 日會議；會議紀錄 2026-10-08(Thu) 台北凌晨 | `fed-fomc-calendar-2026.html` · 069a931c10c165d97ab3070471fc282d403a1fcd5d5934c177e823db8c17fa65 | 日程頁確認會議日期。紀錄公布日依「會後三週」慣例推算：美東 2026-10-07(Wed) 14:00，日程頁尚未列出 |
| 原製作時 CPI 日期缺口（歷史狀態） | — | 當時直接抓取回403；本輪 web 官方日曆讀回已補齊，日期為 2026-10-14(Wed)，詳見後續證據 |

## 承接的 EP58 原件（凍結 SHA）

| 檔案 | sha256 |
|---|---|
| `ep58/每週台股大小事/editorial.json`（三格預告原文） | 6a97dffee974525eb3411cd4b5e246749cdf5aaf3912bf24ad589c10099ede5e |
| `ep58/event-forward-register.json`（9 月營收檢查線原主張，checkpoint 2026-10-12） | ded8a90ca5d9342eed150ced693cf99e0cf4ea355f299d99b9fe7932e453bb45 |
| `ep58/published-calls.json` | 5c38d4ba8a71a287739e8588fe65d9c4b4f3e2afcb58e383ccbbcd617dd9c053 |

## 本人授權的未發布後續更新

本人2026-10-09 task brief 明文指定更新到今天、保留原事件窗與已錄事實。既有 `assertEventReviewSourcesWithinWindow` 禁止窗外數字倒灌原週結算，因此 `calendar-feed.json`／`calendar.json` 的事件與引用仍只綁原週證據；新增數字放 `followup-evidence.json` 及 `raw/update-verified-facts.json`，由 build-inputs 檢查原件 SHA、另跑 verify-evidence 核對日期／公司／單位與第二來源。這是本輪內容例外，不修改共用 gate、不把原週來源 gate 的 PASS 說成它自動驗了後續。

MOPS當輪重新 POST co_id=3037/8046/3189、year=115、month=09；核對公司全名、民國115年09月、新台幣仟元。仟元÷100000=億元。t187ap05_L資料年月11508，只能核舊檢查線，不能據此說九月未公布。

| 2026年9月營收 | 當月仟元 | 億元 | 年增 | 原檢查線億元 | 結果 | 公布當日交叉 |
|---|---:|---:|---:|---:|---|---|
| 欣興 3037 | 18,650,679 | 186.51 | 64.67% | 170 | 守住 | 2026-10-08(Thu) MoneyDJ |
| 南電 8046 | 5,585,816 | 55.86 | 57.82% | 54 | 守住 | 2026-10-03(Sat) 自由時報 |
| 景碩 3189 | 5,181,276 | 51.81 | 44.47% | 47 | 守住 | 2026-10-06(Tue) MoneyDJ |

| 交易日 | 加權價格指數收盤 | 單日點數 | 上市外陸資、不含外資自營商（億元） |
|---|---:|---:|---:|
| 2026-10-05(Mon) | 49,712.04 | +1,236.30 | +718.97 |
| 2026-10-06(Tue) | 49,822.55 | +110.51 | -66.57 |
| 2026-10-07(Wed) | 49,806.37 | -16.18 | -130.44 |
| 2026-10-08(Thu) | 49,313.44 | -492.93 | -758.52 |

官方MI_INDEX／BFI82U逐日date欄皆核對2026年對應交易日。10月5日交叉TVBS當日報導（718.96與官方718.96608245四捨五入差0.01億，公開約719億）；後三日與玩股網欄位、自由時報10月7日新聞及10月8日市場報導交叉。不可把外資市場總額當作連賣南電，也不可把金額當個股張數。

| 交易日（收盤元） | 欣興3037 | 南電8046 | 景碩3189 | 雙鴻3324（櫃） | 台達電2308 |
|---|---:|---:|---:|---:|---:|
| 2026-10-02(Fri) | 1305 | 1460 | 1050 | 1505 | 1885 |
| 2026-10-05(Mon) | 1325 | 1495 | 1095 | 1550 | 2005 |
| 2026-10-06(Tue) | 1310 | 1505 | 1070 | 1530 | 2050 |
| 2026-10-07(Wed) | 1305 | 1480 | 1100 | 1525 | 1990 |
| 2026-10-08(Thu) | 1270 | 1475 | 1075 | 1520 | 1965 |

五檔25列逐日收盤由官方原件回讀，與FinMind相同日期／代號close exact equality。更新卡與caption只寫收盤價，不把它當含息總報酬或主持人交易績效。原週既有百分比明標兩端收盤價變動，沒有改原數字或窗。新營收公告不強加因果到公告前股價。

- 會議紀錄：Fed官方minutes與release頁核對九月15至16日會議；美東2026-10-07(Wed)14:00經zoneinfo轉台北2026-10-08(Thu)02:00，AP公布當日交叉。多數官員認為年內再升息可能適當，不是新決議。原週『就業冷、利率上衝壓力減輕』留作原週觀察，當前判斷改用已公布紀錄。
- 十年期：財政部CSV按Date與欄名10 Yr取值：2026-10-02(Fri)5.28%、2026-10-05(Mon)5.31%、2026-10-06(Tue)5.27%、2026-10-07(Wed)5.28%、2026-10-08(Thu)5.22%。最新值回落，仍在5.2%以上；卡面目前判斷採最新日。Investing同日市場收盤5.233%、Investopedia／Yahoo當日新聞晚盤約5.23%核方向與量級（`raw/update-yield-news-readback.json`，web搜尋讀回；原HTTP另存），日資料與市場收盤口徑不混。原件沒有AP／Kiplinger利率新聞，此處移除該錯標。
- CPI：BLS官方October 2026日曆web讀回列September 2026 Consumer Price Index於2026-10-14(Wed)美東08:30（台北20:30）。截至2026-10-09(Fri)未公布，不猜物價結果。requests直接抓BLS仍403，保留失敗原件；採`raw/update-web-readback.json`官方日曆讀回，不冒充HTTP成功。

## 後續來源與SHA256

每筆方法／實際取得時間／複用原路徑與SHA另見`raw/update-source-receipts.json`、`raw/update-price-cross-receipts.json`；原資料複用核SHA後才複製，EP62原件未改。

| source_id | publisher | 發布日 | raw SHA256 | URL |
|---|---|---|---|---|
| mops-revenue-3037-202609 | 公開資訊觀測站 | 2026-10-08(Thu) | 58478921850aa4d9e62682c500787a73e67a1d1a11310983e3b56dd55c742d62 | https://mopsov.twse.com.tw/mops/web/ajax_t05st10_ifrs |
| mops-revenue-8046-202609 | 公開資訊觀測站 | 2026-10-03(Sat) | b5f3ca5fc242745aab1be6e88e4de15a3bf68be4e480e60ec39406c769900b36 | https://mopsov.twse.com.tw/mops/web/ajax_t05st10_ifrs |
| mops-revenue-3189-202609 | 公開資訊觀測站 | 2026-10-06(Tue) | 6eb023fa20c97f405d220d58abbb6db24fe1e6a38bcd5181a63c35f58a943bc9 | https://mopsov.twse.com.tw/mops/web/ajax_t05st10_ifrs |
| news-revenue-3037-202609 | MoneyDJ | 2026-10-08(Thu) | e6e34aa52eb8a03f52d930b3509d38c7674e1962c328b78a0459acf1814ddb47 | https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=1f0b0b99-082d-4ba2-a14e-17776c984ff0 |
| news-revenue-8046-202609 | 自由時報（財富自由） | 2026-10-03(Sat) | 8076edc48cdc37d932316525ea32109248b2636b3978d6d0cae50a3bfbe32dc3 | https://stock.ltn.com.tw/article/phkrjhvswlha |
| news-revenue-3189-202609 | MoneyDJ | 2026-10-06(Tue) | f697017d8d5040ac89f23052d7a41ed0475fee9905b7a05175f9307a65f8b5d6 | https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=d605e548-e8a6-4272-8e08-13d351610966 |
| twse-bfi82u-20261005-update | 臺灣證券交易所 | 2026-10-05(Mon) | acf259e3a6682a1369b635cc5d6d476f95fe4638cb7fab8935c2943658f6a9da | https://www.twse.com.tw/rwd/zh/fund/BFI82U?type=day&dayDate=20261005&response=json |
| twse-bfi82u-20261006-update | 臺灣證券交易所 | 2026-10-06(Tue) | 5e607eded9976371f2a73650030dd09c6a1a9311a12d0134aec498a6b7fdcf1e | https://www.twse.com.tw/rwd/zh/fund/BFI82U?type=day&dayDate=20261006&response=json |
| twse-bfi82u-20261007-update | 臺灣證券交易所 | 2026-10-07(Wed) | 1f50af310944b6725f1a3d7b99563c18d4f905240628842504719f7ed22fe8b6 | https://www.twse.com.tw/rwd/zh/fund/BFI82U?type=day&dayDate=20261007&response=json |
| twse-bfi82u-20261008-update | 臺灣證券交易所 | 2026-10-08(Thu) | e7aee4f8fdf93d2645ff0562061c4e778eecf7bd79fa71960db87aa1cfa0bc68 | https://www.twse.com.tw/rwd/zh/fund/BFI82U?type=day&dayDate=20261008&response=json |
| twse-index-20261005-update | 臺灣證券交易所 | 2026-10-05(Mon) | 910229d7876bbadad81162ddec2060b62cac1066137a684cf80f5b7d55327f1d | https://www.twse.com.tw/exchangeReport/MI_INDEX?date=20261005&type=ALL&response=json |
| tvbs-market-20261005 | TVBS | 2026-10-05(Mon) | 47dfef1fcf6c3ee461ebb81a1032d50ddf99e1ddfe69be4762f9c3303d6d1ca2 | https://news.tvbs.com.tw/money/4032013 |
| fed-minutes-20260916-update | Federal Reserve | 2026-10-07(Wed) | b439b1604da082376eb6eef312dc1930b49379fa1fd6556c2357e3295f5d15d4 | https://www.federalreserve.gov/monetarypolicy/fomcminutes20260916.htm |
| ap-fed-minutes-20261007 | Associated Press | 2026-10-07(Wed) | f7409583c8e5451c5bcd24205e3513e315076bd92f75897b10d9148dc60eba72 | https://apnews.com/article/b7ed20e31e1a6fa5da6d78e5fe35b0c3 |
| treasury-yield-20261005-update | U.S. Department of the Treasury | 2026-10-05(Mon) | 53929f9c319b17394308fed7b944187215c2b0f0996d1efc4a2c923488eaa05b | https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_yield_curve&field_tdr_date_value=2026&page&_format=csv |
| bls-cpi-20261014-schedule | U.S. Bureau of Labor Statistics | 發布日未列／按日曆讀回 | 4ba3570ffce7bef22813bceeb0d47b1348012d28b25952a576b75b774c05cb33 | https://www.bls.gov/schedule/2026/10_sched.htm |
| market-news-cross-update | 自由時報／市場資料交叉 | 2026-10-07(Wed) | 8d93228fb3705489340b9efc32803eb5aecc6acfb090cc24ac7ad7c0d04b74c0 | https://ec.ltn.com.tw/amp/article/breakingnews/5598802 |
| tpex-close-20261002-update | 證券櫃檯買賣中心 | 2026-10-02(Fri) | 1694fade3a2f98a433376b7a0410e5114aed2a4bf891bbc1036b142ba89888c1 | https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026/10/02&response=json |
| tpex-close-20261005-update | 證券櫃檯買賣中心 | 2026-10-05(Mon) | c387e24da79739db89b1e26bf01ab30a81241a695d345857d426e4f2bf0bbb21 | https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026/10/05&response=json |
| tpex-close-20261006-update | 證券櫃檯買賣中心 | 2026-10-06(Tue) | f797b9d4ebb0d8368a00851004f441ff67ecbaa984caacc74adc1b189e09dee5 | https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026/10/06&response=json |
| tpex-close-20261007-update | 證券櫃檯買賣中心 | 2026-10-07(Wed) | efa2918c775608a1d82d8073ff659592dac41a9cf4d504a78e25b87a2f853a9b | https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026/10/07&response=json |
| tpex-close-20261008-update | 證券櫃檯買賣中心 | 2026-10-08(Thu) | 65023a6204cb68246085e2a4a6fe6b81f5b9bec19d88422f8953e44c1772b15a | https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026/10/08&response=json |
| twse-close-20261002-update | 臺灣證券交易所 | 2026-10-02(Fri) | 46c9e97586d8888800d25df2347409384a8b45092291764d4a41dbe275b258fd | https://www.twse.com.tw/exchangeReport/MI_INDEX?date=20261002&type=ALLBUT0999&response=json |
| twse-close-20261005-update | 臺灣證券交易所 | 2026-10-05(Mon) | 0e31794eb84556e0bffe59a2187993bad2e740538fd2fee778d42aa9e24e105c | https://www.twse.com.tw/exchangeReport/MI_INDEX?date=20261005&type=ALLBUT0999&response=json |
| twse-close-20261006-update | 臺灣證券交易所 | 2026-10-06(Tue) | c7ba3cd60de37e4c5579bf3b74b8b22affeca8d3ca7ed39b567d6441fef064b6 | https://www.twse.com.tw/exchangeReport/MI_INDEX?date=20261006&type=ALLBUT0999&response=json |
| twse-close-20261007-update | 臺灣證券交易所 | 2026-10-07(Wed) | 5222d9dd340b4745cd38d66aa9a97f78a96377d613f05ae9193cf26c8d156cff | https://www.twse.com.tw/exchangeReport/MI_INDEX?date=20261007&type=ALLBUT0999&response=json |
| twse-close-20261008-update | 臺灣證券交易所 | 2026-10-08(Thu) | bb65a31c40e05656e8adbbc1179182f2f03061cbe3570aa6a973be06ab1e2484 | https://www.twse.com.tw/exchangeReport/MI_INDEX?date=20261008&type=ALLBUT0999&response=json |
| finmind-price-3037-update | FinMind | 2026-10-08(Thu) | 200b465e16640a0eaf7fc78ffba1ea6013c31ef55150e3a90e1d5051fe1d1b04 | https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=3037&start_date=2026-10-02&end_date=2026-10-08 |
| finmind-price-8046-update | FinMind | 2026-10-08(Thu) | 922db8be9e521c815f7f06607b92986e0105327841e76d2f8e60a4cadf35df94 | https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=8046&start_date=2026-10-02&end_date=2026-10-08 |
| finmind-price-3189-update | FinMind | 2026-10-08(Thu) | d62b5888809834970c3d57a1e6ee19b497878cb272050832de56a4d3867e29f9 | https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=3189&start_date=2026-10-02&end_date=2026-10-08 |
| finmind-price-2308-update | FinMind | 2026-10-08(Thu) | 231a8ee3b222ae245f604bff96a45b297850bab3975c7e1e01ca212d474fd879 | https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=2308&start_date=2026-10-02&end_date=2026-10-08 |
| finmind-price-3324-update | FinMind | 2026-10-08(Thu) | e06c9bf469db1e358d9816fd9c0f1f4b4d52ed08cd6654e1a5356cfca6406410 | https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=3324&start_date=2026-10-02&end_date=2026-10-08 |

## 本卡限定的渲染與 gate 邊界

`render-update.mjs` 先用既有 renderer 重算 HTML，只移除未用的 Noto Sans TC 重複 alias，並在 Plex Mono／Gloock 後明列本地中文字型。日期的「至」與中文標籤因此不再落到 WenQuanYi；沒有改字級、卡序或顏色。共用工具未改，後續來源依 followup-evidence 的 card_bindings 逐卡核對主標與 source_ids，卡面頁尾補列 MOPS、Fed、BLS 與公布當日新聞，並保留支持原週數字的來源；公開回顧的「這週」改為「原週」，原 machine facts 保留；HTML metadata 綁實際 followup-evidence SHA。最終 HTML 以此 deterministic shim 對帳。通用 card QA 在工作資料夾的單組副本驗證，字型檔 SHA 及瀏覽器實用字型記錄於 `data/card-jobs/ep60-update/font-readback.json`。

完整 `check-weekly-taiwan-watch` 仍失敗：範圍外每週台股大小事的 HTML 與 canonical 不符、EP58 結束日和本卡原窗重疊；此外本卡的字型及後續來源標示也和未修的共用 renderer bytes 不同。這些沒有標成全綠，也不改原窗或範圍外檔案去放行。單組來源／數值／原週未變／card-data 重算／修正後 HTML／visual-lock／字型／尺寸／溢出檢查另留收據；不代表整集 release 已通過。

最新利率當日新聞讀回 SHA：207e3dc0acc2da3d800385104b1a5eee093c0ef09e7f8e37fdecce6a12db5598；來源：https://finance.yahoo.com/markets/stocks/articles/markets-news-oct-8-2026-105400965.html ，發布日2026-10-08(Thu)。

R3收尾：第二張原週外資交叉來源補回中央社，原fact數字不改；雙鴻股票全名以nowrap保護，避免拆行。原件及數值沒有因排版修改而重算。

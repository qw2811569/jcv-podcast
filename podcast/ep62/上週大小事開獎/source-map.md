# EP62 大小事後來呢｜來源、判讀與交叉複核

範圍只含 weekly_event_review；事件窗 2026-10-05(Mon) 至 2026-10-09(Fri)，台股收盤截至 2026-10-08(Thu)。三張主事件逐字沿 EP60 editorial.event_id。大立光不作獨立主事件，本輪四張不放大立光。

## 卡② FOMC：口播「講對一半」，公開卡交付價格分歧

Fed 發布頁日期是美東 2026-10-07(Wed) 14:00 EDT，Python zoneinfo 轉為台灣 2026-10-08(Thu)02:00。事件 ID 的 20261008 是台灣日期，絕非美東發布日。
Treasury daily par yield CSV 用 datetime 解析 Date；2026-10-05(Mon) 10 Yr=5.31%，2026-10-08(Thu)=5.22%。5.31 的觀察早於紀要；不把先前利率或外資動作歸因於尚未發布的紀要。該口徑為每日公債殖利率曲線，非盤中報價。
BFI82U 的 date 與目標日逐檔相等；只用「上市外資及陸資、不含外資自營商」：2026-10-06(Tue) -6,657,341,610 元；2026-10-07(Wed) -13,043,886,365 元；2026-10-08(Thu) -75,852,293,490 元。三天都為負，不用這組上市資料解釋上櫃台星科。
MI_INDEX 普通股證券代號對照：2026-10-02(Fri)→2026-10-08(Thu)，欣興1305→1270，-2.681992%=約-2.7%；華新科361.5→420，+16.182573%=約+16.2%。是未還原收盤價格變動，非報酬指數、非整個被動元件平均；華新科為具名盤面代表。
雙證：Fed原件＋美聯社2026-10-07(Wed)當日新聞；Treasury原件＋美聯社2026-10-05(Mon)當日新聞；TWSE連三賣＋鉅亨2026-10-08(Thu)新聞；被動元件強勢＋時報資訊2026-10-08(Thu)盤面新聞（元大承載）。美聯社origin HTTP403擋頁不算來源，另存web.run實讀短摘與URL，不偽裝完整HTML。
目前判斷：總量只決定新錢放多少，各產業仍看營收與法說，不替每條線一概打分。

## 卡③ 九月營收：三家都守住

MOPS ajax_t05st10_ifrs 當輪重新POST，co_id=3037/8046/3189，year=115，month=09。頁面完整核對公司、民國115年09月與新台幣仟元；仟元÷100000轉億元：欣興18,650,679仟元=186.50679億→186.51億；南電5,585,816仟元=55.85816億→55.86億；景碩5,181,276仟元=51.81276億→51.81億。
新聞雙證：欣興MoneyDJ 2026-10-08(Thu)、南電自由時報2026-10-03(Sat)、景碩MoneyDJ 2026-10-06(Tue)，都是公告當日新聞。MOPS頁面沒有發布時間；feed的published_or_updated_at保留null，不能把本輪抓取日當原公告日。
檢查線沿EP60原卡170/54/47億，不倒改預測。官方八月表提供八月與上月（七月）收入，重新算平均、四捨五入結果相同，原值見raw/threshold-verification.json；表停八月只能驗歷史門檻，不能據此宣稱九月尚未公告。
240px主框約數186、56、52依序對欣興、南電、景碩；精確值留九月實績列。順序在前一列已具名。
目前判斷：三家仍留候選，營收守線與追價分開；獲利與後續需求再驗。

## 卡④ 測試法說：台星科升回候選、不追高

台星科326520261006M001.pptx已下載；全15張slide文字抽取另存raw/*-extracted.txt。該抽取只是文字層，EMF/圖片圖表須回原件；Claude另讀EMF與圖表後獨立複核。
p10有歷史1–9月營收39.38億；p5–6圖片亦含歷史毛利率。不能泛稱整份法說「沒給營收、毛利」。p12 134.27億是「累計核定資本支出預算」，不寫成已執行支出；p13是兩奈米產品完成認證、FCBGA(55x55mm)已進入量產，營收比重穩定成長。卡面僅留正面已驗事實，等待營收貢獻進一步驗證，不說尚未有營收貢獻。
矽格625720261006M001.pdf原件SHA與既有data/raw原件相等，p12列1–9月173.46億、年增21.2%；經濟日報2026-10-05(Mon)21.15%取一位小數為21.2%，不是另一口徑。
TPEx日資料2026-10-06(Tue)197.5元、2026-10-08(Thu)238.5元；238.5/197.5-1=20.7594937%=20.8%，法說為2026-10-06(Tue)14:30收盤後，因此起點為法說前收盤、兩個後續交易日反應。當日新聞CMoney與櫃買原件核對238.5，既有中央社與鉅亨法說新聞交叉capex與量產。
卡面不沿用未補本卡2026-10-06(Tue)矽格收盤檔的同期-1.0%，不新增資料缺口或換基準日。
目前判斷保留錄音版「台星科升回候選、但不追高」；先看2026-10-15(Thu)台積電法說，再看台星科十月營收。台積電日期由官方financial-calendar web.run原文readback確認；origin403另留失敗檔。

## 規範、視覺與審查界線

公開系列「大小事後來呢」，不印開獎／命中／說對等評分詞，不重複主持人第一人稱。主事件依錄音三個weekly-preview marker順序：FOMC→載板營收→測試法說，第四頁唯一深底。
本卡縮圖在data/card-jobs/ep62/weekly-review-codex/，不放集目錄；1080與240均逐張實看。既有renderer未改CSS，數據升到headline/watch，detail同字級規則保留。
Claude原件審查與Codex回應、Pi本輪唯讀語意複核留job目錄；Pi未獨立外查，不算行情雙證。錄音稿泛稱台星科未給數字是已確認的上游敘述缺口，本輪不改staged原件，卡面已用官方原件更正，交付仍要把此差異回報。

## 全部選用來源與SHA256

- tsmc-calendar：`raw/tsmc-calendar-web-readback.json`，SHA256 `9a09c81fc33f7a0e8b64065d4611c7b48f81ae0d09e4743762e2f551d60920b4`；來源 https://investor.tsmc.com/english/financial-calendar；取得 2026-10-09T12:14:13Z；web.run readback。
- ep60-revenue-lines：`raw/twse-t187ap05-L.json`，SHA256 `83480ff80b337e936821b45e2cef1c2a48ba92f112fb3e31027501810e8bccf5`；來源 https://openapi.twse.com.tw/v1/opendata/t187ap05_L；取得 2026-10-09T11:26:01Z；origin response。
- mops-osat-schedule：`raw/mops-conferences-otc-202610.json`，SHA256 `38bc8c1ebc84dd1394fbe91b2a5ef9820954be048d95085055cfdea52e23ed69`；來源 https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1；取得 2026-10-09T11:26:02Z；origin response。
- twse-holidays：`raw/twse-holiday-schedule-2026.json`，SHA256 `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117`；來源 https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json；取得 2026-10-09T11:26:01Z；origin response。
- mops-revenue-3037：`raw/mops-revenue-3037-11509-get.html`，SHA256 `58478921850aa4d9e62682c500787a73e67a1d1a11310983e3b56dd55c742d62`；來源 https://mopsov.twse.com.tw/mops/web/ajax_t05st10_ifrs；取得 2026-10-09T12:07:01Z；origin response。
- mops-revenue-8046：`raw/mops-revenue-8046-11509.html`，SHA256 `b5f3ca5fc242745aab1be6e88e4de15a3bf68be4e480e60ec39406c769900b36`；來源 https://mopsov.twse.com.tw/mops/web/ajax_t05st10_ifrs；取得 2026-10-09T12:07:01Z；origin response。
- mops-revenue-3189：`raw/mops-revenue-3189-11509.html`，SHA256 `6eb023fa20c97f405d220d58abbb6db24fe1e6a38bcd5181a63c35f58a943bc9`；來源 https://mopsov.twse.com.tw/mops/web/ajax_t05st10_ifrs；取得 2026-10-09T12:07:01Z；origin response。
- news-abf-3037：`raw/news-abf-unimicron-20261008.html`，SHA256 `e6e34aa52eb8a03f52d930b3509d38c7674e1962c328b78a0459acf1814ddb47`；來源 https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=1f0b0b99-082d-4ba2-a14e-17776c984ff0；取得 2026-10-09T12:03:38Z；origin response。
- news-abf-8046：`raw/news-abf-nanya-20261003.html`，SHA256 `8076edc48cdc37d932316525ea32109248b2636b3978d6d0cae50a3bfbe32dc3`；來源 https://stock.ltn.com.tw/article/phkrjhvswlha；取得 2026-10-09T12:03:38Z；origin response。
- news-abf-3189：`raw/news-abf-kinsus-20261006.html`，SHA256 `f697017d8d5040ac89f23052d7a41ed0475fee9905b7a05175f9307a65f8b5d6`；來源 https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=d605e548-e8a6-4272-8e08-13d351610966；取得 2026-10-09T12:03:38Z；origin response。
- mops-ardentec：`raw/mops-326520261006M001.pptx`，SHA256 `4b60c24a85011d6624f20ae15e0c4c4f7e4fdd1cc1a7425e7fdbc96f6a5d53a1`；來源 https://mopsov.twse.com.tw/nas/STR/326520261006M001.pptx；取得 2026-10-09T12:01:48Z；origin response。
- mops-sigurd：`raw/mops-625720261006M001.pdf`，SHA256 `6f801afc8914a43abac81e82bc337cf639770c9c17ae997edec7ff29bb1b4c88`；來源 https://mopsov.twse.com.tw/nas/STR/625720261006M001.pdf；取得 2026-10-09T12:01:48Z；origin response。
- cna-osat：`raw/cna-20261006-ardentec.html`，SHA256 `d892731e0336288982a7dd3d1f758c0d1b499200164983189ccbf8c90683eb2d`；來源 https://www.cna.com.tw/news/afe/202610060198.aspx；取得 2026-10-09T11:26:01Z；origin response。
- news-sigurd：`raw/news-sigurd-revenue-20261005.html`，SHA256 `d8178f041292efba72ae50302895eb4fb75b18e996103eef999a64d511d11aa7`；來源 https://money.udn.com/money/amp/story/5710/9795941；取得 2026-10-09T12:05:39Z；origin response。
- news-ardentec-price：`raw/news-ardentec-price-20261008.html`，SHA256 `a3e7e54c87593e3589e3c19140ca044582b2b2de2ca8e7e0785d6685d6998fc0`；來源 https://www.cmoney.tw/notes/note-detail.aspx?nid=1279707；取得 2026-10-09T12:09:14Z；origin response。
- tpex-close-2026-10-06：`raw/tpex-close-20261006-refresh.json`，SHA256 `f797b9d4ebb0d8368a00851004f441ff67ecbaa984caacc74adc1b189e09dee5`；來源 https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026/10/06；取得 2026-10-09T12:03:38Z；origin response。
- tpex-close-2026-10-08：`raw/tpex-close-20261008-refresh.json`，SHA256 `65023a6204cb68246085e2a4a6fe6b81f5b9bec19d88422f8953e44c1772b15a`；來源 https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026/10/08；取得 2026-10-09T12:03:38Z；origin response。
- twse-close-2026-10-02：`raw/twse-close-20261002-refresh.json`，SHA256 `c2a26254e007a407e857121fb0a54301c9a48f1bdcbc7f58a20171089efec21f`；來源 https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date=20261002&type=ALLBUT0999；取得 2026-10-09T12:03:38Z；origin response。
- twse-close-2026-10-08：`raw/twse-close-20261008-refresh.json`，SHA256 `9582cdb07999aa1ea15292f54720a79a6944ae2aefaa2835e4608302b9393a8d`；來源 https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date=20261008&type=ALLBUT0999；取得 2026-10-09T12:03:38Z；origin response。
- fed-release：`raw/fed-minutes-release-20261007.html`，SHA256 `ddcaa221aeaddc95249a488d5ae1b19cf7ae7d72b741b2f11a4a8e43965fdd96`；來源 https://www.federalreserve.gov/newsevents/pressreleases/monetary20261007a.htm；取得 2026-10-09T12:01:48Z；origin response。
- fed-minutes：`raw/fed-minutes-20260916.html`，SHA256 `5a1ee6e7a1caed629837d56ed86a13d8c2c516c6011956d731e0f232619620ea`；來源 https://www.federalreserve.gov/monetarypolicy/fomcminutes20260916.htm；取得 2026-10-09T12:01:47Z；origin response。
- treasury：`raw/treasury-par-yield-2026-refresh.csv`，SHA256 `53929f9c319b17394308fed7b944187215c2b0f0996d1efc4a2c923488eaa05b`；來源 https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_yield_curve&field_tdr_date_value=2026&page&_format=csv；取得 2026-10-09T12:03:55Z；origin response。
- twse-foreign-2026-10-06：`raw/bfi82u-20261006-refresh.json`，SHA256 `632c455d3ef0ea1dc386fa1bfb871b0c67b914e8d93a0c75017f2ded5c3eab8d`；來源 https://www.twse.com.tw/rwd/zh/fund/BFI82U?response=json&dayDate=20261006&type=day；取得 2026-10-09T12:01:47Z；origin response。
- twse-foreign-2026-10-07：`raw/bfi82u-20261007-refresh.json`，SHA256 `cb950678804de8ed51d7d268596abfd9507fc6c8bf7843f5865926bc98b972a4`；來源 https://www.twse.com.tw/rwd/zh/fund/BFI82U?response=json&dayDate=20261007&type=day；取得 2026-10-09T12:01:47Z；origin response。
- twse-foreign-2026-10-08：`raw/bfi82u-20261008-refresh.json`，SHA256 `2c5b5e2ae19e0a5eaaa3ce53f0b6f1cd4649bc937f40d0c8778ae59f3098769a`；來源 https://www.twse.com.tw/rwd/zh/fund/BFI82U?response=json&dayDate=20261008&type=day；取得 2026-10-09T12:01:47Z；origin response。
- ap-minutes：`raw/news-fed-ap-web-readback.json`，SHA256 `f7409583c8e5451c5bcd24205e3513e315076bd92f75897b10d9148dc60eba72`；來源 https://apnews.com/article/b7ed20e31e1a6fa5da6d78e5fe35b0c3；取得 2026-10-09T12:07:00Z；web.run readback。
- ap-yield：`raw/news-treasury-ap-web-readback.json`，SHA256 `0c8b04ab69b70906ff12528f1ebbfe0b4c933ebba98459e57257bec4c66fcc58`；來源 https://apnews.com/article/7f89624b604f25f313502c77d4d0b010；取得 2026-10-09T12:07:00Z；web.run readback。
- news-foreign：`raw/news-foreign-20261008.html`，SHA256 `5f0c23b193edb65b01cc2f1a7e4f17c2ecd789b1733e13702a94bf7fc7ea8e3d`；來源 https://anuenews.cnyes.com/news/id/6625823；取得 2026-10-09T12:09:15Z；origin response。
- news-passives：`raw/news-passives-20261008.html`，SHA256 `7e3220051ae4a27a9fc5a5b25c849377e199b1759cfa816ffc2864e852c438a9`；來源 https://www.yuanta.com.tw/eYuanta/Securities/News/GetAPItem?Type=StockTodayNews&id=202610080121746；取得 2026-10-09T12:06:18Z；origin response。

## 當版出圖補救

Claude實際比對截圖路徑確認：共用renderer的setContent(about:blank)無法讀file://字型，舊PNG落入系統字。本人本輪禁止改tools；本卡以capture-local-fonts.mjs對canonical HTML用goto(file://)＋原capture CSS，實際載入全部FontFace、檢查尺寸／溢出／同層字級後重出PNG。原工具仍產生canonical HTML；本卡補救只改PNG載入路徑，不改模板／設計CSS。共用renderer修正及另一系列字型驗收仍由整集owner另處理。營收縮圖整數統一四捨五入187、56、52，精確原值186.51、55.86、51.81保留於內文。

# EP62 每週台股大小事 · round 2 來源與判讀

事件窗：2026-10-12(Mon) 至 2026-10-16(Fri)。

## 上游與分頁

依本人本輪 brief 與已採用 broadcast-script.md 的 friday-outlook／兩個 event-forward 段。兩件上游拆成三個未來檢查點：材料投信兩日檢查、台積電法說、法說後收盤；沒有把已公布的九月營收再當下週事件。register、staged、audience brief 及 deliverables 均未修改。

## 封面 F01／F02

- 加權價格指數（非報酬指數）：2026-10-02(Fri) 收48,475.74 → 2026-10-08(Thu) 收49,313.44；(49,313.44 / 48,475.74 − 1) × 100，卡面四捨五入1.7%。FMTQIK直接列兩日收盤，MI_INDEX與兩日新聞交叉。
- 上市外資及陸資，不含外資自營商，單位元。BFI82U：2026-10-06(Tue) −6,657,341,610；2026-10-07(Wed) −13,043,886,365；2026-10-08(Thu) −75,852,293,490。合計−95,553,521,465元 = −955.53521465億，卡面「約956億」。不是個股張數、上市櫃合計或四日合計。
- 封面原件已進feed.sources與calendar的cover-market-context evidence group，再綁進card-data。中央社2026-10-08(Thu)新聞核對末日外資758.52億、連三賣與累計近千億。

## 九月營收已公布 F03／F04

|公司|2026-09本月營收（新台幣仟元）|億元（四捨五入）|原比較線（億元）|
|---|---:|---:|---:|
|台光電 2383|21,532,230|215.32|197|
|台燿 6274|6,125,570|61.26|59|
|聯茂 6213|5,824,212|58.24|49|
|欣興 3037|18,650,679|186.51|170|
|南電 8046|5,585,816|55.86|54|
|景碩 3189|5,181,276|51.81|47|

原件核公司與民國115年09月；本輪取得日2026-10-09(Fri)。11508彙總表只拿來算七、八月比較線，不能證明九月未公布。台光電、台燿、聯茂另由2026-10-09(Fri)新聞索引摘錄核對數字；未聲稱新聞全文HTML已抓到。載板數字不上新預告卡。

投信驗法：2026-10-12(Mon)、2026-10-13(Tue)每天分別加總三家公司投信買賣超；兩個日合計都負才是連兩天賣超。沒觸發材料第一；觸發退到第二（矽格、欣興、被動元件），這段不追。不新增單檔或兩日總和門檻。

## 台積電 F05／F07

- MOPS法說一覽HTML原件：2330台積電，民國115/10/15 → 2026-10-15(Thu)，14:00，線上法說，第三季財報與第四季展望。沿用既有late-start HTML，保留2026-10-09(Fri) 16:39:38+08:00原取得時間，不冒充本輪新抓。
- MOPS第三季月營收（仟元）：2026-07 467,580,548＋2026-08 514,805,337＋2026-09 511,857,399 = 1,494,243,284；除100,000 = 14,942.43284億元，卡面新台幣1兆4,942億元。中央社／經濟日報2026-10-09(Fri)新聞核對1兆4,942.43億。
- 第四季美元營收指引中間值＝(區間下限＋上限)/2，對第三季美元實績；用法說披露的同幣別實績，不拿即期匯率換算新台幣營收。高於第三季且明年（2027）先進封裝續擴才留測試候選；低於第三季則測試、材料往後排。相等、只有一項符合等其他情況上游未裁定，不造額外結論。
- 台積電2026-10-08(Thu)收2,550元：TWSE MI_INDEX與同日CNA新聞索引交叉；2026-10-16(Fri)收盤只問守不守住，未預造結果，也未新增破價後的排序規則。

## 原件索引與SHA（逐一回讀）

|source_id|原件路徑|SHA256|
|---|---|---|
|twse-holidays-2026|ep62/每週台股大小事/raw/twse-holiday-schedule-2026.json|7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117|
|twse-t187ap05-l-20261009|ep62/每週台股大小事/raw/twse-t187ap05-L.json|83480ff80b337e936821b45e2cef1c2a48ba92f112fb3e31027501810e8bccf5|
|tpex-t187ap05-o-20261009|ep62/每週台股大小事/raw/tpex-t187ap05-O.json|f00e3fdd7060db0db943b79dc53d732df940d038ef208a1b075363e06660bd92|
|twse-close-20261008|data/raw/bb65a31c40e05656e8adbbc1179182f2f03061cbe3570aa6a973be06ab1e2484.json|bb65a31c40e05656e8adbbc1179182f2f03061cbe3570aa6a973be06ab1e2484|
|firstory-ep61-description|ep62/每週台股大小事/raw/firstory-ep61.html|7715603dcfea48dd1aca5139b9a9c22947a41706cd32bf9cb4541d34b6157e6b|
|mops-conferences-sii-202610|ep62/每週台股大小事/raw/mops-conferences-sii-202610.json|6e335e5914cb97ff39c965c06e0b90c45d9a58c136c69f66e5f898a277901949|
|cna-tsmc-conference-20261009|ep62/每週台股大小事/raw/cna-20261009-tsmc-conference.html|b15e35e9d3abd084aacb69bb53a1aa99a97bdaeb4ade770b09115e913ee3392d|
|udn-tsmc-q3-revenue-20261009|ep62/每週台股大小事/raw/udn-20261009-tsmc-q3-revenue.html|d832c3c31474917f4891253ef488e6f296123e1b8acbea19b13692e17b1950c7|
|mops-revenue-2383-202609|ep62/每週台股大小事/raw/mops-revenue-2383-11509.html|47d0e570c514c7b2f955b6d964caba402e1664d8c733d892a94e82abda6e926b|
|mops-revenue-6274-202609|ep62/每週台股大小事/raw/mops-revenue-6274-11509.html|667c42019605ddaaebc29d9b40e3a3c95cdbfa2ab6967ce737157dc458d1d6de|
|mops-revenue-6213-202609|ep62/每週台股大小事/raw/mops-revenue-6213-11509.html|a9744ffc975e554a0553e8114e8d925065df02498a5f17bcfc96f2aa5acf8594|
|mops-revenue-3037-202609|ep62/每週台股大小事/raw/mops-revenue-3037-11509.html|58478921850aa4d9e62682c500787a73e67a1d1a11310983e3b56dd55c742d62|
|mops-revenue-8046-202609|ep62/每週台股大小事/raw/mops-revenue-8046-11509.html|b5f3ca5fc242745aab1be6e88e4de15a3bf68be4e480e60ec39406c769900b36|
|mops-revenue-3189-202609|ep62/每週台股大小事/raw/mops-revenue-3189-11509.html|6eb023fa20c97f405d220d58abbb6db24fe1e6a38bcd5181a63c35f58a943bc9|
|mops-revenue-2330-202607|ep62/每週台股大小事/raw/mops-revenue-2330-11507.html|16422263803005adaecf14e064e6a7a9c10bb30bcb045a3efeb0f73f21ae8726|
|mops-revenue-2330-202608|ep62/每週台股大小事/raw/mops-revenue-2330-11508.html|21cbcfba20e3f21867d89067db7f405eeb3af9a1983c4dbb6fada212e9d8ede6|
|mops-revenue-2330-202609|ep62/每週台股大小事/raw/mops-revenue-2330-11509.html|a728604f3b14d804c5bf449d3053375c15d7428b15a2fbb804416f70d7164063|
|twse-index-2026-10-05|ep62/每週台股大小事/raw/twse_index_2026-10-05.json|910229d7876bbadad81162ddec2060b62cac1066137a684cf80f5b7d55327f1d|
|twse-index-cross-2026-10-05|ep62/每週台股大小事/raw/twse_index_cross_2026-10-05.json|ba73bb3056db554bf1d34c4d02a15a7178cdd7bb10ba1c8eb9b0fcae7a498b80|
|twse-index-2026-10-06|ep62/每週台股大小事/raw/twse_index_2026-10-06.json|d4fe3d0265fbe09c646f336405e4d4c74749ea6ee49b55fad209090eafa50ad4|
|twse-index-cross-2026-10-06|ep62/每週台股大小事/raw/twse_index_cross_2026-10-06.json|7ffe3f5f1e6c8e84e3393d48f6951fb1432020d0699d804785e80d5ebea53a1e|
|twse-flow-2026-10-06|ep62/每週台股大小事/raw/twse_flow_2026-10-06.json|5e607eded9976371f2a73650030dd09c6a1a9311a12d0134aec498a6b7fdcf1e|
|twse-index-2026-10-07|ep62/每週台股大小事/raw/twse_index_2026-10-07.json|e14292f4843c025418532bce517dbbe53f080f185d99e5c419e2b46247a07216|
|twse-index-cross-2026-10-07|ep62/每週台股大小事/raw/twse_index_cross_2026-10-07.json|98578b6a4599d6cdd2b6d0e14487a4620f111573f4ef3313d3e2eafe3e06e098|
|twse-flow-2026-10-07|ep62/每週台股大小事/raw/twse_flow_2026-10-07.json|1f50af310944b6725f1a3d7b99563c18d4f905240628842504719f7ed22fe8b6|
|twse-index-2026-10-08|ep62/每週台股大小事/raw/twse_index_2026-10-08.json|4331ce93cec00b3e5d77d0eb7ecba3bd53f30ff80089123c54a56622e1278719|
|twse-index-cross-2026-10-08|ep62/每週台股大小事/raw/twse_index_cross_2026-10-08.json|67a02f7a074029436d522b4d2910354616d910bfa5e59f463ffd7bdcb8a1137e|
|twse-flow-2026-10-08|ep62/每週台股大小事/raw/twse_flow_2026-10-08.json|e7aee4f8fdf93d2645ff0562061c4e778eecf7bd79fa71960db87aa1cfa0bc68|
|mops-conferences-html-202610|ep62/每週台股大小事/raw/mops-conferences-sii-202610.html|ad7aef940b67b9d838cd0fc96e2384e25d7825dbadbb6413ebf689eb15641643|
|cna-market-baseline|ep62/每週台股大小事/raw/cna-20261002-web-extraction.json|c2a1bde9ab12755761c51aa396b4a22a302c173b6a78b83ed87ab9b8fd4f9d0a|
|ccl-news-20261009|ep62/每週台股大小事/raw/ccl-20261009-web-extraction.json|fca04d3a027f6c675aaa96834868a00e59cc0e522217a03e5b0128d4f244fb6e|
|cna-tsmc-close|ep62/每週台股大小事/raw/cna-20261008-tsmc-close-web-extraction.json|90da6178098338f6205209956d5ad9272fbe15f03d471aa60778f0eed9cc4c40|
|cna-market-20261008|ep62/每週台股大小事/raw/cna-20261008-market.html|d94af49febb00df6a933e411fb8c85b2c94c3377e8ab657d0e24c94a9adc7e9b|

## 傳輸與交付限制

部分CNA／Yahoo直接HTML抓取回403或404。只用工具確實讀到的web解析／索引摘錄，檔名與receipt明標web-extraction；不稱其為HTML原件。MOPS營收與法說HTML、BFI82U／FMTQIK／MI_INDEX均有原件SHA。失敗URL與取得時間留在raw/codex-round2-fetch-receipt.json。

當版獨立複審與release收據見 data/card-jobs/ep62/codex-watch-release/。本收据僅限 weekly_taiwan_watch，不代替整集QA scopes、source／visual／process receipts或發布驗收。

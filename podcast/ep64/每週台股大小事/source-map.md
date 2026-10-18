# EP64 每週台股大小事 來源與規格

事件窗：2026-10-19 至 2026-10-23（Asia/Taipei；卡面日期完整含星期）。

版型：同系列EP62原HTML的CSS與每頁section class exact；EP60非字型版面規則相同。

事實依同組calendar-feed/evidence_groups；門檻與排序依EP64 R7凍結editorial。這次只壓縮卡面，不回寫已錄稿、原call或發布事實。

|source_id|來源|日期|URL|raw SHA256|
|---|---|---|---|---|
|honhai-disclosure-detail-2|公開資訊觀測站|2026-10-14(Wed)|https://mopsov.twse.com.tw/mops/web/ajax_t05st01?firstin=true&step=2&TYPEK=sii&co_id=2317&year=115&month=10&spoke_date=20261014&spoke_time=170948&seq_no=2|a5f7e67c67f421ad4ebc255f2305abe3b585b6c10ec34095ec4b557e22a2736b|
|honhai-moneydj-news|MoneyDJ|2026-10-14(Wed)|https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=02b26b30-9db9-4de1-94b7-66b9db619983|1034a610fbc58664313f5c561dbbb0625cc78acb2f47fafc23e436b784c170e9|
|winsemi-disclosure-detail|公開資訊觀測站|2026-10-07(Wed)|https://mopsov.twse.com.tw/mops/web/ajax_t05st01?firstin=true&step=2&TYPEK=otc&co_id=3105&year=115&month=10&spoke_date=20261007&spoke_time=153443&seq_no=1|78f6e2749c607dce3b71695ef4075d0db240e980bcffd32d1beb82a421b39404|
|winsemi-news|時報資訊|2026-10-07(Wed)|https://ww2.money-link.com.tw/realtimenews/NewsContent.aspx?PU=1002&SN=6322984001|1a1d4a98dc4d3f27c91d9a8894889ba0ef97533cdb25a338c0b647652cf5b215|
|taiwan-holidays|臺灣證券交易所|原件未填發布日；取得時間見feed|https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json|7fefe785ea7155a5004a2eb74486ad865ea5c4b5f02ee0cffbbdacb1ca2ea390|
|official-mi-2026-10-08|臺灣證券交易所|2026-10-08(Thu)|https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date=20261008&type=ALLBUT0999|38d6f9decd8d451a2fd6eeaba6929b2ffdd8a6c9216679b41661b7f66269db0a|
|official-mi-2026-10-16|臺灣證券交易所|2026-10-16(Fri)|https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date=20261016&type=ALLBUT0999|c00391008b8a292dcec991afe102a07ea3e3a49ec42950a90491f3f13fe1a6cf|
|tsmc-1008-news|MoneyDJ|2026-10-08(Thu)|https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=9fbf8d19-02f1-41c4-a840-837d28d22252|53a4fcb5d4d54c1e880eb7050551a7b048a9f6e927e01c6774433703318a69b4|
|cna-close-1016|中央社|2026-10-16(Fri)|https://www.cna.com.tw/news/afe/202610160166.aspx|16d8beba7d0a656003336ff58f8fc3e2f1a41bd36a9dd8d2c52e748df012622e|

凍結raw原件仍保留在 `podcast/review/formal-cutover-2026-10-15/cards-r7-render-resume/retry-packet/payload/ep64/每週台股大小事/raw/`，本交件不複製大檔。

逐筆：`podcast/review/ep64-dev-cards-2026-10-18/fact-check-redo.json`；111筆數字/日期、32筆原件SHA，門檻與已發生結果分開核。

版型：同review目錄 `spec-parity.json`、`compare/`。一次Claude複核ACCEPT；三項minor依本人指示由Codex修正、不送第二輪，原受審bytes見 `claude-reviewed-inputs/`，修正紀錄見 `claude-spec-redo-fix-resolution.json`。

界線：本輪開發機圖卡交件；整集CLI因本樹缺稿件/登錄/manifest而BLOCKED，未宣稱整集或正式release驗收。

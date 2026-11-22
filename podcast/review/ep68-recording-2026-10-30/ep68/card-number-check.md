# EP68 圖卡數字核對（三組 14 張完整版審稿）

狀態：`REVIEW_CANDIDATE`。三組 14 張已出圖；`selected_prefix_preflight_gate=PENDING`，公開發行與正式結算尚未通過。

## 來源與口徑

- EP68 r3 原稿：`podcast/review/drive-writing/ep68/20261030T121257644517Z/broadcast-script.md`，S12／S28；SHA256 `9c0d325e97014a245794bdee938ea96fcef40d650e926fc9c0cbbb67a6a59d5a`。
- 上市個股：證交所 [MI_INDEX 2026-10-22(Thu)](https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261022&type=ALLBUT0999&response=json)、[2026-10-29(Thu)](https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261029&type=ALLBUT0999&response=json)、[2026-10-30(Fri)](https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261030&type=ALLBUT0999&response=json)，各回傳 `date` 分別為 `20261022`／`20261029`／`20261030`，`stat=OK`，回傳標題為民國 115 年相同日期；原 JSON SHA256 依次為 `3bb9d0db5d62e7f1e266d194404c2702e91c53d52ce52691a7830592bcbb1598`、`e9f646745a580126bf8d8dde36ad0b88213043bb9a6426c6babdc46f46dfbc3f`、`d84f07c3c3b4abf9e87d45b67793b0c119a3619102e53891ff1cb80e649a824b`。
- 上櫃穩懋：櫃買中心 [dailyQuotes 2026-10-22(Thu)](https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=115/10/22&response=json)、[2026-10-29(Thu)](https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=115/10/29&response=json)、[2026-10-30(Fri)](https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=115/10/30&response=json)，回傳 `date=20261022`／`20261029`／`20261030`、`stat=ok`；原 JSON SHA256 依次為 `968961200b6563ca6d0aaa53d4378ee122a8a38c7d01a3689e3f871aa1a4a825`／`277e1ab370407c55b60848a1779c91c32b57b0927c89fd98215a3b1c77ba4164`／`2bc3bc93be9671008a8a5216372601577fe2ac049f613c2b4b2c6f69cfe5872f`。10/30 表內代號 3105 收盤 578.00 元；10/22 為 486.00 元。
- 正式機 registry 唯讀原 bytes 已複製到 `.tmp/codex30b/registry-snapshot/episode-registry.json`，SHA256 `60dc373cd08c5f05d57ee806d7689bcd823105825da84caff46436335481a017`；正式機 EP66=`published`、EP68=`in_production`／週五。正式與 repo registry 都未修改。本人 2026-10-30 明確確認：「上禮拜有出下週誰先表態，怎麼會沒有開獎名單」。以此為 EP66 已公開事實，原 EP66 `published:false` 舊標記不改、不倒填發布時間。
- `scan_biaotai.py` 用上述 registry 副本、法人週窗 2026-10-27(Tue)–2026-10-30(Fri)、價格基期 2026-10-22(Thu) 執行成功；輸出 `.tmp/codex30b/scan-output/biaotai-scan.json`，官方日期、雙市場價格／法人皆 `PASS`，`selected_prefix_preflight_gate=PENDING`。Q1 研究發行原件未給，沒有拿 scanner `main_ranking` 冒充公開 Q1。
- 以下漲跌百分比是**收盤價變化**，公式 `(期末收盤／期初收盤−1)×100`，小數二位四捨五入；不是除權息還原總報酬，也不進正式開獎勝率。每張的 `01` 等頁碼、`EP68` 與名單檔數是版面編號，不是行情。
- 卡面每一個 `YYYY-MM-DD(Www)` 的星期由 `Date` 程式計算；下週 `2026-11-02(Mon)` 至 `2026-11-06(Fri)` 是觀察窗標示，不宣稱任何特定公司已公告該週活動。

## 逐張對數字

| 卡 | 卡面數字與日期 | 原表位置／核算 |
|---|---|---|
| 每週台股大小事 01 | 2026-11-02(Mon) 至 2026-11-06(Fri)；5 檔 | 日期由程式；5 檔＝本系列內頁 5 張的名單數，非市場資料。 |
| 每週台股大小事 02 | 聯發科 2454；2026-10-22(Thu) 4,010 元；2026-10-30(Fri) 3,915 元；−2.37% | 證交所兩日 MI_INDEX 每日收盤行情，代號 2454；`(3915/4010−1)×100=−2.3691%`。觀察週 2026-11-02(Mon) 至 2026-11-06(Fri) 由程式。 |
| 每週台股大小事 03 | 光寶科 2301；2026-10-22(Thu) 255.5 元；2026-10-30(Fri) 240.5 元；−5.87% | 證交所兩日 MI_INDEX 2301；`(240.5/255.5−1)×100=−5.8708%`；r3 S28。觀察週同上。 |
| 每週台股大小事 04 | 台光電 2383；2026-10-22(Thu) 5,070 元；2026-10-30(Fri) 4,675 元；−7.79% | 證交所兩日 MI_INDEX 2383；`(4675/5070−1)×100=−7.7910%`；r3 S28。觀察週同上。 |
| 每週台股大小事 05 | 台達電 2308；2026-10-22(Thu) 1,560 元；2026-10-30(Fri) 1,335 元；−14.42% | 證交所兩日 MI_INDEX 2308；`(1335/1560−1)×100=−14.4231%`；r3 S28。觀察週同上。 |
| 每週台股大小事 06 | 華邦電 2344；2026-10-22(Thu) 154.5 元；2026-10-30(Fri) 164.5 元；+6.47% | 證交所兩日 MI_INDEX 2344；`(164.5/154.5−1)×100=+6.4725%`。觀察週同上。 |
| 大小事後來呢 01 | 台達電 −14.42%、台光電 −7.79%、穩懋 +18.93%；2026-10-22(Thu) 至 2026-10-30(Fri) | 前兩檔按 MI_INDEX；穩懋按 TPEx dailyQuotes；三檔同一價格窗。 |
| 大小事後來呢 02 | 台達電 2308；2026-10-22(Thu) 1,560 元；2026-10-30(Fri) 1,335 元；−14.42% | 同每週台股大小事 05，證交所 MI_INDEX；卡內僅列一次各價與變化。 |
| 大小事後來呢 03 | 台光電 2383；2026-10-22(Thu) 5,070 元；2026-10-30(Fri) 4,675 元；−7.79% | 同每週台股大小事 04，證交所 MI_INDEX。 |
| 大小事後來呢 04 | 穩懋 3105；2026-10-22(Thu) 486 元；2026-10-30(Fri) 578 元；+18.93% | 櫃買中心兩日 dailyQuotes，上櫃普通股代號 3105；`(578/486−1)×100=+18.9300%`。r3 S12 只算到 10/29，本事件卡依新增官方 10/30 原表更新。 |

## 下週族群風向四張

| 卡 | 卡面數字與日期 | 原表位置／核算 |
|---|---|---|
| 下週族群風向 01 封面 | 2026-10-30(Fri)；觀察窗 2026-11-02(Mon)–2026-11-06(Fri)；排序現金→台光電→組裝→電源→載板 | EP68 r3〈下禮拜的排序〉原文；日期由程式。 |
| 下週族群風向 02 上週開獎 | 2026-10-22(Thu)→2026-10-29(Thu)；GOGOLOOK 6902 166→160 −3.61% 中、和桐 1714 18.30→17.85 −2.46% 中、亞翔 6139 640→665 +3.91% 失準、美律 2439 79.40→79.30 −0.13% 中、原相 3227 183→183 0.00% 中；4 中、1 失準、80% | 母體為 EP66 卡③／④的五檔；價格依 r3 S12 及先前 TWSE 指定日原表。加權同窗 46,041.43→46,368.33（+0.71%）。依現行 `quadrants-v2`：Q2 期末不跑贏大盤算中；Q3 超額 <−2pp 算中、>+2pp 失準；Q4 個股還原總報酬 <5% 算中。以五檔收盤價變化試算 4/5=80%；正式總報酬／公司行動結算仍待來源與完整 forecast contract 驗收，這不是正式結算憑證。 |
| 下週族群風向 03 籌碼矩陣 | 法人窗 2026-10-27(Tue)–2026-10-30(Fri)，價窗 2026-10-22(Thu)→2026-10-30(Fri)；華星光 4979 外 −926／投 −276／−0.7%／③；富世達 6805 外 −555／投 +1,143／+2.1%／④；敬鵬 2355 外 −2,709／投 +700／+0.6%／④ | `.tmp/codex30b/scan-output/biaotai-scan.json` `flow_out_ranking`／`divergence_ranking`，法人張數四捨五入、報酬一位。Q2 空；Q1 另屬研究發行，未列。 |
| 下週族群風向 04 排行 | 2026-10-30(Fri)；觀察窗 2026-11-02(Mon)–2026-11-06(Fri)；3 檔：華星光 4979 −0.7%、富世達 6805 +2.1%、敬鵬 2355 +0.6% | 同掃描 `flow_out_ranking`／`divergence_ranking`；卡④是審稿候選，未拿 scanner 主榜填 Q1。 |

EP68〈下禮拜的排序〉另存 `calls/editorial-order.json`；同欄位候選 `calls/frozen-calls.json`、`calls/published-calls.json` 均標 `UNPUBLISHED_REVIEW_CANDIDATE`／`published_at:null`，`calls/scan-roster.json` 保留本次掃描席次與原掃描 SHA，供 EP70 後續以原件接續，不把本次出圖視為正式發布。正式機與 repo registry、EP66 原始檔都未改。

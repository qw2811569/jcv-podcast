# EP66 U30 上週誰先表態回顧缺口

**結論：EP66應對EP64（上一個週五）開獎，現稿確實漏了Q2–Q4五檔逐條回收；但既有原件不足以直接補「幾中幾失準」。** EP65是最近週三，不能當本段開獎母體。本次只讀，無新API／模型／ASR，無改稿、改程式或Git操作。

canonical：`podcast/editorial-method.md:135`、`podcast/cowork-workflow.md:123`；formal registry EP64=10/16(Fri)、EP66=10/23(Fri)。**實際EP66 brief/source-freeze不在留存80-source packet，本機main該路徑也不存在；因此親代由canonical＋registry確認，未冒稱已驗真正brief的親代SHA。**

目前口播`podcast/review/ep66-recording-2026-10-23/ep66/EP66-口播稿.txt:29`只比較現金與組裝／材料，33行鴻海、35行穩懋延期、37行2550、39行Q1=CASH；五檔名稱完全沒出現。這是編輯漏回收，Q1零檔不能吞掉另五檔責任。

## 原五檔與目前可核價格

以下來源前綴為`podcast/review/ep66-recording-2026-10-23/packet/sources/formal-native/ep64/`：`frozen-calls.json`逐筆方向、`published-calls.json`逐筆call_id、`forecast-contracts.json`逐profile。原call原句（公開狀態未核）、path/line與完整門檻逐筆留audit.json。**這是未證明公開版本的原名單與10/16收盤→10/22收盤價格觀察，不是已判命中。**

| 個股 | 原方向 | 既有包可核價格 | 原profile |
|---|---|---|---|
| 台表科 6278 | 已發動 · 追高別上 | 298.5→290.5；-2.680067% | `quadrants-v2.q2-no-chase@2` |
| 勤誠 8210 | 雙賣，流出要避 | 834→764；-8.393285% | `quadrants-v2.q3-flow-out@1` |
| 弘塑 3131 | 雙賣，流出要避 | 2190→1985；-9.360731% | `quadrants-v2.q3-flow-out@1` |
| 達發 6526 | 看戲別當佈局 | 783→778；-0.638570% | `quadrants-v2.q4-divergence-avoid@3` |
| 至上 8112 | 看戲別當佈局 | 84.1→83.8；-0.356718% | `quadrants-v2.q4-divergence-avoid@3` |

Q2台表科：個股還原總報酬減加權報酬指數，≤0才中、>0失準。Q3勤誠／弘塑：超額<-2pp中，[-2,+2]平手，>+2失準。Q4達發／至上：還原總報酬<5%中，5–10%含端點平手，>10%失準；不可拿顯示四捨五入值代六位adj_pct。

## 為什麼不能直接數中獎

- `published-calls.json`的published_at=null、URLs/versions皆[]；`frozen-calls.json:3`仍寫FROZEN尚未對外發布。這不證明實際從沒發布，卻未提供可核公開版本。
- EP64稿第90行原話明說：「另外三格的早版榜還沒齊，名單等今晚籌碼掃描定案，放在卡片上。」不能說當時口播已念五檔。
- 已留Firstory RSS的EP64 item證明音檔發布（guid`cmvb2csan0lfk01xg4bk6elcu`）；description提鴻海／穩懋／2550，沒列五檔，也不是原聲逐字稿。EP64 actual未在留存packet或本機已查位置取得。
- main本機`podcast/ep64/下週誰先表態/`四PNG的SHA**全部不等**formal assets；排行本機`fce50020f72842afd35b51143f2f34810e57faf8c2870a5973781c6df320b0ff`，formal`008118e5aa20101457b927b1116cc85efb54015dc2c181a8a011166b79001e44`。有本機圖不能倒填發布確認；原發布時逐張`verification.local_images`與當次公開版須先對上。
- 包裡的definition-lock是EP62→EP64；沒有EP64→EP66正式reveal／settlement。原contract終點10/23遇休市，正式producer要按原規則與合法日曆結算，不能造休市收盤或改舊issuance。
- Q2/Q3需要加權「報酬」指數；現market-pack是價格指數，不能偷代。Q4雖然價格觀察低於5%，仍缺已公開母體及正式六位還原reveal row，不能用兩個股價直接宣判。

## 事件回收另有三件事，不能替代五檔

1. EP64稿114行鴻海：會中有新AI機櫃／毛利數字才有新買進理由；原10/23相對加權落後>3pp才降級。現稿只核到MOPS附件仍八月版，不等於取得會議全文；鴻海10/16→22為244→245，可報走勢，正式checkpoint因休市待核。
2. EP64稿117行穩懋：**Q3毛利率≥30%、Q4營收季增、股價勝櫃買**三條。現稿35行只回毛利率與改10/28 14:00，結果尚未出。更有歷史原件衝突：draft原價窗10/23→27，event-register checkpoint/stance寫10/26；本輪保留矛盾，不擅改成新價窗，不能當命中。
3. EP64稿109行兩條改判：上市外資一天轉買超＋台積電收盤站回2550。既有market原件10/21外資買超2,238,909,816元，10/22台積電2385，只有一項成立，維持不升級。這是條件更新，不是四象限五檔計分。

root後續窄修應逐檔保留這五個原責任與可核走勢，補齊公開版本與原分母才判命中／失準；不能因欠件把五檔整段刪掉，也不能把工程欠件長篇塞進口播。這份audit不代主筆寫稿或宣告recording-ready。

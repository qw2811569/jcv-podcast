# 本人核准後的單次驗證範圍（Root Ruling）

原4828B提案與本人核准原文保留。本票仍只改unit原U1/舊回歸區，不改helper/fixture或U2自有15221B後綴；一真Cloud、一原Pi，失敗停。提案的full5驗證在原稿時尚無U2/F後來追加案例。現U2初票37中4已知失敗且待原R1，讓本票一次run被別票未修錯誤吃掉，不是在驗原16。

Ruling: 作者一次命令改為direct Node只選原U1 parent＋兩legacy smoke（全部原16/舊回歸assert仍必真跑；新增舊同步TIME regression必放本U1 parent內，不算新finiteID），不跑U2/F、不用absolute controller loader：
```text
$ACTUAL_NODE_BIN --test --test-concurrency=1 --test-reporter=tap '--test-name-pattern=^(?:C02-S2-K2-normal |C02-S2-K2 caller |C02-S2-K2-U1 )' podcast/tools/lib/calendar-source-binding.test.mjs
```
此改動只分清owner驗證，不降低原92／合版full5／Node24或CI門；Root最後仍在同版跑一次full5，作者footers不相加。因closure純node:*可用17原source/factory inputs＋unit及package19檔exact-copy view，不借main node_modules、不安裝/重導preload。原readonly helper目前34204/4d64足以驗這原16，不依賴AUX admission修正；actual execution pin必記真版本。

U2現有後綴從byte12820至EOF要原bytes保留，只有原prefix可以按批准scope修改。新增legacy TIME回歸置原U1 parent，不在U2後綴後另加內容。保原factory/prepareArgs/normal/state/artifacts參回形狀與U2所用globals；只強化assert與局部採證，不創共享recorder出口。source完整前不試跑，跑後不改版；全部raw/真正pre-API before/actualerror/clock/正常raw原件及每run新proof目錄仍全按原票交，原歷史prefix不寫。

額外ticket下遊：若成功，新U1 prefix由Root封新size/SHA，U2-R1再以同一已核新版prefix只改自己後綴；這是明授順序整合，不復活舊U1修輪，不把helper初票FAIL改PASS。原Pi唯一一次覆核本16及新增來源，仍不代表全K2/S2/native完工。


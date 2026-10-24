# C11 Pixel R3｜F1/F2/F3窄修、一次Cloud作者

Owner是真Codex Cloud本task。你不是唯一worker，不回退他人；只本branch四source/test及本票author證據。Accepted base=f709ca7c283e6e49c60012bdeb39e01574895d62。seed已帶完整逐byte R2四路delta，**這是UNACCEPTED starting point，原5100Pi已REJECT，不是accepted dependency**；root/main未採R2。先核reference-pins.json全部SHA與實際起點，全文讀reference/pi-r2-source-report.md、summary、原設計及root decision，不能只讀本摘要。原Pi thread5100e09c-1137-4974-871a-387a868e7cc5；本task不得開任何Pi/Claude/子agent/第二Cloud，root後續沿同Pi做一次獨立實作覆核。

## 四source精確allowlist
- podcast/tools/lib/png-rgba-decoder.mjs
- podcast/tools/lib/png-rgba-decoder.test.mjs
- podcast/tools/check-card-source-alignment.mjs
- podcast/tools/check-card-source-alignment.test.mjs

可寫作者原件只podcast/review/system-completion-2026-10-24/C11-Pixel-R3/author/，上限192KiB。其餘reference/work-order/prompt/controller/evidence勿改。0 renderer/roles/manifest/CI/phase6/EP64 budget/正式data/Notion/canonical/詞庫/音訊。不要整檔舊checker取代、不要移舊phase6 one-off進runtime。R2本次及舊R6 REJECT保留，153綠不是三缺陷已修證據。

## 必修契約

F1（P1）原valid2x2 palette PNG，portable應PNG_UNSUPPORTED，真ffmpeg/Pillow raw同SHA；prior ffmpeg→currentPIL原ordinary/scope都exit0，違規新跨method許可。**只有current實際portable成功的supported-static PNG證據才能授新known-RGBA跨method權限**。證明須由當次真解碼流程建立，不能信任receipt任填flag／label；prior origin不能證就incomparable。合法unsupported既有同method legacy要保留，不能一律禁fallback來假關F1；unknown同名仍拒、filebytes不得跨pixel。不要新receipt schema。supported static RGB8無tRNS／RGBA8、fixed known raw/current SHA/dimensions/length才能沿原新契約。

F2（P2）prior `size:"02x2"`被洗成2x2；**原字串**必須string、正整數兩軸無leadingzero/canonical，單邊/乘積bound不變。ordinary與scope共同拒，receipt byteexact。missing/zero/負值/非string/同raw不同shape/偽同hash也拒，不只修scope。

F3（P1）97B有效chunk envelope：PLTE1項、tRNS2項被分類unsupported，再被三external全無的同filebytes prior放行。helper要記**實際PLTE entry count**，tRNS長度不得超出；malformed必terminal PNG_INVALID，無論有/無external或prior method為何，不得fallback laundering。保合法short/equal tRNS作unsupported正邊界、超entries負例；CRC/order/IEND原gate不放寬。

混合receipt若含filebytes，總結必誠實揭露只是encoded-byte降級，不能說全卡像素三者一致／prior pixels未變；可限同checker必要窄hunk，不廣改schema。

## 補原設計漏測，不公布常數代替實測

1. 兩directtests補F1–F3兩consumer負例＋supported ffmpeg/Pillow→portable正例＋有效unsupported同method legacy正例；跨family／unknown／incomparable保持拒。receipt任填supported flag負例，不能授權。
2. scope同ordinary補unknown、非法/missing/canonical size、raw length、samehash不同dimension、pixel單channel／alpha0隱藏RGB變化負例，合法reencoding raw相同正例。保source/font/renderer/role/history/refresh/nonce/budget原斷言，不刪、不skip、不重record洗綠。
3. 真input limit：decode Buffer >64MiB及／或readPngFileBounded實際超限file（可用fixture sparse file/fstat，毋須實佔磁碟）必PNG_LIMIT；不是只assert常數。
4. 真filtered bound：例如width16384 height2048 RGBA恰128MiB，但filtered overhead超128MiB，應在inflate/配置前拒。用合法CRC小IDAT證是filtered bound擋，不用先RGBA超限遮蓋。可明定更窄合理cap但須交代兼容性，勿只為測試改上限。
5. 真高壓縮zipbomb：壓縮後很小卻實際解壓≥1MiB（記raw/compressed bytes及ratio），IHDR只允許極少scanline，inflate當次maxOutputLength應terminal，不只是長6B對expected5B。保exact output長度、compressed consumption、尾stream與checksum原負例。
6. 獨立known filtered byte filters0–4、Paeth/左界/首行、RGB補alpha255、RGBA alpha0 RGB保留；真的non-square multirow（舊名稱non-square實際2x2不能當覆蓋）。原所有153不刪assert，不拿新test總數相加當native覆蓋。

## 執行／RED-GREEN與原件

先新增F1/F2/F3回歸在**未接受R2起點**真RED，保原exit/streams，再寫implementation，再跑完整兩suite（不可只test-name-pattern替代）：
`node --test podcast/tools/lib/png-rgba-decoder.test.mjs podcast/tools/check-card-source-alignment.test.mjs`

Node>=24要求由controller實際跑；作者環境若只有Node22，明示available版本與未達，不自行install全依賴。原ffmpeg/Pillow／Node24若缺件誠實保原負件，不能skip/改assert或把shims當真external oracle；controller既有Node24+真ffmpeg/Pillow後補。作者可用純builtin PNG fixture驗分類與CLI，不能helper test冒充真consumer。

原Pi13具名觀測原件在reference，包含2helper分類＋11final CLI（scope probe另計）。R3 expected：valid palette分類仍exit2/unsupported；malformed tRNS分類變exit1/invalid；F1/F2/F3兩consumer六案均拒且receipt exact；shape/rawlength/unknown/crc/pixel五controls仍拒且receipt exact。scope若結構已拒於probe，應記exit1真拒、不寫假review；若要probe必到subject且exit2才放兩synthetic fixture review、正式consumer必拒。不得把missing-review exit2當產品像素成功。

作者author/report.md/json列四pins、每問題code位置、RED/GREEN命令/versions/exits/count/skips、原13expected與未達、bounds/zipbomb實際量、legacy保留及文案差額。原commands stdout/stderr保；author四路diff必含兩new helper bodies（本seed現均已tracked）。≤192KiB不要copy大suite snapshot/coverage，RED+GREEN原件最小完整保存。原Pi原文對author diff實讀四headers已更正，此文書轉述不是產品REJECT原因，不修改作者原件。

## Done / 拒絕 / 回退

只有controller回收native READY full.diff逐path/Gitblob exact、Node24完整兩directtests、原13具名觀測真CLI回歸及必要正負oracle、同5100Pi對**同四pins**一次實作覆核PASS後，root才可授 `SOURCE_PIXEL_DECODER_ACCEPTED`。作者只交CANDIDATE_NOT_ACCEPTED，不能自授Done。sourceonly≠fullC11/native/staging/formal/EP64重開。

新真RED保留，不弱化assert、不擴paths、不自開第二task、不本機補production。Rollback只撤本票四path delta回accepted f709 source，保本票與R2 task/diff/pins/負件，不reset整樹、不回退S1及他人dirty，不洗receipt/刪鎖/重開budget。

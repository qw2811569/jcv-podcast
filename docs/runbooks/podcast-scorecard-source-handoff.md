# 週五結構化開獎來源交接

Claude 2026-10-30(Fri) 裁定採正式結構化名單。現有 `prepare-friday-release.mjs` 在卡片發行升格時產出 `ep<N>/frozen-calls.json`、`forecast-contracts.json`、`published-calls.json`；本工具只在這三份已存在且逐筆對齊後，為離開製卡機的交接封包。它不計算勝率、不從結果倒推名單、不把未證發布狀態改成已發布。

## Producer（製卡機，卡片 ZIP 完成後）

`node podcast/tools/export-scorecard-source.mjs ep<N> <本集真卡片ZIP> <新output-dir>`。輸出 `scorecard-source.json`（schema 在 `podcast/data/scorecard-source-v1.schema.json`）與 `sources/` 原 bytes。manifest 只記來源 path、bytes、SHA、安裝範圍、日期及來源 ZIP；名單唯一權威是原件 `published-calls.json`，不另投影 `calls[]`。ZIP 必須真能通過 `unzip -tq` 且含 PNG；任何 canonical 缺件、週次錯、名單順序不同、市場不明、卡 HTML 漂移都 BLOCK，目的目錄不建立。原件 `published_at` 為 null 時 `publication_state=UNPROVEN`，不補造發布證明。

## Consumer（正式 release owner，尚未執行）

正式 reveal 讀取的位置是 P3 formal data root `/home/chenkuichen/app/jcv-podcast/podcast/ep<N>/`，其中 `published-calls.json`、`frozen-calls.json`、`forecast-contracts.json`、`biaotai-scan.json` 與 `published-calls.card_source` 指的 HTML 需是 package 同一組 SHA。透過既有受控部署通道傳 package；先在目標機執行 `node podcast/tools/export-scorecard-source.mjs --verify <package-dir> /home/chenkuichen/app/jcv-podcast/podcast`。它只驗原 bytes、原件名單對齊、正式既有檔衝突並列 `to_install`，不寫目標。任何既有檔不同即停，不覆蓋；由 V3-06 release owner 在同版 manifest pin／受控窗口完成實際安裝與讀回，次序以 HTML／scan／frozen／contracts 先、published-calls 最後。正式 readback、reveal consumer 真讀與 published actual 另列驗收，不能以開發機 package 或本機 verify 代證。勝率由既有 `calls-stats.mjs` 讀 `scoring-population.json` 計算，封包不存勝率。

## EP66／EP68 邊界

2026-10-25(Sun) 的 EP66 審稿 ZIP `EP66-圖卡審稿包-v3.zip` SHA256 `eb01ac253a8256945fc49cdb36b03c4f96e8cf7b22786a29bacf098c813b68ea`，含 19 原 PNG、19 縮圖、總覽及 `card-delivery-manifest.json`；該 manifest 狀態 `REVIEW19_V3_CONTENT_AND_VISUAL_ACCEPTED_NOT_PUBLISHED`。ZIP 沒有三份 canonical JSON，不能由畫面 OCR 補成正式預測。EP66→EP68 已由 Claude app 對獎及錄音，不在本票追溯重算。

EP68 的 2026-10-30(Fri) 審稿卡已有卡④三檔 Q3/Q4 候選名單，另有〈下禮拜的排序〉五群組；兩者各自保留，不把五群組當成三檔股票。`node podcast/tools/export-ep68-review-scorecard.mjs <含 review 原件的 repo root> <ep68 review 目錄> <真卡片 ZIP> <新 output dir>` 先驗原 review JSON、卡 HTML、scan、口播稿、卡片 PNG 與 ZIP 內同名原件的 SHA，再在隔離暫存目錄轉出 `ep68/` producer 所需輸入，呼叫上面的原 producer。輸出的 `published-calls.json` 保留 `UNPUBLISHED_REVIEW_CANDIDATE`、`published_at: null`，manifest 則是 `UNPROVEN`；衍生輸入保留原件 SHA。這是審稿候選封包，`--verify` PASS 只證明封包完整與開發機目標無衝突。selected-prefix preflight 仍為 PENDING；本人確認實際發布後，EP68 入帳須走既有 `freeze-published-calls.mjs`／`verify-published-calls.mjs`，不能直接改封包宣稱已發布。正式受控安裝及 EP70 consumer 原生讀回另行驗收。

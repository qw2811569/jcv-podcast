# 週五結構化開獎來源交接

Claude 2026-10-30(Fri) 裁定採正式結構化名單。現有 `prepare-friday-release.mjs` 在卡片發行升格時產出 `ep<N>/frozen-calls.json`、`forecast-contracts.json`、`published-calls.json`；本工具只在這三份已存在且逐筆對齊後，為離開製卡機的交接封包。它不計算勝率、不從結果倒推名單、不把未證發布狀態改成已發布。

## Producer（製卡機，卡片 ZIP 完成後）

`node podcast/tools/export-scorecard-source.mjs ep<N> <本集真卡片ZIP> <新output-dir>`。輸出 `scorecard-source.json`（schema 在 `podcast/data/scorecard-source-v1.schema.json`）與 `sources/` 原 bytes。每筆 call 帶原集、預測窗、市場、代號、原預測／狀態；manifest 同時保留卡 HTML、scan、市場與來源 ZIP 的 SHA，播出日及休市基期均有完整西元年與星期。ZIP 必須真能通過 `unzip -tq` 且含 PNG；任何 canonical 缺件、週次錯、名單順序不同、市場不明、卡 HTML 漂移都 BLOCK，目的目錄不建立。原件 `published_at` 為 null 時 `publication_state=UNPROVEN`，不補造發布證明。

## Consumer（正式 release owner，尚未執行）

正式 reveal 讀取的位置是 P3 formal data root `/home/chenkuichen/app/jcv-podcast/podcast/ep<N>/`，其中 `published-calls.json`、`frozen-calls.json`、`forecast-contracts.json` 與 `published-calls.card_source` 指的 HTML 需是 package 同一組 SHA。透過既有受控部署通道傳 package；先在目標機執行 `node podcast/tools/export-scorecard-source.mjs --verify <package-dir> /home/chenkuichen/app/jcv-podcast/podcast`。它只驗原 bytes、結構化名單、正式既有檔衝突並列 `to_install`，不寫目標。任何既有檔不同即停，不覆蓋；由 V3-06 release owner 在同版 manifest pin／受控窗口完成實際安裝與讀回，次序以 HTML／frozen／contracts 先、published-calls 最後。正式 readback、reveal consumer 真讀與 published actual 另列驗收，不能以開發機 package 或本機 verify 代證。

## EP66／EP68 邊界

2026-10-25(Sun) 的 EP66 審稿 ZIP `EP66-圖卡審稿包-v3.zip` SHA256 `eb01ac253a8256945fc49cdb36b03c4f96e8cf7b22786a29bacf098c813b68ea`，含 19 原 PNG、19 縮圖、總覽及 `card-delivery-manifest.json`；該 manifest 狀態 `REVIEW19_V3_CONTENT_AND_VISUAL_ACCEPTED_NOT_PUBLISHED`。ZIP 沒有三份 canonical JSON，不能由畫面 OCR 補成正式預測。EP66→EP68 已由 Claude app 對獎及錄音，不在本票追溯重算。

EP68 新卡的「下禮拜排序」由當前製卡 owner 在原工作流凍結同 schema 名單後，才可用本 exporter 打包供 EP70；本票沒有觸碰 EP68 路線或正在出卡的目錄。若卡片、canonical 或正式交接缺件，維持 `BLOCKED_SCORECARD_SOURCE`，不輸出勝率。此版沒有正式機寫入、Drive 上傳、部署、merge 或發布。

# R12–R13：圖卡原件收件與開發機重出

既有對應物：`discover-drive-deliveries.py`／`receive-drive-drafts.py` 已負責固定 outbox 的唯讀 discovery、分頁完整性、原件保存及三稿收件。R12 在同一 discovery 中收獨立 `cards/rN`；兩種輪次、收據與完整性分開。`build-card-kit.mjs` 是 `weekly-taiwan-watch-render.mjs`／`friday-carousel-presentation.mjs` 的既有薄出口；R13 的 `render-received-cards.mjs` 沿該出口，沒有第二套卡面 DOM／CSS。

## 收件

本輪尚未在正式機啟用圖卡收件。只有 Claude 統一正式部署完成，並由首份真實圖卡收件收據驗證後，才將此候選能力標為正式生效；在此之前正式仍沿原三稿流程，本票不在正式執行新收件或改 timer。部署後的 `run-drive-receive-tick.py` 才沿同一 discovery 入口接上圖卡，不新增正式 timer。開發機離線／唯讀驗證可沿原 CLI 使用明確 output/state root：

```bash
python3 podcast/tools/discover-drive-deliveries.py --episode ep70 \
  --output-root /absolute/path/received --state-root /absolute/path/discovery-state
```

只讀固定 outbox 的 `<episode>/cards/r<N>/README.md`、`card-data.json`。不需要 delivery.json 或 PNG，圖卡 r12 與三稿 r3 可同時存在；沒有三稿也可保留圖卡。候選程式將兩份原件放 `received/<ep>/cards/r<N>/`，`receipt.json` 記 EP／輪次／folder ID／檔案 ID／SHA／bytes／實際路徑、listing、json_valid 與警告。`complete` 只證兩份原件已收且 card-data 可解析 JSON，不證 schema 可畫、數字正確或正式驗收。`originals` 保留同輪最初的身分綁定；同輪同名不同 ID 或 bytes 拒絕取代，異 bytes 另存 SHA conflict 原件。既有 receipt 存在時絕不補寫失去的原件路徑，觀測到的 bytes 只存 SHA conflict。新版本另開 rN。metadata 的 ID／name／parent／MIME 仍重核；同 ID、修改時間未變、且本機 bytes／SHA 符合原收據時直接沿用，第二輪圖卡 raw 下載零次。修改時間變動才重新讀 raw 核對；來源不揭露 metadata 變動時，不以快取宣稱獨立驗出隱藏內容漂移。

三稿 state／emitted_signatures 先於所有圖卡 I/O 持久化，圖卡 I/O kill 後重跑不重發三稿 ready_receipts。圖卡失敗放 discovery 的 `cards.warnings`／各圖卡收據，不進三稿 selection warnings；三稿完整性、latest/readable selection 與後續候選交付照原流程。圖卡下載中斷可在下一個既有 tick 補收；分頁飽和、歧義 folder、錯 parent、native Google Doc 都不冒充原件。

## 開發機重出

```bash
node podcast/tools/render-received-cards.mjs \
  --receipt /absolute/path/received/ep70/cards/r0/receipt.json \
  --out /absolute/path/card-exports/ep70-r0-attempt1
```

執行環境：repo 的 Node dependencies（含 Playwright）、可用 Chromium、Python 3 標準庫。`--out` 必須是尚不存在的目錄，不能與收件原件重疊；重跑另用新目錄。輸入需完整收據，兩份本機原件路徑、ID、bytes、SHA 都符合，card-data 集號須相同。

支援 `podcast/card-kit/card-data.schema.json` 的既有三系列。單系列直接用原 JSON；同輪多系列可交 `{"episode":"EP70","sets":[每週台股大小事原 card-data,大小事後來呢原 card-data,下週族群表態原 card-data]}`。`sets` 最多三組且系列不重複，各組維持原 schema。未知 schema、缺欄位或不支援的週三卡料會明確失敗，不從 README 猜資料或補成預設模板。

產出包括原 README/card-data bytes、各系列 HTML、逐張 1080 PNG、從同張 PNG 縮放的 240 PNG、`index.html` 總覽、portable 字型／guard／授權檔與 ZIP。出圖用既有 checker／通用視覺 QA，字型實載、頁序、裁字／溢出、顏色節奏、PNG 尺寸／空白／重複圖都過才將整批 stage 改名為輸出目錄；失敗不留下可誤認完成的輸出包，也不修改收件原件。

`batch.json` 位於 ZIP 內，記原始收據 SHA、EP／r／每份輸入 ID／SHA、renderer 完整本機 import/resource 閉包 SHA（沿既有 runtime closure analyzer）、npm package-lock SHA、字型與全批 artifacts SHA、QA。外層 `receipt.json` 另記 ZIP 本身的 SHA；避免自我雜湊，ZIP 不含外層收據或 ZIP 自己。封面基準從 `podcast/card-kit/cover-baselines.json` 選最新 verified 集數，核基準檔 SHA／series／episode。repo 目前只有 EP66 verified，EP70 日後需依實際驗收新增資料記錄，不改程式也不先冒稱驗過；index 與選中基準 SHA 同列 batch。原件同一、renderer 相同可重出候選；timestamp、browser／PNG 編碼及 ZIP metadata 不保證跨環境逐 byte 相同。模板合成例子禁止發布；機械通過不代數字雙證、人工實看、本人採用、CARDS_VERIFIED 或 IG 發布。

## 驗證與部署界線

```bash
python3 podcast/tools/discover-drive-deliveries.test.py
python3 podcast/tools/drive-receive-tick.test.py
node --test podcast/tools/render-received-cards.test.mjs podcast/tools/check-card-kit.test.mjs
python3 podcast/tools/runtime-manifest.test.py
```

測試用既有真 EP67 三稿 bytes 加合成 Drive metadata／card-kit 資料，包含三系列收件→重出→ZIP 驗 SHA；這是開發機離線整合證據，不是 native app、正式機或真實 EP 發行證明。收件改動在正式 runtime manifest 重新釘 SHA 後隨 release 交 Claude 統一部署，`prod_deploy_needed=yes`。G5 不部署、不安裝正式 timer、不寫 Drive／Notion；重出工具留開發機，沒有接入 app。

2026-11-02(Mon) 開發機沿 NativeDrive 唯讀實查固定 outbox 的 EP68/cards/r0：card-data 原 bytes 已收，但 README.md 未唯一找到，收據 incomplete，重出 CLI 正確停止 `CARD_RECEIPT_NOT_COMPLETE`。該歷史 JSON 是 `{episode, series:[{dir,slug,data_series,name,window,cover,cards}]}` 的編輯摘要，欄位不等於 card-kit 的原 schema，不能補造 built_from SHA、事件 ID、雙來源或日期窗來冒充可重出資料。寫稿端需在新輪次補交 README 與素材包原 schema；主控沿本次 method／app 既有流程接手。這份負件不改歷史、不取消 R12 已保存的 card-data，也不以合成 E2E PASS 冒稱 EP68 可重出。原件：P3 `.tmp/lanes-20261102/g5-card-intake/native-received/ep68/cards/r0/`。

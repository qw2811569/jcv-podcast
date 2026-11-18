# JP-53 週二對帳資料契約

本票沿 JP-52 的 U1 補資料入口，讓資料在週二收盤後、18:30 前備妥。本人目前不用操作；投遞交 U2，正式排程與 11/24 自然驗收交 U3。

## 原件核對

2026-11-18 只讀本機明確設定的 workspace `/home/chenkuichen/app/test`。
權威名單是該 workspace 的 `docs/podcast/tracking-universe.md`，版本 `2026-07-27.002`。
`podcast/card-format-system.md` 第 534 行明定起算價為貼文／加入日後第一個交易日開盤，重複點名採最早一次。
下表的價格取自本 repo `podcast/ep59/weekly-scorecard-2026-09-29-data.json` 的 `rows[].start_open_raw`，同列 `official_crosscheck.start_open` 相符。這份歷史原件用於查清既定基準，不代替 11/24 行情。

| code | 名稱 | 加入日 | 起算日 | 起算價 |
| --- | --- | --- | --- | --- |
| 3037 | 欣興 | 2026-05-23 | 2026-05-25 | 1020 |
| 3711 | 日月光投控 | 2026-05-23 | 2026-05-25 | 598 |
| 8046 | 南電 | 2026-05-23 | 2026-05-25 | 940 |
| 3189 | 景碩 | 2026-05-23 | 2026-05-25 | 664 |
| 3231 | 緯創 | 2026-05-25 | 2026-05-26 | 149.5 |
| 6669 | 緯穎 | 2026-05-25 | 2026-05-26 | 5600 |
| 2356 | 英業達 | 2026-05-25 | 2026-05-26 | 69 |
| 2376 | 技嘉 | 2026-05-28 | 2026-05-29 | 350.5 |
| 8086 | 宏捷科 | 2026-05-28 | 2026-05-29 | 168.5 |

九檔追蹤基準齊全。揭露帳第 155、180 行明載重新進場的成交價、張數未提供，因此累計一律標為追蹤總報酬，不稱本人實際損益，不修改帳本或補造交易。持倉、已下車依既有 effective_date 規則；真正退出母體沿權威表的 `exited_this_week`，不混入九檔分母。

## U1 施工與驗收

只改 `podcast/tools/prepare-tuesday-scorecard.mjs`、必要的 collector／runner 與對應 tests，以及本文件。沿 collector → data-only verifier → 不可覆寫資料批次的正常路徑，不呼叫 renderer、不讀 brief、不寫集目錄或 runtime。既有 `CARD_READY` 不改代表投遞。

1. 先寫 11/24 與前窗 11/10→11/17 的 fixture，重現收盤後仍被舊 18:30 門拒絕；其餘驗收同票先紅再修。
2. 封存官方端點行情，補起算價來源；獨立入口核九檔、前窗、來源與截止時間，產資料批次。
3. 實跑新測試、相關舊測試；最終 commit 後只跑一次完整 `npm run -s test:ci`，再依本票 reviewer／proof／ready 門交付。

正例逐 code 核週報酬、起算價與來源、累計、揭露標籤、除權息及 JSON／CSV 同窗；缺 brief、renderer 失敗仍可產資料。負例包含九檔不足、缺起算價、前窗不連續、行情缺件、產製中與交付後來源漂移、既有 bytes 衝突、逾時。回退只撤本票程式，不刪原件、lock 或嘗試歷史。

第一輪覆核發現前週只有手填的簡化資料，因此不能用當時的 81 項通過代證兩期驗收。修正後的正常測試先讓 11/10→11/17 經真 collector／verifier 產製，再把原 bytes 交給 11/17→11/24；兩期各逐九檔核 JSON／CSV、精確報酬、起算來源、持倉／下車與權息。fixture 含 11/10 的官方行情、11/12 現金股利及 11/20 現金／配股事件，transport 依查詢日期切窗；更早的 11/10 原件只作測試 bootstrap。

## 產物與時間窗

只允許台北週二 13:30 起、18:30 前開始並完成新批次，開始及升格前都檢查。資料日期必須是同一個週二，前窗完整且連續；不回退舊窗來冒充本期。CLI 要明給外部產物目錄，不以集目錄或 runtime 當輸出。

```sh
node podcast/tools/prepare-tuesday-scorecard.mjs --episode auto --out-dir /absolute/output/root
```

這是供 U2／U3 接線的呼叫方式，本票未對真行情執行。workspace 與既有行情憑證仍沿既有設定；不新增密鑰。

輸出為 `<out-dir>/<週二日期>/weekly-scorecard-YYYY-MM-DD-data.json` 與 `-data.csv`，同目錄保留既有五份 scan／events 資料及 `tuesday-scorecard-ready.json`。先在同一輸出根目錄的 `.pending-*` 產製及驗證，再原子升格整批目錄。失敗 pending 保留，不冒稱可投遞。輸出根的 OS 鎖只防同時施工，程式結束自動釋放，不刪鎖檔。

收據 `TUESDAY_DATA_READY` 只表示本機資料通過驗證。`delivery=not_attempted`、`render=not_required` 明示未投遞且不依賴圖片。重跑核同來源、同檔案清單與 SHA（檔案內容指紋），只讀回既有 bytes；有漂移就停，不覆寫。舊 `CARD_READY` 完全沿圖卡流程。

## JSON／CSV 欄位契約

JSON 保留 collector 的 schema v2，另加 `feed_contract.version=tuesday-scorecard-data/v1`。完整原件以 JSON 為準；CSV 必須與它一起交付，不能單送 CSV 並稱資料齊全。

| 資料 | 完整 JSON | CSV 摘要 |
| --- | --- | --- |
| 身分與時間窗 | `episode`、`universe`、`window`、`feed_contract`，九檔 code 逐項核對 | 每列有 `episode`、`week_start_date`、`end_date`、`contract_version` |
| 起算價與來源 | `rows[].start_open_raw/start_date/added_date`；`entry_basis` 註明 `tracking_first_open`、官方文件 id／欄位、權威名單 SHA、前窗原件 path／SHA | 平面欄 `start_date/start_open_raw/entry_basis_kind`；完整來源在同列 `row_json.entry_basis` |
| 週報酬／累計 | `rows[].weekly/cumulative`，保留端點、精確報酬、兩位顯示值、權息事件與總報酬口徑 | `weekly_published_return_pct/cumulative_published_return_pct` 是兩位顯示值；精確值與計算細節在 `row_json` |
| 持倉／已下車 | `rows[].discipline_marker` 依揭露帳核回；`disclosure` 留帳本摘要、更正 | `discipline_marker`，同列 `row_json` 保留該股完整欄位；整體揭露帳摘要回 JSON |
| 真正退出母體 | `exited_this_week` 完整附表及 `universe.exited_count`，依權威表已記錄數字 | 列在 `omitted_json_sections`，必須回同名 JSON 查閱，不混入九列分母 |
| 除權息檢查 | 兩窗 events、官方事件原文封存、掃描、逐事件驗證、精確現金／配股還原 | 該股 events、來源及還原細節全部保留於 `row_json`；官方原文回 JSON |
| 官方行情來源 | `official_price_documents` 封存各端點日期的 TWSE／TPEx 精確回應 bytes、URL、查詢日期、擷取時間與 SHA | `row_json` 帶官方核對與文件 id；原文回 JSON |
| 完整來源與省略欄位 | `sources`、`official_source_documents`、`official_capital_event_scan`、`feed_contract.inputs` 等 | `full_json_file` 指回同批 JSON；`omitted_json_sections` 列出未平面展開的全域區塊；`row_json` 是逐股完整物件 |

`row_json` 是用 JSON 文字放進 CSV 的一格，方便程式讀取完整逐股資料；CSV 採標準雙引號轉義。JSON 的官方原文以 gzip／base64 壓縮封存，既有 verifier 核指紋後自行重解析權息；本入口另從行情封存重讀起算開盤與兩個截止收盤，逐檔比對前窗固定起算價及前窗期末。CSV 的逐列報酬與揭露標籤再交既有 data-only verifier 核對。

資料入口不讀 research brief，不呼叫 renderer。權威名單／揭露帳、registry、前窗、資料程式與揭露見證的 SHA 均在產製前後核回；不符即拒絕升格。新行情只能證明當次官方回應與資料一致，來源真實性與 11/24 實際價格仍須正式驗收。

## 尚未證明

- 正式機自然產製與實際 timer 設定。
- 投遞進 inbox、逐檔核回與到達時間。
- 11/24 真行情與自然排程實際驗收。
- 本機 registry 目前 active 是 10/09 的週五集；沒有 11/18 或 11/25 的正式週三／前窗原件。本票使用隔離 fixture，不修改 registry，也不宣稱現有正式輸入可直接產 11/24 資料。

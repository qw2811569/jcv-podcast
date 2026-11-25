# JP-85：證交所休市表換成 2027 年版後，2026 年的日期被擋——修法（不部署）

**結論：程式已修好，證交所每年 11 月換表不會再讓當年剩下的日期全部被擋。做法是照日期的年度，去證交所官網拿那一年的休市表；官網給不出來，才用 repo 裡封存、指紋核過的 2026 年官方原件；兩邊都沒有就停，不猜日期（所以 2027 年 11 月以後，官網年度端點若剛好連不上，還是會停，除非先封存 2027 最後一版，見第 6 節）。選股週跨到隔年（例如 12/25 那集）時，兩年的官方表都要有才算。正式機還沒換，要跟 v8 之後的下一包（v9）一起上，需本人核准；上之前的週五（11/27 那集）照原計畫由本人核准放封存原件。**

開發機的 mirror（每 30 分鐘抓官方資料那支）同樣要重釘版本才會恢復，見第 4 節。

## 1. 查證：證交所有沒有能指定年度的來源

2026-11-25(Wed) 用 Moli 讀網頁、再用 Node 抓原始 bytes 核對。

| 來源 | 網址 | 能不能指定年度 | 實際回應 |
| --- | --- | --- | --- |
| OpenAPI | `https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule` | **不能**。`https://openapi.twse.com.tw/v1/swagger.json` 這個端點沒有 `parameters`；加 `?date=20260101`、`?queryYear=2026` 都照回 2027 版 | 2027 版，29 列，SHA `df6e0f8f…`，跟 mirror 11/13 起抓到的一樣 |
| 官網「歷年開休市日期」 | 頁面 `https://www.twse.com.tw/zh/trading/holiday.html` 有民國 110–116 年的年度選單，送的是 `https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json&date=YYYY0101` | **能** | `20260101` 回 115 年、27 列、`queryYear: 2026`；`20270101` 回 116 年、29 列；`20250101` 回 114 年；`20280101` 回空表（`total: 0`，還沒公布）；不帶 `date` 回 2027；參數要用 `date`，`queryYear=115` 無效 |

**兩個來源是同一份表**：拿封存的 2026 OpenAPI 原件（`7644c1a8…`）跟官網 2026 版逐列比，27 列的日期、名稱、說明完全相同（只有換行寫法 `<br>` 和 `\r\n` 不同）；2027 版 29 列也相同。官網同一年連抓兩次，bytes 一樣。

## 2. 為什麼會壞

`prepare-research-mainline-calendar.mjs` 的 `inspectBytes` 和 `research-mainline-strategy.mjs` 的 `isResearchMainlineTradingDay` 都要求「抓到的表剛好是這一年」。這個檢查本身是對的（不能拿別年的表來推），問題是只會去問 OpenAPI，而 OpenAPI 從 11/13 起只給 2027 年。所以 11/13 到 12/31 這段，2026 年的日期一律拿不到表。窗口跨年（12/28–2027-01-01）則是本來就沒做：一份日曆檔只能裝一個年度。

## 3. 修法與理由

brief 的第一順位是「有指定年度的官方來源，就照選集日期的年度去取」。有，所以用它；封存原件留作備援。

取表的順序（`podcast/tools/lib/twse-holiday-calendar.mjs`）：

1. **先問 OpenAPI**。年度對，就原樣存，跟以前一模一樣；2027 年的集就是走這條，只抓一次。
2. **OpenAPI 回的是別年**，才照需要的年度問官網年度端點，並核 `queryYear`、`date`、`title`、列數、每一列的年度。
3. **官網年度端點給不出那一年**（連不上、回網頁而不是資料、`stat` 說沒有資料、回錯年、還沒公布），才用封存原件，核 SHA、大小、年度。
4. 都沒有就擋。

刻意不放行的情況：

- **OpenAPI 連不上**：整輪停，等下個半小時再試，跟原本一樣。沒有 OpenAPI 的回答，就無從證明官方已經換年，所以不啟用備援。
- **官網回了資料、但內容看不懂**（壞掉的 JSON、欄位變了、有判斷不了的列）：擋，不拿封存的舊表蓋過去，因為那可能是官方改版。
- **封存原件只收「換年前最後一版」**：目前只有 2026。2027 年的表現在就有，但年度中途可能被官方修改，先封存反而會拿舊表當真，所以不收。

封存原件的位置與取得紀錄：

- 檔案 `podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2026.json`，3774 bytes，SHA256 `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117`。
- 來源 OpenAPI，開發機 mirror 在 2026-11-12 08:10:04 CST 抓到；原件 `/home/chenkuichen/.local/state/jcv-podcast/blocked-data-mirror/inputs/holidaySchedule-2026-11-12.json`。隔天 08:10:01 起官方就換成 2027 版。
- 同一份 bytes 早就在 repo（`podcast/ep60/research-mainline-trading-calendar-2026-10-02.json`）。紀錄寫在程式的 `ARCHIVED_TWSE_HOLIDAY_SCHEDULES`。

跨年窗口：需要的年度由「選集日＋次週 Mon–Fri」算出來。兩年時，日曆檔改成一個檔包住兩份官方原文（`schema: twse-holiday-schedule-years/v1`，每份有年度、網址、SHA、原文），解析時各自驗 SHA、年度、來源網址，年度必須相鄰，合併不改任何一列。這樣集數資料夾裡仍然只有一個日曆檔、一個 SHA，其他讀日曆的程式（週五預測窗、Q3 影子、漏發登記、結算）不用各自改。日曆檔的來源由內容格式決定（`calendar.sources`），不是看誰宣告；跨年檔裡每份宣告的網址要跟它的格式相符。IG 發布收據（`instagram-publication.mjs`）因此一起改：`trading_calendar.source` 要等於日曆檔自己的來源——OpenAPI 檔填 OpenAPI，官網年度檔填那一年的網址，跨年檔填兩個來源的陣列；填錯就擋，舊收據不受影響。不跨年的集不收兩年檔，跨年的集不收單年檔。

| 選集日 | 需要年度 | 次週窗口 | 修之前 | 修之後 |
| --- | --- | --- | --- | --- |
| 2026-11-27 | 2026 | 11/30–12/04 | 擋 | 過 |
| 2026-12-18 | 2026 | 12/21–12/24（12/25 休市） | 擋 | 過 |
| 2026-12-25 | 2026＋2027 | 12/28–12/31（2027-01-01 休市） | 擋 | 兩年都在才過 |
| 2027-01-08 | 2027 | 1/11–1/15 | 過 | 過，檔案內容跟以前一樣 |

**跟研究主線政策的差異（請本人知道）**：政策 v2／v3 的 `calendar_contract.source` 和說明檔 `research-mainline-shadow-v1.md` 寫的是「TWSE OpenAPI holidaySchedule 原始 bytes」。本票照 brief，OpenAPI 給不出那一年時改收官網同一份表的原文；程式只核日曆檔的路徑和 SHA，沒有核來源網址，所以政策檔不改也會過。政策檔在 `podcast/data` 底下，本票不准動。現行週五走 app 路線，不發研究主線的單；若日後要恢復研究主線發行，建議先由本人確認要不要把這個來源補進政策修訂。

退用封存原件時，程式回報的 `source_state` 是 `archived_original`、官網年度版是 `official_year_fetch`，不再一律寫 `official_fetch`。封存原件一旦寫成當集日曆檔就定下來，之後的時段不會再改成官網版（一集只寫一次，既有規則）；要分辨用了哪一種，看日曆檔的格式與 SHA 就知道。

開發機 mirror（`blocked-data-mirror.py`）走同一個順序，多一步把官網年度版原件存到 `inputs/holidaySchedule-<年>-by-year-<抓取日>.json`；輸出多一個 `calendar_source`，寫明用了哪個來源。

## 4. 要部署才會生效的檔案

**正式機（建議放進 v9，跟 v8 之後的下一包一起上；需本人核准）**，正式清單 `deploy/vm-runtime-manifest.json` 由 477 檔變 479 檔：

| 檔案 | 新或改 |
| --- | --- |
| `podcast/tools/prepare-research-mainline-calendar.mjs` | 改 |
| `podcast/tools/lib/research-mainline-strategy.mjs` | 改 |
| `podcast/tools/render-friday-carousel-draft.mjs` | 改（休市名稱改向解析器要，才認得新格式與跨年檔） |
| `podcast/tools/lib/instagram-publication.mjs` | 改（IG 收據的日曆來源要跟檔案內容一致） |
| `podcast/tools/lib/twse-holiday-calendar.mjs` | 新 |
| `podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2026.json` | 新 |

沒有新排程、沒有新設定、沒有資料搬移。這六檔要一起換。v8 的目標是 `800456ec`、清單 477 檔，本票不改 v8；v9 封包要把新檔清單和總數重算。

**開發機 mirror**：現在釘在 `6f468eac`，要照 `deploy/blocked-data-mirror.md` 的安裝門重釘到合併後的 commit 才會恢復。closure 多了上面兩個新檔（`deploy/prepare-blocked-data-mirror.py`；`deploy/prepare-weekly-market.py` 因為共用 helper 也一併加）。重釘會順便帶進 `6f468eac` 之後別票已改的三個檔：`blocked-data-mirror.py`、`lib/workspace_roots.py`、`jcv-podcast-blocked-data-mirror.service`。本票沒有動開發機的 unit、狀態或 Drive。

**IG 巡檢**（`deploy/install-ig-patrol.py`）也釘了 `research-mainline-strategy.mjs` 和 `instagram-publication.mjs`，不換也照舊能跑；要換時兩檔一起換。

回退：revert 本票 commit。修好之後寫下的日曆檔，舊程式只認得 OpenAPI 格式，所以回退後官網年度版或跨年檔會被舊程式擋下（`SOURCE_INVALID`），不會被讀成錯的日期；該集要改放封存原件。

## 5. 驗證

- 新測試 `podcast/tools/lib/twse-holiday-calendar.test.mjs`：官方原文（2026-11-25 實抓）做的正件與反件，含 brief 列的每一種，跨年缺一年、動過任何一份、年度或來源標錯、單年檔冒充都擋；週五正式預測窗（`validateForecastWindow`）用跨年檔重算。已加進 CI 的 G15 那步。
- `podcast/tools/dev-channel-tools.test.py`：mirror 換年後走官網年度版、封存版、都沒有就停。
- `render-friday-carousel-draft.test.mjs`：12/25 那集用跨年檔實跑出卡，認出 2027-01-01 休市；只給 2026 表就擋。`owner-ruled-card.test.mjs`：IG 收據來源填對才過，5 種填錯都擋。
- 把 14 個防呆逐一拿掉（不驗 SHA、不驗年度、缺一年也收、外推、看不懂就退封存、IG 收據不核來源等），測試每一個都變紅。
- 既有測試只改了一個數字：`dev-channel-weekly.test.py` 的 weekly-market closure 檔數 13 改 15，因為它帶的 `blocked-data-calendar.mjs` 現在需要那兩個新檔。
- 真連官方端點跑過正式機取日曆那段（暫存目錄）：2026-11-27 寫出官網 2026 版，2026-12-25 寫出兩年檔，窗口 12/28–12/31；mirror 取日曆段對 11/24、11/25、12/25、2027-01-01、2027-01-04 都答對。

## 6. 沒做、沒證明

- 沒部署、沒碰正式機；正式機那台的網路能不能連 `www.twse.com.tw/rwd/…` 沒有在那台上試。連不到會自動用封存的 2026 原件，所以 2026 剩下的集不受影響。2027 年 11 月以後沒有封存原件可退，屆時要靠官網年度端點，或在換表前把最後一版 2027 OpenAPI 原件照同樣方式封存。
- 沒有恢復開發機 mirror 的排程（要重釘版本）。11/13 到重釘之間 mirror 缺的 T86 等資料沒有補抓。
- Claude app 用的 `twse-fetch` 另有一份只含 2026 年的 `trading-calendar-2026-v1.0.1.json`，2027-01-01 起會自己擋（`CALENDAR_YEAR_MISMATCH`），要另開票換 2027 版。
- 臨時休市（颱風）不在這兩份表裡，仍由 `lib/market-closure.mjs` 處理。

## 7. 複審

Claude 唯讀複審一輪（HEAD `b1953937`，測試在它的權限下不能跑，是讀碼審查）：0 blocker、1 major、6 minor，全部修掉。major 是 IG 收據仍只認 OpenAPI 網址，而放寬後的解析器會讓「標錯來源」通過；minor 是退用封存版卻標成官方抓取、政策差異沒寫、mirror 與正式機對軟性錯誤處理不同、`calendar-profile` 讀兩年檔會輸出空表、週五卡 renderer 與預測窗缺跨年測試、文件第一段說太滿。

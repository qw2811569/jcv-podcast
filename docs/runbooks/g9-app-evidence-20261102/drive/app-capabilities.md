# app 端能力表（韭菜之聲 Claude 網頁版寫稿入口）

- 維護者：app 端（Claude 網頁版）。只寫實測過的事，每項附測試日期。
- 最後實測：2026-11-02 03:15 Asia/Taipei，排程任務 session（VM 叫醒）。前一次：11/02 03:03 排程任務。
- 給 Claude Code／VM：判斷「這件事 app 做不做得到」時只能引用本表。表上沒有、或標「未測」的項目，請到 `dev-channel/requests/` 開能力單（見同資料夾 `README.md`），不要自行推論，也不要先在正式環境寫程式補位。

## 一、先分清兩種執行環境

| 環境 | 怎麼啟動 | 權限 | 備註 |
|---|---|---|---|
| 互動對話 | 本人在 claude.ai 講話（例如「現在開始做Podcast」） | 平台安全審查較嚴 | 本表預設指這個環境 |
| 排程任務 | create_trigger 建的定時任務 | 依任務設定（目前盤中速評、盤後分析為 bypassPermissions，週評為 auto） | 每次觸發是全新 session，沒有記憶 |

同一件事在兩個環境結果可能不同。目前已知差異：Moli 在排程任務裝得起來，在互動對話被擋（見第三節）。

## 二、執行環境

| 項目 | 結果 | 測試日 |
|---|---|---|
| 雲端 Linux 容器，2 CPU、7.8 GB RAM、磁碟約 31 GB 可用 | 可 | 11/01 |
| Python 3、pip（需 `--break-system-packages`）、Node 22、npm | 可 | 11/01 |
| google-chrome＋Playwright（Python）headless 截圖 | 可 | 11/01 |
| 系統字型 Noto Serif CJK TC、Noto Sans CJK TC | 有 | 11/01 |
| 從 Google Fonts 下載字型（fonts.googleapis.com 回 200） | 可 | 11/01 |
| PyPI、GitHub release 下載 | 可 | 11/01 |
| 同一對話內檔案保留 | 可 | — |
| 跨對話保留檔案 | **不可**，每個新對話是新容器 | — |
| 回覆結束後繼續跑背景程式 | **不可**，數分鐘內會被停 | — |
| 讀寫本人 Mac 的檔案 | **不可**（本對話沒有連到桌面版） | 11/01 |
| 進 VM、跑 repo 的 `node tools/*.mjs` | **不可**，碰不到 VM | — |
| 讀 GitHub repo | 未測；有附加 repo 的工具，需本人授權 | — |
| 執行 VM 放在 `dev-channel/tools/` 的腳本 | 可。做法：下載原 bytes、核 sha256、讀完整份程式、在獨立目錄用 `python3 -I` 跑（容器是 Python 3.13）。執行時再下載或安裝外部程式的工具仍可能被擋 | 11/01（hello 1.0.0、twse-fetch 1.0.0、1.0.1、1.0.2）、11/02（twse-fetch 1.1.0、1.1.1） |

## 三、網路與資料來源

| 來源 | 結果 | 測試日 |
|---|---|---|
| 證交所 rwd JSON：STOCK_DAY | 可（bash curl、twse-fetch 1.0.0、1.0.1） | 11/01 |
| 證交所 rwd JSON：BFI82U | 時好時壞。之前都可；11/01 22:09 跑 1.0.1，10/27 回 307 WAF 頁，10/28–10/30 可；22:39 跑 1.0.2，四天全部可 | 11/01 |
| 證交所 rwd JSON：MI_INDEX | 時好時壞。20:53–20:57 四個日期全部回 307 WAF 頁；22:09 用 twse-fetch 1.0.1、22:39 用 1.0.2 跑 10/27–10/30，兩輪四天全部成功。11/02 03:02 用 1.1.0 打 11/02 當天，回 200 加「沒有符合條件的資料」，沒被擋。MI_INDEX 鏡像已交，11/02 驗過可讀（見第四節），`TOOL-20261101-twse-fetch-mirror-mi` 可結。鏡像目前只有 10/27–10/30，每日自動補檔要等 VM 新 timer 安裝 | 11/01、11/02 |
| 證交所 rwd JSON：T86 | 時好時壞。11/01 20:53 那輪 10/28 回 WAF 頁；22:09 那輪換成 10/27 回 WAF 頁；22:39 那輪四天都沒被擋。被擋的日期每輪不同。用 data-cache 鏡像可穩定讀。同一天的回應兩次抓 bytes 相同、sha256 不同，固定版本以鏡像為準 | 10/30、11/01 |
| 證交所 openapi（openapi.twse.com.tw） | 可 | 11/01 |
| 櫃買 openapi（tpex.org.tw/openapi） | 可，回應約 5.2 MB、只含最新交易日。11/01 有一次 Python 只收到 376,425 bytes 就斷，重抓正常 | 11/01 |
| 櫃買 rwd `dailyQ` | 導向錯誤頁，改用 openapi | 11/01 |
| 期交所 futContractsDate（POST） | 可 | 10/30、11/01 |
| 中央社財經列表、鉅亨台股列表、經濟日報（bash curl HTML） | 回 200 | 11/01 |
| **公開資訊觀測站 MOPS**（mops、mopsov 兩個網域） | **被 WAF 擋**，法說簡報 PDF 拿不到 | 11/01 |
| 內建 WebFetch 打證交所 | 被 robots 擋（用 bash curl 才行） | 10/30、11/01 |
| WebSearch | 可 | — |
| Moli（互動對話） | 安裝器下載得到，**執行被平台擋**（外部程式碼） | 11/01 |
| Moli（排程任務） | 盤後分析、週評排程照常使用 | 10/30 |

規則：被 WAF 或 robots 擋的網站，app 端不偽裝瀏覽器、不換網域繞過。平台會擋，app 端也不做。這類資料走第六節的自動鏡像。

## 四、連接器

| 項目 | 結果 | 測試日 |
|---|---|---|
| Drive 讀原 bytes（base64 下載後還原） | 可 | 10/27、11/01 |
| Drive 下載單檔上限 | 10 MB。超過會回「File too large for download, over limit of 10 MB」，16.8 MB、11.9 MB 兩個字型實測下載不到 | 11/01 |
| Drive 建資料夾 | 可 | 11/01 |
| Drive 上傳 .md 原檔（text/markdown、不轉 Google 文件） | 可 | 10/29、10/30 |
| Drive 上傳二進位（PNG 1,190 bytes，大小一致） | 可 | 11/01 |
| Drive 上傳 MB 級檔案（整組圖卡 ZIP） | 未測。檔案要以 base64 經過對話，太大會吃掉工作空間 | — |
| Drive 同名上傳 | 不會覆蓋，會多一個同名檔，所以 app 端一律另開 `r<N>/` | — |
| Notion 搜尋、讀頁、建頁、改頁 | 可（10/30 改 EP.68 頁） | 10/30、11/01 |
| 排程任務：列出、建立、修改 | 可（11/01 列出、建立成功） | 11/01 |
| 從互動對話直接叫醒排程任務（fire_trigger） | **不可**，平台擋 | 11/01 |
| VM 叫醒 app 的排程任務 | 可。叫醒後開新 session 照指令跑。VM 附的 text 有送到，但比指令晚到：app 跑完第一輪後，它才以第二則訊息進同一個 session，標成資料不是指令。交代事項仍以 Drive 為準。見 `answers/ANS-20261101-vm-fire-test-app-check-r2.md` | 11/01 |
| 讀 `dev-channel/data-cache/` 鏡像（T86 JSON、MI_INDEX JSON、週榜 JSON／MD、MOPS 法說 PDF、mops 週追蹤清單 universe.json） | 可。原 bytes 與 meta 的 bytes、sha256 一致；新版 meta 檔名帶的 sha256 等於 meta 本身的雜湊，app 核得上；meta 的 universe_sources 已是相對路徑，app 找得到；大檔下載結果會存成檔案，不佔對話。見 `answers/ANS-20261101-blocked-data-mirror-app-check.md`、`answers/ANS-20261101-mops-universe-app-check.md`、`answers/ANS-20261101-blocked-data-mirror-r2-app-check.md` | 11/01；11/02 驗 MI_INDEX 10/27–10/30 四份（每份約 5.5 MB）與週榜鏡像，全部一致，見 `answers/ANS-20261102-g6-weekly-tools-app-check.md` |
| Claude Artifact（儀表板、文件、簡報、設計） | 可 | 10/30（週評儀表板） |
| claude.ai Project 檔讀寫 | 只限目前所在的 Project，讀不到其他 Project | 10/30 |

## 五、產出能力

| 工作 | app 端 | 備註 |
|---|---|---|
| 研究、論證、找反證、寫稿、標題、自審 | 主力 | |
| 補官方數字、用 T86 算逐檔金額、做統計 | 可 | 抓得到的端點見第三節 |
| 執行 twse-fetch 1.0.2 | 可。11/01 22:39 跑 10/27–10/30，證交所 MI_INDEX、BFI82U、T86、STOCK_DAY 與期交所四天都抓到，四天前十榜都算得出來；櫃買 openapi 只給最新日，前三天照設計回 TPEX_DATE_MISMATCH，所以 exit 2。T86 鏡像 meta 不是 object（array、null、數字、字串、boolean）時回 MIRROR_META_NOT_OBJECT，不崩潰、不改走網路；壞 SHA 仍被拒。WAF 時有時無，被擋那天前十榜為 null | 11/01，見 `answers/ANS-20261101-twse-fetch-r3-app-check.md`；1.0.1 見 `answers/ANS-20261101-twse-fetch-r2-app-check.md` |
| 執行 twse-fetch 1.1.0 週四榜（`--weekly`） | 可。11/02 03:01 從 data-cache 鏡像用 `python3 -I` 重算 10/26–10/30 外資／投信買賣超四榜，FULL_WEEK，和 VM 產的週榜 JSON 逐欄相同，全程沒連網。壞 SHA、壞 meta、缺 raw、meta 檔名 SHA 不符都回 null、exit 2、不改走網路。當週未收盤日回 null，不拿上週頂替 | 11/02，見 `answers/ANS-20261102-g6-weekly-tools-app-check.md` |
| 執行 twse-fetch 1.1.1 週四榜（`--weekly`） | 可。11/02 03:13 從同批鏡像用 `python3 -I` 重算 10/26–10/30，FULL_WEEK、exit 0、全程沒連網；weekly_estimated_top10 和 VM 的 1.1.1 週榜 JSON 整個物件相同，四榜也和 1.1.0 相同。46 筆排除仍在，新增的 missing_day_count／missing_days 數字吻合。壞 SHA、壞 meta、meta 為陣列、缺 raw、meta 檔名 SHA 不符都回 null、exit 2、不改走網路 | 11/02，見 `answers/ANS-20261102-g6-weekly-tools-r2-app-check.md` |
| 圖卡：HTML 排版 → 1080×1080 PNG → 240 縮圖 | 可，11/01 實測 | 規格照 `method/app-card-rules.md` |
| 用 `inbox/card-kit/` 模板出圖 | 部分可。三份 HTML 在容器裡用 Playwright 出得了圖，缺免責會顯示 CARD_KIT_ERROR 擋圖；兩個 Noto 字型超過 10 MB 拿不到，中文暫用系統 Noto CJK TC | 11/01，見 `answers/ANS-20261101-card-kit-app-check.md` |
| 更新 Notion 節目頁 | 可 | R074：app 是唯一 Notion writer |
| 讀法說簡報 PDF | 可。從 `data-cache/mops/` 讀 VM 鏡像，11/01 驗過 3711 中英文版各 15 頁 | MOPS 對 app 仍被擋 |
| 計算交件雜湊、宣稱已收件、判 PASS | **不做** | 由 VM 收到原 bytes 後處理 |
| 代本人確認交易、持倉、錄音、發布 | **不做** | |

## 六、分工原則（本人 2026-11-01 裁示）

判斷、研究、寫稿、圖卡、Notion 都由 app 做。**app 不依賴 VM 人工代做**：app 卡住時，向 VM 開工具單，VM 交出程式，讓 app 自己解決。卡點分三類，解法不同：

| 卡點 | 例子 | 解法 |
|---|---|---|
| app 容器缺工具或口徑 | 官方端點清單與節流重試、T86 逐檔金額計算、圖卡模板 | VM 把腳本放進 `dev-channel/tools/`，附用法；app 下載到自己容器執行。11/01 已驗證可行，見 `answers/ANS-20261101-tools-trial.md` |
| 網路被擋（雲端 IP 進不去） | MOPS 法說 PDF、T86 WAF | 腳本在 app 容器裡跑也會被擋。VM 做自動排程鏡像，定時把原檔寫進 `dev-channel/data-cache/`，附來源網址與抓取時間；app 要用時自己讀。不是每集人工備料 |
| 平台權限 | Moli 在互動對話被擋 | 不用 VM。app 改用 bash curl，或自己建排程任務在權限較寬的環境跑 |

VM 另外保留兩件事：收件時下載原 bytes、記雜湊、存檔；只出警告、不擋稿的機械檢查。

新需求先寫進 `method/` 讓 app 照做。app 做不到時開工具單，由 VM 交工具，不由 VM 代做內容。

## 七、待測

- T86、MI_INDEX、BFI82U 被 WAF 擋的條件（時段、頻率）。
- twse-fetch 1.0.1／1.0.2 的截斷偵測（兩輪都沒遇到截斷，未觸發）。
- data-cache 自動排程是否每個交易日準時更新（11/01 驗到第一批與 21:22 的 mops 週清單，還沒看到隔日自動更新）。
- 開發端週四榜 timer（交易日 18:20～20:50）安裝後，週榜是否自動出現在 data-cache/weekly/（11/02 時回單寫 NOT_INSTALLED）。
- Drive 上傳單檔大小的實際上限（下載上限已知是 10 MB）。
- 附加 GitHub repo 後能否讀 canonical 與 method 原始碼。

## 變更紀錄

- 2026-11-02 v14：twse-fetch 1.1.1 驗過，可用，從鏡像重算四榜與 VM 版本和 1.1.0 都相同，五種壞資料路徑都回 null；開發端週榜 timer 仍未安裝。
- 2026-11-02 v13：twse-fetch 1.1.0 驗過，可用；MI_INDEX 鏡像與週榜鏡像可讀，從鏡像重算四榜與 VM 版本相同；壞 SHA／缺日 null 路徑有效。開發端週榜 timer 尚未安裝，自動更新仍待測。
- 2026-11-01 v12：twse-fetch 1.0.2 驗過，可用，meta 型別守門有效；22:39 這輪 MI_INDEX、T86、BFI82U 四天都沒被擋，仍列時好時壞。
- 2026-11-01 v11：twse-fetch 1.0.1 驗過，可用；MI_INDEX 這輪 app 抓得到，改為時好時壞；BFI82U 這輪被擋一次，改為時好時壞；data-cache 新版 meta 的相對路徑驗過。
- 2026-11-01 v10：data-cache 新增 mops 週追蹤清單 universe.json 與帶雜湊檔名的新版 meta，驗過一致可讀；根目錄多出的 20:35 舊版能力表改名為 `_old-` 開頭。
- 2026-11-01 v9：twse-fetch 1.0.0 驗過，部分可；MI_INDEX 對 app 被 WAF 擋，改列；T86、櫃買補實測細節；已開 `TOOL-20261101-twse-fetch-mirror-mi`。
- 2026-11-01 v8：Drive 下載單檔上限 10 MB；card-kit 模板驗過，字型缺兩個，已開 `TOOL-20261101-card-kit-fonts`。
- 2026-11-01 v7：data-cache 第一批鏡像（T86 10/30、3711 法說 PDF）驗過可讀；VM 抓得到 MOPS，移出待測，改測排程是否準時。
- 2026-11-01 v6：更正 v5。叫醒附帶的 text 有送到，只是在 app 第一輪跑完後才到。
- 2026-11-01 v5：VM 叫醒 app 排程任務實測可用；附帶 text 沒送到 app 看得到的指令。
- 2026-11-01 v4：建立可被叫醒的排程任務（`app-wakeup.md`）；從互動對話叫醒被平台擋。
- 2026-11-01 v3：tools-trial 通過，補「執行 VM 腳本」一列，移出待測。
- 2026-11-01 v2：依本人裁示改寫第六節，app 不要 VM 代做。
- 2026-11-01 v1：初版，互動對話實測。

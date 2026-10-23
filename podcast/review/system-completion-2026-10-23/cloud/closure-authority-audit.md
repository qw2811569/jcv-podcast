# C02b：10/23 臨時休市來源與接線審查

完成時間：2026-10-23（Asia/Taipei）。本票只做公開原件研究與 readonly source review；未執行 producer、行情 API、formal、部署或日曆改寫。C02a 維持 partial；本文件不是正式日曆已修好的驗收。

## 結論與原件

已找到 **TWSE、TPEx 各自的當次官方原件**，明確適用 **2026-10-23 全日休市**。10/26 年度休假是另一日期，不能移用為 10/23 的理由；年度表缺 10/23 也不是當天開市的證據。

| 發布者／範圍 | 可讀原頁 | 原生 body | 發布日期 |
|---|---|---|---|
| TWSE／集中交易市場 | [當次公告](https://www.twse.com.tw/zh/about/news/news/content.html?8a8216d6a0fa351b01a1638507a10203) | [原 PDF](https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf) | 115/10/22；detail metadata 為 202610222010 |
| TPEx／櫃買有價證券與衍生性金融商品市場 | [當次公告](https://www.tpex.org.tw/zh-tw/about/company/press/detail.html?23117) | [官方 detail JSON](https://www.tpex.org.tw/www/zh-tw/news/detail?id=23117) | 115/10/22 |

TWSE PDF 明載 115/10/23 集中市場全日休市，應屆交割款券順延。TPEx 本文明載薔琵颱風、10/23（週五）停止交易一日，涵蓋上櫃及興櫃股票等公告列舉商品，給付結算款券順延。TPEx 公告的衍生性金融商品不能換稱 TAIFEX 公告；本次雙市場是 TWSE＋TPEx。

[CNA 原文](https://www.cna.com.tw/news/afe/202610220388.aspx)已實讀，20:39 報導兩交易所當日表示休市及交割順延，沒有當次交易所原頁 hyperlink／發文字號。它及土地銀行公告可支援內容敘述，**沒有拿來冒充 TWSE holidaySchedule raw**。

最終封存重抓時間為 2026-10-23T05:12:45Z，三份原件 HTTP 200 且與首次取回的 hash 一致：

| 原件 | bytes | SHA-256 |
|---|---:|---|
| TWSE PDF | 113085 | `07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f` |
| TWSE detail JSON | 391 | `0ee4c564cac1659a6255e287e20d58bbaa780436bbd7af7e97615b8ca0668fb9` |
| TPEx detail JSON | 703 | `5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220` |
| TWSE PDF 原生文字 UTF-8 | 見 JSON | `7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7` |

同名 JSON 的 `originals[].raw_base64` 保留完整 raw；`twse_pdf_extraction.text` 保留機械抽取文字。以 TPEx 官方頁載入的 PDF.js 對**同一份已核 hash 的 TWSE PDF bytes**直接讀取內嵌文字，共一頁，沒有 OCR／人工重打。`text_sha256` 對該原始 UTF-8 字串計算，不能先整理空白再沿用 hash。為遵守本票兩檔 ownership，raw PDF 嵌入 JSON，未額外建立 PDF 檔。

## Discover 範圍

有方向搜尋上限兩輪，已用完：第一輪為 TWSE／TPEx 官方網域＋「薔琵／10月23」；第二輪加入「115年10月23日／115/10/23／2026／全日休市」日期詞。搜尋沒有直接命中當次公告；這不代表公告不存在。後續只沿官方導覽、form、script 與 API 回傳的實際 ID 取原件，沒有猜 URL ID，也沒有第三輪搜尋。

1. TWSE 官網 → `/zh/about/news/news/list.html` → form `data-api=/news/newsList`；官方 JS 指示 `/rwd/zh` prefix。
2. 官方 `newsList` 回傳標題與真 `zhId=8a8216d6a0fa351b01a1638507a10203` → 官方 `content.html?<zhId>` 模板。雖帶 10/22–10/23 query，列表實回 677 列，不能把它稱作精確兩日全集。
3. detail 頁 form＋`web-news.js` 給 `/news/newsDetail?id=…`、PDF `/staticFiles` prefix；detail 回傳精確 PDF path，才取 PDF。
4. TPEx 官網 → `/zh-tw/about/company/press/list.html` → `news/list`；官方 JS 的 `API_PATTERN=/www/{LANG}/{ACTION}`。
5. 官方列表按日期與「休市」回傳一列、真 `id=23117` → `detail.html?23117` → 該頁 `news/detail`／bare-query-to-id 契約 → 官方 detail JSON。`filePath` 為空，本文 JSON 就是本次 body，沒有虛構 PDF。

JSON 留存列表 API URL／hash／抓取時間與 discovery 證據。瀏覽工具讀 TPEx 曾遇 403，公開 urllib／native browser 取回 200；沒有因此降級為新聞轉述。這些是公告 API，未呼叫行情 API。腳本只記必要路由／hash，未複製無關 key 或追蹤碼。

## C02a 兩檔 readonly 作者復核

本次 fresh source HEAD 是 `67f95b2ab7f4fff30b12a3a1e7ad0ee08b64b76e`；共用工作樹可能持續有他人 commit。以下兩檔 bytes 與先前 `integration-source-manifest.json` 完全相符；本次只讀，未重跑 producer／未改碼。這是作者 source 復核，**不能代替 Pi 獨立審查**。

| integration tree 相對檔 | SHA-256／bytes |
|---|---|
| `podcast/tools/prepare-research-mainline-calendar.mjs` | `1a0432b845a4f6f8df68f6c975115dffc5c613d5cdcb6b526602c572df8af25f`／19142 |
| `podcast/tools/prepare-research-mainline-calendar.test.mjs` | `43fbb13a7b0312101420920ed9259a5eb1240d13dea4d454ba2edb6309923ff1`／11223 |

相對真 Cloud 基底 `ee1f967dab3a0c369d6616fac52178a30d437eaf`，原 prepare 是 8503 bytes、SHA `fc9d9da93b7f9f3ec119df8f11fe29a07ed62957e9962d4f2b1f7a441f89a0e5`，L73–75 見既有年度表就回 READY。C02a 新增的實際行為及限制如下：

- L175–184 先驗 JS `sourceControl`；外部公告只回 `SOURCE_CONFLICT_UNSUPPORTED`，缺檔也不能繞過。它**沒有**驗證公告發布者、正文與雙市場一致性，因為該型別只允許拒絕，不能拿這個 shape 當已驗 witness。
- L186–237 的 refresh 只可從原定 TWSE annual source 重抓。L196、209、227 檢查可列舉 state／brief／receipt；已存在、無法 parse、未知 shape 均拒絕。原兩個 RED 與一次修正仍保留，不撤銷拒收歷史。
- L191 **未傳控制仍直接 READY**；L278–284 真 CLI 仍只接受 `--check/--write`，呼叫函式時沒有 `sourceControl`。`podcast-mainline-preflight-trigger.sh:11` 真 producer 也只傳 `--write`。所以原生排程沒有臨時公告輸入通道，來源不可達案例的安全證明只涵蓋具名 JS refresh。
- L219–231 以 history hardlink、temp、同步複驗再 rename；**不是**跨 process 原子「檢查未消費＋寫入＋consumer pin」。最後複驗與 rename 之間仍有另一程序 pin 的窗口，亦無與 brief/mainline/post-close 同一交易鎖。
- `prepare-research-mainline-calendar.test.mjs:48–51` 的新休市 row 是測試合成 annual response，只證明 injected fetch 回傳時的行為；不是 10/23 官方 annual 表已更新。先前 12/12 與 legacy producer filtered 1/1 是對這兩 SHA 的 fixture receipts；本票沒有新 native production 證明。

`C02-controller-correction.json`、`C02-legacy-producer-regression.json`、原 full diff／RED／correction diff 仍是原票證據。本票不改其結果、不再加實作輪次。

## 真 consumer 與 runtime 邊界

本輪 codebase-memory coverage 已查：`podcast/tools` 在現有圖譜 excluded（舊圖代次），因此以限縮 exact source／`rg` 正向追蹤補足；沒有用空圖譜聲稱不存在。

| 路徑／exact source | 現有契約與缺口 |
|---|---|
| `lib/research-mainline-strategy.mjs:24,33,240,294,554` | v2/v3 exact policy 固定 TWSE annual URL；parser 只收非空原生 annual array、精確四欄、ROC 日期／weekday／單年度，raw SHA 與 factory identity。未列的平日預設交易日；不能把 PDF／TPEx JSON 塞進該 array 或覆寫 v3 policy。 |
| `lib/research-mainline-job.mjs:207,234,254,628,935` | 只讀當集原 calendar，window 與 window_key 綁 raw SHA；有 per-episode job lock 及 settlement lock，但未與 prepare／brief 共用日曆 generation 鎖。 |
| `lib/market-closure.mjs:6–13` | 獨立 static map 只有 9/25、9/28、10/9；沒有 10/23，也沒有讀 C02a 的 JS control。 |
| `collect-market-pack.mjs:70,642–655,690–709` | 先用 static closure 過濾 sessions；成功日必須成對有 twse／tpex，產 `as_of`、`session_dates`、rows、source_evidence；collector 的 PENDING 不是 checker PASS。 |
| `lib/editorial-intake.mjs:445`；`check-editorial-intake.mjs:523–576` | 以 closure 的 `last_complete_session` 作 cutoff；檢查前後 as_of 同最後完整日、pack 不含 air_date。沒有 witness-aware 10/23 分支。 |
| `post-close-trigger.sh:37–52,326–367,803–860` | 有自己的原生 OS producer.lock，並保護已交付 witness bytes；Friday 提早流程只讀 static closure。不是 mainline/prepare 的共用鎖。 |
| `run-slot.mjs:664–672`；`prepare-reveal-inputs.mjs:40`；`check-research-mainline-strategy.mjs:426` | scanner／reveal window 仍依 static closure。不能只修年度 calendar 就簽錄音 consumer 已接。 |
| `build-cowork-brief.mjs:2211–2248`；`run-cowork-handoff.mjs:203–211`；`check-post-close-witness.mjs:15` | brief 有已消費 source-freeze pin；handoff 讀 post-close witness。現有 witness 是 operation receipt，不能只因 status READY 充當新雙市場來源證明。 |
| `lib/production-lock.mjs:38` | 另一把 `.production-tick.lock`，目前不是所有以上 writer 的一致 calendar transaction。不能盲目套巢狀鎖造成死鎖。 |

`rg` 在 `podcast/tools` 沒有找到 `lastEffectiveDate`／`last_effective_date` 欄位。下票須把此需求明確落在現有 `as_of`、`session_dates`、雙市場 rows、source_evidence 與 closure `last_complete_session` 的受控契約；只新增同名 JSON 欄位不算接線。

formal 狀態只引用父線 `ep66-production-preflight.md`／`episode-state-audit.md/json` 與 `ep66-source-readback.json`，本線沒有再次遠端讀／寫 formal：EP66 active/fri；10/22 provisional pack baseline=10/16，10/19–22 有雙市場 rows；annual 27 列 SHA `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117` 未含 10/23。原料 readback 存在不等於 pack gate 已 PASS；10/22 是否最後完整日仍須真 consumer/checker 重播，不得由新聞倒算或製造 10/23 零行情。

## 安全接線設計（尚未實作）

1. 保留 annual raw 與所有已 consumed／issued calendar 的 path、bytes、SHA、帳本原件；發布者 PDF 和 TPEx JSON 都各自保留 raw，typed witness 記 issuer、market、applicable date、full-day、發布／抓取時間、URL、原 ID、raw SHA 及抽取 text SHA。只接受這兩種明列來源型別，不把銀行/CNA/owner 話語轉成 exchange raw。
2. 建立 append-only、content-addressed 的 **新 source bundle version**，綁 `annual_sha256`、兩市場 witness refs、previous bundle/generation；不把公告手抄成 annual row，不覆寫已發行政策或原 calendar。舊 v2/v3 reads 維持原版。若 exact source contract 不容新 bundle，回具名 `CONTRACT_AUTHORITY_REQUIRED`；由 root 走既有受審 authority／lineage 提供前向來源契約，Cloud 不得自簽或偷改 v3。
3. 當次公告明確覆蓋 10/23 且兩市場一致才形成閉市 witness。來源不可達、hash/媒體型別/發行者錯、文字不可抽、只一市場、日期／全日範圍矛盾均拒絕；年度未列當次臨時休市不壓過已驗例外。10/26 保持自身證據與日期。
4. `lastEffectiveDate` 由同一輸入窗中最後一個具雙市場及所需資料完整度的 session 決定，沿現有 pack/checker 契約驗證；EP66 候選應是 10/22，但新聞不是行情完整性的證明。前後 cutoff、scanner、postclose、brief、reveal 必須綁同 bundle generation／raw refs，不能只在 helper 回一個字串。
5. source preparation、brief pin、mainline consume/issue 與 post-close writer 的共用 fencing 必須有明列鎖順序及持有者協定；在同一受保護邊界 fresh 驗 registry／calendar bundle generation／consumer pins，再 append/pin。已 consumed/issued 拒絕替換，不能清 state、重設 budget、刪鎖或補發。崩潰要保留 durable intent 供拒絕／受控 recovery；同步 check 後 rename 不能稱 CAS 完成。

## 唯一下一張封閉工單：C02b-CLI-closure-witness

**目的：**把已找到的官方 exception 原件轉為受控新輸入，接實際 CLI、雙市場最後完整日與跨程序消費邊界；不重作 C02a、不改選股語意。

**Owner／派工：**root 的 Codex controller 統一 integration／authority；一條真 Codex Cloud 實作（1 次實作＋至多 1 次針對修正），Pi 用既有 launcher 做獨立反證，Claude 做來源與 consumer 負例獨立 review。作者不得替自己簽獨立。各方都不是唯一工作者，不 revert 他人改動。root 派送時 fresh 核 branch/SHA，帶兩 audit 檔與 exact EP66 raw readback；不要再假設 `ee1f967` 已含 C02a 或改完的 EP66 input。

**前置依賴：**root 決定並提供合法、前向的新來源契約 authority。若既有 exact v3 lineage 不能容納新來源，本票可以完成安全 witness／CLI 解析及精確拒絕，但須回 `CONTRACT_AUTHORITY_REQUIRED`，整包維持未完成，不能為可用而放寬來源或創作 authority。

**Owned scope（同一票分階段，以下是上限；只改確實需要者）：**

- 來源／CLI：`podcast/tools/prepare-research-mainline-calendar.mjs`、其 `.test.mjs`；新增獨立 `podcast/tools/lib/closure-witness.mjs`、`.test.mjs`（名稱為工單指定的新 helper）；`podcast/tools/podcast-mainline-preflight-trigger.sh` 及現有入口測試。CLI 必須明確收 bounded regular-file manifest＋expected SHA；未知旗標／path escape／symlink／hash drift 拒絕，不能只給 JS option 或任意 force flag。
- mainline 前向 read／pin：`podcast/tools/lib/research-mainline-strategy.mjs`、`podcast/tools/research-mainline-strategy.test.mjs`、`podcast/tools/lib/research-mainline-job.mjs`、`podcast/tools/run-research-mainline-job.test.mjs`、`podcast/tools/check-research-mainline-strategy.mjs`、`podcast/tools/prepare-reveal-inputs.mjs`／`.test.mjs`。原 v2/v3 raw replay 不變；不要改正式政策 JSON 或已發行／結算原件。
- 同窗雙市場錄音路徑：`podcast/tools/lib/market-closure.mjs`（可新增直接測試）、`podcast/tools/collect-market-pack.mjs`（可新增直接測試）、`podcast/tools/check-market-pack.mjs`（僅來源／日期驗證及直接測試）、`podcast/tools/collect-editorial-intake.mjs`／`.test.mjs`、`podcast/tools/lib/editorial-intake.mjs`／`.test.mjs`、`podcast/tools/check-editorial-intake.mjs`／`.test.mjs`、`podcast/tools/run-slot.mjs`／`.test.mjs`、`podcast/tools/post-close-trigger.sh`／`.test.mjs`、`podcast/tools/post-close-producer-lock.test.mjs`。
- 消費／鎖邊界：`podcast/tools/build-cowork-brief.mjs`／`.test.mjs`、`podcast/tools/run-cowork-handoff.mjs`／`.test.mjs`、`podcast/tools/check-post-close-witness.mjs`／`.test.mjs`、`podcast/tools/lib/production-lock.mjs`／`.test.mjs`。如需共用小型 calendar generation lock helper，可在同一 `closure-witness` helper 內；不能建新平台或另一條 production orchestration。
- 相容性只讀必查：`podcast/tools/podcast-biaotai-preview.mjs`、`podcast/tools/resolve-market-baseline.mjs`、`podcast/tools/run-podcast-release-job.mjs`、`podcast/tools/lib/hybrid-quadrant-selection.mjs`、`podcast/tools/lib/wednesday-market-projection.mjs`。若改 shared closure API 會破壞它們，先保留 backward-compatible 預設並回精確缺口；不可偷偷擴 owner。既有 scheduled endpoint 也須真正傳新 manifest，不得以手動 helper 通過代替。

**排除：**deadline/O1、news/O2、cost/C09、C08、root R069／原料／計畫檔、P1/P2、Notion、已錄／已發布 EP65、正式 calendar／ledger/state。source-only 驗證不提早啟 model；原 16:30、22:00、23:59 與每稿修訂／budget／nonce 保護不動。正式操作另由 root 在來源與驗收俱備時處理。

**必做行為正反例（不可只 schema）：**

1. 真 raw PDF＋TPEx JSON fixture經真 CLI → typed witness → producer/checker／brief 使用同 SHA/generation；annual 缺 10/23 但兩市場公告明確時可形成 exception；10/26 不被誤改。
2. 錯 issuer/URL/hash、HTML 假 PDF、不可達、抽取失敗、只有一市場、不同日期／半日或開市反證一律拒絕；拒絕前零 model、零 calendar/brief/index 寫入。
3. consumed/issued 舊 SHA、空 stages／壞 state／未知 receipt／舊 freeze 一律不證明未消費；原 bytes、inode、SHA 與帳本 readback 不變。不能靠刪原件或新預算變綠。
4. 真 fixture pack 必須同窗含 twse＋tpex 的 10/22 rows、raw receipts 與必要完整度；單市場、不同 as_of、漏日、PENDING/FAIL、憑空 10/23 row／zero quote 均拒絕。驗 preclose→postclose 同 10/22、scanner cutoff、brief 與 reveal 的實際 consumer，不能只測 helper 日期。
5. 用兩個獨立 OS process／barrier，覆蓋檢查後、append前、pin前與 issue前另一程序消費／改 generation；第二方必停在任何模型或受保護 mutation 前。busy 不偷鎖，kill/crash 不假 READY，恢復不重花 budget；沿既有 OS lock與 job/settlement 鎖明列順序，不能以單 process spy 代替。
6. 重跑相同 manifest/bundle 完全 no-op；changed manifest／過期 run/nonce／已 consumed generation 拒絕；舊 v2/v3 fixture replay、非休市普通 Friday、歷史 Wednesday/default static closure不回歸。

**Done／拒收／回收：**交真 task ID/URL、fresh baseline、完整 diff/status、每個 owned source hash、上述真 CLI／consumer／跨 process 測試 stdout/exit。純 fixture 綠只簽 fixture；Pi／Claude 獨立反證後才由 root 決定下一級驗收。本票不啟正式 API/producer/部署、不 merge/push；任何 authority 或 consumer 依賴缺失須以明確 RED＋剩餘 exact path 結束，不把 C02a partial 升格，也不自動再派第二張或加修正輪次。回滾只撤該票 owned diff；已建立的新 source bundle 留存，不刪歷史、pin、發行或研究預算。

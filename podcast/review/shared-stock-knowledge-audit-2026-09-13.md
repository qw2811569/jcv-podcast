# 選股知識共用稽核：持倉看板、Podcast、產業地圖

查核：2026-09-13(Sun)。範圍：當前本機程式、既有 EP53／EP54 凍結 brief 與資料檔；沒有重抓行情、變更排程、寫入持倉或驗證當下 VM 執行。本報告回答現況，不是新架構已完成的宣稱。

## 直接答案

**有局部共用，有各自的回顧／學習流程；尚未驗到三個產品共用同一套選股經驗的完整閉環。** 不是完全沒有知識庫，也不能把五十幾集的累積直接當成三套系統都已會用。

已實際使用 FinMind、TWSE／TPEx 官方資料、MOPS 與原始法說文件。缺口不在 API 數量，而在資料快取是否跨入口重用、研究判斷是否被下一個消費端讀到，以及驗證結果是否真的形成可沿用的修正。

## 1. 已共用到哪裡

| 路徑 | 程式證據 | 能證明的事 |
| --- | --- | --- |
| 看板知識 JSON → 知識挑選 → 個股研究 prompt | `src/lib/knowledgeBase.js:5–11`、`api/research.js:432–435`、`src/lib/dossierUtils.js:418–422` | 有真實的知識注入，不只是文件要求。七類共 616 筆，筆數不代表驗證品質。 |
| 看板四類知識／新聞／目標價 store → 舊 Podcast cron 的背景摘要 | `scripts/lib/podcast-context-enricher.mjs:37–74,309–310,346,405–411`、`scripts/podcast-cron.mjs:48,939–960,1099` | 真實的跨產品單向共用；摘要在交易決策定案後附加，刻意不改路由或分數。不能因此稱這些共用內容已直接參與選股。 |
| 看板研究結果／候選規則 → research／brain-proposals → 看板歷史與明確採用 | `api/research.js:865,945,1180–1196`、`api/_lib/research-store.js:66–75`、`src/hooks/useResearchWorkflow.js:368–406` | 研究會保存，也有提案後採用路徑；不能把提案產生當成規則已生效。 |
| 看板歷史預測／評分 → 下一次盤後分析 | `api/cron/generate-daily-analysis.js:2608–2611,2841,2892`、`src/lib/dailyAnalysisRuntime.js:562–583` | 已有看板內部市場回顧；本輪未驗其當天自然排程成功或評分正確性。 |
| Podcast 官方資料 → 共用快取與按 SHA 去重原件 → 大盤／族群／歷史行情包 | `podcast/tools/lib/market-fetch.mjs:23–24,37–59,147–160`、`podcast/tools/build-research-market-history.mjs:50–103` | Podcast 工具間已有重用，不能概括成每集全部從零重抓。 |
| 產業地圖 chain／估值／60 日研究 → 週三 Cowork brief | `podcast/tools/build-cowork-brief.mjs:1244–1253,1283–1320` | 產業地圖與節目已有實際資料交接。 |
| Podcast 原 calls／結果／錯誤帳 → 驗證報告與 Cowork 下一集輸入 | `podcast/tools/build-cowork-brief.mjs:1260–1275,1531–1546`、`podcast/tools/post-close-trigger.sh:843–847` | 存在跨集回饋入口；仍需由研究者解讀、採用並留下後续驗證。 |

上表 `podcast/` 路徑相對於 `docs/self-media/`；其他路徑相對 workspace。

### 不只看程式，也抽查真實交付

- EP53 research brief：107 份 required inputs，確實包括錯誤帳、先進封裝 chain、估值與五份產業接棒研究原件。
- EP54 research brief：243 份 required inputs，確實包括錯誤帳與 selection-validation-report，另綁其歷史原料。週五沒有週三產業教材包不算缺件，兩型原約不同。
- 這證明原件已交付；不證明 Cowork 完整讀懂所有內容，更不證明結論有深度。

數量、實際 role／path／SHA 及當前源碼版本保留在 [唯讀證據](./shared-stock-knowledge-audit-2026-09-13.json)。舊 brief 中的 SHA 描述當時交付，沒有以當前檔案改寫它。

## 2. 真正尚未證成的共用

**看板的知識庫與 Podcast 的研究記憶不是同一份資料。**

`api/knowledge.js:24–32,66–80` 目前讀寫的是 workspace 的 `src/lib/knowledge-base/`，不能照舊文件稱為現行 GCS 知識服務。研究 prompt 的 `knowledgeBase.js` 又是靜態 import；API 成功改檔，不代表已運行的前端立即取得新版本。

Podcast 使用 `review/error-ledger.jsonl`、各集 calls／verdicts、`data/strategy-evaluation/`、研究包與逐字稿。產業地圖的網頁 builder 則讀 `data/overview.json`、`data/valuation.json`、`data/chains/*.json`，組成網頁資料和來源包（`產業地圖/build-data.mjs:7–18,31–33`）。

本輪在 `api/`、`src/lib/`、`src/hooks/` 與已查研究入口，未找到看板直接消費 Podcast 的 error-ledger、frozen calls 或產業接棒研究的接線。也未找到網頁 builder 自行將 Podcast 新結算寫回 chain 判斷。這是有界 source audit，不能擴張成所有服務都不存在其他橋接。

**因此某次節目研究修正了選股看法，尚不能認定看板與課程也已採用。** 目前相當一部分整合仍要靠 Code 讀檔、判斷、更新；使用者感受到反覆解釋的問題有實際依據。

### 共用接口有接，內容仍要驗覆蓋

真實呼叫 `loadKnowledgeBase()` 及 `tagStockFromKB()`，只讀本地四類知識，沒有抓新聞／行情：四檔分別讀到 81、90、100、80 筆；2330、2317、2454、8227、3026、3363 六個代碼的 themes／catalysts／risks 均為 0。這條舊 cron 的代碼比對路徑，在六個案例沒有取得具名標籤，不能拿「有讀知識庫」當成已提供這些股票的累積研究。它不否定看板另一條按策略挑通用規則的功能，也不是整套摘要為零，新聞與目標價是另兩個來源。

`git log -1 -- src/lib/knowledge-base` 顯示最新版控提交為 `f70b08f52`、2026-05-01(Fri)。此觀察不足以證明 VM 從無 runtime 更新，也不足以將全部知識判成過期；財務／市場事實与長期通用原則的有效期不同。已查 consumer 未見內部 HTTP 呼叫 `/api/knowledge`，也不能推論外部從未使用或該 API 壞掉。

## 3. 為什麼有快取還會重抓

三種情況要分開：

1. **必要更新**：新增交易日、公告修訂、盤後資料尚未完整、原件損壞。可以保留歷史，但不能為省請求將舊值稱成現在。
2. **已做的重用**：Podcast 歷史行情使用同一 `.cache/official`；`freezeRaw` 按內容去重；post-close 已有 canonical market pack 時跳過收集而重驗（`post-close-trigger.sh:375–383`）。
3. **仍分離的快取入口**：看板 `/api/finmind` 有磁碟區間／逐日快取（`api/finmind.js:1449,1470,1588,1607`）；舊 Podcast cron 的 `podcast-finmind-fetcher.mjs:120–123` 直接呼叫 governor。governor 是限流／請求層，沒有上述成功資料快取。這條路共用 API 呼叫程式，並未因此共用看板快取。新 private Podcast 的官方快取是另一條路，不和舊 cron 混稱。

財務 collector 的 manifest 指紋包含 episode、as-of、股票集合與來源版本（`collect-candidate-financials.mjs:778–794`），主要保證同集重跑可重用；跨集會生成新指紋。SHA 去重能省磁碟，**不能單靠寫入去重證明已省掉下載**。本輪沒有量測各入口實際重複 HTTP 次數或 API 額度，故不填節省比例。

## 4. 「自我進化」不能混成一件事

- **節目口吻**：已把詞庫、實錄回看與本人裁示交给新 session，這是明確檔案記憶，不是模型權重自動訓練。
- **投資判斷回顧**：看板有歷史預測回顧；Podcast 有正式結算與 error ledger。兩者都有局部機制，不能說完全沒有學習。
- **方法真的改善**：必須追到某條教訓被哪個新版本採用、下次用在哪個案例、結果如何。`review-error-ledger.mjs:1–16,98–116` 只計數與追加討論卡，沒有自行修策略的能力；跑完提醒不等於閉環完成。
- **工程成功與市場成功分開**：看板 `kb-observation` 的部分正負來自 `aiError`／`result.error`（`useDailyAnalysisWorkflow.js:2166–2170`、`useResearchWorkflow.js:285–292`），不能當成漲跌命中。另一條市場預測回顧確實存在，不能反過來將所有看板學習都說成只驗 API。`applyKnowledgeConfidenceAdjustments` 寫的是 evolution log，本輪也未找到生產呼叫點，不能宣稱它已自動按這種正負調整全站信心。

目前 error ledger 9 列只是該份錯誤帳的筆數；其他 calls、結算、逐字稿與 review 另存。9 列不等於全部只有 9 次學習，616 筆知識也不等於已吸收五十幾集市場經驗。

## 5. 共用的重點與下一步驗收問題

使用者要三者共用市場知識的方向成立；不必因此把所有資料搬進同一個新資料庫。沿現有原件、知識條目、主張與結算，先回答以下消費驗收問題：

- 同一家公司有新公告時，三個產品是否使用同版本的事實與來源？哪些欄位更新、哪些歷史原件保留？
- 原來選它的理由、適用市場背景、預期期間及反證，能否跨產品查回，而非只搜名字？
- 漏掉一段行情時，能否辨認是沒有研究、研究後不選、太晚採用、還是不同評分期限？
- 教訓採用後，看板分析、Podcast 研究包、產業地圖是否各留實際使用證據？找得到文件只是第一步。
- 共用市場事實，不混用本人持倉／學員風險預算／節目口吻；週頻與 60 日結果保留各自原分母，不能用同一個「命中」欄位相加。

這些是後續修復的驗收方向，不是已實裝的架構。這輪只完成現況稽核與跨模型反證；沒有新增平行知識庫、改交易規則、修改線上服務或自動升格新選股結論。

相關前題：[大型股／季度選股盲點稽核](../產業地圖/research/selection-blindspots-20260913/README.md)。

交叉審查：[Claude 兩輪原文與 Codex 整合裁定](./shared-stock-knowledge-review-2026-09-13.md)。

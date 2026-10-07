# 選股知識共用：Claude／Codex 互審原件

日期：2026-09-13(Sun)。Claude 由專案 launch-claude.sh 實際呼叫；兩輪原文保留如下。這是程式與既有資料的唯讀稽核，沒有驗證當下 VM 或改動正式策略。

## 整合裁定

- 共識：有局部資料共用與各自回饋，尚未證成三產品共用同一套經驗並驗證採用效果。
- Codex 接受 Claude R1 找出的舊 Podcast context-enricher 共用路徑，補查它是在決策定案後附加背景；另實跑六個股票代碼標籤查詢，皆無具名標籤，不等於所有通用知識或新闻摘要都不存在。
- Codex 反駁 R1 的「error ledger 只有週三」「回顧只給人看」「共用 governor 等於跨行程共用配額」等推論，並要求區分 repo 呼叫點／版控紀錄與實際線上狀態。Claude R2 回讀後修正。
- R2 第 1 點的 writing-lane 字眼不作階段排他解讀；已驗 research brief 同樣包含 error ledger。完整結論依主報告與真實 brief 證據。
- 原始 R1 含已撤回判斷，以下留存供追溯，不作目前結論。
- 不將模型同意、自評分數或檔案存在等同選股績效改善。

主報告：[共用知識稽核](./shared-stock-knowledge-audit-2026-09-13.md)。

## Claude R1 原文

# 三產品共用選股知識稽核（唯讀）

範圍：持倉看板 / Podcast / 產業地圖。只讀程式碼與 git log，不改 production，不派工，不抓行情。

---

## 1. 持倉看板內部：兩套同名不同命的「knowledge」store

**發現：`api/knowledge.js` 是死接線；真正被消費的是另一條路徑。**

- `api/knowledge.js:1-269` — 一支完整 CRUD API（search/similar/stats/add），讀寫 `src/lib/knowledge-base/*.json`（`resolveKnowledgeDataDir` at `api/knowledge.js:24-30`）。
  - `grep -rn "/api/knowledge"` 全 repo（排除自己）**零命中**——沒有任何 fetch 呼叫這支 API。
  - `addKnowledgeItem`（`api/knowledge.js:152-177`）是唯一寫入路徑，同樣零 caller。
  - `src/lib/knowledge-base/*.json` 最後修改時間：`fundamental-analysis.json`/`industry-trends.json`/`news-correlation.json`/`technical-analysis.json`/`risk-management.json`/`chip-analysis.json` 全部停在 4 月 18-25 日，`strategy-cases.json`/`index.json` 停在 5 月 1 日——四個多月沒更新。
  - 這支 API 本身沒被判定「壞」（有 auth middleware、有 symlink 逃逸防護），但它就是掛著沒人打的端點。

- 真正活的路徑：`src/lib/knowledgeBase.js:5-11` 與 `src/lib/knowledgeEvolutionRuntime.js:1-8` 用 **static import**（build time，不是 API 查詢）直接讀同一批 `src/lib/knowledge-base/*.json`，餵進 `api/research.js:18-19`（`buildCompactKnowledgeContext` / `buildKnowledgeContext`）組裝 AI prompt。`api/analyze.js` 本身沒有 `knowledge` 字樣，消費入口是 `api/research.js`。
  - `api/research.js:105-107` 另外導入 `researchProposalRuntime.js`（`evaluateBrainProposal`）+ `research-store.js`（GCS/local hybrid，`api/_lib/research-store.js:66-76`）——這是「AutoResearch 自主進化」的第二條腿，寫 `brain-proposals/` 與 `research-index.json`，跟 `src/lib/knowledge-base/*.json` 是不同 store（一個走 hybrid-store 遠端授權，一個走本地 JSON + 靜態 import）。

**結論**：同一個資料夾 `src/lib/knowledge-base/` 有兩條路徑碰它——一條死（`api/knowledge.js` CRUD）、一條活（`knowledgeBase.js` 靜態 import 進 prompt）。「有 knowledge API」不等於「knowledge API 在跑」。

---

## 2. Podcast 是否消費持倉看板的 knowledge-base：真接線，兩例

**例 1（真）**：`scripts/lib/podcast-context-enricher.mjs:37-119` 宣告 `KNOWLEDGE_BASE_DIR = 'src/lib/knowledge-base'`，`loadKnowledgeBase()`（第 54-74 行）直接讀 `chip-analysis.json` / `fundamental-analysis.json` / `industry-trends.json` / `news-correlation.json`，`tagStockFromKB()`（第 83-119 行）走 JSON tree 找股票代碼，回傳 `themes/catalysts/risks` 標籤。
- 消費端：`grep -rln "podcast-context-enricher"` 命中 `scripts/podcast-cron.mjs`——確認這條路徑真的接進 podcast 的自動化生產流程，不是孤兒工具。
- 但注意：這是**單向消費**（podcast 讀持倉看板的 KB），且 KB 內容本身已經 4 個月沒更新（見上節）——podcast 讀到的是舊知識，不是持倉看板「這幾天剛學到」的教訓。

**例 2（真）**：`scripts/lib/podcast-finmind-fetcher.mjs:19` 直接 `import { queryFinMindDataset } from '../../api/_lib/finmind-governor.js'`——podcast 端沒有自己另開一套 FinMind 配額管理，是**共用持倉看板的 governor**。這條線印證了 memory 提到的「holding 端已有 FinMind governor」被 podcast 重用，屬於「已有可重用」的正面例子，而非各自反覆重抓。

**例 3（未見跨產品接線）**：`api/research.js` 的 `research-store.js`（GCS 遠端授權、`brain-proposals/`、`research-index.json`）——`grep -rln "research-store"` 只命中 `api/_lib/daily-snapshot.js`、`api/research.js`、`api/_lib/snapshot-research-store.js`，**podcast 或產業地圖沒有任何檔案 import 這支 store**。持倉看板的「自主研究進化」proposal 沒有流向 podcast。

---

## 3. Podcast 內部的教訓迴路：report-only，不是自動改策略

`docs/self-media/podcast/tools/review-error-ledger.mjs:1-8`（header 原文）：
> 鐵律：本腳本恆 `process.exit(0)`（永不 BLOCK）、對任何策略檔/registry/ledger **零寫入權**，唯一會寫的檔是 `discuss-queue.md`（只 append 討論卡）。它不改策略、不降級族群——只在同一 (主錯誤型 × 族群) 跨滿 N 個不同開獎週時提醒該討論。

這條证實 memory 線索：**教訓有被記錄（error-ledger.jsonl 累積），但觸發的是「請人去討論」的隊列卡，不是自動調參**。

`docs/self-media/podcast/tools/build-cowork-brief.mjs:1184,1267` 只在 `contract.slotType === 'wed'`（週三）才把 `review/error-ledger.jsonl` 塞進 cowork brief——這是「週三 relay」的具體接線點，跟使用者給的線索吻合。

`docs/self-media/podcast/tools/lib/strategy-evaluation-loop.mjs` 全部 export（第 139-1834 行）是 registration / discovery / outcome production / CAS write / lock —— 用 `market-fetch.mjs` 的 `fetchOfficial` 對真實行情結算報酬，寫 ledger + registry。**沒有任何 export 叫 `adjustWeight` / `updateSelectionCriteria` 之類**——它評估「上次選股準不準」並存證，但不會回頭改變下次選股演算法的參數。這印證使用者提醒的邊界：**錄了 50 幾集 ≠ 模型權重被訓練；報告佇列 ≠ 策略已更新**。改不改，是人看了報告之後的決定，不是這支迴圈自動做的。

---

## 4. 產業地圖：自成一套課綱狀態機，未見跨產品接線

`docs/self-media/podcast/data/industry-map-curriculum.json` / `industry-map-series-state.json` 只被 `check-industry-map-curriculum.mjs`、`prepare-industry-map-week.mjs`、`prepare-cowork-materials.mjs`、`build-cowork-brief.mjs` 讀寫（`grep -rln` 結果）——全部在 `docs/self-media/podcast/tools/` 內。**沒有任何一支碰 `src/lib/knowledge-base/` 或 `research-store.js`**。產業地圖跟持倉看板的關係目前只有「同屬 podcast 這個 repo 底下的 tools/」，不是資料層共用。

---

## 5. 已有可重用（2-3 例，含 file:line）

1. FinMind 配額治理層——`scripts/lib/podcast-finmind-fetcher.mjs:19` 共用 `api/_lib/finmind-governor.js`，不是各自另開配額計數。
2. 持倉看板 KB（`src/lib/knowledge-base/*.json`）被 `podcast-context-enricher.mjs:60-74` 靜態讀取，`podcast-cron.mjs` 實際消費，非孤兒程式碼。
3. `market-fetch.mjs`（持倉看板同款 fetch-official 概念被 `strategy-evaluation-loop.mjs:36` 引用）——雖未逐行核對 cache 目錄字串（本輪沒抓到 `raw/.cache` 關鍵字命中，屬未深查，見下方邊界），但 import 關係確認兩者用同一支 fetch 函式，不是各寫一份。

## 6. 未見跨產品接線（2-3 例，不等於「全系統不存在」，只是這輪沒找到）

1. `api/_lib/research-store.js`（GCS brain-proposals / research-index）— 只在持倉看板內部（`api/research.js`、`daily-snapshot.js`、`snapshot-research-store.js`）流轉，podcast／產業地圖沒有任何 import。
2. `api/knowledge.js` 的 CRUD 端點本身（search/add）— 零 HTTP caller，等於持倉看板自己都沒在用這支 API，更談不上被 podcast 消費。
3. podcast 的 `review-error-ledger.jsonl` / `discuss-queue.md` 教訓 — 沒有任何一支持倉看板檔案讀它；教訓迴路是 podcast 內部單機（不是三產品共用）。

---

## 7. 反駁題：共用≠必須同一個 DB，現況接線是否已經夠用

現況是「各自 store + 少數點對點 import」而非「單一資料庫」：FinMind governor、`src/lib/knowledge-base/*.json` 是實際被共用的兩個節點；`research-store.js`（自主進化 proposal）、error-ledger（podcast 教訓）、產業地圖課綱則各自封閉。這符合「不用把所有資料搬同一 DB」的判斷——真正的缺口不是「沒有共用 DB」，而是**兩個活躍的『進化/教訓』機制（`research-store.js` 的 brain-proposals、podcast 的 error-ledger）彼此看不到對方**，且持倉看板 KB 本身已 4 個月沒更新，podcast 讀到的是停滯的知識。要不要打通這兩條進化迴路，是產品決策，不在本次唯讀稽核範圍內。

---

## 誠實邊界（本輪沒查/沒驗的部分）

- 沒有逐行確認 `market-fetch.mjs` 的 raw cache 目錄命名是否真的與 `build-research-market-history.mjs` 用同一份 content-addressed cache（grep 沒命中預期字串，可能用了別的變數名，需要另開一輪針對性追蹤，本輪不下定論）。
- `research-store.js` 的 `brain-proposals` 實際內容（有幾筆、多久沒更新）沒有讀取，只確認了它的 import 圖。
- 沒有驗證 `api/knowledge.js` 是否曾經被前端某段已刪除的 UI 呼叫過（只證明「現在沒有」，不是「從來沒有」）。

## 三句結論

**有共用嗎**：有，但零散——FinMind governor 與持倉看板 KB（`knowledge-base/*.json`）被 podcast 實際 import 消費，`research-store.js` 的自主進化資料與 podcast 的 error-ledger 教訓則各自封閉，沒有互通。
**有進化嗎**：持倉看板端有機制存在（`knowledgeEvolutionRuntime.js` + `research-store.js` brain-proposals），podcast 端有 `strategy-evaluation-loop.mjs` 結算報酬 + `review-error-ledger.mjs` 記教訓，但後者明文 report-only、恆不 BLOCK，兩邊都是「產出提案/隊列給人看」，不是自動改參數的閉環。
**API 有用嗎**：FinMind 配額共用是真的在用；`api/knowledge.js` 這支 CRUD API 目前零 caller，是掛著沒接電的端點，不能算「有用」。


## Claude R2 原文

# 共用知識稽核 R2：對 Codex 六點逐條回應

全部**接受**，已重讀原文＋回程式碼驗證，不是照單全收。

**1（error_ledger 週三/週五都綁）接受，我原本漏看。** `build-cowork-brief.mjs:1184` 只在 `wed` 才綁進 writing-lane 輸入是真的，但 `slotInputPaths` 的 `fri` 分支另有一行 `['error_ledger', 'review/error-ledger.jsonl']`（約行1260附近），fri 也綁。實測：`ep54/cowork/brief.research.json` 243 筆，含 `error_ledger`＋`selection_validation_report`＋27 個 `selection_validation_source_*`；`ep53/cowork/brief.research.json` 含 `error_ledger`＋`industry_chain`／`industry_valuation`＋5 個 `industry_relay_*`（吻合「5份relay」）。我的「只週三綁」是漏讀，已改口。

**2（盤後回顧不只給人看）接受。** `generate-daily-analysis.js:2608-2611` 確實把 `buildAccuracyDebriefContext(history)`／`buildPreviousPredictionReviewBlock(history?.[0])` 塞進下一次分析請求；`dailyAnalysisRuntime.js:562-583` 讀 `prevReport.blindPredictions`／`predictionScores` 組文字，還會在準確率<60%時指示「降低激進程度」。我原本把持倉看板端也歸成「產出提案給人看」，錯——這條是自動餵回下個 prompt。但這只是把回顧塞進 prompt 提醒模型，不是自動改權重／規則，也不證明市場判斷已因此變準；接受修正但不擴大解讀。

**3（governor 只共用程式碼，不共用跨行程狀態）接受，且查到更硬的證據。** `api/_lib/finmind-governor.js` 的節流狀態是模組層級 `let finmindGlobalBlockedUntil`／`Map`（純記憶體，無落地檔案），podcast 的 `podcast-finmind-fetcher.mjs:19` 是另一個 Node process 直接 `import { queryFinMindDataset }`，各自行程各自一份記憶體——不只是「未證共用配額計數」，是可證**不共用**跨行程配額計數。`api/finmind.js:1449/1470/1588/1607` 的 day-cache／legacy cache 是持倉看板 API 這條路徑自己的磁碟快取，podcast 這條完全繞過，兩者不共用成功資料快取，與你原判斷一致。

**4／5（HTTP caller 與 git log 的舉證邊界）接受，改口氣。** `api/knowledge.js` 零 repo 內呼叫點只證「本輪查無」，不排除外部（VM 手動、已刪前端）呼叫過；`git log` 顯示 `knowledge-base/*.json` 最後 commit 停在 2026-05-01，只證版控端沒再進，VM 上若有繞過 commit 的 runtime 寫入（例如直接改檔未 add）不會反映在這裡，不能說「全知識四個月沒進化」。

**6（共識措辭）接受**：改為「局部共用＋各自回饋，跨三產品驗證教訓採用未證成」，不主張既有設計全無用，也不主張必須併同一個 DB；不因單週輸贏自動改參數，未實裝不算完成。



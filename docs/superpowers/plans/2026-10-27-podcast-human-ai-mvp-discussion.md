# 節目製作的人機協作 MVP 討論稿

現況：本人已同意框架，首批12則真素材試行已完成分類／檢索與34筆引用日期核對；框架尚未被宣稱已降低人工成本或完成整個Desktop。以下保留提案時的設計，最新核准、程式／真料／原生頁及服務讀回界線以[交付看板](2026-10-23-podcast-delivery-board.md)與[首批原件](../../../podcast/review/system-completion-2026-10-26/desktop-ready/human-ai-mvp/root-first-pilot-review-delivery.json)為準。

## 要解決的問題

借用本人提供的「Human decides. AI understands. Router executes. Knowledge store remembers.」分工：本人用既有對話丟素材，AI 記得過往主張、理解新來源並交叉核對，程式處理身份／來源／日期／既定路由，重要取捨留本人。不要增加知識庫軟體、另一套日常整理或每則素材人工分類。

本人的「不是要你們用 obsidian」「先檢查現有功能」「不要直接開始大量開發」是本次硬範圍。整理規格和持有來源不等於模型已記住、原生通道已驗或桌面流程完成。

## 本次讀到的現有基礎與差距

| 概念 | 現有原件／實碼 | 本次可確認的邊界 |
|---|---|---|
| Human 決策 | `podcast/editorial-method.md:117` 起的互審、thesis 與停止點；`podcast/decisions/owner-rulings.jsonl` | 普通選題／研究／修稿已有 Code 與主筆分工；只為未確認交易事實、改公開承諾／評分尺／分母、實質重大分歧詢問本人。不能新增每集或每標籤批准 |
| AI 理解與知識再用 | `podcast/editorial-method.md:27` 起；既有 research memo、`cowork/review.md`、error ledger | 已要求找前集教訓／反證、區分事實與推論、原件互審。這是工作方法，不等於已有全庫語意搜尋服務 |
| 收件與程式採用 | `podcast/tools/run-podcast-inbox-job.mjs:31` schema／`:114` fixed files／`:214` consumer；現行桌面 native 整合工單 | 既有 inbox 是 research/writing **成品 envelope**，有來源、guard、before/after 與 receipts；不是任意語音／剪藏筆記入口。該新 native 完整正常鏈仍未驗收，不能把存在程式說成已接通 |
| 外部素材 intake | `podcast/tools/lib/editorial-intake.mjs:241` 與 `:422` | 已有市場／事件原件、候選聯集、prior_context、pre/postclose 及日期界線；不能塞入任意筆記使其冒充市場原件 |
| 有來源的共用研究 | `podcast/tools/lib/shared-research.mjs:34`、`:72`、`:268` | source receipts、as_of/available_on、records/gaps、特定股號篩選與日期排序已存在；不是一般 semantic retrieval。既有 compiler 明示不把全部逐字稿、持倉或任意 prose glob 入跨產品 prompt，這條不放寬 |
| 長期教訓 | `podcast/review/error-ledger.jsonl`；`podcast/editorial-method.md:129` | 已有 case ID／證據／action／修正關係與只向後改規則；一集成績、模型同意或 tag 不自動升格成正式方法 |

本次 graph 對上述 tools 不具 coverage，已 fallback 讀具名原 Source；未重 index、未執行程式。只查 tools 頂層及 lib 的 semantic/vector 相關實碼未見現成統一引擎；不把這個有界搜尋說成全 repo 的不存在證明。舊 INDEX 的 Mac／舊 checkout 說明不是當前 VM 事實。

## 兩個可行方式與 Root 建議

1. **單集旁路試行（建議）**：沿既有輸入與原件，只讓 Agent 產生一頁素材摘要／來源索引／衝突建議；Router 先產生分類視圖與待辦，零搬檔、零採用、零規則晉升。最快能看出是否少找料、少重問。
2. **現在就接自動分類寫入**：在現有收件線加正式 metadata schema 與自動路由 consumer。可少一步人工交接，但會增加目前未收斂的 desktop 接線與 canonical 邊界驗收；本次先不施工。

不另建 Vault、不搬全部歷史、不加向量資料庫、不把這個概念插成週三桌面交付前置。選項一是 Root 的討論提案，非代本人宣布已採用。

## 最小流程：一份輸入、兩種責任、一次回看

```mermaid
flowchart LR
  U[本人沿既有對話丟素材] --> O[保存原件與來源身份]
  O --> A[AI 摘要／找相關與反證]
  A --> R[程式核來源與既定規則]
  R --> V[本集素材視圖與引用]
  R --> Q[少量真正待裁定事項]
  Q --> H[本人重大裁定]
  V --> E[沿既有研究／寫稿／互審]
  H --> E
  E --> L[回看與教訓建議]
  L --> A
```

1. **Inbox 統一輸入**：統一的是使用者體驗與一個邏輯收件清單，底層仍保每份原件。沿原 Claude Desktop 對話／已有 Drive 交換；完整接通狀態仍由原 native 工單證。語音、連結、零碎想法都不要求本人先填 YAML、選 EP 或搬資料夾。素材只是待理解，不直接落入成品 envelope／canonical brief。
2. **Agent 中繼資料**：與原件分開保存，明標「AI 產生／候選未採」，不寫入既有 shared-research records 或跨產品 prompt。區分原件 path/ID／URL、實際取得版本、取得範圍（全文／節錄／摘要／只有連結）、來源日與取得日；未知明列未知。bytes/SHA 只能由程式對實際取得 bytes 計算，不能讓模型補值或把連結當已讀全文。摘要／轉錄／推論分欄，再列建議用途、舊來源與待裁定點。沿現有 JSON／Markdown，不為 YAML 建 parser。模型分類與 confidence 不等於採用、事實或本人決定；本人轉貼不等於本人認同主張。
3. **Router 規則化分類**：程式只判必填欄位、來源是否可讀／一致、重複、日期、已授範圍、固定分類選項；先輸出 reference view，不移動或覆寫原件。遇歧義先交三方消化，普通不確定可列待查；只有既有停止點才升本人。模型文字不能直接變 shell／自由路徑／規則修改。
4. **Human 審核**：本人保留交易事實、重要公開承諾與評分原則、重大方向，以及新的長期規範升格的決定。日常摘要、檢索、沿既定規則分類和例行修稿照原授權自動處理；不把人工審核變成新排程器。
5. **語意檢索與來源引用**：首輪用 Agent 將問題展成同義詞／產業因果／反證＋現有文字／metadata 搜尋，再依實際原件重排。這是 AI 輔助語意選取，不冒稱已建全庫向量檢索。先在有界素材樣本證成能找回舊主張與反例，再考慮技術擴充。結果要帶原件與版本；草稿、實際口播、已發布、研究假設和事後結果保不同身份，舊行情不可當今日行情。已確認矛盾／舊主張反證要回讀所指原件，附短原句、anchor、日期；只有模型聯想的列「待查關聯」，不標已確認反證。**事前已知性與事後驗證分開**：新證據可檢驗舊主張，但不能倒寫成舊截點已知，也不按後來結果重寫原評分尺；每則反證分記舊主張日期與驗證消息日期，較晚消息標「事後驗證」。

一頁中的採用建議一律保候選身份：進稿仍回原 research／review／thesis 與受控採用，不直接寫 brief、成品 envelope 或 canonical。教訓沿原 error ledger／case ID／修正關係，不另開正式教訓帳；原授權的 evidence/action 更新不新增本人逐筆批准，重要投資規則仍依原四週檢討、本人裁定與向後生效。

## 責任表

| 工作 | AI 做 | 確定性程式做 | 本人決定 |
|---|---|---|---|
| 素材入站 | 理解用途、提出摘要／關聯 | 原件保存、ID／日期／來源核對、去重 | 不需逐則分類 |
| 研究再用 | 找相似主張、反證、過期假設、敘事建議 | 讀回真來源、版本／引用一致性 | 涉未確認交易事實或重大方向時裁定 |
| 分類／整理 | 建議類別與理由 | 依既定封閉規則輸出視圖／待辦 | 新分類原則與重要晉升 |
| 節目內容 | 原主筆製稿，Codex／Claude／Pi原分工反證與收斂 | 原 checker／受控採用／交付 receipts | 公開承諾、評分尺、最終發布權依原授權 |
| 長期記憶 | 提出「這次學到什麼」與來源／反例 | 原 ledger 追加／修正關係，保舊件 | 新增或改動重要長期方法，不由模型票數代簽 |

## 首輪試行與停止線

- **本輪只交設計討論與現況盤點**，不加程式、不跑新的製稿模型、不改排程、正式寫入、成品或任何凍結 T。
- 建議選既有 EP66 **已交付的內容原件** 中10–20則作離線旁路樣本，不重做EP66製稿，不把「圖卡／稿件交付已閉」擴成整集native／正式已結案。包含已知舊主張、反例及不同時間版本；首輪排除未確認交易／持倉素材，原待確認文字保原、不衍生成事實。若既有原件可直接讀，不必為手工旁路分析等待 Desktop；若試行實際依賴未接通的傳輸，等那一門，不請本人重設入口。本輪仍只提案，尚未執行此試行。
- 交一頁「可用素材／舊主張與反證／本集採用建議／真正待裁定事項」，每點可回原件。**試行前**封定原素材集合、已知關聯／反例與衡量口徑；AI只整理實際事件／操作紀錄。無實際計時不填推估分鐘；無舊基準標UNKNOWN，不宣稱已省幾成。
- 擬量：人工操作／重問／重複抄貼、實際找料時間、來源身份與引用正確性、關鍵反證漏找、待審積壓。擬成功線：至少一項可比較的人工負擔下降，其他人工步驟不增加，關鍵反證可找回且錯引0；無基準則只報觀察、不能證成省時。摘要完成率不代品質或成本。
- 有引用錯誤、把候選升成正式規則、增加本人填表／搬檔／逐則批准，先停新增自動化，修這一條流程。沒有可比較成本數據，不擴全歷史或加索引系統。
- 若後續需要改產品，先用本次實測結果列小工單與原件，分別驗收；本討論稿不替 P0、Phase II、native／手機、required4 CI、正式發布或73項工程帳關帳。

## 三方討論原件

Root 已讀本次具名 Source。原 Pi [ADOPT_MODS](../../../podcast/review/system-completion-2026-10-26/desktop-ready/triad/human-ai-mvp-discussion/report.md)：來源身份／全文分開、旁路不成正式入口、事件紀錄量成本，已折入。原 Claude 同一 session 公開1166→1183／1turn／0tools，認同旁路方向並要求AI metadata另存、引用真原句、先定成效、離線不碰critical path；上述已折入，時間截點與EP66完成層級由Root另一次短釐清，原Claude1184→1190明確同意並補雙日期，已折入，未代簽。原件在 `desktop-ready/triad/human-ai-mvp-discussion/observation-001.json` 及 `desktop-ready/triad/human-ai-mvp-clarification/observation-001.json`。三方仍是審核與方向收斂，不給每則素材新增三重批准，施工另走已授 Cloud／具名作者。

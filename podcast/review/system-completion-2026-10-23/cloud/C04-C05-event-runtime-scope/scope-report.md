# C03–C05 已知事件時態／來源範圍：最小 runtime 派工報告

- 狀態：`DESIGN_DEPENDENCY_CLEARED_RUNTIME_NOT_IMPLEMENTED`
- 基準：`88941b309ff3161d41cd8e31b8104f0bc083a9fa`
- 分支：`codex/c04-c05-event-runtime-scope`
- 日期／環境：2026-10-23 UTC，`jcv-p3-review`
- 唯一可寫範圍：本目錄；production、tests、canon、既有 evidence 全程唯讀。
- 限制遵守：無 network、FinMind、ASR、Notion、VM、API、package install、full CI、模型或 reviewer；只跑三個 Node 小 probe。

## 1. 證據邊界與方法

### 已證

1. controller 留存的 code graph generation 是 `2026-10-07T03:37:38Z`，`podcast/tools` 被標成 excluded；目標新 paths 對 graph 是 missing/not tracked。當前工具集合沒有 code-graph MCP，因此沒有把「圖上無節點」當 caller 不存在；改用 fresh `rg`、逐檔 `nl/sed/cat` 讀 source。
2. production 閱讀控制在十檔內：
   - `tools/collect-editorial-intake.mjs`
   - `tools/prepare-cowork-materials.mjs`
   - `tools/collect-research-news.mjs`
   - `tools/build-cowork-brief.mjs`
   - `tools/lib/podcast-author-context.mjs`
   - `tools/check-friday-events.mjs`
   - `tools/lib/friday-fixed-units.mjs`
   - `ep60/event-forward-register.json`
   - `ep60/event-review-verdicts.json`
   - `ep60/editorial-intake-sources/research/research-news.json`
3. 三個 probes 都直接 import production helper 並吃 producer-shaped 或真 frozen episode input；沒有 stub 被測 caller。probe 中的 cutoff annotation 及 in-memory candidate 明標為 probe 計算，不冒充 production output。

### 推論

- 以下最小票是依既有接口可行性提出；尚未有 RED test 或 implementation commit，所以不是 runtime/formal acceptance。
- EP60 是可驗的 frozen 實例，只證該版配置與 consumer 行為，不外推每集相同，也不宣稱未知事件涵蓋。

### 缺證

- 本工單禁止 network，未重抓 RSS、FinMind、MOPS 或官方頁；不判歷史 GTC 為何沒進 raw，只保留「當時留存 raw 不足以定因」的既有邊界。
- 未執行自然排程、模型寫稿、錄音 gate、發布或 full CI。

## 2. 真 caller／供料／consumer 鏈

### 已證的鏈

1. `collect-editorial-intake` 在 preclose/postclose 取得 MOPS 上市／上櫃月份名冊，寫 immutable HTML/JSON snapshots，並把 roster receipts 放進 `editorial-intake.*.json`。它也保存 market/sector/tracking/prior-context；不是新聞或全球事件搜尋器。
2. `run-cowork-handoff` 的 research plan 呼叫 `prepare-cowork-materials --write`，再呼叫 `build-cowork-brief`（由 fresh `rg` 定位；本票不改 C06 所有檔）。`prepare-cowork-materials` 從 intake／候選池／同一 25 週 curriculum 選研究對象，產 candidate financials；從 MOPS roster 解出已登錄簡報，產 `research-documents.json` 與 content-addressed PDF；EP53+ 產 `research-news.json`。
3. `build-cowork-brief` 驗 intake 與 raw receipts，將 MOPS roster、PDF、documents manifest、news manifest/raw receipts 釘入 `required_inputs`。週三同一份 `data/industry-map-curriculum.json` 與 series state 被綁定，沒有第二課表必要。週五 research 階段不把當集 verdict/register 當起始 raw；writing 階段才綁當集兩檔。
4. `run-podcast-author-job` 呼叫 `authorContext`（fresh `rg` 定位）。`authorContext` 逐筆驗 brief SHA/bytes，向模型投影 contract、document index、supplemental news index、sector board index；required input 的 semantic path 仍保留，故模型可讀被釘住的原 manifest/raw/PDF。
5. `check-friday-events` 對上一個 Friday register 做 roster/source identity 檢查，當集 `event-review-verdicts` 對帳；`friday-fixed-units` 也直接把上一 Friday 的 register.events 當口播義務母體。

### 斷點

- 沒有一個真 caller 在目前 air-date cutoff 前，先把**所有已綁 known event**投影成 future／due／overdue／disposed；`fridayInputReadiness` 只回傳 rows。
- `event-forward-register/v1` 精確 keys 只有 `event_id/date/checkpoint/stance/source/linked_call_id/broadcast`；多加 `disposition` 會被 checker 擋。`event-review-verdicts/v3` 有 `outcome` 與 review stance，但它是上一 Friday register 的結果對帳，不等於「本輪研究採用／不採／待查」編輯決策，亦不應偽造成 AI 已決定。
- 目前 source chain 可以把真實 MOPS roster/PDF/RSS bytes 送到模型，但 supplemental FinMind 只有 caller 明傳 `--supplemental-news-config + SHA` 才啟用。fresh source search 只找到 CLI/函式支援，沒有 production caller 配置；EP60 真 frozen manifest 的 `supplemental_request_receipt:null`、sources/events 空。
- `complete:true` 是 configured feed fetch/parse completion。它不表示 unknown-event coverage，亦不代表 supplemental/MOPS/人工官方原頁已涵蓋所有事件。

## 3. 現有事件 schema 與 cutoff 結論

### 已證

- EP60 register 的兩筆事件都有 event id、date、checkpoint、stance、雙來源；以 2026-10-23 cutoff 看，兩筆 date/checkpoint 都已過。
- 真 `fridayInputReadiness` 仍原樣回傳兩筆，沒有 temporal state 或 disposition。這證明未處置義務仍**可見**，但 consumer 得自行理解日期；不證明某篇實際稿一定把它講成未來。
- 真 checker 接受原 EP60 pair；在 forward row 加 `disposition:"待查"` 立即因 exact keys 被拒。現 schema 不能兼容地把三態塞進 forward row。
- review schema 的 `outcome={兌現,未兌現,延後,不成案}`、`stance={維持,修正,撤回,待公布}` 是事件結果／原投資立場，不是 editorial adoption。不可拿 `待公布` 代替「AI 尚待查是否採用」。

### 最窄兼容選擇

**不改 `event-forward-register/v1`，不新增 owner ID／表單／硬 approval。** 程式只產 machine projection；AI 決策文字繼續落在既有 `research-pack.md` 與 `cowork/review.md`：逐事件引用 `event_id`，寫「採用／不採／待查」及原句理由。checker 只驗 known/due event 是否有具名處置與理由，不替 AI 選擇，也不要求每件 broadcast。

## 4. 實際來源配置與模型可讀範圍

| 類別 | production 實際配置／投影 | 完整性邊界 |
|---|---|---|
| RSS | 預設僅 CNA finance、UDN money 兩 feed；manifest 有 coverage、raw receipt、articles、gaps | `complete` 只對 configured fetch/parse；不保證事件全覆蓋，標題摘要不是全文 |
| governed supplemental | collector/helper 支援 pin-only/governed；必須由 materials CLI 傳 config path+SHA | EP60 真 manifest 未配置（receipt null）；「支援」不得寫成「已供料」 |
| MOPS roster | editorial intake 真抓 sii/otc 月份並凍結 roster JSON；brief 把 pre/postclose roster paths 綁入 | 只涵蓋查詢月份與 MOPS 該表，不是全球活動表 |
| 官方原頁 docs | materials 從 roster 的 presentation filename 解析官方 FileDownLoad；documents manifest＋PDF 都綁進 brief，authorContext 標 `BOUND_SOURCE` | PDF metadata/下載完成不等於模型已讀正文；取得日不倒填公開日 |
| 人工官方原頁 | brief guardrail 要求定點補讀 URL、發布／取得時間、原句、採用理由進既有研究包/review | 沒有 row 的未知事件不能由 projection 發現；不新增 global search |
| curriculum | builder/materials 共用現有 25 週 curriculum、series state、chain/valuation sources | 課表是教學安排，不是自動重要度或買點，禁止另造課表 |

## 5. 三個 bounded probes

1. **cutoff projection 斷點**：`probe-1` 將真 EP60 register 經 production `fridayInputReadiness` 投給 2026-10-23 caller-shaped contract；兩筆都已過 cutoff、仍完整回傳、無 disposition、無 input issue。這只證 helper 沒投影時態，不聲稱作者必然寫錯。
2. **schema 能力**：`probe-2` 用 production `inspectFridayEventDocuments` 驗真 EP60 pair，baseline 0 issue；只在 memory 加 `disposition` 後得到 exact-key issue。因此不能偷偷把 editorial 三態塞進 v1。
3. **配置不等於支援清單**：`probe-3` 用 production `authorContext` 讀真 frozen EP60 research brief；news `complete:true` 但 supplemental request null、sources/events 空，同時八份 MOPS roster 與七份官方 PDF 都是 consumable/bound。這證明 RSS complete 與未知 coverage 必須分開，也證 MOPS/docs 真到 model-facing context。

原始 stdout/stderr/exit 與 scripts 均在 `probes/`；三個 exit 都為 0，stderr 為空。

## 6. 可直接派工的最小 runtime 票

### Owner 與 paths

**C04/C05 owner（主票，避開 C06/C08/C14 ownership）：**

- mutable：
  - `podcast/tools/lib/event-runtime-scope.mjs`（新，小 helper）
  - `podcast/tools/event-runtime-scope.test.mjs`（新，窄測）
  - `podcast/tools/prepare-cowork-materials.mjs`（只在成功供料尾端產 durable projection）
  - `podcast/tools/prepare-cowork-materials.test.mjs`（只加 caller integration）
- readonly：event registers/reviews、registry、intake/news/doc manifests、curriculum/state、所有稿件與 canon。

**C06 owner 的最窄相依 hunk（本票不改）：**

- `build-cowork-brief.mjs`：在 research required inputs 加一筆 role=`event_runtime_scope`，驗 schema/episode/cutoff/source receipts SHA/bytes；guardrail 明示 machine status 非 AI 決策、unknown coverage 仍需有界研究。
- `lib/podcast-author-context.mjs`：新增只讀 `event_runtime_scope` projection，保留每筆原句 stance/source、temporal status、unresolved reason、source coverage/gaps；不得只給 count。
- 對應既有 C06 tests 各加一正一負。除此不要求 C06 owner 重構 runner/handoff。

### 新 input/output

- input：current episode/air-date cutoff；registry 中本季（既有 25 週窗口，不另造課表）所有較早 Friday 的 `event-forward-register.json`，以及其後 `event-review-verdicts.json`；當集已配置的 news manifest、intake/MOPS receipts、documents manifest。全部只讀並釘 path/SHA/bytes。
- algorithm：以 `event_id + source register identity` 連結；日期只做 machine temporal state：`future`、`due`、`overdue_unresolved`、`resolved`。review 的合法 outcome/stance 可證事件結果狀態；不得推出 editorial adoption。沒有 row 就明列 `unknown_events_not_discoverable`，不搜尋全球、不排行重要度。
- durable output：`${episode}/cowork/event-runtime-scope.json`，schema `podcast-event-runtime-scope/v1`；包含 cutoff、source receipts、events（原句、日期、checkpoint、machine temporal state、matched review identity）、source_scope（configured RSS coverage、supplemental receipt/null、MOPS rosters、official docs、gaps）及 coverage disclaimer。
- 真 consumer：research brief required input → `authorContext.event_runtime_scope` → author prompt；後續 staged checker 只核 due/overdue IDs 在 `research-pack.md`/`cowork/review.md` 有「採用／不採／待查＋原句理由」。輸出不是 stdout-only，也不是無 caller 新檔。

### First RED

`node --test podcast/tools/event-runtime-scope.test.mjs --test-name-pattern='expired known event remains unresolved until reviewed'`

預期 RED：目前 helper/file 不存在；實作後，已過 date/checkpoint 且沒有 matched review 的 known event 必須輸出 `overdue_unresolved`，不能仍只有 future stance，也不能消失。

### 全部正負測 argv

正測：

1. `node --test podcast/tools/event-runtime-scope.test.mjs --test-name-pattern='expired known event remains unresolved until reviewed'`
2. `node --test podcast/tools/event-runtime-scope.test.mjs --test-name-pattern='future event preserves original stance and source receipts'`
3. `node --test podcast/tools/event-runtime-scope.test.mjs --test-name-pattern='matched review resolves event without inventing editorial adoption'`
4. `node --test podcast/tools/prepare-cowork-materials.test.mjs --test-name-pattern='writes durable event runtime scope consumed by research brief'`
5. C06 handoff: `node --test podcast/tools/build-cowork-brief.test.mjs --test-name-pattern='binds event runtime scope exact bytes'`
6. C06 handoff: `node --test podcast/tools/run-podcast-author-job.test.mjs --test-name-pattern='author context exposes event runtime scope semantics'`

負測：

7. `node --test podcast/tools/event-runtime-scope.test.mjs --test-name-pattern='rejects drifted source register receipt'`
8. `node --test podcast/tools/event-runtime-scope.test.mjs --test-name-pattern='does not call unknown global event search'`
9. `node --test podcast/tools/event-runtime-scope.test.mjs --test-name-pattern='feed complete does not claim unknown-event coverage'`
10. `node --test podcast/tools/event-runtime-scope.test.mjs --test-name-pattern='supported but unconfigured supplemental source remains explicit gap'`
11. `node --test podcast/tools/event-runtime-scope.test.mjs --test-name-pattern='does not treat curriculum order as event importance'`
12. C06 handoff: `node --test podcast/tools/build-cowork-brief.test.mjs --test-name-pattern='blocks missing or drifted event runtime scope'`
13. C06 handoff: `node --test podcast/tools/run-podcast-author-job.test.mjs --test-name-pattern='does not collapse machine status into AI disposition'`

### Done

- 真 materials caller durable 寫出投影，brief SHA/bytes 綁定，authorContext 真可讀；不是 standalone helper/stdout。
- cutoff 前已到期/已結束 known event 不消失且不被呈現為純 future；resolved 與 unresolved 分開。
- AI 在既有 memo/research/review 對每個 due/overdue known ID 留採用/不採/待查及原句理由；程式不偽造決策，不逼 broadcast。
- source_scope 列「實際配置」與 gaps；`complete` 不變成 unknown coverage。
- 上列正負測 pass；再由 root 依 ownership 合併 C06 小 hunk。此 Done 仍不等於正式內容、錄音、部署或自然排程接受。

### Reject

- 新建 global event search、重要度自動排名、每會必講、第二課表／新 ledger／owner ID／硬 approval。
- 只改 prompt、只 return/stdout、只造無 consumer JSON，或把 keyword/date regex 當語意驗收。
- 把 supplemental「支援」冒稱「已配置」，把 RSS `complete` 冒稱事件完整，或用新日期無關來源沖銷 gap。
- 修改 C08/C14 或擴改 C06 runner/delivery；回退他人工作；改已錄/已發布原件。

### Rollback

- C04/C05 commit 可單獨 revert：刪 helper/test 與 materials 的單一 producer hook；既有 manifests/registers 不遷移、不回寫。
- 若 C06 尚未接 consumer，producer 不得宣稱完成；若已接，先 revert C06 required-input/context hunk，再 revert producer，避免 brief 指向不存在輸出。
- rollback 不刪既有 episode 原件；已生成 scope 視為衍生 receipt，可留證或由該次 implementation commit 明確移除，不能改 register/review 歷史。

# EP57 錄音後流程減時修復（2026-09-23）

實作與整合：本機 Claude Code（Opus 5.5 medium）。範圍只有 delivery 流程程式、對應測試與 `cowork-workflow.md` 一段規範。
未碰：`ep57/` 任何稿件／研究／自審／Notion／registry／原料／交易／圖卡；未重跑 EP57 delivery／card job；未動 App 與原生雲端排程。未 commit、未 push。
Codex 針對性反證：**本輪尚未執行**，下方列出建議它打的三個點。

## 1. 實際耗時根因（file:line 指修改前的行號）

EP57 時間線（全部取自 `data/delivery-jobs/ep57/`，時間為 UTC，+8 即台北）：

- 10:21:55–10:29:50 修復前那輪兩次互審用完上限（`archive-before-final-repair/latest.json` steps）。
- 10:39:08 人工 `--repair` 授權（`latest.json` `repair_of.authorized_at`），第 1 輪 claude 18:39–18:41、codex 到 18:45（檔案 mtime）。
- 10:43:09 第 2 輪 claude-review 就開始了（`latest.json` steps），這時第 1 輪 Codex 還在跑。**兩輪付費互審重疊約 2 分鐘，共用同一份 `latest.json` 的 attempts**，兩輪一起把重置後的額度用完。第 2 個 consumer 是 18:40 排程 tick 還是另一個人工執行，檔案裡推不出來，這點我沒有查到。
- 兩輪 Codex 都以「缺 `staged/event-forward-register.json`」為退件理由之一（`codex-review-1.json` issues[3]、`codex-review-2.json` issues[4]）；EP57 是週三，這份檔案本來就不適用。

根因對照：

| # | 根因 | 位置（修改前） |
|---|---|---|
| R1 | 人工執行不拿排程 OS lock。lock 只寫在 tick 的 CLI main 區塊，delivery CLI 自己的 main 沒有拿，錯誤訊息還寫著「正式執行由既有排程OS lock保護」，但人工執行其實沒被保護 | `tools/run-podcast-production-tick.mjs:40-66`（lock 只在這裡）；`tools/run-podcast-delivery-job.mjs:380-381`（直接 `runDeliveryJob`） |
| R2 | `research-claude.md` 要 exact 採用 Claude 原文，這一步卻交給 Codex 手抄。Codex 先跑 `--subject`，撞上 `DELIVERY_SUPPORT_MISSING research-claude.md`，就當成退件理由（`codex-review-2.json` issues[0]） | `run-podcast-delivery-job.mjs:271`（prompt 要 Codex 複製）、`:76-81`（subject 需要 support 檔齊全） |
| R3 | 週三／週五沒分流：Codex brief 不論 slot 都寫死要讀 `staged/event-forward-register.json` | `run-podcast-delivery-job.mjs:271` |
| R4 | 付費 Codex 之前沒有驗 memo 有沒有交出、輸入有沒有在第二讀期間改版。EP57 第 2 輪 claude memo 引用的稿件 SHA `f725fbab…` 跟當時 staged 的 `03f8e496…` 不同（`codex-review-2.json` issues[1]），照樣付費叫了 Codex | `run-podcast-delivery-job.mjs:269-272`（claude 結束直接叫 codex；`unchanged()` 要到 `:301` 才檢查） |
| R5 | 字數上限用錯對象：recording-ready 對 `research-claude.md` 一律套 1800 字上限，這是寫稿前研究 memo 的內容規範；但 EP55+ 交付 lane 把**寫稿後的審查原文** exact 採用成這個檔。EP57 第 2 輪 memo 實質字數 2964（去空白後，gate 的算法；brief 寫的 3199 是含空白字元數），exact 採用就一定過不了上限，截短又不再是原文 | `tools/check-recording-ready.mjs:24`、`:104-105` |

## 2. 已修檔案

- `tools/lib/production-lock.mjs`（新）：`withProductionLock()`，從 tick 原樣抽出同一把 `data/.production-tick.lock`。鎖被持有時不執行，回報持有者 PID；不按年齡或 PID 搶鎖（沿用 workflow「不搶占」規則）。
- `tools/run-podcast-production-tick.mjs:45`：tick main 改用 helper，行為不變；錯誤標籤從 `PRODUCTION_TICK_LOCK_FAILED` 改成 `PRODUCTION_TICK_FAILED`，因為 catch 也會接到 tick 本身的錯誤。
- `tools/run-podcast-delivery-job.mjs`
  - `:401` 會叫模型的執行（含 `--repair`）先拿同一把 OS lock；鎖被持有時印 `PRODUCTION_LOCK_BUSY`、exit 75、不叫任何模型。`--check`、`--subject` 唯讀，不拿鎖。
  - `:280-281` Claude 第二讀結束、付費 Codex 之前：memo 缺或空 → `DELIVERY_CLAUDE_MEMO_MISSING`；輸入在第二讀期間改版 → `DELIVERY_INPUT_CHANGED_DURING_REVIEW`。兩種都不叫 Codex。
  - `:284-287` `ep<N>/research-claude.md` 不存在時，由程式把 memo 逐 byte 複製進 proposal；Codex brief 改成「程式已複製，不得改寫」。原本的 exact 比對（`DELIVERY_CLAUDE_MEMO_NOT_EXACT`）保留。
  - `:161-166`、`:248` 週五事件檔適用與否由 registry `slot_type` 決定，寫進 `latest.json` 的 `event_files`（結構化 N/A 證據）；週三 brief 明寫 N/A、不得以缺檔退件、不得拿他集代替；週五 brief 改列 `ep<N>/event-review-verdicts.json`、`ep<N>/event-forward-register.json`（writing prepare 升格後的 canonical 位置，跟 workflow 週五事件檔段一致）。
  - `:143` `inspectDeliveryEvidence` 多回 `review_memo_adopted`。
  - Claude 第二讀 brief 的「600–1800 實質字」改成「至少 600、盡量 1800 內」，因為上限已經不是它的 gate。
- `tools/check-recording-ready.mjs:715-721`：只有在 delivery evidence 全數通過（exact 採用＋同版雙簽＋三階段時序）而且 `research-claude.md` 確實是審查原文時，才不套 1800 上限；600 下限照擋，`research-codex.md` 等其他檔上限不變，evidence 壞掉就回到原規則。
- `tools/run-podcast-delivery-job.test.mjs`：新增 4 支測試（`:365`、`:397`、`:415`、`:438`）；改 1 行既有期望值（ACCEPT 但沒交 proposal 時，缺件變成 `research-codex.md`，因為 `research-claude.md` 現在由程式補）。
- `cowork-workflow.md`：「2026-09-17 重試與回饋修正」後面加一段「2026-09-23 EP57 減時修正」。

沒改：內容正確性、來源／持倉／同版自審驗證、每集兩輪上限、`awaiting_revision` 等待、Notion 與回執流程。

## 3. 一次測試原始結果

```
$ node --test podcast/tools/run-podcast-delivery-job.test.mjs podcast/tools/run-podcast-production-tick.test.mjs
ℹ tests 28  ℹ pass 27  ℹ fail 1
✖ manual delivery CLI shares the scheduled OS lock ... 0 !== 75
```
失敗原因在測試本身：macOS 的 `os.tmpdir()` 在 `/var`，這是 symlink；CLI main 的判斷拿 `argv[1]` 跟 `import.meta.url`（Node 走 realpath）比，兩者對不上，main 完全沒跑就 exit 0。改用 `fs.realpathSync` 後只重跑這一支：

```
$ node --test --test-name-pattern='OS lock' podcast/tools/run-podcast-delivery-job.test.mjs
✔ manual delivery CLI shares the scheduled OS lock: busy lock runs nothing, free lock is released
ℹ pass 1  ℹ fail 0

$ node --test podcast/tools/check-recording-ready.test.mjs
ℹ tests 55  ℹ pass 55  ℹ fail 0
```

Mutation（每次拿掉一個修法、只跑對應那一支測試，baseline 每支都是 pass 1；跑完用 `cmp` 確認兩支檔案已還原）：

| mutant | 結果 |
|---|---|
| M1 CLI 不拿鎖 | pass 0 fail 1 |
| M2 程式不複製 memo | pass 0 fail 1 |
| M3 拿掉第二讀期間改版檢查 | pass 0 fail 1 |
| M4 週三 brief 又寫死 event-forward-register.json | pass 0 fail 1 |
| M5 上限豁免擴大到所有研究檔 | pass 0 fail 1 |
| M6 完全不豁免 | pass 0 fail 1 |

沒跑：全 repo 回歸、`npm run test:podcast-runtime` 全套、真實 EP57 重演。

## 4. 尚未驗證

- **週五自然排程**：EP58（週五）的 launchd tick → author → delivery 無人值守路徑，這輪完全沒跑過。CLI 鎖的端到端 witness 是複製 tools 到暫存根目錄跑出來的，不是真排程。
- 殘鎖：tick 被 SIGKILL 時 lock 檔會留下來，這是原本就有的行為。現在人工 `--repair` 也會被它擋住（exit 75，印出持有者 PID），要由 Code 確認程序已停再刪，不自動搶。
- 同一個 consumer 內 `REVIEWING` 狀態沒有第二道防線；目前只靠 OS lock。如果之後有第三個入口不走 CLI（例如直接 import `runDeliveryJob` 的腳本），它不受保護。現在 grep 到的 import 只有 tick 與測試。

## 5. 反駁初判

- **初判 1 前半「主責持 writer guard 等外部審查太久，擋住 producer」：證據不支持。** delivery 在付費互審期間本來就釋放 writer guard（修改前 `run-podcast-delivery-job.mjs:257-259`；既有測試 fixture 每次叫模型都 assert「持鎖數＝釋放數」）。author job 只在自己的 Claude 子程序期間持 guard，這是 workflow 第 8 行明文的設計，逾時 45 分鐘（`run-podcast-author-job.mjs:38`）。EP57 author job state 顯示 18:40、19:10 兩次都是 `NOOP_SELF_REVIEWED_DRAFT`、`model_calls: 0`，沒有長時間持鎖的紀錄。EP57 真正的耗時來源是 R1 的並行重疊，加上 R2／R3 造成的退件，不是 guard。
- **初判 3「最新 exact memo 3199 字符」：數字口徑不對，但結論不變。** gate 用的是去空白後的實質字數（`check-recording-ready.mjs:79-80`），`claude-review-2.md` 實算 2964；兩種算法都超過 1800。
- **Codex 兩輪退件理由裡，有兩條是 runner 造成的，不是稿件問題**：`SUPPORT_MISSING research-claude.md`（R2，runner 叫 Codex 手抄，但 Codex 先跑了 `--subject`）跟週三缺 event-forward（R3，runner prompt 寫死）。這兩條不該算在內容退件裡。M1（本人裁示來源）、M2（研究包持倉自相矛盾）、稿件 SHA 不同版是真的內容／證據問題，這輪不處理，也不該被程式放行。

## 6. 需要本人或編輯裁決（立即回報）

- EP57 現狀：`latest.json` 仍是 `WRITING_REVIEW_REQUIRED`、兩輪上限已用完。M1「不用管那四檔，有動作才回報」需要本人留下可驗收據（owner-confirmation 或 owner-rulings），M2 研究包 :177 與 :310 的持倉矛盾要由主筆修正。這兩件是內容／本人裁示，程式修正幫不上。

## 7. 後續（不在本輪）

- 以 diff 為單位重審：條件化小修讓整份稿 SHA 改變就整輪重審。應該讓第二輪只審 diff 加上前一輪 issues，但同版 subject 綁定仍要保留。
- 通知回執：`note()` 目前只把文字 append 到 review.md，沒有「對方已讀／已處理」的回執。
- 付費前 support 檔預檢：Codex 仍要自己產 6 份 support 檔；哪些 canonical 已存在、哪些要補，可以在付費前由程式列成清單放進 brief。

## 8. Codex 一次針對性覆核（2026-09-23）

接受本輪四項窄修：共用入口鎖、第二讀後付費前缺件／漂移檢查、原文機械複製、依 slot 分流。人工讀過實作，並實跑四項新增測試（不重跑全套、不啟動任何真實集數）：

```
node --test --test-name-pattern='Claude memo is copied|missing memo or input drift|recording-ready: only|manual delivery CLI' tools/run-podcast-delivery-job.test.mjs
✔ Claude memo is copied exactly by the runner, not by Codex; Wednesday event files are program N/A
✔ missing memo or input drift during second read stops before the paid Codex call
✔ recording-ready: only the exactly adopted Claude review original is exempt from the 1800 research-memo cap
✔ manual delivery CLI shares the scheduled OS lock: busy lock runs nothing, free lock is released
tests 4 / pass 4 / fail 0 / skipped 0 / exit 0
```

對 Claude 原文的兩點更正（不回寫其原始判斷）：

1. 第 6 節 M1 已不是需要本人再次回答的問題。`ep57/owner-confirmation-2026-09-23.md` 已由直接接收的 Codex 記下本人原句、接收者與本集範圍；本輪 grep 於第 13 行讀回。不得再請本人重複裁決。M2 與既有驗收狀態保留，不在錄音中修改稿件。
2. 第 5 節不能用 delivery runner 本來會釋放鎖，推論主責人工沒有持鎖等待。主責本對話確曾手動持鎖，且本輪派工前實際釋放 `1fb6f048-6e1b-497a-93de-9753bb36697e`，回傳 `COWORK_SESSION_GUARD_RELEASED`、`drift=0`。人工協調失誤與兩個 consumer 重疊可以同時成立；目前不宣稱各自耗時占比。

範圍結論：本機定向驗證通過；沒有重寫 EP57、沒有重新同步 Notion、沒有啟動付費全稿審查。自然排程與真正耗時改善仍待下一次執行觀察，不宣稱全部流程已無風險。尚未實作 diff-only 重審與使用者通知回執，這兩項不可算成已修。

## 9. Claude 主導實作：diff 重審、狀態通知、隔離週五演練（2026-09-23 晚）

實作：本機 Claude Code（Opus 5.5 medium）。沒碰 `ep57/`、Notion 正文、raw、registry、口吻詞庫、雲端排程；沒 commit、沒 push、沒重啟服務。**沒改 `cowork-workflow.md`**，原因見 9.5。

### 9.1 修訂差異重審（`tools/run-podcast-delivery-job.mjs`、`tools/lib/revision-diff.mjs`）

- 每輪開審前，程式把 staged 三份（稿、標題、研究包）快照到 `data/delivery-jobs/<ep>/round-<k>/snapshot/`，並記下各檔 SHA 和「稿件與標題以外所有輸入」的 digest（`source_sha256`）。
- 被退件時，本輪完整原文（claude memo、codex review、claude final）複製到 `round-<k>/reviews/`，issues 原文也一起記下，整筆紀錄再算 `record_sha256`。attempt 編號在 repair 後會重用，所以原始 `claude-review-<n>.md` 可能被覆寫；封存副本不會。只封存本輪產生的檔案（依 mtime），避免舊輪同名檔冒充本輪。
- 下一輪什麼時候走 diff：前一輪被退件、封存完整，**而且**稿件與標題以外的輸入全都沒變（研究包、brief、原料、registry、錄音綁定都算在內），**而且**段落標題沒變。只要有一項不符就走全稿，原因寫進 `review_scope.reason`。
- 快照、封存原文或紀錄本身被改過：丟 `DELIVERY_REVIEW_BASELINE_TAMPERED`，發生在扣額度與叫模型**之前**。不會退回全稿（fail closed，也就是「檢查不過就擋住，不放行」）。
- diff 模式會產生 `round-<k>/revision-diff.md`，內容有：前輪 issues 原文、每處改動前後原文加上下各 3 行、當版行號，以及「事實敏感字串」。事實敏感字串＝**改動行上的所有數字**，連那行裡沒被改到的數字也列進去，因為句子一改，整句的事實都要重驗。
- 三份 brief（Claude 第二讀、Codex、Claude 最終確認）都加了同一段範圍說明：聚焦受影響段落，逐條確認前輪 issues 有沒有解決，不重新廣搜研究。凡是改到數字、代號、日期、公司或人名、持倉、因果或結論的句子，都要回研究包找出處、讀整段上下文；如果改動牽動論點或其他段落，就自行擴大到全稿。
- Codex 在 diff 模式下 ACCEPT，必須附 `changed_facts_verified:[{token,evidence}]`，涵蓋每一個事實敏感字串。少任何一個就丟 `DELIVERY_DIFF_FACTS_UNVERIFIED`，**不會進 Claude 最終確認**。
- 以下都沒變：仍是既有三步、沒有加第四個模型；兩方都要依當版 subject 重新簽名；自審重簽、所有機械 gate、兩輪額度都照舊（diff 不重置額度）。同版只差 Notion 的情況維持零模型續接。`accepted.review_scope` 被 `accepted_sha256` 綁住；錄前證據（`inspectDeliveryEvidence`）會另驗 diff 檔的 hash，diff 檔被改就失效。

### 9.2 卡關／完成通知（`tools/lib/production-notify.mjs`、tick、trigger）

- 通道沿用既有的 macOS 通知中心（`osascript`，跟 `podcast-card-trigger.sh`／`post-close-trigger.sh` 同一條），也沿用 `PODCAST_DISABLE_DESKTOP_ALERT`。沒有新增服務，也沒有取用任何 recipient。文字用 argv 傳，不拼進 AppleScript 原始碼。
- 每條 lane 一結束就送（`productionTick` 的 `onResult` 改成 await，外面包 try/catch）。所以稿件通知不必等圖卡跑完，通知出錯也不會改寫 lane 的結果。
- 稿件、圖卡分開各一則。訊息格式固定是：狀態｜負責｜缺件｜下一步。DELIVERED 會附 Notion 網址；網址缺漏就明寫「回執缺 Notion 網址」。負責人這樣分：來源綁定錯誤（`INPUT_BLOCKED`、`WRITING_BINDING_BLOCKED`）歸 Code；稿件或研究內容待修歸主筆；圖卡等上游時，列出未通過的 step。
- 去重：以 lane、集數、狀態、負責人、缺件、下一步、網址算一個 signature，同一個 signature 只送一次。過渡狀態（NOT_DUE、REVIEWING、RUNNING 等）不送，也不會重置去重。ALREADY_VERIFIED 跟 CARDS_VERIFIED 視為同一個狀態。
- 失敗處理：transport 失敗會記 `failed`，下一個 tick 重送同一則，最多 5 次；只重送通知，不重叫任何模型。每筆紀錄都寫在 `data/production-notify/log.jsonl`，並帶 `semantics: transport_accepted_not_read`。**sent 只代表本機通知中心收下了，不代表本人讀過。**
- tick 的出口碼：lane 卡關從 1 改成 4，tick 本身崩潰改成 3。trigger 只在「非 0 也非 4」時發通用警示。這樣 node 載入失敗（出口碼 1）仍會有通用警示；lane 卡關則交給逐則通知，不再每 10 分鐘重發一次通用訊息。
- 真機流程測試入口：`node tools/lib/production-notify.mjs --flow-test`。它先用 `wx` 建 marker 才送，所以最多只會送一次，標題是「韭菜之聲｜流程測試」。**我沒有執行這支**，留給主責做真機測試。

### 9.3 隔離週五演練（`tools/podcast-friday-drill.test.mjs`、`tools/delivery-drill-fixture.mjs`）

真的在跑的：`productionTick`、`runDeliveryJob` 全流程（快照、diff、封存、採用、receipt）、通知去重與重送；最後以負例實跑 `checkRecordingReady` 與 `checkFridayEvents`。
測試替身：Claude／Codex 模型、Notion client、通知 transport、cowork handoff inspector、錄前 gate 的執行結果。
所以這個演練**不代表** launchd 自然排程、真的 inspector 或真的內容品質。假的錄前 gate 並沒有繞過真的 checker：同一個隔離根目錄上，真的 recording-ready 不是 READY，真的 friday-events 是 BLOCKED。

演練順序：上游 INPUT_BLOCKED（稿、卡各通知一次，輪詢時去重）→ Codex 事實退件（全稿，通知附 issue 原文）→ 同版再跑一次 tick（零模型、零通知）→ 作者改一個數字並重簽自審（走 diff；三步都有跑、雙方簽當版；錄前 gate 替身跑一次；Notion 暫時故障，稿件通知比圖卡完成更早送出）→ Notion 恢復但 transport 失敗（DELIVERED、零模型；通知記 failed，內容帶網址）→ 下一個 tick 重送成功（零模型、零 Notion 寫入）→ 再一次 tick 去重。

```
$ node --test --test-timeout=30000 tools/podcast-friday-drill.test.mjs
✔ 週五隔離演練：上游卡關→退件→作者修訂→diff 審查→當版雙簽→採用→錄前 gate→Notion 暫故障→零模型續接→通知
✔ 快照或封存原文被改動：fail closed，不叫模型、不扣額度、不退回全稿
✔ 原料／研究包或段落結構變更走全稿；只有稿件數字變更才走 diff
✔ 小字串大事實：Codex 未逐一交代事實敏感字串就停在最終確認前；沒有數字的改動也不自動通過
✔ diff 模式不重置額度：兩輪退件後第三個版本仍停在 REPAIR_REQUIRED
✔ 通知：狀態改變才送、同狀態去重、失敗有上限重送、停用不冒稱送達、transport 例外不外洩
✔ macOS transport 以 argv 傳文字（引號不會變成 AppleScript 原始碼）；流程測試最多一次
ℹ tests 7  ℹ pass 7  ℹ fail 0  ℹ cancelled 0

$ node --test --test-timeout=30000 tools/podcast-friday-drill.test.mjs tools/run-podcast-delivery-job.test.mjs tools/run-podcast-production-tick.test.mjs tools/podcast-card-trigger.test.mjs tools/check-recording-ready.test.mjs
ℹ tests 92  ℹ pass 92  ℹ fail 0  ℹ cancelled 0  ℹ skipped 0
```

中間兩次失敗（照實記）：
1. 第一次跑整個檔卡了 107 秒。原因是演練裡 `pause: async () => {}` 只排 microtask，負責放行圖卡的 setInterval 一直輪不到執行。後來改成 5ms 的 setTimeout。
2. 「沒有數字的改動」這個案例第一次選錯行：被改的那一行本身就有 `1,234`。程式把它列進清單是對的，錯在測試的期望值。已改用真的沒有數字的一行，並另外加一個斷言：同一行上沒被改到的數字也要列入。

Mutation（一次只拿掉一個修法，只跑對應的測試；跑完用 `.bak` 還原，並比對內容與原檔一致）：

| mutant | 結果 |
|---|---|
| M7 快照／封存 hash 不符也不擋 | pass 0 fail 1 |
| M8 事實字串一律視為已驗 | pass 0 fail 1 |
| M9 研究包變更不升級成全稿 | pass 0 fail 1 |
| M10 通知不去重 | pass 0 fail 1 |
| M11 diff 不附上下文（context=0） | pass 0 fail 1 |
| M12 tick 先等圖卡、再跑稿件 | pass 0 fail 0 **cancelled 1**：20 秒逾時。理由正確：稿件通知要等圖卡，圖卡又要等稿件通知才會完成，形成死鎖 |

沒有做 mutation 的部分：trigger 出口碼 4 的分流（`podcast-card-trigger.test.mjs` 只測鎖）、`--flow-test` 的 CLI 本體。

### 9.4 實際發生的副作用（照實回報）

本機 launchd tick 直接跑工作樹裡的程式，所以 **20:14 那一輪已經用上新的通知程式，對 EP57 真的送出兩則 macOS 通知**（內容不是「流程測試」）：稿件 `INPUT_BLOCKED`、圖卡 `INPUT_BLOCKED`，兩則的 transport 結果都是 `sent`。
- 稿件那則的缺件內容是 `bytes 漂移 role=cowork_workflow expected=62335 actual=61438` 加上 SHA 漂移。也就是說，EP57 brief 綁住的 `cowork-workflow.md` 已經被改動過。這是本輪之前就存在的狀態：`data/delivery-jobs/ep57/latest.json` 的 mtime 仍是 19:12，本輪沒有寫它。
- 這兩則的負責人對應當時有錯：稿件寫成主筆，但 inspector 的下一步是「交程式修復」；圖卡沒有列出缺件。兩處已修正，所以**下一個 tick 會因為內容變了，各重送一則修正後的通知**。之後同狀態就去重，不再重發。
- 對照舊行為：舊版 trigger 在 RC=1 時每 10 分鐘就發一次「製作待修」。EP57 一直卡著，所以錄音期間本來就會一直收到。新版是每種狀態只送一次。

### 9.5 為什麼這輪沒改 `cowork-workflow.md`

它是 EP57 brief 綁住的輸入。9.4 已經證實，它被改一次就會讓 EP57 變成 INPUT_BLOCKED；使用者正在錄音，這時再改一次，只會讓 EP57 還要重新綁定的差異變大。建議主責在錄音結束、決定好 EP57 要怎麼重新綁定之後，再把下面這段加進「2026-09-23 EP57 減時修正」之後：

> 2026-09-23 後續：被退件後的下一輪，程式在來源、研究包、段落結構都沒變、而且前輪快照與封存原文都驗得過時，交給審查者精確 diff、上下文和未結 issues，聚焦受影響區域；改到事實、結構或論點時，審查者要自行擴大到全稿。兩方仍依當版 subject 重新簽名，gate 與兩輪額度不變；快照被改動就擋住，不退回全稿。稿件與圖卡狀態改變時，各送一則本機通知（狀態／負責／缺件／下一步，DELIVERED 附 Notion 網址），同狀態去重；紀錄只證明通知送出，不證明本人已讀。

### 9.6 真實剩餘邊界

- 事實敏感字串只抓阿拉伯數字。只改公司名、方向（賣超改買超但同一行沒有數字）、因果的句子，程式抓不到，只能靠 brief 要求審查者逐行讀、再靠兩方實質簽名。測試證明這種情況不會自動通過，但**不證明審查者真的會抓到**。
- 行數與改動大小從不決定放行，只決定審查者先看哪裡。「段落標題變了就走全稿」屬於保守的升級，不是正確性判斷。
- 上游 INPUT_BLOCKED 的通知只在 delivery 的時間窗內才會發（播出日 15–23 時）。窗外的上游卡關，走研究端既有的 post-close 警示。
- 殘鎖、第三個入口直接 import 的問題（§4）這輪都沒處理。
- 自然排程（EP58 週五無人值守）仍然沒有實跑過，這次演練不能拿來冒充。

### 9.7 對 Codex §8 原文的回應

1. 「第 6 節 M1 已不是需要本人再次回答的問題……不得再請本人重複裁決」：**concede**。我的 §6 寫在 owner-confirmation 落檔之前，已經過時；本輪沒有再提 M1。
2. 「不能用 delivery runner 本來會釋放鎖，推論主責人工沒有持鎖等待」：**concede**。§5 的初判 1 是用程式的行為去推論「人有沒有做某件事」，證據型態跟宣稱對不上。runner 會釋放 guard，這點成立；但主責確實手動持有過 guard（`1fb6f048…`、`COWORK_SESSION_GUARD_RELEASED`），兩件事可以同時為真。§5 的結論應該改讀成「runner 本身不是持鎖來源」，不能讀成「沒有人為持鎖」。
3. 沒有要 refute 的條目。

### 9.8 changed files 與精準測試指令

新增（位置都在 `docs/self-media/podcast/`）：`tools/lib/production-notify.mjs`、`tools/lib/revision-diff.mjs`、`tools/podcast-friday-drill.test.mjs`、`tools/delivery-drill-fixture.mjs`
修改：`tools/run-podcast-delivery-job.mjs`（diff 重審、`author` 進 base、證據驗 diff hash）、`tools/run-podcast-production-tick.mjs`（onResult 改 await 並接通知、出口碼 4／3）、`tools/podcast-card-trigger.sh`（通用警示只在非 0 且非 4 時發）
執行時產物：`data/production-notify/{state,log.jsonl}`（已由真 tick 產生，見 9.4）

```
cd docs/self-media/podcast
node --test --test-timeout=30000 tools/podcast-friday-drill.test.mjs
node --test --test-timeout=30000 tools/run-podcast-delivery-job.test.mjs tools/run-podcast-production-tick.test.mjs tools/podcast-card-trigger.test.mjs tools/check-recording-ready.test.mjs
# 真機一次：node tools/lib/production-notify.mjs --flow-test（第二次會回 already_sent）
```

## 10. Codex 實跑反例定點收尾（2026-09-23）

### 主責獨立驗收補記（2026-09-23T12:32:14Z）

Claude 本輪已退出成功。Codex 讀過通知模組與人工 delivery CLI 接線，確認人工執行的通知仍在 production lock 內；不同 lane 寫回前重新讀 state，同 key 使用序列佇列，不把圖卡與稿件排成同一隊。

本機獨立執行（不是引用 Claude stdout）：

```text
$ node --test --test-timeout=30000 tools/podcast-friday-drill.test.mjs
ℹ tests 12
ℹ pass 12
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
exit 0

$ node tools/lib/production-notify.mjs --flow-test
action: flow_test
outcome: sent
channel: macos-notification-center
semantics: transport_accepted_not_read
at: 2026-09-23T12:32:00.693Z
exit 0

$ node tools/lib/production-notify.mjs --flow-test
action: already_sent
prior.outcome: sent
exit 0
```

只送出一則明標「流程測試」的真機通知，第二次沒有重送。不代表本人已讀。演練中的模型、Notion 與部分驗收執行結果仍是 fixture，不能把 12/12 說成週五自然排程或內容品質已完成驗證。EP57 稿件、Notion、raw 與 registry 本輪均未修改。

結案範圍：本輪已重現的三項通知漏洞、差異重審與防重複消費接線完成。週五自然排程實證仍待當日產生；不以此報告宣稱 EP57 整集可錄或所有圖卡完成。

範圍：只改 `tools/lib/production-notify.mjs`、`tools/run-podcast-production-tick.mjs`、`tools/run-podcast-delivery-job.mjs`（CLI 區塊）、`tools/podcast-friday-drill.test.mjs`（新增 5 支）。沒碰 `ep57/`、正式 Notion、raw、registry；沒 commit、沒 push；沒在正式 runner 檔上注入 mutant。

### 10.1 逐點回應 `.tmp/ep57-flow-repair/codex-live-findings.md` 與收尾 brief

1. **通知 state 競態：concede。** 根因跟 Codex 說的一樣：舊版 `notifyLaneResult` 在 `await transport` 之前讀 state，送完再把整份舊 state 寫回去，所以另一條 lane 在這段期間寫進去的紀錄會被蓋掉。修法有兩處：
   - 寫回之前重新讀最新的 state，只改自己的 key。讀、改、寫三步中間沒有 `await`，所以同一個 process 裡不會被別的非同步工作插進來。
   - 同一個 process 裡按 key 排隊（`serialized`）：同 key 同時呼叫時，後到的要等前一個寫完，讀到紀錄就去重，所以 transport 只呼叫一次。不同 key（稿件、圖卡）不排同一隊，所以互不等待。跨 process 仍然靠正式入口原本的 OS 鎖，沒有另外建鎖系統。
   - 測試：「通知競態①跨 lane」「通知競態②同 key」。
2. **崩潰時沒有集號，結果被 quiet ignore：concede。** 還多找到一個同類情況：`INBOX_TRANSACTION_BLOCKED` 的結果同樣不帶集號。修法：
   - tick 與人工 CLI 都從 `episodeHintFromRegistry` 拿集號，它只接受通過 `loadEpisodeContract` 驗證的 registry active 集號。拿不到就是 null，通知標題寫「集數未能判定」、key 用 `<lane>:unresolved`、紀錄寫 `episode_resolved:false`，不冒用任何集號。
   - 出口碼改由 `tickExitCode` 決定：卡住的 lane 全部已回報才回 4，也就是 shell 不再發通用警示；只要任何一條是 ignored、send_failed、notify_error，或失敗次數已達上限而被去重，就回 3，由 shell 發通用警示。這樣 quiet ignore 不會被當成已通知。
   - **人工 delivery CLI：concede，確實需要接上。** 舊版 CLI 完全不送通知，但排程只在播出日 15–23 時才會跑 delivery，所以窗外人工修好或修壞的結果都不會有人收到。現在 `--repair` 和不帶參數的執行都走 `runAndNotify`，跟排程共用同一個通知入口和同一份去重 state：成功、卡關、崩潰都回報，崩潰後照樣 throw（exit 2）。回報寫到 stderr，所以 stdout 的 JSON 格式不變。`--check` 是唯讀，所以不送通知、也不寫 state。
3. **停用被當成已送達：concede。** 現在 `macosTransport` 會帶 `transport.disabled`。上一次是 disabled、而且現在仍停用，就去重，不會每個 tick 都寫一筆 log。取消停用之後，同一個狀態會真的送一次，送出後才開始去重。停用期間不重試 transport。
4. 「前一輪測試 timer 飢餓」：依 brief，已經修過，這輪不重修。

### 10.2 真實測試輸出（本機一次）

```
$ node --test --test-timeout=30000 tools/podcast-friday-drill.test.mjs
✔ （原 7 支，同 §9.3）
✔ 通知競態①跨 lane：圖卡 transport 未完成時稿件先寫 state，圖卡後寫不得蓋掉稿件紀錄；稿件不等圖卡
✔ 通知競態②同 key 同時通知：transport 只呼叫一次，後到者去重
✔ 崩潰沒有集號：用已驗 registry 集號回報；判不出集號就明寫未能判定；沒回報時出口碼交給 shell 通用警示
✔ 人工 delivery 入口走同一個通知：成功與崩潰都回報，崩潰照樣 throw
✔ 停用期間不反覆記錄；取消停用後同狀態正常送一次
ℹ tests 12  ℹ pass 12  ℹ fail 0  ℹ cancelled 0

$ node --test --test-timeout=60000 tools/run-podcast-production-tick.test.mjs tools/run-podcast-delivery-job.test.mjs tools/podcast-card-trigger.test.mjs
ℹ tests 30  ℹ pass 30  ℹ fail 0  ℹ cancelled 0
```

兩支競態測試的負例：把整個 `tools/` 複製到 `mktemp` 目錄，只改副本；正式檔沒有動。每支 mutant 先確認副本內容真的改了，再只跑兩支競態測試。
| mutant（只在隔離副本） | 結果 |
|---|---|
| A：寫回用 transport 之前讀的舊 state（Codex 重現的原始行為） | ① ✖、② ✔ |
| B：拿掉同 key 排隊 | ① ✔、② ✖ |

兩支 mutant 都只被對應的那一支測試打紅，所以兩支測試各自守住一件事，沒有互相代替。副本已刪除。

### 10.3 還沒有的證據（照實講）

- **自然排程沒有證據**：新的通知程式還沒經過 launchd tick 實跑。`data/production-notify/` 最後一次寫入是 20:14:35，時間早於本輪修改。EP58 週五無人值守的流程也還沒跑過。
- **本人讀過通知沒有證據**：`sent` 只代表 macOS 通知中心收下了。
- **exit 3 → shell 通用警示這段**：只測了 `tickExitCode` 的回傳值；shell 分流沒有實跑過。`podcast-card-trigger.test.mjs` 只測鎖。
- **一處刻意保留的重複警示**：如果某個卡關狀態不在分類表裡（classify 回 null），每個 tick 都會回 3，shell 每 10 分鐘會發一次通用警示。這等於舊行為，我選擇讓它吵，而不是讓它安靜漏掉。
- `--flow-test` 真機通知仍然留給主責執行；我沒有跑。

### 10.4 changed files 與指令（本輪）

`tools/lib/production-notify.mjs`、`tools/run-podcast-production-tick.mjs`、`tools/run-podcast-delivery-job.mjs`、`tools/podcast-friday-drill.test.mjs`

```
cd docs/self-media/podcast
node --test --test-timeout=30000 tools/podcast-friday-drill.test.mjs
```

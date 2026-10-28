# 修復分工 — Round 2 (Claude)

範圍：1) 修 `check-ep-deliverables.test.mjs` 5 個 `segment_contract` fail 根因；新增 EP55 開場詞正負測試＋`build-cowork-brief.test.mjs` 開場讀序 regression。2) 唯讀互審 root 改的 `run-podcast-card-job.mjs`／test。無 commit/push，未動排程、未動 Cowork 檔案、未動 ep54、未叫其他模型。

---

## 一、5 個 segment_contract fail 根因

**不是 validator 壞，是 fixture／template 落後於 canonical 契約。**

`check-ep-deliverables.mjs`（episode<50 分支）用 `episode-types.json` 的 `segment_roles` 當 canonical，跟 manifest 的 `segment_contract`（legacy projection）做 exact `JSON.stringify` 比對（`lib/episode-contract.mjs:303-310` `assertLegacySegmentProjection`）。測試的 `createEpisode()` fixture 是從 `tools/ep-deliverables.{wed,fri}.template.json` 讀 `segment_contract` 塞進假 manifest（`check-ep-deliverables.test.mjs:136-146`）。

兩邊 n=2/n=3 的 `note` 已經對齊，但 n=1（大盤週報）還留著舊的「預設 30–45 秒，硬上限 3 分鐘」——這正是 Round1 在 `episode-workflow.md` 清掉、`editorial-method.md`／`production-guideline.md` 已於 09-11/12 對齊的那條三分鐘殘文，唯獨兩份 template.json 沒跟上：

```diff
# ep-deliverables.wed.template.json n=1 note
- 大盤週報｜市場劇本（預設 30–45 秒，硬上限 3 分鐘）
+ 大盤週報｜依本週盤勢原因與下週情境安排，無三分鐘或900字硬上限；週三含族群榜與數據支持的定調

# ep-deliverables.fri.template.json n=1 note
- 大盤週報｜市場劇本＋必要行事曆（預設 30–45 秒，硬上限 3 分鐘）
+ 大盤週報｜市場劇本與必要行事曆，依內容估時；無三分鐘或900字硬上限，不套週三族群定調LOCK
```

跟 `episode-types.json` 逐字核對過 n=1/n=2/n=3 三段，改完只差這兩處。**只改了這兩份 template.json（非 test/fixture 邏輯，也非 episode-types 真契約，也非 check-ep-deliverables.mjs 本身）**——template.json 是 `check-ep-deliverables.mjs:384` 明文指的人工補件來源（`manifest 缺 segment_contract...從 tools/ep-deliverables.<slot>.template.json 補`），本來就該跟 canonical 同步，drift 屬於這輪授權範圍內的「fixture 或 template 與 canonical type 漂移」。

**改前**：29 tests / 24 pass / 5 fail（全部同一句 `deliverables.json segment_contract 與 canonical episode type 漂移`，涵蓋 EP42 wed／EP40 fri／EP41 wed 三個 fixture）。
**改後**：`node --test check-ep-deliverables.test.mjs` → 29/29 pass；漂移偵測本身沒被鬆掉——`legacy segment_contract 漂離 canonical episode type 必須 fail closed` 這支負例測試仍過（我改完後刻意重跑確認，仍抓得到真的 drift）。

## 二、新增 EP55 開場詞正負測試（`check-ep-deliverables.test.mjs`）

加了兩支：
- `EP55 固定開場詞正負：大家好過，各位好被結構 gate 擋` — createEpisode(55,'wed') 預設稿（大家好）過；把開場行換回「各位好」→ `✗ draft 缺固定開場詞（須為「大家好…」）`。
- `EP54 固定開場詞維持各位好，不因 EP55 新規則回改舊稿：各位好過，大家好被擋` — 鎖住 EP54 這條分支邊界不會被 EP55 的新規則污染。

**Mutation 驗過有牙**：把 `check-ep-deliverables.mjs` 的 `episode >= 55` 暫改 `episode >= 56` 重跑，這兩支新測試中的 EP55 那支立刻紅（`✗ draft 缺固定開場詞（須為「各位好…」）`，因為分支邊界被我動過，`episode===55` 落到 else branch）；改回原檔後 `git diff --stat` 確認位元組級復原，兩支測試轉綠。

## 三、build-cowork-brief.test.mjs：開場不依上集決定 regression

加進既有的 `EP55 口吻讀序分 phase` test（`build-cowork-brief.test.mjs:3233`）尾段，跟同一支 test 已有的其他 writing-phase 斷言放一起：

```js
assert.match(readOrders.writing, /第一項只入記錄，不用來預測或決定本集開場/u)
assert.match(readOrders.writing, /開場一律固定招呼語「大家好，歡迎收聽韭菜之聲，我是奎叔。」/u)
assert.equal(
  /依第一項.{0,6}決定.{0,10}開場/u.test(readOrders.writing),
  false,
  'writing 讀序不得再讓上一集回看結果去預測或決定本集開場',
)
```

**Mutation 驗過有牙**：把 `build-cowork-brief.mjs` 的 writing 讀序字串暫時改回 Round1 修之前的舊句「…摘三到五行寫進本集 cowork/review.md，並依第一項決定本集開場寫法」，重跑這支 test → 紅（`AssertionError: 第一項只入記錄，不用來預測或決定本集開場` 沒匹配到）；改回原檔、確認 `git diff --stat` 無殘留，重跑轉綠。

**只改了 test 檔**，`build-cowork-brief.mjs`／`check-ep-deliverables.mjs` 兩支正式 `.mjs` 全程沒動（mutation 測試用完即還原，還原後跟改動前 `git diff --stat` 位元組一致）。

全套跑過：`check-ep-deliverables.test.mjs` 29/29、`build-cowork-brief.test.mjs` 148/148、`run-podcast-card-job.test.mjs` 17/17（見下）、`ep-deliverables.check-all.test.mjs` 22/22、`cowork-style.test.mjs` 12/12、`podcast-canonical-wiring.test.mjs` 4/4——合計本輪碰過的檔全綠。

`gate-inventory.test.mjs` 有 2 個 pre-existing fail（`check-industry-map-curriculum.mjs`／`lib/weekly-scorecard-dividend.mjs` 存在但未進版控），跟這輪動的東西無關（不是 segment_contract、不是開場詞、不是 card job），沒有處理，列在這裡供 root 知悉。

---

## 四、唯讀互審：`run-podcast-card-job.mjs` + test

**方法**：不改這兩檔，用 `/tmp` 下的獨立 probe 腳本（fixture 手法完全照抄 `run-podcast-card-job.test.mjs` 的 `fixture()`/`pass()`），import 真正的 `runCardJob`/`cardSubject` 實測，不動 ep54、不動任何 repo 內檔案。全部可重現，指令附在下面。

現有 test（17 支）先跑過確認 baseline 全綠，才開始找洞——不是看程式碼猜，是找得到才寫。

### 發現 1（中高）：「保護來源」清單有兩份，彼此不同步，NOOP 重驗看不到其中兩個檔

`snapshot()`（mjs:62-69，模型執行期間 before/after 比對用）保護的固定檔案：
```
recording-binding.json, market-pack.json, recording-market-pack.json, sector-board.json,
editorial-intake.preclose.json, editorial-intake.postclose-delta.json,
cowork/brief.research.json, cowork/staged/research-pack.md
```

`cardSourceSnapshot()`（mjs:40-46，NOOP 重驗用來判斷「來源沒變、可以跳過模型」的 `sourcesSame`）保護的固定檔案：
```
cowork/brief.research.json, cowork/staged/research-pack.md, editorial-thesis.md,
market-pack.json, recording-market-pack.json, sector-board.json, editorial-intake.postclose-delta.json
```

兩份對照：`recording-binding.json` 和 `editorial-intake.preclose.json` **只在 `snapshot()` 裡**，不在 `cardSourceSnapshot()`。這代表：
- 模型執行「當下」如果這兩個檔被動，`before`/`after` diff 抓得到（測試 `原先不存在的recording binding被新建會偵測到` 證實這條路有效）。
- 但如果這兩個檔是在**兩次 `runCardJob` 呼叫之間**（不是同一次執行期間）出現或改變——例如卡片先驗過，錄音流程隔天才寫入 `recording-binding.json`——NOOP 路徑完全看不到，會直接回 `ALREADY_VERIFIED`，不重驗、不叫模型。

**實測（`/tmp/card-job-probe/probe1.mjs`，可重跑，只用 mkdtemp 隔離目錄，不碰 ep54）**：
```
r1.status CARDS_VERIFIED
r2.status (after recording-binding.json appeared between runs) ALREADY_VERIFIED
r3.status (after editorial-intake.preclose.json created)        ALREADY_VERIFIED
r4.status (after editorial-intake.preclose.json content changed) ALREADY_VERIFIED
```
對照組（`probe2.mjs`）：改 `editorial-thesis.md`（兩份清單都不包含 `recording-binding.json`/`preclose` 但 `cardSourceSnapshot` 確實包含 `editorial-thesis.md`）→ 正確觸發模型重跑（`Error: MODEL_CALLED_UNEXPECTEDLY`，證明這條防線本身是有效的，兩份清單不同步不是我的 probe 手法有問題）。

**建議**：把兩份清單合成一份共用常數（或至少 `cardSourceSnapshot()` 補上 `recording-binding.json`／`editorial-intake.preclose.json`），否則「錄音已綁定」「盤前情報已更新」這兩個訊號可以在卡片已驗證後悄悄出現，NOOP 完全不知情。

### 發現 2（中）：`verifyGates()` 與 `output_sha256` 之間有 TOCTOU，單次呼叫可回傳「假的」CARDS_VERIFIED

流程順序（mjs:187-195）：
1. 用 `subject`（模型收工當下的圖片雜湊）核對 `good = ... && subject === cardSubject(...)` —— 這時候核對通過。
2. **然後**才跑 `await verifyGates()`（4 支外部 gate 各自 spawn 子程序，`check-card-source-alignment`／`check-card-process`／`check-visual-signoff`／`check-card-qa`）。
3. **再之後**才 `result.output_sha256 = cardHashes(...)`——重新讀一次現在的檔案雜湊。

第 2 步跟第 3 步之間，如果任何東西動了圖檔（另一個並行程序、或某支 gate 工具本身有寫入副作用），`good` 早就在第 1 步鎖定為 true，不會回頭重查；`output_sha256` 卻是第 3 步「當下」重新量的——兩者可能對不上，但 `status` 仍然是 `CARDS_VERIFIED`。

**實測（`/tmp/card-job-probe/probe3.mjs`）**：讓注入的 `check-card-qa` gate 在被呼叫時順手改一張已簽核的圖：
```
status: CARDS_VERIFIED
signed subject line:                        CARD_SUBJECT_SHA256: df105d80...4e52fd
persisted output_sha256["friday_carousel/1.png"]: 8184c719...4803f415
actual on-disk sha256 now matches persisted output_sha256: true   ← 對得上「現在」的檔，對不上「簽核當下」的 subject
```
也就是說：Claude／Codex 簽的是 `df105d80...`，但這次呼叫回傳並持久化的 `CARDS_VERIFIED` 記錄，實際綁的是被中途動過手腳、誰都沒看過也沒簽過的 `8184c719...`。

**下一次呼叫會自我修正**（`probe3b.mjs`）：緊接著再跑一次 `runCardJob`，因為 `prior.output_sha256` 跟現在的檔案雜湊一致（沒再變），但 `signedReview` 拿「現在的 subject」去比對簽名文字，對不上 → 第二次呼叫回 `OUTPUT_CHANGED_REVIEW_REQUIRED`。**但第一次呼叫當下回傳、寫進 `latest.json` 的那筆 `CARDS_VERIFIED` 記錄本身就是假的**——如果任何下游（排程、handoff 檢查、或人）信任「這次呼叫回傳 CARDS_VERIFIED」而不是每次都重新整個重跑一遍 `runCardJob` 再看結果，就會在那一個 tick 誤信未經簽核的內容。

**建議**：`verifyGates()` 跑完後、寫 `output_sha256` 之前，補一次 `subject === cardSubject(...)` 的重驗；對不上就把 `status` 降級（例如 `OUTPUT_CHANGED_REVIEW_REQUIRED`），不要讓「模型簽核當下」與「最終持久化雜湊」之間留這段沒人看的窗口。

### 查過但沒發現問題的角度

- **卡面雙方簽核順序**：`signedReview(codexReview, subject) && !signedReview(claudeReview, subject)` 只在「Codex 簽對、Claude 沒簽對」時才叫 Claude 補簽——這跟 pipeline 固定順序（Claude 先產出，Codex 後審且可能改圖）一致，不是漏了反向情境；`claude-review-{attempt}.md` 若 Claude 事後不簽，最終 `good` 判斷仍然要求兩邊都對得上 `subject`，測試 `最後Codex改圖必須Claude再確認，沒簽新版本不得交付` 已經鎖住這條，我另外用 probe 重跑過確認一致。
- **並行 Cowork 口吻修改互不干擾**：`snapshot()` 刻意不含 `draft.md`／`cowork/staged/broadcast-script.md`（comment 明講「Recording adoption may legitimately update draft/title in parallel」），`research-pack.md` 只在研究階段被寫、寫稿/卡片階段只讀（grep 全部 callsite 確認），不會被 Cowork 的口吻潤稿並行寫入，沒找到干擾路徑。
- **摘要碰撞**：`digest()`/`cardSubject()` 都是雙層 sha256，且輸入都先 `sort()` 排序過的 relative path，碰撞在密碼學上不可行；`cardHashes()` 用 `Set` 去重是把「不同 role 指到同一張圖」的邊界情況合併成一筆，這是既有設計（不同 role 本來就各自在 `inspectCardSets` 用自己的 descriptor 算張數），沒找到可利用的碰撞路徑。`signedReview()` 用字串 `includes` 比對，理論上模型可以不看圖就抄一句 `CARD_SUBJECT_SHA256: ...` 進審核文——這是全庫「簽核=文字比對」共通的信任假設，不是這支檔案新引入的洞，沒有另外列成新 finding。
- **OS lock／並發呼叫本身**：`--check` 以外的路徑錯誤訊息明講「正式執行由排程與 OS lock 保護」——這支檔案自己沒做鎖，是刻意交給外層排程器，不在這支檔案的職責範圍內，沒有列為 finding。

### 未解問題

- 兩個 finding 都還沒有回歸測試釘住（照 brief 要求，不代 root 編輯 `run-podcast-card-job.mjs`／test，只描述重現方式）。建議 root 在 `run-podcast-card-job.test.mjs` 補：(a) `recording-binding.json`/`editorial-intake.preclose.json` 在兩次呼叫之間出現時必須不是 `ALREADY_VERIFIED`；(b) `verifyGates()` 期間圖檔被動過時，`status` 不應該是 `CARDS_VERIFIED`。
- 沒有查兩份清單分裂是否為「刻意」設計（例如是否有其他機制在別處保護 `recording-binding.json` 的跨次一致性）——我只確認了這支檔案自己沒有；如果 root 認為別處已經覆蓋，麻煩明講在哪。

---

**責任**：以上第一部分（template.json 兩處修正＋兩支新回歸測試）由 Claude 主筆並自跑／mutation 驗證；第二部分是唯讀互審，兩個 finding 都附可重跑的隔離 reproduction，未動 `run-podcast-card-job.mjs` 或其 test 本身，請 root／Codex 決定是否採納建議與是否要補回歸測試。

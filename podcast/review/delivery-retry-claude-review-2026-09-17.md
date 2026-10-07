# Claude 複驗：F1/F2/F5/F7/F10 修復（本機未提交）｜2026-09-17

reviewer：由 `scripts/launch-claude.sh --local --print` 呼叫的 Claude（依 brief；不自稱模型名，供應商身分本輪無獨立收據）
methodology：`local-source-and-tests`＋隔離拷貝 mutation（`fixprobe/tools-pristine*`，只拷 `podcast/tools/`，14 MB，不含 raw）；**零 live／Cowork commit／VM／launchd 證據**
只讀正式檔；產物全部在本目錄：`fix-runner-tests*.log`、`fix-podcast-runtime.log`、`fixprobe/probes2.test.mjs`＋`probes2*.log`、`fixprobe/mutate*.sh`＋`mutate*.log`＋`mut*-*.log`
上一輪：`claude-review.md`（F1–F11）、`codex-response.md`

---

## 0. 結論

| 項目 | 裁決 | 一句話 |
|---|---|---|
| F1 note 邊界 | **ACCEPT（以 02:43 版 `e555a89c…` 為準）** | 02:40 版 `d41a281f…` 只做 `> ` 引用，**只保護 delivery 自己的錨定 regex**；真正的 inspector 走 `lib/cowork-editorial-review.mjs:23` 的**無錨定** `extractFencedBlocks`，引用行照樣被數成 fence（Q1 首跑：`出現 2 個`）。主 agent 於 02:43 加 `replaceAll('`','&#96;')` 後 Q1 三組全部 1 block，測試也改成直接呼叫 `validateCoworkSelfReview` 斷言 `ok===true`，mutation M8 拿掉實體化即紅 |
| F2 same-version 等待／每集兩輪 | **ACCEPT** | `awaiting_revision` 只在明確 REJECT 設；同版 3 次輪詢 models 不增；技術失敗不設 flag 照原上限重試；attempts 跨版本累加、上限 2；M2／M4／M7 三支 mutant 各自被不同測試殺 |
| F5 producer 入口＋每步前查錄後標記 | **ACCEPT** | 兩檔 × {合法 JSON／壞 JSON／dangling symlink} × 三個 writer 全 throw 且 child 零呼叫；check 計畫照跑；步驟間出現也停（M3／M5 殺） |
| F7 收尾註解引 G4、錯訊息對齊 | **ACCEPT** | `check-ep-deliverables.mjs:337-343` 註解引 `voice-lexicon-奎叔.md` G4；G4 表格原文「收尾只有：…下禮拜X見」（L194）；錯訊息 EP55+ 印「下禮拜X見」；未新增「禮拜X見」不帶「下」；M6 還原 regex 即紅 |
| F10 delivery test 接進 `test:podcast-runtime` | **ACCEPT** | `package.json` 清單第 7 支；全套 284 → 302 |
| **已測 code 範圍打分** | correctness 10 / regression-safety 10 / coverage 10 | 只指上表六檔在隔離 fixture 下的行為；**live-readiness、Cowork 真實 commit／CAS、EP55 真實 `REPAIR_REQUIRED` 狀態、自然排程一律未驗，不在 10 分內** |

上一輪我的 F2 建議「attempts 每個 input version 各自計數」與 `cowork-workflow.md` L131「每集最多兩輪付費互審」及 L133 新增段衝突，**撤回**；本輪按 canonical 驗。

---

## 1. 六檔 SHA256（複驗期間主 agent 改了兩次 runner、三次 test；最終值見文末「最終收據」）

| 檔案 | 02:40 首讀 | 02:43 終讀 |
|---|---|---|
| run-podcast-delivery-job.mjs | `d41a281f…`（24547 B，只有 `> ` 引用） | `e555a89c…`（加 `&#96;` 實體化） |
| run-podcast-delivery-job.test.mjs | `23e0b0d3…` | `22bc6a45…`（加 validateCoworkSelfReview 斷言） |
| run-cowork-handoff.mjs | `ec190eba…` | 同 |
| run-cowork-handoff.test.mjs | `eef5c760…` | 同 |
| check-ep-deliverables.mjs | `aa0f5033…` | 同 |
| package.json | `3bd85cf9…` | 同 |

self-media repo HEAD 仍 `5e9de6e`；四支 run-* 仍 `??` 未追蹤，`check-ep-deliverables.mjs`／`package.json` 為 `M`。上一輪 F8（該檔夾帶 09-12／09-14 hunk）仍成立，未分拆。

## 2. 實跑命令

| cwd | 命令 | exit | 結果 |
|---|---|---|---|
| podcast | `node --test tools/run-cowork-handoff.test.mjs tools/run-podcast-delivery-job.test.mjs tools/check-ep-deliverables.test.mjs` | 0 | tests 93 / pass 93 / fail 0（前輪 86 → 93，+7） |
| self-media | `npm run test:podcast-runtime` | 0 | tests 302 / pass 302 / fail 0（前輪 284 → 302；delivery test 已在清單內） |
| fixprobe | `node --test probes2.test.mjs`（隔離探針，正式 tools 唯讀 import） | 0 | 3/3，輸出 `probes2.log`（對 d41a28）、`probes2-rerun.log`（對 e555a8） |
| fixprobe | `bash mutate.sh`（7 mutant，對 d41a28） | — | 見 §4 |
| fixprobe | `bash mutate2.sh`（2 mutant，對 e555a8） | — | 見 §4 |

每條皆 < 10 s，無超時。

## 3. 逐項證據與原文交鋒

### F1 · 引用是否仍可污染 machine fence？
- **02:40 版：可以。** `deliveryInputs` 的 fence regex（`run-podcast-delivery-job.mjs:54`）有 `^` 多行錨定，`> ```cowork-self-review` 不中；但 Cowork 狀態機真正讀的是 `check-cowork-staged.mjs:184-191` → `validateCoworkSelfReview` → `extractFencedBlocks`（`lib/cowork-editorial-review.mjs:23`：`` new RegExp('```' + tag + '[ \\t]*\\r?\\n([\\s\\S]*?)```', 'gu') ``，**無 `^`**）。Q1 首跑三組：
  - `fence-lf`：note 後 validator `review.md 出現 2 個 ```cowork-self-review fenced block`
  - `fence-u2028`：同上（split 已含 `  `，但無錨定 regex 根本不管行首）
  - `tag-at-eol-no-close`（issue 只寫「review.md 缺 ```cowork-self-review」）：note 後 1 block；**Cowork 之後正常 append 新自審 → 2 block**，且第一個 block 內容是 Code 的引用文字＋Cowork 新 block 開頭被吞掉
  - 這正是上一輪 F1 的後果換了一條路：delivery digest 沒變（`deliveryDigestUnchanged:true`），但 `inspectCoworkHandoff` 會回 `WRITING_REVIEW_REQUIRED`。正式測試看不到，因為 fixture 的 `inspect` 是注入的常數（`review.md` fixture 註解自己寫「inspector is injected」）。
- **02:43 版：關閉。** `replaceAll('`','&#96;')` 讓 review.md 內來自模型的文字不可能含反引號；DELIVERED note 裡插值的 `page_url`／`page_id`（外部來源）同樣經過 note()。Q1 重跑三組 note 後皆維持 1 block；`tag-at-eol-no-close` 組 Cowork 再 append 一份後為 2 block 是探針自己放了兩份（合法「須唯一」），非缺陷。
- 測試層：新 test 用完整 schema 的自審 block、真 `validateCoworkSelfReview`、斷言 note 前後 `ok===true`。M8 拿掉實體化 → 該測試紅。**witness 已放在不變式所在層。**
- 對 Codex 原文「應讓機器回饋維持不會被識別成有效契約的格式；原始 issues 可保留在 JSON 證據」——**採用且已落地**：`state.review_issues` 存原字串（`assert.deepEqual(result.review_issues, rejectIssues)`），review.md 只有實體化引用。
- 備註（非缺陷）：M9 只留實體化、拿掉 `> ` 引用 → 全綠。引用現在對 fence 不變式是**被支配的守衛**，測試釘不住它；留著是給人讀的，不是 gate。

### F2 · same-version 等待是否誤阻技術恢復？budget 是否真守每集兩輪？
- `:184 if (state.awaiting_revision && !state.accepted) return state`，flag 只在 `:222`／`:239`（明確 REJECT）設；技術失敗（`*_FAILED`／`*_INVALID`）不設。
- Q2a：v1 REJECT → `[WRITING_REVIEW_REQUIRED, attempts 1, awaiting true]`；同版再輪詢 attempts 仍 1、models 不增。改稿 v2、claude-review 技術失敗 → `attempts 2, awaiting null`；同版再輪詢 → `REPAIR_REQUIRED`（上限到）。models 合計 3（2＋1）。
- Q2b：v1 技術失敗（attempts 1，無 flag）→ 同版重試得 REJECT（attempts 2）→ Cowork 改 v2 → `REPAIR_REQUIRED`，零 review。**這是 canonical「每集兩輪不隨改版重置」的直接後果**：技術失敗與編輯退稿共用同一個 2。Codex 原文「模型／傳輸失敗仍以原本兩輪上限重試」與此一致；我不再主張每版 reset。
- 正式測試：同版 3 次輪詢 models=2、steps deepEqual；兩個不同版本都退稿 → 第三版 REPAIR_REQUIRED、models=4；技術失敗 3 次 → REPAIR_REQUIRED、models=2；final Claude REJECT 也 awaiting。
- 對 Codex 原文「REJECT 路徑每輪實際呼叫兩個模型，不應稱退稿每輪一定支付三次」——**確認**（Q2 每個 REJECT 輪 models +2）。
- 未變（P3，非本輪範圍）：進入 `REPAIR_REQUIRED` 時 `:196` 直接 return，**不呼叫 note()**，review.md 沒有任何一行告訴 Cowork 預算已盡（Q2a `noteToCoworkOnRepair:false`）；Cowork 只看得到上一輪的退稿反證。

### SOURCE drift 還會擋嗎？accepted retry／Notion 續接有無回歸？
- `:242` `!unchanged()` 與 `:258` `DELIVERY_ACCEPTANCE_DRIFT` 未動；正式測試 `mutateInput` → `WRITING_REVIEW_REQUIRED`、無 draft、無 remote write。
- Notion 失敗 → `DELIVERY_REPAIR_REQUIRED` → 修好後 `DELIVERED`、models 仍 3；Cowork 重佔 guard → `WAITING_COWORK` → 之後 `DELIVERED` 不重叫模型。`:184` 的 `!state.accepted` 條件保證 accepted 狀態不會被 awaiting 短路（accepted 與 awaiting 在同一版本內互斥：final REJECT 拋錯前不會設 accepted）。

### 錄音出現時會否採用？
- Q3（真 `inspectCoworkHandoff`，合法 `recording-completed.json`）：`RECORDED_PROTECTED`、models 0、無 draft。
- Q3b：接受後 Cowork BUSY → `WAITING_COWORK`；接著出現 `recording-binding.json` → 下一 tick 真 inspector 回 `RECORDED_PROTECTED`、不 adopt、remoteWrites 0。
- 正式新增測試：recording-ready gate 期間出現 `cowork/recording-completed.json` → `DELIVERY_INPUT_CHANGED_AFTER_GATE`，無 Notion、無 receipt。機制核對（Q4 探針 `fixprobe/probe-q4.mjs`）：`deliveryInputs` 第 42 行的檔案集合已含 `${ep}/cowork/recording-completed.json` 與 `${ep}/recording-binding.json`，marker 一出現 `unchanged()` 即 false；`check-recording-ready.mjs` 本身不讀 marker（grep 零命中），擋的是 runner 的 `:242/:258/:266/:276` 四道 unchanged 檢查。
- 剩餘 TOCTOU：各 unchanged 檢查與緊接的 adopt／Notion 呼叫之間（毫秒級），marker 出現不會被擋——既有、非本輪。

### F5 · producer 邊界
- `run-cowork-handoff.mjs:249-260`：`mutating` 由「任一步含 `--write` 或 tool 名 `^(prepare-|promote-)`」決定；`protectRecording` 在進入與每步前各跑一次；`lstat` 非 ENOENT 錯誤也 fail。dangling symlink 走 `lstat` 成功 → present → fail，壞 JSON 同。
- 正式測試兩支（03:17 新增在 handoff test L23-66）全綠；M3（拿掉迴圈內那次）只殺「步驟間出現」、M5（`mutating=false`）殺兩支——歸因分得開。
- `--mode check` 計畫（`check-cowork-brief.mjs --check`）在 marker 存在時照跑（測試 L42-44）。

### F7
- `check-ep-deliverables.mjs:337-343`：註解 `EP55+ follows voice-lexicon-奎叔.md G4's owner-approved fixed outro; nextDay still comes from slot`；G4 段（`voice-lexicon-奎叔.md:185` 起）L194 原文「收尾只有：『韭菜之聲，祝大家買進就漲停，賣出就跌停。我是奎叔，下禮拜X見。』」。錯訊息 `須說「${episode >= 55 ? '下禮拜' : '星期'}${nextDay}見」`。
- 未加「禮拜X見」不帶「下」（regex `(?:下禮拜|(?:下)?星期)`），與 brief 一致。
- Codex 上一輪裁決「以根詞庫 G4 固定收尾為準，舊 review 的日常語意異議不再作阻擋」——**接受**；我上一輪要求的「程式旁引詞庫」已做，F7 分歧結案。

### F10
- `package.json` `test:podcast-runtime` 第 7 支 `podcast/tools/run-podcast-delivery-job.test.mjs`；實跑 302/302。

## 4. Mutation（隔離拷貝；基準線 4 紅是拷貝缺 podcast root 的路徑型測試，每支 mutant 記「新增哪些紅」）

基準線紅集合（兩次拷貝相同）：`real EP39 wed remains PASS`、`EP50+ deliverables checker 實際消費 current manifest`、`EP51 dated card descriptors`、`real production CLI rejects replay`。

| mutant | 改動 | 新增紅測試 | 裁決 |
|---|---|---|---|
| M1（對 d41a28） | note 不引用 | `review feedback cannot inject a second self-review…` | KILLED |
| M2 | 刪 `:184` awaiting 短路 | `same rejected version waits…`＋`final Claude rejection also waits…` | KILLED |
| M3 | 刪迴圈內 `protectRecording()` | `錄完聲明在 prepare 步驟間出現…` | KILLED |
| M4 | `attempts: 0`（每版 reset） | `same rejected version waits…`＋`two distinct rejected versions retain the episode cap…` | KILLED |
| M5 | `mutating = false` | F5 兩支 | KILLED |
| M6 | EP55+ regex 還原 `(?:下)?星期` | `EP55+ accepts owner 下禮拜 form…` | KILLED |
| M7 | Codex REJECT 不設 `awaiting_revision` | `same rejected version waits…` | KILLED |
| M8（對 e555a8） | 拿掉 `replaceAll('`','&#96;')` | `review feedback cannot inject…` | KILLED |
| M9（對 e555a8） | 只留實體化、拿掉 `> ` 引用 | 無 | SURVIVED（被支配，非死碼；見 F1 備註） |

每支 mutant 先 `cmp` 確認檔案真的變了才跑；原始輸出 `mut-*.log`／`mut2-*.log`。

## 5. 剩餘問題（全部 P3 或範圍外，不擋 ACCEPT）

1. **REPAIR_REQUIRED 無 Cowork 面回饋**（`:196` 直接 return 不 note）——既有；Cowork 看不出預算已盡。
2. **fence 概念兩套 regex**：`run-podcast-delivery-job.mjs:54`（錨定）與 `lib/cowork-editorial-review.mjs:23`（無錨定）對「什麼是 fence」定義不同；這次靠 note 端消滅反引號堵住，但任何未來 writer 往 review.md 寫模型文字都得記得同一件事。建議 lib 改錨定並讓 delivery import 它（一個概念一個實作）。
3. **`> ` 引用被實體化支配**（M9 存活）：留著無害，但別把它當第二道 gate 寫進文件。
4. **F8 仍在**：`check-ep-deliverables.mjs` 的 `M` 含 09-12／09-14 未提交 hunk；commit 時要分。
5. **adopt／Notion 之間的 marker TOCTOU**：既有、窗口小、非本輪。
6. **上一輪 F3／F4／F6／F9 未在本輪範圍**，狀態不變（marker 無稿 SHA 綁定、observed_at 無下界、air_date 後 SKIPPED、workflow 狀態表）。workflow L133 已補 F1/F2 敘述，F9 的 RECORDED_PROTECTED 段我沒重查。

## 6. 未驗範圍（明講）

- 沒有任何 Cowork device_commit_files／CAS 實測；沒有 launchd／VM 自然排程證據；沒有跑真 EP55 root（其 `latest.json` 仍是歷史 `REPAIR_REQUIRED`，brief 明令不清）。
- 沒有審 `check-ep-deliverables.mjs` 非本輪 hunk 的正確性。
- 沒有驗 Notion；沒有驗 `launch-claude.sh` wrapper 本身。

---

## 最終收據（2026-09-17 02:46:56 本機，報告寫完後重算）

```
e555a89c6f2a9350326c9aa16a2cc8ab0509130670c5827e50ef9479908ab390   24732  podcast/tools/run-podcast-delivery-job.mjs
22bc6a459309ccb5b0b3a6e89fabf7df7020e964753005bb140af6ada4e33d60   19512  podcast/tools/run-podcast-delivery-job.test.mjs
ec190eba059e2258389921d4c3caf5224164307e2e051cb383caa41f2168ded5   20850  podcast/tools/run-cowork-handoff.mjs
eef5c760c53a4a743906291c5bd3713c069775ae523c59eca775db7f798417ee   34143  podcast/tools/run-cowork-handoff.test.mjs
aa0f50339a83619082d23d4a2ba5dd311481177e56dd16057e26e3852efd79b0   26881  podcast/tools/check-ep-deliverables.mjs
3bd85cf93b2fbd05a3d96172e33b051c9a7988e9e63764c49467ce978ebd2aa7    4224  package.json

runner tests: ℹ tests 93 ℹ pass 93 ℹ fail 0  exit=0
test:podcast-runtime: ℹ tests 302 ℹ pass 302 ℹ fail 0  exit=0
```

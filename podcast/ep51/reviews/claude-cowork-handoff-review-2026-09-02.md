# Claude Cowork handoff — hostile review（current implementation）

- 審查者：Claude（外部派工 · 唯讀審查，未修改程式或 canonical）
- 日期：2026-09-02(三)
- 標的：`tools/build-cowork-brief.mjs`、`tools/check-cowork-brief.mjs`、`tools/cowork-brief.schema.json`、兩支 test、`ep51/cowork/brief.research.json`、`data/cowork-daily/`、`cowork-workflow.md`、`episode-registry.json`、`tools/episode-types.json`
- 官方機制前提（已由用戶以 Help Center current docs 核對，本審查照此前提評估，不再延用「只能讀 committed repo」的舊假設）：
  1. Claude Desktop 的 Cowork session 可讀寫使用者明確連接的 local folder。
  2. Cloud session 要碰 local files 必須經 Desktop，且 Desktop 必須開著。
  3. Scheduled task 可指定 local folder；需要 local files/apps 時只會 local run。
  4. Scheduled task 只能在 Cowork 的 Scheduled UI 或 `/schedule` 建立，本 session 沒有 Cowork scheduled-task API。

---

## 裁決

**BLOCKED**（不得當成可上線的週三／週五 Cowork 交接）。

拆開講，因為兩層品質差很多：

- **brief 完整性那一層（build ＋ check ＋ schema）＝ PASS。** 它綁 path／SHA-256／bytes，registry 是 slot／air_date 的唯一權威，竄改 brief 內容一律 BLOCK。實測有牙。
- **Cowork 行為那一層 ＝ BLOCKED。** `staged_output_only`、`canonical_write_policy: forbidden`、`forbidden_paths` 全部只是 brief JSON 裡的**字串**，沒有任何 gate 會因為 Cowork 真的蓋掉 canonical 而變紅；也沒有任何 gate 檢查 staged 產出物是否存在、是否照三段 canonical 寫。**分類了不等於攔住了。**

另外三個 BLOCK 級的內容缺口：週五 brief 沒綁下週預判的來源（biaotai scan）與 verdicts 真正的 parent population；週三 brief 沒綁「追蹤清單」權威；producer witness `.tmp/post-close/latest.json` 沒被綁定，而 `cowork-workflow.md` 對它的 prose 判準跟它實際的 status 字彙對不上。

---

## 實跑證據

### 兩支 test（本機實跑，2026-09-02）

```
node --test tools/build-cowork-brief.test.mjs   → pass 5 / fail 0
node --test tools/check-cowork-brief.test.mjs   → pass 5 / fail 0
```

### EP51 `--check`

```
node tools/build-cowork-brief.mjs --episode ep51 --phase research --check
COWORK_BRIEF_PASS ep51 phase=research inputs=12 path=ep51/cowork/brief.research.json   (exit 0)

node tools/check-cowork-brief.mjs --episode ep51 --phase research --check
COWORK_BRIEF_PASS ep51 phase=research inputs=12 path=ep51/cowork/brief.research.json   (exit 0)
```

### 我另外跑的 hostile witness（拋棄式 tmp fixture，未觸碰 repo 任何檔案）

竄改 brief 那一組，**gate 有牙**：

| 擾動 | 結果 |
|---|---|
| 改掉 `guardrails.obsolete_template_policy`（拿掉四段模板禁令） | BLOCKED `guardrails 與 current registry／canonical brief contract 不一致` |
| `canonical_contract.segment_count` 改成 4 | BLOCKED `schema /canonical_contract/segment_count must be equal to constant` |
| `guardrails.staged_output_only` 改成 false | BLOCKED `schema /guardrails/staged_output_only must be equal to constant` |

行為那一組，**gate 全瞎**：

| 擾動 | 結果 |
|---|---|
| W1：對**非 active_episode**、且 `status: published` 的集數建 brief | ALLOWED（`COWORK_BRIEF_WRITTEN ep51 ... inputs=12`） |
| W2：`data/cowork-daily/2026-09-02.md` 內文寫「台股盤後分析 2026-08-14（五）」 | PASS（未偵測） |
| W3：在 fixture 內寫出 `ep51/draft.md`、`ep51/rundown.md`（都在 `forbidden_paths` 裡） | PASS（未偵測），兩檔確實存在 |
| W4：`ep51/cowork/staged/research-pack.md` 從未產出 | research `--check` 仍 PASS |

---

## 逐條回答

### 1. registry 是不是 slot／air_date 的唯一權威？——**是**

`build-cowork-brief.mjs:503` 只吃 `loadEpisodeContract` 回來的 `contract.slotType` / `contract.registry.air_date`，CLI 沒有任何 slot 參數可以覆蓋。`lib/episode-contract.mjs` 會用 `air_date` 反算 weekday 並比對 `registry.weekday`，slot 與 weekday 不符又沒有 `exception` 就直接 throw（test 已覆蓋，exit 2）。checker `check-cowork-brief.mjs:125-141` 把 `slot_type`、`air_date` 放進 deep-equal 比對，brief 內偷改會 BLOCK（test 已覆蓋）。

**但有一個沒守住的維度：brief 不綁 `active_episode`，也不看 `status`。** W1 證明可以對一集已經 `published` 的集數產出一份看起來完全合法的 research brief。`cowork-workflow.md:88` 的 task prompt 是用**散文**要求 Cowork「先讀 episode-registry.json，取得 active_episode」——把一個可機械化的判準交給模型自己執行，正是鐵律 15 要擋的那種延後決策。

### 2. required_inputs 有沒有真的綁 path／SHA-256／bytes？缺檔、漂移、錯 slot 有沒有 fail closed？——**綁了，而且是這份實作最紮實的部分**

- `receiptFor`（`build-cowork-brief.mjs:105-124`）讀 bytes、算 sha256、記 length；空檔直接 fail。
- `resolveRegularInput`（:63-104）擋 symlink、擋非 regular file、lexical **與** realpath 兩次都比對 podcast root，越界 fail。
- 缺檔 fail closed 且**不落地半成品 brief**（test：`negative：缺任何必要檔案即 fail closed，不產生 brief`）。
- SHA／bytes 漂移在 checker 端逐 role 比對（`check-cowork-brief.mjs:96-113`），實測同時報 `bytes 漂移` 與 `SHA 漂移`。
- 雙向 role 比對：expected 缺 → `required input 缺 role=`；actual 多 → `required_inputs 有未授權 role=`。沒有單向盲區。
- schema 的 `additionalProperties: false` 從 top-level 一路鎖到每一筆 receipt，塞欄位會紅。
- 原子寫入 + readback 一致性檢查（:456-478）。

一個結構性提醒：**expected 是從磁碟重新算的，不是從 actual 抄的**，這點正確。唯一從 actual 取的是 `daily_analysis` 的 path（`check-cowork-brief.mjs:76-84`），但它立刻被 `normalizeDailyAnalysis`（`build-cowork-brief.mjs:249-260`）夾死成 `data/cowork-daily/<air_date>.md` 這一個值，所以不構成 self-referential oracle。

### 3. 週三 / 週五輸入覆蓋度——**週三夠、週五不夠，兩邊各缺一個權威**

週三（EP51 實跑，12 筆）：market_pack、sector_board、weekly_scorecard、industry_series_state ＋ industry_chain（state 的 `chain_ref.sha256` 會跟現檔重算比對，漂移即 BLOCK，`:157-186`）、holdings_source、prior_actual_transcript、daily_analysis、episode_registry、episode_types、episode_workflow、editorial_method。要求的七項都在。

`prior_actual_transcript` 選檔邏輯（`:191-236`）是分層 exact-match，實跑選到 `ep50/EP50.txt`。我開檔確認過它是**真的逐字稿**（`[00:04] 大家好,歡迎收聽韭菜之聲,我是奎叔。`，帶時間碼、ASR 修正後），不是預寫稿；`.raw.`、`逐字稿`、`asr-prompt` 都被排除，同層多檔會 `exactlyOne` fail closed。這條做對了。

週五（fixture 實跑）：market_pack、reveal_scan、reveal_daily、verdicts、source_frozen_calls、error_ledger、event_review_verdicts、event_forward_register 都在。**但缺兩個：**

- **缺 biaotai scan。** 週五第二段的 canonical 定義是「上週開獎＋**下週可反駁預判**」（`tools/episode-types.json` fri `reveal_and_outlook`），而 `biaotai_scan` 是 fri 的 `required_artifact_roles` 之一。現在 brief 只綁了「回頭開獎」那半邊，**下週預判那半邊沒有任何鎖定來源**——研究員只能憑記憶或自己重找，這正是 hash-binding 想消除的東西。
- **缺 verdicts 真正的 parent population。** `resolveFridayFrozenCalls`（`:239-247`）讀 `verdicts.parent_population`（實測 `ep50/verdicts.computed.json` → `ep48/published-calls.json`），驗完格式後**用字串替換換成 sibling 的 `frozen-calls.json`** 去綁。被宣告為母體的那個檔案本身沒有被綁。實檔大小也不同（`ep50/frozen-calls.json` 26558 bytes vs `ep50/published-calls.json` 10391 bytes），兩者不是同一份東西。等於：brief 引用了 A 來證明 B，卻只把 B 的雜湊釘住。

週三這邊也缺一個：**「追蹤清單」本身沒有被綁。** 週三第二段是「追蹤清單中場問責」，但 12 筆 input 裡沒有任何追蹤股池。權威檔是 `docs/podcast/tracking-universe.md`（`tools/check-tracking-universe.mjs:21` 指向 `<repoRoot>/docs/podcast/tracking-universe.md`，實體在 `/Users/chenkuichen/app/test/docs/podcast/tracking-universe.md`）——它**在 podcast folder 之外**，而 `resolveRegularInput` 會把任何越出 podcast root 的路徑直接 fail。也就是說在目前的 folder 邊界下，這個檔**結構上不可能被綁**。folder 內的替代品是 `data/forecast-roster.json`（23309 bytes），但那是 forecast roster，不是同一個概念，而且它也沒被綁。

### 4. research／writing phase 有沒有正確隔離 audience／voice？——**機制上有，語意上有殘留**

`build-cowork-brief.mjs:301-308` 只在 writing phase 才加 `staged_research_pack`／`audience_and_tone`／`voice_profile`／`audience_brief`；`:530` 在 build 端擋 research 帶 audience/voice role；checker `:170-183` 再擋一次，並且 writing phase 缺任何一個必要 role 就報錯。test 兩邊都有覆蓋（偷塞 `voice_profile` 進 research 會同時噴「禁止 audience／voice inputs」與「未授權 role」）。

殘留點（不擋 ship，但要誠實說）：這個隔離是**看 role 名字**（`/audience|voice/`），不是看內容。而 research phase 綁進去的 `prior_actual_transcript` 是 26450 bytes 的奎叔完整口播逐字稿——那本身就是最強的 voice 樣本。所以「research phase 完全不接觸 voice」這個說法不成立；成立的是「research phase 不接觸 voice **契約檔**」。若目的是防止研究階段就開始寫成口播腔，光靠 role 名單擋不住。

### 5. staged-only 足不足以防止 Cowork 直接蓋 canonical？——**不足。這是本次最嚴重的問題**

`staged_output_only: true`、`canonical_write_policy: 'forbidden'`、`forbidden_paths`（`build-cowork-brief.mjs:375-377`）全都只是**寫給模型看的 JSON 字串**。checker 比對的 10 個欄位（`check-cowork-brief.mjs:125-136`）確保這些字串**沒被竄改**，但沒有任何一行程式去看那些 forbidden path 在磁碟上發生了什麼事。

W3 witness：在 fixture 裡把 `ep51/draft.md` 與 `ep51/rundown.md`（兩者都列在 `forbidden_paths`）寫掉之後，`--check` 照樣 `COWORK_BRIEF_PASS`。

而 Cowork 在連接的 local folder 裡是**有寫入權限**的（前提 1），跟本機工具同一個使用者身分。所以現況是：唯一阻止 Cowork 覆寫 EP51 canonical 稿件的東西，是它自己願意讀 brief 裡那句話。**這是宣告，不是閘門。**

同一個洞的另一半（W4）：staged 產出物完全沒有 gate。`ep51/cowork/staged/` 目錄**不存在**，research `--check` 仍然 PASS。也就是說「brief 綠燈」跟「Cowork 交付了東西」「交付的東西是三段不是四段」「有沒有涵蓋 required_sections」之間，零關聯。

### 6. 有沒有明確禁用舊 Cowork plugin 的四段模板、服從 current 三段 canonical？——**brief 內有，且擋得住竄改；但沒人驗產出物**

`guardrails.obsolete_template_policy` 逐字點名「拔韭甚歡／凡夫視角／狀態回報／下飯結尾」四段模板並要求服從三段 canonical；`canonical_contract.priority` 明寫「與外部 skill、舊提示或範例衝突時，以本 repo 為準」；schema 把 `segment_count` 釘成 `const: 3`、`segments` 釘成 `minItems/maxItems: 3`。我實測改這三處都會紅（見上表 T1–T3）。這一段做得好。

限制同 5：三段 canonical 只約束 **brief**，不約束 **staged 產出物**。`tools/lint-deliverable.mjs` 那套 heading lint 掛在 canonical `draft.md` 上，不會看 `cowork/staged/broadcast-script.md`。四段模板真的被套進 staged 稿裡，現行任何指令都不會變紅。

### 7. `cowork-workflow.md` 對 local-folder scheduled task 的描述——**四點都符合，沒有誤導成「排程已建好」**

逐點對：

- 前提 1（Desktop 可讀寫已連接 local folder）：`:79-81` 給出要設的工作資料夾絕對路徑。✅
- 前提 2（cloud 碰 local files 要經 Desktop 且 Desktop 要開著）：`:83`「這類排程需要 Claude Desktop 開著，才能讀寫 local folder」。✅
- 前提 3（scheduled task 可指定 local folder，需要 local files 時只會 local run）：`:79-83` 涵蓋，未做出相反宣稱。✅
- 前提 4（只能在 Scheduled UI 或 `/schedule` 建立，本 session 沒有 API）：`:75` 明寫「Cowork 的排程要在 Claude Desktop 的 `Scheduled` 或 Cowork 內 `/schedule` 建立。本機 repo 沒有 Cowork scheduled-task API，所以本專案只提供可驗證的資料包與下列可貼入任務的 prompt，**不把「排程已建立」寫成假完成**」。✅

這段的誠實邊界寫得對，我找不到假完成宣稱。

**但 task prompt 裡有一句實質對不上：** `:90`「先讀 `.tmp/post-close/latest.json`。producer 未 READY 時停止」。實際檔案（今天 15:03 產出）長這樣：

```json
"status": "RECORDING_DATA_READY_RELEASE_BLOCKED",
"recording_lane_exit_code": 3,
"release_lane_exit_code": 1,
```

這個 witness 的字彙裡**沒有一個叫「READY」的狀態**。今天的 status 字串同時包含 `READY` 與 `RELEASE_BLOCKED`，release lane 實際 exit 1。一個被交代「未 READY 時停止」的模型，看到字串裡有 READY 就會往下做——而它其實處在 release 被擋的狀態。這是把一個有明確列舉值的判斷，寫成模型要自己解讀的散文。而且這個 witness **完全沒有進 required_inputs**，所以它的內容既不被雜湊綁定，也不被 checker 檢查。

次要：`:8` 流程圖寫「本機 15:01 producer」，實際 run 的 `started_at` 是 `2026-09-02T07:01:03Z` ＝ 台北 15:01，對得上，這點沒問題。

### 8. 符不符合使用者分工（Cowork 研究＋主筆；Codex 逐字稿／IG 圖卡／短影音段落標題與貼文）？——**符合，且雙處一致**

- brief `task.responsibility_boundary`：「Claude Cowork 只負責研究包與廣播腳本；逐字稿、IG 圖卡、短影音段落標題與貼文由 Codex 接手。」
- brief `output_contract.handoff`（writing phase）：「廣播腳本留在 staged path；Codex 驗收後再負責逐字稿、IG 圖卡、短影音段落標題與貼文。」
- `cowork-workflow.md:101-105` 固定責任三方列表，與上面兩處一致，並額外把「主張、公開 call、持倉事實與最終口播拍板」留給奎叔。
- 兩階段設計（research → 人／Codex 確認 audience-brief → writing）也把「主筆」放在 audience gate 之後，順序正確。

這一條沒有意見。

---

## 用戶特別要求指出的三件事——全部確認

1. **brief 已自動生成 ≠ Cowork scheduled task 已建立。** `ep51/cowork/brief.research.json` 存在（6167 bytes，2026-09-02 22:54）且 `--check` 綠燈，但依前提 4，scheduled task 只能在 Cowork 的 Scheduled UI 或 `/schedule` 建，這個 repo 與這次 session 都沒有動過那個介面。目前狀態是「有一份可貼入的 prompt」，不是「排程已在跑」。
2. **≠ staged research/script 已交付。** `ep51/cowork/staged/` **目錄不存在**（`ls: No such file or directory`）。`research-pack.md`、`broadcast-script.md` 兩份都沒有。而且 W4 證明沒有任何指令會因為它們不存在而變紅。
3. **時序上 EP51 這份 brief 是回溯 fixture，不是驅動 EP51 的東西。** EP51 的 `market-pack.json` 17:24、`research.md` 19:15、`draft.md` 19:43、`20260902-EP51-MP3.mp3` 21:53、`ep51-逐字稿.md` 22:29、`shorts-copy.md` 23:03 —— 節目在 brief 產出（22:54）之前就已經錄完並做完後製了。所以這份 brief 沒有、也不可能餵給 EP51 的研究或寫稿。**第一次真正的 live 使用只能是 EP52（fri，2026-09-04）**，而 EP52 走的是週五 lane ——也就是上面第 3 點指出「缺 biaotai scan、缺真正 parent population」的那條路徑，那些缺口會在第一次真跑就撞到。

順帶一提（不在委託範圍，但看到就講）：`episode-registry.json` 裡 ep51 仍是 `status: in_production`，而 MP3、逐字稿、圖卡、shorts 都已產出。

---

## 最小修正（依嚴重度排序）

1. **加一支 `check-cowork-staged.mjs`，讓 forbidden_paths 真的是閘門。**
   在 `--write` 時把 `forbidden_paths` 全部的現況（存在與否 ＋ sha256 ＋ mtime）快照進 `ep<N>/cowork/canonical-baseline.json`；`--check` 時重算比對，任何一個 forbidden path 新增或內容變動就 BLOCK。註記：快照要記 **path ＋ hash**，只記檔名對「同名覆寫」是全瞎的。
   同一支順便驗 staged 產出物：`output_contract.staged_path` 必須存在、非空、標題結構是三段、`required_sections` 逐條命中、且不得出現「拔韭甚歡／凡夫視角／狀態回報／下飯結尾」四個字串。
   驗收方式：拿 W3／W4 兩個情境當 mutation，**先確認現在是綠的**（我已經跑出來是綠的），修完必須變紅。

2. **週五 lane 補兩筆 required_inputs：**
   - `biaotai_scan` → `ep<N>/biaotai-scan.json`（若體積過大不宜逐 byte 綁，改綁 `selection-finalization.json` ＋ `biaotai-scan.md`，但要在 brief 裡寫明綁的是哪一層）。
   - `parent_published_calls` → `verdicts.parent_population` 的**原值**，跟現有的 `source_frozen_calls` 並存。不要繼續用 sibling 字串替換當作已經綁住母體。

3. **週三 lane 補追蹤清單權威。** 兩個選項，擇一並寫進 decision：
   - (a) 把 Cowork 連接的資料夾改成 `/Users/chenkuichen/app/test`（外層 repo），讓 `docs/podcast/tracking-universe.md` 進得了 podcast root——但這會放大 Cowork 的可寫範圍，跟第 1 點的 baseline gate 要一起評估；
   - (b) 在 podcast folder 內建立一份由 `sync-tracking-universe.mjs` 產出的 in-folder 快照（含 source path ＋ sha256 ＋ 產出時間），綁那一份。
   我傾向 (b)：可寫範圍不變，而且快照本身就帶 provenance。

4. **綁定並機械化 producer witness。**
   把 `.tmp/post-close/latest.json` 加進 `required_inputs`（role `post_close_witness`），並在 builder 內用**列舉值**判斷可接受狀態（例如只接受 `RECORDING_DATA_READY_*` 且 `recording_lane_exit_code === 0`；今天的 `recording_lane_exit_code: 3` 就該講清楚算不算過），不接受就 fail closed。
   同時把 `cowork-workflow.md:90` 那句「producer 未 READY 時停止」改寫成指向這個機械判斷，不要留一個字面上不存在的「READY」給模型自己解讀。

5. **綁 active_episode 與 status。** builder 加一道：`episodeArg` 必須等於 `registry.active_episode`，且 `status` 必須是 `planned` 或 `in_production`；要對別集產 brief 就得顯式加 `--allow-non-active` 並在 brief 裡留下該旗標（讓它出現在 checker 的 deep-equal 比對範圍內）。W1 就是這條的 mutation。

6. **daily analysis 加最小內容驗證。** 現在只驗檔名（`build-cowork-brief.mjs:249-260`），W2 證明內文寫別天照樣過。最小做法：要求檔頭有一行 `<!-- as_of: YYYY-MM-DD -->` 或 front-matter，與 `air_date` exact 相等，不符就 BLOCK。
   另外，現行 `data/cowork-daily/2026-09-02.md` 的**第 1 行是 `I'll start by confirming the date and reading the required project docs.`** —— 模型的操作自述漏進了被雜湊綁定的 input 檔。這份檔案是 internal-only 所以不違反「公開稿不得帶流程自述」，但同一支 gate 可以順手擋掉開頭的 agent narration。

7. **writing brief 綁回 research brief。** `writingInputPaths`（`:301-308`）綁了 `staged/research-pack.md`，但沒綁 `cowork/brief.research.json`。加一筆 `research_brief` role，讓「這份稿是哪一份研究 brief 生出來的」可追溯。

8. **接電。** `check-cowork-brief.mjs` 目前不在 `tools/gate-inventory.test.mjs` 的 `EXPECTED_CHILD_GATES` 裡，也不在任何 npm script 或 `ep-deliverables.check-all` 的呼叫鏈上。整條 cowork lane 對總 gate 是隱形的。鐵律 15：工具存在 ≠ 工具會跑。

---

## Residual risks（修完上面仍然存在的）

- **hash-bound ≠ 內容為真。** 12 筆 input 裡 11 筆是本機 producer 產物，但 `daily_analysis` 是 Cowork 自己寫的。收據給的是 provenance，不是正確性。`cowork-workflow.md:16`「本機負責抓資料、算報酬、判定日期／slot 與**保存來源**」這句話對其他 11 筆成立，對 daily 那筆是**模型自己保存自己的產出**。這份 daily 的市場數字（指數、成交值、法人買賣超）我沒有獨立查證——不在委託範圍，且沒有第二來源可比對；文件內部已自行標出「聯發科來源打架」「新臺幣收盤查不到」，那是好習慣，但沒有機器在驗。
- **`--write` 之後緊接 `--check` 是同義反覆。** 同一次 build 產出的 brief 拿去跟重 build 的結果比，必然相同。`--check` 的價值只在**事後**偵測漂移。`cowork-workflow.md` 的 task prompt 把兩個指令連著貼，會讓「檢查通過」看起來像對研究品質的背書，實際上不是。
- **Cowork 可以直接改 `brief.research.json` 再不跑 `--check`。** checker 抓得到竄改（實測），但沒有東西**強迫**它被執行。第 1 點的 baseline gate 要一起被接進總 gate 才有意義。
- **voice 隔離是名字型的。** 見第 4 條。research phase 仍然吃進完整口播逐字稿。
- **這批檔案全部未進版控。** `cowork-workflow.md`、`tools/build-cowork-brief*.mjs`、`tools/check-cowork-brief*.mjs`、`tools/cowork-brief.schema.json`、`data/cowork-daily/`、`ep51/` 在 jcv-self-media 裡都是 `??` untracked。對 Cowork 讀 local folder 沒影響，但任何以 `git show <branch>:<path>` 或乾淨 checkout 為基礎的驗證都會看不到它們。
- **前提 2 的可用性風險。** 排程要 Desktop 開著才碰得到 local folder。Desktop 沒開的那天，scheduled task 的失敗形態是什麼（靜默跳過？還是留下可見的失敗紀錄？）目前沒有任何本機 witness 會記錄「今天該跑而沒跑」。建議在第 1 點那支 gate 裡加一條：`data/cowork-daily/<今天>.md` 在該產出的日子缺檔，就是紅的。

---

## 給下一手的一句話

brief 這一層可以簽；**Cowork 那一層目前只有承諾沒有證據**——`forbidden_paths` 被寫穿、staged 產出物不存在，兩件事現行指令都是綠的。先做第 1 點（baseline ＋ staged gate），再補第 2、3 點的週五／週三缺口，才適合讓 EP52 走這條線。

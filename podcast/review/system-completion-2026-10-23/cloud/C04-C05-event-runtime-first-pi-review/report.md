# C04/C05 event-runtime core＋consumer adapters：首次獨立 source review

## 結論：REJECT

Spec compliance：**不通過**。Task quality：**不通過**。這是原分工票的第一次合成元件 review，不是 C06/C08 重審、不是整合 I3，也不採用任何 source。七組 material findings 已在此一次 bounded review 收齊；未派修、未改 candidate、未開第二輪 review。

- Candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023`
- HEAD／accepted baseline：`85fb27079441e92135b4d77e3b37083032fa4652`，18 staged paths，unstaged diff 空，before／after 相同。
- component diff：**122095 bytes**，SHA256 **`ba13e38c9c1cc192c8b3fc7b1ab9f958c7b72a001f6e2fd8403008790c75d610`**。
- 用 `git --no-optional-locks diff --cached --binary --full-index -U3` 重生的 bytes 與原包完全相等。未指定 `--full-index` 的 diff 僅 index hash 縮寫不同，不是 source mismatch。
- 10 個 package source/test pins 全符；兩 native diff、兩 spec、assembly／package pins 前後不變。所有 native added lines 都仍在 candidate；六個 assembly conflict 只排除了原包列出的 C06 seed context，未發現 native event delta 被改寫。
- `podcast/tools/prepare-prior-debt.mjs` **不存在**。此次沒有以拒收 C06 helper／imports／options／reader／projection 來補 event 功能。
- 真 native 工作識別：core `task_e_6adb4caefbe4832399df9da373c9c0ff`；adapter `task_e_6adb519fee3483239d13654c139d244c`。本 Pi API 沒有曝露 reviewer thread/session ID，不能虛造另一個 thread；此次就在目前真對話執行，零另派。

## 執行與限制

使用實際 `/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node`，`v24.13.1`。

五檔 suite **只有一次 invocation**，exact argv／cwd／exit 在 `suite.json`，完整原始 stdout／stderr 在 `suite.stdout`、`suite.stderr`：

```text
node --test podcast/tools/event-runtime-scope.test.mjs podcast/tools/prepare-cowork-materials.test.mjs podcast/tools/build-cowork-brief.test.mjs podcast/tools/lib/event-runtime-context.test.mjs podcast/tools/check-cowork-brief.test.mjs
exit 1; tests 49; pass 48; fail 1; suites 0; cancelled/skipped/todo 0
```

49 包含一個 builder test-file 載入失敗紀錄，**不是 49 個成功載入的 test assertions**。48 pass＝core 12＋materials 21＋context 2＋既有 checker 13。builder test file 因 `prepare-industry-map.mjs` import 找不到 `ajv` 而未執行；這是環境／harness failure，不歸成 event assertion failure。未 install、未補 dependency mapping、未重跑 suite。作者新增 builder test 在作者 211/211 invocation 後才加入，本輪又遭 load failure，**仍不能宣稱這個新 test 已跑過**。

Bounded drivers 直接 import 未改動的 production modules；只重用 native test 的 fixture 函式宣告，不執行／改寫那些 test callbacks/assertions，也不載入整份 test 當另一輪 suite。周邊只 fake financial port，沒有 stub scope reader／projector／builder／checker／authorContext。所有 fixtures 為自建 `/tmp/c04-c05-*` 或 native fixture 的自建 tmp，結束刪除自己的 fixture，沒有複製整樹。

- `drivers.stdout`：31 個 bounded cases；其中 6 個 downstream cases 初次被 driver 新增 registry entry 的 `previous_published_episode:null` setup 擋住。
- `fixture-retry.stdout`：只修上述 fixture 為 `ep49`，只重試這 6 個尚未到達被測 scope 的 cases，未改 assertion／candidate。
- `remaining.stdout`：另外三個預定覆核缺項，非 suite 重跑。
- `driver-setup-failure.*`：最初 fixture 函式擷取把 destructured 參數的 `})` 當函式結束，SyntaxError；未執行任何 case。修 driver 定位後原始 streams 保全。
- `market-date.stdout`：真離線 market producer＋逐字擷取的 materials 日期 expression＋真 projector，**不是完整 materials caller**。`market-date-fixture-failure.*` 保留首次缺官方 table title 的 fixture failure；只補 fixture title 後該例首次到達被測日期 expression。
- 各 invocation 的 argv／Node／streams／exit／耗時均有同名 JSON；driver exit 0 表示完整收集，**不表示所有 expect 達成**。真反例見下表及 raw。

## 七組 material findings（一次去重）

### B1 · P1：新增 core hook 不相容既有真 intake，正常 materials→builder 鏈不可達

位置：`podcast/tools/lib/event-runtime-scope.mjs:149-158`，`podcast/tools/prepare-cowork-materials.mjs:331-335`。

既有 producer `collect-editorial-intake.mjs:438,628` 寫 `contract.episodeArg.toUpperCase()`，receipt helper `:82` 只保 path／SHA，沒有要求 bytes。新 reader 卻要求 intake.episode 必須是小寫 `ep52`，且 MOPS nested receipt 必須有整數 bytes。

真 `prepareCoworkMaterials`，沿既有有效 preclose／postclose fixture（原 `checkEditorialIntake` 已 PASS），financial fake 成功後，得到：

```text
real-materials-canonical-intake:
EVENT_SCOPE_INTAKE_IDENTITY
financial_calls=1; durable_exists=false; intake_unchanged=true
```

只在自有 fixture 把 episode 改成小寫作隔離定位，下一層得到 `EVENT_SCOPE_MOPS_ROSTER_RECEIPT_INVALID`（`real-materials-lowercase-intake-no-byte-receipts`）。後者不是合法 intake 全鏈驗收，僅證明第二個不相容點。不能要求改 canonical 原件／補 bytes 來讓這個元件過關。

**影響**：既有真 handoff 把 materials 排在 builder 前（`run-cowork-handoff.mjs:241,257`），因此只證 helper 或 context 已接線不能滿足主工單。這是 native core 缺陷，不是 assembly 排除 C06 引起。

### B2 · P1：strict replay 信任自述 source roles，能整組刪人口後真 builder 重簽放行

位置：`event-runtime-scope.mjs:126-134,218-235`；consumer 接受該 reader 結果：`build-cowork-brief.mjs:2082-2100`。

reader 以 frozen `source_receipts` 自述的 roles 決定本次要讀哪些 inputs；`knownEventRefs:[]` 抑制既有 resolver 的必讀親代。它沒有獨立確定應有來源集合，因此完整 replay 只重播攻擊者留下的人口。

真反例（`fixture-retry.stdout`）：先由真 writer 得到一筆親代事件，再用真 `projectEventRuntimeScope({...knownEventRefs:[]})` 產生只有 registry 的 scope bytes；原 register／review／registry 不動。真 builder 自行讀 fixed path、產生新 exact receipt，真 write／checker／authorContext 結果：

```text
semantic-population-omit-register-fresh-builder:
before_events=1; after_events=0
after_roles=[episode_registry]
checker.ok=true; context.events=[]
```

同樣流程分別省略 `research_news`、`editorial_intake`，兩者真 checker 都 `ok=true`。`remaining-reader-rehash-omission-no-builder` 也證明 fresh target hash 後 strict reader 接受 registry-only projection。

**已區分的正例**：只刪 row／改日期／改 stance／改 register identity／清空全部 receipts 再 rehash，五例全部正確拒絕 `EVENT_SCOPE_SEMANTIC_DRIFT`。這不抵銷「一起刪來源角色及對應人口」的完整性繞過；不能用原 12 個 helper tests 宣稱來源人口已驗完整。

### B3 · P1：實際 market_as_of 被 target air date 取代，休市也會標休市日行情

位置：`prepare-cowork-materials.mjs:329-330`；既有 market producer `build-research-market-history.mjs:239`。

materials fallback 把 `marketResult.manifest.as_of_date` 直接當 market_as_of，但該欄是 producer 收到的 target asOfDate，而非最後有行情的日期。

`market-date.stdout` 用真 `buildResearchMarketHistory` 讀自有官方形狀 raw：2026-10-09 雙市場 CLOSED，真 price 只有 2026-10-08。逐字擷取並執行 candidate 自己的 marketAsOf expression，再交真 projector：

```json
{"market_manifest_as_of":"2026-10-09","official_closed_dates":["2026-10-09"],"actual_price_dates":["2026-10-08"],"projection_dates":{"air_date":"2026-10-09","research_cutoff":"2026-10-11","market_as_of":"2026-10-09"}}
```

**證據層級**：真離線 producer＋exact source expression＋真 projector，不冒完整 materials market branch 已通；該 branch 全鏈被 B1／隔離 collector transport 界線限制，沒有為此改 caller 或偷 stub market collector。反例仍直接證明現行欄位接法把 target 當行情日。

**已通**：financial fake 明確給真 market_as_of_date 的 materials 例，`fetchedAt=2026-10-10T16:01Z` 正確得 Asia/Taipei cutoff 2026-10-11，air 10-09／market 10-08 分離，重跑 inode／mtime 不變。這不涵蓋真 marketResult fallback。

### B4 · P1：非法 matched review 可清掉 unresolved；待公布語意也被一律 resolved

位置：`event-runtime-scope.mjs:70-78,170-180`。原既有 review 的合法性／十三欄／來源／原句等語意在 `check-friday-events.mjs:618-740`，新 core 僅檢 schema／episode／path／SHA／source_event_id。

`invalid-review-row` 只給 `{source_event_id:'past'}`，沒有合法 status、outcome、stance、日期、prior_view、observed_result 或 source evidence，core 仍產生：

```text
temporal_state=resolved; unresolved_reason=null
matched_review.outcome=null; matched_review.stance=null
```

`valid-pending-review` 是專門隔離「延後／待公布」標籤語意的最小 fixture，**不宣稱該簡化整份文件已過原 Friday validator**：future row 的延後／待公布仍一律標 `resolved` 並清掉 unresolved。原 checker 明確允許未來／未公布事件的這兩個標籤（:699-714），不能單憑 matched ID 宣稱事件已解。disclaimer 沒有變成 AI 採用，這點保留；問題是合法性沒有核實及 pending 意義被抹平。

### B5 · P1：writer ancestor／reader root safety、nested 跨集與 duplicate roles 不完整

位置：`event-runtime-scope.mjs:21-32,126-134,153-162,199-216`。

- `writer-symlink-ancestor`：把自有 `ep62/cowork` symlink 到另一個自有 tmp，真 writer 返回 `written:true`，`outside_written:true`。只 lstat 最後 target，mkdir／write 會穿過 ancestor，違反新寫入邊界。
- `reader-symlink-root`：以 root symlink 呼叫真 reader，回傳 4 rows；root 及 root ancestors 沒有檢查。
- `nested-cross-episode-source`：本集 news 的 nested raw 指向 `ep99/raw/other.json`，core 收進 `rss_raw`，沒有 role-specific 跨集／允許來源範圍核對。
- `duplicate-review-ref-empty-register`：相同 `event_review` ref 兩次，均進 `source_receipts`；未拒絕 duplicate role／identity（不只重複 event ID）。

此組按「source/target boundary validation」去重，不是四張修正票。wrong receipt role／path／bytes／cross-target 個別例已正確拒絕；不能因此宣稱 root／ancestor／nested roles 都安全。

### B6 · P2：缺 register 成新硬門，空 register 卻不留下事件缺口

位置：`event-runtime-scope.mjs:126-134,99-114`。

- `missing-parent-register`：resolver 找到 parent，但 register 缺件時直接 `EVENT_SCOPE_SOURCE_MISSING ep60/event-forward-register.json`，沒有 durable named gap；這把既有研究供料新增為硬門，違反原「空／缺件明列 gap、不新增人工硬門」契約。
- `empty-register`：合法空 events 得 `events:[]`，gaps 只有 RSS／MOPS／documents，沒有 event register empty／unknown obligations 的具名項目。缺失與零事件不應分別變硬門／默消失。

這不要求 actual／官方新資料、不要求每會必講，更不擴成全季掃描。

### B7 · P2：source_scope 沒完整帶入實際來源範圍、manual gaps 與 data-quality 語意

位置：`event-runtime-scope.mjs:83-115`。`sourceScope` 雖收 intakes 參數卻未讀其任何 manual gap／recheck；document mapping 亦未保留原 selection_context.coverage 等來源範圍。

`scope-source-role-coverage` 同時提供 RSS complete=true/supplemental=null、MOPS receipt、PDF receipt、PDF 未讀狀態、manual required_rechecks／gap_labels、明列「只含已登錄 MOPS decks」範圍：

- 保留 RSS complete、supplemental null、unknown_event_coverage=false、MOPS/PDF receipts／未擷取狀態及 documents gap，這些 **PASS**。
- 但 `MANUAL_REQUIRED original page`／`manual_gap` 完全不進 source_scope.gaps，`only declared MOPS decks, not all history` coverage 不進 scope；RSS `all_quarantined:true` 也被丟掉，僅剩 status=ok/kept_count=0。
- adapter 將這個 frozen object 原樣給 typed context，沒有補回遺漏；既有 document_index 是另一條讀取路徑，不足以把不完整的 event scope 宣稱為完整 actual source scope。

這是資訊遺漏，不是要求新增 source／強制新公告／宣稱 PDF 已讀。

## 已通、未通、未驗的界線

**已通（分層，非全鏈）**：

1. helper 的 overdue／due／future／unknown、原 stance／source／checkpoint／event+register identity；無 AI adoption 或 READY 欄。
2. 真 helper writer→research builder→write→checker→authorContext：exact receipt role/path/SHA/bytes，checker ok，原 row 同版；這一例 **不是 materials 產料**。
3. 真 writing builder/write/checker/context 沿研究 exact receipt，`same=true`、checker ok（`remaining-bound-writing-check-context`）。
4. legacy 研究沒綁 scope，scope 晚到後 research checker 仍 ok、context null，writing 不啟用；bound scope 後晚到 review 不重選。
5. 已綁 scope 改 bytes，真 checker `ok:false`／SOURCE_DRIFT；錯 role／path／bytes／target、五種 target-only semantic rehash 均拒。
6. 真 materials cutoff Taipei 跨日、已知假 financial 截點與 target 分離、same bytes inode/mtime 不動；source-freeze、recording-binding、recording-completed 三種 marker 均在 financial port 前拒（calls=0）。
7. 五檔唯一 invocation 中其餘四檔 48 assertions 通過，包含現有 target drift 保全、source drift／symlink、ambiguity、duplicate event ID、安全相對 path 等原 tests。

**未通**：B1–B7；合法 canonical materials→durable→research→writing 全鏈不可宣稱通過；fresh re-sign 省略人口是實際 false green。

**未驗／不冒稱**：builder test file（含作者後補新 test）因 dependency load 未跑；完整真市場 materials 分支；完整合法 Friday review 的原 validator→materials→context 全鏈；live sources／providers／credentials／Notion／VM／deploy／recording ready／formal。沒有跑 full CI 或另跑 C03/C06/C08/G1/G2 suites。

## Task-quality source 評價

- core direct tests 掩蓋真 intake 的 uppercase／無 bytes 契約：小 fixtures 使用小寫 episode 並替 receipt 加 bytes；因此原 33/33 不足以證真 materials caller 可接既有 producer。
- adapter `red.txt` 是 `git show | rg` 缺字串的靜態 RED，不是工單要求的真 materials→builder/context 行為 RED。這點與作者明示新 builder test 僅 syntax checked 一起保留，不冒原 211/211 已覆蓋新 builder case。
- strict reader tests 只攻擊 target-only row，缺「省略來源角色＋人口＋真 builder 重簽」負例；B2 證實不是單純欠測。
- 說明與 source pins 可追、原作者有承認仍待首次獨立接受；沒有因上項測試缺口而虛稱部署成功。不接受功能不代表否認所有已通的 adapter 接線。

## 寫入與 source 保全

只在本新 review directory 寫證據／driver／報告；fixtures 只自有 tmp。無 git mutation、無 source/test/native 原件修改、無 network/install/模型/subagent/再派工。

`before.json`／`after.json` 留 candidate、main、integration HEAD／tracked status／diff SHA 和 source pins。candidate、main 精確不變。integration 期間另有 root 併行修改 `docs/superpowers/plans/2026-10-23-podcast-desktop-completion.md`、`podcast/review/system-completion-2026-10-23/progress.md`，因此 **不虛稱整棵 integration diff 前後相同**；原先五個 WIP paths 的 exact diff 仍與 before 同 bytes/SHA（`integration-wip-check.json`），未寫入或回退那兩個外部變動。

Graph generation 為 2026-10-07、指向 main 而非 candidate；coverage missing/changed，不用 absence 判缺、未 reindex。所有 material 結論來自當版 fresh source／實際 driver。

Raw 未用摘要代替、未需 gzip。全部檔案的 SHA／bytes 在 `evidence-manifest.json`；最終總量小於 262144 bytes。

後續僅交 root 決定是否使用原包唯一 targeted fix；reviewer 不自動修正、不再開票、不啟第二輪 review。

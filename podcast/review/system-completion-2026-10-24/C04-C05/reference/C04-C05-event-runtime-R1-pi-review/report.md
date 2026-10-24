# C04/C05 唯一 Cloud R1：原七點 bounded 同點複驗

**結論：REJECT。Spec compliance：REJECT；task quality：REJECT。不採用 source；R1 後 0 further fixes。**

本次沿用使用者指定的原 thread `9d27bfef-e818-4cc8-99b6-2c05c1cd6f55` 工作；這是使用者提供的關聯 ID，不冒稱工具回傳了 session envelope。未派工／叫模型／另開 review，也不是 C06/C08 或 integration I3 的驗收。下列缺失均屬原 B1–B7，不新增下一輪工作單。

## 1. 實際受審 bytes 與依賴

- Candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r1-review-20261023`。
- HEAD/base：`950e174937b7fc9c432d4218223199c81912a5b2`；native task：`task_e_6adb5a651f9883239b9b6a3d757542c4`。
- 原件入口：相鄰 `C04-C05-event-runtime-R1/review-package.json`、其 R1 工單／兩份原 spec；候選 `cloud/C04-C05-event-runtime-R1/` 作者 report、全部 raw、native diff。以 fresh source 與實際 pins 為準，不用舊 Graph absence。
- `native-full.diff`：250658 bytes，SHA256 `fd5b6f6039270f9adc49d4225da5eba8e2390b6f9124d217b50045a33dc80667`。真正 45 paths＝**5 source/test + 40 artifacts**；artifacts 原件總量 179752 bytes。45 個 old blobs 均對得上 base，45 個 new blobs 均對得上目前候選 bytes，10 個 package source/test pins 全符合。見 `native-verification.json`。
- 真變更是 `build-cowork-brief.test.mjs`、`event-runtime-scope.test.mjs`、`lib/event-runtime-scope.mjs`、`prepare-cowork-materials.mjs`、`prepare-cowork-materials.test.mjs`（均在 `podcast/tools/`）。不是作者 report 的「3 paths」。候選是 unstaged changes + untracked native artifacts，不能把空 cached diff 當沒改。
- 作者 `source-after-pins.txt` 仍只列四個 modified source/test，builder test pin 也早於目前最終 bytes；因此作者 report／pins／251 綠本身不足以連結最終 source。這次獨立核對 package pins 並實際執行最終 suite，沒有只信作者摘要。作者早期 builder 失敗與最終綠 raw 全保留在原件；進程摘要見 native verification。
- Node `/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node`。唯讀 `dependencies.mjs` 僅把 `ajv`／`ajv/*` 映射到 main 既有真 installed package，workers 以 invocation-local `NODE_OPTIONS` 同映射。沒有 stub、install 或依賴 mutation。
- main／integration／candidate 的 `package.json`、lock、既有 installed Ajv 與四個 transitive dependencies、hidden lock、entry/package SHA、Ajv2020 entry、hook SHA 均核對。installed SHA 與原 dependency preflight 相同；before/after readback 完全相同。見 `dependency-*.stdout/.stderr/.exit`、`dependency-pin-comparison.json`。

## 2. 單次 suite 與 bounded cases

唯一 suite argv（cwd＝candidate；`O`＝本報告目錄）：

```text
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --import O/dependencies.mjs --test podcast/tools/event-runtime-scope.test.mjs podcast/tools/prepare-cowork-materials.test.mjs podcast/tools/build-cowork-brief.test.mjs podcast/tools/lib/event-runtime-context.test.mjs podcast/tools/check-cowork-brief.test.mjs
NODE_OPTIONS=--import=O/dependencies.mjs
```

**251 tests，251 pass，0 fail／skipped／cancelled／todo，exit 0**，76.01s。builder 最後新增 test 這次確有執行。精確 absolute argv／env／cwd 見 `suite.json`，完整輸出 `suite.stdout/.stderr`。沒有第二次 suite invocation、full CI 或被禁的其他 suites。

- `drivers.*`：45 個 named cases，原始 summary 35 PASS、10 FAIL，exit 1。
- 其中 B7 是 reviewer fixture setup error：先漏同步 postclose 的 frozen preclose receipt，再漏 documents 的 timestamp/retro metadata；只修自己的合法 fixture setup，兩份失敗 raw 均留存，`fixture-retry2.*` 該例 1 PASS，其他44例未重跑。沒有修 assertion 或候選。
- 因此 primary matrix 最終分類為 **36 PASS、8 個產品反例、1 個未驗完整 boundary**；這是 reviewer 分類，不竄改 initial raw summary。
- `coverage-context.*`：額外同點 B7 真 late-start 的五個 gap labels，materials→research write/check/context→writing write/check/context，1 PASS。
- `market.*`：3 個同點分層 observation，休市日成功、缺 target 資料反例、date-list 非 price 證據反例。該蒐證程式 exit 0 不代表三例通過，raw 明示 `pass:false`。
- 各 invocation 均有獨立 argv/env/cwd/exit/seconds JSON 與完整 stdout/stderr；setup 與證明界線詳見 `execution-caveats.md`。

## 3. 原七點結果

### B1 — 已修（本次範圍 PASS）

真既有 uppercase `EP52`、SHA-only MOPS receipt 的 preclose/postclose intake 可走 materials→durable scope→research build/write/check/typed context→writing build/write/check/typed context。同一 scope receipt 完整繼承；原 intake/register bytes 不變；durable MOPS receipt 補上實讀 bytes。真 late-start-v2 也通過，wrong episode／MOPS SHA drift 仍拒絕。

證據：`drivers.stdout` 的 B1 四例與 `coverage-context.stdout`。financial/news/document ports 只在允許的 fixture 層使用，沒有把 helper success 冒充整鏈。

### B2 — 部分修，仍 P1：晚到未綁來源破壞已綁 writing

canonical register/news/intake 完整人口 omission + fresh true builder 的三例現均拒絕；五種 target-only 重新簽名的 delete/date/stance/identity/clear-receipts 也拒絕。這部分原 bypass 已修。

但 `B2-bound-writing-late-unbound-documents`：先用真 materials 產 scope，research 與 writing 均已寫且 checker 通過；之後僅新增未綁 `research-documents.json`，**既有 bound scope 與 inputs 未變**，重建 writing 卻拋 `EVENT_SCOPE_SEMANTIC_DRIFT`。這不是 frozen 寫稿的來源漂移，是晚到未綁來源被重新選入。

位置：`podcast/tools/lib/event-runtime-scope.mjs:271-283`。reader 一律以 current filesystem canonical news/documents/intakes 重投影，未區分首次人口完整性與既有研究截點。late review 不重選、legacy late scope 仍 null、既有 bound register drift 拒絕的三例則仍正常。

### B3 — 部分修，仍 P1：schedule dates 被當 price dates；unknown 無 named gap

位置：`prepare-cowork-materials.mjs:271-275,335`。`resolveActualMarketAsOf` 取 `manifest.dates` 最大值，沒有從可用 price rows 判斷。

真 offline market producer＋候選的 exact materials expression＋true projector，使用同一 2026-10-09 target：

| 同點情境 | manifest target | 真 price dates | scope market_as_of |
|---|---|---|---|
| 官方雙市場休市原件 | 2026-10-09 | 僅 2026-10-08 | 2026-10-08（修正成功） |
| target 原件缺件，非證實休市 | 2026-10-09 | 僅 2026-10-08 | **2026-10-09（錯）** |

兩者 scope air_date＝2026-10-09、research_cutoff＝2026-10-11；不是把三日期混成一個斷言。另直接餵 `dates` 含 10-09、10-09 price=null、PRICE_ROW_MISSING 的 manifest，resolver 仍回 10-09；raw `pass:false`。真 materials 無 market 證據時可得 null，但 `B3-unknown-market-null-named-gap` 證明沒有要求的 named unknown gap。

**未驗完整界線**：`B3-normal-materials-market-branch` 真 caller 在自己 fixture root 被既有 collector 拒絕 `RESEARCH_COLLECT_ROOT_MISMATCH`。未繞 root guard、未 hook market collector、未寫候選 root、未連網；不把這個既有 boundary 當 R1 新回歸，也不宣稱正常完整 market 分支已驗通。上述日期反例是可核對的分層證明，非完整 materials market-chain success。

### B4 — 部分修，仍 P1：真 Friday validator 拒絕的 review 被標 resolved

取真 `check-friday-events.test.mjs` 的合法 next-Friday 與 pending fixtures；只借 fixture declarations，不執行其 suite。真 validator 對合法 resolved／pending 均 PASS，core 也正確：pending 保留 `matched_review_pending_or_deferred`，不是 resolved。缺 required field 現已拒絕。

但四個各只改一項的負例：**prior_view 不等原 stance、current source 不足官方／第二源、review date 不沿原 event date、status 不是 recording_ready**，真 Friday validator 每例 BLOCKED，core 每例仍 accepted 且 `temporal_state:resolved`、`unresolved_reason:null`。

位置：`lib/event-runtime-scope.mjs:82-94,174-178,205-209`。新 shape/enum 非空驗證沒有等價保留既有 Friday 的來源／日期／prior/status 語意。完整 validator issues 與 accepted projection 均在 `drivers.stdout`，不是只有 reviewer 自造 pending 簡化物。

### B5 — 部分修，仍 P1：role-specific raw 邊界與 duplicate identity 未完成

root symlink、cowork ancestor symlink、dangling target、unknown target、nested RSS 跨集、duplicate event_review、receipt role/path/bytes、ambiguous parent 都已拒絕。dangling target 是 `wx` 的 EEXIST，沒有覆寫。

仍有兩例：

1. `B5-role-specific-official-document-script-path`：documents 的 nested raw 指向本集 `cowork/staged/script.md`、合法 SHA/bytes，core 卻接受為 official_document。跨集檢查並不等於 role-specific 原料 allowlist；這個 staged script 不應被 raw receipt 合法化。
2. `B5-duplicate-nested-raw-identity`：RSS source_receipts 同一 identity 重複，projection 保留 **5 receipts／僅4 unique identities**，未拒絕重複。

位置：`lib/event-runtime-scope.mjs:187-198`（只限定本集任一路徑或 data/raw、沒有 role path／全域 duplicate identity 檢核）。反例只涉及 own fixture，不執行 script，也沒有寫外部正式資料。

### B6 — 已修（本次範圍 PASS）

真 writer/reader 對 missing／empty parent register 均產 durable scope。named event_source gap 分別為 `missing_parent_register`／`empty_register`，有 path 與 responsibility，不把缺件當沒有事件責任。見 `B6-durable-*` 兩例。

### B7 — 主體已修；仍 P2 的既有 RSS 品質訊號遺失

`fixture-retry2.stdout` 已證明真 materials 的 document port selection coverage、manual required_rechecks、MOPS/path/SHA/bytes、PDF `NOT_RUN_COWORK_READS_ORIGINAL`、publication_time_verified=false、supplemental null、unknown_event_coverage=false，都到 research typed context，checker 通過。

`coverage-context.stdout` 額外用真 late-start-v2 的五個 id/statement，驗每個 gap label 到 typed context，writing 完整繼承同一 scope；原 intake bytes 不變。

RSS `all_quarantined` 現已保留，但 `B7-RSS-quality-context` 的 manifest `usable_article_count:0`、`has_data_quality_gap:true` 在 scope.rss 兩欄均消失（raw 顯示 null），而 complete 仍 true。既有 producer `collect-research-news.mjs:615-621` 明確把這兩欄當 complete 之外的品質訊號。`lib/event-runtime-scope.mjs:105-139` 沒投影；typed context 傳的是這份已投影 scope（`lib/podcast-author-context.mjs:238-253`），不會補回。這是 helper/source 層已證明的 omission；未冒稱該最小 RSS fixture 已走過完整 code-first news 材料鏈。故 B7 不給整體完全通過。

## 4. 原有保護與不變性

- true materials 台北日切正確：`fetchedAt=2026-09-05T16:10Z` → cutoff 09-06；air_date／market_as_of 各自仍 09-04。
- 同輸入重跑保 scope inode／mtime，`written:false`；沒有覆寫既有不同 bytes。
- source-freeze、recording-binding、recording-completed 三個材料 guard 均在 financial port 前停止，call count＝0。
- writing 同一 receipt、legacy scope null、late review 不重選、bound-source drift 與 target semantic tampering 拒絕的通過層均保留，不能因 reject 抹去。
- `before.json`／`after.json`／`final-after.json`：candidate 全45paths與10pins、package/lock、main、原 combined candidate 均不變；inputs/hook/installed dependencies 不變；rejected C06 helper 不存在，未採用其 source/helper。
- integration 由其他 root 工作在期間從 `bfd13d8d9f091745742f5decb5513b4c8ced1ea0` 前進至 `fb6924dcda870ee93d1d65af959055ae2812a80f`（review/control docs/artifacts）。不能宣稱整 integration immutable。原五個 WIP 的逐檔 pins 完全相同；未 reset/stash/revert 他人變動。見 `immutability.json`、`integration-observation.json`。
- 暫存限制偏差：前段 native suite/own driver 使用 OS `/tmp` 的 exclusive fixture directories，而非 output/tmp；清理與可觀測界線已完整揭露於 `execution-caveats.md`、`temporary-path-observation.json`。最後額外 coverage case 已用 output/tmp。永久 evidence 僅本目錄；沒有靠重跑 suite 抹掉這個偏差。

## 5. Root 接手

1. 讀本報告與 `report.json`、對應 raw；**不採用候選**。五檔全綠不是 spec acceptance。
2. 只由 root 決定如何記錄本次拒收／阻塞；這包已用完唯一 Cloud R1，**0 further fixes**。本 reviewer 不補 source、不再開 review、不派下一輪、不自動修復或採用。
3. evidence manifest 對本目錄逐檔列 SHA/bytes（不含自身），總量不得超過 262144 bytes；原 source、tests、依賴與 native originals 不在 evidence write scope。

# C08 R2 獨立覆核

**結論：ACCEPT_NARROW。Spec compliance／task quality：本票六檔、本機 source/API 範圍可接受；無 material blocker。**

這不只認定 H1 改進：也接受本次 current-baseline port、shared source-freeze caller 等價抽取及有界 B1/B2/B3/B4 回歸的局部 source 完成線。**不是整個 C08 native-web／系統整合完成，也不是採用、canonical 或 formal 簽字。** 舊 REJECT／負件／輪次不改；本次依新 candidate 原件與真 source 重新判定。

## 凍結對象與完整性

- Candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-web-resume-r2-20261024`。
- Seed HEAD `c0628ea69c5f2c4d23ecd6937f433562c32adeb7`；native task `task_e_6adbff3da8d883238bd22b4b835a9bca`。對象是 recovered working tree，**不宣稱新 source commit**；task身分依已交 native package，未對外連線。
- 已讀本次 review-package、source-seal、work-order、controller-verification、controller-native-verification、作者 report、current-context-preserved、root-pre-review-pins、H1 RED/GREEN原件與controller witness；另讀本次續作權限／progress及實際 caller。
- 完整 native diff **398176 B**／`eb3262d0bc2f85a15ba65044ac896aa78a80ff2f9d7a617edc95335ca497ebbe`；27 paths 的 native before/after Git blob IDs 全部獨立核對 base／candidate exact。
- source-only.diff **265021 B**／`e4d8fdd1cc7995c7b3989b1bc3267beafbe36f3883c8500ab0ec9de3af7edcfe`，確是 full diff 中六 production paths 的 exact subset，不含第七個 production path。
- **六 pins 最終全 exact**；8份 reference＋native-full.diff 合計 root15 checks 也全 exact。`pins-before.json`／`pins-after.json` 完全相同：六source、references、候選C08 evidence113檔／1840075 B、HEAD／原dirty status、既有error.log不變。最終另留 `final-root-15-pins.json`。
- 共享環境revision86 check PASS；physical cwd為P3 main、host為jcv-code-dev。只寫本報告目錄及own `/tmp`。未操作candidate/main/integration Git、未動source/test、CI HOLD、VM或正式環境。

## H1：這次真正修復，並非沿用舊路徑結論

新 `podcast/tools/lib/podcast-web-session.mjs` 的控制流為：

1. L919起保留fresh source readiness／guard／已錄／交易與固定authority檢查。
2. L934起只先normalize raw3、計digest；L947附近先 `validateLineage` 完整驗 winner/context，不再拿current research先比較原自審SHA。
3. 同intent核exact parent／原packet，再由winner綁定的歷史context進 `buildRevisionDerived`；新reservation則擷取current context。
4. L988起共用builder才驗自審metadata；voice-only仍明確拒絕；preflight消費immutable writing brief blob。最後O_EXCL勝者重驗及derived重建路徑仍在。

對照 controller-RED-explicit-historical 原件：舊candidate省略sources可完成、explicit historical SHA回 `SELF_REVIEW_INTEGRITY_MISMATCH`，只剩pending r0。這是產品行為RED，與我前輪補充driver的HARNESS_ERROR不同。此次Pi獨立執行強controller witness，**兩例都完成且derived_exact=true**，確認該阻點已消除。

### Pi獨立實跑（actual Node v24.13.1）

所有argv／cwd／Node／env／exit／stdout／stderr／SHA與時間均留在 `*.argv.json`、`*.run.json`、`*.exit` 及原streams；見 `run-bounded.py`。環境清除外界provider keys，HOME與git fixture在own `/tmp`；沒有stub checker或runner。

| 項目 | 結果 |
|---|---|
| `h1-independent.*`：controller強witness，省略sources＋explicit historical research SHA | **2/2 PASS，exit0** |
| `historical-independent.*`：原historical witness，僅argv指定新source root | **2/2完成，exit0** |
| `attack-independent.*`：本次import-only適配的原三攻擊 | **0/3接受，exit0** |
| 新 `fresh-guards-witness.mjs`／`fresh-guards.*` | **12次具名拒絕＋1次合法歷史續接，exit0** |

H1兩例均為真child `SIGKILL-after-reserved`→合法更新research→真build/write/check writing brief→新review→另一process/output以原raw3／packet續接。核到：

- request仍為winner；reservation/context/brief blob及既存immutable entries逐byte／SHA不變，只有單r0，`budget_consumed=false`，remaining_revisions仍1；不重叫模型、不另起authority。
- current research／brief／review保持新版本，沒有倒退current或把新bytes混入歷史derived。
- envelope逐byte、merged逐byte由原raw3＋歷史context＋winner重建，兩例均 `derived_exact=true`。
- **journal完整prefix在research更新與resume前capture**，resume後逐byte保留；新增events實際為 `["RESUMED_COMPLETE"]`。未借作者弱斷言簽append-only。

作者 `raw/h1-green` 的journalBefore是在resume後讀且只取首行，確實不足以證append-only；原件未改，且未當成此項驗收依據。本輪使用的是已讀完整邏輯、由Pi重新執行的 `controller-h1-source-receipt-witness.mjs`（L81–82先讀完整journal，L98–101驗prefix及新增events）。

原三攻擊：同P用盡r0/r1後換binding＋anchor＋A，export/stage/readback/plan皆 `AUTHORITY_MIGRATION_REQUIRED`、另一A無reservation。d22/d24 foreign merged／self-review＋receipt重hash，retry/r1/readback/plan皆 `LINEAGE_DERIVED_INVALID_PRESERVED`；raw3及原cap保留。

新guard witness在**已保留r0、尚未完成**的歷史續接前，分別加入fresh lock、author/inbox dangling transaction、recording-completed及損壞錄音狀態；都按原具名狀態拒絕，authority整樹SHA不變。合法修改research但未reprepare時仍 `WAITING_WRITING_PREPARE`；真reprepare後，原explicit raw3按歷史context完成且單r0／reservation exact／完整journal prefix不變。另實測fresh malformed file set、缺fence／作者欄位、錯explicit SHA均拒絕；pending歷史路徑的malformed raw3也未獲NOOP或採納，沒有新reservation。

## current callers與C06／IMAP／method保全

不是僅看export或helper tests。實際讀取 `run-podcast-author-job.mjs` 正常入口、`runAuthorJobUnlocked` 的research／writing分支、`callModel`、`runHandoffStep`、prepare/checker route，以及shared freeze：

- 正常CLI main→`runAuthorJob`（L409）→`runAuthorJobUnlocked`；拿guard後再次inspect保護狀態。research／writing均由 `callModel`（L891附近）先建立／核對authorContext與brief SHA，再呼叫shared freeze（L930）且落model_calls／transaction，最後才到既有launcher runner。
- Writing prepare維持原 `runHandoffStep`→真 `run-cowork-handoff.mjs --phase writing --mode prepare`。其plan仍先research staged checker，週五promote事件，才build writing brief；C06 prior-debt與IMAP prepare規劃仍在現行caller，不由web helper替代。
- author diff實際只有imports/schema及原freeze closure抽取；其他current code原樣。方法snapshot、IMAP `input_refs`兩roles、既存freeze比對、錯誤類別／訊息、0600 atomic、post-write drift及記錄失敗rollback均由同語意shared helper保留，caller維持pre-spawn檢查及未呼叫runner時撤回本次freeze。
- 獨立從seed current source與candidate抽出C06/public-context兩區塊，逐byte相等，並核對controller receipt：publicContextIdentity區3401 B／`87a126069e860791091881d18c398c4647a4ee90825df9c9a245124f1d957783`；readPublicReleaseContext區585 B／`6eec1ab99f4bdf562a015d1def588e46855da6e991804b98639df22520e2487f`。
- current author87705 B抽取後85115 B，結果碰巧與舊reference同SHA，**本身不是整檔回退證據**；本次已以真seed diff確認只有必要抽取，不因舊pin沿用舊判定。C06/authorContext及prepare依賴檔沒有本票source diff。

## focused suites：重用本次same-pins真原件，不冒稱Pi重跑

依本人允許重用，核對controller實際argv、Node24、streams bytes/SHA、seal及最終六pins；保存其完整stdout/stderr到 `reused-focused.*`，metadata明示 `readonly reuse; not a Pi rerun`。

- author group：**123/123**，withWorkspace=true，fail/cancelled/skipped/todo全0，exit0。
- source-freeze＋web-session group：**33/33**（3＋30），withWorkspace=false，同樣全0，exit0。
- normal author週三與週五的research→context/freeze→prepare→writing回歸均在該suite。**這些author tests注入原model runner／inspect／handoff fixture，並非真Claude或live producer。** 實際callModel／freeze控制流另由source審查；B4與H1則使用真builder/checker，層級不混算。
- B4 helpers中的週三producer→freeze→checker，以及真週五selection→writing prepare CLI/promote→checker→packet/r0及錯事件/日期/SHA等反例均在本次33原件；不是以stub Friday fixture冒充正例。
- B1固定選址／provision／race／另一合法subject，B2 exact-parent，B3 14種tamper四出口、歷史readback、winner race／SIGKILL／第二NOOP、v1依賴，以及default-off／guard／已錄／transaction等均通過。本輪另獨立重跑了具名H1／原三攻擊與fresh歷史guard cases，而非只借156綠。

## 接受與未接受界線

- **接受**：六檔current-baseline source局部、H1 exact-intent歷史續接、source-freeze抽取及上述本機fixture/API回歸。沒有新的material阻點，不需要source補修。
- **仍具名保留**：真舊v1缺歷史context→`LEGACY_REVISION_CONTEXT_UNAVAILABLE`；舊v2缺brief blob→`LINEAGE_CONTEXT_MISSING_PRESERVED`；舊authority搬遷→`AUTHORITY_MIGRATION_REQUIRED`。不造舊context、不改舊cap、不建零額度恢復。
- **未驗／不代簽**：真帳號／D1–D3／native-web／Cloud session或遠端task身分live查核、current真IMAP資料集完整端到端驗收、正式Claude模型輸出、全季、G1/G2舊整合、fullCI／C14同樹CI、手機/staging、canonical切換、financial/data refresh、部署及formal／自然交付。
- 同OS帳號任意全樹破壞、完整一致重寫authority/context/reservation、mount alias／跨checkout額度合併不在此信任邊界；本票不把caller自述改作信任根。
- Graph generation2026-10-07且tools excluded；已核coverage，全部material判定用精確source fallback，未reindex或以無節點證缺。
- 本輪沒有harness錯誤、沒有放寬斷言／source修補／重試洗綠、沒有network/provider/model/subagent/credential/VM呼叫、沒有npm install／外部checkout修改。環境是fixture隔離，不宣稱OS network sandbox。

**最終 ACCEPT_NARROW；source仍未採用。正式與整合完成線各自待。**

# C08 額外核准窄票：H1 同點複驗

**最終：REJECT。spec compliance：REJECT；task quality：REJECT。**

原 H1 控制／反例現在兩例都通，指定 direct suites 與原三攻擊也全通。但 source review 仍有一項同契約 material blocker：**帶正確歷史 research SHA 的合法原 raw3，仍先被 current research 完整性比對擋住，尚未走到 winner context。** 這項是 source 判定，不冒稱新增動態反例已跑通；補充 witness 自身 harness 失敗，詳下節。已停，不補修、不重跑第二次 review。

## 授權與凍結對象

- 本人核准「兩張各一次窄修」中的 C08；已讀 `../C08-owner-extra-historical-resume-work-order.md`、`../C06-C08-extra-narrow-approval-status.json`、review-package、完整 native-full.diff，以及作者 report/raw。不是另開 Claude、不是重置原 R1／I1／I2。
- native task：`task_e_6adb5dafd55c8323a0ec3a209376d107`（來自既交 package，未連線查 task）。candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-c08-historical-extra-review-20261023`。
- candidate HEAD 是 seed `e3e8483f81aa3a3a39f6b78c68d9e011c4115496`，parent `11e0117c149ac22b73984b2d023445261d4aca86`；seed 六 source/test 與 parent 全 exact。候選是**seed 上的 recovered working-tree diff**，不是宣稱另一已 commit HEAD；原本兩 modified＋新 evidence 的 status 保留。
- 完整 native diff：95198 B，SHA256 `3cd4342a245327eefe619b53a86bb89d4a73f74df9dfda7a60dadeb97a71c8eb`。26 paths：兩 owned source/test＋24新原件；每段 native before/after Git blob ID 均核對 base／candidate exact。作者24原件共59279 B。見 `native-verification.json`。
- 六 pins 與 package exact；四 readonly 與 seed／真11e parent exact。`pins-before.json`／`pins-after.json` 的 source、HEAD／status、candidate全部937份 review evidence（25985537 B）均不變；main及整合六 source pins 不變。
- **整合全 review tree aggregate 不相同，不冒稱全部舊樹凍結成功**：排除本報告後3018→3022檔、34709570→34722000 B。期間較新 mtime 涉及 controller C06 acceptance／C14 workflow metadata與 progress.md；只記 metadata，不執行或覆核其他票。候選937檔 aggregate不變，且本輪沒有對上述整合檔寫入；本輪只擁有本報告dir與own /tmp。見 `before-after-comparison.json`／`concurrent-metadata.json`。

## 本輪已通：actual Node v24.13.1

Node 路徑／binary SHA／host 在 `node.json`。共用環境 check PASS revision84；physical cwd 是 P3 main，host jcv-code-dev。全部測試 target 是 candidate，不是 cwd main source。

| 項目 | 本輪結果與原件 |
|---|---|
| 原 isolated author suite，withWorkspace=true | **123/123**，fail/cancelled/skipped/todo各0，exit0；`direct.*` |
| 原 isolated source-freeze＋web-session，withWorkspace=false | **33/33**（3＋30），fail/cancelled/skipped/todo各0，exit0；`direct.*` |
| **原 H1 driver 一字未改**，只以argv換source root | **2/2完成**，exit0；`historical-resume.*` |
| 原有限 attack driver，target換candidate | 0/3攻擊接受，exit0；`attack.*` |

H1原 driver 的真結果：兩例都有真 child SIGKILL-after-reserved、跨process/output、同原 packet/raw3；晚到研究例有真 build/write/check writing brief，checker=true／current source=`SOURCE_READY`，沒有回復舊來源。原 packet完成、readback completed=[true,false]；新 packet完成後為 `STALE_PACKET`；reservation bytes不變、僅一個r0。原 driver 的 `authority_tree_preserved=false` 是因合法完成新增raw／derived／receipt與journal，不是重買證據。

本輪33 tests另涵蓋：

- **B1 PASS**：固定P→A、self-declared binding/anchor/他處A全拒；provision create-once／partial／未知legacy／真兩process race；另一合法subject首次r0正常；換output／ID／packet不重買。
- **B2 PASS**：r0/null、r1/exact-parent同bytes NOOP；錯／null／舊parent不消耗；r2拒絕。
- **B3 PASS（既有矩陣）**：d22/d24與其餘context/raw3/merged/envelope/receipt tamper四出口拒絕並保留；跨process/output新版r0/r1與歷史readback；winner race／SIGKILL／第二NOOP；legacy v1具名保cap。
- **B4 PASS**：真selection→brief→freeze→writing prepare/promote→checker→packet/r0；錯日期／事件／SHA／未prepare等負例保留。
- **guard/default-off/transaction/已錄等 PASS**：原tests的guard BUSY、dangling交易、錄音完成／綁定、actor/replay與分流、跨日保護不退化。
- H1擴充owned test另核 winner request、reservation bytes、writing brief blob bytes、單r0／budget_consumed=false、新packet未完成時MISMATCH／完成後STALE。這是本輪Node24的實跑，不借作者Node22或前次156綠。

原三攻擊：同P r0+r1用盡後換binding＋anchor＋A，export/stage/readback/plan均 `AUTHORITY_MIGRATION_REQUIRED`，另一A無reservation；d22/d24各retry/r1/readback/plan均 `LINEAGE_DERIVED_INVALID_PRESERVED`、raw3未變、只有原r0。

## 唯一 material blocker：H1-SOURCE-RECEIPT（source 判定）

`podcast/tools/lib/podcast-web-session.mjs`：

1. **L936–943** 仍在讀既有reservation之前讀取 **current** research，並對傳入原raw3呼叫 `completeSelfReview`。
2. **L596–601**：若作者raw3有 `self_review.sources.research.sha256`，就必須等於傳入research的SHA；不等立即 `SELF_REVIEW_INTEGRITY_MISMATCH`。
3. **L947–951** 才計raw3 digest／validateLineage；winner reservation和歷史context尚未有機會決定research。

因此，以下是合法但仍被程式拒絕的分支：原raw3寫有正確的歷史research SHA H0，首次接收時H0與當時真research吻合，已reserve；SIGKILL後合法追加研究並真重建brief，使current research SHA成為H1≠H0；同一winner raw3／原packet續接，會在L601／L943依current SHA拒絕，無法到達已修好的immutable brief/context路徑。刪掉raw3的sources會改digest，不是exact-intent續接。這不是捏造不合法receipt，也不是caller重新選信任根。

work order第一條要求先完整驗證既有同bytes／exact-parent reservation，再按winner context續接；不能被可變current來源擋住。原H1 driver和作者 fixture恰好都讓sources欄缺省，由程式代填，故綠燈沒有涵蓋這個**已支援的合法自述原件SHA**分支。保存brief bytes與移動packet check已修掉原反例，但尚未全面完成同winner raw3契約。

此阻點的 `SELF_REVIEW_INTEGRITY_MISMATCH` 是上述source的確定控制流推論，**不是本輪成功取得的動態反例結果**。本輪不修、不派修。最小未完成線：既有exact-intent的raw3自審完整性也必須對winner綁定的歷史research驗證，而非在讀winner前用current research重新判定；新reservation及fresh guard/readiness契約仍須保留。

## 補充 witness 的失敗：不能當產品RED或GREEN

`h1-source-receipt-witness.mjs` 是同一次覆核內，用來補記request／context／brief blob／current preservation、並檢查上節合法source receipts分支的有限driver。**只執行一次，exit1，stdout空，stderr完整保留。**

它在第一個「省略sources」控制例的自有L93斷言失敗：誤把會合法append的journal.jsonl也放進「所有既有檔案SHA必須完全不變」集合。故沒有走完控制的證據輸出，更**未進入第二個explicit historical source receipts案例**。這是本reviewer的harness錯，不是候選的foreign mutation，不推論候選破壞reservation/context，也不冒稱第二例真RED。

依「不放寬assert／RED保存即止」：保留driver／argv／stdout／stderr／exit，未修改這項斷言、未修driver後重跑、未更換candidate、未另開review。上節material判定只引用source，不把這次harness失敗補成動態證據。額外逐byte獨立expected-envelope／merged witness未驗完成，明列限制；本輪已通的owned tests／原H1證據照實保留。

## 原始證據與未驗界線

- 作者實際Node是**22.22.2**（非借用先前22.22.0）；第一次ownedtest29/30、B4完成後跨packet狀態回歸，以及缺stream/exit的background run都已讀並原樣保留。只有final2完整30/30是作者最終ownedtest證據；不把缺出口的背景run計綠。
- 原H1 RED控制通／晚到研究失敗，GREEN同driver兩例完成；本輪另以Node24實跑。原driver文件未改，source-root定位只透過argv；無stub checker/runner、無還原current來源湊綠。
- 真正舊v1缺context仍 `LEGACY_REVISION_CONTEXT_UNAVAILABLE`、保raw／cap；舊版v2若缺新brief blob則具名 `LINEAGE_CONTEXT_MISSING_PRESERVED`，不重建零cap。本輪未動真實歷史authority或做搬遷。
- 無network／provider／模型／子代理／credential／VM／Git mutate（候選／main／整合）／npm install；fixture只在own /tmp建立git metadata。原isolated launcher fixture規則與withWorkspace分組不變；環境清空外界keys，假CLI deny；不宣稱OS/network sandbox。
- 無fullCI、G1/G2舊整合、其他C03/C06/C04測試。未驗D1–D3、canonical、native web、formal、C14、手機／staging／正式部署／自然交付，全部不代簽；source仍未採用，原REJECT不改。
- Graph2026-10-07 stale且新helper缺節點；本輪使用source fallback，不以無節點證缺。

**REJECT；零 further fixes、零第二review。**

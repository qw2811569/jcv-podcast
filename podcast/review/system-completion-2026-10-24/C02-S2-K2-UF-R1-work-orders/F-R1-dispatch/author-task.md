# 原F唯一R1完整 author task：39原ID，逐entry真採證

此份是RootR2 metadata準備；**Root另SUBMIT_RELEASE前不送Cloud**。只有實際收到Root具名放行的真native task才按本票施工。原初票 task_e_6adc9dea2dec832380cce775527f56e1 的39真PASS原件保留，原獨立審已用、原唯一targeted fix尚待這次執行；不是新實作budget，不重置原票／U1／U2／整合額度，失敗無自動R2／重跑。

最新Root F-execution-amendment優先覆蓋下列舊F/common/input-pins的『兩票都等新helper』『新helper pin未到不可run』『reporter未定』及歷史metadata-only句子，僅對本F改為 same8f2／oldhelper34204/4d64＋TAP direct唯一run；U2仍等待其合法helper與U1前置。原root-disposition稱U1待本人核准是歷史，與本F無依賴。舊『不啟新task』只禁作者自派；Root原native codex cloud exec --attempts1會建立原F-R1執行容器，不能據此停等、另買budget或自派task。舊e18c與94a8只屬初票執行／候選lineage，不冒本R1的實際source版本。

本票source起點 Git `8f2a63807e4db6923177219adc2076829678c5a0`，tree cfb2cde34f5723a4d5f82d6c2b06693206bbcbe3。唯一可改產品 `podcast/tools/calendar-source-binding-fence.integration.test.mjs`，起點19979B／SHA b94aaded40e2ce1c8fc1691e34ff5ce245e73e3e13c82b7d8bc542202001f7bb／blob e2af44f893afd604559648bd33b8d5ea70eb05af。其他產品、unit整檔（含U1/U2）、helper34204B/4d644e…、fixture6268B/797f…、P/Q/registry/其他tests及初票原件全readonly；不造export/第9fixtureAPI/共享recorder/schema/framework。你不是唯一作業者，保dirty/untracked，不revert他人。F source不import unit，39案不含AUX admission次序case；不採c836 captured code或另一票失敗artifact，不等U1新prefix、不修helper。

先全文讀下列已在same8f2的原工單／closed shared schema／fixture actual8exports／39partition／census／R5 appendix和code-map及初票raw。本文後半六份Root新工單/審查文件已**完整inline**，不在seed的檔案直接讀inline，不要找外checkout：

- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/shared-receipt-schema.json` (26310B; `30f2213f0d17472b9385d4885aab4580cf6d877f278458ea51e2fd452f35f7ed`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/fixture-actual-state.json` (6582B; `8b3118c4b4aa2e8f5fc024649ccc875368325eb0b26d9470c3279b565b16db03`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/selected-closure-pins.json` (22665B; `98b3390bea1798cdb800de797f439b03fd837f1b6fe9e76bdd6cbfa87ad18e85`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-test-work-orders/case-partition.json` (7208B; `2c0b377623356255dcd6e1593cc1d5dee99c03ae2bef130c5e705aad77b1fdc5`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-finite-tests-work-order/case-census.json` (38266B; `dab713d90e3b4c906ef67d2499bb457827b0f8c2129564b02892320334133364`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-R5-finite-work-order/case-appendix.json` (3070B; `261290ccb89203eb4a2d04a4552d63ca438a50c00ed58b17847d03bfd35778a5`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-R5-finite-work-order/code-map.json` (17975B; `1d57d955d02c88c3ce6730d04e3d8cb18eb28068aaa23032c1bf0e2fc9b63af7`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/F-author-task.md` (5692B; `bb22f9f2fe9a2d5cd2290af600fcc98dc5aec97882cfcef14cac5b01de7f8c74`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-F-source/selected.stdout` (5787B; `3cc2b76163f7c00900781a2e7949d6991cffa87e990d76b07bc4847a09be7b88`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-F-source/case-receipts.json` (58580B; `46ef76df8c4f136ba8c29ecf8fe0df3f8bc741e259c08578a0b8e69f5a4683f0`)

原39 finiteIDs exact：["REF-annual-missing", "REF-annual-drift", "REF-twse_raw-missing", "REF-twse_raw-drift", "REF-twse_text-missing", "REF-twse_text-drift", "REF-tpex_raw-missing", "REF-tpex_raw-drift", "REF-tpex_text-missing", "REF-tpex_text-drift", "PART-only-normal-import.json", "PART-only-profile-adoption.json", "PART-only-registry-snapshot.json", "PART-only-year-view.json", "PART-only-binding.json", "PART-only-intent.json", "PART-delete-PIN", "PIN-contract", "PIN-episode", "PIN-binding-path", "PIN-generation", "TIME-offset-equal", "TIME-cutoff-minus1us", "TIME-import-before-asof1us", "TIME-import-after-adopt1us", "TIME-adopt-after-bound1us", "BUSY-then-drift-retry", "TYPED-date-rollover", "TYPED-root", "TYPED-intent-JSON", "TYPED-annual-parser", "TYPED-invalid-clock", "EFFECT-error", "EFFECT-EEXIST", "EFFECT-typed", "A-raw-drift-companion", "LOCK-parent-regularfile", "LOCK-metadata-writefail", "MISSING-owned-cause"]。不增加／縮減finiteID或改guard/變體。完整11anchors是原兩票索引，只有六個F anchor授本票source修改；其他五個U2只讀，不處理其4FAIL／AUX/helper。

本次要一次靜態完成所有原F缺口及local recorder，再唯一run：PART-delete-PIN三entry；TYPED-root健康baseline/private handle後錯root五entry；健康source+foreign lock先BUSY並驗inode/bytes/callback0，之後才drift TPEx raw、fixture owner解自己的lock再refresh/leaf；TIME5 actual bound/asof/offset/微秒且非目標DAG合法；REF四entry、PIN兩模式、EFFECT三identity原assert都保；R5三predicate捕真wrapped error／cause鏈／sentinel身份、callback0、own lock cleanup及canonical0。原R5明示EIO注入是既有case，不新增preload／全域helper替換迎合測試。

每entry注入與合法前置後、**API前**真pins，再只呼叫該API一次，API後cleanup前真pins。inject delta、API zero delta與cleanup分開；baseline prepare return/input/artifacts、mutation前後refs、reseal、actualargs/effectline/error/cause_chain/identity/callback、runtime/UTC/ns/clock/full-data/source/TAP映射全填實值。expected_zero須實際逐項比對；不finally硬填PASS、合成ns、line1或用expected補actual，FAIL先落partial actual再傳播原錯，不重呼API補採。fixed_legal clock如實標值與bound/asof，不能寫default_real。完整39 aggregate必接真invocations，不能只有指稱個案檔或空陣列。

只沿原shared schema，owner F／expected_count39與所有closed欄不變；**不是U1/16 adaptation**。未執行或失敗照實記status/missing，不湊39個PASS。初票既有真before/assertions保窄進展，本R1漏entry／before／actualerror等必本次新run採，不倒填舊39PASS。Root最終看full39/原guards/原件，不用summary nextMutation0或helper例代完整證明。

fixed receiptDir改為本run mkdtemp的新owned暫存evidence dir，actual path由唯一runtime記錄；不要再往歷史F-source/U1/U2 prefix寫。新的交付只在 `podcast/review/system-completion-2026-10-24/C02-S2-K2-F-R1-source/`。source一次靜態完整後，從本Cloud checkout建立下列**19檔**獨立regular-copy proof view，保持相對布局；fence取代unit，沒有unit/runtime依賴。每leaf nlink1且source/view inode不同，ancestors無symlink；0hardlink/newWT/checkout/全repo或node_modules copy，0patchview/stub/helperwrapper/loader/preload/envwrapper/NODE_PATH/NODE_OPTIONS/install。source final-before／view-before／view-after／source final-after／executed fence／交付source必相同bytes，原seed baseline另留。Controller當前V strategy合法overlay不是Cloud seed輸入，照下列Git8f2值複製。

- `podcast/tools/calendar-source-binding-fence.integration.test.mjs`: 19979B / `b94aaded40e2ce1c8fc1691e34ff5ce245e73e3e13c82b7d8bc542202001f7bb`
- `podcast/tools/lib/calendar-source-binding.mjs`: 34204B / `4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f`
- `podcast/tools/testlib/calendar-source-binding-fixture.mjs`: 6268B / `797f1cec507d7f33182ab678a3cab9ea9d514a6e4e0be56b9a65e00126cce335`
- `podcast/tools/lib/research-mainline-lineage.mjs`: 6550B / `e7b2f72259b3f90ae501f689b712665ebdb33120bd689277731fd9e7c9817637`
- `podcast/tools/lib/research-mainline-strategy.mjs`: 84746B / `2f91d01ea58dbdb77db9765c15570ba8c7b42dde5c8ddea4e1082611a169e2c6`
- `package.json`: 12991B / `9f7ff5a03fd453c083835fb7004fa00652a4ad12d214bccf106730f8ad1c787f`
- `podcast/ep58/下週族群風向/twse-holiday-schedule.json`: 3774B / `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117`
- `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-authority-url-native.body`: 113085B / `07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f`
- `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-native-extraction-reused.txt`: 363B / `7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7`
- `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-url-native.body`: 703B / `5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220`
- `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-text.html`: 470B / `9132ff20a8aa5690bd748931976f2612af83ee70ad91dc912e255fed16971aa1`
- `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/root-direct-official-source-readback.json`: 1903B / `89f6fc2b3ed66b7d772dcb7f039f893d6aa491cb873ec3a8f540c96860a7f119`
- `podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json`: 183535B / `ba24b401d0591669040e485e3c986014c23f9796ed424315264678d26d0a159e`
- `podcast/review/system-completion-2026-10-24/C02-S2-forward-profile-clarification/clarification.md`: 12174B / `c3fcc131d2e70ebf5d754e657e0a56e4d68931559ae11fb16795bbc3ff5211bf`
- `podcast/data/strategy-evaluation/research-mainline-shadow-policy-v1.json`: 1285B / `43f188b3947675874fe4c286285675228f42fa2b7d345efe8eebd2e0530b5307`
- `podcast/data/strategy-evaluation/research-mainline-shadow-policy-v2.json`: 2091B / `d19777d657edf76452ca4d3b86215a7951ad2d5b826743d245b61d6315cfa171`
- `podcast/data/strategy-evaluation/research-mainline-shadow-policy-v3.json`: 2156B / `17d2f226b121c23360c6b818adecb4ba28f778eb118d407f9d4256f37264db84`
- `podcast/data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json`: 1404B / `d5e4054f31723d0c8c2f78f03a6535b8f1e2343b3143fed72b4f1605cc95e3d1`
- `podcast/data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json`: 1336B / `dcbc7c5460c25a2e77485a6deae3170e369c4b8f9aaa0ee73b8d2ad502aeadb1`

只在view執行這一次命令（首元素換native真Node絕對path，pattern是一個argv）：

```json
["$ACTUAL_NODE_BIN", "--test", "--test-concurrency=1", "--test-reporter=tap", "--test-name-pattern=^C02-S2-K2-F finite executable cases|^C02-S2-K2-R5 finite lock and owned-artifact boundaries retain exact causes", "podcast/tools/calendar-source-binding-fence.integration.test.mjs"]
```

不得先做syntax/import/probe或其他suite，run後無論RED/PASS不再改source/expected/proof再跑。runtime用唯一process真execPath/version/PIDs，不冒Node24；保stdout/stderr/exit/UTC/ns/真footer及filtered skips，raw只按原39與兩parent分帳，不相加為92。Root最後完整同版helper/tests/full5/CI門不降。唯一run失敗保actual／missing立即交Root，沒有auto下一修或新task。

交本票README、execution.json、selected.stdout/selected.stderr（空也交）、原seed baseline與真final-source-before/after、view-before/after、executed/完整fence、closed39 case-receipts與逐call原件/source/TAP mapping、完整正常baseline/request/七artifact及inputs/refs、historical before/after真SHA/inode、self-excluding delivery-manifest；全部在native完整diff可取，不只說tmp存在。cleanup前持久化真資料，readonly原U1歷史47及原U2/F68原件保，正常WRITTEN新增和API零寫分開。V/S87未commit進8f2，由controller另保，不到外checkout取。

`git add --`只精確owned fence與上述新prefix小原件；先check-ignore，只有命中自有小evidence才逐名force，不add-A/整review/secret/大媒體。作者不改branch/seed、不自派Cloud/Pi/Claude/agent，不做VM/CI/部署/Notion/外部金融API。Root單writer日後回收，現在本metadata不動本機WT/index/source/refs。所有budget/接受門保原，本R1不冒K2/S2/native完成。

以下六件完整原文以最新F-execution-amendment優先；其他原F guard/採證義務全保：


<!-- BEGIN INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-independent-review/F-report.md -->
**獨立裁定：REJECT_F_INCOMPLETE_ORIGINAL_CONTRACT；39項真PASS保留，不判為產品動態RED。**

### 有限修正map
1. **PART-delete-PIN**：保optional readPin及sameintent check，補`prepare(write:true)`；三入口各捕真post-unlink before／after，assert PIN仍missing及canonical零寫，不共用一份跨多call快照。

2. **TYPED-root**：補齊prepare／read／refresh／leaf／readPin五入口。先有正常baseline及真private handle，再用確實不存在的owned path；其餘參數合法，leaf callback0。現在兩份API後pins不能當before。

3. **BUSY-then-drift-retry**：先健康source＋foreign lock→BUSY，核lock bytes/inode不變、callback0；**之後**才改TPEx raw、保原pin，由fixture owner移除自己的lock，再refresh／leaf→REF_DRIFT、callback0。保既有retry進展，但舊順序不等於原contract。

4. **runRecorded／recordCase**：改為逐entry採證：注入後、API前取before；API後、cleanup前取after。分開注入delta、API canonical delta與cleanup；TIME5補實際bound/asof、±1µs／等瞬時及非目標前置assert。既有REF四入口、PIN兩模式、EFFECT identity等斷言保留，不另縮case。

5. **R5三案**：predicate內捕獲並保存實際error。parent保LOCK_INVALID／cause EEXIST及foreign file不變；metadata保存**wrapped LOCK_INVALID**，cause與EIO sentinel嚴格同物件，不能存sentinel代替；missing保存BOUND_ARTIFACT_MISSING／cause ENOENT。保callback0、own lock清除及零寫。所有finally不得硬寫PASS；失敗先存actual再傳播。

### aggregate／shared schema
39列須接上真逐call invocations、baseline/input/artifact refs、mutation／reseal、args、cause_chain、callback、時序及零delta比較；不能只用空aggregate指稱個案檔。file/source行1改真定位，clock按實際fixed_legal標示。只在fence內修現有local recorder，不要求fixture／新export／框架。

**Root可補**：從封版source、原TAP及已存個案原值補ID／行號／raw映射；用派送與執行封版另列正確e18c seed/tree，更正不得覆舊metadata，也不以combined tree冒單票執行版。

**一定需新run採**：漏掉的入口與BUSY步序、未存的逐entry before、actual args／起訖ns、三R5實際error，以及未捕獲的baseline／mutation refs。現有post-injection assertion可保其窄證明，但不能重建成歷史快照；不可由expected填actual。

全部靜態改齊後，僅在Root具名授權下original selected一次，source=executed=delivered；保首次39PASS原件，不自授執行、不動unit/helper/fixture、不重置修輪。U1及K2/S2／92／43／C14／CI／nativeformal仍held。


<!-- END INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-independent-review/F-report.md -->


<!-- BEGIN INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-independent-review/root-disposition.json -->
{
  "schema": "root-k2-uf-independent-review-disposition/v1",
  "decision": "ADOPT_INITIAL_REJECT_FINDINGS_PREPARE_ORIGINAL_ONE_TARGETED_FIX_EACH",
  "thread": "05a23126-0698-47a3-a147-e0cd01493812",
  "completed_reviews": {
    "U2": 1,
    "F": 1
  },
  "infrastructure_failed_combined_spawn": {
    "error": "E2BIG",
    "verdict": false
  },
  "U2": "REJECT_U2_RED_AND_INCOMPLETE",
  "F": "REJECT_F_INCOMPLETE_ORIGINAL_CONTRACT",
  "true_initial_progress_preserved": {
    "U2_IDs_pass": 33,
    "U2_IDs_fail": 4,
    "F_IDs_pass": 39
  },
  "original_selected_reruns_authorized_now": false,
  "single_targeted_fix_scope": {
    "U2": "unit owned suffix only; old12820B prefix immutable",
    "F": "fence only; legacy assertions/cause identities retained"
  },
  "helper_fixture_not_editable_by_these_authors": true,
  "U2_dependency": "new static helper admission ordering defect must be independently corrected and pinned before U2 original targeted selected run; exact guard is not changed",
  "original_U1_extra_ticket_still_pending_user": true,
  "original_budgets_not_reset": true,
  "source_accepted": false,
  "full92_K2_S2_43_CI_native_formal": false
}


<!-- END INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-independent-review/root-disposition.json -->


<!-- BEGIN INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-R1-work-orders/F-R1-author-task.md -->
# 原F唯一targeted fix：final author-task draft

`R1_DRAFT_NOT_DISPATCHED_NOT_RUN_RELEASE`

沿原F task `task_e_6adc9dea2dec832380cce775527f56e1` 續作；原獨立審已用、唯一定點修正未用。原39真PASS保留，REJECT是contract／採證不足，不說成39個產品RED。先讀共同proof-contract-and-anchor-map.md、input-pins及原F-report／root-disposition。**目前只metadata；兩票selected都等Root新helper pin及具名R1放行**，不用舊獨立審另買新票。

唯一可改`podcast/tools/calendar-source-binding-fence.integration.test.mjs`；當前19979B／b94aaded…唯此owned範圍。unit全部／helper／fixture／integration／其他票與原68件evidence唯讀，不改共享exports、framework或expected來湊PASS。保R5三原assert、exact cause與identity本義。

| owned hunk（當前locator） | 原Pi要求的有限修正 |
|---|---|
| L14 recordCase／L20 runRecorded及各body | 填真39列shared aggregate，連上逐call invocation；baseline/input/artifact、mutation/reseal、args、完整cause_chain/identity/callback/實際時序/source與TAP定位。before每entry在注入後、API前；after在API後、cleanup前。拆注入delta／API canonical delta／cleanup，不共用跨call快照 |
| L32 PART-delete-PIN | optional readPin、sameintent check及補write:true三entry，各取post-unlink before/after，PIN仍missing及canonical0 |
| L43 TYPED-root | 正常produce/read真private handle後，owned確實missing root；prepare/read/refresh/leaf/readPin五entry其餘args合法、leaf callback0。不得把API後pins當before |
| L40 BUSY-then-drift-retry | 健康source＋fixture自建foreign lock→BUSY，先核lock bytes/inode不變、callback0；之後才改TPEx raw保原pin，fixture owner解除自己的lock，再refresh/leaf→REF_DRIFT、callback0 |
| L36–38 TIME5及原variant calls | 保存實際bound/asof、等instant／±1µs及非目標合法前置assert，DAG全link同步；不得以expected或毫秒截斷補造觀測。原REF四entry、PIN兩模式、EFFECT identity等不縮 |
| L53–55 R5 | 在assert predicate捕實際error再存。parent＝LOCK_INVALID/cause EEXIST且foreign file不變；metadata存wrapped LOCK_INVALID，cause與EIO sentinel嚴格同物件，不能存sentinel代替；missing＝BOUND_ARTIFACT_MISSING/cause ENOENT。保callback0／own lock清除／canonical0；finally不硬寫PASS |

recorder先落actual FAIL再傳播，不重呼API補採，不以空invocations、line1、假的before/ns或expected當actual。欄位只沿原full shared schema；原39 mutation／variants不換、不增加分母。Root可metadata補封版source／TAP與已存值；漏entry、BUSY順序、before、actual args/ns與R5實錯必這次新run採，不能回填舊39PASS。

先靜態完整寫齊source／採證，再由Root新helper pin／R1實際seed放行，依共同contract同純node19檔布局、原direct selector唯一一次；reporter由Root定。run後source不得改，FAIL也保actual receipt與raw；executed＝delivered native bytes。交本票新prefix全部實際原件、manifest及完整native diff；不覆初票、unit/U1/V/S或目前本機K2 WT/index/branch，日後Cloud只沿原票具名stage own source/evidence，不自跑其他suite/probe/syntax或新seed/Cloud。原R1修輪與整合額度不重置。


<!-- END INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-R1-work-orders/F-R1-author-task.md -->


<!-- BEGIN INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-R1-work-orders/proof-contract-and-anchor-map.md -->
# U2／F 原票 R1：採證與11 anchors

`TARGETED_FIX_METADATA_ONLY_NOT_SOURCE_NOT_SELECTED_RELEASE`

原兩票獨立審各已用一次，均REJECT；各原唯一targeted fix尚未用。初票U2的33PASS／4FAIL、F的39真PASS及原68件evidence原樣保留。U1／整合額度不重置，92／K2／S2／43／CI／native/formal仍held。本文不授source、selected、seed或Cloud操作。

**兩票selected一律等Root另票helper修正、exact新pin及具名R1放行。** AUX-raw-text完整DAG後舊helper仍先EXTRACTION、指定SOURCE_ADMISSION不可達；這是Root獨立helper-only bug，不准U2/F改helper／fixture或換expected，不消耗這兩票R1。舊34204/4d64僅當前唯讀參照，不能冒新run pin。

## 原shared schema完整保留

必讀 `../C02-S2-K2-U2-F-readiness/shared-receipt-schema.json` 全文及input-pins的SHA；只改各owned test現有local recorder，不加schema欄位、共用exports、framework或第9個fixture API。沿原partition／census／R5 map，不重抄76case表。

每案完整交source真file/subtest/ID/API/assert行、setup、baseline prepare/input/artifact與合法前置、mutation及注入前後refs、reseal recipe及refs、各invocation、cleanup_after_receipt。每call保存真API args／effect位置、expected和actual outcome／full-data ref／實際error與完整cause_chain／sentinel identity、callback前後、runtime、實際UTC/ns、clock、before/after、canonical_delta及own-lock cleanup。snapshot保exists/kind/bytes/SHA/device/inode/nlink／foreign lock。

before只能在該entry注入與合法前置完成後、API之前取得；after在該API後、cleanup前取得。注入delta、API canonical delta及cleanup分開。expected_zero對真正delta逐項assert；不得硬寫assertion_passed=true。capture先保真return/error，再作assert；任何FAIL先落actual receipt再傳播原錯，不在finally硬寫PASS、不重叫API補採。不得用空invocations／refs、假line1、post-call before或合成ns充完成；確實未執行者按原schema誠實標記，不填expected當actual。

Root可從封版source／原TAP及已存值補ID、真行號與raw_location；缺失的before、variant、args、error identity或時序只能新run採，不能追填成舊證。schema容許null／空形狀只代表未完成，不能當PASS。實際成本／時序缺欄照實unknown。

## 11 anchor到owned hunk

原行號／line SHA是初票locator，R1另封新source行號；完整hash見input-pins。
| proof-gate anchor | 精確修正落點 |
|---|---|
| U2-RAW-4FAIL | U2 L83／101–103：projection及receipt/audit/raw-text完整DAG |
| U2-PQ-SURFACES | U2 L89–90：十個missing/drift補sameintent check |
| U2-DEEPFREEZE | U2 L84／87：read/refresh/leaf三真handle |
| U2-DEFAULT-RANGE | U2 L83：refresh(null)真assert full B range |
| U2-RECEIPT-SUBSTANCE | U2 L75–81 recorder；L96 REG、L99 PATH及各call真採證 |
| F-AGGREGATE-EMPTY | F L14 recordCase／L20 runRecorded，真39列shared aggregate |
| F-BEFORE-TIMING | F L20／29／31–32及各body，拆逐entry before/after |
| F-PART-PIN-SURFACES | F L32，補sameintent write:true |
| F-ROOT-SURFACES | F L43，五入口及private-handle baseline |
| F-BUSY-ORDER | F L40，健康BUSY後才drift／owner解鎖／retry |
| F-R5-ACTUAL-ERROR | F L53–55，存predicate收到的實際wrapped error與identity |

## 一次原selected，尚未授執行

所有hunk、full recorder、37／39列覆蓋及所有靜態DAG先一次寫齊；Root新helper pin入同純node proof-view的原19檔清單，Root封真正R1 seed/tree/helper/source/fixture及輸出prefix後，才各唯一一次direct selected。用原regular-copy proof-view方法與相對布局，nlink1、source/view不同inode、無symlink/hardlink/.git／全repo/node_modules copy；不patch view、不換fixture、不install、不加loader/preload/redirect／NODE_PATH/NODE_OPTIONS或env wrapper。U1歷史47件不放view、原SHA/inode保。

U2：
`$ACTUAL_NODE_BIN --test --test-concurrency=1 '--test-name-pattern=^C02-S2-K2-U2 finite executable cases' podcast/tools/lib/calendar-source-binding.test.mjs`

F：
`$ACTUAL_NODE_BIN --test --test-concurrency=1 '--test-name-pattern=^C02-S2-K2-F finite executable cases|^C02-S2-K2-R5 finite lock and owned-artifact boundaries retain exact causes' podcast/tools/calendar-source-binding-fence.integration.test.mjs`

Root可明定增 `--test-reporter=tap`，**只改raw格式**以便真行定位；目前仍待Root裁定，不能自行改selector／新增run。記實際Node版本及filtered skips，不冒0skip/full5。run後source不得再改，含FAIL；source＝view before＝view after＝交付native blob。只可metadata補真source/TAP映射與regular-copy本票新evidence，交完整executed bytes、raw stdout/stderr/exit/footer、case包、全部before/after、scope/delivery manifest及真native全diff。新run lineage必來自Root實際封件；舊e18c／combined index tree／平行8f2都不能冒R1執行版。

draft新evidence prefix：U2用`C02-S2-K2-U2-R1-source/`，F用`C02-S2-K2-F-R1-source/`（均在原review日期目錄下，待Root放行，這裡未建立）。第一次RED／缺件保actual與missing清單即停，不修source後重跑，不動初票68件、不自行清鎖／回滾他人。

Root日後放行的原Cloud author checkout，沿原票只具名stage本票owned source及實際新evidence以保完整native diff，不add-A／整review。這不授權碰目前本機K2 WT/index/branch；本metadata票完全不stage、不執行。


<!-- END INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-R1-work-orders/proof-contract-and-anchor-map.md -->


<!-- BEGIN INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-R1-work-orders/input-pins.json -->
{
  "schema": "k2-uf-r1-metadata-input-pins/v1",
  "status": "FINAL_TASK_DRAFT_ONLY_NO_SOURCE_NO_SELECTED_RELEASE",
  "root_HEAD": "84ee22d780edcc1f1f0a15dc93d5d7c6d4645458",
  "physical_root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
  "candidate_root_readonly": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024",
  "original_tasks": {
    "U2": {
      "task": "task_e_6adc9deaf12883239fb39149319c5b2e",
      "initial_source_blob": "bd2855ca7106b0f7552aca25dc753cf69a0d9bca",
      "initial_verdict": "REJECT_RED_AND_INCOMPLETE_ORIGINAL_CONTRACT"
    },
    "F": {
      "task": "task_e_6adc9dea2dec832380cce775527f56e1",
      "initial_source_blob": "e2af44f893afd604559648bd33b8d5ea70eb05af",
      "initial_verdict": "PASS_SELECTED_39_RAW_REJECT_INCOMPLETE_ORIGINAL_CONTRACT"
    }
  },
  "old_execution_lineage": {
    "actual_seed": "e18c6d7a6d9860aaa44c66adee1364d325fa56fe",
    "delivered_candidate_index_tree": "94a8cac4534139acbfadb577b2f1b73ee57117a0",
    "tree_is_commit": false,
    "boundary": "Initial run evidence only; neither old combined tree nor parallel V/S 8f2 candidate is claimed as R1 executed source."
  },
  "selected_release": {
    "U2": false,
    "F": false,
    "required_new_Root_helper_ref": null,
    "required_Root_actual_R1_seed_tree": null,
    "both_wait_new_helper_pin": true,
    "reporter_option": "Root may explicitly choose --test-reporter=tap for output format only; not adopted by this draft."
  },
  "unchanged_U1_prefix": {
    "path": "podcast/tools/lib/calendar-source-binding.test.mjs",
    "bytes": 12820,
    "sha256": "c4ef98cd7750daa01087ed4bdc7e1efedd78514dcdaf6a8bc0e95ed6555e656f"
  },
  "current_source_readonly_pins": [
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024",
      "path": "podcast/tools/lib/calendar-source-binding.test.mjs",
      "bytes": 28041,
      "sha256": "7560f0ae63703a7eebf7939e23c7db4fec74cfa9227373f6151e72b499907312"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024",
      "path": "podcast/tools/calendar-source-binding-fence.integration.test.mjs",
      "bytes": 19979,
      "sha256": "b94aaded40e2ce1c8fc1691e34ff5ce245e73e3e13c82b7d8bc542202001f7bb"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024",
      "path": "podcast/tools/lib/calendar-source-binding.mjs",
      "bytes": 34204,
      "sha256": "4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024",
      "path": "podcast/tools/testlib/calendar-source-binding-fixture.mjs",
      "bytes": 6268,
      "sha256": "797f1cec507d7f33182ab678a3cab9ea9d514a6e4e0be56b9a65e00126cce335"
    }
  ],
  "reference_pins": [
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-independent-review/U2-report.md",
      "bytes": 2881,
      "sha256": "d53c134d2f3dd1990b08640020d2fa385a46eb8040026894dd50cc20a6d6f8b6"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-independent-review/F-report.md",
      "bytes": 2707,
      "sha256": "4a6126e94cde563e99422ea7915f0d8da15ad376d752765738af840f58f3863b"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-independent-review/root-disposition.json",
      "bytes": 1167,
      "sha256": "80d027491615d796b1fee0ca3b422b0e87ad074c1c29cdb82b8b79cf7144682e"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-independent-review/manifest.json",
      "bytes": 1605,
      "sha256": "f7717be6e5d9c53c63d9555a7778e67a97e54d90d125c821d6ecccc65375cd49"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-root-dispatch/controller/delivery-proof-gate.json",
      "bytes": 35608,
      "sha256": "a09bff3458c499752e88e984d24e9989a94bc8a573924b40bd7479df995db5f6"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/shared-receipt-schema.json",
      "bytes": 26310,
      "sha256": "30f2213f0d17472b9385d4885aab4580cf6d877f278458ea51e2fd452f35f7ed"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/selected-closure-pins.json",
      "bytes": 22665,
      "sha256": "98b3390bea1798cdb800de797f439b03fd837f1b6fe9e76bdd6cbfa87ad18e85"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/root-seed-release.json",
      "bytes": 3265,
      "sha256": "43ce186124f12c68fa297c1004251e5de24c2ee2ecef8762e92509f58da9db4e"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/dispatch-readiness.md",
      "bytes": 5425,
      "sha256": "ae4d2c5ed83b1e18120913603b825680f9f1a57bdf685d6f2d3a88edaa0e8337"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/fixture-actual-state.json",
      "bytes": 6582,
      "sha256": "8b3118c4b4aa2e8f5fc024649ccc875368325eb0b26d9470c3279b565b16db03"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/author-preamble.md",
      "bytes": 376,
      "sha256": "71cad3d9019bc82975712b86a4934c1385c00e3670b170f87e396cbb71ba4841"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/U2-author-task.md",
      "bytes": 6031,
      "sha256": "144d552c233df20c865cdc986a48d194f3387e070939921f79a71dfb9fec8cc3"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/F-author-task.md",
      "bytes": 5692,
      "sha256": "bb22f9f2fe9a2d5cd2290af600fcc98dc5aec97882cfcef14cac5b01de7f8c74"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-test-work-orders/case-partition.json",
      "bytes": 7208,
      "sha256": "2c0b377623356255dcd6e1593cc1d5dee99c03ae2bef130c5e705aad77b1fdc5"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-finite-tests-work-order/case-census.json",
      "bytes": 38266,
      "sha256": "dab713d90e3b4c906ef67d2499bb457827b0f8c2129564b02892320334133364"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-R5-finite-work-order/case-appendix.json",
      "bytes": 3070,
      "sha256": "261290ccb89203eb4a2d04a4552d63ca438a50c00ed58b17847d03bfd35778a5"
    },
    {
      "root": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-R5-finite-work-order/code-map.json",
      "bytes": 17975,
      "sha256": "1d57d955d02c88c3ce6730d04e3d8cb18eb28068aaa23032c1bf0e2fc9b63af7"
    }
  ],
  "eleven_delivery_anchors": [
    {
      "id": "U2-RAW-4FAIL",
      "owner": "U2",
      "source_path": "podcast/tools/lib/calendar-source-binding.test.mjs",
      "lines": [
        83,
        101,
        102,
        103
      ],
      "line_sha256": {
        "83": "9c3d7708ee8f88bd1b6a2c90c58a392b7009bbec2f4159ac546ecbf834d8ee93",
        "101": "c81099456602ef373ae52e9ebc96477cb6a85ef933264a2236fc5ac9901c5a77",
        "102": "7f17c5e5cf34ebb47fd047498bca1c077a5d10145ff72a801f090f2303cdf349",
        "103": "33cb9812596a0c4ac7fb48dba3428ec8ba9f07f375ab7e4502e7d004607d1418"
      }
    },
    {
      "id": "U2-PQ-SURFACES",
      "owner": "U2",
      "source_path": "podcast/tools/lib/calendar-source-binding.test.mjs",
      "lines": [
        90
      ],
      "line_sha256": {
        "90": "15febd945a5056be3cc86e30f4f1f9c224e0ab08cc26ce99216f253b90cfae9f"
      }
    },
    {
      "id": "U2-DEEPFREEZE",
      "owner": "U2",
      "source_path": "podcast/tools/lib/calendar-source-binding.test.mjs",
      "lines": [
        84
      ],
      "line_sha256": {
        "84": "e13291cf0c4477ed514ba01086eb451129990443f60146c63c53c00a99048459"
      }
    },
    {
      "id": "U2-DEFAULT-RANGE",
      "owner": "U2",
      "source_path": "podcast/tools/lib/calendar-source-binding.test.mjs",
      "lines": [
        83
      ],
      "line_sha256": {
        "83": "9c3d7708ee8f88bd1b6a2c90c58a392b7009bbec2f4159ac546ecbf834d8ee93"
      }
    },
    {
      "id": "U2-RECEIPT-SUBSTANCE",
      "owner": "U2",
      "source_path": "podcast/tools/lib/calendar-source-binding.test.mjs",
      "lines": [
        77,
        78,
        79,
        81
      ],
      "line_sha256": {
        "77": "ce4b60f12836d2774042c0471212d34b7cae43d6d08a60ec7ce8ac3e4fca7c95",
        "78": "bc2d2179afcb3efe5c05a4ad51a6dd9e321ca579f5b32dddf36c2864e4cb8834",
        "79": "1128199548b6072c330c30a285949a16173d6921331babdcb0ea453d1c641121",
        "81": "af310a07d97c21e5555567b783d840de120697a8a1bd3d9dae81959bbff02d97"
      }
    },
    {
      "id": "F-AGGREGATE-EMPTY",
      "owner": "F",
      "source_path": "podcast/tools/calendar-source-binding-fence.integration.test.mjs",
      "lines": [
        9,
        10,
        20
      ],
      "line_sha256": {
        "9": "68789b805a8aa47f17c7b84cebc31afaa082b0a386410eb2722e4aa6290c57db",
        "10": "793c96672a42e7da6908820c4fd4f27d12a39d979b4ace648c95494b84c6ebef",
        "20": "7c93be480249405264e1a54faf0a57377e580cca2df773ae87736867309ca4d1"
      }
    },
    {
      "id": "F-BEFORE-TIMING",
      "owner": "F",
      "source_path": "podcast/tools/calendar-source-binding-fence.integration.test.mjs",
      "lines": [
        20,
        29,
        31,
        32
      ],
      "line_sha256": {
        "20": "7c93be480249405264e1a54faf0a57377e580cca2df773ae87736867309ca4d1",
        "29": "ca1dac3cf8485057c3bdb2ffcb1cfa908cb59feececcced6836a9fd3295a9fba",
        "31": "bebc957262897e0ef42ceb8143bef45d5824ed115581e52ebb1d9499c896ca3a",
        "32": "d0c65d433eac3cad7d4ade646583df5873605d8332f09bc9a13775645cf36abf"
      }
    },
    {
      "id": "F-PART-PIN-SURFACES",
      "owner": "F",
      "source_path": "podcast/tools/calendar-source-binding-fence.integration.test.mjs",
      "lines": [
        32
      ],
      "line_sha256": {
        "32": "d0c65d433eac3cad7d4ade646583df5873605d8332f09bc9a13775645cf36abf"
      }
    },
    {
      "id": "F-ROOT-SURFACES",
      "owner": "F",
      "source_path": "podcast/tools/calendar-source-binding-fence.integration.test.mjs",
      "lines": [
        43
      ],
      "line_sha256": {
        "43": "f79911460200bf0264206849bd901c6afdad0a60eec992e9276f11a87c82d041"
      }
    },
    {
      "id": "F-BUSY-ORDER",
      "owner": "F",
      "source_path": "podcast/tools/calendar-source-binding-fence.integration.test.mjs",
      "lines": [
        40
      ],
      "line_sha256": {
        "40": "4704c2b9003c3f7cb8151088b793a4b810d29c8faa0a4fe477fae37b651f1df5"
      }
    },
    {
      "id": "F-R5-ACTUAL-ERROR",
      "owner": "F",
      "source_path": "podcast/tools/calendar-source-binding-fence.integration.test.mjs",
      "lines": [
        53,
        54,
        55
      ],
      "line_sha256": {
        "53": "2fab8767eccfa6b0daeefbc8ca10e92b7934f96b34cb4ee1d59435016ac752d8",
        "54": "11a3080557235b5a9e92bfe2185ddd23adfe41a84f7ebeaf1c8b4dbbd44b7d52",
        "55": "a9f93c70e7272a3f2dd6df25f6244f5192528c84f9f529e9e93d1359bdd24a7c"
      }
    }
  ],
  "actual_source_locators": {
    "U2": [
      {
        "anchor": "const delta=",
        "line": 76,
        "line_sha256": "c7ab00b6cf88cb12ad3d7145c16029ab4da7a5007be6d671b298873f5c3f295d"
      },
      {
        "anchor": "const errorJSON=",
        "line": 77,
        "line_sha256": "ce4b60f12836d2774042c0471212d34b7cae43d6d08a60ec7ce8ac3e4fca7c95"
      },
      {
        "anchor": "const emit=",
        "line": 78,
        "line_sha256": "bc2d2179afcb3efe5c05a4ad51a6dd9e321ca579f5b32dddf36c2864e4cb8834"
      },
      {
        "anchor": "const capture=",
        "line": 79,
        "line_sha256": "1128199548b6072c330c30a285949a16173d6921331babdcb0ea453d1c641121"
      },
      {
        "anchor": "const runNegative=",
        "line": 81,
        "line_sha256": "af310a07d97c21e5555567b783d840de120697a8a1bd3d9dae81959bbff02d97"
      },
      {
        "anchor": "API-triples",
        "line": 83,
        "line_sha256": "9c3d7708ee8f88bd1b6a2c90c58a392b7009bbec2f4159ac546ecbf834d8ee93"
      },
      {
        "anchor": "API-deepfreeze",
        "line": 84,
        "line_sha256": "e13291cf0c4477ed514ba01086eb451129990443f60146c63c53c00a99048459"
      },
      {
        "anchor": "API-refresh-leaf-data",
        "line": 87,
        "line_sha256": "7ac378d46aff7904f66e732fd037727a8b7db88cb36b99eb39eeececcacd2993"
      },
      {
        "anchor": "PQ-P3",
        "line": 89,
        "line_sha256": "7745f5df0a1e955bd9ef4c6675eab7624a491997a8479cff8e2595cada653f7c"
      },
      {
        "anchor": "REG-first-inactive",
        "line": 96,
        "line_sha256": "7d03bc100a2d5151c79be328e978aa0a40ceac3f1f8d89fbebc9b8bf38499de0"
      },
      {
        "anchor": "PATH-",
        "line": 99,
        "line_sha256": "9e55bd3fc1dad1b84554f65b1c2b5f38cd67d1f99e7ca8d2e9f7b43f5225645e"
      },
      {
        "anchor": "AUX-receipt-census",
        "line": 101,
        "line_sha256": "c81099456602ef373ae52e9ebc96477cb6a85ef933264a2236fc5ac9901c5a77"
      },
      {
        "anchor": "AUX-audit-record",
        "line": 101,
        "line_sha256": "c81099456602ef373ae52e9ebc96477cb6a85ef933264a2236fc5ac9901c5a77"
      },
      {
        "anchor": "AUX-raw-text",
        "line": 103,
        "line_sha256": "33cb9812596a0c4ac7fb48dba3428ec8ba9f07f375ab7e4502e7d004607d1418"
      }
    ],
    "F": [
      {
        "anchor": "recordCase",
        "line": 14,
        "line_sha256": "cea55e3be64d38d2c742d6ef36ff4a5c1766be6875dcb5525abea455bfc53afd"
      },
      {
        "anchor": "recordCase",
        "line": 20,
        "line_sha256": "7c93be480249405264e1a54faf0a57377e580cca2df773ae87736867309ca4d1"
      },
      {
        "anchor": "recordCase",
        "line": 43,
        "line_sha256": "f79911460200bf0264206849bd901c6afdad0a60eec992e9276f11a87c82d041"
      },
      {
        "anchor": "recordCase",
        "line": 46,
        "line_sha256": "134431a45c255710b54b96f9c6fde42f70f9398143b5c60ad646a137665912a5"
      },
      {
        "anchor": "recordCase",
        "line": 53,
        "line_sha256": "2fab8767eccfa6b0daeefbc8ca10e92b7934f96b34cb4ee1d59435016ac752d8"
      },
      {
        "anchor": "recordCase",
        "line": 54,
        "line_sha256": "11a3080557235b5a9e92bfe2185ddd23adfe41a84f7ebeaf1c8b4dbbd44b7d52"
      },
      {
        "anchor": "recordCase",
        "line": 55,
        "line_sha256": "a9f93c70e7272a3f2dd6df25f6244f5192528c84f9f529e9e93d1359bdd24a7c"
      },
      {
        "anchor": "function runRecorded",
        "line": 20,
        "line_sha256": "7c93be480249405264e1a54faf0a57377e580cca2df773ae87736867309ca4d1"
      },
      {
        "anchor": "PART-delete-PIN",
        "line": 32,
        "line_sha256": "d0c65d433eac3cad7d4ade646583df5873605d8332f09bc9a13775645cf36abf"
      },
      {
        "anchor": "TYPED-root",
        "line": 43,
        "line_sha256": "f79911460200bf0264206849bd901c6afdad0a60eec992e9276f11a87c82d041"
      },
      {
        "anchor": "BUSY-then-drift-retry",
        "line": 40,
        "line_sha256": "4704c2b9003c3f7cb8151088b793a4b810d29c8faa0a4fe477fae37b651f1df5"
      },
      {
        "anchor": "TIME-offset-equal",
        "line": 36,
        "line_sha256": "f30c9ed378b775d985fb7a1e850123d11eb2d452724ae6a9c4cd1a99dee3843d"
      },
      {
        "anchor": "TIME-cutoff-minus1us",
        "line": 37,
        "line_sha256": "0ad33b74d14b070037e9ff0dcc1c15153fe2d9c19f69b88068214b79e403dd19"
      },
      {
        "anchor": "TIME-import-before-asof1us",
        "line": 38,
        "line_sha256": "22597115ecbacd4a1fee8715fed35b9f62b968db20bff19f8125afca1ef2f9cd"
      },
      {
        "anchor": "LOCK-parent-regularfile",
        "line": 53,
        "line_sha256": "2fab8767eccfa6b0daeefbc8ca10e92b7934f96b34cb4ee1d59435016ac752d8"
      },
      {
        "anchor": "LOCK-metadata-writefail",
        "line": 54,
        "line_sha256": "11a3080557235b5a9e92bfe2185ddd23adfe41a84f7ebeaf1c8b4dbbd44b7d52"
      },
      {
        "anchor": "MISSING-owned-cause",
        "line": 55,
        "line_sha256": "a9f93c70e7272a3f2dd6df25f6244f5192528c84f9f529e9e93d1359bdd24a7c"
      }
    ]
  },
  "shared_schema_unchanged": {
    "root_required": [
      "schema",
      "owner",
      "fixture_status",
      "seed",
      "source_tree",
      "fixture_ref",
      "helper_ref",
      "original_case_authorities",
      "expected_count",
      "observed_case_count",
      "missing_IDs",
      "proof_view",
      "execution",
      "cases"
    ],
    "defs_required": {
      "triple": [
        "path",
        "bytes",
        "sha256"
      ],
      "location": [
        "file",
        "subtest_full_name",
        "ID_declaration_line",
        "API_call_line",
        "assertion_lines"
      ],
      "errorFrame": [
        "name",
        "message",
        "code",
        "critical",
        "identity_to_sentinel"
      ],
      "error": [
        "name",
        "message",
        "code",
        "critical",
        "identity_to_sentinel",
        "cause_chain",
        "cause_identity_to_sentinel"
      ],
      "filePin": [
        "path",
        "exists",
        "kind",
        "bytes",
        "sha256",
        "device",
        "inode",
        "nlink"
      ],
      "runtime": [
        "execPath",
        "version",
        "pid",
        "argv",
        "cwd"
      ],
      "timing": [
        "utc_start",
        "utc_end",
        "elapsed_ns"
      ],
      "clock": [
        "mode",
        "injected_value",
        "actual_producer_bound_at"
      ],
      "snapshot": [
        "capture_point",
        "files",
        "expected_owned_leaves",
        "foreign_lock"
      ],
      "delta": [
        "created",
        "removed",
        "bytes_changed",
        "sha_changed",
        "inode_changed",
        "expected_zero",
        "assertion_passed"
      ],
      "expected": [
        "outcome",
        "code",
        "critical",
        "guard",
        "callback_delta",
        "same_error_identity_required",
        "cause_code",
        "same_cause_identity_required"
      ],
      "actual": [
        "outcome",
        "returned_type",
        "returned_value_json",
        "full_data_ref",
        "error"
      ],
      "invocation": [
        "entry",
        "API_parameters_json",
        "effect_present",
        "effect_source_line",
        "expected",
        "actual",
        "callback_before",
        "callback_after",
        "callback_delta",
        "runtime",
        "timing",
        "clock",
        "before",
        "after",
        "canonical_delta",
        "owned_lock_cleanup",
        "assertions_passed"
      ],
      "case": [
        "finiteID",
        "status",
        "source",
        "raw_location",
        "setup",
        "baseline",
        "mutation",
        "reseal",
        "invocations",
        "cleanup_after_receipt"
      ],
      "execution": [
        "selected_run_count",
        "command_argv",
        "command_pid",
        "cwd",
        "runtime_version",
        "timing",
        "stdout_ref",
        "stderr_ref",
        "exit_code",
        "actual_footer",
        "source_changed_after_run"
      ],
      "proofView": [
        "source_root",
        "view_root",
        "regular_copy_only",
        "hardlinks",
        "symlinks",
        "source_patch_stub_or_redirect",
        "source_before_manifest_ref",
        "view_before_manifest_ref",
        "view_after_manifest_ref",
        "source_after_manifest_ref",
        "historical_U1_before_manifest_ref",
        "historical_U1_after_manifest_ref",
        "all_transitive_inputs_sealed"
      ]
    },
    "new_schema_fields": 0
  },
  "initial_narrow_evidence_retained": {
    "U2_PASS": 33,
    "U2_FAIL": 4,
    "F_PASS": 39,
    "original_native_author_evidence": 68,
    "independent_reviews_consumed_each": 1,
    "targeted_fix_used_each": 0,
    "U1_and_integration_budget_reset": false
  },
  "current_task_operations": {
    "product_source_writes": 0,
    "test_writes": 0,
    "product_execution": 0,
    "selected_runs": 0,
    "seed": 0,
    "Cloud": 0,
    "refs": 0,
    "new_WT": 0
  },
  "graph_coverage": {
    "project": "jcv-podcast-temp-review",
    "generation": "2026-10-07T03:37:38Z",
    "paths": [
      {
        "path": "podcast/tools/lib/calendar-source-binding.test.mjs",
        "status": "excluded",
        "freshness": "missing"
      },
      {
        "path": "podcast/tools/calendar-source-binding-fence.integration.test.mjs",
        "status": "excluded",
        "freshness": "missing"
      },
      {
        "path": "podcast/tools/lib/calendar-source-binding.mjs",
        "status": "excluded",
        "freshness": "missing"
      },
      {
        "path": "podcast/tools/testlib/calendar-source-binding-fixture.mjs",
        "status": "excluded",
        "freshness": "missing"
      }
    ],
    "source_fallback": "Current candidate WT files and RootR2 immutable reviews; no reindex."
  },
  "metadata_created_at": "2026-10-24T13:11:34.082Z",
  "metadata_readback": {
    "sealed_at": "2026-10-24T13:12:48.411832+00:00",
    "root_HEAD_unchanged": "84ee22d780edcc1f1f0a15dc93d5d7c6d4645458",
    "four_readonly_source_pins_unchanged": true,
    "seventeen_authorities_unchanged": true,
    "prefix12820_exact": true,
    "shared_schema_original_sha256": "30f2213f0d17472b9385d4885aab4580cf6d877f278458ea51e2fd452f35f7ed",
    "own_documents": [
      {
        "path": "U2-R1-author-task.md",
        "bytes": 3203,
        "sha256": "2390eba14105e5abca7a816b8e19c435c157d44e93ff3c501491d9ca1d771df3"
      },
      {
        "path": "F-R1-author-task.md",
        "bytes": 3327,
        "sha256": "8b6c2d74af797024319ed5ae71feba9aa0be4e561a06f881a5eced2db56dc8a8"
      },
      {
        "path": "proof-contract-and-anchor-map.md",
        "bytes": 5538,
        "sha256": "93bca38871fe86507730bc5ab65e0302f244ac523ea508da476039fc678d5f3e"
      }
    ],
    "product_or_test_execution": 0,
    "source_or_test_writes": 0,
    "seed_Cloud_refs_WT_operations": 0,
    "both_selected_released": false
  }
}

<!-- END INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-R1-work-orders/input-pins.json -->


<!-- BEGIN INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-R1-work-orders/F-execution-amendment.md -->
# F 原唯一 R1 的獨立執行界線

Root已全文讀原F初審、root-disposition及這次F/common工單。原Pi只指定 **U2** 的 AUX-raw-text 需新helper；F39及R5三案沒有該完整DAG admission次序案例，F source也不import unit。原F39真PASS、缺的是入口變體／順序／逐call原始採證。故原草案「兩票一律等新helper」對F是多加的時序限制，由本裁定解除；U2仍等合法helper候選與新版U1 prefix。

F原R1可在same8f2 seed、34204B／4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f唯讀helper上，補齊原Pi有限map，完成原39 selected唯一一次。此句不接受舊helper或新captured helper，沒有採用c836 code、沒有helper第二實作／重跑、沒有減少原92／最終同版full5。最終合版仍在實際最終helper與全部tests相同bytes上驗，F作者這次Node與版本原樣記。

F唯一產品路徑仍`podcast/tools/calendar-source-binding-fence.integration.test.mjs`；unit/helper/fixture與其他產品全部唯讀，改U1 prefix的另一作者互不相干。本票不等U1收件、不碰其source；原18readonly view inputs按F自身closure封，不把unit虛列必要import。

新evidence只用原具名`C02-S2-K2-F-R1-source/`。舊初票固定receiptDir須改成本run新建的owned暫存目錄，再逐byte收件到新prefix；不能覆原F/U1/U2及其他歷史證據。修現有local recorder仍沿原shared closed schema，原39 cases／所有variants／R5 causes全保，不新增finiteID、export或framework。

Root明定唯一direct selected增加`--test-reporter=tap`，只確定raw格式，不增加run：

```text
$ACTUAL_NODE_BIN --test --test-concurrency=1 --test-reporter=tap '--test-name-pattern=^C02-S2-K2-F finite executable cases|^C02-S2-K2-R5 finite lock and owned-artifact boundaries retain exact causes' podcast/tools/calendar-source-binding-fence.integration.test.mjs
```

Cloud CLI派送以原native `codex cloud exec --attempts 1`建立本次R1執行task，lineage指回初票`task_e_6adc9dea2dec832380cce775527f56e1`及原Pi map；這是原票唯一targeted fix，不是重置原票或另買新budget。原草案「不啟新task」意在禁止作者自派，此處具名覆蓋實際CLI的task容器差異；作者仍不得自派任何task／model或改branch／seed。Root另SUBMIT_RELEASE之前，只有metadata準備權。

source與採證先靜態一次寫齊；不做syntax/probe/import試跑，run後無論成敗都封版，FAIL保actual與缺件即止，不再source修正／重跑。原review報告與歷史receipts不改，不把本次before補作歷史。此R1不改Root/main refs／既有index，不做Root產品代寫；後續單writer依原native原件精準回收。

<!-- END INLINE podcast/review/system-completion-2026-10-24/C02-S2-K2-UF-R1-work-orders/F-execution-amendment.md -->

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


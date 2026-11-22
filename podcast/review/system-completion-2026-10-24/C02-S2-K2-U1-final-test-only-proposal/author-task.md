# U1 額外 test-only author task：本人已批准，一次實作，原16與舊assert完整收證

只有實際收到 Root SUBMIT_RELEASE 後的真 native Cloud task 才施工；本 metadata 準備不自行提交。下方原 proposal 的 PROPOSED_NOT_AUTHORIZED／待本人核准與舊full5命令是歷史狀態：本人 `核准這一次測試窄票` 的 owner-approval 及 Root execution-amendment 明確覆蓋這些時序／命令；其六個修正點、guard／assert與Done全部保留。這是額外獨立一次票，不復活或重置舊U1修輪，也不花U2/F修輪。

起點是 Git HEAD `8f2a63807e4db6923177219adc2076829678c5a0`、tree `cfb2cde34f5723a4d5f82d6c2b06693206bbcbe3`。先純讀驗本 checkout HEAD、unit/helper/fixture與以下pins；不從84ee重寫、不借controller現index或別checkout。唯一產品路徑 `podcast/tools/lib/calendar-source-binding.test.mjs`，只能改原bytes[0,12820)的U1/舊回歸區。原unit 28041B／SHA7560f0ae63703a7eebf7939e23c7db4fec74cfa9227373f6151e72b499907312；原prefix SHA c4ef98cd7750daa01087ed4bdc7e1efedd78514dcdaf6a8bc0e95ed6555e656f。最後15221B suffix SHA a178e2ce214bc0ec9466760aadf1e6dd5be25f59070e9d6ac6a821f700014d2a必逐byte原樣，包含最後newline，不能插改U2或在其後加任何內容。新prefix若變長，交實際新boundary size/SHA，最終仍以原15221B為suffix。你不是唯一作業者，不revert他人／dirty／untracked。

U2依賴既有 imports/aliases 與 repo/range/base/prepareArgs/state 等globals：全部名稱與參回語意保留。`prepareArgs(f)`仍回同podcastDir/requestPath/expectedSha256/write:true，`state(f)`仍回同episode/request/binding/view/adoption，`normal()`仍{f,made,bank}；加assert/局部採證不改這些供U2用的形狀。不得改sharedfixture、helper、legacy parser／P/Q、prepare-calendar、F或V/S source/test，不新增export/共享recorder/framework。真正helper仍34204B/4d644e…，足以驗原16；不要採入、recover或依賴新helper admission票的captured code／失敗setup。

先全文讀這些**已存在本seed**的原16／恢復assert／fixture／case-schema權威，非只讀檔名。原件中已過時的派送／budget／full5指令只由本次批准與execution-amendment覆蓋，原mutation/guard語意不變：

- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U1-work-order/work-order-draft.md` (5000B; SHA256 `5b38325e5d260912b87a289aa86895029726b7f15e1fcc9750d7e8b08bce2d24`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U1-work-order/case-map.json` (8486B; SHA256 `59e29440ed3b9a764bbba3a35a531dd49c0650406acf5cc7cbed28d3195feb7e`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U1-R1-work-order/seed-inputs/original-unit-before-U1.txt` (8814B; SHA256 `0929096a7a16d58a49f1da00decf2bf4e625a3744a0a827a13e38a40a6704cf6`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U1-R1-root-dispatch/controller/u1-r1-proof-gate.json` (14201B; SHA256 `41c30f5201380b1eac73fbc6986d96ce70df10875122a7193846118b2174bb9a`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-test-work-orders/case-partition.json` (7208B; SHA256 `2c0b377623356255dcd6e1593cc1d5dee99c03ae2bef130c5e705aad77b1fdc5`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-finite-tests-work-order/case-census.json` (38266B; SHA256 `dab713d90e3b4c906ef67d2499bb457827b0f8c2129564b02892320334133364`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/fixture-actual-state.json` (6582B; SHA256 `8b3118c4b4aa2e8f5fc024649ccc875368325eb0b26d9470c3279b565b16db03`)
- `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/shared-receipt-schema.json` (26310B; SHA256 `30f2213f0d17472b9385d4885aab4580cf6d877f278458ea51e2fd452f35f7ed`)

原case-map16 IDs exact：["O16-P0", "O16-N1", "O16-N2", "O16-N3", "O16-N4", "O16-N5", "O16-N6", "O16-N7", "O16-A-market-census", "O16-B-status-progress", "O16-C-sameintent-active-progress", "O16-D-alternate-binding", "O16-E-previous-binding", "O16-F-month13", "O16-API-data", "O16-RANGE-generic-Friday"]。它們仍逐case實際assert與receipts；兩smokes及舊SYNC_TIME分開legacy receipts。SYNC_TIME放原 `C02-S2-K2-U1 original Pi16 executable finite projection` parent內，不成新finiteID；O16-N6仍只B cutoff→LINKAGE_INVALID，不能拿TIME替換。parent與兩smoke names保持能被下列Root精確selector選中，不能讓任一原16/舊assert因改名或skip不跑。

全部source／receipt靜態齊備後，只執行這一次direct命令，第一個元素換成native實際Node絕對path，其餘arguments exact（pattern是一個argv，不帶shell引號字元）：

```json
["$ACTUAL_NODE_BIN", "--test", "--test-concurrency=1", "--test-reporter=tap", "--test-name-pattern=^(?:C02-S2-K2-normal |C02-S2-K2 caller |C02-S2-K2-U1 )", "podcast/tools/lib/calendar-source-binding.test.mjs"]
```

不另跑syntax/import/probe、U2/F、舊focused5或另一harness；不借main node_modules、不install/preload/envwrapper/stub/mock helper。runtime execPath/version由唯一真process原值採證，不冒Node24。完整raw/footer實際若有selector filter skip須如實列，並獨立核原16＋兩smokes＋SYNC_TIME都真到達；不拿parent footer加總當92unique。一次命令結束即封after與交付版，無論RED/PASS都不得再改產品／測試／proof後重跑；失敗先留真raw／partial receipt／missing即停。後續只可純文字/JSON/bytes的raw行號mapping、SHA/manifest與原件收件，不再執行產品。

使用原05a允許的19檔獨立ordinary-copy proof view：保完整相對布局，每leaf regular nlink1、與source不同device/inode，所有ancestors無symlink，不hardlink、不新WT／checkout／全repo copy、不stub/patchview source。先完成唯一unit的真final bytes，再從本Cloud checkout複製final unit及18readonly路徑入view；prefix裡repo依file位置解析仍指此view。source final-before＝view-before＝view-after＝source final-after＝executed unit＝交付native source；seed baseline另保。只在view跑唯一命令。unit內save另以mkdtempSync建立每run新自有evidence dir，實際proofdir由runtime raw/diagnostic記；任何原U1/R1/U2/F prefix不得被覆寫，不能以環境skip替代save修正。

以下是same8f2的19路徑（unit可按批准prefix變動，其餘18readonly；其中17是source/factory/official/receipt/profile/PQ inputs，另package1）：

- `podcast/tools/lib/calendar-source-binding.test.mjs`: 28041B / `7560f0ae63703a7eebf7939e23c7db4fec74cfa9227373f6151e72b499907312`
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

已存U1-R1的47件歷史與U2/F的68件author原件在本seed，author保存checkout前後SHA/inode；不能把它們當view input或重寫。V/S新87 native delta只在controller index，沒有進8f2；controller另封護，作者不能到外checkout找它們。每次API的正常setup、mutation後API前、API後cleanup前取得本case全owned bank真pins（bytes/SHA/inode/missing/集合）；producer合法新增與後續read/refresh/leaf零canonical delta分帳。API handle不可clone/spread或用JSON還原成authority。

兩個normal P0/RANGE在cleanup前持久化request＋七artifact真raw及JSON/fullrefs/inode；G/B/annual market/weekend/effectiveP/Q lineage raw內容與triples全部實比，不只path/hash型別。read/refresh/leaf每呼叫各自真before/after、frozen handle+data、fresh身份、leaf callback1；no-range回B全range，sameintent descriptor/reused/bound與七件inode exact。原fixture8exports與reseal七state欄／可選語意／side effects按actual-state原件記，沒有第9 recorder export。

唯一額外evidence前綴：`podcast/review/system-completion-2026-10-24/C02-S2-K2-U1-final-test-only-source/`。交README、execution.json、selected.stdout/selected.stderr（空也交）、seed-baseline及真final-source-before/after、view-before/after、executed/unit完整執行版、case-receipts.json、legacy-receipts.json、逐ID source/TAP/raw映射、fixture-contract與normal/P0、normal/RANGE真原件、歷史before/after、self-excluding delivery-manifest。採schema下述U1/16 metadata適配；不能expected合成actualerror/時序/假before/硬填PASS。因未完成而留空/缺receipt必明列。

作者實際Git diff只unit自有prefix＋這個具名前綴。先查ignore，正常 `git add --` 精確自有路徑；只有check-ignore命中的具名小evidence才 `git add -f --`，不add-A／整review／secret／大raw-media。所有真原件都要在native完整diff可取回，不只口頭說存在tmp。Root後續單writer recovery，new U1 prefix成功才U2R1接新版prefix；F-R1另檔不相互覆蓋。本票一實作＋一原Pi，失敗不auto修。單票Done仍不等於K2／全92／full5／Node24／C14／43rows／S2／CI／native/formal。

以下五份本輪批准/工單metadata**完整inline**，即使尚不在8f2也已全文注入；不要求作者找不存在檔。其原 bytes/SHA由controller preflight封，不覆寫原件。


<!-- BEGIN INLINE owner-approval.json -->
{
  "schema": "owner-extra-U1-test-only-approval/v1",
  "source": "current user async reply",
  "questionItemId": "[\"request_user_input_async\",\"call_ca8a446922e04496aa2cf39b3a7df007\",0]",
  "owner_words_verbatim": true,
  "owner_words": "核准這一次測試窄票",
  "decision": "APPROVED_ONE_EXTRA_TEST_ONLY_TICKET",
  "approved_proposal": {
    "path": "podcast/review/system-completion-2026-10-24/C02-S2-K2-U1-final-test-only-proposal/work-order.md",
    "bytes": 4828,
    "sha256": "a6e7d4401cd8f9d980da8e91ff63de1a14958524535da493b0d85fa2e019b695"
  },
  "product_write_allowlist": [
    "podcast/tools/lib/calendar-source-binding.test.mjs"
  ],
  "production_helper_changes_allowed": false,
  "Cloud_implementations": 1,
  "original_Pi_reviews": 1,
  "automatic_further_fix": false,
  "if_failed": "PRESERVE_AND_STOP_THIS_TICKET",
  "other_independent_work_continues": true,
  "submitted": false
}


<!-- END INLINE owner-approval.json -->


<!-- BEGIN INLINE authorized-boundary-pins.json -->
{
  "seed": "8f2a63807e4db6923177219adc2076829678c5a0",
  "unit_path": "podcast/tools/lib/calendar-source-binding.test.mjs",
  "unit_bytes": 28041,
  "unit_sha256": "7560f0ae63703a7eebf7939e23c7db4fec74cfa9227373f6151e72b499907312",
  "protected_U2_suffix_offset": 12820,
  "protected_U2_suffix_bytes": 15221,
  "protected_U2_suffix_sha256": "a178e2ce214bc0ec9466760aadf1e6dd5be25f59070e9d6ac6a821f700014d2a",
  "helper_source_edited": false,
  "new_Cloud_submitted": false
}

<!-- END INLINE authorized-boundary-pins.json -->


<!-- BEGIN INLINE work-order.md -->
# 原16驗收最後一張測試窄票（待本人核准）

狀態：PROPOSED_NOT_AUTHORIZED。不是U1第二修自動放行，不重置先前實作／修正／整合額度。原計畫明定「每個小包一輪實作、一輪獨立反證、最多一輪定點修正」；U1唯一修輪已用，沒有再派Cloud。

已真進展：task_e_6adc88ef42188323b1166f255e5b0991／Node22.22.2唯一focused5為52PASS、原16真TAP全PASS。原作者47份證據已收件另存；5項缺口見 ../C02-S2-K2-U1-R1-root-dispatch/controller/u1-r1-proof-gate.json。原05a僅語意裁定允未接受候選test-only與exact-copy proof view，未授下一次source修。不得把歷史API後pins變成before、不能從expected guard補造actual error或逐案時序。

## 授權請求的實際範圍

只准真Codex Cloud修改既有 `podcast/tools/lib/calendar-source-binding.test.mjs` 的原U1／舊回歸區及其局部採證；不改34204B helper、6268B sharedfixture、prepare-calendar、legacy、金融政策或任何production source。若先收U2新增37，該append區全bytes readonly，不改其guard／mutation。F39獨立檔也readonly。原16IDs／同點mutation／expected code不變，原92unique不縮。

沿同一K2 WT與branch，不新完整副本；一次真Cloud實作＋一次原Pi覆核，最多一次合版Root必要full5，不再自動追加修票／重跑。這張失敗保原件即止，其他獨立線繼續。實際seed／prompt／input pins待批准後按最終候選封版，未批准不推seed或提交。

## 六個有限修正點

1. **消除歷史覆檔**：原unit第24–27行固定歷史save prefix改為每run新建自有proof目錄（`fs.mkdtempSync`／os.tmpdir，保相對資料布局）。每run原始stderr／diagnostic明列actual proof path；作者在測後把真原件逐bytes收進本票清單，原U1/R1歷史prefix不寫。一般assert始終執行，不用環境旗標跳過／替換helper或mock變綠。不要求新增可配置框架；不可清別人temp。
2. **恢復舊assert**：保N6只B cutoff→LINKAGE原case，另保舊同步request+B cutoff早1μs→TIME_ORDER_INVALID回歸（不冒新增unique ID）；omitted requiredRange應回完整B range；annual market TWSE與週末例外；effective policy ref exact B.policy_ref；P3→P2→BASE與Q真raw full triples；sameintent descriptor／reused／bound及七件inode保。
3. **真API邊界**：read／refresh／leaf每個呼叫前先取owned全bank pins，呼叫後比較bytes/SHA/inode；read/refresh handle及data遞迴freeze，refresh fresh handle，leaf收到本次fresh handle而非舊物件、callback恰1。producer WRITTEN的預期新增與後續readonly零delta分開保存；API-data及RANGE不再用API後兩份pins冒before。
4. **逐案真採證**：每原16先合法正常baseline；記錄actual mutation和非目標前置，錯誤直接捕name/message/code/critical/cause（無cause明記實際absent）、callbacks、setup failure分欄、runtime/PID/clock/UTC與hrtime。失敗記原錯立即失敗，不catch任意throw當通過。source/subtest精確名在source中記；完整raw收完再建立真行號映射，不能預填尚不存在位置。
5. **normal與API原件**：P0／RANGE producer返回即保存真request＋七artifact raw bytes／JSON／refs／inode與全P/Q lineage原raw refs，before cleanup。正常truth只描述本次run；保API完整G/B/annual/policy/registry/range、read/refresh/leaf資料。Root補充census可引用但不倒稱原R1已交。
6. **契約與交付**：按實際8 exports封fixture signature、每個reseal state欄位／可選語意／side effects，fixture原件readonly；與U2/F封同receipt schema，兩票仍各自local recorder，不虛造第9export。交全部原始流、真執行版before/after、原16source/TAP/receipt映射及自排除manifest。沒有case前before就明列缺件，不能用本次補造歷史。

## 唯一驗證與終點

靜態修齊才跑一次原focused5、concurrency1、不filter；使用當環境真Node execPath/version，不冒Node24。只允原既有 dependencies.mjs import，不新增preload、helper wrapper或stub；無syntax/probe/harness試跑。一次結束才封after與交付版，跑後不得再改source。Node22與Root Node24分清；最終合版Root full5仍須在最終相同bytes，counts不與其他作者加總。

原Pi一次只覆核此票source／真原16及缺口閉合，0越權代寫；依現行MCP只提供原文語意，若需工具工程審另走既有local launcher。Root獨立核scope、原件與最終版。任一缺口仍在則INCOMPLETE，0第二Cloud或第二修。單票Done不代表整體K2、S2、43rows、CI、手機或formal；full gates保原。

回滾：不採本票候選hunks，原U1/R1／U2/F／原生流／負件全保。這份是具體審核包，不是已獲追加授權。


<!-- END INLINE work-order.md -->


<!-- BEGIN INLINE execution-amendment.md -->
# 本人核准後的單次驗證範圍（Root Ruling）

原4828B提案與本人核准原文保留。本票仍只改unit原U1/舊回歸區，不改helper/fixture或U2自有15221B後綴；一真Cloud、一原Pi，失敗停。提案的full5驗證在原稿時尚無U2/F後來追加案例。現U2初票37中4已知失敗且待原R1，讓本票一次run被別票未修錯誤吃掉，不是在驗原16。

Ruling: 作者一次命令改為direct Node只選原U1 parent＋兩legacy smoke（全部原16/舊回歸assert仍必真跑；新增舊同步TIME regression必放本U1 parent內，不算新finiteID），不跑U2/F、不用absolute controller loader：
```text
$ACTUAL_NODE_BIN --test --test-concurrency=1 --test-reporter=tap '--test-name-pattern=^(?:C02-S2-K2-normal |C02-S2-K2 caller |C02-S2-K2-U1 )' podcast/tools/lib/calendar-source-binding.test.mjs
```
此改動只分清owner驗證，不降低原92／合版full5／Node24或CI門；Root最後仍在同版跑一次full5，作者footers不相加。因closure純node:*可用17原source/factory inputs＋unit及package19檔exact-copy view，不借main node_modules、不安裝/重導preload。原readonly helper目前34204/4d64足以驗這原16，不依賴AUX admission修正；actual execution pin必記真版本。

U2現有後綴從byte12820至EOF要原bytes保留，只有原prefix可以按批准scope修改。新增legacy TIME回歸置原U1 parent，不在U2後綴後另加內容。保原factory/prepareArgs/normal/state/artifacts參回形狀與U2所用globals；只強化assert與局部採證，不創共享recorder出口。source完整前不試跑，跑後不改版；全部raw/真正pre-API before/actualerror/clock/正常raw原件及每run新proof目錄仍全按原票交，原歷史prefix不寫。

額外ticket下遊：若成功，新U1 prefix由Root封新size/SHA，U2-R1再以同一已核新版prefix只改自己後綴；這是明授順序整合，不復活舊U1修輪，不把helper初票FAIL改PASS。原Pi唯一一次覆核本16及新增來源，仍不代表全K2/S2/native完工。


<!-- END INLINE execution-amendment.md -->


<!-- BEGIN INLINE receipt-adaptation.md -->
# Root 已同意的 U1 receipt 包裝適配（metadata only）

來源原件 `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/shared-receipt-schema.json`：26310B／SHA256 `30f2213f0d17472b9385d4885aab4580cf6d877f278458ea51e2fd452f35f7ed`，已存在 same8f2 seed，原檔不改。

依 Root 本輪明示裁定，本票只適配下列封閉 owner/count 包裝：`properties.owner.enum=["U1"]`、`properties.expected_count.enum=[16]`；原 owner/count conditional 換成本 U1 branch，expected_count=16、cases.maxItems=16。`schema` 仍是原 `k2-uf-shared-case-receipts/v1`。全部 case/error/location/ref/before/after/runtime/clock/invocation/delta 結構及 closed 語意維持原件；原結構容許空值只供未完成記錄，不能冒 PASS。

`cases` 只收原 case-map 的16 IDs。observed_case_count/missing_IDs/status按真執行，FAIL先保存 actual，再讓原assert失敗；不能為湊16造未執行before、timing、cause或PASS。

兩個原 smoke 與舊同步 request+B cutoff 的 `SYNC_TIME`，另交 `legacy-receipts.json`，標 legacy_name／真 source/raw/API receipts，不加入 finiteID census，不把 expected_count 改19。SYNC_TIME 必在原 U1 parent 內，不改 O16-N6 的 B-only LINKAGE_INVALID。三個 legacy 的實際 call/error/before/after 同樣保原義務；不是新增共享 recorder/export/framework。

<!-- END INLINE receipt-adaptation.md -->

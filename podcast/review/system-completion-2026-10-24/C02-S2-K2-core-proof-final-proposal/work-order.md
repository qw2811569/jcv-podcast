# K2 core proof 額外收尾提案

`PROPOSED_NOT_AUTHORIZED`。供Root審核後決定是否向本人提出。現在 Cloud／測試／產品修改／seed push 均為0。原 helper setup FAIL、U1額外票 FAIL、F-R1 INCOMPLETE及已用修輪保原，不重置預算。U1原Pi167已回INCOMPLETE，本次failed新prefix不接受。

## 唯一 owner 與起點

擬由同一真Codex Cloud writer負責3檔；controller收件、Root整合：
- `podcast/tools/lib/calendar-source-binding.mjs`
- `podcast/tools/lib/calendar-source-binding.test.mjs` 的 U1 prefix；U2尾端15221B／SHA `a178e2ce214bc0ec9466760aadf1e6dd5be25f59070e9d6ac6a821f700014d2a`逐bytes保留，不能交U2作者修prefix。
- `podcast/tools/calendar-source-binding-fence.integration.test.mjs`

Root可具名映射未接受review input：helper34358B/c8365f…、unit33632B/41363b…（prefix18411B）、fence22072B/bad3ff…。native blob／SHA／origin在input-pins.json；均未apply或接受。actualseed與最終argv／closure待本人批准後另封，8f2/d586不冒新執行版。

## 最小hunks與原義務

| 範圍／原件定位 | 唯一有限修正 |
|---|---|
| helper c836 L125–132、fresh L207 | 早期assertAdmittedInputs五ref一律raw readRef，不帶json:true，核既有ADMITTED bytes/SHA；fresh保aux links之後、descriptor之前。validateSources保原JSON載入／annual parser位置與loaded.annual.raw等回形狀，不能整段提前、改guard或移除後段full-ref核。 |
| unit L61 market census | 去除raw annual JSON.market的錯誤前置投影，從真正parsed annual_view讀觀測，保TWSE及兩市場前置，再做原duplicate-TWSE＋drift mutation→VIEW_INVALID。不能改helper／fixture迎合錯測試。 |
| unit L26–46、48–71 | 六缺口一次閉合：每run新proofdir；恢復IMPORT_REQUIRED零寫、bytes exact；N6 B-only LINKAGE保；SYNC_TIME必用8814原值2026-10-24T01:55:00.844666+00:00，不用作者01:58:52.525576。data六keys exact＝[G,B,annual_view,policy,registry_identity,range]。omitted B range、annual/weekend、effective ref、P3→P2→BASE/Q triples及sameintent七inode保；P0/API三call/RANGE必assert真零delta，read/refresh完整data、P/Q raw留。freeze/fresh/callback保，producer新增另算。保持U2依賴的局部bindings、參數／回值形狀。 |
| unit recorder／fence L14、20及各body | 各自local recorder交完整closed schema：U1只沿已封owner/count=16適配、F=39沿原件；不改shared schema。逐call先保存actual return/error，再assert；注入完成/API前before、API後/cleanup前after，分inject/API/cleanup delta，實比bytes/SHA/inode。真args、cause chain/identity/callback、runtime/PID/UTC/ns/clock、baseline/reseal/refs、source/TAP全存；FAIL先落actual再傳播，不能finally硬PASS。 |
| fence L32、40、43、36–38 | 保已補PART-delete-PIN三入口、健康BUSY後drift／owner unlock／兩retry、健康private handle後missing-root五入口；將其真before/after接入schema。REF十案各四入口、PIN四案各兩模式、EFFECT三identity不縮。TIME5補actual asof/bound、等instant／±1µs與非目標合法前置；不以expected或毫秒截斷代觀測。 |
| fence L53–55／normal保存 | parent實際Error用errorFrame保存完整message/cause EEXIST與callback0；metadata保wrapped LOCK_INVALID、cause===EIO sentinel；missing保BOUND_ARTIFACT_MISSING/cause ENOENT。三案own cleanup／零delta必實比，finally不硬PASS。正常baseline、request、七artifacts及inputs raw須cleanup前保存。 |

unit原16＋F原39＝55 unique完全保留；兩smokes及SYNC_TIME另列3 legacy。helper proof只連原U2 AUX authority，不加ID／抵92／冒U2原37已跑。fixture原8 exports/reseal契約保，0新export／共享recorder／framework；其餘prod/tests、P/Q、registry、VS87與全部歷史唯讀。

## helper proof與實際原件

只在本票新review前綴放review-only proof，沿原helper工單。先正常prepare(write:false)→IMPORT_REQUIRED零寫，再write:true/read成功；改owned TPEx JSON.data.content保text，以結構化JSON修改取代失敗needle，不添新case。

逐項合法重簽request.inputs、retrieval tpex metadata、audit body bytes/SHA及request receipt/audit refs、normal-import inputs/refs、adoption inputs/import、兩D的raw/retrieval/extraction/import/adoption嵌套、G→B.view→intent.requestSHA/binding與PIN。原wrapper/URL/id/time/profile/policy/registry與所有非目標links均按actual triples assert。API前保存合法mutated bank；read完整B triple必真SOURCE_ADMISSION_INVALID/critical，after零delta。

normal與mutated兩組五input原bytes、request、七artifacts、receipt/audit、全部refs及API前後bank都在cleanup前保存。舊token-not-unique只到setup，舊FAIL不追填。

## 擬請本人另核的執行例外

擬允**同一真Cloud task內最多4次開發測試，再封版唯一最終驗證批次＋一次原Pi**。≤4指作者啟動的開發驗證命令次數，syntax/probe亦各計1；Node --test內建worker及測試依原義務啟動的兩OS子程序不另計作者命令，仍逐PID採證；每次均保存執行版全bytes/SHA、argv/runtime/起訖/exit、完整stdout/stderr、失敗actual/partial receipts及前後pins，成功亦留。可在此上限內按實錯修上述hunks；缺依賴／越界／用滿仍不能封版就停。不得另開Cloud、刪負件或用wrapper/skip/mock/preload湊綠。

擬封版批次只有兩個direct Node命令，依序各一次、第一RED停；兩命令間0source/proof修改：
1. `node --test --test-concurrency=1 --test-reporter=tap --test-name-pattern=<原U1 parent/兩smokes + 原F/R5兩parent聯集> <unit> <fence>`。完整pattern在pins；不選U2。
2. `node <本票review-only proof.mjs> <actual proof-view root>`，只驗上述原helper proof。

**封版一批、兩process**；Root於actualseed前封兩argv與純node:* closure。真Node execPath/version記原值，不冒Node24。regular-copy view相對布局完整、nlink1、inode不同，0symlink/hardlink/新WT/外checkout／環境wrapper；不改正常dependencies。source final-before＝view-before＝view-after＝source-after＝executed＝native交付。封版後任何改版或失敗立即停，無自動下一Cloud／修輪；只一次原Pi審同版source與完整原件，舊167 INCOMPLETE不冒新封版審。

## Done／reject／rollback

Done須55真subtests＋3 legacy、helper合法DAG proof、所有原assert與完整closed receipts／normal raw／actual error閉合，且Root scope、protected suffix、readonly、版本pins與原Pi同版通過。交每run獨立目錄、raw／case map、fixture契約、歷史SHA/inode、自排除manifest與真native full；每件diff可取，check-ignore未命中就正常具名git add，禁add-A／整review。不得只用footer、schema空值或作者summary通關。

少case/variant、guard改弱、before錯位、R5 cause缺、正常raw缺、source不一致或任一負件未交即REJECT/INCOMPLETE。rollback是不採候選，保舊版/負件與他人dirty。全92／同版full5／Node24／43rows／CI／K2/S2／手機native/formal原門保留。

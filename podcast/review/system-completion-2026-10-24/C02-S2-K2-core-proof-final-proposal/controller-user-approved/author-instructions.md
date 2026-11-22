# Core作者執行與完整交付要求

先核actual seed/tree/三native inputs與下表全部required files；每件從本checkout全文讀，缺檔或pin mismatch具名停，不用controller外部path。Git存在檔不用把全source/schema重抄進回答。14 metadata已在seed；10件controller provenance不是作者必讀，不需去外checkout抓99963B舊packet、215857B全census或舊全TAP。這不是重審整個舊bank，也不改寫原負件。

## 原三檔的必要targeted fixes

- helper c836早期assertAdmittedInputs五ref一律raw readRef，無json:true，按原ADMITTED bytes/SHA；fresh仍在aux links之後、descriptor之前。validateSources的較晚JSON載入、annual parser時點與loaded.annual.raw/TPEx value回形狀保，後段fullrefs核驗不能少；不能只移除json旗標卻讓後段拿Buffer當原parsed holder。不要改admitted bytes、guard、policy/parser/fixture來迎合測試。
- unit保原16全部義務，不只修A的raw annual array.market；用真parsed annual_view觀測，保兩市場前置→原duplicate-TWSE mutation→VIEW_INVALID。恢復IMPORT_REQUIRED零寫與bytes exact、N6 B-only LINKAGE、omitted B range、annual/weekend/effective-ref、P3→P2→BASE/Q triples、read/refresh完整data及P/Q raw、sameintent七inode、freeze/fresh/callback。data exact六keys=[G,B,annual_view,policy,registry_identity,range]；SYNC_TIME精確恢復8814原assert值2026-10-24T01:55:00.844666+00:00，不能用01:58:52.525576替代。SYNC_TIME放U1 parent作legacy、不增finiteID。P0/API三call/RANGE的真零delta必assert，不能只有算完dump。
- unit/F各自local recorder保closed schema全部原義務；U1僅owner/count適配U1/16，F=39，不改shared schema/fixture/export，不新增共享recorder/framework。每run新proofdir防覆歷史。先存實際return/error與case狀態再assert；setup/斷言FAIL也先保存actual/partial並原throw，不finally硬PASS。
- 每API invocation在注入及全reseal完成後、API前capture真before；API後cleanup前真after，分baseline→inject/API/cleanup delta，實比bytes/SHA/inode/missing。真API名/args、return/errorFrame、原cause chain/identity、callback次數、runtime/execPath/PID/UTC/ns/clock、setup/baseline/reseal/source refs/TAP全交。不是post-call假before、只有aggregate或expected echo；每案未跑如實NOT_RUN/partial。
- F39所有既有variant全保：REF十案各四入口、PIN四案各兩模式、EFFECT三identity；PART-delete-PIN三入口、健康BUSY後drift/own unlock/兩retry、健康handle後missing-root五入口全接真正before/after。TIME5存actual asof/import/adopt/bound/cutoff與等instant/±1µs、非目標合法前置，不能以expected或Date毫秒截斷代觀測。
- R5 parent保存實際Error完整message/cause EEXIST與callback0；metadata保wrapped LOCK_INVALID且cause===EIO sentinel；missing保BOUND_ARTIFACT_MISSING/cause ENOENT。三案owncleanup與真零delta實比，錯誤身分不由序列化expected捏造。正常baseline/request/七artifacts/五inputs raw、receipt/audit與truth refs在cleanup前直接持久化，不能只留temp路徑或空normal/。

## helper原合法DAG proof，只有這個既定範圍

review-only proof.mjs位置固定如下final argv，不是第四個產品/新suite或通用wrapper。先正常prepare(write:false)→IMPORT_REQUIRED且零寫，再write:true/read正常。以結構化JSON改owned TPEx data.content、保text，不用已失敗的needle。

合法重簽request.inputs、retrieval TPEx metadata、audit body bytes/SHA與request的receipt/audit refs；normal-import inputs/refs、adoption inputs/import；兩D的raw/retrieval/extraction/import/adoption嵌套；G→B.view→intent.requestSHA/binding與PIN。原wrapper/URL/id/time/profile/policy/registry與所有非目標links按actual triples assert，不能僅因先撞SOURCE_ADMISSION便稱整個DAG合法。API前保存完整合法mutated bank，read完整B triple真SOURCE_ADMISSION_INVALID/critical且after零delta。

正常／異常兩組五input原bytes、request、七artifacts、receipt/audit、全refs與API前後bank，全部cleanup前保存。舊helper token-not-unique只到setup、原票缺product path，這張新mapping不能追填它們。proof不加新case、不抵92或聲稱U2原37已跑。

## regular-copy view、預算與封版

六mjs literal import closure目前只有node:*及已pin本地檔；下表20件是最小原closure，17readonly必與seed相同，三products可在scope內修。原factory八exports/ reseal參回不變，沒有record/save公開API。作者新增的唯一proof必另封SHA；freeze時靜態檢查其全部真transitive imports/data inputs並逐件pin，不漏dynamic/relative inputs，不加package/loader/模擬K。所有必要relative layout完整regular-copy到本task owned、非Git checkout的proof-view；至少20+proof，不copy整WT/Git/authority bank/credential，不借controller/5af。

逐檔regular、nlink1、source/view不同inode且無symlink/hardlink（含parent），source/view before/after SHA/stat完整。view不是authority；fixture仍在原owned tmp造bank。source-final-before=view-before=view-after=source-after=executed=native交付。實際Node execPath/version照真值，不冒Node24；不得借依賴／install／envwrapper/preload/shim。

最多4個作者啟動dev驗證命令，syntax/probe也各算1；每次run前封該版三source/proof與readonly pins，逐命令保存實際argv/cwd/execPath/version/作者test child PIDs/UTC/ns/exit/fullstdout/stderr、所有失敗actual/partial及各版executed bytes。可在此上限內修本scope；不要shell迴圈包更多命令，也不另開Cloud。內建test workers/原義務OS children不另計作者命令但逐PID保存。source/所有case/完整採證靜態齊後freeze，才執行下面唯一兩final direct argv；cwd都實際proof-view root。

第一final RED/partial/missing不跑第二；兩final之間不改source/proof，封版後任何失敗即停、0重跑/下一Cloud。PASS亦不擴suite。只final同版原件交原Pi一次；原legacy/finiteIDs各自對照，不能把parent/footer/多dev版相加充55/92。純read/Git/runtime version盤點不當產品驗證，不代表允許多probe。

## 先採證再執行，原件須在native完整diff可取

新proof/全部小證據只在podcast/review/system-completion-2026-10-24/C02-S2-K2-core-proof-final-source/。先備dev01…dev04/final各自採證路徑，保存每版source-before/executed/after、fullraw、逐case closed receipts、fixture/reseal/refs、normal/DAG原件與歷史SHA/inode保護；空stderr也交。只有final所有before/executed/after/delivered同bytes，dev保各版且不覆舊負件。失敗照留完整raw/actualcase/missing，不能只交code或summary。

README列真完成/未驗、實際有限case/legacy/原helperproof、資料與依賴缺口；自排除delivery-manifest逐實檔path/bytes/SHA。正常truth refs指可取實檔，不指已cleanup的temp；完整error causes、API前後真正bank與零delta不可只說已檢查。check-ignore沒命中就正常具名git add，只有命中的本票明列小證據才具名-f；無add-A、整review、secret/模型思考/大媒體。不得改歷史code/收據/locks/其他owner。

Done只在原16+F39、3legacy、原helper合法DAG、全assert/fullnormal/causes/closedreceipts、protected suffix/17readonly與final版本pins都真齊、Root及原Pi同版窄接受後成立。missing/少variant/放寬guard/假before/正常raw缺/任一來源版不一致則INCOMPLETE/REJECT。rollback只不採本候選，保歷史/負件/已耗預算，不清壞鎖、不reset、0再Cloud。原92/同版full5/Node24/43CI/K2/S2/nativeformal仍held；不跑full5/CI或外送服務。

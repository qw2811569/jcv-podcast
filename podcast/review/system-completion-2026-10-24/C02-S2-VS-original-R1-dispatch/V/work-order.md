# 原 V 唯一 R1：六點 source/proof targeted correction

狀態 DRAFT_READY_FOR_ROOT_REVIEW_NOT_SUBMITTED。只準備 metadata；沒有 Cloud、產品套用、測試或 refs 操作。Root 已採唯一 V 初審 REJECT findings；初審用1次，原 targeted fix 尚未用，這是它的唯一 R1，不新增修輪。原五production／兩existing tests、金融門、正常終點、F31–F33全部義務及第一次RED停點保原。

## 固定起點與權威覆蓋

候選 seed 4ddf9c7805eff2dcf8dee68907658f6b2044ef46，tree d586fca55c054db61c0e23c8b819dc100d4788e4，branch p3/calendar-vs-r1-20261024；兩份 Root release/readback 已 exact 核實，並以 Git object 讀核。這是未接受候選：含原四票87 native delta（14prod/2tests/71證據），不含U1 failed prefix091a或captured c836 helper。K2 helper仍34204/4d644e…唯讀UNACCEPTED；K3既有窄採child/test唯讀，不冒全K接受。Root84沒有這份候選API整合，不能從Root84重建或拿local physical候選冒remote seed。

原 work-order.md、references、primer、normal-fixture-construction-route、prehistory、Root choice／companion／boundary與原金融Done全文適用。舊「等K2接受才能source開發／DRAFT未seed」只由 Root candidate development ruling及本次實際seed覆蓋；K2未接受不能再作免交原normal的理由。source最終接受、43rows/90groups、原92、fullK2/C14/CI、fullS2/native/formal仍held。此稿本身不是 Root SUBMIT_RELEASE；只在實際收到具名真task後施工。

你不是唯一作者，保他人與dirty/untracked。只改下列五prod及原兩tests，其他source/helper/fixture/P/Q/舊證與別票全readonly；不新module、共享recorder、gate平台、WT/branch、另一harness或小suite。
| 原owner path | seed bytes | SHA256 |
|---|---:|---|
| podcast/tools/lib/research-mainline-job.mjs | 58923 | d760f6bf3a231bcbe5268196bf4b9115efc5bf643a407048b8c86610c6159a96 |
| podcast/tools/run-research-mainline-job.mjs | 8697 | a10580e7d9c63665d72f38783de52d7432877447e506e92add828120bfdc6c00 |
| podcast/tools/lib/research-mainline-strategy.mjs | 85384 | 2cec61d85ba8b460bf15009aebefce0ff7586df6c1d641d9c9831c5e14b6bbfd |
| podcast/tools/lib/research-mainline-lineage.mjs | 6550 | e7b2f72259b3f90ae501f689b712665ebdb33120bd689277731fd9e7c9817637 |
| podcast/tools/check-research-mainline-strategy.mjs | 24962 | c89bae7779a69e7e75fa826f3b77641eb9532a2fe58ba1b7e4569a808cca5d2f |
| podcast/tools/run-research-mainline-job.test.mjs | 53962 | 05a39e55066221a7072e8c6b95d7741b6ec98e0cbe811faabffea7986251b031 |
| podcast/tools/research-mainline-strategy.test.mjs | 53115 | cdcbd8fe92d9d7f34cb37c6ce1f7c3cea98c20118321a16631659c7aa730965e |

## 六點精確 hunk map（行號以此seed為準）

| 原Pi點 | 自有source hunk | 必須閉合的行為／拒絕線 |
|---|---|---|
| V-R1-01 入口／own context | CLI17–24、31–73、75–122；job inspect128–279、readState554–565、run617–637 | 先由原operation選E，再判new profile／任一owned residue／v4 job/issuance與own required branch。flags按實際出現判all-or-none，JSON null不能冒未提供；descriptor及binding_ref closed full triple，物件欄序不影響同值比較；ABS/physical root、E/date/purpose/profile/G mismatch用frozen typed critical拒絕。public job/check/inputs/revision/scheduled/resume、ALREADY及journal shortcuts在回傳或effect前遵守同branch。新job保存own immutable context；跨process重讀真K私有handle；已consumed/issued以自己的binding_ref/G核，不強逼等於ambient新PIN。必要missing/partial不得legacy fallback。 |
| V-R1-02 F31所有effects | job640–652、661–811、854–897，尤其671/678/712/724/736/749–766/782/803/811/855/879/894/897 | 八stage與各兩attempt逐phase列實際mkdir/prompt/attempt資料、reservation、INTERRUPTED/resume、done/outputSHA、no-attempt adoption、proposal pair/revision、mutual prefix、state/runs/history/stop。child先寫attempt材料；每await返回後下一persist/adopt重新fresh，最後同步leaf才採canonical。reservation前source拒絕0spend；合法reserve後漂移保已耗budget，不refund/rebuy。onSpawn同步PID/state只在同一次start leaf，不能nested leaf，其他寫入無此例外。 |
| V-R1-03 typed不洗business | job所有generic catches：inspect137/160/175/185/217/225/253、decision364/385/398/408、runner775、inventory854、assembly931、commit999–1009與stop811 | 原typed source error先原物件上拋，先於restore/unlink/journal business分類及caller stop。K3 CHILD_START_CLEANUP_INCOMPLETE保原error/cause/log_fd_closed/group_gone；正常drain保原identity。ordinary checker failure仍保原CAS rollback；finally僅清實際取得的own locks，source invalid後不得以rollback洗回canonical。不改K2/K3分類或假造cleanup成功。 |
| V-R1-04 真獨立v4 | strategy1006–1195（尤其1029–1032與1180–1185）、lineage117–125、job build512–551/assembly920–932、checker186–260 | 同時修loader回null與policy-v3尾端硬拒v4兩處。v4由當次K私有handle的own G/B、annual projection、effective policy lineage、range推導；獨立dispatch，不剝成v3、不造legacy calendar WeakSet brand。只兼容原effective policy-v3，不創policy-v4、不放寬v1–v3或原金融尺。assembly不自比issuance.calendar_source；checker真核E/date/purpose、有效fullrefs、所需range union及bound≤cutoff≤decision≤issued/原authority時間門。 |
| V-R1-05 closed7各pair | V原契約涵蓋的實際payload寫入／checker／promotion點（對照F31與F33 commit953–1013） | 每target自己的sidecar：contract,artifact_ref,binding_ref,episode,date,purpose,generations；完整raw triples與suffix，root=physical repo/podcast；date/purpose來B，generations只view_generation。checker前pin同一exact payload+sidecar raw；await在leaf外，lastfresh重讀原pair與own fullsource才同步promote。final僅artifact_ref.path改canonical，payload bytes/hash及其他來源欄不變。partial/missing/foreign/drift一律fail closed，不能共用latest或legacy fallback，不能稱兩rename原子；沿原transactions/ownlocks recovery。 |
| V-R1-06 module setup＋原tests | CLI module18/default24/75–76；原run job.test22–39及其public main fixture、原strategy.test | 延後真正需要時才解析default workspace，或沿原明確dependency injection/設定；不得空root fallback、skip/改弱assert/新loader。補真closed JSON（含null/extra/missing nested triple）、normal與雙OS採證在原兩tests，不能只修import交件。 |

四個legacy whole declaration及body逐byte保原：parseResearchMainlineTradingCalendar、loadResearchMainlinePolicyLineage、expectedResearchMainlinePolicyEntry、assertResearchMainlinePolicyRefIsEffective；實際candidate範圍／SHA見input pins。共用legacy policy/date validators及module初始化不加K read/PIN/leaf/gate，避免K fresh→V底層→K fresh遞迴；新增gate只higher job/CLI/checker或獨立v4 dispatch。各legacy分支既有assert/closed keys/replay保持。

## 原Done：真normal與雙OS均必做

正常資料沿原已封LOCAL_SYNTHETIC seq1–8 fixture/recipe，在自有隔離root重建或ordinary copy，不動原49件前歷史。真K producer→public main/job→synthetic own-party memos/proposal/mutual→ep68 10/30 sequence9 STOCK v4→index及journal COMMITTED→原完整checker。entry11/02、exit11/06、applied_exceptions=[]但G雙issuer inventory非空且五refs真全，lookback/實際range union⊆B.range⊆G.scope；正常check/inputs/revision/scheduled/resume也真到原ports。bound≤cutoff≤decision≤issued及原authority recorded_at<issued、date-only/微秒/receipt門都保；futureclock只public dependency injection，不mock全域Date或改MISSED真now。prehistory8不抵seq9，CASH/MISSED/AUTHORITY_REQUIRED不代STOCK。

原max2/CASH exclusive、finite prior returns、reversal/momentum/quiet、fundamental同比、window內catalyst、≥2 candidates/peer/deepdive、chip risk_only/VETO、UNIVERSE/required roles、各party own簽同一decision SHA、sequence及所有原金融gate保原work-order；不重抄case表、不造真人／金融核准或外部報價。

A/B必為兩個獨立OS process。A持own B/G在leaf外barrier，B只改A已bound own ref，A恢復typed拒絕，下一實際write/spawn counter=0且barrier前後目標bytes/SHA/inode exact；保此前合法effects。逐八stage/兩attempt、reserve、await adoption/state、revision/resume、真runChild spawn+同步onSpawn、F33入口列normal/negative actual port receipt；保存PIDs/start/argv、barriers、before/after、actual error/cause、callbacks及ownlock cleanup。不用K3單元proof、countingRunner、summary census、import失敗後「0effects」取代V整合。這些proof由原兩owned tests在同一次focused內觸發；不另開harness、proof命令或小suite，不叫真Claude/Codex外部模型。

## 唯一run與原件交付

先一次靜態寫齊六點source、全部原normal/正反tests與採證，才封final execution-before並跑唯一focused。不得先跑syntax/import/probe、先只修setup跑一回、另跑normal harness或試錯。dependency preflight只純讀native package/lock/已裝repo-local manifests及runtime path/version，不借其他checkout、install/upgrade、preload/shim。真缺依賴交exact缺項及0run；不以候選接受未到免normal。

````````json
["$ACTUAL_NODE_BIN", "--test", "--test-concurrency=1", "podcast/tools/run-research-mainline-job.test.mjs", "podcast/tools/research-mainline-strategy.test.mjs"]
````````

只將第一個ACTUAL_NODE替換實際Node絕對execPath，其餘arguments exact。記真Node version，不冒Node24；完整stdout/stderr/exit/footer、不加filter。第一次RED保真raw/partial receipts/missing即停，跑後source/test一byte不得改或重跑；通過也不擴suite。Root/controller的同版focused／整合另由Root原額度裁定，作者無自行rerun/派Pi權。

R1唯一新evidence prefix為 podcast/review/system-completion-2026-10-24/C02-S2-VS-V-R1-source/；這只覆蓋舊author-delivery的V初票evidence prefix，所有原證唯讀。保baseline與final execution-before分開，七owned執行版完整副本及before/executed/after/delivered同bytes；K2/K3/legacy/PQ inputs也真pins。交逐port原call/error/cause/callback/UTC/hrtime/PID及normal cleanup前真request、七K artifacts、payload/companion pairs、fullrefs、signatures、index/journal/checker，全部小檔透過native完整diff可取；source後改版、post-call假before、合成ns／raw行號／未跑PASS／空invocations不能補證。只有跑後raw行號映射與manifest屬metadata可做。

native staging只精確git add自有七檔及新R1 evidence；無add-A／整review／secret／大型媒體，不改其他owner／歷史任何bytes。失敗不採R1 delta即止，保舊native及負件，不rollback他人。Root最後原Pi／source接受和整合另裁；目前全部held。0自派Cloud/Pi/Claude/agent/外部API/VM/CI/部署/訊息。

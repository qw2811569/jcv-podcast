# Calendar→mainline 正常鏈整合工單準備

狀態：`ROOT_REVIEW_REQUIRED_NOT_DISPATCHED`。本文件由唯讀核對產生；0產品改碼、0測試、0Cloud/模型、0refs/index變更。既有停票與負件全部保留。最新10/26使用者要求由Root封入下一份具名execution grant；本文件不自行增加任何舊票額度。

## 現況與真正依賴

- R2 physical HEAD `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`：沒有 `podcast/tools/lib/calendar-source-binding.mjs`；T三個physical產品入口仍為未接K的舊版。不可只在這棵樹跑focused便宣稱測到候選正常鏈。
- K2 HEAD `8f2a63807e4db6923177219adc2076829678c5a0`；physical helper34204B/SHA256 `4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f`。仍是未接受候選介面參考。
- Core較新helper34532B/SHA256 `ce1a8137f8f40ead333491d5905ae8367aab7c43c30f7b79ba8d9fc23a61b04b`，位於R2 `podcast/review/system-completion-2026-10-24/C02-S2-Core-R-native-error-recovery-proposal/Core/controller/execution/native-source-candidates/podcast/tools/lib/calendar-source-binding.mjs`。Core dev4 `REBIND_UNSUPPORTED`後proof曾改且未驗；不可預先稱較新helper已接受。
- T最後候選在R2 `podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/T/revision2/controller/execution/native-source-candidates/podcast/tools/`。三檔SHA依序：record-missed `c849a1c0bb10bd1e118c8065713c60568de9e86365dc6bcbc971354fece61052`；settle `2b5dc3e70415c0839b69afb95b8f912434250f4392f7891cd592cca9506007af`；compute `3b807118c0990c629c943079beb4f715cffb95ac90eac4d2998638b44e23979a`。都未接受。
- V最後候選至少兩實變在R2 `podcast/review/system-completion-2026-10-24/C02-S2-VAC-extra-closeout-proposal/controller-user-approved/V/actual-dispatch/controller/execution/native-source-candidates/podcast/tools/`；其他V原產品檔必按同task native/base逐檔重建，不能套整份舊seed蓋過accepted84。

## Root先封的單一介面

| 交接 | 不可省略的契約 |
|---|---|
| producer→caller | `prepareCalendarSourceBinding`原source-only入口產生descriptor closed3 `{profile,binding_ref,view_generation}`；binding_ref為closed3 `{path,bytes,sha256}`；不手組B或companion冒producer輸出。 |
| caller→K | `readCalendarSourceBinding({podcastDir,bindingRef,episode,requiredRange})`；refresh與consume leaf也必傳相同實際range。range由原operation的selection/settlement/price/calendar需求聯集推導；K省略時只用B自帶範圍，不替caller推導。 |
| immutable own來源 | issuance-v4自身calendar_source exact fulltriple/B/G；MISSED用該episode原B/PIN且無issuance；不能只比較ambient PIN、generation/date，不能以揭曉集E代來源集E。 |
| own payload→checker→effect | 已採設計closed7 `calendar-source-companion/v1`，sidecar=`actualPayloadPath+'.calendar-source.json'`；artifact_ref/binding_ref均closed3；generations closed `{view_generation}`；checker驗同兩份原raw，最後leaf重核exact checked pair/B/fullrefs，promotion只變artifact_ref.path，再逐件讀回。兩rename不可稱原子。 |
| error/partial | 真K private handle、原typed code/critical/cause/identity穿透；source-invalid後下一actual mutation/start為0；cleanup不得覆蓋primary；partial/orphan/resume沿原transaction與own locks，不重綁新B。 |

## 施工安排：同一整合票內的三個互斥owner

這是跨owner整合方案；先完成以上共享介面封版，再由Root依最新授權與已知剩餘額度具名release。K/V/T可在各自branch實作互斥檔案，Root單writer收回；三方審核與討論，施工交Codex Cloud。Root只採窄接受的精確hunks，不直接在main補產品。

1. **K owner**：`lib/calendar-source-binding.mjs`、`prepare-research-mainline-calendar.mjs`，及既有calendar-source-binding unit/integration/fence/fixture檔。先完成原producer/API的same-read、typed、normal proof，固定上述API；不改V/T。原Core三檔工單不可自動續跑。
2. **V owner**：`lib/research-mainline-job.mjs`、`run-research-mainline-job.mjs`、`lib/research-mainline-strategy.mjs`、`lib/research-mainline-lineage.mjs`、`check-research-mainline-strategy.mjs`及原兩tests。修required routing在early return前、真正獨立v4 dispatch/validator、own B及實際range、attempt→checker→canonical pair/readback。`loadDecisionInputs`產trial時確實傳calendarSource。原四個legacy declaration/body逐byte保持；不改policy authority或經濟尺。K candidate只依封定API讀取，不能自行修改。
3. **T owner**：`record-research-mainline-missed.mjs`、`settle-research-mainline.mjs`、`compute-verdicts.mjs`及原三tests。修所有required routing/early SKIP、own immutable issuance來源、每個target own pair/readback/partial，逐object duplicate-key parser及API closed/type，physical ABS root，重複/缺值flags，typed/cleanup。每個verdict/population initial/sync是獨立actual effect。實際正常最終證據等K/V同版接受後由Root整合樹產生。

禁止新增wrapper/stub、假owner/價格/交易/核准、future writer --now、刪弱assert或改cutoff。若共同介面確需新的產品helper，由Root在release具名、明確移轉ownership後才做，作者不可自授第七檔。

## 正常入口與驗收順序

以下是argv規格，不是可直接代入的假值。Root seed封實際episode/registry/request/descriptor/資料refs；作者先記錄真`process.execPath`/version，只有實際存在的絕對Node可執行。

1. 原producer：`tools/prepare-research-mainline-calendar.mjs --source-binding-request <真request相對路徑> --expected-sha256 <真SHA> --podcast-root <physical podcast root> --check`，再依明定額度跑原`--write`。核原輸出descriptor、B/fullrefs與真bound_at；不手組producer輸出。
2. 原V：沿`run-research-mainline-job.mjs`既有selector選實際source E；共同context四flags為`--podcast-root`、`--calendar-source-episode`、`--selection-date`、`--calendar-source-json`。真正STOCK→COMMITTED→完整checker，原memo/互審/金融gates必經，不能用CASH/WAITING或mock runner代完整normal。
3. 原T：MISSED原positional E、`--reason`、`--write`與closed4；STOCK沿原settle positional reveal E及原compute `--write`／population initial／`--sync-scoring-population`。source E自原definition-lock/own issuance推導；先各合法寫入、pair/readback與partial恢復，再各自跨兩獨立OS process的barrier→bound ref漂移→下一actual effect delta0。
4. 最終focused一次同版：K原五tests（`prepare-research-mainline-calendar.test.mjs lib/closure-witness.test.mjs calendar-source-binding.test.mjs calendar-source-binding.integration.test.mjs calendar-source-binding-fence.integration.test.mjs`）；V原`run-research-mainline-job.test.mjs research-mainline-strategy.test.mjs`；T原`record-research-mainline-missed.test.mjs settle-research-mainline.test.mjs compute-verdicts.test.mjs`，每組原順序／concurrency1／無filter；完整43files/90groups/92原義務與C14四requiredCI另按原門，不把focused相加成全案。
5. 每次真正執行前保存source/import-closure before/executed/after、argv/PID/cwd/runtime/version/UTC/ns、完整stdout/stderr/exit及normal payload/pairs/canonical/index/owncleanup。小檔具名保存，沿Git objects讀source，不複製歷史整樹。

Done=`NORMAL_CHAIN_SOURCE_ACCEPTED_NARROW`須Root+Pi同版接受及合法正常鏈原件；其餘不足逐項pending，不能代全K/fullS2/73/native/formal。Rollback僅不採本票hunks，保歷史原件、owner locks、已有合法effects與cap，不回退其他owner。

## 已耗額度：不可重置

- 原M/X/V/S-A/S-B/S-C原件都明列同票source remaining=0（V/A/B/C最後extra及唯一Pi均已REJECT）。
- T原R1 dev1 17/36、dev2 52/1、dev3 53/0、final53/0，3dev+1final全部用過；唯一Pi已由10/26controller恢復完成REJECT。恢復沒有增加source輪。
- Core恢復task `task_e_6add10bc46a88323b3c8794e174ccc59` dev4真FAIL、final0、source未接受；不能因final未跑推可再改/測。
- R恢復task `task_e_6add10c4d46483238ac6be17033d390f` ERROR，作者命令UNKNOWN，不能視0；其他Core/R ERROR資料保原。
- 本文件不配置新數字。Root先把10/26最新使用者指令與三方裁定封成具體新整合execution grant/有限命令，再派真正新整合scope；不是貼原票或換編號歸零。

## 單日deadline的實際時間依賴

K2目前profile固定`source_as_of=2026-10-24T01:58:52.525577+00:00`；正常要求asof≤import≤adopt≤bound≤cutoff。T真MISSED要求來源在該週Friday cutoff前已bound，真現在又已過截止。不能今天將10/24後才有的正常綁定倒填10/23，不能用下一10/30 future clock冒真到期。因此24小時內若找不到原本就已在cutoff前的合法B/subject，**真到期bound MISSED native proof必維持具名pending**。unit可依法使用可控clock並明標synthetic；不能當native。下一合法forward selection10/30可先做source/proposal正常鏈，但不會在10/27前自然到期。

這項日期依賴與10/28週三桌面製稿分帳：週三桌面入口仍須真producer→freeze→原生Claude→raw3→canonical驗收；本工單不替該入口簽核，也不能用其成功把Friday/73項抬綠。

出處：main `remaining-normal-flow.md`及`T-controller-recovery/T/run/report.md`；R2 `C02-S2-root-pi-stdin-review/root-final-source-disposition-20261025.json`、`C02-S2-VAC-extra-closeout-proposal/controller-user-approved/V/owner-delta-work-order.md`、`C02-S2-VS-original-R1-dispatch/T/work-order.md`、`C02-S2-companion-wire-proposal/proposal.md`與`C02-S2-companion-wire-review/root-design-decision.json`；K2 helper214–257。

## Root追加：週三桌面路徑與正式唯讀入口

以下為10/26本輪精確source read；0產品修改/測試/模型/遠端操作。

1. **週三不依賴full K2/T。** accepted84的`run-cowork-handoff.mjs:197–263`在Wed依序tracking snapshot→原post-close witness→industry-map/materials/shared-research→brief；Friday selection-validation/prior-debt/events有明確`slot_type==='fri'`分支。`lib/podcast-source-freeze.mjs:25–66`只綁research brief/method/IMAP；`lib/podcast-web-session.mjs:250–324`檢handoff/freeze/writing brief/所有required_inputs，Wed研究原件只有research-pack，Friday才另外核event pair；不呼叫K2 binding或T settlement。上述四檔已逐byte核等Git84。必要calendar在`build-cowork-brief.mjs:2280–2286`→`lib/trading-checkpoint.mjs:59–98`：原TWSE holidaySchedule annual raw、同年與SHA；先用本集`epN/research-mainline-trading-calendar-AIRDATE.json`，尚未pinned的Wed可退registry最近前週五同年raw，brief綁定後不可換。`wednesday-market-projection.mjs:152`走accepted `confirmedDualMarketClosure`及當集市場pack/正式榜；這與FORWARD_ISSUANCE的B/G/requiredRange及MISSED到期無關。calendar missing照原門補原件，不需先建Friday新profile。
2. **週三本身仍缺的真工程**：`podcast-web-session.mjs:54,1080–1105`預設web normal disabled，canonical plan固定`canonical_consumer_enabled:false/WAITING_CANONICAL_LINEAGE_BINDING`；prewrite全域grant/provider/raw3→同lineage inbox仍待接線。與full K2/T分帳不等於現已可用。
3. **正式唯讀入口**：main `podcast/review/ep66-card-delivery-2026-10-25/core4-completion/formal-error-readback/bridge-exec.mjs`，原exact helper在`.tmp/formal-runtime/evidence/bridge-exec.mjs`；argv為`node bridge-exec.mjs LABEL 同目錄的已封審唯讀Python檔`，輸出落helper同目錄`LABEL.json`及`LABEL-transport.json`，不可覆舊LABEL。helper本身不限制Python只能讀，Root須先封scope。原remote body為`POST /api/terminal/create`、`command:'/usr/bin/sudo'`、`args:['-n','/usr/bin/python3','-c',shellQuote(wrapper)]`、`confirm:'I-ACK-TERMINAL'`。依原`identity-paths-and-errors.py:6–12`先核native metadata name/id/project/內外IP；script內寫死舊外IP須先與fresh metadata/共用頁一致，不能盲重播。
4. **provider盤點最小欄位與界線**：R2 `native-claude-entry-proposal-20261024/transport-capability-readback.md`已明列`rclone_binary/rclone_config/remote/folder_id`，CLI `--rclone-bin/--rclone-config`，operator變數`EP65_EXISTING_RCLONE_BINARY/EP65_EXISTING_RCLONE_CONFIG`。原transport在`ep65-distribution.py:282–358`的`Rclone`（lsjson/cat/readback）與backup-raw，並未證實C08 headless config/exchange；不能把Drive app connector的16checks視為VM憑證。Root可透過已封審的metadata probe列可執行檔路徑、設定檔存在/owner/mode與安全非秘密欄位；不cat credential/env值，不在盤點時呼叫provider。Bridge無額外`approval` JSON欄；native authority另是`provisionWebNormalAuthority({podcastDir,approvedBy,approvedAt})`，與terminal confirm及provider身份三件分開。

## Root追加：全新Wed研究bootstrap循環

accepted84正常caller鏈中沒有非模型producer產`cowork/staged/research-pack.md`。`run-cowork-handoff.mjs:148`缺此檔即RESEARCH_REQUIRED；research prepare在242–263僅IMAP/materials/shared-research與brief（shared-research JSON不是staged research-pack）。真產出契約在`run-podcast-author-job.mjs:313–314`的research prompt，1048–1070付費`callModel('research')`；930先freeze，939才用`launch-claude.sh --local`runner；研究通過後1090–1112做writing prepare，再1139–1162呼writing。`podcast-web-session.mjs:269–283`在研究未齊時WAITING_RESEARCH，503–504不export packet。新shared-desktop-contract只准完整writing packet後grant/STARTED且禁local author，故真新集會在native起研究之前循環等待。

最小phase-aware方案（僅建議，未改契約/產品）：同一request/subject/owner及單一native provider run，先以原research brief＋全部可消費inputs/method snapshot凍結研究專用packet，獨立phase標示、exact refs；研究packet先grant/STARTED才讓native Claude研究。P3沿原research checker驗回staged research-pack，再原writing prepare產完整writing packet，將該packet追加綁同owner的writing phase後續稿；writing才走既有raw3/r0-r1與canonical consumer。phase必有不可改原packet refs與持久事件，研究完成不釋全域owner、不重設原phase/window模型預算或r0/r1，不另啟local author或第二Claude。已有研究完成的集仍可直接writing phase；需要從真無research-pack的public入口跑通正例，完整fixture不能代證bootstrap。

## Root追加：A final RED 的真launcher portable fixture與fd flock對照

唯讀盤點；0產品改碼/測試/probe/模型。現成fixture位於R2 physical `/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/tools/fixtures/launcher-snapshot/`，accepted84已完整tracked。7 source共26,631B，本輪逐byte核Git84、同目錄source-pins、當前P1 `/home/chenkuichen/app/test` 原件三者全部相等。不是另造wrapper/stub。完整8件是以下7source＋source-pins.json（1398B，SHA `b73d666d9350be7b6e7945a1410b3b63a8db457a6ae35fd2ad7f613e5da34056`）：

| snapshot內相對path | bytes | SHA256 |
|---|---:|---|
| scripts/launch-claude.sh | 8353 | 9631438097be7f716f9505e34b2e550f398739984b572c39fd3f6dba2c3848fd |
| scripts/launch-preflight.sh | 2929 | 45aa8cbb3c5a556e581249a2885e473466dbed9eb5a419873cf9ee9ebf6f879e |
| scripts/redact-secrets-stream.sh | 3473 | 2d64faa24bf317ae43c0b759b921ed42013f736ca24f1c04342bf37291e84a62 |
| scripts/ai-git-identity.sh | 1272 | 25f79df1359663e0f5ffe129bcbc13d55ec3ef604d44b936734a3e4d3e6c42ef |
| scripts/lib/compose-agent-brief.sh | 2854 | 2564150afff6f099e146bd5b284fd4febd7473e6e19db1e41837b80f9040f77a |
| scripts/lib/model-handoff-identity.sh | 5153 | c62bd7cffcd5ff1e9e1d49d370cfecf469f9732ccb4d2aea10d9d1dddd570b79 |
| scripts/lib/agent-data-integrity-preamble.md | 2597 | aa8a5d3eb22d6b311f261824ba78516d7fcda5cdc9d75737e97c43633adba338 |

完整Git84 seed已具備，不需新增產品依賴；sparse seed才需顯式帶齊8件。原opt-in case在accepted84 `run-podcast-author-job.test.mjs:902–940`，`workspace-roots.mjs:20–24`接受顯式env。只提議Root另封該P3 test hunk後由Cloud作者把resolver這一次呼叫改為使用上述portable snapshot physical ABS的`{env:{PODCAST_WORKSPACE_ROOT:fixtureWorkspace}}`；其餘原fake HOME CLI、兩次launch、JSON/TEXT assertions、timeout均保，不設全suite環境、不跳case、不注preload。fixture是原P1 wrapper的原bytes；原fake CLI只是該既有case要核`--output-format json`參數的provider seam，不換成假wrapper。`--local`、identity-off路徑不需要launch-claude-vm/identity-adapter；ai-status失敗原wrapper本就忽略。不得靠複製host設定/credential或改externalcheckout解決。

accepted84 private `withAuthorWorkerLock`正確Linuxfd形式在`run-podcast-author-job.mjs:165–183`：parent以O_RDWR|O_CREAT|O_NOFOLLOW開原持久worker.lock、fstat一般檔案，`spawnSync('/usr/bin/flock',['-n','-E','75','3'],{stdio:['ignore','ignore','pipe',fd],encoding:'utf8',timeout:5000})`；75回BUSY，parent fd持鎖至finally close，從不unlink。現A候選`podcast-native-writer.mjs:199`在`'3'`後接`'/bin/sh','-c',...`，已屬file+command模式，`3`被當cwd相對檔名而非繼承fd。不能靠該子shell保活證原worker.lock鎖；修正應沿真fd-mode與parent持有open-file-description，且保所有原互斥測試，不跑probe推綠。

# M：原首次 source/test 作者工單

## 本票作者現在要做的事

這是 source/test 實作工單。收到含現在式 Root EXECUTE_NOW／current SUBMIT_RELEASE 與 exact seed 的實際 Cloud task 後，立即修改本票原 allowlist 並真採證，不停在 metadata／DRAFT，也不要求 Root 再放行一次。此時序只授候選開發，source 接受與最後 normal／整合門另計。你不是唯一作者，不 revert 他人，不改外部 checkout。

一次首次 Cloud 實作、一次原獨立初審、原最多一次 targeted fix 不重置；後者仍須 Root 另具名派送。首次同一 Cloud 內最多3個有原件的開發驗證命令，只本票原 test paths（可選既有case）或 owned source 的 Node --check；0新 harness/probe/suite/shared recorder，不能用 shell 迴圈包更多組。每次先封該版 source pins、PID/實際argv/cwd/runtime/UTC/ns/exit/完整stdout/stderr與failure原件；dev RED 可以在此次原allowlist內修，但不能抹第一個失敗。純 read/Git/version/installed-manifest依賴盤點不算驗證命令。

開發後 freeze final source-before/executed bytes，再跑本票原 selected 全部 paths／concurrency1／無filter 的 final focused 恰一次（總max4）。final 首次RED／partial／missing保原即停，跑後0source/test/expected/fixture改版、0重跑／probe；PASS亦不擴suite。normal／兩OS／effect groups 只認此完整final同版原件，不加多版footers。

## 相對原 readiness 的精確 authoritative 覆蓋

1. 原 READINESS_DRAFT／等待K接受／Root另RELEASE 是製備期歷史時序。執行時以當次實際prompt開頭的Root現在式grant及下列新ruling為準；未接受唯讀API可供候選開發，不冒已接受。此工單不授作者另開Cloud或改seed/refs。
2. 原『首次RED即停』現在專指freeze後唯一final。開發最多3命令按新ruling分帳，所有RED/source版本/raw保原；不外推到V/S/K2或任何已用票。
3. Cloud僅去原C04 --import及其dependencies.mjs兩個argv。原paths／順序／concurrency1／final無filter全部保。作者解析native真正絕對Node executable及真version，不執行literal placeholder、不借controller main node_modules、不install／造loader／降gate；真Node22仍記22。Root最終Node24/C04 focused、43union/fullK2/C14/四required同樹CI全保。
4. 原表格accepted84 bytes只是歷史baseline；actual before/input只認Root本次新remote seed Git及作者native readback。舊V reader:117–124等dependency定位不是新candidate current版本宣稱。
5. 原41/43rows/90最低groups與本票全部normal／金融／日期／legacy／兩OS／caps／typedcause／ownlocks義務不減。pending不能免frozen fixture能做的正常正例；不拿CASH/MISSED/WAITING/安全拒絕代STOCK正常，不捏交易／financial approval。K剩2與V/S已用R1不授修改。

## 本票唯一 allowlist

production:

- podcast/tools/lib/trading-checkpoint.mjs
- podcast/tools/run-cowork-handoff.mjs
- podcast/tools/prepare-cowork-materials.mjs
- podcast/tools/build-cowork-brief.mjs
- podcast/tools/check-cowork-brief.mjs
- podcast/tools/lib/podcast-source-freeze.mjs
- podcast/tools/run-podcast-author-job.mjs
- podcast/tools/promote-audience-brief.mjs
- podcast/tools/promote-friday-events.mjs
- podcast/tools/lib/audience-brief-revision.mjs
- podcast/tools/collect-candidate-financials.mjs

tests（final順序）:

- podcast/tools/lib/trading-checkpoint.test.mjs
- podcast/tools/run-cowork-handoff.test.mjs
- podcast/tools/prepare-cowork-materials.test.mjs
- podcast/tools/build-cowork-brief.test.mjs
- podcast/tools/check-cowork-brief.test.mjs
- podcast/tools/lib/podcast-source-freeze.test.mjs
- podcast/tools/run-podcast-author-job.test.mjs
- podcast/tools/promote-audience-brief.test.mjs
- podcast/tools/promote-friday-events.test.mjs
- podcast/tools/lib/audience-brief-revision.test.mjs
- podcast/tools/collect-candidate-financials.test.mjs

Cloud final argv template:

[
  "$ACTUAL_NODE_BIN",
  "--test",
  "--test-concurrency=1",
  "podcast/tools/lib/trading-checkpoint.test.mjs",
  "podcast/tools/run-cowork-handoff.test.mjs",
  "podcast/tools/prepare-cowork-materials.test.mjs",
  "podcast/tools/build-cowork-brief.test.mjs",
  "podcast/tools/check-cowork-brief.test.mjs",
  "podcast/tools/lib/podcast-source-freeze.test.mjs",
  "podcast/tools/run-podcast-author-job.test.mjs",
  "podcast/tools/promote-audience-brief.test.mjs",
  "podcast/tools/promote-friday-events.test.mjs",
  "podcast/tools/lib/audience-brief-revision.test.mjs",
  "podcast/tools/collect-candidate-financials.test.mjs"
]

## 當前候選與 normal 邊界

Root新seed將含三原R1完整native失敗與證據：V63/59/4/0skip；S-C16/15/1/0skip（產品async main已修，shell test regexp SyntaxError）；S-A67/64/3/0skip（legacy外部--out被無條件containment擋住）。三票未接受且R1均已用，V首metadata no-op負件亦保。它們只供唯讀dependency，不在本票補修。normal／雙OS仍缺必具名；依原frozen fixture可做的正例不能因pending省掉，不偽造accepted issuance／companion／owner交易／STOCK／金融核准。實際seed/branch/tree稍後由Root完整release固定；不得猜或把physical overlay當remote輸入。

K2old34204/4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f、prepare-calendar、fixture／官方／PQ、K3a129與四legacy完整declaration/body全readonly；不採c836/U1failedprefix。不新加K→V→K gate、平台、schema、stagewrapper或callee票。共用closed4、closed7 companion與each-process真K private handle照原contract；descriptor/sidecar不是brand/lease/authority。所有source-critical保原typed object/code/critical/cause與K3cleanup，在business恢復／retry／receipt／下一actual write或start前停止；leaf最後且純同步，await在外，保原ownlock/cap/resume，source invalid不盲rollback canonical。

## M caller 允用的原 API 與實際缺口

M1：原 buildTrackingUniverseSnapshot／readCurrentTrackingUniverseSnapshot／trackingSnapshotFile 可在M caller組原持久化，保current/noop/locator/readback；private writeAtomic不是export，不能只guard spawn冒已封。
M2：既有同步 preparePriorDebt({podcastDir,episodeArg,phase,write:true}) 可在caller leaf，保consumed/writing/manual。
M3：既有同步exported main([...原args,'--podcast-dir',ROOT]) 可在caller leaf，保CAS與0/非0/raw/preconditions。
M4：原公開compileSharedResearch／validatePacket／writePacket組原local packet/immutable/latest/publish receipt；conditional child／publisher等待在leaf外，不whole prepareSharedResearch包leaf，不新增publication authorization，未授外child具名交Root。
M5：remote freeze與exit2 defer同家族，保原IMAP outer→等待完→source leaf→public protect/read/write；whole remote planner或自取outer的deferIndustryMap不可包leaf，source-critical不當普通exit2 defer後繼續。沒有現成guarded commit export；缺真seam就停在該actual mutation前具名回Root，不自派callee票或新stagewrapper。
F13只用原最小pinned input-view／owned attempt stage，四真financial/history/doc/news producer輸入closure保；不copy全WT/authority bank/credential、不新wrapper。standalone financial canonical bound target無governed port時在fetch/raw/manifest前拒絕，算法／generic writeJsonAtomic不改。
29-source notes僅M1–M5及同defer必要API段作閱讀地圖；不授S-B七port staging。其他readonlycallee只能原同步API／原既定最小stage。真V/S正常不足具名dependency，不能改外owner或省context跑mutating legacy。

## 當前 Root ruling 全文

BEGIN CURRENT ROOT RULING
# Root：剩餘 M/T/R/X 候選開發與首次派送裁示

這是本人原「繼續直到完成」、真Cloud平行與Root/Pi覆核施工範圍內的時序裁示，不是source接受。只授M11/T3/R4/X2各原scope、原selected20tests的候選source/test開發；四票各原首次實作尚未開始。K剩2先等closed-v3 producer seam/初始shell bootstrap/具名integration交接，不外推；新native schedule/Drive/grant/consumer也不塞入這20檔。實際作者仍須Root核新seed/prompt後各自具名SUBMIT。

## 唯讀候選依賴與負件

Root會以原4ddf/tree d586作parent，只把三張原R1的完整native delta原byte封成新Git候選。V container2 task_e_6adcd662df908323a7a516694738626f真63/59/4/0skip；S-C task_e_6adcd52fb9a88323ae2d815d765cc995真16/15/1/0skip，新shell test regexp SyntaxError，產品async main已修；S-A task_e_6adcd9d5901483239e21b51f948497c1真67/64/3/0skip，legacy外部--out被無條件containment擋住。原正常/雙OS仍缺，三R1全部已用、未接受、沒有新作者修輪。V首metadata no-op及其負件也保。新候選包含完整失敗測試和證據，不把它們丟掉或聲稱成功；不能以M/T/R/X開發替別票補修、改外owner或把foreign gate複製成自己checker。

這只把已讀核、未接受的API版本給後續consumer唯讀開發；不套Root/K2 physical tree/index，不改main，不新WT，不部署。K2old4d64、prepare-calendar、fixture/官方/PQ、K3a129與四legacy全frozen；不採c836或U1failedprefix。Source接受、合法STOCK/normal資料、原92/43rows/90分類/fullK2/C14/同版四required CI/native/formal全部held。

## 尚未派送四票的開發檢查與唯一封版

只對尚未執行的M/T/R/X首次作者工單改採有限開發檢查；不追溯放寬任何已執行票，也不是新增Cloud修輪。每票仍一次Cloud實作、一次原獨立初審、最多一輪原targeted fix；後續修正仍須Root具名派送，不自行重送或擴scope。

每票首次Cloud內最多 **3個作者啟動的開發驗證命令**，只用本票原test paths（可選既有case）或自有source的Node --check；0新testpath/suite/standalone probe/harness/sharedrecorder。每命令先封實際source版，再保PID/argv/cwd/runtime/UTC/ns/exit/完整stdout/stderr及失敗原件，不能用最終成功覆舊失敗或捏before。讀檔/git/版本/installed manifest的純依賴盤點不算產品驗證。Node test runner內建workers/原tests的兩OS子程序不另計作者命令，但逐原件採證；不以一個shell迴圈包多組額外驗證規避三次上限。

開發完成後封final source-before/executed bytes，跑 **原selected全部paths、concurrency1、無filter的focused恰一次**。這是第四個最多命令，與開發檢查分帳；封版首次RED保原/partial/missing即停，跑後source/test/expected/fixture不得改一byte、不重跑、不多probe。通過亦不擴suite。unique效應/normal/兩OS只認此完整封版同版原件，不加多版footers充90分類/coverage。真依賴無法使用，具名交缺項與未驗範圍；不能先啟已知會越界的producer、不省context跑mutating legacy、不用stub/fake K/Node/行情/金融核准冒正例。

## 原接口與命令、Done保持

原operation selectors先選E；closed4 context/descriptor fulltriple、ownB/G/root/date/purpose/實際range union、最後同步fresh leaf、typed原物件/cause、K3cleanup、durable cap/resume與ownlock全照已封contract。共用JSON或companion不是authority；每process真K private handle；source-critical後下一實際mutation停止、不得business rollback/FAIL receipt洗回。原legacy assertions、金融/日期/已錄發布/原source authority不改。

M可用原caller已採的pure/synchronous公開API按effect包leaf，不新增不必要callee票；異步/remote/內含child的callee不得整段包leaf。原既定最小pinned input-view/stage只做真readonly producer資料轉運，不copy全WT/authority bank/credential；必要缺port回Root。S-B七Node ports staging解釋尚待獨立設計裁定，不自動外推。

Native Cloud實際執行命令只移除原C04 --import dependencies.mjs：它硬指controller main node_modules/ajv，不能拿去remote或另造loader。其餘本票原selected paths/concurrency/cases不變，第一executable記native實際絕對Node及真version，不把Node22冒Node24、不install/borrow其他checkout。Root/controller原Node24/C04必要focused、完整43union/fullK2/C14/四required同一整合樹CI不因此縮減。

每票正常publiccaller和原最低effect groups逐actual phase/await/catch/resume展開；A/B真兩OS在leaf外barrier，foreign改已bound ref後下一actual start/write counter0，保先前合法effects/budget、target bytes/SHA/inode/missing與actualtyped error/cause/cleanup。V/S/M/R資料整合未具就具名PENDING，不以CASH/MISSED/WAITING/safe拒絕代normal，也不以pending免frozen fixture可做的正例。T真now與不回填來源、M/R/X資料/費用/Notion邊界全照原工單。

這些新派送工單需用現在式Root執行grant作actualprompt開頭、完整fresh共同頁及所有not-in-seed必讀authority全文inline；製備metadata的DRAFT不得讓實際作者停等。Source/code只由具名真Cloud作者改原allowlist；Root只封metadata/原件和新候選Gitobjects，原Pi只supplied-text 0tools語意覆核。完整失敗/未驗原件不刪、不歪改，所有最終接受門保持。
END CURRENT ROOT RULING

## 本次唯一 exact source 與 actual before

Cloud branch p3/s2-consumer-candidate-r1-20261025；seed 5af50c29b1391e99cf8d309ae2acbcc87597a45d；tree 9c3626d556b17c8c3c2957d3f247f10e42909e37；parent4ddf。Git source identity github.com/qw2811569/jcv-podcast.git。每票只本票allowlist，其他20檔owner／V/S/K/fixture全readonly。

RootR2／K2 physical HEAD及overlay是controller觀測，不是Cloud source；不要求它們等seed、不切它們refs。作者先在native Cloud workspace核本票Git輸入與actual runtime，再做own source/test；每個dev／final before採該次實際bytes，不把controller歷史pin冒本次before。

## 歷史原工單全文：scope／Done原件，舊派送時序由上方裁示覆蓋

BEGIN FULL HISTORICAL ORIGINAL WORK ORDER
# M：剩餘S2 readiness草案

READINESS_DRAFT_NOT_RELEASED。owner＝Root後續具名的原M單一source worker；本文件不seed/submit，不授Cloud/Pi/WT/source/test執行。你不是唯一作業者，不revert他人。先讀README.md共同contract、source-test-pins.json及dependency-pins.json；原一次實作/一次獨立審/至多一次定點修正不重置，已耗/剩餘由Root ledger封定。

## 唯一source與真實before pins

基底 RootR2 84ee22d780edcc1f1f0a15dc93d5d7c6d4645458；下列working bytes逐件等該Git blob，未實作本票S2 hunks。完整blob/test pins見source-test-pins.json，其餘產品／tests／fixture／policy／credentials唯讀。

| source（前綴podcast/tools/） | bytes | SHA256 |
|---|---:|---|
| `lib/trading-checkpoint.mjs` | 20890 | `f2e982c17cce1bbc365e018fe0f3aecfda102621486c586c3097eacbdf7430d8` |
| `run-cowork-handoff.mjs` | 23694 | `c45cbc147a894869a51916690117ff66db148e1c6b82c21ee95556872bea8e7e` |
| `prepare-cowork-materials.mjs` | 25928 | `a9a5381d1f2b66dabf924f5bcbb9d6ad5e1ee06b11e354a99cc87983ac59c543` |
| `build-cowork-brief.mjs` | 158930 | `fb348ab8b0ccb860f0caf9c9fede3622e969d0d9d8cb0f2997bafef3f4405207` |
| `check-cowork-brief.mjs` | 13694 | `3fc1976e79b8bdd2b1ad955d82e617341f7305e9c0dc3395e09be8d625744306` |
| `lib/podcast-source-freeze.mjs` | 7886 | `bfd573339d94c2094384b3c613d052198b968040fac1eb94192a2a204e939c7e` |
| `run-podcast-author-job.mjs` | 85115 | `9d20d1cd81c3990604e31f4638d714f2fca400ad4448a1e76c34ed3883c158dc` |
| `promote-audience-brief.mjs` | 25777 | `796e277e9c0dd8ba9390974badf2e4c9544b46548f44b13321d97e9248f3795f` |
| `promote-friday-events.mjs` | 12111 | `ef8e875f3b609c5b369dbc8bc3e1471b0da312ec2af402a8292cfb2cd8230575` |
| `lib/audience-brief-revision.mjs` | 34851 | `e8491dbfe59d0b0a5ab07f50f0b93c7bdae78ca3604be9e0ac84f735d8eb8ac5` |
| `collect-candidate-financials.mjs` | 61373 | `7f5be18c51ea5868ec4f22ee20d660696edf2b65aa7fe956f363c60f6cf806e2` |

只可編輯下列原existing/已准new test；不刪／弱原assert、不新增testpath：

- `podcast/tools/lib/trading-checkpoint.test.mjs`（原34）
- `podcast/tools/run-cowork-handoff.test.mjs`（原34）
- `podcast/tools/prepare-cowork-materials.test.mjs`（原34）
- `podcast/tools/build-cowork-brief.test.mjs`（原34）
- `podcast/tools/check-cowork-brief.test.mjs`（原34）
- `podcast/tools/lib/podcast-source-freeze.test.mjs`（原34）
- `podcast/tools/run-podcast-author-job.test.mjs`（原34）
- `podcast/tools/promote-audience-brief.test.mjs`（原34）
- `podcast/tools/promote-friday-events.test.mjs`（原34）
- `podcast/tools/lib/audience-brief-revision.test.mjs`（原34）
- `podcast/tools/collect-candidate-financials.test.mjs`（原34）

## 精確施工與正常路線

F10/11保 checkpoint/event outer、consumed ownership及各集 own B；audience canonical/marker/companion、Friday原pair各 actual write最後fresh。F12 revision record與pointer分開守，保durable cap/accepted lineage，late drift不refund/rebuy。

F13在四個await前建立最小pinned input view／owned attempt stage，原financial/history/doc/news真producer只寫stage；parent持primary root私有handle，回來按每raw/material/receipt canonical群fresh同步採用。stage不是authority；不copy全WT/source bank/credentials。collect-candidate-financials直呼bound canonical root須在fetch/raw/manifest write前拒無治理port，財務計算/格式及generic writeJsonAtomic不改。

F14/15正常research/writing builder真寫JSON/MD/companion，required_inputs/source_policy帶同B/G及既有frozen research集合。F16純authorContext唯讀，真atomic(contextPath)及brief/prompt在author parent守。F17 method snapshots/source-freeze兩群各守；不晚收未bound來源、不重寫consumed freeze。F18各stage/attempt/active PID/await後state、unknown/failure逐群fresh。F19 runAuthorChild:184/191自己direct spawn，需guard真syscall＋同步onSpawn；只接lib/run-child不能封此洞，等待在leaf外。

正常正例：同一合法V P1→真handoff/materials/research checker→writing/checker→author context/freeze，全部從正常public入口達effect；隔離fixture/party與價格明標synthetic，不造owner/官方原件或交易。

## CLI/API

保各檔原operation --episode/--phase research|writing/--mode/--write/--check/--podcast-dir；author只原--check或--resume-authority FILE --authority-sha256 SHA，實際E由原registry/role決定。新profile CLI才加共同closed4；pure checkpoint/freeze/revision helper只收parent已驗typed context，不能另創CLI/JSON authority。
共同closed4、descriptor closed3/fulltriple、companion closed7/refs closed3/generations closed1及raw duplicate-key拒絕全照README；不得第二品牌/schema/error/lock，四個V legacy function declaration/body bytefrozen。source critical/code/cause與CHILD_START_CLEANUP_INCOMPLETE不得降business成功/重購。

## 原rows／有限effect群

F10, F11, F12, F13, F14, F15, F16, F17, F18, F19，21個最低分類不是case數或coverage。逐actual stage/iteration/phase/await/resume/catch/finalcleanup展開，不能一helper例抵全群。

| group | 原effect義務 |
|---|---|
| F10-E01 | audience canonical/marker/companion pair |
| F11-E01 | event review/forward pair + companion |
| F12-E01 | accepted revision record |
| F12-E02 | accepted revision pointer |
| F13-E01 | minimal pinned input-view create/compare before any subproducer |
| F13-E02 | financial staged material canonical port + receipts |
| F13-E03 | history staged material canonical port + receipts |
| F13-E04 | documents staged material canonical port + receipts |
| F13-E05 | news staged material canonical port + receipts |
| F13-E06 | standalone financial bound-root guard before fetch/raw/manifest write |
| F14-E01 | research brief JSON/Markdown/companion group |
| F15-E01 | writing brief JSON/Markdown/companion group |
| F16-E01 | author parent atomic contextPath |
| F16-E02 | author parent atomic brief/prompt |
| F17-E01 | bound method snapshot group |
| F17-E02 | source-freeze group |
| F18-E01 | author planned stage/state |
| F18-E02 | author durable budget/attempt reservation |
| F18-E03 | author active-child/PID bookkeeping |
| F18-E04 | author post-child/unknown/failure state |
| F19-E01 | runAuthorChild actual spawn syscall + synchronous onSpawn bookkeeping |

每群都要同normal public caller真抵effect，另兩獨立OS A/B：A固定ownB/G、leaf外barrier→B漂移已bound ref→A下一真effect delta0，exact typed code/cause＋獨立counter＋target bytes/SHA/inode或missing狀態自barrier不變；PID/start/argv/runtime/clock/stdout/stderr/exit全保。每actual子phase及async返回後展開，已合法effects/budget不抹掉，own stage/lock cleanup另列。只讀checker/plan不冒normal effect。

## 依賴阻點／停止線

- True normal research/writing/freeze requires same-tree S inputs and V legal same-subject issuance/ownB/G, not fabricated accepted issuance/companion. Candidate source work requires new Root release; old V/S-only ruling does not authorize M.
- prepareCoworkMaterials awaits financial/history/doc/news producers that write before return. Minimal pinned input view + owned stage must preserve each real readonly producer input closure; unknown dynamic files/ports go to Root, no full checkout or authority copy.
- run-cowork-handoff also dispatches readonly writers (sync-tracking-universe, prepare-prior-debt, prepare-industry-map-week, prepare-shared-research/prepare-industry-map when selected); matching profile ports are not authorized by these 11 hunks. Enumerate actual selected branch and report exact missing port before mutating child.
- Current V loadResearchMainlineCalendarForIssuance:117-124 only handles v2/v3 and returns null for v4; V-owned v4 reader/semantic gate must be completed/sealed before full normal consumption; do not patch V from M.

## 交付／Done／拒收／rollback

Root另RELEASE且source完成後，作者與controller各一次必要focused，既有Node24/C04 dependency loader，不install/stub/改runtime lists；命令是 `ACTUAL_NODE_BIN --import ./podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-concurrency=1` 後接本票上述tests。原34之外的regression不可因此取得編輯權，43union不在子票跑。

交本票完整native source/test diff、真task/status/READY、同版pins/protected readback、每actualeffect census及normal/兩OS原件；首次RED保留，未過就INCOMPLETE，不自修/重派/重跑洗綠。Done＝所有列群展開並有正負真證＋legacy全保＋Root/原獨立審同subject窄接受；data/readonly port未到仍交具名PENDING，不能關整包Done或免做正例。API必要變動回原owner一次修/重封，不在本包改readonly依賴。任何越scope、fake B/issuance/companion、弱assert或把安全拒絕當normal均拒收。rollback只不採own hunks，保raw與既有refs/locks/額度/已錄發布事實，不回退別人。

本草案0產品/tests/index/refs/Cloud/Pi/seed/submit；原92、41existing+1new、43rows/90minimumgroups、同版fullK2/C14/CI、native/formal與final source接受仍held。
END FULL HISTORICAL ORIGINAL WORK ORDER

## 現在式執行界線再次確認

現在執行本票原source/test首次實作；歷史DRAFT／0source／等Root另RELEASE／舊C04 import／第一個dev RED停是歷史製備限制，不能作本次停等理由。最多3 dev＋freeze後原unfiltered selected final一次，final後0改版／重跑；不增加Cloud／review／targetedfix輪數。source接線與真normal全部義務照原，沒有授予範圍之外修正。

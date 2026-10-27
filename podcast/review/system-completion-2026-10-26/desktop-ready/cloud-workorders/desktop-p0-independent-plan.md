# P0 Phase I Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans。這是 Root／Pi 待審工單，尚未 dispatch；不能據本文啟動施工、測試或模型。

**Goal:** 沒有 research-pack 的新集，沿原 research brief producer／checker／freeze，產完整 P0，經同一 public reader、grant、STARTED；此關不接受研究回包或寫稿。

**Architecture:** 同 K authority、global intent、journal、worker.lock。W 管唯一 owner 與狀態；P 管研究來源準備／公開 reader；一個私有 Q 提供純 packet validator，W/P 都直接消費同一份已驗 snapshot，不互呼 public reader。

**Tech Stack:** 既有 Node ESM／原 fs descriptor 邊界／Linux flock；兩個獨立 OS process 的 fixture，非兩種平台驗收。無新套件或 provider framework。

**Spec:** `../p0-next-checkpoint-interface.md`、`shared-desktop-phase-contract.md`、`shared-desktop-contract.md`、`../triad/k-source-predev-and-route-review/report.md`。精確 blob／行號、26 個獨立案例、selector／resource 清單見同目 `desktop-p0-normal-flow-cases.json`，該 JSON 是 metadata，不是測試程式。

## Global Constraints

- **K 尚未接受。** Root 先核 K 全部 source／68 cases＋FULL／原 Pi，收 owner 停寫停跑回執，才把 W 交給 R。不得從目前 LOCAL 副本搶寫、把觀察 SHA 當 accepted seed，或覆蓋 main/R2/K2。
- 原 K 59＋9 語意與完整 web/source-freeze regression 保留；舊票 cap、UNKNOWN、RED 與原件不變。P0 不等於整體可製作或 native/formal。
- Phase I 只允 PREPARING→SOURCE_FROZEN→GRANTED→STARTED，以及未 start 取消。research-return／writing／raw3／complete／consumer／Notion／排程仍未授。
- 無第二 authority、request/run 重買、registry 改寫、日期／actor/checker/authority override；同 provider_ref closed 兩欄不變。fixture run_id 明標 synthetic；真 native run ID 仍 null。
- source author 不改 frozen test/helper/expected/golden/controller。完整 dev/final 同 selectors，不能只在 final 才首次跑新增 regression。

## Review Focus

1. 真新集無研究包，正常 P0 不得走 writing-only inspector 的 WAITING_RESEARCH 循環。
2. 同一已驗 Buffer／fd snapshot 用於 check→effect；foreign ancestor／binding／member 漂移後，下一效果確實停止。
3. K 的 v3 九欄讀結果、舊 CANCELLED history／NOOP 原樣保留；新狀態不可暗加 null 欄或改寫歷史。
4. global intent 比 producer、packet／state 效果先 durable；crash 不按 absence 重建／重跑／換 packet ID。
5. 真 child 全 member SHA／permission／cleanup 與完整 runtime resources 都有原件；static import graph 不冒完整閉包。

## Task 0：Root 的 handoff／獨立測試封版門

- [ ] K exact 接受並停 owner；Root 封 accepted 三檔與 68＋FULL tests 的 commit/tree/pins。LOCAL W/json/web 目前觀察值僅列 JSON 的 `K_observed_sources`，不成為 P0 固定 before。
- [ ] Root／Pi 裁定下列 ABI／v4 disk schema、Q 與三個 mechanical hunks，再封獨立 suite 新版。原 K-WIRE-EXPORTS 在 `253d09...:podcast-native-writer.contract.test.mjs:139–143` 精確比較 exports；新增操作必須由 **Root-owned independent test allowlist 版本演進**處理。不得令 R 改 frozen tests，也不能永鎖舊四操作。
- [ ] 原 accepted K 的此 test 檔／SHA／ref與 K59 expected dataset 原樣保存；Root 為 P0 另封獨立 test 版本。**唯一既有 test hunk**是 `podcast/tools/lib/podcast-native-writer.contract.test.mjs` 中 `K-WIRE-EXPORTS` 的第一個 writerExports assertion：改讀 Root-pinned `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-p0-writer-api-allowlist.json`。新文件 closed 恰 `{schema:'podcast-p0-writer-api-allowlist/v1',writer_exports:[本方案列出的10個exact names]}`，names皆非空字串、unique且恰10，排序後與實際 exports 比較。Root 建檔並以 input dependency/source closure 的真 bytes/SHA/blob凍結；tester與產品作者均不得修改此JSON。
- [ ] 上述 AST delta 只准替換該一個 assertion statement，成為 local Root metadata讀取／closed形狀核對／原 actual exports 比較的一個 block；必要 Node built-in載入留同 block，**不加 top-level imports／共用helper或改其他 body/assertions**。原 jsonExports、error identity、正常 request/read、frozen frames等 assertion全保；原59 dataset不改成P0版。Root metadata缺件／漂移屬封件或HARNESS錯，不冒產品不足。
- [ ] selector 名字與位置不變，只選 Root 另封的 P0 test 版本；同一run不再跑legacy closed5 assertion，也不複製整59suite重跑冒雙coverage。P0 before acceptedK實回5 exports對新closed10的 `EXPECTED_RED`，是新capability不足，**不是原K退驗**。K59其餘語意、9項supplement、v3九欄/history與FULL照原保留；產品作者拿凍結後全部tests，只讀。

推薦 source owner：W=`podcast/tools/lib/podcast-native-writer.mjs`、P=`podcast/tools/lib/podcast-native-phases.mjs`、**新增私有 Q=`podcast/tools/lib/podcast-native-research-packet.mjs`**。Q 必需原因：P 要使用 W 的 mutex/read/freeze，W 的 grant/start 也要驗同 packet；把 validator 放 P 會形成 W→P→W，把兩份 validator 分抄則漂移。Q 不 import W/P、無 owner／狀態／authority。

另須 Root 明示轉交的 mechanical hunks，**不暗擴整檔**：`build-cowork-brief.mjs` 的 writeAtomicJson/writeCoworkBrief；`podcast-source-freeze.mjs` 的 atomic/freezeResearchSources；`bound-method-snapshots.mjs` 的 snapshotDirectory/freezeBoundMethods 寫入機械（原23–74行仍直接寫 bin／manifest，不能漏此依賴）。只為把原 brief／freeze／method 寫入接到已驗 parent descriptors 與 durability；原 builder/checker、source population、gate、簽名／legacy 行為不改。若 existing write seam 足夠則不改；若需這些 hunk 而 Root 尚未封 owner，source 票不得發出。handoff plan 本身唯讀，不能整份覆蓋或啟動其含網路／publish 的完整 refresh pipeline。

獨立 tester **5個writeallow**：四新檔 `lib/podcast-native-p0.contract.test.mjs`、`testlib/native-p0-contract-{fixture,worker}.mjs`、`testlib/native-p0-provider.mjs`；第五個是既有 `lib/podcast-native-writer.contract.test.mjs`，**只限 Task0 的單一 exports assertion hunk**，皆在 `podcast/tools/` 下。其他 fixture／JSON／worker全部依Root原凍件只讀，不能借第五項擴成全檔ownership。provider 必須是無 P3 top-level import 的獨立薄程式，否則 permission 採證前已讀 P3。

## Task 1：先鎖正常 producer→consumer

以下原件固定讀 `253d09f412787dada6f40c2c589a89b42096596b`，各 blob／SHA 在 JSON：

| 接縫 | 真來源／定位 | 本關用法 |
|---|---|---|
| active／slot／air_date | `episode-contract.mjs:429–490` | 同原 registry＋episode-types，無 fallback、無 override |
| research prepare 步驟 | `run-cowork-handoff.mjs:165–264` | brief 前原料／gate 語意來源；不是 paid research |
| brief producer | `build-cowork-brief.mjs:2076–2305,2372–2409` | 真 build／write；required_inputs exact 全集合，不裁材料 |
| checker | `check-cowork-brief.mjs:200–254,286–299` | 真重算原 builder/schema／receipt，無注入 verifier |
| freeze | `podcast-source-freeze.mjs:25–71,83–129` | 真原 shared freeze／inspect，不經 author job/model runner |
| methods | `bound-method-snapshots.mjs:23–74`、`...-read.mjs:36–78` | 同 briefSHA、全部 method roles／snapshot bytes |
| 舊 writing-only 停點 | `podcast-web-session.mjs:250–323` | 需要 research pack，故不能拿它當 P0 producer |
| 完整 copy/read 慣例 | 同檔 `485–549` | 沿 exact union/copy/readback；不改 legacy packet schema |
| raw 正例 | `podcast-web-session.test.mjs:643–694` | `genuineEpisode(...,'wed',{stopAt:'raw',episodeNumber:58})`，再真 build/write/check |

`genuineEpisode('fri')` 會帶 stub verifier，只准負例。Friday 的真 default verifier 路徑是同檔 `genuineFridayCli:1526–1551`，其 stopAt=frozen 已產 brief/freeze，不能說它從 raw 開始。第一個 required 正例限定 genuine Wed；Friday 未完整接原真 selector 不稱已覆蓋。

- [ ] 原 `makeWedFixture:271` 其實會預填 `staged research\n` placeholder，`makeCodeFirstWedFixture:405–429` 不移除；因此不能把 `stopAt:'raw'` 直接冒成無研究包。新 tester 只在自己的 synthetic fixture setup，先核這個已知 placeholder 的原 bytes／SHA及來源，再移除這一件並保存 before/after；不移除任何有效研究／真實既有資料。**進 K request 前** assert 無 research-pack、research/writing brief、freeze、raw3／reservation，記 complete inventory。原 fixture date 只在獨立 worker 的合成 clock，真 UTC 另存，不改 public now／live registry。
- [ ] 真 OS A request→PREPARING；P 在同一 mutex callback 先做原 builder 的唯讀原料 preflight。已知缺料可在 begin 前回 WAITING_SOURCE，零 preparation intent／producer 寫入／包／grant；不補 fake witness。
- [ ] 同 callback 用真 permit 呼 W begin：global prepare intent 已 durable readback 才拿到私有 preparation handle；再由 W 的受控 materialize wrapper 呼原 build/write/check、freeze/methods 與完整 packet 機械。begin 後的缺料／故障一律保 intent、UNKNOWN，不假作無效果的 WAITING 或刪 marker 重試。原 per-E guard 在公開 packet 前釋放；不呼 local author job／paid runner、不 consume r0/r1。
- [ ] 完整 materialize →同 public `readNativePhasePacket` 真逐 member 驗回→checked SOURCE_FROZEN；OS B grant→STARTED。同一 run／同一 subject，不再開 owner。

future-prepare 不假日期：若原 producer 的 witness/as-of／industry 門不能合法通過就 WAITING_SOURCE，不能以合成 future witness／改 mode 或原 inspector 的 now 補正例。

## Task 2：固定 ABI／一個純 validator

新 public API options 恰為：

- P async `prepareNativePhasePacket({podcastDir,writerRef,phase:'research',outputRoot})`。
- P sync `readNativePhasePacket({podcastDir,writerRef,phaseRef,stagingRoot})`，純讀，不 producer/auto repair。
- W async `grantNativeWriter({podcastDir,writerRef,packetRef})`。
- W async `startNativeWriter({podcastDir,writerRef,packetRef,providerRef})`。

closed outputs／typed codes 以 JSON `public_and_internal_abi_proposal` 為唯一表。成功 prepare=`{status:'NATIVE_RESEARCH_PACKET_READY',writer_ref,phase_ref,packet_ref,observed_at,air_date}`；read=`{status:'NATIVE_PHASE_PACKET_READ',writer_ref,phase_ref,packet_ref,manifest}`。grant=`{status:'WRITER_GRANTED'|'WRITER_REUSED',writer_ref,packet_ref,observed_at}`；start=`{status:'WRITER_STARTED'|'WRITER_REUSED',writer_ref,observed_at}`。返回 ref 深複製／凍結。

### 補封 begin→materialize→freeze：W 唯一持久 writer

採一個受控 wrapper，**不新增 public leaf callback API**。W 新增三個 checked internal exports，全部 options closed，permit必填：

1. sync `beginNativeResearchPreparation({podcastDir,writerRef,outputRoot,permit})`：正常分支驗 own PREPARING、同原 active/authority/source admission、真 live permit、隔離 outputRoot、無其他 pending intent。在**原同一 global intent 路徑** O_EXCL 寫 prepare-research v4，file/dir fsync＋同 fd readback 完成，才回恰 `{preparation_handle,observed_at,intent_ref}`。唯一例外是下述完整 SOURCE_FROZEN after-state 的 recovery-only 分支，不能從 PREPARING缺件重建。begin 不寫 brief／packet／phase record；P 不仿寫 W journal。
2. async `materializeNativeResearchPreparation({podcastDir,preparationHandle,permit})`：W 固定呼原 producer／checker／freeze/methods、產完整 packet，回恰 `{phase_ref,packet_ref}`。不收 source／snapshot／bytes／checker／producer／effect callback、outputRoot 或 writerRef override；身份／根目錄從 handle 取。原 producer imports 可在此受控 wrapper 內載入，**不 import P**。
3. async `freezeNativeResearchPacket({podcastDir,writerRef,phaseRef,preparationHandle,permit})`：重驗同 handle／permit／global intent、完整 held history／fresh sources；W 自己安全讀全 packet，再走 Q 真完整 validator，與 materialize 綁在 handle 的 exact refs 比對。不能用 caller snapshot／boolean／「已materialized」旗標代證。durable append SOURCE_FROZEN 並驗完整 after-state後，才移自己的 intent、invalidate handle，回原 `{status:'NATIVE_RESEARCH_SOURCE_FROZEN',writer_ref,phase_ref,packet_ref,observed_at}`。

`preparation_handle` 是 W 的 module-private WeakMap key（凍結空 opaque object），不是可序列化 ref；begin內部回件保該 key原 identity，**不能對 handle做structuredClone/deep-copy**。entry 只在 RAM，綁 physical root／writerRef／outputRoot／原 intent snapshot／observed_at／原 previous-record snapshot／same process PID／permit identity及generation／held source descriptors。permit私有entry另以Set追其 own handles，供finally完整回收；沒有第三份disk狀態。只同 mutex callback／同 live permit可用；偽造、clone、跨 process/root、換 permit/generation、callback返回、freeze成功或準備失敗都以 `NATIVE_WRITER_PREPARATION_INVALID` 拒絕。withNativeWriterMutex 的 finally 必 invalidate 所屬 handles、回收 own fds；cleanup 不蓋 primary，不能因失效而刪 durable intent。public P options／回件完全不收、不回 handle 或 mechanics。

P 的唯一可行順序是 `withNativeWriterMutex(..., async permit => { read/preflight → begin → materialize → public readNativePhasePacket → freeze })`；這是工序，非授任意 callback。handle 留同一個 OS A 的原 callback；OS B 只接公開 writer/packet refs 做 grant/start，不可傳 handle。P public reader 在 prepare 尚持有 v4 intent時只讀已完整包；W 的 PREPARING read 仍九欄，可辨識 exact own v4 prepare intent但不自修、也不授效果。freeze 不反呼 P reader。

**W 精確 exports（10個）**：`NativeWriterError,withNativeWriterMutex,requestNativeWriter,readNativeWriter,cancelNativeWriter,beginNativeResearchPreparation,materializeNativeResearchPreparation,freezeNativeResearchPacket,grantNativeWriter,startNativeWriter`。由 Root-owned independent allowlist 新版一次封定；原 K exports 版本／九欄回件不改。P 仍只 NativePhaseError／prepare／read，Q 不成為第二 authority。

### 每個 leaf 的固定機械接線

受控 materialize 在 W 內建立一個**不外回、P 不可供入**的 frozen `nativeMechanics`；原三個 producer mechanical hunks 只在這條內部呼叫收到它，其餘 legacy 呼叫照原規則。作法是原 producer 函式保原第一參數，第二個可省略的 internal mechanics 只由 W 固定傳入；三個 producer 檔不 import W/P、不寫 native journal。adapter 只能呼 W 私有 `assertPreparationLeaf`／`consumePreparationLeaf`，不收任意 `effect` 函式。

每個私有 leaf 都先核 WeakMap／live permit→held intent exact bytes及inode→原 history/active/authority／fresh registry、日期、已錄/交易及自身 per-E guard→held source descriptors；check 與效果用同一批 fd/anchored parent，效果後 fsync／同 fd readback再驗。原函式的業務檢查仍先走，不由 mechanics 回傳「驗過」boolean。

| 固定 internal mechanics | 真 caller／限制 | 效果的唯一 derived path |
|---|---|---|
| `assertFresh()` | 原 build/check 前後與每 leaf；只驗不寫 | 無 |
| `writeResearchBrief(bytes)` | build-cowork-brief 的 writeAtomicJson/writeCoworkBrief，先保原 immutability/IMAP guard；W核原 build payload／全部 required_inputs 的同 fd bytes | own `epN/cowork/brief.research.json` |
| `ensureMethodDirectory()` | bound-method snapshotDirectory；只 mkdir/fsync own derived directory | own `epN/cowork/method-snapshots` |
| `writeMethodSnapshot({role,bytes})` | freezeBoundMethods；role 必來自本 brief 的 boundMethodRoles，hash/bytes與 held source 相等；不收 path/hash override | `method-snapshots/<真sourceSHA>.bin` |
| `writeMethodManifest(bytes)` | freezeBoundMethods 的 manifest publication；W重核同 briefSHA與完整 role/snapshot set | own method `manifest.json` |
| `writeSourceFreeze(bytes)` | source-freeze 的 atomic/freezeResearchSources；原 schema/brief/method binding必真驗 | own `epN/cowork/source-freeze.json` |

packet copy／manifest publication也在同受控 wrapper 的私有 leaf：member index 只從上述真 brief/freeze/methods推導的完整 ordered union選取，目錄固定為 begin 的 outputRoot＋program packet ID；直接消費 held source Buffer，不能收 caller target/source path。manifest ID與 core.observed_at用原 begin intent時間。所有 temp名由程式在同 anchored parent產生，不開 generic fs adapter／sourceEffect 或新 authority。這是一條具體 P0 管線，不是通用插件框架。

Q 純 `validateNativeResearchPacket({request,writerRef,phaseRef,manifestBytes,memberSnapshots})`：輸入是內部同次安全讀出的 copied Buffers／refs，從 research brief 與 method manifest **自行推導全件集合**；驗 closed schema／duplicates／identity／mode／parent／digest／來源及副本 bytes。回恰 `{manifest,packet_id,members}`，無 fs、clock、producer、state mutation、callback 或 public W/P reader。Q 如有必要的 private safe-read/write 機械 helper，也不授 authority；授權只在 W。

依賴只允 W→Q、P→Q、P→W；Q 不回呼兩者。prepare/read/grant/start 都用同 validator 規則；fresh registry、guard與 source snapshots 由 outer wrapper 用原真 reader 取得，check→effect同 fd 消費。不能 reader→handle→reader，也不能拿 SUT validator 當 tester expected。

packet manifest 恰 `{schema:'podcast-native-phase-packet/v1',phase:'research',owner_ref,core,parent_phase_receipt_ref:null}`；core 恰 JSON 表的12欄，writing_brief=null、research_stage=[]。sources 保原 research brief 的 exact 五欄 receipts；method_inputs 保原 manifest.inputs。phase_ref 恰 v1 六欄，parent **必須顯式 null**。不比較不存在欄位的 undefined/null，不採舊未接受 v2 包。

packet ID＝完整 manifest（五欄，不另含 packet_id）的 stable canonical UTF8 JSON SHA256；manifest_ref 另綁實際落盤 bytes。複本唯一規則 `files/<P3-relative path>`。完整 union＝research brief＋source freeze＋method manifest＋全 method snapshot_path＋全部 required_inputs。排序／去重須同 path 同 bytes/hash，角色集合不得丟；不加入未授研究產出。

## Task 3：v3 保原，v4 append-only 演進

K accepted PREPARING／CANCELLED 回件九欄恰：`status,writer_ref,request,state,sequence,request_ref,event_ref,record_ref,observed_at`。**不加 schema、不補 null 欄。** v3 request／events／records只讀保原，不 rename/migrate/rewrite。

| state／history | read schema與 exact keys | phase／packet／grant／provider |
|---|---|---|
| 原 v3 PREPARING、原 v3 CANCELLED | 原九欄，無新增 schema | 不加欄 |
| v4 SOURCE_FROZEN | 原九欄＋schema=`podcast-native-writer-read/v4`＋phase_ref,packet_ref,grant_packet_ref,provider_ref | P0/P0/null/null |
| v4 GRANTED | 同14欄 | P0/P0/P0/null |
| v4 STARTED | 同14欄 | P0/P0/P0/same run |
| v4 prestart CANCELLED | 同14欄 | 保 prior P0／grant；provider=null |

v4 record／event／global intent 的 exact keys／operation enum 見 JSON。record以 previous_record_ref、event以 previous_ref逐件綁原前態，seq連續；v3 第一 PREPARING 後才 append v4。PREPARING直接取消仍走原v3；SOURCE_FROZEN/GRANTED取消才 v4 terminal。prepare-research 的 preparation 恰 `{phase:'research',output_root}`，其他 intent 的 preparation=null；所有不用的 ref/cancel 欄仍明示 null，不允 undefined 或省略。active/v3 pointer **維持指向原第一 PREPARING record**，最新狀態由完整 history 驗出，不另建 active，不改舊 bytes。

prepare-research intent 由 begin 先 durable，釘 writer/request、previous record、phase/output root 與 write-once observed_at；它不把 RAM handle寫到disk。SOURCE_FROZEN 新 record 綁實產 P0。grant-research／start-research／cancel-prestart 各有同一 global intent，before/after逐件驗讀後才能移自己 intent。每個新增狀態回 fresh admission，不能把 request 當 lease。

crash：begin回覆前後、只剩 PREPARING＋prepare intent、或任一缺件／partial／foreign＝UNKNOWN，保 owner；新 process/permit不能重拿正常準備 handle，不能按 absence重建／重跑 producer或補 member。只有**完整自己的 SOURCE_FROZEN after-state**已存在，begin 在同一真 mutex內用 Q／history／原 intent逐件驗回後，才可建立 RAM-only `recovery-only` handle；materialize只能回既有 refs（零producer/leaf寫），freeze只能再驗原件／fsync與移原 intent（零新record）。不是從 source檔「看起來齊」猜 after-state。packet observed_at取原 prepare intent，不能每次 new Date 改 packet ID。

prestart取消先 durable CANCELLED readback 才清 active；STARTED／unknown 永不得取消／age/PID回收。歷史 cancelled重讀與exact NOOP 不追新 active、不拿當前 registry重買。STARTED相同run重送只能 REUSED、零 provider invocation；另一run／另一packet一律 typed conflict。

## Task 4：獨立正常／故障驗收與 closure

- [ ] tester 先做原 producer＋permission 兩個真 goldens；不另造 P0 reference 平台。before 缺新 API 的後段記真正 import/entry attempt 與 NOT_REACHED，不能說已測其效果。產品接受時所有 required 案必全 PASS。
- [ ] 兩 OS 程序真競爭／同 lock inode／private permit；真 foreign drift 與每個 intent/event/record/member/manifest file＋dir fsync 的 crash 點，觀察下一效果停止。observer要認 `/proc/self/fd` 真 mkdir/unlink/dir-fsync，不要求特定 pathname 寫法。
- [ ] 原26案例內補 begin 的 durable readback先於任一 producer write；handle forgery/clone/expiry/crossroot/crossprocess/permit-generation、public P禁 handle/mechanics、begin後 crash零重建。三 mechanical hunks與每個 packet leaf都要真 trace到固定角色／fd，不用 mocked boolean計數代證；不加新 source/test launch額度。
- [ ] provider returnDir 由 **parent spawn前預建並驗實體**；Node permission child 只讀 driver＋packet、只寫 returnDir，先真讀 P3 source得 ERR_ACCESS_DENIED，再讀全件／實算 bytes與SHA。無P3 preload，不能只比長度。supervisor bounded回收own child，primary不被cleanup蓋掉。
- [ ] 每case teardown前保存 source/copy/provider member inventories與原bytes、safe protocol、PID/startticks/argv/UTC/exit/wait/pipes/cleanup、case expected定位與sourceSHA；controller封全archive，逐bytes還原。controller／fixture錯誤一律HARNESS，不歸產品RED。

固定10 selectors：JSON `selectors` 全表；前5是 K59＋9＋原 web/source-freeze FULL，另本 P0 suite、原 handoff/build/check brief／session guard。dev_tests＝final_tests，同一完整版本，0filter/skip。K68與FULL TAP counts分帳，不加總冒 native coverage。

資源封件分三層：①JSON列全部可定位 literal module閉包／K原projection依賴；②computed Git resources（brief schema/portable validator/industry-map-policy/episode-types/course-transfer/r067原JSON）逐件blob/SHA；③由原 selectors、required_inputs、method manifest、material/index/raw refs推導的 **runtime 全件**。新增 P/Q/test source真正存在後Root重算閉包；原 producer 動態 tool／createRequire、fixture copy 的檔案及 Node/git/flock physical executable/版本都須列入。static清單不是runtime完成證，缺一件不准先跑 final再補。

## Task 5：Root 封 seed 才派工

- [ ] Root/Pi先採 Task0 的 ABI／schemas／精確 owner hunks，再凍獨立 tests。tester建議1harness dev＋1baseline final；產品新scope最多4dev＋1final、Pi1；舊票 UNKNOWN/RED不重設。此為待採提案，不是本文件自行授launch。
- [ ] Root 封 accepted K overlay、完整10selectors＋source/computed resource closure、controller版本／capture manifest/真SHA與raw exclude；不複製完整歷史工作樹。source owner只能在明示白名單修改。
- [ ] 每輪只走Root固定capture。900s suite、30s單 public worker、5s單Git child／SIGKILL／65536B；第一Git強故障的7s只是該故障觀察，不是整authority操作總界限。Node22 permission舊負件保原；Node24為本關執行版本，不能宣稱全平台。
- [ ] 產品完整 dev→freeze exact source→唯一完整 final→停改停跑→explicit stage owner/used proof＋全archive→Root/Pi source review；無新Cloud/model/外端/正式操作。若真正test/framework錯停票交Root，不要求Cloud final前等待回話或自己patch frozen tests。

原 Desktop route 依 `native-desktop-reply-fc9a6405e9b0/08-root-native-route-binding.json` 已 narrow 接通：HTTP200 exact `cse_018F8YnQM393vnvF5npzqFeN`、nonce prompt119/publicfinal154、5 tools。**不用再請本人repost或重做三步。** P0本票只跑已授 fixture provider；session/correlation/native run 如何映射留Root具名caller票，真 native run ID仍null。P0 accepted後才續真session逐件交包／研究回件／writing／mailbox／同樹CI／正式各門。

後續 normal route 的 registry facts依 Root本輪07:19Z formal readonly：active66、air_date=10-23、in_production、latestPublished65、無67；原 rollover允 target67／2026-10-28／wed／previousPublished65，且不把66改published。這是 Root具名唯讀交接、非本票獨立formal讀回或已rollover；0formalwrites。後續可沿原rollover機械程序接通，不是要本人重做發布確認的新依賴。

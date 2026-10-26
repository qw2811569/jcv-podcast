# Desktop native foundation：只交 writer＋P0 checkpoint

依 `triad/bootstrap-normal-source-review/report.md`：SOURCE/NORMAL REJECT；串行方案 ADOPT_WITH_MODIFICATIONS。你不是唯一作業者，不覆他人、不啟模型/Cloud/子作者。本票到 P0/STARTED；研究→writing→consumer 串行另接。舊 RED/UNKNOWN/cap 保原。

## Root 封 seed／完整輸入

**base 是 accepted84=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458` 全 repo**（含原 package/lock、工具/fixtures/config）；禁止直接從未接受 d1d 整棵起跑。Root 只 overlay 下列六個 d1d157c0f820d153473aac126915a0f14d424211 blob；均未接受，需全文重審。路徑前綴 `podcast/tools/`，表內為 bytes / SHA256：

| 輸入 | bytes／SHA256 |
|---|---|
| lib/podcast-native-writer.mjs（W） | 24888 / c1b87c85c937d21918c7150635af5e4f63f9b99392ff9ee5ad5855df9099e803 |
| lib/podcast-native-phases.mjs（P） | 19153 / d3b3da7251f096587b50bc3709fa6b379ca7edcdfbd8c203c25999f4a4b1f62e |
| lib/podcast-native-writer.test.mjs | 4327 / fe3f6576295fc192b606731e2f5cc06195c7f9b08cd0ac1aafb9bb510cad36c9 |
| lib/podcast-native-phases.test.mjs | 1333 / 183097250711a54750b7c15ca55a553f24cbc549cb40c36a8883ab1624b5077d |
| lib/podcast-native-bootstrap-normal.test.mjs | 2902 / f45e89e927f07b3bd816ca34572260da3897589a5044c85481bc7724abbf544f |
| testlib/native-bootstrap-provider.mjs | 824 / e3765bc060b0fec4d17857f1c85aa237ccc403b8d37754b6df4c242d187629f8 |

隨seed附本票/Pi report、舊normal-corrective `candidate.json/final.md/commands.md/final-focused.log`（可還原壓縮，raw77531B/SHA9824236aa19fedd268da1b127c5ec0643767997a0549c494bce7e31b2275ea1c）、實際seed commit/tree/input manifest；缺件停報，不猜。

真依賴由84固定：`lib/podcast-web-session.test.mjs:genuineEpisode`、`testlib/industry-season-fixture.mjs`；`build-cowork-brief`的build/write、`check-cowork-brief`、`prepare-cowork-materials:prepareCoworkMaterials`、`run-cowork-handoff`、`lib/{episode-contract,podcast-web-session,podcast-source-freeze}`。parser衍生源=`lib/friday-typed-repair-findings.mjs:29–46`，blob `118bf45536d42efa4092f243859f9b5334d5a0fb`；不是現成generic export。

84→seed產品只六輸入，**不帶A的author-policy/job/route或web future**；首dev前僅備fixture，產品未改。

## Owner／禁區／額度

owner：W/P及兩原test；舊bootstrap-normal test改名/擴為`lib/podcast-native-foundation.test.mjs`；driver；新增`lib/podcast-native-json.mjs/.test.mjs`。source-freeze只native provenance小hunk；handoff/author只機械producer共享hunk及對應test。**不改日期/role/route/paid runner**。Friday、84 web/context/lineage/authority/A/r0-r1、registry、已錄/已發、外部checkout、workflow/lockfile唯讀。不安裝、不真網路/模型/遠端write，不另平台。

**4 dev＋freeze後1 focused＋原Pi1**。final首RED封停；失敗先Root三方裁定，不自重送/藏測試輪。

## 必封 API／持久界線

wire request/ref保v1；disk=`podcast-native-writer-{record,event,active}/v2`，**原namespace**。舊v1/partial保原→UNKNOWN，不migration/清鎖/視空重買。

- request 恰 `{schema,request_id,episode,air_date,slot_type,mode}`，episode正整數；writer_ref恰 `{schema,owner_id,request_id,request_sha256,authority_binding_id,subject_id}`。metadata file_ref恰 `{path,bytes,sha256}`，真absolute regular file；packet_ref恰 `{packet_id,manifest_ref}`；provider_ref恰 `{kind:'claude-native',run_id}`。ref欄位順序語義等價，raw hash仍比同Buffer原bytes。
- `withNativeWriterMutex({podcastDir},action)` async→`action(permit)`。原`data/author-jobs/worker.lock`同fd-only flock inode，finally close不unlink。私有WeakMap綁root/process/fd/inode/generation/有效期；拒JSON/env/bool/裸fd。mutator有permit必驗真/不重入，無才取鎖。機械await有限時、續行fresh讀；外等provider釋mutex、保owner。
- `consumeNativeWriterLeaf({permit,handle,operation,input})` **同步closed dispatch**；本票唯一operation=`p0-read`，input恰 `{phase_ref,staging_root}`，走真P0讀回。不得任意effect/checker callback，不在effect後才拒thenable。`openNativeWriterHandle({podcastDir,writerRef,packetRef,purpose:'writer'})`只STARTED/research；私有owned/deep-frozen refs；GRANTED只可start。consumer purpose typed unavailable。
- mutator共用`{podcastDir,writerRef,permit?}`：`prepareNativePhasePacket`加`phase:'research',outputRoot`；`freezeNativeResearchPacket`加`phaseRef`；`grantNativeWriter`加`packetRef`；`startNativeWriter`加`packetRef,providerRef`。public `readNativePhasePacket({podcastDir,writerRef,phaseRef,stagingRoot})`真讀P0；沿W抽純`validateNativeResearchPacket({manifestBytes,phaseRef,writerRef,request,sourceSnapshots,memberSnapshots})`供四入口共用，snapshots每件`{ref,bytes:Buffer}`。不反向import P；validator不授權，入口真IO/fresh gate，不收bool替身。
- `readNativeWriter({podcastDir,writerRef})`可讀自己active/terminal history，回恰 `{status,writer_ref,state,request,phase_ref,packet_ref,grant_packet_ref,provider_ref,record_ref,observed_at}`；record_ref為完整metadata ref。prepare回 `status,writer_ref,phase_ref,packet_ref,observed_at,air_date`；request/grant/start/cancel保原status語彙及相關refs；exact NOOP不刷新packet/observed_at/provider、不重寫事件。
- 狀態：PREPARING→SOURCE_FROZEN→GRANTED→STARTED（research）；prestart可CANCELLED。v2 record keys恰`schema,request_ref,request,writer_ref,state,phase,sequence,event_ref,phase_ref,grant_packet_ref,packet_ref,provider_ref,cancel,research_receipt_ref,writing_packet_ref,completion,observed_at`；`research_receipt_ref/writing_packet_ref/completion` 本票恰null；`observed_at` 必為原write-once觀察ISO字串。event恰`schema,owner_id,request_sha256,sequence,previous_ref,state,observed_at,transition`；transition對五狀態分別恰`{request_ref}/{phase_ref}/{packet_ref}/{provider_ref}/{cancel}`。active恰`schema,owner_id,request_id,record_ref`。refs沿metadata；尚未產生欄位恰null，sequence整數遞增/首previous=null，驗完整同owner鏈。先durable intent；event/record/pointer atomic＋fsync目錄/readback，terminal durable才釋active。partial UNKNOWN不重買/按PID-age回收。history NOOP不重作admission、不清foreign active。
- typed errors沿`NativeWriterError/NativePhaseError`的`.code/.critical/cause`；permit錯=`NATIVE_WRITER_MUTEX_PERMIT_INVALID`，unknown=`NATIVE_WRITER_OWNERSHIP_UNKNOWN`，mutex/持久foreign=`AUTHOR_WORKER_BUSY/WRITER_BUSY`，未開=`NATIVE_FOUNDATION_UNAVAILABLE`；drift/ref/state具名、零效果。
- **研究stage/adopt、P writing、bindNativeWritingPhase、prepareNativeAuthorSource舊writing路徑、completeNativeWriter、consumer寫入口均先typed unavailable、零效果**。STARTED不可cancel，不造completion釋owner；phaseII才能啟用。normal真日期/active/slot/status/已錄/transaction門保原；future僅native P0候選、真observed_at與air_date分列，不開84 web future或當日final。

## P0／producer／strict bytes

P0 v2 manifest恰 `{schema,packet_id,core,files}`；core恰 `{writer_ref,episode,air_date,slot_type,mode,observed_at,research_brief,source_freeze,method_manifest,required_inputs}`。phase-ref/v2恰 `{schema,owner_id,request_sha256,phase:'research',packet_ref,parent_phase_receipt_ref:null}`；**不比較manifest不存在的parent欄**。

expected集合從真research brief完整required_inputs＋brief/freeze/method manifest及其snapshot inputs獨立求得；同path必同bytes/SHA，穩定排序去重；files每件恰 `{role,source_path,packet_path,bytes,sha256}`，安全files/相對路徑、完整mapping。packet_id由schema/core/files確定性digest、不含自身ID；重取不refresh clock。全部copy同已驗source bytes→逐件copy SHA讀回，public reader/grant/start同規則驗exact集合、全部owner/request/mode/bound P0與fresh原source/registry。output沿原resolveStagingRoot隔離R/P3/A，不能只是absolute。

source以NOFOLLOW/fstat綁祖先/inode，同Buffer hash/parse。json utility沿Friday演算法註blob、不改Friday：拒壞Buffer/UTF8/BOM、nested/escaped duplicate、unknown/type；不另造regex或重編字串洗bytes。

P0不另寫mutable phase sidecar；`readNativePhaseState`只從W同record導出research/null。

原raw/material/intake齊時，真`buildCoworkBrief/writeCoworkBrief/checkCoworkBrief`產brief，再原freeze/method snapshots。缺上游`WAITING_SOURCE`須列缺檔/原因/原`prepareCoworkMaterials`入口；缺seam要報未實作，不能永久假WAITING。不得盲跑整handoff collector/`--publish`、local paid fallback或造study。必交raw齊但無brief的public正例。

## 第一dev與完整checkpoint正反例

首dev原code跑整個foundation檔，wire v1；先修fixture/allowlist，真RED須到public reader而非missing export/driver/root/flag，之後才改產品。

```bash
node --test --test-concurrency=1 podcast/tools/lib/podcast-native-foundation.test.mjs
```

- `genuineEpisode(t,'wed',{stopAt:'research-brief',episodeNumber:58,freeze:false})`，assert無study/writing/raw3/reservation；自有parent本地git/origin/原provision，清理僅自己A。isolated Date mock=f.now，UTC/synthetic分列。另加stopAt:'raw'→真brief→同checkpoint，不注入checker。
- request→P0 prepare→**public同reader**→grant→STARTED；same request/P0/start重取stable NOOP。parent預建實體隔離returnDir；Node既有permission只讀driver/packet、只寫returnDir，child真拒P3 read、逐件算SHA/length，parent驗完整expected集合及持久proof。LOCAL_SYNTHETIC，不稱Claude/Drive。
- export可供phaseII import、IS_ENTRY防重註冊的 `foundationCheckpoint(t)` factory，回真public鏈產生的root/refs/provider/packet；下游由此接，不手造record。
- 真兩OS同時存活：holder仍持fd時caller BUSY零effect，holder退出才可進；nested真permit成功，偽/expired/cross-root/old callback拒。STARTED同步p0-read真讀回；source/registry/recording/refs漂移後下一真效果0。
- 獨立prestart cancel→durable terminal→跨程序history NOOP；STARTED不得cancel/假complete。request/P0/STARTED/terminal各持久邊界真中斷：owner保留、零重買、partial/舊v1 UNKNOWN、foreign不動。保normal日期/future候選/鎖/cap。
- strict JSON含pretty/key reorder正例及escaped/nested duplicate、unknown/type/UTF8/BOM負例；驗原Buffer。

剩3 dev全留，先綠核心；freeze後一次，無filter/skip：

```bash
node --test --test-concurrency=1 podcast/tools/lib/podcast-native-phases.test.mjs podcast/tools/lib/podcast-native-writer.test.mjs podcast/tools/run-cowork-handoff.test.mjs podcast/tools/run-podcast-author-job.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/lib/podcast-web-session.test.mjs podcast/tools/lib/podcast-native-foundation.test.mjs podcast/tools/lib/podcast-native-json.test.mjs
```

## 原件／Done／拒收／rollback

prefix=`podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-native-foundation/`。teardown前保fullbytes/P0/request/event/record/refs、PID/PPID/argv/UTC/exit/clock/pins/barrier/cleanup；child bounded timeout/kill/reap。保原RED。

防diff_too_large：raw保prefix的`raw/`；`.git/info/exclude`只追加精確`/<prefix>raw/`展開實字串。交gzip/base64 archive、逐檔SHA/bytes/mode/相對路徑inventory、archive SHA/bytes及新目錄還原驗回指令；不能含自身、刪raw省proof或複製歷史集數/session/node_modules。小封裝/commands/final/API manifest入完整diff。封裝不增加測試輪，不漏stderr/footer/exit。

Done：84→final delta/input/pins、真checkpoint/全部final綠、Pi後Root窄接受；交schema/API/errors/factory。**native/Desktop/整鏈仍0**。缺門/unsafe入口/洗cap/缺raw/跨owner拒。rollback只不採candidate，原runtime/authority/鎖/歷史/已錄/負件保原。

## Root輸入closure封定

除表列六個未接受native檔，另疊入d1d的`run-podcast-author-job.test.mjs`**唯一portable launcher fixture hunk**（僅resolver第二參數 `{env:{PODCAST_WORKSPACE_ROOT:fixtureWorkspace}}`，原兩wrapper與assert保留）；這是先前真Cloud缺入口#132的具名窄修，沒有帶author-job產品/native route。確切blob/bytes/SHA與一個hunk全文在input bundle的input-selection.json。原84 researchStageFiles已有真export，無missing export借口。

同seed完整參考件`cloud-workorders/desktop-native-foundation-input-bundle.md`含實際input selection、原Pi/Source audit、完整舊RED raw可還原gzip/base64與SHA；開工全文讀，不向不存在的外部路徑猜料。該bundle是Git物件內完整input，CLI只作SHA reference以控制argv，不截來源。

所有現行date/role route保持84。新helpers完成checkpoint只窄接受，不是切現用author或宣稱Desktop完成；下一phaseII/III仍需完整原件。firstdev若新fixture一開始不能載入/無法造隔離root，先按真exports/原factory修test setup，不用假的checker/既有study，不以load error代來源真正RED。

Root已核accepted84的`resolveStagingRoot`及`researchStageFiles`均為真export，按原public入口復用，不新增假export、未批准reader cycle或web產品hunk。

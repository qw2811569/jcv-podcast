# K remaining：Root 精讀 notes

`READONLY_REVIEW_NOT_RELEASED`。本檔只補原剩餘兩 source 的hunk/API/readiness判讀；不修改已封工單或pins，不授產品／tests／Cloud／Pi／seed／refs。三檔額外收尾提案仍等本人，不能把它當K的既定依賴已修。原K預算、92／43rows／90分類／fullK2/C14/CI/native/formal門不變。

## 結論與版本範圍

可用的是K2候選的B/PIN/private reader/refresh/synchronous leaf與K3已窄接受startGuard；**closure獨立closed-v3 API與真producer接縫還沒有**。K可準備原兩source施工，但normal `calendar CLI→closure-v3→B/PIN→shell→V actual job`尚不能封Done；K不能改readonly helper/prepare/V/T來補port，也不能以安全拒絕或直接helper proof抵F01。

Root所稱4ddf精確commit為`4ddf9c7805eff2dcf8dee68907658f6b2044ef46`（短4ddf另有blob歧義）。下列11個具名path的commit blob＝目前K2 physical＝d586 index；sameWT HEAD仍8f2a63807e4db6923177219adc2076829678c5a0，未checkout/移refs。RootR2 HEAD84ee、兩owned source及closure test仍原84 bytes。這是候選readback，不是source接受。

前綴均`podcast/tools/`，表中前三檔也是RootR2原件；1064B integration在K2持有。

| 具名source/input | bytes | SHA256 |
|---|---:|---|
| `podcast-mainline-preflight-trigger.sh` | 1652 | `44bd4aef862e03c31cf02918c2c5b73490c3e2b634e194ae929f076b2cd0efbb` |
| `lib/closure-witness.mjs` | 13541 | `9f4972b7597125865ee191416c2ce1fce1db42d14fff4804f5408c35ea11bf01` |
| `lib/closure-witness.test.mjs` | 20895 | `4b955b15bd50a6317dc9f9e61e3955aca7aaabdaa7bb4529a3c03f5c632b8141` |
| `calendar-source-binding.integration.test.mjs` | 1064 | `bf6b4b6981786dd82dd29c4db5fd085340dac02a021f30c58ad384c5ce7c3218` |
| `prepare-research-mainline-calendar.mjs` | 21670 | `9119d9e3d16f530a2d0a8abb328bbbab28dd9cc604311e44a50bbd6569281ccd` |
| `lib/calendar-source-binding.mjs` | 34204 | `4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f` |
| `lib/run-child.mjs` | 7368 | `a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000` |
| `run-research-mainline-job.mjs` | 8697 | `a10580e7d9c63665d72f38783de52d7432877447e506e92add828120bfdc6c00` |
| `lib/research-mainline-job.mjs` | 58923 | `d760f6bf3a231bcbe5268196bf4b9115efc5bf643a407048b8c86610c6159a96` |
| `run-research-mainline-preflight.mjs` | 1265 | `5dc5ee24db45a340b379ab0ad6ffd6705223aedf1c5242952588d15e2e6e0d6d` |
| `lib/research-mainline-deadline.mjs` | 2805 | `8b2a653f8d6081c5b5efe26b5e8cb80a7c1fa88f7d2c496743fde0831486d1bc` |

只核此11paths及下列必要read-only片段，沒有掃539/610。graph project只有main、generation2026-10-07T03:37:38Z，四個本票evidence paths皆outside_project；以實際source全文／具名片段補證，0 reindex。沒有新suite/probe。

## Root需讀的最小source片段與實際API

1. **closure全文L1–198已讀，v2/S1保原。** L6只定義`trading-calendar-closure-source-bundle/v2`；exports為validateClosureManifest、appendClosureBundle、readClosureBundle、isVerifiedClosureBundle、refreshVerifiedClosureBundle。L89–107 closed v2 manifest與canonical generation；L115–152 append；L162–197 private WeakMap／deepfreeze／brand-to-fresh。本檔沒有closed-v3 export或同步effect callback consumer。`market-closure.mjs:17–36`的confirmedDualMarketClosure／consumeVerifiedClosure只是fresh後回closure facts，沒有leaf/effect能力，不能改稱v3 source leaf。
2. **append實際effects不可只算最後G。** v2 L117先validate，119 mkdir bank，122 mkdir(`${bundleRoot}.lock`)；新件140 beforeAppend→141 leaf內fresh→147 temporary wx→148 hardlink target→150 unlink temp→152 rmdir own lock。126–130 identical no-op重讀existing generation，132–138 previous G hash/semantic核。原branch/錯誤/strict shape均保；beforeAppend在已持lock內，不能拿它塞async OS barrier。create-only hardlink是既有產品算法，不能與proof-view禁止hardlink混為一談。
3. **K2 API在helper L214–228。** read({podcastDir,bindingRef,episode,requiredRange=null})核caller path/bytes/SHA、fixedB/G/PIN與完整fresh chain，回deepfrozen handle `{profile,binding_ref,view_generation,applied_exceptions,data}`；data有G/B/annual_view/policy/registry_identity/range。省略range取整個B；applied_exceptions=[]不省refs。refresh({podcastDir,handle,requiredRange})按私有root/provenance重新read。consume({podcastDir,handle,requiredRange,effect})取source leaf後fresh，再同步effect(current)，thenable拒ASYNC_EFFECT_UNSUPPORTED；它不能覆整段await或在callback重入同leaf。readPin optional只在真正無owned evidence回null，其他缺/錯typed；descriptor不是brand。
4. **真正producer現在繞過closure v3。** prepare-calendar L280–300 explicit branch只收現有`--source-binding-request REL --expected-sha256 SHA --podcast-root ABS (--check|--write)`，lazy import→prepareCalendarSourceBinding。helper L230–258：check回IMPORT_REQUIRED；write在自身leaf內依次create import/adoption、per-episode year-view、registry-snapshot、B、intent、PIN，回WRITTEN descriptor；sameintent回READY/reused。L253直接`writeCreate(root,p.view,canonical(view))`，不是closure bank append→read/fresh/consume。G是closed7 YearView，previous_binding_ref目前只准null；不能為補previousG擅添closed G key或改B重綁政策。
5. **鎖是同namespace、不同既有型態。** K2 L86–101用`data/calendar-source-bundles.lock` file wx／PID metadata／close/unlink；v2 closure L121–152用同名directory mkdir/rmdir。default path同實體、EEXIST互斥不等於可nested acquire或可混用cleanup。closure custom bundleRoot的舊v2行為保；新v3 bank定位／outer→leaf順序／lock與typed error依賴方向，須Root封K2 seam，不另造lock/brand/error framework或形成closure↔helper module-init cycle。
6. **V/K3可見port不當accepted normal。** run-job CLI parse L31–59已收共同closed4，scheduled禁operation --episode、writer禁--now；L62–74核ownPIN、root/E/date/profile/descriptor，L120–124把真handle交V job。只先JSON.parse後核keys，raw duplicate-key與JSON.stringify(binding_ref) insertion-order問題未證閉合。該root flag是context核對，不是自動改main的podcastDir；隔離fixture不能靠環境wrapper假換operation root。launcherModelRunner L24–28會轉startGuard；V lib/job L772–774把start放K2 leaf，K3 L21–189把log fd open／真spawn／同步onSpawn包在start，leaf外才await退出。V L776卻只認`ChildStartCleanupIncompleteError`，K3實拋name ChildStartCleanupError／code CHILD_START_CLEANUP_INCOMPLETE；這是V唯讀交接缺口，不由K修。V其餘budget/state/commit effects仍依原V gate，不能因startGuard存在宣稱全fenced。

## 原scope hunkmap（不是新增native功能）

| 本票owned落點 | 原義務／本輪可準備 | 不能代做的readonly接縫 |
|---|---|---|
| shell L6–13 | 第一位置Node與platform runtime保；新branch transport真producer request+expectedSHA/root、producer失敗立即停；legacy calendar失敗只warning的路線保原 | 初始還沒有B時的shell bootstrap argv尚未封；不能先造B、猜$2/$3/新flag或拿closed4當producer request |
| shell L14–24 | import-only startup probe保，不以import觸writer；producer成功後同B/G/E/date轉closed4至V actual writer | V parser/physical fixture-root/typed chain/normal P1/startGuard由V交同版契約；不新增scheduled+operation --episode或writer --now |
| shell L25–30 | new-profile source critical時停在可能寫MISSED的legacy preflight之前；保legacy notify與exit優先序 | readonly preflight→deadline L7–16真recordMissed(write:true)，T bound terminal port未封就PENDING，不能把警告當零寫或冒normal成功 |
| closure L89–107附近的新獨立v3支線 | 原closed-v3 profile/scope/source_as_of/inventory／date-only發布／微秒及五refs+receipt/authority全語意驗證；舊v2/S1 raw allowlist與parser不放寬 | G/adoption/import資料與K2 descriptor/current expected triples由真正producer提供，不能recording-only relabel或手填accepted物件 |
| closure L115–152旁新v3 append | 原F01-E01：canonical G hash、create-only/identical、previousG、leaf內最後fullfresh、真raw readback，列bank/temporary/lock/target/cleanup各effect | K2 helper/CLI必明授接new closure append/readback，並封old v2 vs new v3 lock協定與無cycle依賴。K不能順改helper/prepare |
| closure L162–197旁新v3 read/fresh/consume | 私有provenance、clone/wrongroot/G/bytes拒；每個真正caller最後同步effect前重驗全census，effect自身error identity保、async等待置leaf外 | v3精確export/參數/handle與B helper共享點尚未封；只列原semantic slots，不擅造名稱／另一品牌 |

F01只是1個最低分類；每actual append phase/iteration/await-return/catch/cleanup仍展開。F02 B與F03 PIN仍是原K2義務；K本票transport/readback要看到它們真產生，但不把它們算成自己新增source scope。

## 兩個selected tests與normal／兩OS proof閉包

`closure-witness.test.mjs`全文274行／12個test宣告（只靜態列名，未跑）：fixture L15–38、normal append/read/noop L47–69、v2雙CLI contention L105–127、S1 fresh/stale/forged/path L184–274。原v2 fixture instant/shape不改成新v3 date-only。`calendar-source-binding.integration.test.mjs`全文8行／1064B目前只有真CLI check/write兩次spawnSync，核IMPORT_REQUIRED／WRITTEN；沒有closure-v3/shell/V或OS drift證明，不能把兩CLI稱完整normal。

**ownership先決：**1064B integration是K2原允new test，現仍K2 owner持有；Root須具名handoff path/SHA/blob、可追加hunks與final input版，K才可編。原K work-order明禁修改podcast-card-trigger.test.mjs／lib/research-mainline-preflight.test.mjs；K4 primer提議改card-trigger test與它衝突，採原禁止。shell新cases只落交接後該integration；F-R1/fence檔完全不碰，不新增harness/testpath或改factory。

| 證明 | 真normal／negative所需 | 現在缺什麼／歸誰 |
|---|---|---|
| v3正常public caller | 隔離LOCAL_SYNTHETIC但用原factory/官方五inputs/receipt/audit/PQ與真CLI；closure新G append→read/fresh/consume→B/PIN→同source context shell→V真job/startGuard。G保10/23 inventory；本window exceptions=[]也讀fullrefs；check全零寫、write真新增、sameintent/noop inode保 | K closure支線＋K2-to-closure/initial bootstrap seam、integration handoff及V合法normal輸入/target port待封。fullnormal PENDING，不以FORWARD_ADAPTER_REQUIRED/CASH/MISSED/NOT_DUE、安全拒絕或helper例取代 |
| F01兩獨立OS | A先從normal caller取得本次預期G/refs（與後續B來源一致），leaf外barrier；B只漂移一個已pin ref，A resume後下一真正append effect counter0，target自barrier bytes/SHA/inode或missing不變。逐五input、retrieval/extraction/import/adoption/registry/policy/authority/previous refs及actual phase展開 | 新v3 caller與F01 effect port須先接真producer；不能預造假B或拿v2 simultaneous append兩process替新v3 source-drift proof。首次create沒有G/B時，使用實際producer已核的refs/expected state，Root須封其boundary，不把post-call snapshot當before |
| BUSY／retry | B持同physical leaf；A正常caller BUSY，foreign lock bytes/inode不動、不搶不刪；B依協定drift/release後A在leaf外retry、重新fullfresh，舊handle不得繼續mutation | K2 file-lock與closure新v3入口同協定；pure reader不反向拿outer。no async barrier／wait在已持leaf內 |
| shell→V child | 同一正常driver在producer→job間及actual-start前兩OS漂移；next real spawn／bookkeeping／issuance/index/budget新增0，既耗budget不回購 | K3是可用readonly primitive，V actual root/startGuard/typed cleanup port及T terminal依原owner補；fake-node只可證transport，不能當normal模型effect或v3 append證明 |

每個A/B保獨立PID/start/argv/Node execPath/version/clock/UTC/ns/raw stdout/stderr/exit、完整producer返回、G/B/PIN/五inputs/receipts原bytes與full refs、barrier before/after及獨立target/counter。注入delta、API canonical delta、own stage/lock cleanup分帳；錯setup/module/缺dependency不算到guard的動態RED。checker/plan/return READY不算protected effect。測後原件進具名前綴，不覆U1/U2/F/VS歷史。

## 有限下一步與sealed邊界

Root只需先封：(a) K2→closure-v3單一producer/API/lock/typed-error方向，含initial bootstrap與G/previousG定位；(b) 1064B integration具名handoff；(c) V同版normal root/context/actual-start/typed error契約與T bound terminal可用與否。依此才可判K source candidate-development／selected release；現在不能從VS17 release外推K可派。

原focused仍是兩selected tests、concurrency1。已封C04 dependencies.mjs 462B／SHA `ddd9e11ed580554224302a52348c7cfe417f8e0d98da731014264892cd4f7124`：createRequire硬指controller main node_modules/ajv。它是controller Node24既有依賴路徑，不能假定native Cloud相同；K CLI還會import V job/notify等transitive inputs。未來作者完整closure/dependency/runtime由Root依實際環境封，缺件原樣交、0install／shim／preload redirect；本notes不改既封command/loader，也不現在copy或跑fullK2/43union。

已封K工單5986B／SHA `a823f0fc04130cdbc29846e3c8ba70caad13566faf29f24affd1cb1ac30099c2`、source-test-pins SHA `97772da7c9ac92aa31e2eaae845fea22870599219032c790e53c89f504a12e57`、dependency-pins SHA `14a3ef8b6c872b3fca421b579f120d284c34f589961cd3fccd981886a8ec2c88`保原。原K首票／API契約／K4 primer均只讀；新增只本MD。0source/test/index/ref/Cloud/Pi/install；不接受source、不解除整包held、不改三檔額外proposal。

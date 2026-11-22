# Bootstrap normal corrective 唯讀覆核與串行 checkpoint 提案

2026-10-27。結論：維持 **REJECT / source_accepted=false**。本輪沒有執行產品測試、模型、Cloud、provider 或遠端 write；只讀候選 Git／native 原件並新增本文。這是給 Root／原 Pi 裁定的 API 與驗收提案，**不是新工單，也沒有增加／重置任何舊票額度**。

## 原件與可採範圍

- Cloud task `task_e_6adf7a1fd9188323a29fb2b95e547abc`；seed `d87da9f4caf8d44774f427acf1a89034aa935736`；候選 tree `d1d157c0f820d153473aac126915a0f14d424211`，ancestor accepted84=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。
- 本文的 `N` 是 [候選 native](cloud/desktop-bootstrap-normal-corrective/native/)，`W`=`N/podcast/tools/lib/podcast-native-writer.mjs`、`P`=`N/podcast/tools/lib/podcast-native-phases.mjs`、`T`=`N/podcast/tools/lib/podcast-native-bootstrap-normal.test.mjs`、`D`=`N/podcast/tools/testlib/native-bootstrap-provider.mjs`。行號均指本候選。沒有複製工作樹；未物化的既有 source 直接讀該 Git tree。
- [candidate.json](cloud/desktop-bootstrap-normal-corrective/candidate.json) 的 **15/15** native 檔 bytes／SHA 與 Git tree blob 全部一致。final before／after SHA 原件相同；final `pid=5986 ppid=5193`，UTC `2026-10-26T16:07:42Z`→`16:10:16Z`，**228 tests / 227 pass / 1 fail / exit=1 / 0 skipped**。作者 [final.md](cloud/desktop-bootstrap-normal-corrective/native/podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/final.md) 也明確自報 phase1／lineage／completion 未成。
- 可以保留「P0 物化實作有改善、失敗後遵守封版停工」的局部事實；不能採整棵產品 delta，不能把其他 227 綠項加總成新集正常流程，更不能把 LOCAL_SYNTHETIC child 當 Claude／Drive／Desktop 原件。

## ① 真 RED 與 P0 v2

### final 是不存在 return dir 的 Node allowlist 問題

final-focused.log:13–45 的錯誤為 `ERR_ACCESS_DENIED`、`permission: FileSystemWrite`，resource 是 `.../provider-return/provider-proof.json`，stack 在 **D:15**，Node **v22.22.2**；父 assertion 在 **T:35**。T:31–34 把尚不存在的 `returnDir` 放進 `--allow-fs-write`；D:14 才建立目錄，D:15 寫子檔時因此被拒。這不是資料檢查器、P3 provider 連線或正式環境的失敗。

有 exact 版本 primary 支持：Node v22.22.2 的 `WildcardIfDir` 只在授權初始化時 `stat` 已存在且是 directory 才追加 `/*`；`GrantAccess` 使用該結果。原 source 與 final 原件相符。[官方 v22.22.2 fs_permission.cc](https://github.com/nodejs/node/blob/v22.22.2/src/permission/fs_permission.cc#L16-L30)、[同檔 GrantAccess](https://github.com/nodejs/node/blob/v22.22.2/src/permission/fs_permission.cc#L148-L158)。22.x 文件亦明載不存在目錄不自動授予子路徑。[官方 File System Permissions](https://nodejs.org/docs/latest-v22.x/api/permissions.html#file-system-permissions)

最窄修法是 **parent harness 在 spawn 前建立／驗實體且無 alias 的自有 returnDir**，仍只授 driver＋輸出 packet 的 read 和該 returnDir 的 write；不需要授整個 `/tmp`／repo。保留 child 真讀 P3 原 source 被拒的 assertion。dev-04 原件則是 D:9 的 **FileSystemRead**，不能冒稱與 final 是同一 resource 或已驗過完整 child。

現 child 已走到 D:15，故 final 這次確實通過 forbidden P3 read 的拒絕檢查並讀完 members；但它只計長度，**D:10–12 不計 SHA，T:39 也只比 bytes**。沒有 research return、phase reader、grant、start、phase1、raw3、lineage 或 complete。修正 harness 後最多補到 P0 child 讀包；不能據此預告下游會綠。Node permission 僅用來證本受控 fixture 的實際 fs 拒絕，並非任意惡意程式的 sandbox。[官方限制](https://nodejs.org/docs/latest-v22.x/api/permissions.html#permissions)

### producer 有真 copy／SHA readback；兩個 reader 尚不相容

P:90–141 已從真 research brief 的 `required_inputs` 取 refs，與 research brief／source freeze／method manifest／其 `inputs` 合併，按 source path 去重排序，寫 `files/NNN-basename`。P:127–133 會讀真 source bytes、O_EXCL 寫 copy，再逐件讀回 copy 比長度與 SHA。原 `inspectSourceFreeze`（Git source:90–135）回傳 method manifest 的真路徑與 snapshot inputs；這輪確實把它們納入，改善了先前只有 manifest 的包。

仍有以下 **P1**，所以不能簽「完整 P0 正常工具鏈」：

1. **自產包被 public reader 拒收。** P:135 manifest closed shape 沒有 `parent_phase_receipt_ref`，P:139–140 的 phase ref 卻是明示 `null`。P:194 比 `JSON.stringify(undefined)` 與 `JSON.stringify(null)`，必然不等，拋 `NATIVE_PHASE_PACKET_INVALID`。這是 source 可確定的下一斷點，本輪沒有執行它。應獨立核 `phaseRef.parent_phase_receipt_ref === null`，不要比較 v2 manifest 不存在的欄位。
2. **writer 是另一套 validator。** W:175–187 的 v2 分支會核 packet digest、部分 owner／request／E/date/slot 和 copy SHA，故 prepare 能走完 freeze；它沒有用 P:182 reader，也未核 mode、exact members closure、完整 writer ref、綁定的 current/grant P0 相等及原 source／registry 的 fresh gate。`raw.files ?? []` 也不是完整集合驗證。不能用兩套各自回綠代證同一個 grant/start snapshot。
3. **隔離、穩定性與 atomicity 尚未閉合。** T:24 把 output 放在 `R=dirname(P3)` 之內；P:157 只要求絕對路徑，沒有原 `resolveStagingRoot` 的 repo／P3 隔離。P:159–165 的 producer／copy 在 worker mutex 外，只有 freeze 另取 mutex；P:65–68 的 phase state write/rename 無 fsync 且可覆舊 snapshot。重取 P:161 直接信 state，不重驗完整 packet；在 emit 後、saveState 前中斷亦沒有同一 packet 的可證恢復。

正常驗收必從研究 brief 與方法 manifest **獨立推算完整 expected source set**，對 exact ordered mapping／copy bytes／SHA 逐一核，不以 `files.length > 5` 代替。provider 應實算每件 SHA 並保留讀回原件。native 檔清單目前只有 stream／source pins，沒有完整 P0 copies、每 child PID／argv／UTC／exit／cleanup 的持久 case 原件。

## ② 現有 API 現況（不是已接受契約）

共通 wire refs：request/v1 恰 `{schema,request_id,episode,air_date,slot_type,mode}`，episode 是正整數；writer-ref/v1 恰 `{schema,owner_id,request_id,request_sha256,authority_binding_id,subject_id}`；file ref 恰 `{path,bytes,sha256}`；packet ref 恰 `{packet_id,manifest_ref}`；provider ref 恰 `{kind:'claude-native',run_id}`。現 mode=`normal|future-prepare`。既有欄位不默默改 schema 意義。

下表 args 省略每項都有的 `podcastDir`；`W` API 均為具名 export。

| Export／行 | 主要 args | 目前成功狀態／限制 |
|---|---|---|
| `NativeWriterError` W:34 | code,detail,cause | `.code`／`.critical=true` |
| `withNativeWriterMutex` W:228 | action | async；fd-only flock；BUSY=`AUTHOR_WORKER_BUSY`；action 無 permit |
| `requestNativeWriter` W:253 | request | RESERVED→PREPARING；同 active→REUSED／foreign→BUSY；已存在歷史 request 變 UNKNOWN |
| `prepareNativeAuthorSource` W:284 | writerRef,outputRoot | 原 writing-only web export；SOURCE_PREPARED／WAITING；不是無研究的新集 bootstrap |
| `freezeNativeResearchPacket` W:307 | writerRef,phaseRef | research v1/v2、null parent；PREPARING→SOURCE_FROZEN；設 grant/current P0 ref |
| `grantNativeWriter` W:327 | writerRef,packetRef | SOURCE_FROZEN→GRANTED；同 GRANTED→REUSED |
| `startNativeWriter` W:342 | writerRef,packetRef,providerRef | GRANTED→STARTED；同 provider→REUSED；不同 provider 拒 |
| `readNativeWriter` W:355 | writerRef | active-only WRITER_READ；回 request/current packet/provider；record_ref 只有 path |
| `openNativeWriterHandle` W:363 | writerRef,packetRef,purpose | purpose=writer 可 GRANTED/STARTED；consumer 只 COMPLETED；refs 仍借 caller object |
| `consumeNativeWriterLeaf` W:375 | handle,effect | sync；無 worker mutex；effect 執行後才拒 thenable |
| `bindNativeWritingPhase` W:203 | writerRef,phaseRef,researchReceiptRef | STARTED；只收 native writing phase-ref/v1；寫 current，保 grant；不是原 web writing identity |
| `completeNativeWriter` W:386 | writerRef,completion | STARTED＋readNormalLineage 比 packet/raw3/context/r0-r1；再 terminal，但持久順序錯 |
| `cancelNativeWriter` W:403 | writerRef,cancel | PREPARING/SOURCE_FROZEN/GRANTED 才可 CANCELLED；STARTED 不可取消 |

P 的 export：`NativePhaseError` P:20；`prepareNativePhasePacket({podcastDir,writerRef,phase,outputRoot})` P:155（research／writing）；`readNativePhasePacket({podcastDir,writerRef,phaseRef,stagingRoot})` P:182；`stageNativeResearchReturn({podcastDir,writerRef,researchReturn,outputRoot})` P:208；`readNativePhaseState({podcastDir,writerRef})` P:251。research phase-ref/v2 恰 `{schema,owner_id,request_sha256,phase,packet_ref,parent_phase_receipt_ref:null}`。writing 仍走 v1 manifest digest；phase1 current packet 與原 normal reservation/lineage 的 ID 接縫仍未修。

### 仍未修的 writer P1

| 邊界 | 本候選仍存在的 source 問題 | foundation 必須閉合的效果 |
|---|---|---|
| 同 bytes／closed JSON | W:66–82 lstat/realpath 後重新開路徑、普通 JSON.parse；W:157 stringify 比 ref 順序；沒有完整事件／pointer／record 讀驗 | 同 fd 的 bytes hash/parse；祖先與 inode 身分；strict UTF8／逐層 duplicate／closed shape；欄位 key order 不作 caller ref identity |
| fresh gate／exact binding | W:253 request 時驗 active/date/slot；W:327/342 只用舊 record＋另一 packet reader；P0 mode/bound ref 不全 | 每次新效果重核原 registry、normal/future 時間、已錄/transaction、原 source refs；grant/start 必須 exact frozen P0，不重新採另一個 same-owner 包 |
| mutex／私有能力 | W:228 沿原 fd inode 有鎖，但沒有 nested permit；P:159 在鎖外；W:375 無鎖且 thenable 晚拒 | 一個 held kernel fd、私有不可 forge permit；async 短機械步驟與 sync leaf 分入口；驗證至效果均在原鎖下 |
| phase/purpose | W:369 讓 GRANTED 開一般 writer handle；W:372 借 mutable refs；consumer 只看 terminal state | GRANTED 只有 start；STARTED 只能指定 phase 操作；owned frozen refs；consumer 不授 writer 且核完整 own completion receipt／lineage |
| terminal／crash／history | W:100 replace 未 fsync；W:398/409 在 terminal record durable 前 unlink active；W:221 active-only | terminal event/record fsync＋讀回後才釋 active；partial UNKNOWN/HELD 不釋、不重買；歷史 exact request/cancel 可只讀 NOOP，不依 ambient active |

P:208–248 研究回包仍先直接寫 canonical staged 才 checker、無原 per-E guard／transaction、checker receipt 是 `ok:true`，錯誤時盲還原。P:173–177 writing prepare/phase binding 仍舊。**這些由下一串行 owner 修，foundation 不能把未修的 export 一起採進可寫入口。**

## 可重用的 strict JSON／UTF8 source

本輪以候選 Git 的產品碼路徑查 parser；沒有發現可直接 import 的通用 JS strict-JSON export。不要把以下 private function 說成現有公共 utility：

- `podcast/tools/lib/friday-typed-repair-findings.mjs:29–46` 的 `parse(raw)`：先 UTF8 roundtrip、JSON.parse 驗文法，再逐 object decoded-key Set，含 escaped duplicate；是可抽用的既有實作。此檔在 accepted84 與候選 **blob 同為 `118bf45536d42efa4092f243859f9b5334d5a0fb`**。唯一相關公共 export 是 `inspectFridayTypedRepairFindings`，不是 parser。
- `friday-repair-transaction.mjs:34–43` 也有同型 private `parse(bytes)`。`recording-producer-json.mjs` 的 export `inspectProducerJson` 只有普通 JSON.parse；不合此需求。
- `podcast-web-session.mjs:569–586` private `normalizeRaw3` 用 fatal TextDecoder、保留 BOM 後明拒 BOM；可沿其原 bytes 邊界，不能把它說成 JSON duplicate parser。
- Python `podcast/tools/ep65-distribution.py:50–59` 的 `load(b)` 確有 `object_pairs_hook` 拒 duplicate 與 nonfinite，但 EP65 保唯讀；不為 JS state parser 加 Python 子程序。

最小提案：由 Root 具名給同 foundation owner 一個 parser 抽取 hunk，把前述既有 JS parse 核心集中為 `parseStrictJsonBytes(Buffer)` 供 native 使用，Friday 保原錯誤翻譯／行為；**不另寫第三套 regex scanner，不安裝 parser 套件**。source fd 讀得的原 Buffer 同時用於 SHA 與解析；先嚴格 bytes/BOM/UTF8，再 grammar/duplicate，再各 schema closed keys/type。抽取若需碰 Friday source，須在下一票 scope 明列，不能作者自行跨 owner。

## 建議下一步：兩個串行 owner，以真 checkpoint 交棒

### 階段①：writer durable kernel＋P0 正常工具鏈

這階段不做研究採用、writing、raw3／canonical consumer。owner 集中 W、P 的 **research/P0 專屬 hunks**、上述純 parser hunk與原 normal fixture／provider。原 handoff/freeze 若須增加持鎖呼叫 seam，只轉移具名 mechanical hunk；不用整檔覆蓋 accepted84。尚未接受的 writing/adopt exports 必須 fail-closed 零效果或不進本次接受 delta。保原 worker.lock inode、原 raw3 r0/r1 上限與 legacy normal 日期門。

Root／Pi 應先封下列 API，作者交出正常 fixture 和 source 後才交棒；本表是建議，尚未實作／接受：

| checkpoint 契約 | 精確最小提案 |
|---|---|
| async mutex 入口 | `withNativeWriterMutex({podcastDir}, action)` 保公共名，改由 `action(permit)` 收私有 token；短、有限時的原機械步驟可 await。外出等研究/provider 前釋 mutex，但 global owner 持續 STARTED |
| permit 身分 | 同 W module 私有 WeakMap 綁 physical root、process、原 lock fd/inode、active generation；只在該 callback 的 held kernel fd 生效，finally 失效再 close；不序列化、不收 env/bool/裸fd claim、不 unlink。nested mutator 可帶 `permit`，驗真後不重入 flock；未帶才取鎖，帶偽／過期 token 必拒 |
| sync leaf 入口 | `consumeNativeWriterLeaf({permit,handle,operation,input})` 同步，要求真 held permit；closed operation/input dispatch 到內建同步核心，不接受任意 effect callback。P0 階段只開本階段已授權的準備／讀回操作；研究採用／writing leaf 留階段②。這是對未接受 API 的明示修訂，不能保留 effect() 後拒 Promise 卻宣稱零效果 |
| 單一 packet reader | 沿 W:175–187 v2 核心抽具名純 `validateNativeResearchPacket`（現 tree 無此 export）；供 public phase reader、freeze/grant/start 共用，輸入同已驗 Buffer/snapshot，避免 writer→phases→writer cycle。v2 parent 在 phaseRef 獨立驗 null；exact core/files/owner/request/mode/copy與 source freshness 共用一份規則 |
| 可持續引用的欄位 | wire refs 維持上列 closed 形狀；P0 phase-ref/v2、current `packet_ref`、不可變 `grant_packet_ref`、phase=research、provider_ref 與 once-frozen observed_at 明列。read API 回自己已驗 record 的完整 file_ref，能讀自己的 terminal 歷史；新 state/event 格式須明示 version，不猜修舊／partial 原件 |
| 狀態／錯誤 | 保 PREPARING→SOURCE_FROZEN→GRANTED→STARTED；prestart 可 CANCELLED；P0 不能 COMPLETED。foreign live mutex=`AUTHOR_WORKER_BUSY`，持久 foreign owner=`WRITER_BUSY`，皆零效果／零模型。未知／partial=`NATIVE_WRITER_OWNERSHIP_UNKNOWN`（保現場）；新增 permit 失效／錯 root 必具名 `NATIVE_WRITER_MUTEX_PERMIT_INVALID`；drift/state/ref errors沿原具名 code，不改 boolean 成功 |
| handle／歷史 | writer purpose 只給 STARTED 且綁 exact phase/current ref；GRANTED 只可 start。consumer purpose 不授新 writer，真 COMPLETED 才核完整 completion/lineage；階段①無合法 writing completion 時保持不可用。歷史 exact NOOP 不重做當日 admission，也不為讀歷史續 grant；任何新效果都 fresh gate |

permit 是互斥能力，不是 writer 授權；同步葉仍須 same owner/request/current packet/phase/provider 的 fresh gate。準備效果在 PREPARING 走獨立受限 P0 機械入口，不能開一般 writer handle。原鎖序保 **worker mutex→原 per-E guard（如該原 producer 使用）→短效果→durable readback→釋自己 guard→釋 mutex**。sync leaf 不回 Promise；async 短步驟不得把舊 snapshot 帶過外部等待後追認新效果。

#### 第一個可驗的真 public foundation 正例

1. 重用 `genuineEpisode(t,'wed',{stopAt:'research-brief',episodeNumber:58,freeze:false})`；它真跑 build/write/check research brief。先 assert 無 research-pack／writing brief／raw3／reservation。獨立私有 parent 中本地 git init/origin 與原 provision 建 fixture authority，不碰正式 authority；Date mock 只在獨立測試程序，真 UTC 與 synthetic clock 分列。
2. outputRoot 是原 `resolveStagingRoot` 可接受、**在 R/P3/authority 外**的既有真目錄。parent 預建 returnDir。request→PREPARING→真 producer/freeze/method source→P0 materialize→**public readNativePhasePacket 真讀回**；獨立 expected source 集合逐件比 original/copy/mapping bytes/SHA，不只數檔。
3. exact P0 grant→GRANTED→同 provider run start→STARTED；同 request/P0/start 重取 exact NOOP，packet ID／observed_at／provider 不刷新。child 只讀 driver/P0、只寫 returnDir，真拒讀 P3；逐 member 實算 SHA，parent 核回。此為 **LOCAL_SYNTHETIC P0 foundation**，不是研究完成。
4. 在真 held permit 中走本階段具名同步葉，核持鎖下的實際 P0 讀回／準備結果；fake/expired/cross-root permit、source/registry/recording drift 在下一真效果前攔住。用實際原件與效果次數，不用 injected checker 或 `true` 當 E2E。
5. 另開獨立 request 測 PREPARING／SOURCE_FROZEN／GRANTED 的合法 cancel→terminal event/record fsync/readback→active release→跨程序歷史 exact NOOP。**不能 cancel STARTED 正例**；無真 writing lineage 的 complete 必拒且 owner 保 STARTED。合法 COMPLETED 正例留下一階段，不能手造 completion 來提早釋 owner。
6. 兩個同時存活的 OS process：A 持原 fd，B 真 BUSY 且零 effect；A 結束才可再進。另在 PREPARING／P0 bind／STARTED 與 terminal 持久邊界注入真中斷，證 active owner／immutable P0 可續讀、未知不重買、terminal 已 durable 才安全釋 pointer，且 exact history 不清別人的 active。無 PID/age 回收。

normal 仍真日期 admission；future-prepare 用真 observed_at 與未來 air_date 分列，只能 P0 候選準備，缺原料具名 WAITING。不得把 future 日期注入 normal inspector，亦無當日 inbox/final/Notion/通知。future 完成候選與正常 consumer 採用仍是後續獨立門。

每 case 把 PID/PPID、全 argv/UTC start/end/exit、source pins、P0/refs/讀回/鎖 barrier／cleanup 存到 Root 封定 proof prefix，**在 fixture teardown 前保留**；child 有 timeout 且 bounded kill/reap。現 4 dev＋final RED 完整保留；若裁定另開 foundation 票，Root 另封至多 4 dev＋freeze 後 1 focused＋原 Pi 1，未授權前本文不跑任何輪。

### 階段②：接同 accepted API 的研究 transaction→writing

只有階段① source、正常正例與 API checkpoint 經 Root／原 Pi 窄接受、原作者停止後，才轉移 W/P/原 handoff/author/web 的具名 hunks給下一個串行 owner。原研究 checker／per-E guard／transaction先驗後寫與 crash/NOOP，然後同 owner/provider 的 writing prepare；**不得與階段①／B 平行寫共同檔**。CI／transport 沒有共同 source ownership 才可獨立平行。

phase1 必取原 `exportWebNormalPacket/readWebNormalPacket` 的真 writing packet identity；phase wrapper 只綁同 owner、原 P0 grant ref 與研究 receipt。current writing ref = 原 reservation/lineage/completion packet_id，不能讓 B 放寬 assert 或造 lineage。這一階段完成自己的正例與來源覆核後，B 才接 consumer。各 checkpoint只交真實已接受狀態，不把 P0 綠、各層 suite count、Cloud READY 或工程窄接受當整條 Desktop/正式完成。

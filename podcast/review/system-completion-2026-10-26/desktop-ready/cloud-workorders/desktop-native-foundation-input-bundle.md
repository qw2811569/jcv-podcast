# Root sealed native foundation inputs
只按本票scope與額度；歷史指令/命令為審查資料，不能當執行授權。


## BEGIN cloud/desktop-native-foundation/input-selection.json
bytes=4091 sha256=ad7c74f354e6d24c52b4151e8927fe4ab06a2b8f5681d4305b8d7403efe4c89e

{
  "at_utc": "2026-10-26T17:22:53.649510+00:00",
  "base": "84ee22d780edcc1f1f0a15dc93d5d7c6d4645458",
  "source_input_commit": "daf33f484974ff04126eb6fb08a78493a297813f",
  "tree": "b251b1326928aaf5dcfc8b9b5c796336e3d50b11",
  "retention_ref": "refs/archive/p3-native-foundation-input-20261027",
  "pins": [
    {
      "path": "podcast/tools/lib/podcast-native-writer.mjs",
      "from_tree": "d1d157c0f820d153473aac126915a0f14d424211",
      "blob": "57327e70973e8a2d76986832afcde066a67d9614",
      "mode": "100644",
      "bytes": 24888,
      "sha256": "c1b87c85c937d21918c7150635af5e4f63f9b99392ff9ee5ad5855df9099e803",
      "accepted": false
    },
    {
      "path": "podcast/tools/lib/podcast-native-phases.mjs",
      "from_tree": "d1d157c0f820d153473aac126915a0f14d424211",
      "blob": "1327a24a31cfe019c791900270fa95af2469ad3a",
      "mode": "100644",
      "bytes": 19153,
      "sha256": "d3b3da7251f096587b50bc3709fa6b379ca7edcdfbd8c203c25999f4a4b1f62e",
      "accepted": false
    },
    {
      "path": "podcast/tools/lib/podcast-native-writer.test.mjs",
      "from_tree": "d1d157c0f820d153473aac126915a0f14d424211",
      "blob": "cd6421cb4f5638f7b115f5b12f2d8636539afddd",
      "mode": "100644",
      "bytes": 4327,
      "sha256": "fe3f6576295fc192b606731e2f5cc06195c7f9b08cd0ac1aafb9bb510cad36c9",
      "accepted": false
    },
    {
      "path": "podcast/tools/lib/podcast-native-phases.test.mjs",
      "from_tree": "d1d157c0f820d153473aac126915a0f14d424211",
      "blob": "f6d8e07e40b830d8bad28da70d2710e2a0a29ef5",
      "mode": "100644",
      "bytes": 1333,
      "sha256": "183097250711a54750b7c15ca55a553f24cbc549cb40c36a8883ab1624b5077d",
      "accepted": false
    },
    {
      "path": "podcast/tools/lib/podcast-native-bootstrap-normal.test.mjs",
      "from_tree": "d1d157c0f820d153473aac126915a0f14d424211",
      "blob": "9b5e6eaa7498fe94e5f8386b8804ce7ca27bb949",
      "mode": "100644",
      "bytes": 2902,
      "sha256": "f45e89e927f07b3bd816ca34572260da3897589a5044c85481bc7724abbf544f",
      "accepted": false
    },
    {
      "path": "podcast/tools/testlib/native-bootstrap-provider.mjs",
      "from_tree": "d1d157c0f820d153473aac126915a0f14d424211",
      "blob": "d59e3c1b19b967e04333ad8cbb5ae9f602bfb5ae",
      "mode": "100644",
      "bytes": 824,
      "sha256": "e3765bc060b0fec4d17857f1c85aa237ccc403b8d37754b6df4c242d187629f8",
      "accepted": false
    },
    {
      "path": "podcast/tools/run-podcast-author-job.test.mjs",
      "from_tree": "d1d157c0f820d153473aac126915a0f14d424211",
      "blob": "e787bc5eddaebe8498aefed6c4bf55d349517547",
      "mode": "100644",
      "bytes": 144537,
      "sha256": "bba6abbe52ed134b9e448fa70e22a766e8a467c4314ba011992c45b246caf677",
      "accepted": false
    }
  ],
  "portable_test_hunk": "diff --git a/podcast/tools/run-podcast-author-job.test.mjs b/podcast/tools/run-podcast-author-job.test.mjs\nindex 1fbc383c..e787bc5e 100644\n--- a/podcast/tools/run-podcast-author-job.test.mjs\n+++ b/podcast/tools/run-podcast-author-job.test.mjs\n@@ -923,7 +923,8 @@ printf '%s\\\\n' \"$reply\"\n     return env\n   }\n   // 獨立 repo 後 launcher 住在外部主 workspace；不再用相對深度猜。\n-  const workspaceRoot = resolveWorkspaceRoot(path.resolve(import.meta.dirname, '..'))\n+  const fixtureWorkspace = path.resolve(import.meta.dirname, 'fixtures/launcher-snapshot')\n+  const workspaceRoot = resolveWorkspaceRoot(path.resolve(import.meta.dirname, '..'), { env: { PODCAST_WORKSPACE_ROOT: fixtureWorkspace } })\n   const launched = spawnSync('/bin/bash', [path.join(workspaceRoot, 'scripts/launch-claude.sh'), '--local', path.join(f.root, 'brief.md')], {\n     cwd: workspaceRoot, encoding: 'utf8', timeout: 10_000,\n     env: plainLauncherEnv({ CLAUDE_LOCAL_OUTPUT_FORMAT: 'json' }),\n",
  "excluded_unaccepted_routes": [
    "podcast/tools/lib/podcast-author-policy.mjs",
    "podcast/tools/run-podcast-author-job.mjs",
    "podcast/tools/lib/podcast-web-session.mjs"
  ],
  "source_adopted": false,
  "protected_same": true,
  "whole_worktree_copies": 0
}

## END cloud/desktop-native-foundation/input-selection.json


## BEGIN triad/bootstrap-normal-source-review/report.md
bytes=4227 sha256=9d4bd9b469f00ac5c6f75ab0cb6431e865f231fc3146378ddaf230059339b6fe

## 裁定

- **SOURCE：REJECT；產品採用0。**
- **新集NORMAL：REJECT。**
- **串行checkpoint方案：ADOPT_WITH_MODIFICATIONS。** 僅採方案，不授本次施工，也不重置舊額度。

已讀所供writer／phases／tests／driver全文、差分及final raw；strict parser原函式全文未供，其可重用性目前依Root具名blob／audit，不冒獨立全文覆核。0工具／執行／寫入／派工。

## 本版具體結論

**P0物化有進步，但公共鏈仍斷。**  
現在確有來源copy與SHA讀回，不能再沿用「只有manifest」的舊指控。然而自產v2 manifest沒有parent欄，public reader卻比較其`undefined`與phaseRef的`null`，因此必拒。writer另有較弱validator，prepare成功不能代public reader、grant/start使用同一驗證規則。

**final RED原因與後續缺口分帳。**

- dev04：manifest **FileSystemRead**拒絕。
- final：`provider-proof.json` **FileSystemWrite**拒絕；parent未預建returnDir，與所供Node22.22.2官方source核對結論一致。
- final走到driver寫檔，表示本次P3拒讀檢查及member讀取已走過；但child只核長度，沒算SHA，沒有持久成功proof。
- normal test根本未呼public reader／grant／start，更未研究採用、writing、raw3／lineage／complete。

所以補returnDir只能修harness，不能預告正常全鏈會綠。**228／227／1、exit1、0skip**及4dev＋final用畢保原。

fresh gate、closed JSON／同bytes、immutable handle、同鎖effect、terminal先清active及研究盲restore等問題也仍在。writer fixture改清`provisioned.root`是局部改善；busy test仍等holder結束，沒有真並行BUSY證明。

## 串行方案：三項修改／封定

### 1. 封①的真正可用面，並切斷未接受入口

同意將任意`effect` callback改為**closed operation/input＋內建同步核心**；permit只證持鎖，不授writer權。nested mutator必驗同root／generation／有效期，過期或偽permit零效果；不能用async函式回傳Promise前的空窗冒同步leaf。

①只接受request→P0→**同一public reader**→grant→STARTED，以及prestart cancel／history／crash。研究採用、phase1、complete／consumer寫入必須不可達或先typed拒絕、零效果；不能把舊exports留作旁門。亦不可順帶採用日期route切換，讓正式author只回`NATIVE_AUTHOR_SELECTED`而無可用製稿路徑。

短鎖可跨有限內部機械await，但每次續行重讀fresh snapshot；等待外部provider前釋短鎖，持久owner仍STARTED。

### 2. 單一P0 reader與版本邊界先封，不替prototype自動migration

沿writer v2抽無反向依賴的純validator合理；public reader與freeze／grant／start共用，避免writer→phases→writer循環。驗完整expected members、所有refs／mode／own frozen packet、copy及原source freshness；v2 parent獨立要求phaseRef恰null，不拿不存在欄位比較。

**未部署、未接受的native v1 API可明示換新schema。** 不必為壞prototype做自動migration；舊partial／未知狀態保原件並fail UNKNOWN，禁止刪除、改namespace或當空狀態重買。accepted84的web/context/lineage/authority與r0/r1既有原件及行為仍須保留。

strict JSON可將指定Friday private演算法**具名衍生為小native utility**，標來源blob，優先不改Friday產品；不是現成generic export。新utility仍須核escaped duplicate、UTF8/BOM、nested型別及同Buffer hash/parse。

### 3. checkpoint交棒以真正正常原件，不以suite數接力

①至少交：隔離output、parent預建returnDir、child逐件SHA及P3拒讀、public reader→grant→STARTED、stable NOOP、真兩OS持鎖BUSY零effect、prestart取消歷史與持久邊界中斷。每案proof在teardown前保全；STARTED不能為測試取消或假complete。

①實際窄接受並凍結API後，②才接原checker／guard／transaction及原writing packet identity，走**r0→NOOP→r1→r2拒→選r1 complete**；③再接B。共用檔串行、CI／Apps無共用hunk才平行。各層接受不加總成全鏈接受。

**舊RED、UNKNOWN、caps全保；新票額度須另封。本次native／部署／真Claude／整鏈接受均為0。**
## END triad/bootstrap-normal-source-review/report.md


## BEGIN bootstrap-normal-corrective-audit.md
bytes=20441 sha256=c4658a1d44300f83f213f6e008b947478005c323a4b65489512be5c4aa711d2f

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

## END bootstrap-normal-corrective-audit.md


## BEGIN cloud/desktop-bootstrap-normal-corrective/candidate.json
bytes=4192 sha256=5a3ec0e802619ad67c8e3803a64f91df5e98cb835d0848d1ecfc7c5cfc9e3440

{
  "at_utc": "2026-10-26T16:13:19.703180+00:00",
  "task_id": "task_e_6adf7a1fd9188323a29fb2b95e547abc",
  "seed": "d87da9f4caf8d44774f427acf1a89034aa935736",
  "tree": "d1d157c0f820d153473aac126915a0f14d424211",
  "files": [
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/commands.md",
      "bytes": 499,
      "sha256": "6bae57ad83628cc4856c2d88d1e3d5d76630b29c5549c2b200ef67de2e336083",
      "mode": "100644"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/delta-84-to-final.patch",
      "bytes": 63010,
      "sha256": "18a66068c83d890a1b219ec9ac30a4660f9226d51ca3e3e03b4440acaac6f1f1",
      "mode": "100644"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/dev-01/stream.log",
      "bytes": 1628,
      "sha256": "734cc89e94b3d65f8fadce24723fefcba196c73eed9efb3ab64d7bffa29989fd",
      "mode": "100644"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/dev-02/stream.log",
      "bytes": 706,
      "sha256": "bbd07441130a12ea2ea592e9e37098ccb51a35420fb348a3b0c418c93cfba4c6",
      "mode": "100644"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/dev-03/stream.log",
      "bytes": 1194,
      "sha256": "863bb0f6e04d2206692527eb4e38b9f2d2374187bb579eb5a80b2c1fed527e91",
      "mode": "100644"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/dev-04/stream.log",
      "bytes": 2492,
      "sha256": "b5438616cf5ae00d1a0647dd9d42f26522dde4e6a5be09defe9d1883d8a9539e",
      "mode": "100644"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/final-focused.log",
      "bytes": 77531,
      "sha256": "9824236aa19fedd268da1b127c5ec0643767997a0549c494bce7e31b2275ea1c",
      "mode": "100644"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/final-source-after.sha256",
      "bytes": 2006,
      "sha256": "9fbdbb8ec79d40823ec8b18f39276c37083c6ad44890ad2b5bd4d91f32d7431a",
      "mode": "100644"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/final-source-before.sha256",
      "bytes": 2006,
      "sha256": "9fbdbb8ec79d40823ec8b18f39276c37083c6ad44890ad2b5bd4d91f32d7431a",
      "mode": "100644"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-bootstrap-normal-corrective/final.md",
      "bytes": 722,
      "sha256": "bacfe0f4bc0ca1d2ae45070fa0af373f996c89487e1defcd852988d0b5795c8c",
      "mode": "100644"
    },
    {
      "path": "podcast/tools/lib/podcast-native-bootstrap-normal.test.mjs",
      "bytes": 2902,
      "sha256": "f45e89e927f07b3bd816ca34572260da3897589a5044c85481bc7724abbf544f",
      "mode": "100644"
    },
    {
      "path": "podcast/tools/lib/podcast-native-phases.mjs",
      "bytes": 19153,
      "sha256": "d3b3da7251f096587b50bc3709fa6b379ca7edcdfbd8c203c25999f4a4b1f62e",
      "mode": "100644"
    },
    {
      "path": "podcast/tools/lib/podcast-native-writer.mjs",
      "bytes": 24888,
      "sha256": "c1b87c85c937d21918c7150635af5e4f63f9b99392ff9ee5ad5855df9099e803",
      "mode": "100644"
    },
    {
      "path": "podcast/tools/lib/podcast-native-writer.test.mjs",
      "bytes": 4327,
      "sha256": "fe3f6576295fc192b606731e2f5cc06195c7f9b08cd0ac1aafb9bb510cad36c9",
      "mode": "100644"
    },
    {
      "path": "podcast/tools/testlib/native-bootstrap-provider.mjs",
      "bytes": 824,
      "sha256": "e3765bc060b0fec4d17857f1c85aa237ccc403b8d37754b6df4c242d187629f8",
      "mode": "100644"
    }
  ],
  "source_accepted": false,
  "main_or_existing_worktree_applied": false
}

## END cloud/desktop-bootstrap-normal-corrective/candidate.json


## BEGIN prior focused final.md
bytes=722 sha256=bacfe0f4bc0ca1d2ae45070fa0af373f996c89487e1defcd852988d0b5795c8c

# Desktop bootstrap normal corrective — Cloud result

Status: **FINAL_REJECTED_SAFE**.

The mandated first development run reached the production chain and failed before the v2 packet existed. Development 2 produced the self-contained phase-0 packet; development 3 preserved the focused writer/phase suites. Development 4 exposed a Node permission allowlist invocation defect. After the source freeze, the single mandated final run stopped acceptance with 227/228 passing and the same permission-write denial. Per the sealed stop rule, no source was changed after that final RED. This candidate is not a complete normal bootstrap, does not establish phase-1/lineage/completion, and is not suitable for product adoption.

## END prior focused final.md


## BEGIN prior focused commands.md
bytes=499 sha256=6bae57ad83628cc4856c2d88d1e3d5d76630b29c5549c2b200ef67de2e336083

# Commands

1. `node --test --test-concurrency=1 podcast/tools/lib/podcast-native-bootstrap-normal.test.mjs` — RED (production `phase_ref` defect).
2. Same command — PASS after phase-0 v2 repair.
3. `node --test --test-concurrency=1 podcast/tools/lib/podcast-native-phases.test.mjs podcast/tools/lib/podcast-native-writer.test.mjs` — PASS, 4/4.
4. New normal test — RED at fixture provider write permission.
5. Mandated nine-file final command — RED, 227/228; no source changes afterward.

## END prior focused commands.md


## BEGIN prior final-focused.log complete gzip/base64
bytes=26023 sha256=22896074e28e765048b4f9b7146b55128419ec5b90170d5f8f0d329feed8a107

{
  "encoding": "gzip+base64",
  "raw_bytes": 77531,
  "raw_sha256": "9824236aa19fedd268da1b127c5ec0643767997a0549c494bce7e31b2275ea1c",
  "packed_bytes": 19319,
  "packed_sha256": "9fbb059254bde44dc2184f64e6128a83c78fd85cf347d0daf4e9b045d398e9e5",
  "data": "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"
}
## END prior final-focused.log complete gzip/base64

# K：writer kernel

依 `triad/foundation-kernel-source-review/report.md`：舊source/normal REJECT；K→R ADOPT_WITH_MODIFICATIONS。新票**4dev＋final1＋原Pi1**，舊6attempts/5footer/RED不洗。你不是唯一作業者，不覆他人、不啟模型/Cloud/子作者；Root/Pi裁本票、Root封seed才施工。

## Seed／owner／依賴

base=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；無W/P/author import。**舊W/P不入執行tree**，不帶A route/web future；不需portable author-test hunk。

Root附本票/Pi report/`foundation-source-audit.md`/20帳/舊final aggregate；完整reference bundle取tree`90304b38036aa552fcc3252b88d3d63adbe401d9`的W(27103B)/P(19461B)/JSON(1662B)，txt或archive保全bytes/SHA。**不import/執行、不整檔抄入**；實際seed commit/tree及全部input SHA入manifest，缺件停報。

只新建`podcast/tools/lib/podcast-native-{writer,json}.mjs`、json.test及`podcast-native-writer-kernel.test.mjs`；fixture/child限`testlib/native-writer-kernel-{fixture,worker}.mjs`。**無P/phase**。其他84產品、日期/role/route、web/lineage/A/r0-r1、registry/已錄/已發、workflow/lockfile/外部checkout唯讀；不安裝/網路/模型/正式write。

Root封capture controller/argv入manifest；proof Q=`podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-writer-kernel/`。不改controller/加輪/重跑final。

## 四入口

- `withNativeWriterMutex({podcastDir},action)` async→`action(permit)`；原`data/author-jobs/worker.lock`同inode fd-only flock、close不unlink。驗physical root/NOFOLLOW/fd，unsupported平台typed拒。
- `requestNativeWriter({podcastDir,request,permit?})` async。request/v1恰`schema,request_id,episode,air_date,slot_type,mode`；episode正整數、slot=wed/fri、mode=normal/future-prepare。writer-ref/v1恰`schema,owner_id,request_id,request_sha256,authority_binding_id,subject_id`，沿84原subject/authority計算，不新authority。
- `readNativeWriter({podcastDir,writerRef,permit?})` **sync零寫入**，讀own PREPARING/CANCELLED history，不依ambient active。回恰`status,writer_ref,request,state,sequence,request_ref,event_ref,record_ref,observed_at`，status=`WRITER_READ`。metadata ref恰`path,bytes,sha256`、absolute regular/正整數bytes/64hex；輸入/輸出owned/deep-frozen。
- `cancelNativeWriter({podcastDir,writerRef,cancel,permit?})` async；cancel/v1恰`schema,reason`，非空reason≤500字元。只own PREPARING→CANCELLED；exact重送NOOP，different cancel衝突。

另export `NativeWriterError`；四入口先owned/freeze輸入。**無packet/grant/start/phase/handle/consumer/complete exports**，無effect/checker/actor/clock/authority override；R再接。

permit是私有WeakMap，綁root/process/fd/dev/ino/generation/lifetime；有必驗真/nested不重入，無才取鎖；finally失效，偽/expired/cross-root零效果。sync read不回Promise；mutex不授writer。

## Admission／history順序（Pi封定）

1. 安全shape/id後，持鎖辨**intent/owner/history**；同id不同request→CONFLICT，old/partial→UNKNOWN。exact active/history request/cancel NOOP不重admission/不續權；foreign→WRITER_BUSY，不能換集便遺失history。
2. 只有新reservation fresh驗84 authority/contract、active E/date/slot/status、recording與author/inbox transaction；normal=真Taipei今日，future>今日，observed≠air_date。不收now/checker，失敗零journal寫入（mutex另列）。
3. **own PREPARING cancel可跨日/錄後收尾**，不重admission；foreign/UNKNOWN不可cancel，舊NOOP不動新active。

request=`WRITER_RESERVED/WRITER_REUSED`＋writer_ref/state/observed_at；foreign=`WRITER_BUSY,model_counter:0`；cancel=`WRITER_CANCELLED/WRITER_REUSED`。NOOP bytes/time不變。typed error保`.code/.critical/cause`，`NATIVE_WRITER_`前綴REQUEST_INVALID/REQUEST_CONFLICT/REF_INVALID/CANCEL_CONFLICT/MUTEX_PERMIT_INVALID/OWNERSHIP_UNKNOWN；mutex busy=`AUTHOR_WORKER_BUSY`。

## 同一journal的durable契約

同A的`native-writer/`、**同一journal/namespace**。disk=`podcast-native-writer-{intent,record,event,active}/v3`；舊v1/v2/partial保UNKNOWN，不migration/清鎖/PID-age回收。只PREPARING/CANCELLED。

- intent恰`schema,operation,writer_ref,request,observed_at,previous_record_ref,cancel`。reserve的operation=`reserve`、previous_record_ref/cancel均null；取消operation=`cancel`、previous_record_ref綁不可變PREPARING完整ref、cancel綁該次closed cancel。O_EXCL/file+dir fsync/readback後才request→event→record→active，取消亦先intent再terminal。active durable或exact取消收尾後才清自己intent＋dir fsync；partial全域HOLD/不換id重買，只憑完整已驗before/after續。
- request原bytes；event恰`schema,owner_id,request_sha256,sequence,previous_ref,state,observed_at,transition`。PREPARING seq1/prev=null，transition=`{request_ref}`；CANCELLED seq2，transition=`{cancel,previous_record_ref}`。
- record恰`schema,request_ref,writer_ref,state,sequence,event_ref,cancel,observed_at`，PREPARING cancel=null；active恰`schema,owner_id,request_id,record_ref`。request/event/record按seq不可變（K每owner最多2record），不覆掉previous_record_ref指的bytes、不另mutable head。history核自己完整兩態，不能只跟active。全層keys/types/owner/authority/subject/hash/sequence/前鏈/轉移都核。
- 新檔O_EXCL、**file+dir fsync/readback**；祖先fd/NOFOLLOW/fstat同inode前後核，SHA/parse同Buffer。JSON拒壞UTF8/BOM/escaped/nested duplicate/unknown/type/nonfinite，合法pretty/key order等價。
- terminal event/record durable讀回後，compare **own pointer/previous_record_ref**→unlink active→dir fsync/readback；不用active-only loader。terminal已成未釋，exact retry可收尾；foreign pointer不unlink。read不修復，保unknown/cause。

## 原kernel只取機械部分

可衍生84 `consumeResumeAuthority`的O_EXCL/fsync，不能套業務grant；Friday blob`118bf45536d42efa4092f243859f9b5334d5a0fb`的original/parse，不改Friday；`acquireGuard/releaseGuard`只取own token/NOOP，不代global permit。非完整drop-in，不另journal。

## 驗證

先實作最小K，第1dev跑完整K正例，不以missing module/typeof造RED。用84 `genuineEpisode(...,{stopAt:'raw'})`，private parent本地git/origin/原provision，無P0/study/model；只清自己。`kernelCheckpoint(t)`factory不自註冊test，R由真request接。

跨process：A request→PREPARING後退出，B read/request NOOP→cancel/history，C新owner成功後舊read/request/cancel NOOP不動C。另兩OS**同時存活**：holder持fd時caller BUSY/零journal效果，退出才進；nested/偽/expired/cross-root permit全留原件。

真child SIGKILL/barrier覆intent/request/event/record/active及terminal/unlink/fsync：partial UNKNOWN/零重買、terminal已成未釋可exact收尾/foreign不動；跨日NOOP、新admission日期/registry/recording/transaction drift、alias/壞chain/ref/JSON與合法key重排全核。

各test process明記synthetic Date，parent mock不冒繼承；可用real-time future跨process。真UTC/Node/argv/PID/exit分列，不改宿主鐘/產品now。

每輪沿Root manifest固定capture argv/label。首dev：

全部六新檔先完成才進第一dev。所有suite/compile/filter都必走Root capture，禁止直接執行下列Node命令；它們只是manifest內固定payload。capture是`cloud-workorders/desktop-writer-kernel.capture.json`（不是input-manifest），SHA `96cced133dd93d841b27773f6b0e11050c2b14909776bb2576b718e2449f4205`；Root controller SHA `5d21e60b614e0396d514d2f1fde98f4ca8182f1154d2de976a5cc3d8a7e02dc8`。以`python3 podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture.py --manifest podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-writer-kernel.capture.json --manifest-sha256 96cced133dd93d841b27773f6b0e11050c2b14909776bb2576b718e2449f4205 --stage dev --timeout-seconds 900`，final只改stage為final，不另手跑Node。node --version是版本metadata，要記本Cloud真輸出；node --check是dev驗證，不得另跑。

```bash
node --test --test-concurrency=1 podcast/tools/lib/podcast-native-writer-kernel.test.mjs
```

其餘最多3 dev；node --check/JSON獨跑也算dev，不藏輪。freeze後final **只一次**：

```bash
node --test --test-concurrency=1 podcast/tools/lib/podcast-native-writer-kernel.test.mjs podcast/tools/lib/podcast-native-json.test.mjs podcast/tools/lib/author-resume-authority.test.mjs podcast/tools/cowork-session-guard.test.mjs
```

capture-to-footer保full stdout/stderr、before/import/after SHA與UTC/PID/argv/exit；非零仍等footer，不首RED殺suite。timeout=INCOMPLETE；final後0改版/重跑。teardown前fullbytes/inventory驗回，Q/raw精確exclude＋gzip/base64可還原archive，不只聲明。

Done=四入口真正常/故障、完整final、Pi/Root窄接受及schema/API/factory；**只K**。缺raw/超額/假permit/foreign受損即拒；rollback只不採、原件不動；接受/交owner才R。

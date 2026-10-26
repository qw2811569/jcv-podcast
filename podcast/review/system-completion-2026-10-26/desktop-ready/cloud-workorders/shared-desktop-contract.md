# Desktop integration：A→B 共用契約 v1（Root 覆核後凍結）

新跨 owner 整合，基底 accepted84=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。M/X 舊候選唯讀、不採用、不重置舊 cap。A 先交完整 public 正例與 API；B seed 必須是84＋Root窄採A的exact delta。本文是施工契約，不宣稱現有 API 已存在。

## 身分與時間

- `podcastDir` 必須 caller 原輸入就是 physical ABS `R/podcast`，不得先resolve相對路徑放行；同原 repo identity。沿原 `resolveLineageAuthority` 的固定 A／binding，不接受 authorityRoot override、不provision。缺／partial binding只WAITING且零writer。
- 任何新增 public API 無 `now`、actor/checker/authority callback override；`observed_at` 每次取真UTC；`air_date` 永遠來自同一原registry entry，兩者分列。`normal` 完整保原同日／Wed-Fri／各consumer原時窗。
- `future-prepare` 只容原active、planned/in_production、Wed/Fri、air_date>台北today的下一合法slot；不補registry、不改日期、不碰已錄。核既有producer inputs實際as-of，不假稱air_date已收盤。缺原件即具名WAITING。
- future只允準備／凍結／隔離packet／raw3候選及同lineage讀回；禁止當日inbox採用、canonical、Notion、錄前final、正式通知／發布。到真當日必須重新走normal gates；future不能只改mode字串變normal，r0/r1仍同一subject額度。

## Closed schemas（每層拒unknown/duplicate/nested wrongtype）

`request`恰：`{schema:'podcast-native-writer-request/v1',request_id,episode,air_date,slot_type,mode}`。request_id沿原`/^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u`；episode為ep正整數；slot_type為wed/fri；mode為normal/future-prepare；三身分對原active entry。request hash為穩定key序canonical UTF8 JSON SHA256；合法key重排相等，parsed duplicate不接受。

`writer_ref`恰：`{schema:'podcast-native-writer-ref/v1',owner_id,request_id,request_sha256,authority_binding_id,subject_id}`。owner_id由P3安全隨機產生64hex，非caller指定／非人類確認token；subject_id用原`normalSubject`，不把mode/session/request放額度鍵。其他hash皆64小寫hex；不能接受列入相同欄位的假object充private handle。

`file_ref`恰：`{path,bytes,sha256}`，path必在原固定authority或已驗隔離packet root之內，由程式依role推導、不是caller任意path；bytes為正安全整數。`packet_ref`恰：`{packet_id,manifest_ref}`，packet_id沿原helper真回值，manifest_ref為file_ref。`provider_ref`恰：`{kind:'claude-native',run_id}`，run_id為非空≤200字、不含URL/控制字元；只識別provider run、不授權owner或證明human。

`completion`恰：`{schema:'podcast-native-writer-completion/v1',provider_ref,packet_ref,revision,raw3_digest,context_digest,lineage_receipt_ref}`；revision只0/1，其餘由原readNormalLineage驗回同reservation/context/receipt/packet，而非相信caller。A先實作此驗回及正常completed terminal；B再讓原consumer產生受核receipt。`cancel`恰：`{schema:'podcast-native-writer-cancel/v1',reason}`；reason為非空≤500字，僅PREPARING/SOURCE_FROZEN/GRANTED且provider尚未開始才可取消；有started/unknown一律保BUSY，不以caller聲稱「已停」解鎖。

## 新 helper 的精確 exports

檔案`podcast/tools/lib/podcast-native-writer.mjs`：

1. `requestNativeWriter({podcastDir,request})` async：驗原active／mode／authority，真OS mutex內建立PREPARING；回`{status:'WRITER_RESERVED',writer_ref,state:'PREPARING',observed_at}`。同request全內容相同回`WRITER_REUSED`＋同ref／當前state；另一request或subject回`WRITER_BUSY`且零model。不同body同ID拒`NATIVE_WRITER_REQUEST_CONFLICT`。
2. `prepareNativeAuthorSource({podcastDir,writerRef,outputRoot})` async：只接受原P3生成ref、同active來源，走原producer準備/checker/freeze停點，釋自己的per-E guard後原packet export/read。成功回`{status:'SOURCE_PREPARED',writer_ref,packet_ref,mode,observed_at,air_date}`，durable state=SOURCE_FROZEN。outputRoot沿原repo外隔離規則。缺研究等回`WAITING_SOURCE/WAITING_RESEARCH/WAITING_WRITING_PREPARE/WAITING_AUTHORITY`，保owner，不做paid writer、不假補研究。
3. `grantNativeWriter({podcastDir,writerRef,packetRef})` async：重驗同SOURCE_FROZEN、全部packet bytes、freeze與來源；持久GRANTED後才回`{status:'WRITER_GRANTED',writer_ref,packet_ref,observed_at}`。相同重送`WRITER_REUSED`，異packet拒；不能從request直接grant。
4. `startNativeWriter({podcastDir,writerRef,packetRef,providerRef})` async：重驗GRANTED與packet後先落STARTED再回`{status:'WRITER_STARTED',writer_ref,observed_at}`，才可呼叫外部writer；同run重送`WRITER_REUSED`但不得再啟provider。另一run拒，沒有start receipt不得起稿。
5. `readNativeWriter({podcastDir,writerRef})` sync／純讀：驗ref、request、狀態與原件，回`{status:'WRITER_READ',writer_ref,state,request,packet_ref,provider_ref,observed_at,record_ref}`；未綁packet/provider明確null。active狀態不可讀/partial/foreign則typed拒，保原件。
6. `openNativeWriterHandle({podcastDir,writerRef,packetRef,purpose='writer'})` sync：purpose限writer/consumer。writer限GRANTED/STARTED；consumer可同owner的COMPLETED，但必驗原completion所釘lineage receipt，僅授原consumer效果、不授新provider起跑。exact來源回WeakMap私有handle；`consumeNativeWriterLeaf({handle,effect})` sync：每效果前fresh完整核ref/request/state/packet源bytes及purpose，禁止thenable。caller不能傳任意sourceEffect或偽handle當授權。這是內部有驗證的effect接縫，不代產品public正例。
7. `completeNativeWriter({podcastDir,writerRef,completion})` async：驗原STARTED/provider＋原lineage同packet完成receipt，先保COMPLETED終局及讀回才清active pointer；回`WRITER_COMPLETED`；exact重送`WRITER_REUSED`。不接受booleans或僅raw3 hash自證完成。
8. `cancelNativeWriter({podcastDir,writerRef,cancel})` async：只允上列未start狀態，durable CANCELLED讀回後清active；回`WRITER_CANCELLED`。STARTED／任何unknown拒`NATIVE_WRITER_OWNERSHIP_UNKNOWN`，保owner。
9. `withNativeWriterMutex({podcastDir},action)` async：供原local author與以上mutation共用；保原`data/author-jobs/worker.lock` inode，NOFOLLOW/fstat，Linux flock、原支援平台lockf；busy回`{status:'AUTHOR_WORKER_BUSY'}`，action不執行；finally只close不unlink。它不替caller驗grant。不得持長production tick lock等待雲端。

所有驗證錯誤為`NativeWriterError{name,code,critical:true,cause}`，保原cause；原來源critical原identity可直接上拋，不包普通業務status。cleanup不得蓋primary。API字串code以`NATIVE_WRITER_`前綴精確具名；上述WAITING/BUSY為合法狀態，不吞真正critical。

## 持久狀態與互斥

同一原A下`native-writer/{active.json,requests/<request_id>/request.json,events/<owner_id>/<sequence>.json}`；不另authority。request及每event O_EXCL/write-once，active是受同OS mutex保護的exact pointer，驗record_ref／sequence，fstat與已驗bytes同快照消費。意外exit不回收，任何partial／指標無法重建都是UNKNOWN/BUSY，不能按PID/age偷owner。

`EMPTY→PREPARING→SOURCE_FROZEN→GRANTED→STARTED→COMPLETED`；未STARTED可`→CANCELLED`。只COMPLETED/CANCELLED讀回後釋active；歷史request/events永久保留。STARTED後crash不代表provider已死；同owner只能續原run／原packet，其他永BUSY直到真completion。原r0/r1 lineage不因完成／取消／換session重置。

避免trigger已持fd9又拿同flock：A將同一worker mutex集中到helper／所有public author入口；`podcast/tools/podcast-friday-author-trigger.sh`不再外層重複鎖，保同inode及runner退出語意。direct API、trigger、resume、native request互斥都須實證。native政策不能只依active文件讓local在COMPLETED後重買；已選native的subject仍沿同固定lineage。

## 跨票責任

A擁helper、author/policy/handoff/freeze/trigger；暫擁web source/test僅future inspect/export、packet mode/time/provenance最小hunks，不得碰raw3/cutover/consumer。B在A窄接受後擁web/inbox/delivery/tick，helper唯讀。A的真public正常接受終點是STARTED及未start取消／重送／互斥；complete保真驗證實作，其future raw3成功→COMPLETED整合正例由B完成，不在A假造lineage補件。future packet必保真mode／observed_at／air_date且原packet_id由完整core計算；legacy normal packet bytes／API結果不變。若循環imports出現，禁止top-level互呼或默默複製authority；作者先交明確bounded依賴調整供Root裁定，不能再派子作者。

本輪命令額度每票最多4個dev驗證命令；freeze後1個列明focused完整命令，禁止filter/skip/timeout加碼／失敗後改版重跑；原Pi覆核1次。Root保留追加三方裁定權，作者不能自重送／加模型／動其他票。每run完整argv、UTC、PID、executed source SHA、stdout/stderr/footer/exit；無raw不能叫PASS。source正常與provider真往返、當日final/通知各自分帳。

# Phase II → B exact ABI addendum v2

狀態：Root 已採原 Pi 七項修改；本文件與同名 JSON 是待 Root 封 pin 的精確 ABI，**不是 Source GO**。本次只改這兩份 metadata，產品、測試、原額度與負件均不變。JSON 的 closed keys、逐方法表與逐 operation refs 表是機器可讀契約；不得以文字摘要擴張權限。

原覆核：`triad/phase2-b-abi-plan-review/report.md`。原研究 body：commit `253d09f412787dada6f40c2c589a89b42096596b`，`run-podcast-inbox-job.mjs` blob `8675ee550c3d44bd424f2bc7440865b5d68391bb`：369–405、429–503、504–509；critical catch 為 488–491、471–475、532–533。K/P0 必須真接受並停 owner 才交產品；現有未接受候選不能代證。

## Owner、單向接線與 allowlist

一個後續 Phase II+B 產品 owner 串行持有 W/P/Web/Inbox 機械接線；本輪不接手。P 只編排；Q 保持純完整 research packet validator；W 唯一 own authority/global intent/研究 adoption/寫作準備/raw3/完成。

新增私有檔恰二個：`lib/podcast-research-transaction.mjs`（T）抽出原研究 transaction 真 body，legacy/native 都實用；`lib/podcast-native-lineage-validation.mjs`（L）抽同一原純 lineage/derive/merge body。L 無 IO/clock/W/P/Inbox imports，Inbox 以原公開出口轉出 merge。不得複製第二套 checker/transaction 或回呼 public reader 形成 W→Inbox→W。

有限 runtime 邊為 W→T 或 Web→`openNativeDomainMechanics`；open 只查 W 私有 WeakMap，不呼 P/Inbox/domain/public reader，不在 import-time 呼叫。T legacy adapter 在 legacy lexical closure 保留原 DI/舊流程；native 不接 caller callback/target/checker/approved。Q 不新增 IO。Web 恰一個新 checked internal export：`runWebNativeDomain({domainHandle})`，只處理 prepare-writing/stage-writing-raw3；取代前案只涵 raw 的內部名稱。

W allowlist **15**：既有 Error+9 ops 保原，再加 `adoptNativeResearchReturn`、`prepareNativeWritingPacket`、`stageNativeWritingRaw3`、`completeNativeWriter`、`openNativeDomainMechanics`。P allowlist **5**：`NativePhaseError`、`prepareNativePhasePacket`、`readNativePhasePacket`、`stageNativeResearchReturn`、`readNativePhaseState`。Root 另封 allowlist JSON 與唯一 exports assertion 新版本；產品 owner 不能改 frozen tests/expected，也不能同時保留舊 closed10 永鎖新能力。

## W/P public domain ABI

所有 options 都是 exact plain object，不收 permit/handle/callback/targets/approved/clock。返回 status 只准 JSON 所列值；所有 refs 必須真落地後完整讀回。

|W operation|closed options|成功 closed output|
|---|---|---|
|adoptNativeResearchReturn|podcastDir,writerRef,researchReturn,outputRoot|status,writer_ref,phase_ref,research_receipt_ref,observed_at|
|prepareNativeWritingPacket|podcastDir,writerRef,outputRoot|status,writer_ref,phase_ref,packet_ref,observed_at,air_date|
|stageNativeWritingRaw3|podcastDir,writerRef,packetRef,raw3,parentDigest,requestId,outputRoot|status,writer_ref,packet_ref,revision,raw3_digest,context_digest,lineage_receipt_ref,observed_at|
|completeNativeWriter|podcastDir,writerRef,completion|status,writer_ref,completion_receipt_ref,observed_at|

P research prepare/read 保 Phase I；writing prepare 直接呼 W，不先持外層 P mutex；research stage 只委派 W adopt；writing reader 使用私有 validated history snapshot、原 `readWebNormalPacket` 與 L，無 domain mutation。

`readNativePhaseState` 固定 **12**：status,writer_ref,state,phase,phase_ref,packet_ref,grant_packet_ref,provider_ref,research_receipt_ref,lineage_receipt_ref,completion_receipt_ref,observed_at。v3 phase 及所有 phase/ref 缺值顯式 null；v4 原 refs/phase 保真，新增三 receipts null；v5 用真 refs。**不改 W v3 9-key / v4 14-key frames**。

## Fixed mechanics：逐步可消耗，不是 live handle 任意權限

`openNativeDomainMechanics({domainHandle})` 為 internal-only export。W 在 own mutex/live permit/同一 durable global intent 後私有 mint；WeakMap 綁 PID、physical root、writer、operation、permit generation、input snapshots。open 可純查回同一 frozen object，不能推進 state。

每方法核 exact options、私有 state/cursor、not-in-flight、同 intent/history/source identities；每一真 leaf 的 fresh check→effect 在同一私有 primitive，同 fd/parent identity，不能只在外層函式核一次。await 前置 in-flight，await 後及每下一 leaf 重核；重入、跳步、重複 cursor、saved method 過期、跨 permit/root/PID/operation 全在 effect 前拒。public exact NOOP 走完整只讀重核，**不建立 mechanics/intent**。

下表無 options 為 `{}`；返回均 exact keys，值及每步 effect 以 JSON `fixed_mechanics_contract.method_tables` 封定。name/index/role 只能下一個原 body 衍生 cursor，絕非任意路徑、buffer、revision 或 action；沒有 generic commit/rollback/release。

### adopt-research

|method|options|returns|前置 → 成功後|
|---|---|---|---|
|preflightResearch|{}|status|R_INTENT_HELD → R_PREFLIGHT_VALID|
|captureResearchInput|{}|received_ref,files|R_PREFLIGHT_VALID → R_CAPTURED|
|acquireResearchGuard|{}|status|R_CAPTURED → R_GUARD_HELD|
|copyResearchBefore|name|name,before_ref|R_GUARD_HELD or next fixed member cursor → R_BEFORE_COMPLETE after all members|
|writeResearchMarker|{}|marker_ref|R_BEFORE_COMPLETE → R_MARKER_HELD|
|adoptResearchMember|name|name,after_ref|R_MARKER_HELD or next fixed member cursor → R_TARGETS_COMPLETE after all members|
|checkResearchAfter|{}|checker_ref|R_TARGETS_COMPLETE → R_POSTCHECK_VALID|
|sealResearchTransaction|{}|transaction_ref,checker_ref,files|R_POSTCHECK_VALID → R_TRANSACTION_COMPLETE|
|restoreOwnResearchBefore|{}|status|R_OWN_ROLLBACK_ELIGIBLE only → R_ROLLED_BACK_HOLD|
|finalizeAcceptedResearch|{}|status|R_W_ACCEPTED_VERIFIED only → R_FINISHED|

### prepare-writing

|method|options|returns|前置 → 成功後|
|---|---|---|---|
|checkAcceptedResearch|{}|research_receipt_ref|W_INTENT_HELD → W_RESEARCH_VALID|
|prepareWritingSources|{}|writing_brief_ref|W_RESEARCH_VALID → W_SOURCES_PREPARED|
|readWritingSource|{}|core,packet_id,members|W_SOURCES_PREPARED → W_EXPORT_SOURCE_HELD|
|ensureWritingPacketDirectory|directory_index|directory_index|W_EXPORT_SOURCE_HELD or next original directory plan cursor → same export plan cursor advanced|
|copyWritingPacketMember|member_index|member_index,file_ref,packet_path|next original export member after required dirs → same export plan cursor advanced|
|writeWritingPacketManifest|{}|packet_ref|all original member copies verified → W_MANIFEST_VERIFIED|
|readWritingPacket|{}|packet_ref|W_MANIFEST_VERIFIED → W_PACKET_VERIFIED|

### stage-writing-raw3

|method|options|returns|前置 → 成功後|
|---|---|---|---|
|readRawPacket|{}|packet_ref|B_INTENT_HELD → B_PACKET_VALID|
|readRawLineage|{}|revision,parent_digest,request_id|B_PACKET_VALID → B_LINEAGE_VALID|
|captureRawContext|{}|context_digest|B_LINEAGE_VALID → B_CONTEXT_READY|
|reserveRawRevision|{}|revision,reservation_ref|B_CONTEXT_READY → B_RESERVED|
|writeRawRevisionMember|member_role|member_role,file_ref|B_RESERVED or next fixed revision artifact cursor → B_REVISION_FILES_COMPLETE after final artifact|
|appendRawJournal|{}|journal_ref|B_REVISION_FILES_COMPLETE → B_JOURNAL_APPENDED|
|readCompletedRawRevision|{}|revision,raw3_digest,context_digest,lineage_receipt_ref|B_JOURNAL_APPENDED → B_REVISION_VERIFIED|

### complete-writing

|method|options|returns|前置 → 成功後|
|---|---|---|---|
|readCompletionLineage|{}|revision,lineage_receipt_ref|C_INTENT_HELD → C_LINEAGE_VALID|
|writeCompletionReceipt|{}|completion_receipt_ref|C_LINEAGE_VALID → C_RECEIPT_VERIFIED|
|readCompletionTerminal|{}|record_ref|C_W_RECORD_APPENDED only → C_TERMINAL_VERIFIED|

## 研究 guard、critical 與 recovery

正常序列：真只讀完整內容 preflight → global intent → immutable received/after → 原 per-E guard → 原 before copies → O_EXCL 原 marker → 固定 targets adoption → 原 `checkCoworkStaged:research`/full bytes → T transaction receipt → **W research receipt→event→record→完整核回** → own marker 清除 → own guard archive/release → original global intent retirement。guard/marker 跨最後 W 核回；任何 cleanup leaf 也先核 own identity。

T 的 `RESEARCH_TRANSACTION_COMPLETE` 只表示原 targets/postcheck 已完成，**不是 W accepted**，不得提前釋 guard。W 私有 coordinator 只有在研究 receipt/event/record/full verification 全完成時，才能把 cursor 推到 `R_W_ACCEPTED_VERIFIED`；caller boolean、T status 或 handle 尚 live 都不能代證。writing/raw 同樣在完整 event/record 核回後才退休 intent。complete 的 terminal event/record 位於 writeCompletionReceipt 與 readCompletionTerminal 之間，最後才移 own active pointer/intent。

研究 receipt `podcast-native-research-accepted/v2` 固定8；T `podcast-native-research-transaction-complete/v1` 固定10。新增 nested `podcast-native-research-postcheck/v1` 固定6：schema,checker,result,guard_snapshot_ref,marker_snapshot_ref,observed_at；result 是原完整 checker 真結果，兩 snapshot 是原 receipt 目錄內 immutable actual owner/marker copies，不引用會隨 release 消失的臨時路徑。研究 checker_ref 與 T postcheck_ref 都指此 wrapper。這使 crash cleanup 可比對 actual held guard 或 exact own archived guard，不收 caller token。

`SourceCritical`/既有 structured UNKNOWN 保原 error identity/cause，在原 catch 的任何 rollback、status/stage/marker 更新、release/archive、127 轉換與 success append **之前** poison handle 並原樣 throw。native 此路徑 finally 不釋 guard；只允 own fd/process 記憶體清理，次錯不遮主錯。legacy 原 DI/流程保留，但不得因 extraction 吞掉原 critical。

內容不合格於 **preintent** 回 business rejection：research `NATIVE_RESEARCH_REJECTED` exact5（status,writer_ref,phase_ref,observed_at,issues）；raw `NATIVE_WRITING_RAW3_REJECTED` exact5（status,writer_ref,packet_ref,observed_at,issues）。issues 是原 checker 非空 errors，無 critical:true/intent/guard/source effect。prepare 原 WAITING_SOURCE 保原。intent 後的新 drift 不倒退成 business。

唯一 rollback 為 `restoreOwnResearchBefore`：私有 coordinator 已分類非 Source failure、每個 target 都真證仍是 own before/after，才可進 `R_OWN_ROLLBACK_ELIGIBLE`，逐 leaf 條件還原；仍留 guard/marker/intent 為 HOLD。任何 foreign/critical 立即停。部分 intent UNKNOWN 不按 absence 重跑。完整 own after-state 的 cleanup-only recovery 只收尾，不 re-adopt/reappend/重產。

## P1 原 export body 與兩個 packet ID

P0 為原 research packet；grant_packet_ref 永久指 P0。P1 必須採原 `exportWebNormalPacket` 的 packet_id 與原 manifest bytes，經原 `readWebNormalPacket` 全 member/hash 核回；不包第二個 writing manifest 或新 digest ID。phase_ref.parent_phase_receipt_ref 指 accepted research receipt；legacy Web core 不偷加欄。

原 export body 抽成同一 unexported `exportWebNormalPacketBody`，public legacy 用 lexical legacy IO；native `runWebNativeDomain` 用 lexical checked IO。native directory leaf→ensureWritingPacketDirectory；原 source read/compare/copy/fsync/readback 每 underlying leaf→copyWritingPacketMember 的同 primitive 核；manifest→writeWritingPacketManifest；完整 reader→readWritingPacket。不是外包一個大函式就宣稱每 leaf 有 guard，也不開 caller IO/producer callbacks。

## v5 append-only disk 與逐 operation refs

不改 v3/v4 原件、不 rename/migrate、不補 null 欄。原 active pointer 保指首次 PREPARING record，terminal 才移 own pointer。v5 record16、read17、event8/transition10、intent15 的 exact keys 全列 JSON；只有原 `native-writer/intent.json`，無第二 journal/authority。

每 append sequence=previous+1；event.previous_ref 為真 prior event；record.previous_record_ref 與 transition.previous_record_ref 為真 prior record；request/writer 不變。intent refs 是操作前 snapshot，transition refs 與 record 是操作後真 refs，只有表列 delta 可變。v5 states 只 STARTED/COMPLETED；cancel 在 v5 全 null。

|operation|intent 必 null|append 後必 non-null|append 後必 null|
|---|---|---|---|
|adopt-research|research,lineage,completion receipt refs|P0 phase/current/grant、provider、new research|lineage,completion,cancel|
|prepare-writing|lineage,completion receipt refs|P1 phase/current、P0 grant、provider、same research|lineage,completion,cancel|
|stage-writing-raw3|completion；lineage 在 r0 null、r1 為真 r0 ref|P1 phase/current、P0 grant、provider、research、latest actual lineage|completion,cancel|
|complete-writing|completion receipt_ref,output_root|P1 phase/current、P0 grant、provider、research、latest lineage、new completion|cancel|

四 op 的 request/writer/previous、required material 皆非 null；前三 output_root 必非 null；完整 refs 表、materials closed keys、previous state 條件以 JSON `v5_disk.required_null_by_operation` 為準。研究 receipt8、completion input7/receipt6 是明版本，不能偷改已存在 receipt。

## 首次 pin、exact NOOP 與來源證據

Root 給的 outputRoot 首次由實際 immutable research received_ref 與原 P1 manifest_ref 固定，後續不可換 root/namespace；r0/r1 raw root 必等 P1 root。authority writer_ref.request_id 從頭不變。原 raw delivery `requestId` 另在每個實際 revision 首次 reservation 綁定：合法首個 r1 需原 r0 parent/同 writer/P1/剩餘 cap，使用獨立 delivery ID 避免原 inbox receipt collision；此後該 revision ID 不變，換 ID 不能製造新 revision/authority/intent namespace。

COMPLETED 只允 completion **exact revision+parent+reserving_request_id+raw3完整 bytes+context+lineage receipt+packet/provider/root** tuple NOOP；完成 r1 後，歷史 r0 即使 bytes 相等也不是 completed NOOP。所有 NOOP 只返回原 observed_at/refs，0producer/intent/journal/event/record/model/mechanics；缺件/漂移 UNKNOWN 或 conflict，不重建。

provider_ref 仍 closed kind/run_id，run_id 僅原應用 correlation，不能冒平台來源。W raw 不收 provider 作為來源證明；trusted mailbox 必獨立核 **原 same CSE `cse_018F8YnQM393vnvF5npzqFeN`＋真回件 event/seq/IDs＋phase/P0/P1/parent＋完整原 bytes/SHA** 才交 W。fixture 不是 native attestation。當前 read_file231 denied232；Root 原允附件 Bash hash 單次 prompt14398 尚待讀回，未改 permission/login/session/writer；大檔正常路徑仍需實證，不能因 metadata 能到就宣布完成。

## 凍結與交付邊界

Root/Pi 先核本 ABI、K/P0 真接受與 owner 交接，再獨立凍完整正常鏈 tests/allowlist。每 dev/final 跑同完整舊+新 closure，不削減正常門、不改原 caps/負件；source owner 不碰 frozen tests。此文件沒有執行授權，沒有把 101PASS、局部 Pi narrow adoption、平台 metadata 或 native controller probe 當完整 runtime 完成。

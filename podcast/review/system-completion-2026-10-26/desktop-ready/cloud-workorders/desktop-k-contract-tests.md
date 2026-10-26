# K independent conformance：tests only

Root／原Pi已裁 ADOPT_WITH_MODIFICATIONS（`triad/k-raw-conformance-source-review/report.md`），原Claude第五短審同意。**1 harness dev＋1 baseline final，同完整新closure**；不重跑舊37、不重置K原4dev/final RED。你不是唯一作者，不改他人／不開模型、Cloud或子作者。

## Input／owner

Root封乾淨84＋固定未接受before：只overlay `podcast/tools/lib/podcast-native-writer.mjs`（22361B／`79ed7d88766a5bbde0e3288a1ef7a911c004b5d9092dff3e97fb8f40927a67b5`）及JSON（2713B／`33f2029c4af69fe37d834053308f73a301cd401409ef391dd19f1218b6fef044`）。**禁止修改兩產品**。原六檔全在input bundle lossless reference；舊selftest/fixture不進execution tree。完整讀本票、`desktop-k-contract-tests-input-bundle.md`、`desktop-k-contract-tests-expected-cases.json`，核Root seed/tree與來源SHA，缺件停報，不猜API。

只新建四檔：`podcast/tools/lib/podcast-native-writer.contract.test.mjs`、`podcast-native-json.contract.test.mjs`；`podcast/tools/testlib/native-writer-contract-fixture.mjs`、`native-writer-contract-worker.mjs`。proof僅 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-k-contract-tests/`。0產品／workflow／package／authority provision產品／registry原件／外部checkout／排程／遠端write；只在自己隔離fixture用既有provision。不得import舊K測試、放寬expected、skip/todo救綠。

## 冷凍API／durable契約

只四入口＋`NativeWriterError`：mutex async `({podcastDir},action)`→action(private permit)；request async `({podcastDir,request,permit?})`；read **sync零寫入** `({podcastDir,writerRef,permit?})`；cancel async `({podcastDir,writerRef,cancel,permit?})`。JSON只 `parseNativeJson(bytes,{code?})`／`hasExactKeys(value,keys)`。不接P0/grant/start/phase/complete，不新增product clock/checker/effect callback。

- request/v1恰 schema/request_id/episode/air_date/slot_type/mode。**原ID `/^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u`**；episode正安全整數，wed/fri、normal/future-prepare。canonical request hash＝遞迴排序key的UTF8 JSON SHA；原subject不含request/mode/session。ref/v1恰 schema/owner_id/request_id/request_sha256/authority_binding_id/subject_id；hash64小寫hex。metadata恰path/bytes/sha256，正整數bytes、derived absolute regular path。
- response/state/error之keys/types依manifest。正常 RESERVED/REUSED／CANCELLED，另一owner BUSY且model_counter0；exact NOOP bytes/time不變。NativeWriterError含name/code/critical=true/cause；原critical identity可保留。無permit才取原worker.lock；有permit必驗WeakMap／root／PID／同kernel fd/dev/ino/generation/lifetime；nested不重鎖，失效/偽/跨root拒。fd close不unlink鎖。
- 同原A=`resolveLineageAuthority.root`下 `native-writer/`；Root固定**唯一global `intent.json`**，七欄 schema/operation/writer_ref/request/observed_at/previous_record_ref/cancel，disk v3。先持鎖辨intent/owner/history→新admission→global intent O_EXCL/file+dir fsync/readback→request/owner/event/record/active。bootstrap空dir可在admission後建；此邊界kill仍UNKNOWN、不可換id。非法admission零journal目錄/檔效果，mutex另列。
- PREPARING seq1；CANCELLED seq2。event/record/active與transition閉合欄位、前鏈及metadata逐層依manifest，核same owner/request/authority/subject/path/原bytes；舊v1/v2/partial保UNKNOWN。terminal durable讀回後才核exact own pointer/previous_record_ref→unlink/dir fsync；壞intent先驗、foreign pointer不動。read不修復。
- 新reservation fresh核原active/date/slot/status、recording／author／inbox lexists；normal真Taipei今日，future>今日。own history/取消NOOP不重admission，改日/錄後仍可exact收尾，不續權。observed_at與air_date分列。future不進inbox/canonical/Notion/通知。

## 先合法機制，再真public鏈

fixture直接用84 `genuineEpisode(...,{stopAt:'raw'})`＋本地Git/origin＋原provision；不造study／成功record／新authority。`kernelCheckpoint(t,{caseId})`不自註冊test，只從真child public request取得PREPARING與不可變refs，供後續R沿用。expected來自manifest的原契約／來源SHA與獨立literal／crypto／FS oracle，**不import候選validator計expected**；resume/Friday只機制參考，不冒已有K正常。

先G-FIXTURE-LEGAL、G-FS-BARRIER：合法producer/authority與IO barrier機制PASS，不呼假K。接第一正常case：A reserve退出→B read/同request NOOP/cancel/history→C new owner→A舊read/request/cancel NOOP，C bytes/inode不變；各程序argv/PID/退出原件齊。兩OS同活時同fd mutex BUSY、退出才進，不能以parent函式呼叫代證。

manifest固定全部required IDs：global intent先於效果、bootstrap及各durable前後SIGKILL／partial新id拒、terminal exact retry/壞intent/foreign、完整chain、日期/registry/recording/dangling marker、named-lock swap/alias/FIFO、private permit；JSON合法UTF8/key重排/escaped文字正例＋BOM/壞UTF8/nested/escaped duplicate/Unicode空白/nonfinite/proto own-key。每case獨立fixture；一項早斷不冒後段已測。

故障只test worker側包具名FS syscall，在真IO前後log/barrier，父程序按握手核PID/start/argv後SIGKILL及wait；不加產品fault flag／callback、不mock validator/authority/flock。每barrier依manifest，child未抵達須NOT_REACHED及最後真trace，不假boolean完成。FIFO/子程序都有有界timeout與自己的cleanup；不掃殺他人PID。時間case若需跨日，僅獨立worker明示synthetic Date；真UTC用未替換clock另記，非宿主鐘／產品now參數。

## Proof／兩次命令

Root封controllerV2、capture manifest SHA與**兩個literal argv**後才執行；本文不猜新controller flags。payload均為 `node --test --test-concurrency=1` **僅兩新contract suites**；dev_tests=final_tests，source_paths含四新檔、固定W/JSON及accepted literal closure／已知fixture資料pins。舊37不作entry；metadata `node --version`由Root recorder保真輸出，不當suite。

1. 完成四檔及全部cases後，只一次harness dev全跑。before的產品違約可RED；load/syntax/缺檔/fixture錯為HARNESS_ERROR，不能代產品RED。golden必PASS；框架錯停票交Root，不暗修後重跑。
2. freeze同一tests/expected SHA，只一次baseline final全跑；正常收至footer/exit，非零不早殺。每case PASS／EXPECTED_RED／NOT_REACHED／HARNESS_ERROR，各留實際斷點。產品作者日後只能改W/JSON，不能改此suite/fixture/expected；新修復證據全部required須PASS。

cases/index.json恰 `{schema:'podcast-conformance-case-index/v1',cases}`；case恰case_id/status/evidence；ref恰path/bytes/sha256，path相對cases根、不得index自身。每case至少一件非空原件＋非空inventory，可另保0B stream。父test序列化更新index，worker只產案例原件。**顯式try/finally在test return前保存**全bytes/refs、檔/目錄inode/mode/SHA、PID/argv/真UTC/exit/cleanup；原genuineEpisode的after會刪workspace，不能只註冊更晚after。未抵達也保fixture/最後trace與依賴原件。

Root seed預封精確raw exclude／stage allowlist／outbound diff上限與archive交付入口；exclude不影響已tracked，另核cached清單。禁止git add整proof樹。raw不入diff，完整archive payload、逐件inventory與SHA可真還原；只有metadata/caseproof0不Done，不刪舊595份原件。缺Root capture／交付設定停報，不自創transport／上限。

Done＝六檔reference／兩runtime pins、四新tests/expected SHA凍結、golden PASS、兩次完整原件／每case狀態／可還原archive、Root/Pi測試source接受。**before可RED，不等K接受**；框架錯／偽barrier／漏case/raw即拒。舊cap/負件保原，0採碼；rollback只不採tests。修復票由Root具名，不自動加輪。

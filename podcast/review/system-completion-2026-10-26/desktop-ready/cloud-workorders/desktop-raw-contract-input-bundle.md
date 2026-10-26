# Raw IO contract：凍結golden輸入包

配合`desktop-raw-contract-tests.md`。完整資料在`desktop-raw-contract-inputs/`，精確檔案／SHA在`desktop-raw-contract-input-manifest.json`；同名tar.gz可lossless回收，無產品或測試實作。Root封seed、before dependency_ref及capture V2 manifest才派工。本包只第一IO checkpoint，不升SOURCE/runtime。

`sources/`均是具名原件byteexact copy；原P/README/舊test只`.reference.txt`。舊test不進execution/import closure。`fixtures/`為14個JSON expected＋273B原snapshot；`expected-catalog.json`逐expected leaf列fixture SHA/pointer、source SHA/pointer或行號、evidence class。秘密slot皆synthetic，未讀或hash原auth。來源HTTP安全原件的舊body_sha只作保留歷史，絕不可拿它當新框架對秘密body的hash策略。

## 來源與正規化

- `raw-auth-shape-only.json`為Root本輪真keys/types：root有auth_mode/OPENAI_API_KEY/tokens/last_refresh，tokens內id_token/access_token/refresh_token/account_id。auth.synthetic.json的值全是明示無效synthetic字串，無真credential值／hash；原auth檔不入包。home/context/config/proxy規則從已驗client真loader定位，不能import壞候選parser當expected。
- installed tool descriptor是required/properties/annotations的**真公開projection**，另以公開_meta/fileParams metadata與descriptor SHA定位。inventory的`data→name→tools`外殼從已真跑client216–232行衍生，無full原wire。projection不杜撰缺失title/type/其他_meta值，fake只依已封欄位核本票精確args；不能宣稱原45tools全raw已保存。
- upload.file_uri保留原string宣告及矛盾description。只有descriptor `_meta['openai/fileParams']`明列file_uri的該工具，依真accepted_input回件容許closed provided object `{download_url,file_id}`；不可一般schema把合法object擋掉，不對其他欄位放寬。outer RPC `_meta`省略，不造授權。
- HTTP create/PUT/finalize success、Drive upload／metadata/fullb64為273B真安全回件形狀。URL的`<RAM_ONLY>`只換具名synthetic HTTPS slot；RPC id由真request id替換。file_id與download_url／GET/store綁同一件。不得回復私有URL、發真網路或拿expected bytes直接答fetch。
- retry/success/PDF/unknown-status來自official Files source與unit source，明標SOURCE_DERIVED，未在canary真跑。finalize success原回件**沒有file_id**，provided id沿create，不從假欄位造值。
- 本票按Root契約**upload固定octet-stream**；真native metadata是JSON，octet metadata分支為Root允許raw集合的衍生case，不能說另做過live octet probe。remote.mime_type取實際回件，兩個golden都走同流程，不依index/副檔名分支。保原metadata缺欄，不憑空填observed trashed=false；本票是IO形狀/bytes窄證。
- raw273源SHA=`1401755e988a56fb5c11f03f49af3e9561eecb3fd497af5cb2b2b3dc00dddcff`、尾0a；以actual PUT→provided URL本地GET→remote store→fetch完整b64讀回逐byte核。空preview不是原bytes，不比較。provided GET為provider下載資料，不是發明Files status GET。

## 固定case IDs／階段

`case-matrix.json`封2個golden及12個IO required ID：

```text
golden.wire273.json-metadata
golden.wire273.octet-metadata
io.auth.nested_tokens
io.auth.reject_root_tokens
io.context.home_and_route
io.inventory.descriptor_fileparams
io.metadata.fileId_and_url
io.finalize.retry_success
io.finalize.pdf
io.finalize.reject_unknown
io.remote.actual_mime
io.fetch.bytes273_preview_empty
io.constructor.initialize_failure_cleanup
io.constructor.inventory_failure_cleanup
```

Root V2所需required_cases是上述14個ID；golden_case_ids為前2。max_dev=1、require_all_cases_pass=false用於測試作者的before baseline，dev_tests=final_tests同一contract driver／full closure。harness dev跑同ID/reference shim正常與正確拒絕控制；baseline final先重核golden，再對固定before SUT跑完整同ID。可由Root proof path封定dev-1/final目標，不能新增trusted/success callback、隱藏filter或修改expected。Root/Pi未審framework前只保before結果，不當可採RED。

每個index case狀態僅PASS/EXPECTED_RED/NOT_REACHED/HARNESS_ERROR，case_id/status/evidence恰closed。正常合約assert違反才EXPECTED_RED，不能用assertRaises把已知壞Auth當PASS。syntax/load/缺fixture/錯source SHA/control失敗一律HARNESS_ERROR。auth卡住的files_upload/finalize/make_remote後段NOT_REACHED，不借root假token越關；meta/fetch/AppServer等能獨立以合法前置抵達者分別實測。每case evidence含target/adapter/前置供料方法/actual第一斷點/counters，至少一份非空真原件。index本身不能冒evidence。

private adapter簽名封在`adapter-contract.json`，不新增通用backend：load_config/_auth/AppServer/files_upload/meta/fetch/make_remote/verify_remote。原四public API保留。唯二產品facts seam為`_effective_context_home`／`_http_connection`；CLI bootstrap若用亦只注入這兩個事實，不改parent/live HOME/CODEX_HOME，不patch parser、_auth或IO成功結果。fakeCLI/本地HTTP為testlib自有fixture，不是新的產品入口。

## 原5tests如何保留需求

精確來源／line與對照在`old-five-coverage-map.json`：

| 原case | IO第一關 | 同IO第二checkpoint保留 |
|---|---|---|
| test01 schema/inspect | auth/context/descriptor | public inspect零auth/spawn/http、閉schema/CLI |
| test02 large roundtrip/noops/crosshost | 273B HTTP/RPC、fileId/finalize/MIME/fullbytes | 原1,752,560B/14,813,560B、binary/UTF8/subdir、send/receive雙NOOP、兩端不同home/path、已知ID reconcile |
| test03 MIME/sender config | actual兩MIME | closed mapping、pure sender shape，不讀sender filesystem、Docs/shortcut拒絕 |
| test04 UNKNOWN/roots | 不宣稱本關已測 | global intent、兩OS winner/crash/partial零重送、所有write roots、reconcile |
| test05 frame常數 | 不把常數當overflow | 真32MiB frame／overflow／峰值memory/cleanup |

舊root-token/file_id/缺status假expected與index0永遠JSON明示supersede；舊5PASS及負件不改，真正需求全保。後續產品作者只能SDK/README，不能改本票凍結tests/golden。兩checkpoint與整合尚未完成，不能把第一IO票稱全suite已測或正式可用。

## Capture V2／交件

Root `node-source-capture-v2.py`=21,301B，SHA `73c6155703cb592c1be8ffb2ba8ffe983f1857b36a4cf6652cc7d4ece623125a`；README SHA `6861745e082831c9bc245776dc5dbf8d254a0741c83352c8bfc95a2a709517c9`。其原件在sources/root，作者不改。source_paths必含**全**driver/helper/dataset/JSON/import/golden依賴；source_owner_paths只本票新owned files，snapshot_paths僅其中一部分；SDK/README與Root goldens以Root真dependency_ref凍結，0新owner取得。

Root另封精確exclude與explicit stage allowlist、outbound limit；不得stage raw snapshot/store/tmp（tracked另核）。完整cases/index與每case payload/協定/真PID/argv/UTC/cleanup在teardown前保，controller壓縮後逐SHA還原。無nonempty inventory、golden非PASS、HARNESS_ERROR、caseproof0都退件。單次harness dev或baseline final故障停票交Root，不自行多跑。交件後停改，本包不派Cloud、不執行reference或候選。

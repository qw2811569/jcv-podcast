# Raw IO：product-only corrective（待Root/Pi凍tests後派工）

狀態`PREPARED_NOT_DISPATCHABLE_UNTIL_TEST_FREEZE`，不授執行或增加額度。tester=`task_e_6adfb53f2d04832390d8593ebf3ed065`結果尚未接受，不先說tests已凍或golden/baseline已過。

## Root派工前必填與核定

| 封件 | 現況／Root待填 |
|---|---|
| tester harness／before baseline及Root/Pi裁定 | `PENDING_ROOT_TEST_REVIEW` |
| 凍結tests commit/tree與完整dependency_ref | `PENDING_ROOT_FROZEN_TEST_COMMIT_TREE_REF` |
| `.contract.test.py` bytes/SHA | `PENDING_ROOT_FROZEN_DRIVER_PIN` |
| reference／fixture兩helper bytes/SHA | `PENDING_ROOT_FROZEN_HELPER_PINS` |
| 全golden／dataset／JSON/import closure與SHA清單 | `PENDING_ROOT_FROZEN_INPUT_MANIFEST` |
| 本產品starting commit/tree／Cloud seed | `PENDING_ROOT_PRODUCT_SEED` |
| V2本票capture manifest/path/SHA與exclude/admission allowlist | `PENDING_ROOT_CAPTURE_MANIFEST` |

已知tester input=`230d7007515f6e730a42e037b713c77d2fe145a5`／dep=`f24db3bf6bd54452f2d3fca83250d0b7dda7204a`；**不是未交件的frozen test ref**。before及seed沿`cloud/desktop-raw-contract-tests/{before,input}-selection.json`；84只overlay未接受SDK/README，舊selfFake.test不進execution。

Root/Pi凍test前另必核：d722... pin只標tester的固定before，不得令修復後SDK一律HARNESS_ERROR。產品版身份由本票Root capture owner/source before-after pins決定；凍tests對相同語意仍可測新產品。可讀當輪Root sealed manifest的require_all_cases_pass／owned paths分辨baseline與product，**不得靠caller self-pass旗標跳過語意**。若tester hardcode永遠before或無合法product模式，歸test bug交Root具名修訂；產品作者不得越scope改helper、test或expected。

## Owner／不動的依賴

owner恰兩檔：`podcast/tools/podcast-apps-transport.py`（SDK）、`podcast/tools/podcast-apps-transport.README.md`。你不是唯一作者，不覆他人。只在Root封定seed改這兩檔，無新產品module／套件／provider平台／工具framework。

唯讀：contract.test.py、兩reference/fixture helper、Root inputspath的golden/expected/dataset/metadata、controller/bootstrap/capture manifest及其他依賴。不能另造可改expected/wrapper救綠。不得改舊.test.py、B/mailbox/K/CI/authority/registry/外checkout/受保Git refs；0真provider、模型/Cloud子票、OAuth/login/config修改、製稿/Notion/正式寫/排程。

before SDK SHA=`d722e6edc592cbc4f0f4d1ad8c641bfbb60a527f5910e851bb18cc91e8badb4d`／README SHA=`318ae49feacf5174a34357d89e09877e16aa631af4a245121faea5c0ddf9d78c`。原3dev＋final5PASS窄帳、REJECT/adoption0及較早UNKNOWN/RED保原；不洗source額度/缺件。

## 第一關：完整273B正常wire與正確清場

先讀凍結tests/golden來源與`desktop-raw-contract-tests.md`、`desktop-raw-contract-input-bundle.md`、原source audit。沿單條producer→consumer修**實碼**：

1. **auth/context。** 原file auth讀tokens.access_token/account_id及auth_mode，拒root-only假token；核真store/profile/base/proxy及effective home一致性。HTTP與SDK沿本端原namespace，不搬auth、不改HOME/home/CODEX_HOME；既有環境值如需傳child只保原值。唯一home fact seam=`_effective_context_home`，測試只讓它回own synthetic home，不patch parser／identity／auth回值。
2. **inventory／RPC。** 真ephemeral thread、data/server/tools descriptors/inputSchema/fileParams，不能在canonical文字搜名字。metadata參數fileId，核真URL；tool/call保真server/tool/ID/result，公開error有安全code/message。outer `_meta`不造授權。原四public API及具名adapter保持，不能換接口讓case不抵達。
3. **Files。** create→真server-returned HTTPS blob PUT→finalize。僅完整已知retry可在同次執行內按原≤8/250ms續；success才取download_url，provided file_id沿create，缺status/pending/processing/unknown不靠URL假成功。真pdf_c2pa_reservation=true傳原create body為pdf_c2pa_create_request；false用空body。保原0redirect/非已知retry不盲送，沒有捏造Files status GET。
4. **provided bytes／MIME／raw。** upload提供已驗closed `{download_url,file_id}`；僅upload descriptor的fileParams例外允此object，不能按string宣告拒合法object或任意放寬dict。upload固定octet-stream，remote.mime_type必取metadata實回的octet-stream或JSON，不依index/path/legacy app_mime預設。fetch用metadata真URL，完整b64 strict decode、file_size_bytes與273B source逐byte/SHA相等；空preview不比較。回件必由實際PUT store→provided URL下載→remote store供出，不拿expected常數冒I/O。
5. **constructor／primary。** version/Popen後initialize或inventory失敗也完整收own stdin/stdout/stderr、bounded EOF/TERM/KILL/wait/reap；只own child group，cleanup錯不遮primary，不留下daemon。所有錯誤在安全投影後保公開正文／原件；token/account/signed URL僅RAM，不寫原body或秘密hash，無法安全投影typed缺件。不得只丟APP_TOOL_ERROR或直接存raw HTTP error前4096字。

唯一HTTP seam=`_http_connection`只供凍tests導local server，native HTTPS URL原形不變；不加HTTP fixture URL兼容或新callback。fakeCLI/reference client是唯讀tests，不得供產品import。retry/PDF及octet MIME分支按來源標source-derived，不冒live canary已跑；本票不進真網路。

## API／完整14案

四public操作保`inspect_transport`、`send_files`、`receive_files`、`reconcile_send`原簽名／語意。窄IO adapter依凍`adapter-contract.json`：load_config、_auth、AppServer、files_upload、meta、fetch、make_remote、verify_remote；seams僅上述兩名，不增test-success、clock/checker/authority override。不能刪既有guard或弱化容量／UNKNOWN來過IO。

required/golden IDs取凍結case-matrix全14，不選子集：2個273B golden＋12個auth/context/descriptor/fileId/finalize/MIME/raw/constructor契約。

本票`require_all_cases_pass=true`：兩golden及12個IO case**全部PASS**，不能留EXPECTED_RED/NOT_REACHED當完成。先前baseline後段未抵達的案，要逐步修到真抵達；load/syntax/fixture/HARNESS_ERROR停票交Root，不把test bug當產品RED或自己改凍tests。所有assert仍驗原語意，不反轉例外成成功。

## Capture／上限／驗收終點

沿Root封定controller V2：SHA `73c6155703cb592c1be8ffb2ba8ffe983f1857b36a4cf6652cc7d4ece623125a`，engine=python-script、max_dev=4、final1；dev_tests=final_tests為同一完整contract driver/14cases及全code/test/JSON/import closure。source_owner_paths/snapshot_paths僅SDK/README，凍tests/golden/controller是精確dependency_ref的非owner依賴，不得改。命令由Root填好capture manifest/SHA後給，作者不可直跑suite/compile/filter/probe洗輪數。

收完整streams/footer/exit，不首RED kill。freeze後唯一final、前後pins相同；RED/timeout/執行UNKNOWN停，封後不改跑。不得換unit/journal/task洗cap；test bug交Root，新test版本不能沿舊SHA接受。

V2每case非空真payload/protocol/OS證據、index/schema與14 IDs閉合，teardown前保PUT/download/remote/fetch273B及PID/argv/UTC/cleanup；caseproof0不過。沿Root精確raw exclude／explicit stage allowlist／outbound limit，僅兩產品與小lossless archive/outcomes/seals，不add整raw/snapshot/store/tmp。Root機械解包核原bytes/SHA與readonly依賴無漂移後，續原Pi覆核。

Done最多`IO_CHECKPOINT_PASSED`：凍14全PASS、正常273B與正確失敗清場、有完整原件。**不是完整SOURCE/runtime或桌面可用。** 大檔/framing、同journal UNKNOWN／single-winner／crash、snapshot NOOP、已知ID reconcile、receive／全部protected roots與完整public API/CLI沿同一IO作第二checkpoint；兩段整合全綠與其後真native/雙端驗收仍待完成。README須寫清本輪證據與待驗，不隱去已知durable缺口。

交兩產品完整diff/commands/pins/proof後停改，不自派下一票/Pi/live。兩同方案corrective後重評是Root停損，非自動第二票或本人新hardcap。

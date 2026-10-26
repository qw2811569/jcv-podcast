# Desktop Raw：獨立契約tests／第一個IO checkpoint

Root封before tree/controller V2/seed後才派Cloud。本票只tests＋fixture，不修產品。before execution tree為乾淨84僅overlay未接受P=d722e6edc592cbc4f0f4d1ad8c641bfbb60a527f5910e851bb18cc91e8badb4d與318ae...README。舊2a000...selfFake.test只reference，不進execution/import tree；舊三dev＋final5PASS窄帳、REJECT/adoption0與UNKNOWN/RED保原，不跑舊.test.py。

必讀`desktop-raw-contract-input-bundle.md`與其manifest/expected-catalog。Root/Pi裁定是先273B真wire，再沿**同IO**完成大檔、UNKNOWN/reconcile/NOOP/receive第二checkpoint；兩段整合綠才可採runtime，本票不堆第二段矩陣。

## Owner與不變的產品邊界

owner只有`podcast/tools/podcast-apps-transport.contract.test.py`、`podcast/tools/testlib/podcast-apps-raw-contract-{reference,fixture}.py`三新檔。goldens/dataset留Root凍結inputspath，不複製成可改expected。proof只`desktop-ready/cloud-results/desktop-raw-contract-tests/`。你不是唯一作者，不覆K/CI；不得改原transport.py/.test.py/README、golden/controller/API/外checkout/refs，不開模型/Cloud/套件/真provider/auth/OAuth/設定/製稿/排程。

原四public API固定。為IO只封下列**具名窄adapter**（簽名見bundle）：load_config、_auth、AppServer、files_upload、meta、fetch、make_remote、verify_remote；不是新provider平台。candidate只作SUT，expected/reference不得import其validator/canonical/schema邏輯。reference shim限tests/stdlib/golden，產品不得import；後續產品作者僅SDK/README，不得改凍結tests/data。old5→新IO/後durable對照見bundle，不丟真需求。

## Golden來源與例外

每個expected leaf必有來源檔SHA＋JSON pointer／行號＋evidence class，缺來源是HARNESS_ERROR。auth只取`raw-auth-shape-only.json`真keys/types；秘密slot全synthetic，不讀或hash真auth。inventory是已真client的data/tools迭代形狀＋installed descriptors公開projection雙source pin；無full inventory原raw不得冒有。HTTP retry/success/PDF明標official source-derived，273B metadata/fullb64為native實回；不得將derived分支說成live跑過。

`file_uri` descriptor雖宣告string，**只有**已對應`_meta['openai/fileParams']`含file_uri的upload工具，依真canary可收closed `{download_url,file_id}` provided object；不得一般schema validator拒此合法object，不把例外放大到任意dict/工具。outer tool/call不加caller `_meta`、attestation或trusted旗標。meta參數是fileId；ephemeral必真true，inventory按data/真server/tools/inputSchema/fileParams，不字串搜尋。

upload MIME固定application/octet-stream；metadata可回actual `application/octet-stream`或`application/json`，remote必取實回type，不能按index0/副檔名預設。native JSON MIME與Root允許octet衍生分支分帳。preview可空，只完整b64 strict decode／file_size_bytes／273B原snapshot逐byte/SHA為準。

## 真local HTTP／stdio，0live auth

唯一private home fact seam=`_effective_context_home`指own synthetic home；不patch auth/config parser、identity結果或Auth回值，不動parent/live HOME/home/CODEX_HOME。測試內真parser讀synthetic nested tokens、store/profile/base/proxy，錯home/store/profile/base/proxy必留斷點。原假root-token shape應拒，不能兼放root token使壞候選越關。

HTTP只connection factory導localhost；request/returned upload_url/download_url均保HTTPS原形，不以http fixture URL放寬TLS。fakeCLI physical path/version固定、真stdio subprocess，storepath/port嵌程式或argv pin，不靠FAKE_APPS_STORE漏env。fakeSDK必拒錯args／file_id，provided object的file_id與server-returned download_url須同一ID。

bytes只能由實際HTTP PUT持久store取得。優先fakeSDK對provided download_url作**本地路由GET**讀PUT store並核same file_id，再upload存remote；此GET是provider下載provided bytes，不是捏造Files status GET。fetch只讀該remote完整bytes。不可直接回expected/snapshot常數，不能只在ID字串上假連線。保存request/response安全投影與HTTP/SDK/store事件，使producer→consumer可逐段驗。

## 同完整case集合，分清golden與before

cap僅**1 harness dev＋1 baseline final**，同一完整owned code/test/JSON/import closure，不filter/skip、不compile/probe藏輪數。Root V2封stage/target，不用caller success旗標；兩輪同entry/case IDs/expected，driver每輪先跑全部reference控制，再對具名SUT留結果；baseline SUT為固定before P，harness段只測reference。Root/Pi先核reference/framework PASS才採baseline RED；可先保存before結果，未核不當接受證據。

golden IDs：`golden.wire273.json-metadata`、`golden.wire273.octet-metadata`。required IDs與精確cases見case-matrix：

- auth nested／reject root-only／home與route guard；
- inventory descriptor/fileParams（含名字只在noise／缺tool的拒例）；
- fileId metadata＋真url；retry→success／PDF／unknown或missing status拒；
- actual兩MIME映射；完整273B且preview空；
- constructor initialize失敗及inventory失敗的own child/pipes bounded cleanup。

候選auth早拒只能記該契約錯誤，後段finalize/MIME為NOT_REACHED，不能宣稱已測到。可獨立進入meta/fetch/AppServer者各用真stdio及實際PUT供料測；不得patch _auth/files_upload/validator硬越關。每案列target、入口、前置golden、第一實際斷點與provider counters。

語意違約才EXPECTED_RED；load/syntax/缺檔/fixture/錯source pin/控制組失敗是HARNESS_ERROR，立即停，不算產品RED、不續baseline。baseline用正常assert期待正確行為，不能把壞產品的AuthInvalid當expected-pass反轉綠。NOT_REACHED保原因與實際錯誤，修產品後相同tests須逐案抵達並PASS。

## V2 proof／封版／交件

Root controller V2命令、SHA與before tree由Root另封，不沿用舊直跑命令。必產非空`cases/index.json`：schema=`podcast-conformance-case-index/v1`、cases array；每case恰case_id/status/evidence，status限PASS/EXPECTED_RED/NOT_REACHED/HARNESS_ERROR，evidence refs恰path/bytes/sha256。path相對cases目錄、不得index自身／abs／..；每case至少一個**非空真原件**，raw另有逐byte refs。case IDs不漏重，兩golden須PASS；只有造index/metadata、caseproof0即缺件。

teardown前保存完整273B source/PUT/download/remote/fetch bytes、safe HTTP/RPC/store logs、每case target/golden locator/斷點、真PID/PPID/startticks/argv/UTC/exit與bounded cleanup/OS wait原件。秘密URL/token/auth只RAM，不存原body或秘密hash；保安全投影、公開error正文，投影不成typed缺件。負件不刪，cleanup次錯不蓋primary。

Root先封raw snapshot精確exclude、顯式git stage allowlist及diff上限；tracked亦檢cached清單。只交三個新test/helpers、封dataset與小lossless proof archive/index/ledger，**不得stage raw snapshot/store/tmp或大binary**；解包核完整payload/SHA，原件不刪來湊小包。完整suite到footer/exit，timeout=INCOMPLETE。

harness dev失敗／HARNESS_ERROR停票交Root修訂，不能自行重跑換版本。framework通過後凍結tests/fixture bytes與SHA，唯一baseline final收完整streams/exit，之後停止改碼/測試。產品作者不得修改凍結tests/expected。Done是HARNESS_READY＋可採的before RED／NOT_REACHED清單，**不是產品接受**；Root再具名派產品修復，兩同方案corrective後重評是Root停損、非自動第二票或重置舊額度。

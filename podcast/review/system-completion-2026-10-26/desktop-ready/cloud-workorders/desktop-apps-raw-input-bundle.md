# Desktop Apps raw：自足輸入包（待Root/Pi封定）

主工單為`desktop-apps-raw.md`（≤8KB）。本檔補封exact schema、CLI與mandatory矩陣；`desktop-apps-raw-inputs/manifest.json`逐件封原件SHA，`desktop-apps-raw-inputs.tar.gz`為其lossless小包。先核manifest再完整讀本檔、主工單、下列current refs；不得把技術腳本直接當產品，也不要求Cloud重現登入/Drive。Root尚未封seed、未授本作者Cloud/模型；輸入包不構成派工。

`source/`保留desktop-ready相對層級，`reference-only/`為未接受三產品/原Cloud採證；均唯讀。只有新三產品可改。所有copy皆原bytes，不讀auth/config內容、不複製整工作樹。package seal另在`desktop-apps-raw-bundle-receipt.json`，不靠檔名認版本。

## Current與歷史原件的順序

1. Current raw權威：`source/codex-apps-readback/raw-preload-canary/root-byte-readback.json`＋`payload.snapshot.json`＋`readback-recovery-01/02-raw_fetch-01.safe-response.json`。273B，SHA `1401755e988a56fb5c11f03f49af3e9561eecb3fd497af5cb2b2b3dc00dddcff`，尾0a，完整b64 strict decode逐bytes相同；空`content`只preview。全部safe native JSON原件均入包，不能只引用SHA漏正文。
2. 原`live/`的create/PUT/finalize/upload/metadata真成功及裸ID fetch INVALID_ARGUMENT、兩個99 UNKNOWN，以及原upload isError缺正文負件均不改。本包不把UNKNOWN改綠；current是獨立離線byte核對。
3. `source/codex-apps-readback/{installed-schema-subset,drive-tool-schema-summary,raw-upload-tool-public-metadata}.json`是真0.161 schema與公開_meta keys；`source/apps-raw-upload-route.md`追direct RPC原樣forward，故需先Files preload。
4. `official-files-rust-v0.161.0.rs`與原`protocol-matrix.md`供HTTP exact契約。矩陣原先為PREPARED，且原bare-ID fetch與preview assert已有負件；以本工單真URL/完整b64規則為新規範，不改舊原件。`raw-preload-probe.py`是被Root審過的診斷，不是可整段採用的產品。
5. `source/triad/transport-source-review/report.md`三P1仍有效；`source/cloud-workorders/shared-desktop-contract.md`提供A closed refs；其跨owner產品方法由Root另線處理。
6. `reference-only/`保舊Apps三檔、public final、command ledger、原safe-native與recovery receipt。舊平台ERROR/diff_too_large；真正final RED已用1/1、remaining0；dev used/remaining皆UNKNOWN，不能換票算0。不得import或直接採舊unsafe body。

## Exact closed schemas

同主工單每層拒unknown/duplicate/type error，安全JSON integers≤2^53-1、非bool，hash為64小寫hex；不以str(value)把錯型轉合法。config、manifest、mapping的原bytes均由受核同fd讀/parse/hash後使用；CLI SHA核原bytes，不驗完再重開caller原path。config_id與raw_ref分帳。

config keys恰：

```text
{schema:'podcast-apps-transport-config/v2',codex_binary,codex_home,
 chatgpt_base_url,exchange_id,journal_root,snapshot_root,
 allowed_output_roots,protected_roots}
```

四個path與兩個roots array均為原輸入physical ABS，arrays非空、各item字串且拒alias；`chatgpt_base_url`與exchange按工單固定。binary executable/version；codex_home只記本端原effective namespace，SDK沿原環境，不改HOME/home/CODEX_HOME。全部checkout/runtime/credential保護根由Root可信inventory提供，fixture自行預建合法isolated/protected roots。credential內容與hash不得入config identity。

HTTP授權沿原local file auth entry（原effective codex_home/auth.json），只RAM讀既有ChatGPT access_token/account_id；核config.toml相關store/profile/base overrides及既有proxy，不支援的既有入口typed停，不做refresh/OAuth或改route。不得猜backend端點。NOOP與inspect在任何auth read/SDK spawn/HTTP前完成。

manifest固定`podcast-native-transport-manifest/v1`。context object恰packet_id/writer_ref（兩value各可null，不接受null context或字串ref）；packet_id非null為原helper非空control-free字串。writer_ref恰schema/owner_id/request_id/request_sha256/authority_binding_id/subject_id，schema=`podcast-native-writer-ref/v1`；owner_id/request_sha256為64hex，request_id匹配shared contract，binding/subject為原權威非空control-free identity，不能把它們當人類token或授writer權。files項path/bytes/sha256嚴按主工單；kind錯型先typed拒，不能在set membership前裸TypeError。

mapping exact：

```text
{schema:'podcast-apps-transport-mapping/v2',encoding:'raw-bytes/v1',
 manifest_id,manifest_json,manifest_ref,config_ref,manifest_remote,files,verified_at}
manifest_ref = {bytes,sha256}
config_ref = {config_id,raw_ref:{bytes,sha256},public:<完整closed config>}
remote = {index,remote_name,file_id,preload_file_id,encoding:'raw-bytes/v1',
           bytes,sha256,raw_ref:{bytes,sha256}}
files[i] = {path,bytes,sha256,remote}
```

manifest_json保原UTF8文字；encode回原bytes/SHA=manifest_id/manifest_ref。manifest_remote為index0，files[i].remote.index=i+1，無漏重、原files順序完全相同。各remote bytes/sha/raw_ref與對應本體一致。`remote_name = 'p3r-' + manifest_id + '-' + index四位十進位 + '-' + sha256`，file_id與preload_file_id為真native回值（非空control-free≤200字元），各自集合唯一，不能冒同名找到的另一ID。verified_at為首次完成真UTC ISO時間；NOOP保原值。

receiver完整驗sender config_ref schema/digest；同exchange/base/encoding，另以自身config_id/raw_ref記本端receipt、固定own journal。sender的根/credential path不變成receiver授寫範圍，也不需copy成同路徑。pretty config重送同config_id可NOOP，新raw_ref只記當次CLI observation，不覆首次mapping或要求raw bytes格式相同。任何identity實質變更不得重開未完成transfer。

send/receive成功狀態FILES_VERIFIED/FILES_RECEIVED與對應_NOOP；inspect=INPUTS_VALID；reconcile=RECONCILED（若完整仍不足回UNKNOWN）。proof_level固定LOCAL_TRANSPORT或CONFIGURED_APPS_READBACK_ONLY、identity_attested=false，不由CLI提升。provider權限、桌面製稿、正式採用各自另驗。

## Exact HTTP、RPC與CLI

HTTP端點與body沿official files.rs（包內原source）：create POST `<base>/files`，JSON `{file_name,file_size,use_case:'codex'}`、hosted context=None；Authorization/ChatGPT-Account-Id僅RAM，Content-Type application/json、User-Agent codex_cli_rs/0.161.0。PUT只server-returned upload_url；x-ms-blob-type BlockBlob、x-ms-client-request-id UUIDv4、Content-Length，絕不轉送auth。finalize POST `<base>/files/<native-id>/uploaded`為`{}`，只真pdf_c2pa_reservation=true才`{pdf_c2pa_create_request:<原create body>}`。全部0redirect；create/PUT不retry；finalize最多8個mutation POST，只完整known retry可250ms後續。finalize success真download_url/file_id組provided-file object；不猜_meta或Files URL。

App initialize capabilities experimentalApi=true/explicitGatewayOauth=true/requestAttestation=false；thread/start ephemeral=true、approvalPolicy=never、sandbox=read-only，真回ephemeral。inventory依nextCursor真分頁、有界頁數/循環偵測，核server/tool/fileParams；不能把max3頁盲當必完整，超界在mutation前typed停。tool call的server/tool均真inventory；原已驗server=codex_apps。metadata fields `id,name,mimeType,size,webViewLink,parents,trashed`，實回id/title/mime_type/size/parent_ids/url，依真shape核；不讀不存在的name/parents假拒合法件。Drive fetch必取該meta真url，0裸ID、0格式export、0跟signed download URL。response framing/pending/stderr/HTTP body bounds以合法最大raw b64計，超界有安全typed原件。

public CLI共同flags `--config --config-sha256 --receipt-root`；inspect/send/reconcile用`--manifest --manifest-sha256`；inspect/send加`--source-root`；receive用`--mapping --mapping-sha256 --output-root`。原path輸入必physical ABS，拒relative/abbrev/unknown/duplicate/missing flags；receipt-root exact own journal。inspect不mkdir。reconcile沒有source-root補傳入口。所有OS/provider例外轉TransportError安全code/critical/cause_code/remote_write_may_have_occurred/cleanup，不裸traceback/印stderr/secret。

## Mandatory正常與故障矩陣

- 真public API與CLI：pretty config＋合法六欄ref＋key重排＋原manifest本體；UTF8、binary（含BOM/NUL/尾換行）、至少三件，多個subdir，含1,752,560B及14,813,560B synthetic檔。store從實際HTTP PUT接到的bytes持久化；MCP upload用實際provided ref從此store取bytes、fetch從已存remote讀完整b64，不能從expected/snapshot硬回成功。send→完整mapping→receive每件逐bytes/SHA→雙次send/receive/reconcile NOOP，SDK spawn與HTTP counters均不增，unchanged verified_at。
- 真HTTP fixture以stdlib獨立子程序local server；test driver僅替換HTTP connection factory把本應官方host的連線導向fixture，不改產品schema/base、不patch preload/bytes/hash/journal/成功回傳。fixture auth為synthetic。MCP fake為真可執行檔、JSON-RPC subprocess，storepath嵌程式literal或argv pin；有限env不能令FAKE_APPS_STORE缺失。兩provider共用持久store/log；原packet的每wire bytes都由此讀回。
- 真另一OS process在最後source hash後置換inode/ancestor、改原same inode；實傳必仍snapshot或mutation0。兩獨立OS processes同transfer barrier爭flock，只有winner可create/PUT/upload，loser BUSY/UNKNOWN delta0；記startticks/PID/PPID/UTC/exit，不以thread mock冒process。
- 每個CREATE/PUT/finalize/UPLOAD階段注入SIGKILL/斷線/commit後回件遺失/延遲可見；同journal第二次send UNKNOWN且新增create/PUT/finalize/upload=0。reconcile只讀真已知ID；absence/缺ID/blank/partial不能補傳。全件可verify才封mapping並之後NOOP；原intent/outcome/partial保留。
- finalize retry→success與8retry→PENDING/Drive0；未知status/HTTP nonJSON錯誤/timeout馬上UNKNOWN、保安全public完整正文，不以SHA代內容。SDK已知404 replay/refresh另列outer/native計數邊界，不自行加retry。
- upload後metadata ID/parent/title/MIME/size漂移、raw b64缺/壞/長度/hash錯、空preview但真b64合法、mapping/journal/fsync失敗：保intent、primary與remote_write_may_have_occurred；cleanup/unknown寫入次錯不蓋primary。
- 所有write root含第0位output、reconcile journal、proof/temp逐位置：本checkout/跨checkout staged/canonical/inbox/authority/recorded/published/credential、symlink/ancestor置換/overlap/FIFO，全都先驗零寫；合法isolation與exact NOOP必成功，conflict不覆。
- config及manifest/mapping每層invalid type/duplicate/unknown/nonfinite/bool integer，path NFC/casefold alias、重/漏/逆序member、錯manifest_json/ref、remote name/index/ID/encoding；config semantic drift與samesemantic pretty；CLI錯flag及原path字串reopen競態。全部typed，不靠拒所有合法件通過。
- RPC malformed/partial/wrongID/EOF/timeout/MCPisError、response overflow/secret stderr、constructor中途失敗；own stdin/stdout/stderr完整bounded drain/EOF→wait→TERM→KILL→reap，只own process group，記kernel wait/exit及所有pipes關閉，保primary。不得殺他人或把二OS程序證稱跨平台。

## 原件與容量交件

每case teardown前保provider log/store、source初始bytes/snapshot/完整raw、barrier、intent/outcome/mapping/receipt及fault OS wait證據；每輪driver原argv/UTC/exit/stdout/stderr與產品SHA串成ledger，4dev/final1不能在driver內藏重跑。成功與負件都保；任何final RED封版即停。

測試大型synthetic內容用可lossless壓縮的deterministic bytes，仍以真完整14,813,560B HTTP/store/readback走路徑，不以generator/hash取代實傳。只own本票proof可以一次lossless gzip成內容位址工件（gzip mtime固定0，索引同時有原bytes/SHA及gz bytes/SHA），回收時解壓核原件；不壓/刪舊檔或他人state。避免把大binary或重複raw直接git add；package建議≤2MiB，超界先報真尺寸/交件缺口，不截斷/丟證/重測。只壓縮後package不構成新source test，也不增加產品改動。Root沿真native diff/原件做Pi1；author不自派Pi或PR/Cloud後續。

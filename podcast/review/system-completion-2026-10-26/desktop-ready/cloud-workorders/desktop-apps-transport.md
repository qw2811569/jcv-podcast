# Desktop-Apps-Transport

Root封版才派Cloud；作者不覆他人、不另開模型/Cloud/子作者。

## Owner、起點、原件

accepted84=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；Root另封seed commit/tree及唯讀證據SHA，先核。產品恰`podcast/tools/podcast-apps-transport{.py,.test.py,.README.md}`；證據限 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-apps-transport/`。不複製整樹。

stdlib直啟own官方`codex app-server --stdio`，0LLM。其他產品/EP65/rclone candidate/A/Bootstrap/B/registry/authority/workflow/manifest/lockfile/external checkout全唯讀。禁止安裝/登入/設定/搬token/真Drive或正式操作/製稿/排程/Notion/通知，不import未修generic。

路徑相對`desktop-ready/`：
- 必讀`transport-root-audit.md`、`triad/transport-source-review/report.md`、`cloud-workorders/desktop-transport-corrective.md`、`cloud-workorders/shared-desktop-contract.md`。舊SOURCE REJECT/4PASS窄證/dev UNKNOWN/缺證/cap保原；Pi三P1仍適用。
- `codex-apps-readback/{installed-schema-subset,drive-tool-schema-summary,direct-text-alternative-schema}.json` 是 installed 0.161.0 實際schema。
- `codex-apps-readback/readonly-apps-client.py`僅技術receipt。
- `codex-apps-readback/dev-document-canary/final-readback.json`與`formal-apps-document-readonly.json`：Dev寫/formal own登入讀同Doc，388B exact、formal寫0。
- `codex-apps-readback/dev-canary/receipt.json`原upload1/isError/正文缺/原因UNKNOWN保原；不重試、不猜file服務/_meta。

## 容量與分片

既有metadata：`podcast/review/ep66-card-delivery-2026-10-25/formal-readback/source-readback-manifest.json` 的EP66 sector-board.preclose.json=1,752,560B；同review下 `core4-completion/core4-normal-flow/local-normal-runtime/runtime-data-v2-manifest.json` 宣告139件/177,101,502B、最大ep64/biaotai-scan.json=14,813,560B。此為runtime樣本非當前packet。ep65/66 brief缺件見`formal-packet-size-readonly.json`，不以空sum算tiny。

封定 member≤32MiB、總原bytes≤256MiB、1..256 members、每slice≤384KiB、總Doc≤1024；manifest≤256KiB、mapping≤4MiB、envelope≤544KiB UTF8。預算切片/escaping/空間；超界`TRANSPORT_CAPACITY_EXCEEDED`、零mutation，不截檔。1,752,560B正常必過；大Doc另驗。

同snapshot按bytes切`ceil(bytes/393216)`片，offset從0連續、index不漏不重，每片/whole bytes/SHA全核。重組whole SHA過才交隔離output。packet manifest及全件都傳，不改ID/截bytes。

## Closed schema與配置身份

每層拒duplicate/unknown/wrongtype/nonfinite，bytes正safe integer，bool非int，SHA64小寫hex；canonical UTF8 `json.dumps(ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False)`。raw ref與semantic digest分帳。

config恰 `{schema:'podcast-apps-transport-config/v1',codex_binary,codex_home,exchange_id,journal_root,snapshot_root,allowed_output_roots,protected_roots}`。binary為Root原有官方physical ABS executable；codex_home為本端原登入physical ABS，只交path，不讀/hash/印auth/config內容、不搬憑證。exchange固定 `1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2`，不猜ID/改ACL。其餘Root預建physical ABS/非空lists，可信inventory含全部P3 checkout/runtime；caller空deny不授寫，不防同UID惡意改盤。

pretty path/key重排/dict均可；同raw+parsed snapshot、CLI核原SHA。config_id=完整config canonical SHA，含credentials路徑、不含內容/hash。固定journal pin鎖語義；實質變更`TRANSPORT_CONFIG_MIGRATION_REQUIRED`，不能換config/journal/session洗UNKNOWN；raw_ref另存。

manifest恰 `{schema:'podcast-native-transport-manifest/v1',kind,context,files}`；kind限request/grant/packet/raw3；context恰 `{packet_id,writer_ref}`，可null；非null writer_ref恰 `{schema:'podcast-native-writer-ref/v1',owner_id,request_id,request_sha256,authority_binding_id,subject_id}`，型別按shared contract。拒字串假ref，metadata不授writer權。files為exact ordered array，每項恰 `{path,bytes,sha256}`；相對UTF8 POSIX、無空段/./../反斜線/控制字元，拒casefold/NFC alias及重複實體。manifest_id=原UTF8 bytes SHA，caller不能自設。

Doc title固定 `p3a-<manifest_id>-<member_index:04d>-<slice_index:04d>-<slice_sha256>`。每片envelope恰 `{schema:'podcast-apps-byte-envelope/v1',manifest_id,member_index,path,member_bytes,member_sha256,slice_index,slice_count,offset,bytes,sha256,encoding:'base64',payload_base64}`。strict base64 decode/canonical re-encode；身份/offset/bytes/hash對已驗manifest/plan。

mapping恰 `{schema:'podcast-apps-transport-mapping/v1',manifest_id,manifest_json,manifest_ref,config_ref,files,verified_at}`。manifest_json保原UTF8 exact文字，不重序列化；重建bytes/SHA=manifest_ref/manifest_id。ref恰 `{bytes,sha256}`。config_ref恰 `{config_id,raw_ref,public}`，public為完整固定非秘密config，逐欄對本次語義。
files順序/集合exact對manifest，每項恰 `{path,bytes,sha256,slices}`；slice恰 `{index,offset,bytes,sha256,remote_name,file_id,encoding:'google-docs-base64/v1',envelope_ref,export_ref}`。真ID不可重複/shortcut/跨exchange/同名多ID。envelope_ref為送出text，export_ref為首次完整外層raw，分帳。每次完整raw可有UTF8 BOM/外層JSON whitespace差異，strict外層JSON後核inner exact；不宣稱外層bytes等原檔。

## 官方RPC與合法正常流程

shell=False、有限環境（原登入所需、不印values）、own process group。只允 `initialize→initialized→thread/start`（ephemeral:true、approvalPolicy:'never'、sandbox:'read-only'，真回ephemeral）→`mcpServerStatus/list`真分頁→`mcpServer/tool/call`。0turn/start/OAuth/config/模型RPC；未知server request/approval拒。inventory真核server/tool/schema；缺/漂移在mutation前typed拒，不猜backend URL。

用真 `codex_apps` 工具；metadata依流程必要次數，不假限1次：
1. `google_drive.get_file_metadata({fileId:exchange_id,fields:'id,name,mimeType,parents,trashed'})` 核原folder。實回 `id,title,mime_type,parent_ids`，不硬讀parents。
2. durable CREATE_INTENT後唯一 `google_drive.create_file({title:remote_name,mime_type:'application/vnd.google-apps.document'})`，OAuth omit parent_folder_id。空白Doc初生own MyDrive是明示機械步驟。持久真ID outcome，再metadata核ID/title/native MIME/真parent_ids，不猜rootID。
3. durable MOVE_INTENT後唯一 `google_drive.update_file({fileId,addParents:exchange_id,removeParents:原parent_ids逗號串})`，不傳file_uri。持久outcome再metadata核parent_ids只含exchange且未trash；已exact在exchange只讀核回。
4. 僅核exchange後durable INSERT_INTENT，唯一 `google_drive.batch_update_document({document_id:fileId,requests:[{insertText:{location:{index:1},text:envelope}}]})`；省tabId套第一tab，不用未查參數，不重append。
5. `google_drive.fetch({url:fileId,download_raw_file:true,raw_export_mime_type:'text/plain',include_base64:true})`；從實回 `structuredContent.b64_string`完整decode，bytes等file_size_bytes；content若同在須UTF8 bytes相等。核file_id/parent_ids或fresh metadata，全部envelope/slice/whole核回。缺完整raw即拒，不抓signed URL／file_uri代原件。

RPC嚴核ID/shape/framing/partial pipe/pagination，錯誤不吞。monotonic≤90s/response8MiB/stderr64KiB/pending有界；超界typed，mutation單次0retry，全核才mapping。

## 三個P1與UNKNOWN

固定journal persistent inode mutex `fcntl.flock`＋O_EXCL write-once每step intent/outcome、file+parent fsync；不unlink鎖、不以PID/age清案。transfer鎖不依新config重開。CREATE/MOVE/INSERT各先durable intent，只有本次真winner能mutation；兩process loser BUSY/UNKNOWN、delta0。任何intent無exact durable verified outcome皆UNKNOWN-first，包括SIGKILL、遺失回件、post-write metadata/fetch/mapping/journal失敗；absence絕不證零write。

intent至mapping讀回保`remote_write_may_have_occurred:true`/primary；journal失敗仍留intent、cleanup不蓋主因。UNKNOWN停send，保部分ID/成功片/blank，不重建/補傳/刪除。`reconcile`僅metadata/fetch已知真ID；ID遺失/missing仍UNKNOWN，不猜MyDrive root/endpoint。全件已完成才產mapping/observation，blank/partial不補move/insert。

保原negative；核回後再reconcile/send exact NOOP，沿原mapping/verified_at不撞新timestamp，零mutation。receive先核舊receipt的same mapping/config/output及所有target才NOOP，不先寫再冒舊receipt。

source以受核dirfd/NOFOLLOW開regular fd，同fd fstat/完整read/hash建own O_EXCL/fsync唯讀snapshot；送出只用snapshot，禁止重開producer path。source→snapshot→slice→intent→ID→raw→whole mapping全鏈；binary/config漂移拒。

每個write root都驗：journal/snapshot/output/receipt/proof/temp全在Root隔離區、依角色不重疊，禁止任一checkout canonical/staged/inbox/authority/已錄已發/credential roots。mkdir/open/link/rename前核ancestor/parent，用同dirfd做；無第0豁免、不先mkdir。output O_EXCL，exact NOOP、conflict不覆。

## Public入口與安全收場

exports `inspect_transport(config,manifest_bytes,source_root=None)`純讀0provider/0write；`send_files(config,manifest_bytes,source_root,receipt_root)`；`receive_files(config,mapping_bytes,output_root,receipt_root)`；`reconcile_send(config,manifest_bytes,receipt_root)`只讀provider。狀態INPUTS_VALID/FILES_VERIFIED(_NOOP)/FILES_RECEIVED(_NOOP)/RECONCILED；固定LOCAL_TRANSPORT或CONFIGURED_APPS_READBACK_ONLY、identity_attested=false，不可旗標升級。

CLI `inspect|send|receive|reconcile`；共用 `--config --config-sha256 --receipt-root`；manifest入口 `--manifest --manifest-sha256`；inspect/send用 `--source-root`；receive用 `--mapping --mapping-sha256 --output-root`。原輸入physical ABS、拒relative/unknown/abbrev/duplicate/missing flags。receipt_root exact journal；inspect不授write。無任意argv/live-success旗標。

input/provider/OS例外全typed `TransportError`，安全code/critical/cause_code/remote_write_may_have_occurred/cleanup；不裸traceback/印stderr或秘密。決策前保safe回件、長度/SHA及public錯誤正文，遮auth/帳號/URL，不把SHA冒正文。EOF→bounded wait→terminate→kill own group、drain/wait/reap；constructor失敗/timeout亦收、cleanup不蓋primary，不殺其他actor。

## 真子程序驗證、額度、Done

test於proof產synthetic fake app-server executable：真JSON-RPC子程序/store/ID/counter；insert真存envelope、fetch從持久store讀全部，走public API/CLI，不注成功bool。至少：
- pretty config＋closed A ref＋key重排；manifest/UTF8/binary尾換行三檔＋1,752,560B及14,813,560B分片檔：inspect→send→全mapping→receive ordered重組逐byte exact→send/receive/reconcile雙次NOOP零mutation，同語義異raw沿原journal。
- 兩獨立OS processes真barrier爭同transfer唯一winner；CREATE/MOVE/INSERT各commit中SIGKILL/斷線/late visibility，後繼UNKNOWN、missing reconcile UNKNOWN、零重送；遠端全已落才只讀核回NOOP，blank/partial保原。
- post-insert fetch timeout/hash/ID/parent漂移、mapping/unknown落盤失敗皆保primary/intent/partial；最後hash後另一process改同inode/換ancestor，store仍snapshot exact或mutation0。
- 所有write roots含receive第0位/reconcile journal：本/跨checkout protected、symlink/overlap/FIFO零寫，合法隔離成功；錯型/duplicate/錯offset序/缺重片/混member/超界/多ID/假NOOP/config或binary漂移拒。
- malformed/partial/wrong-ID RPC、MCPisError、安全錯誤正文、secret stderr/超量/timeout/EOF/cleanup保primary；logs證0turn/start/OAuth/config、own children已收。不冒跨OS驗收。

保原件核SHA（tearDown前）：runner/provider/fault真PID/PPID/argv/UTC始末/exit/kernel wait、barrier/store/counter、source/snapshot/decoded全bytes refs、intent/outcome/mapping/reconcile/cleanup。不刪proof、不倒補時戳；SIGKILL由外harness採wait。

本scope4dev＋封版1次完整focused＋Root原Pi1，不洗舊cap/UNKNOWN；逐命令及版鏈/負件列帳、driver不藏重跑。freeze三檔/import closure SHA後唯一：

```bash
PODCAST_APPS_TRANSPORT_PROOF_ROOT="$PWD/podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-apps-transport/proof" PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/podcast-apps-transport.test.py
```

final無filter/skip，RED停、封後不改重跑。交full diff/native三檔、commands/pins、完整streams/footer/exit/case proof；Root續原Pi。Done僅SOURCE/LOCAL_TRANSPORT全bytes/故障/cleanup/閉包；真Drive大packet/雙端source/native/正式/桌面另具名限次。P1/只拒合法流程/缺bytes或原件/跨scope即拒。rollback僅不採三檔，遠端/intent/locks/authority/cap/dirty/負件保原。


## Root封定接線補充

完整只讀參考件在同seed的`cloud-workorders/desktop-apps-transport-input-bundle.md`逐件全文／SHA封存；先完整讀此bundle，不把未另物化的referenced path猜成外部checkout或缺依賴。原Root/Claude方案以真headless bytes往返為前提，Dev及formal own388B讀回已成立；仍須本票真大檔與故障原件，不預支source接受。

- `kind`本新Apps schema另明列`research-return`，正常新phase0研究回包需要此機械類別；它不consume writing raw3或創writer權限。其payload仍由原phase helper驗same owner/run/ref/原checker。
- fetch用已驗的完整原生Doc URL `https://docs.google.com/document/d/<已核file_id>/edit`（真canary原argv），不猜rawID也被fetch接受，不抓private signed download URL。
- `codex_home`只記本端既有登入入口身份；不得設定或重置HOME/home/CODEX_HOME，不替caller切換credential namespace。真CLI沿本端own UID既有環境，fixture用fake executable但0credential/network/model。binary pin/stdio protocol及全部環境值不輸出secret。
- 同語義pretty/keyorder配置重送沿首次mapping/config_id，當次raw_ref是其自身CLI輸入證據；不能要求首次raw_ref等於新格式bytes才NOOP，也不能覆原verified_at／mapping。Google export外層ref保首次來源，後續同inner bytes的外層BOM/whitespace差異另記觀察，不誤判原member drift。

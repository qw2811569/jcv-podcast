# 既有 Codex 登入的 Drive headless 通道

結論：開發VM實證 `PASS_EXISTING_VM_CODEX_LOGIN_DIRECT_DRIVE_METADATA`。不需rclone、不重新OAuth、不搬Mac/app憑證；尚未驗寫入、下載、完整packet/raw3往返或正式端auth。

## 實際原件

- 2026-10-26T15:35:42–49Z，CLI實為`codex-cli 0.161.0`，`features list`的`apps`為stable true（未enable或修改配置）。
- 官方`codex app-server --stdio`，先`initialize`／`initialized`，client capability為`experimentalApi:true,explicitGatewayOauth:true,requestAttestation:false`；只用主機既有登入。
- `app/installed {forceRefresh:false}`真回Google Drive enabled/callable均true；`thread/start {ephemeral:true,cwd:physicalRepo,approvalPolicy:'never',sandbox:'read-only',experimentalRawEvents:false}`真回ephemeral=true，0turn/start。
- `mcpServerStatus/list {threadId,detail:'toolsAndAuthOnly',limit:50}`真完整單頁查得server=`codex_apps`、tool=`google_drive.get_file_metadata`。這個native tool要求`fileId`，與本互動app外包的`url`參數不同；不能混用。
- 唯一真Drive讀：`mcpServer/tool/call {threadId,server:'codex_apps',tool:'google_drive.get_file_metadata',arguments:{fileId:'1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2',fields:'id,name,mimeType,trashed'}}`。
- RPC成功、isError=false，讀回既有交換folder：ID原樣、title=`韭菜之聲-Claude製稿交換`、mime=`application/vnd.google-apps.folder`。未印登入者、owner、token或工具全文。
- own app-server PID3185367於stdin EOF後自然exit0，已wait/reaped；沒有留daemon。0模型turn、0OAuth login method、0config write method、0Drive write、controller0credential file reads。首次client因只支援url而在發工具前安全停件，亦EOF自然exit0，原件保留。

回執：`codex-apps-readback/readonly-receipt-002.json`；前次安全停件`readonly-receipt.json`；installed CLI schema實生與精確params證據`installed-schema-subset.json`。只保存安全metadata、request/結果SHA；原工具資料／stderr／憑證未落檔。

## Supported surface 與下一步界線

官方app-server文件明列`app/installed`、`app/list`、`app/read`、`mcpServerStatus/list`與`mcpServer/tool/call`；app/read的tool summaries僅展示，真正可呼叫須看installed runtime與loaded thread連線。stdio是已支援transport；CLI help另列unix/ws，但本次沒有開任何port。方法與欄位由installed0.161 schema及真inventory取得，未猜後端URL/server/tool。

Root可沿此路封一個有界headless transport，先讓Cloud作者使用同樣官方RPC並動態核對真tool schema；完整upload/download/list/readback與可寫權、寫入approval、重送與lineage另驗。此Dev證據不代正式jcv-dev登入，正式端必用其自己的既有入口驗同一folder，不搬Dev auth。computer-use在此inventory為0tools，不是可控Claude Desktop證據。

官方來源（本輪已實際抓取）：[Codex App Server](https://learn.chatgpt.com/docs/app-server#apps-connectors)、[MCP/tool RPC表](https://learn.chatgpt.com/docs/app-server#api-overview)（原developers.openai.com/codex/app-server轉址）；installed schema為目前CLI方法/params直接證據。沒有使用Sign-in-with-ChatGPT token-sharing API或猜MCP gateway endpoint。


## Exact Drive tool schemas與既有client（只讀續查）

真schema摘要：`codex-apps-readback/drive-tool-schema-summary.json`（8,030B）；只保六個相關tool的實際required/properties/annotations，不保45個tool全文。server均為`codex_apps`。本段0Drive工具呼叫、0寫入、0模型，own schema-inventory app-server EOF自然exit0/reaped。

| tool（前綴google_drive.） | 實際輸入 |
|---|---|
| upload_file | required `file_uri:string`；optional `parent_folder_id:string|null,file_name:string|null,mime_type:string|null`。本runtime schema末句明示absolute local file path；前段仍混有舊structured-object敘述，矛盾保原。未實做upload，不能先稱local path轉換／materialize已驗。 |
| get_file_metadata | required `fileId:string`；安全`fields:string`可限`id,name,mimeType,size,parents,trashed`；其餘query fields按摘要。 |
| list_folder | required `url:string`；optional `top_k:integer` default100。只兩參數，無cursor/page token。 |
| search | `query:string,topn:integer,special_filter_query_str:string,best_effort_fetch:boolean,fetch_ttl:number,require_viewed_by_user:boolean,item_type:image|document|folder|null,page_token:string|null`。明示item_type才走單頁metadata，provider `next_page_token`原樣傳回page_token；raw Drive q可限制parent。不支援擅加page_size/driveId/folder_url。 |
| fetch | required `url:string`；optional `download_raw_file:boolean`、`raw_export_mime_type:string|null`、`include_base64:boolean|null`。raw=true保完整原raw與provider limits；include_base64=false回user-scoped file reference，true/省略保原inline raw行為。folder讀最多100直接子項，可能partial。 |
| export_file | `url:string|null,id:string|null,mime_type:string` defaultapplication/pdf；原生Google檔export限10MB，非native原檔用fetch raw。 |

≤1KB技術驗收可由Root另封授權後，以新獨有file_name及既有exchange parent ID做upload；收到真ID後metadata核parents，再fetch(raw=true,include_base64=true)按實際回件解原bytes核長度/SHA。尚未執行、不代表桌面/自然製稿完成。較大file_uri輸出如何落本機仍未驗；installed0.161完整ClientRequest只見fs/readFile、fs/writeFile及一般MCP call，沒有具名upload/download/materialize RPC；官方app-server頁未提供file_uri/workspace_path自動materialize契約。不能猜文件服務端點或用private signed URL作永久設定。

可直接import的小client：`codex-apps-readback/readonly-apps-client.py`，`AppServer().open()`產ephemeral thread；`.inventory()`找真server/tool/schema；`.rpc('mcpServer/tool/call',{threadId:client.thread_id,server,tool,arguments})`呼工具；finally `.close()`做stdin EOF及wait/reap。CLI只做schema查詢：`python3 .../readonly-apps-client.py --out 新摘要.json`（已有檔會在啟動前拒覆寫）。原client對server-initiated approval預設拒絕；Root的具名寫入probe必按實際tool/approval回件處理，不自動接受未知請求。本次只做AST語法解析，不重呼inventory或產品測試。

client SHA256 `1d1d29d89af2a368126d1f99040719c76a0a5ceb3524b47a9d22f660472bf560`；全tool inventory暫存及二次完整公開protocol schema共4,430,233B已移除，只留摘要與原成功／安全停件receipts。


## 本輪最終技術結果：直接Doc文字envelope已真往返

Root具名`DEV-APPS-CANARY-20261026`的raw upload實呼一次RPC成功但MCP isError=true，原response682B/SHA0eb59ec7c882d65068a4758b5981abc9d8c3da2411a3891f6375feee46475bed。錯誤正文漏存，原因UNKNOWN；metadata0/fetch0，沒有重送。原負件`dev-canary/receipt.json`不改。限定UTC15:45:08–17的現有logs_2.sqlite只讀核查沒有該ephemeral thread/ownprocess原錯誤，`dev-canary/log-recovery.json`保此採證缺口，不推為權限或URI不支援。

Root另具名`DEV-APPS-DOCUMENT-CANARY-20261026`：原388B技術JSON編成752B純文字JSON/base64 envelope。真create_file1建空白native Google Doc、metadata1核其真原parent_ids、update_file1以原ID移至既有exchange、metadata2確實核exchange後才batch_update_document1插入text、fetch1取完整text/plain raw export。Doc ID=`1j2sBm9huo9i1_zEegPzRav-DFzWmtNXO4X8tXwli-cw`，title=`jcv-desktop-headless-dev-document-probe-20261026`，已保留於原exchange，沒有分享/刪除/正式修改。

最後`dev-document-canary/final-readback.json`狀態`PASS_DEV_DIRECT_TEXT_DOCUMENT_ENVELOPE_BYTE_ROUNDTRIP`：native欄位是`structuredContent.b64_string`，完整解出754B，等provider file_size_bytes且與content的UTF8 bytes相同。Google export有BOM、外層尾換行有差；原始388B payload在envelope內base64解回逐byte相等，SHA=`ef1cd03520de0fc0ec84618f5dc5977309c5ef0ea22ed5695d93634ca5978c4e`、尾byte=`0a`。這證編碼transport的原payload exact，不稱Google Docs外層export等raw JSON檔，也不翻綠原upload負件。

原controller誤認parents（實回parent_ids）及base64（實回b64_string）的兩次停件保留。第一個只修parser後沿同Doc與剩餘額度續行；第二個只對已保存回件本機重解、0新增RPC。真總使用create1/update1/metadata2/insert1/fetch1，沒有重建Doc或重買mutation。安全原回件均在判斷前落檔，私密URL/owner/permission欄遮除。client/兩個own app-server皆EOF自然exit0/reaped，0模型turn/OAuth login/config/正式/Notion/製稿/發布。

可沿真正常路線施工：`create_file(title,mime_type)`→從真metadata的parent_ids取原parent→`update_file(fileId,addParents,removeParents)`→metadata核目標exchange→`batch_update_document(document_id,requests:[{insertText:{location:{index:1},text:envelope}}])`→`fetch(url,download_raw_file:true,raw_export_mime_type:'text/plain',include_base64:true)`→完整b64_string decode→utf8-sig外層JSON closed/duplicate檢核→解payload_base64並核原bytes/SHA/尾換行。這條路不依賴file_uri預載。完整packet/raw3體積、版本、inbox/lineage與正式端自己的auth仍另驗，不能從388B probe外推。

[Google Docs官方batch例](https://developers.google.com/workspace/docs/api/how-tos/batch)及[InsertTextRequest/Location](https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/request#InsertTextRequest)本輪已實讀：index1/省略tabId套第一tab有原契約；沒有猜nested request參數。直接text替代工具的精確schema在direct-text-alternative-schema.json；無create_document/import_file/modify_file，import_document仍需要source_file。installed attachment/add只宣告泛用attachmentType/identityKey/payload(any)，MCP _meta亦any，未建立可用file_uri預載契約；精確小摘要file-preload-interface-readonly.json保原，不猜key/端點。

目前可import client仍為readonly-apps-client.py（新增可選server_request_handler，未提供則拒絕未知授權），SHA=`0af8b95597d34cc9aea0e287328b00850630f08cb106006bcd68630515e2b115`。本輪Doc probe沒有遇到server approval request。完整schema暫存再次已清除，只留小摘要；舊client SHA在前段是當時版本，不當作現版。

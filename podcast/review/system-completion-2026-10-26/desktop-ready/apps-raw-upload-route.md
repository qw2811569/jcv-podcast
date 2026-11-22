# Apps raw upload：0.161 路徑界線

結論：**直接 `mcpServer/tool/call` 不執行本機 file upload rewrite；模型工具執行路徑有這段機制。** 現有RPC可傳JSON arguments，但沒有已證的現成zero-LLM「local path→uploaded file」RPC。舊upload probe正文漏存，原因仍UNKNOWN；本查證不倒判其isError，也未重送。

## 實際metadata與兩條caller

`codex-apps-readback/raw-upload-tool-public-metadata.json`：同端installed0.161、既有登入、ephemeral thread，僅initialize/thread-start/server-status inventory，0turn/start、0provider toolcall。upload_file/update_file確宣告`openai/fileParams`含`file_uri`；import_document含`source_file`。模型所見兩欄type為string。`_meta`只記keys：`_codex_apps,connector_description,connector_id,connector_name,link_id,openai/fileParams`。own app-server PID4043518 EOF自然exit0/reaped。

結論均重讀官方`rust-v0.161.0`：

1. direct RPC：`message_processor.rs:1733`→[mcp_processor.rs:682–703](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/app-server/src/request_processors/mcp_processor.rs#L682)→[codex_thread.rs:1177–1192](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/core/src/codex_thread.rs#L1177)→`codex-mcp/runtime.rs:646–667`→[connection_manager.rs:975–1035](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/codex-mcp/src/connection_manager.rs#L975)。arguments原樣下傳RMCP，沒有檔案讀取/上傳；request `_meta`只補thread ID，不能靠自設upload flag切換路徑。direct caller的host-owned entitlement metadata會被移除，不能偽造。
2. 模型路徑：`core/tools/handlers/mcp.rs:195–264`→`core/mcp_tool_call.rs:495–512`，才呼`rewrite_mcp_tool_arguments_for_openai_files`。`codex-mcp/codex_apps/file_params.rs:27–61`先讀descriptor的`openai/fileParams`、保存原schema可接optional fields，再把model-facing欄位改成local-path string。這解釋描述中的local path文字，不代表direct RPC已先上傳。[官方rewrite實作](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/core/src/mcp_openai_file.rs#L32)

rewrite只處理宣告的top-level欄位（string或全string array），讀primary environment的檔案metadata/stream，先做檔案及sandbox檢查，再上傳。回傳給Apps的值是`{download_url,file_id}`，僅原schema允許時再加`mime_type,file_name`（同檔132–273行）。`file_uri`的provided-file object與本機path是不同階段；僅搬request `_meta`無法取代此流程。

## Attestation／附件／filesystem

installed `InitializeCapabilities`描述明示：`requestAttestation`只選擇接收`attestation/generate`，供upstream `x-oai-attestation`；`explicitGatewayOauth`控制gateway登入方式。兩者都不是file rewrite開關。[attestation.rs:44–79](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/app-server/src/attestation.rs#L44)只向已宣告能力的frontend取token；不能盲翻true冒可產attestation。

`thread/attachment/add`的handler只是驗payload大小後`thread_store.add_thread_attachment`，不呼file upload。[thread_attachments.rs:36–61](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/app-server/src/request_processors/thread_attachments.rs#L36)。`fs/readFile/writeFile`是host filesystem IO；已讀ClientRequest沒有file upload/preload方法。原`file-preload-interface-readonly.json`中的opaque payload/_meta並未給出別的上傳契約。

## 可驗的最小新方案（本輪未執行）

官方library確有不呼模型的public `codex_api::upload_openai_file`：base/auth/client-pool/name/bytes/stream及optional hosted context；單檔程式界線512MiB。它依真server回件做create→blob PUT→finalize，再產provided-file資訊；不是已存在的app-server公開upload RPC。[codex-api/files.rs:127起](https://github.com/openai/codex/blob/rust-v0.161.0/codex-rs/codex-api/src/files.rs#L127)。庫內含最多5次blob attempt與finalize polling，不能當作單一HTTP mutation額度。

若Root另封技術probe：先審一個薄adapter沿同版library契約，使用本端原auth、own immutable ≤1KiB snapshot、獨立durable intent；不假造hosted context/model或entitlement。先取得真provided-file object，再經原direct RPC傳`arguments.file_uri` object，最多1次Drive upload，原exchange metadata與fetch完整raw核bytes/SHA。OpenAI file-record/blob/finalize與Drive mutation須各自封額度、UNKNOWN不重送；signed URL只在RAM，不猜storage endpoint。此為新路徑驗證，不能重置原負件／source cap。

先以官方mock/unit原件核adapter協定，再具名實驗；Files授權、Drive完整raw往返及Desktop可讀性尚未證。若僅沿現有RPC，仍缺local-file preload能力；不以模型路徑或Doc probe代證。0Drive寫入/新OAuth/模型/配置改動，停止擴搜。

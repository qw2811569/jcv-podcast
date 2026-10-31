# lane-2 offline replay

- `ep67-packet.raw.json` 與 `ep68-stopped.original.json` 是既有非秘密收據的 exact bytes；路徑、bytes、SHA 見 `provenance.json`。STOPPED 不升格成成功。
- `apps-input-schemas.json` 僅從既有工具 schema 投影，不接外部服務。metadata 的 `title/parent_ids/mime_type/size`、raw 的 `b64_string/file_size_bytes` 沿既有 NativeDrive。
- `drive-agent-route.test.py` 的 `source_tree`／`external_replay` 是明標 SYNTHETIC 的最小正常路徑與外部 Apps replay，不是正式 registry／研究／發布事實。不讀憑證、不寫 Drive、不查行情、不跑模型。
- `process-worker.py` 是真 subprocess，用同 state root／flock 跑現存 execute_once；外部 upload 僅重播 frozen receipt。event `model-start-intent-and-external-replay` 只見證模型啟動意圖 seam，並非真的付費模型啟動或 Claude app 製稿。
- 可供 lane-1 以 importlib 載入 `drive-agent-route.test.py` 的 `source_tree`、`collect_local`、`run_wait`、`external_replay`。packet 與 manifest 路徑隨各自 TemporaryDirectory 生成，不能拷貝舊絕對路徑後宣稱同版測過。
- 既有 EP67/68 snapshot 未含 producer research brief，缺真正完整週三 normal source tracer；不可補造。放料／收件／重啟整鏈與完整 native／手機／Notion 仍由 lane-1/6 及原 owner 驗收。

# K3-R5 bootstrap source：有限 hunk 與 unavailable-branch proof

依 current root seed release，唯一產品變更限於 `run-child.test.mjs` 既有 Python `String.raw`。新增 sticky `children_error`：own `/proc` children 讀取遇 `FileNotFoundError` 時保存 `repr(error)`，只回傳已記錄且仍存活的 `Popen` worker；worker 建立前先驗證觀測能力；`finally` 末以 `OWN_CHILDREN_UNAVAILABLE` 明示不可觀測、強制 `drained=false`，facts 帶出錯誤並沿既有 125 退出。正常可讀空 children 行為不變，未新增 foreign scan、subreaper、fallback 或平台路徑。

helper 保持 7368 bytes / `a129d15f...` readonly；原 prefix 811 bytes、完整 suffix 19755 bytes（含全部 JS/14 assertions 與 `const node` 至 EOF）逐 byte 保持 release hash。45s worker、TERM 3s、KILL 5s、outer 60s、`RUN_CHILD_TEST_SUBREAPER=1` 與 `NODE_TEST_CONTEXT` pop 均未變。

作者只執行一次 `unavailable-branch-harness.py`。harness 從產品檔抽取實際最終 Python string，僅把該 exact own-proc-children `open` 呼叫局部注入 `FileNotFoundError`，並計數 coordinator 的實際 `Popen` 呼叫；不修改產品 bytes。外層 assertions exit 0，內層 coordinator exit 125 分開保存；worker 未啟動（Popen 0）、`worker_exit=null`、`children_error` 非空、`drained=false`、cause 明示 `OWN_CHILDREN_UNAVAILABLE`。raw stdout/stderr、argv、clock、elapsed、runtime 與 Python identity 均保存。

沒有執行 full14、card、rescue、額外 probe、重試、網路、CI、VM 或其他 agent。既有 local14PASS 保留；Cloud 兩 RED、超 run 與誤名 stream 仍是負件，未宣稱環境原因。本交付不簽 `SOURCE_CHILD_START_GUARD_ACCEPTED`、full K/S2、native 或 formal acceptance；等待 root/controller 獨立審採與 gate。

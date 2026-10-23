# C07 成本、時間與等待投影

狀態：`PASS_LOCAL_CLI_RECEIPT_PROJECTION_NOT_NATIVE_USAGE`。程式留在新整合樹，未 git add／commit；由 root 統一審核與封版。未改 producer、budget、來源包、身份、consumer、Notion、deadline、新聞、日曆或 voice。

## 改動與語意

- `podcast/tools/report-podcast-production-cost.mjs` 保留 v1 欄位，新增 `coverage_version:2`、主線與 app B lane、來源檔 SHA／JSON Pointer、partial errors、等待狀態與獨立時間欄位。
- 新 helper `podcast/tools/lib/production-cost-evidence.mjs` 只讀既有回執；缺檔、壞 JSON、非 object、symlink、不安全相對路徑、負數與 shape 異常保留缺口，其餘 lane 的可用觀測仍可報。完整總額不以部分資料補零。
- `research_mainline` 讀 `data/mainline-jobs/<ep>/state.json`，以各 `stages.*.attempts[]` 計已記錄的 attempt。`runs[]` 只計排程觀測，不能當模型呼叫；adopted 的先前工作仍 unknown。stage attempt 的時間總和與完成區間聯集分別顯示，均不是 pipeline wall-time；原生可計費呼叫數仍 `null`。
- `app_B` 沿現有 EP65 flow state、已收 r0／r1 manifest 與 current B manifest 讀原件收件證據。同 `submission_sha256` 的 intake／candidate／context 重複觀測只列一筆 submission；submission 數不當模型呼叫數。平台自述 export→本機 received 只叫傳輸區間，不當模型或等待耗時。
- app 原生 usage、美元費用、模型起訖及等待區間沒有現存 producer 欄位，所以明列 unknown、原 source path 與下一份可取得證據。其他集的現行 app 契約不適用，不讀 EP65 原件充作本集；新集常態桌面能力仍要另版施工。
- `known_model_duration_ms` 保留相容，另分 `known_provider_model_duration_ms`／`known_parent_model_attempt_duration_ms`。新增的 `pipeline_wall_duration_ms`、`waiting_duration_ms`、`native_app_model_duration_ms` 不由局部／平行區間推算，缺證據就是 `null`。`measured_model_calls_basis` 明說包含持久 attempt，不能拿來當原生計費次數。

## 來源查證

- `lib/research-mainline-job.mjs`：`JOB_ROOT`／`jobPaths` 指向 `state.json`；runStage 先保存 attempt 的 started_at，再呼叫 runner，最後保存 finished_at／code／pgid。沒有持久 usage；memo 的 `Promise.all` 證明兩臂平行。`last_status`／`last_next_action` 及 updated_at 只是觀測，不是等待起訖。
- `run-research-mainline-job.mjs`：走既有 launcher 並寫 log，但 state 沒有可核對的 usage receipt reference；本報表不追未 pin 的任意外部 log。
- `ep65-app-intake.py`／`ep65-app-receive.mjs`／`ep65-flow.mjs`：保存 exported_at（自述）、received_at（本機）、subject／submission 與原件 SHA；沒有 native usage 或模型開始時間。原本的 `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED` 界線保留。
- 已用 graph 搜尋與 coverage 檢查。10 個來源在 2026-10-07 graph generation 的 tools scope 為 excluded；本輪直接讀新整合樹原碼，不從空結果推論能力不存在。

## 驗證與完成界線

[精確測試回執](cost-test-receipt.json) 包含同版三個 owned source 的 SHA、實際 command／exit code、console 與真 CLI 回讀。21/21、0 skip：11 項直接成本案例，10 項既有直接成本消費邊界；不相加成 native 或獨立端到端覆蓋。

```bash
node --test podcast/tools/report-podcast-production-cost.test.mjs podcast/tools/research-card-boundary.test.mjs podcast/tools/lib/research-card-full-import.test.mjs
```

正反例涵蓋：三原 lane＋主線＋B 收據可用、來源 SHA／Pointer、缺 B、壞 JSON／shape／負數、反向時間、symlink／錯集／不安全路徑、累積重跑去重、保留相同 label／attempt 的真不同呼叫、未知舊工作、CLI 缺參數／錯集號；fixture 使用隔離回執，實際執行同一 CLI，不叫模型。

另以新整合樹實際執行 `ep65`、`ep66` CLI，原始輸出見 [EP65](cost-cli-ep65.json)、[EP66](cost-cli-ep66.json)。這些只表示本工作樹現有回執的可讀性與缺口，沒有證明桌面平台用量、今天正式模型執行或正式接通。

`git diff --check` 通過。未 npm install、未跑全 CI、未呼叫模型／行情、未操作正式環境。新 helper 必須由 root 納入後續 runtime closure／manifest 與同一 final tree CI；本輪不改 root-owned manifest。

回退只撤這三份成本程式／直接測試差分；報表沒有寫入 producer 回執、原稿、額度或採用狀態，無須回退那些資料。

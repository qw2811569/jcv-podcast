# C07 成本、時間與等待投影

狀態：`CORRECTED_LOCAL_CLI_PASS_PENDING_PI_REVIEW`。初版被 Pi 三個真 CLI 反例拒收，已完成 root 授權的唯一封閉修正，等 Pi 複核；不把自己的綠燈視為獨立核可。程式留在新整合樹，未 git add／commit；由 root 統一審核與封版。未改 producer、budget、來源包、身份、consumer、Notion、deadline、新聞、日曆或 voice。

## Pi 拒收與唯一修正

Pi thread `013ef8fc-9a75-4940-a1fb-40e5fefc100b` 原文保存為 [拒收原件](cost-pi-rejection.json)。初版報告／21 項測試回執另保留為 `cost-pre-pi-correction-*`；新增四個對應 CLI tests 先取得 [修前 RED](cost-pi-correction-red.json)，4 fail／exit1，再一次修改原三個 owned 檔案。沒有第二輪擴充。

| Pi 反例 | 真 producer 契約與修正 | 修後真 CLI 回讀 |
|---|---|---|
| delivery attempts=3、history 只有 1／3，卻 total=0.4 | `run-podcast-delivery-job.mjs:542` 每輪加一次 attempt，`:492` 同輪可追加多個 reviewer；`:400` repair 可重設預算而保留累積 history。新 `attempt_coverage` 按 attempt presence 查開頭／中間／尾端缺洞，不比筆數、不刪相同 attempt 的真呼叫。研究／完整圖卡只有原收據 SHA 已驗證的 inherited prefix 可免缺洞 | [case1](cost-pi-case1-cli.json)：known=0.4、total=null，`ATTEMPT_HISTORY_GAP`，missing `[2,2]`；正例保留同輪四筆真呼叫，repair 重用編號亦不去重 |
| r0／r1 同 ep65、同 subject、不同 submission 被當兩個 subject | `ep65-app-intake.py:242` 的 identity 包含 revision／package／skill／parent／files；`:321` 同 frozen receive slot 不允許不同 submission；`ep65-flow.mjs:160`／`:221` 也綁 subject 與 revision lineage。改以 episode／subject 聚合，每個 revision／submission／來源仍在 observations；互相衝突即 `APP_SUBJECT_IDENTITY_CONFLICT`，不假稱兩個獨立 subject | [case2](cost-pi-case2-cli.json)：一個 subject group、兩個 observations、partial／conflict，native calls／成本仍 unknown；另外測原件與 candidate 複本三個來源全保留，正常不同 revision subject 仍各一組 |
| runs 壞 object 使合法 stage 四秒 attempt 整個消失 | `lib/research-mainline-job.mjs:664` 獨立記 scheduler runs，`:750` 先保存 stage attempt、`:764` 再保存 finish。改為 envelope／runs／stages／個別 attempt 分層驗證，壞 runs 不取消合法 stages | [case3](cost-pi-case3-cli.json)：1 個 recorded attempt、4000 ms parent duration／active union；保留 `/runs` partial issue；usage／費用仍 unknown |

[三個逐例 CLI 回執](cost-pi-correction-cli-receipt.json) 保存真 argv、exit0、完整 stdout、每份輸入 SHA 及唯讀前後比對；[重現腳本](cost-pi-correction-probes.py) 只建 tmp receipt fixture、複製同版兩個報表模組並執行真 CLI，未叫模型或外網。修前 test 的繼承案例除檢查缺洞，也要求新的可審查欄位；其修前 failure 是欄位尚不存在，與另三個已重現的業務錯誤明確區分。

## 改動與語意

- `podcast/tools/report-podcast-production-cost.mjs` 保留 v1 欄位，新增 `coverage_version:2`、主線與 app B lane、來源檔 SHA／JSON Pointer、partial errors、等待狀態與獨立時間欄位。
- `attempt_coverage` 的已觀測編號用 presence set 查洞，仍逐筆保留真 history；它只描述 budget 輪次證據，不能證明一輪應有多少原生可計費呼叫。已核實 inherited prefix 不在新 lane 重複收費，超出 prefix 的缺洞仍 unknown。
- 新 helper `podcast/tools/lib/production-cost-evidence.mjs` 只讀既有回執；缺檔、壞 JSON、非 object、symlink、不安全相對路徑、負數與 shape 異常保留缺口，其餘 lane 的可用觀測仍可報。完整總額不以部分資料補零。
- `research_mainline` 讀 `data/mainline-jobs/<ep>/state.json`，以各 `stages.*.attempts[]` 計已記錄的 attempt。`runs[]` 只計排程觀測，不能當模型呼叫；adopted 的先前工作仍 unknown。stage attempt 的時間總和與完成區間聯集分別顯示，均不是 pipeline wall-time；原生可計費呼叫數仍 `null`。
- `app_B` 沿現有 EP65 flow state、已收 r0／r1 manifest 與 current B manifest 讀原件收件證據。`submissions[]` 現以 `submission_grouping:episode_and_subject_sha256` 明列一組一個 subject；每份 submission／revision／來源各留 observations 與自己的傳輸證據，原 `also_observed_in` 欄位保留。群組／觀測數不當模型呼叫數；代表列的時間也不當群組合計。平台自述 export→本機 received 只叫傳輸區間，不當模型或等待耗時。
- app 原生 usage、美元費用、模型起訖及等待區間沒有現存 producer 欄位，所以明列 unknown、原 source path 與下一份可取得證據。其他集的現行 app 契約不適用，不讀 EP65 原件充作本集；新集常態桌面能力仍要另版施工。
- `known_model_duration_ms` 保留相容，另分 `known_provider_model_duration_ms`／`known_parent_model_attempt_duration_ms`。新增的 `pipeline_wall_duration_ms`、`waiting_duration_ms`、`native_app_model_duration_ms` 不由局部／平行區間推算，缺證據就是 `null`。`measured_model_calls_basis` 明說包含持久 attempt，不能拿來當原生計費次數。

## 來源查證

- `lib/research-mainline-job.mjs`：`JOB_ROOT`／`jobPaths` 指向 `state.json`；runStage 先保存 attempt 的 started_at，再呼叫 runner，最後保存 finished_at／code／pgid。沒有持久 usage；memo 的 `Promise.all` 證明兩臂平行。`last_status`／`last_next_action` 及 updated_at 只是觀測，不是等待起訖。
- `run-research-mainline-job.mjs`：走既有 launcher 並寫 log，但 state 沒有可核對的 usage receipt reference；本報表不追未 pin 的任意外部 log。
- `ep65-app-intake.py`／`ep65-app-receive.mjs`／`ep65-flow.mjs`：保存 exported_at（自述）、received_at（本機）、subject／submission 與原件 SHA；沒有 native usage 或模型開始時間。原本的 `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED` 界線保留。
- 已用 graph 搜尋與 coverage 檢查。10 個來源在 2026-10-07 graph generation 的 tools scope 為 excluded；本輪直接讀新整合樹原碼，不從空結果推論能力不存在。

## 驗證與完成界線

[精確測試回執](cost-test-receipt.json) 包含修後同版三個 owned source 的 SHA、實際 command／exit code、console、Pi 原件與來源契約證據。25/25、0 skip：15 項直接成本案例，10 項既有直接成本消費邊界；不相加成 native 或獨立端到端覆蓋。實跑原件為 [green stdout](cost-pi-correction-green.stdout)／[green receipt](cost-pi-correction-green.json)，tool chunk `2c8578`。

```bash
node --test podcast/tools/report-podcast-production-cost.test.mjs podcast/tools/research-card-boundary.test.mjs podcast/tools/lib/research-card-full-import.test.mjs
```

正反例涵蓋：三原 lane＋主線＋B 收據可用、來源 SHA／Pointer、缺 B、壞 JSON／shape／負數、反向時間、symlink／錯集／不安全路徑、累積重跑去重、保留相同 label／attempt 的真不同呼叫、未知舊工作、CLI 缺參數／錯集號；fixture 使用隔離回執，實際執行同一 CLI，不叫模型。

另以新整合樹實際執行 `ep65`、`ep66` CLI，原始輸出見 [EP65](cost-cli-ep65.json)、[EP66](cost-cli-ep66.json)。這些只表示本工作樹現有回執的可讀性與缺口，沒有證明桌面平台用量、今天正式模型執行或正式接通。

`git diff --check` 通過。未 npm install、未跑全 CI、未呼叫模型／行情、未操作正式環境。新 helper 必須由 root 納入後續 runtime closure／manifest 與同一 final tree CI；本輪不改 root-owned manifest。下一步只交 Pi 針對同版 SHA 複核本次三個反例；若仍拒收，保留 RED 與具體下一工單，不在本輪繼續擴修。

回退只撤這三份成本程式／直接測試差分；報表沒有寫入 producer 回執、原稿、額度或採用狀態，無須回退那些資料。

# JP-107 共同部署鎖接線與退役演練（候選，NO-GO）

**候選，NO-GO，正式變更維持 HOLD。** 獨立部分在 PR #198（base `release/p3-drive-flow-v3`）。與已過審 #196 `5e45ded1` 的整合在 `task/jp107-integration-196`，疊在 #196 上（見第 3 節）。整合 head 要另做 L3 複審，也還沒有實機驗收。#196 分支沒有修改。本票沒碰正式機、沒讀憑證，也沒建索引。

依據：`/Volumes/JCV-Projects/tools/briefs/jcv-podcast-JP-107.md`、`plans/jcv-podcast-JP-107-plan.md`、`prod-requests/jcv-podcast-jp106-mutual-exclusion-deploy.md`（17:2x 核簽）、15:44／10:44 唯讀回執。

## 1. 接線（`deploy/shared-deploy-lock/`）

| 檔案 | 作用 | 信任邊界 |
|---|---|---|
| `deploy-staged.mjs` | 保留入口的持鎖程序。沿用 `production-lock.mjs` 契約：`podcast/data/.production-tick.lock` 用 `wx` 獨占建立、mode `0600`、內容 `<pid>\n`。持鎖期間啟動一條入口程序鏈，整條結束才放鎖。 | 呼叫者只能指定 entry id。argv、cwd、檔案、相依、runtime 根、持鎖帳號都從 registry 讀；registry 的 SHA-256 另由信任錨點提供。操作參數只接受 registry 列出的確切組合。鎖忙、相依不符、帳號不符、wrapper 或 lock module 位元組不符時，在啟動子程序之前就拒絕，所以不會有業務寫入。lock module 只從驗過雜湊的同一份 bytes 載入。 |
| `reaper.py` | 由 wrapper 啟動，設成 Linux child subreaper，等所有子孫程序都結束才退出。收到的訊號轉給所有子孫。 | 沒有 prctl 時直接拒絕，不啟動任何程序（fail closed）。 |
| `lockcheck.py` | 入口第一筆寫入前，用 OS 事實證明鎖確實由祖先 wrapper 持有：鎖內 PID 是祖先、它的 `/proc` cmdline 是 `node <已登錄的 wrapper>`、它開著同一個鎖 inode，而且檢查前後鎖沒有變。 | 環境變數、參數或自報路徑都不算證據。沒有 `/proc` 時一律回 `UNPROVEN`。 |
| `fence.py` | 舊入口的啟動管制。它本身也是保留入口，經 wrapper 持鎖執行。`apply` 把退役入口頂層目錄的權限位設成 `0000`，`rollback` 只還原同一次操作記錄的目錄。`verify` 唯讀。 | 檔案原地不動：不搬、不刪、不改內容和檔案 mode，不清鎖，也不改 state、journal 或 timer。改權限前先把原值寫進 journal；rollback 動任何東西前，先整體核對 registry。 |

**為什麼檔名用 `deploy-staged.mjs`。** BASE 的 `production-lock.mjs`（`a3b86f1a…`，與正式機 15:44 回執相同）在 `isHolderCommand` 預留了部署工具 `deploy-staged.mjs` 這個持有者。沿用這個名字，BASE 鎖模組一個 byte 都不用改，現行 lane 撞鎖時也會回正常的 `TICK_ALREADY_RUNNING`／exit 0，不會跳殘鎖警報。按名字判斷存活本來就是這個模組既有的診斷，在這裡不授權任何事。如果改用新名字，就得修改 BASE 鎖模組，要隨 v9 TARGET 一起封版，這點交給 owner 決定。

**wrapper 不直接呼叫 `withProductionLock`。** 原函式在 `finally` 不管鎖檔是誰的都會 `unlink`。wrapper 照同一份契約自行取鎖，放鎖前確認路徑仍指向自己建的 inode、內容仍是自己的 PID。條件不符就保留現場，退出碼 70。check 和 unlink 之間仍有極短空窗，靠的是契約規定只有持有者能刪鎖。

## 2. 現行 lane 覆蓋（靜態判讀 Git `44aecc74`，不是正式機證據）

| lane／寫入者 | 共同鎖範圍 | 其他保護 |
|---|---|---|
| production tick（`run-podcast-production-tick.mjs`） | 整輪持鎖，含欠卡巡查 | — |
| delivery CLI、drive-candidate-delivery、staged Notion 同步 | 寫入段持鎖 | drive-receive 另有自己的 flock |
| author | 只在受控 resume 路徑持鎖 | — |
| release（`podcast-release-trigger.sh`→`run-podcast-release-job.mjs`） | **只有通知去重段持鎖**；日曆寫入、稽核和 release 本體都在鎖外 | 與 postclose 共用 `producer.lock`（flock） |
| postclose | 共同鎖之外 | `producer.lock` |
| recording-preflight（寫 `latest.json`）、biaotai-preview、mainline-deadline、`run-temporary-vm-lane.mjs` 的 lane 紀錄 | **入口腳本看不到共同鎖**（完整依賴沒追完） | 這次沒找到其他已驗證的機制 |

**結論：** 共同鎖沒有排除 release、postclose、recording-preflight、biaotai-preview、mainline-deadline 在鎖外的寫入。照計畫第 1 節，只要有重疊寫入在六個 timer 照常運作時排除不了，切換就維持 HOLD。所以保留入口（r7-recover、#196）仍要靠自己的停表和排空處理這些 lane；共同鎖只負責入口之間互斥，以及與持鎖 lane 互斥。

## 3. #196 整合（整合分支 `task/jp107-integration-196`，疊在已過審的 #196 `5e45ded1` 上）

#196 第 6 輪 `5e45ded1` 是 0 blocker、0 major。整合分支以它為父提交，先 cherry-pick 本票的獨立部分，再修改控制器。這些修改屬於新 head，**要另做 L3 複審**，#196 的過審結論不能直接套用。#196 的分支本身沒有修改。

1. **共同鎖閘門。** `main()` 除了唯讀的 `status`，其他命令在 `guard()` 之後、建立目錄／command lock／state 之前，都要求 `shared_lock()` 回 `HELD_BY_ANCESTOR`；否則回 `SHARED_DEPLOY_LOCK_NOT_HELD`，什麼都不寫（`test_74`）。
2. **自持鎖。** `Native.lock()` 在鎖的 PID 與 inode 都等於 lockcheck 證明的祖先持有者時，回 `SELF_HELD`。`observation()` 只在 `SELF_HELD` 時判定 idle；`ABSENT` 代表鎖不見了，直接停止。`baseline()` 只接受 `SELF_HELD`。
3. **程序排除只限已證明的鏈。** `holder_processes()`、`controller_processes()` 只排除從父程序到持有者這一段（wrapper 與 reaper）。reaper 的 argv 會出現 `controller.py`，所以也必須排除。其他名字相近的 lane 或 controller.py 程序照算（`test_75`、`test_controller_integration.py`）。
4. **封包。** `build_package.py` 把 `deploy-staged.mjs`、`reaper.py`、`lockcheck.py`、`fence.py` 封進 `controller/shared-deploy-lock/`，並列進 seal 的 `artifacts`；控制器在套件內從 `HERE/shared-deploy-lock` 載入它們。
5. **沒做：銜接原地留下的舊入口。** #196 的 peer／封包門遇到 deploy-backups 裡沒封入的舊入口仍會拒絕（fail closed）。這道拒絕沒有放寬，所以舊入口原地留存時，v9 仍會被這道門擋下。要銜接得靠 registry 身分加 fence 收據另外設計，還要 owner 決定。
6. **正式機 r7-recover 原件拿不到。** 原件如果同樣要求 `ABSENT`，在 wrapper 底下會拒絕。照計畫另立受審的恢復入口，原目錄不動。

## 4. 隔離演練

`drill.py` 在獨立目錄建立合成 fixture，入口名稱沿用 15:44 盤點：三批舊入口、jp58-v4 孤兒鎖、codex47 鎖原件、三項恢復相依、六個 timer 單元檔。演練用真 OS 鎖和真候選工具；lane 用真的 `production-lock.mjs` 和真的 `busyLockReport`。同一個 fixture 依序走完整條流程，每一步沿用上一步產出的登錄和 journal，中間不手補資料。

預檢 → 在途收尾＋第一批 → 第二批 → 第三批 → 逐批核驗（不執行入口的探測，加上合成舊入口實際啟動被拒）→ 共鎖與切換 → 雙向接手 → 回復：鎖忙／相依不符／中途失敗（排空逾時）／回復讀回失敗 → 全量讀回 → BASE 恢復入口接手。

`test_shared_deploy_lock.py` 跑一輪完整演練，另外補測：訊號轉送、鎖被替換時保留現場、未登錄的 wrapper 副本、lock module 漂移、lockcheck 各狀態、reaper 等待脫離 session 的子孫，以及 rollback 預檢失敗時保留所有封鎖。這些都已接進 CI fast。

原始紀錄、分段耗時與環境（Linux VM，合成樣本）放在候選證據目錄 `/Volumes/JCV-Projects/tools/prod-requests/jcv-podcast-jp107-candidate-*/`。**隔離秒數只能拿來估本機預算，不是正式機耗時，也不能當互斥證據。**

### 演練中發現並已修正的問題

- **GNU `timeout` 會把程序移到新的 process group。** 只靠 pgid 判斷收尾，會在 r7-recover 的 `timeout 150 restore.py` 子孫還在跑時就放鎖，所以加了 `reaper.py`（subreaper）。
- **鏈中的 Python 會在保留目錄寫 `__pycache__`。** wrapper 現在對子程序設 `PYTHONDONTWRITEBYTECODE=1`。正式 r7-recover 是否也會這樣寫入未驗。
- **`0000` 目錄連 owner 都無法 `O_RDONLY` 開啟。** fence 改用 `O_PATH` 加 `/proc/self/fd`，綁定同一個 inode。

## 5. 操作與回退草稿（未核准、無時段，不執行）

1. 由 owner 從正式盤點產出 registry（入口全集、保留入口的 argv／檔案／相依、退役批次、`requires_root`／`dependency_of`、六個 timer 單元檔）。registry 的 SHA-256 由操作帳號以外的角色保管和交付。
2. `fence.py verify`（唯讀）＋候選封包核對：先驗 `PACKAGE-SHA256SUMS`，再驗包內每個檔案。
3. 依批次執行 `node deploy-staged.mjs --registry R --registry-sha256 H --entry jp107-fence -- apply --batch N --state-dir S --operation-id op-bN`，每批之後跑 `verify`。
4. 保留入口一律經 `deploy-staged.mjs --entry <id>` 啟動。
5. 回退：`... --entry jp107-fence -- rollback --state-dir S --operation-id op-bN`，順序是第三批、第二批、第一批。預檢不符時回 `ROLLBACK_FAILED`，所有封鎖保留，不寫成功。最後用 `verify` 獨立讀回。
6. 停止條件：鎖忙、相依不符、排空逾時、在途、讀回不符，任一出現就停在原狀態，管制不解除。

## 6. 預算建議的算法

隔離回復預留 = 最慢一次完整回復（三批 rollback）＋最終讀回＋觀察到的分段離散。數字見證據目錄的 `SUMMARY.md`。正式時段要另外取證。

## 7. 未驗與缺口（不補造）

- **root 啟動沒有管制。** 目錄權限擋不住 root。chenkuichen 在正式機能用 sudo，照計畫「有權限角色仍可沿未受控路徑啟動 → 維持未退役」，所以**沒有任何入口可以宣稱已退役**。`requires_root` 的入口（codex43、codex76）不封；恢復相依（prod-data-recovery、原 r7）也不封，各自標成未退役。root 層管制（例如 mount 或 sudoers）要 owner 另外決定。
- 入口全集、有效 BASE mode／指紋、正式 registry、SAT 原件與三項相依的完整清單都還沒有。
- 整合 head 還沒複審。JP-105 的 Linux 全 session 模擬（`DEPLOYED_VERIFIED`／`ROLLED_BACK`）沒在真 wrapper 底下重跑，只由 fixture 的 75 項與 Native 層整合測試涵蓋。真實 systemd timer 觸發與 LAST／NEXT 推進只用單元檔 SHA 合成核對，沒有在真 systemd 跑過。
- 在途掃描讀不到其他帳號的 cwd／fd，只能看 argv，收據會記 `inflight_partial_visibility`。
- 不是 #197 fixture 工具，也不沿用它的搬移模型。
- **剩餘風險（已知、未消除）：**
  - reaper 若被 SIGKILL，子孫會改掛到 init。這時還擋得住的只剩：仍開著 stdout／stderr 的子孫（wrapper 等 `close`），以及仍在同一個 process group 的子孫。
  - registry 的身分檢查屬於偵測，不是預防。檢查完到入口真正讀檔之間，屬於持鎖帳號或 root 的檔案仍可能被改。
  - 放鎖時，「確認是自己的 inode」和 unlink 之間有極短空窗。

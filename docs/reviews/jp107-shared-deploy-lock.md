# JP-107 共同部署鎖接線與退役演練（候選，NO-GO）

**候選，NO-GO，正式變更維持 HOLD。** 獨立部分在 PR #198（base `release/p3-drive-flow-v3`）。與已過審 #196 `5e45ded1` 的整合在 `task/jp107-integration-196`，疊在 #196 上（見第 3 節）。整合 head 要另做 L3 複審，也還沒有實機驗收。#196 分支沒有修改。本票沒碰正式機、沒讀憑證，也沒建索引。

依據：`/Volumes/JCV-Projects/tools/briefs/jcv-podcast-JP-107.md`、`plans/jcv-podcast-JP-107-plan.md`、`prod-requests/jcv-podcast-jp106-mutual-exclusion-deploy.md`（17:2x 核簽）、15:44／10:44 唯讀回執。

## 1. 接線（`deploy/shared-deploy-lock/`）

| 檔案 | 作用 | 信任邊界 |
|---|---|---|
| `deploy-staged.mjs` | 保留入口的持鎖程序。沿用 `production-lock.mjs` 契約：`podcast/data/.production-tick.lock` 用 `wx` 獨占建立、mode `0600`、內容 `<pid>\n`。持鎖期間啟動一條入口程序鏈，整條結束才放鎖。 | 呼叫者只能指定 entry id。argv、cwd、檔案、相依、runtime 根、持鎖帳號都從 registry 讀；registry 必須有 root 寫入的信任錨點 `/etc/jcv-podcast/jp107-anchor.d/<registry SHA-256>.json`（同時綁定控制器 seal），呼叫者不提供 digest。wrapper 必須從錨點指定的封包執行。操作參數只接受 registry 列出的確切組合。鎖忙、相依不符、帳號不符、wrapper 或 lock module 位元組不符時，在啟動子程序之前就拒絕，所以不會有業務寫入。lock module 只從驗過雜湊的同一份 bytes 載入。 |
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

### #199 第 1 輪退修（第 2 輪 head）

- **短命鎖不算保全原件（B1）。** 共同鎖不納入保全快照、備份或還原，也不放進讀取清單。每個命令各自證明 `SELF_HELD`。`test_76` 用兩個真 wrapper 依序跑 `preflight`、`session`（兩次持有者 PID 不同），結果是 `DEPLOYED_VERIFIED`；驗證失敗時回 `ROLLED_BACK`，六支 timer 恢復。
- **程序鏈收尾要有證明（B2）。** reaper 只在收完所有子孫後，從私有的 fd 3 回報 `REAPED_ALL <碼>`。這個 fd 設成不可繼承，子孫拿不到。wrapper 沒收到回報（例如 reaper 被強制終止）時不報 `CHAIN_DRAINED`、不放鎖，exit 72。
- **回退失敗時封鎖要留著（B3）。** 回退途中解封失敗，或解封後最終讀回失敗，本次解開的目錄全部重新設為 `0000`，回 `ROLLBACK_FAILED`。
- **授權改成獨立錨點（B4）。** 信任錨點由 root 寫入，綁定 registry 與封包 seal，呼叫端不再提供 digest。wrapper 必須從錨點指定的封包執行，並核對自己和 reaper 的 seal artifact。控制器在第一筆寫入前先核全部 seal artifacts 和錨點；lockcheck 只從已驗 bytes 執行。
- **管制順序修正（M1）。** 先封整批，再排空在途。等待期間舊入口已無法啟動；逾時時封鎖全部保留。代價是：在途程序如果還需要在已封鎖目錄裡查新路徑，會收到 EACCES。
- **回退範圍要綁定（M2）。** journal 每行記下前一行的 SHA-256 形成鏈。`APPLY_START` 記 registry digest、批次與切換前快照。回退在動第一個目錄前，先驗整份 journal、批次、快照與核准項目。
- **`status` 真唯讀（M3）。** 不建目錄、不建 command lock，也不寫 state 或錯誤紀錄。恢復提示指向 wrapper 加控制器 entry。
- **從已驗封包演練（M4）。** 演練工具一律取自 seal 已驗的封包。`INSTALL-MANIFEST.json` 列出來源 Git mode、archive mode、預期安裝 mode／owner。原始證據列在 `EVIDENCE-SHA256SUMS`，再由 `FINAL-SHA256SUMS` 綁定。

### #199 第 2 輪退修（第 3 輪 head）

- **B2 收尾掃描失敗仍會放鎖。** 子程序一啟動，wrapper 就預設保鎖；要同時收到 reaper 回報、確認 process group 已空，才放鎖。過程中只要有例外或掃描失敗，鎖都保留，exit 72。
- **B3 解封後失敗可能留下已解封的入口。** 每個目錄在改權限之前，先寫 `LIFT_INTENT` 並排入放回清單。解封途中出錯、收到訊號、最終讀回拋錯或判定不符、終態紀錄寫不進去，都會先把權限設回去，再補寫紀錄。補封有任何一個失敗就回 `_REFENCE_INCOMPLETE`，不寫成功。若程序被直接殺掉，下一次 `rollback` 會偵測到中斷，先補封再結束為失敗；`apply` 會拒絕；`verify` 會報出來。
- **B4 首筆寫入前授權不完整。** 控制器先用 `controller.py` 自己的程式碼驗 root 寫入的錨點（綁定 registry 與 seal），再核所有 seal artifacts，之後 `lockcheck.py` 才能執行。持鎖證明另外綁定本次操作：持有者必須是錨點指定的 node、跑同一份 registry、同一個 entry、參數與本程序完全一致，而且在建鎖之前就已啟動。
- **M1 排空證據不完整仍報成功。** 看得見的在途程序清空後，若還有可能接觸入口、但讀不到 cwd／fd 的程序（root，或本帳號的不可傾印程序），一律回 `FENCED_DRAIN_INCOMPLETE`（exit 4），不回 `APPLIED`。
- **M2 回退範圍綁定不足。** journal 每行帶 `operation_id`。封鎖歸屬只依本操作的 `FENCED` 紀錄判定。動第一個目錄之前，先核過整批目錄的 dev／inode 與預期權限。另一個未回退的操作若已封住同一入口，新的 `apply` 會拒絕。
- **M3 唯讀狀態擋掉恢復提示。** `status` 在不持鎖（ABSENT）時也能判斷 `resume-unchanged` 是否可用，提示指向 wrapper 加控制器 entry；真正執行時，會在 wrapper 底下重新以 `SELF_HELD` 檢查。
- **同環境接手。** 演練改在控制器 fixture 的同一個 home 裡進行：同一個 deploy-backups、同一份 registry 與錨點、同一把鎖、同一組 timer 單元檔。在這個環境裡依序做三批管制、r7-recover 共鎖、切到控制器、lane 接手、各種回復。切到控制器時，peer／封包門拒絕原地保留的舊入口（fail closed，沒有放寬），所以這一步記為阻點，需要 owner 決定。

### #199 第 3 輪退修（第 4 輪 head）

- **回退期間管制要一直在。** 拆成兩個命令。
  - `recover` 是失敗回復，**從不解封**：把本操作曾設的封鎖全部放回，再全量讀回。整段過程啟動管制都有效。
  - `unfence` 是 owner 核准的「撤銷退役」，不屬於回復。它在動手前先拒絕所有不明狀況：未收尾或未封住的執行、沒有 `FENCED` 的 intent、整批快照的即時身分或權限不符、registry 讀回不符。補封不完整、或執行中被殺，該操作都保持開啟（`UNFENCE_UNCONTAINED` 或未收尾），此時 apply 拒絕、verify 失敗、unfence 拒絕，要等 `recover` 成功後才能繼續。
  - 演練裡，切換被擋之後先跑 `recover`，三批封鎖全部保留，再由 lane 和 BASE 恢復入口接手。
- **首筆寫入前要證明是封版執行實例、而且是核准的操作。**
  - 封包必須照 manifest 裝成 root 擁有（檔案 `0444`、目錄 `0555`）；wrapper、控制器都檢查從 `/` 到檔案每一層都是 root 擁有、不可被他人寫入。
  - 持鎖證明另外要求：wrapper 檔案的 ctime 早於持有者啟動時間（啟動後沒被換過），而且本程序的參數在錨點 registry 裡該 entry 的 `allowed_args` 之內。
  - 控制器的 `authorize` 也檢查 root 擁有的安裝。
- **排空不能證明就不放行。** cwd、fd 或 cmdline 在檢查途中消失、但程序還在，記為「未涵蓋」，會重掃到逾時；直接指向入口目錄本身的 fd 也算在途；查不完整一律回 `FENCED_DRAIN_INCOMPLETE`。
- **回退要核整批身分和歸屬。** 沒有 `FENCED` 的 intent 不會只因權限是 `0000` 就算成本操作的，`unfence` 會拒絕。即時檢查涵蓋批次快照裡的**所有**目錄，不只 intent。
- **唯讀恢復提示要能真的接手。** `status --arg <錨點 registry>` 只在 registry 有錨點、控制器 entry 有以 `resume-unchanged` 結尾的允許參數時，才回 `allowed: true`，並給完整的 argv（錨點指定的 node、封包內的 wrapper、確切參數）。沒有 registry 時回 `allowed: false, conditions_met: true`。`test_78` 照提示原樣執行 argv，經真 wrapper 得到 `RESUMED_UNCHANGED`。
- **同一隔離環境的接手（阻點）。** 同一個環境走完管制、切換、`recover`、接手。切到控制器時，peer／封包門在保留的 `sat-2f7dde62-r7` 回 `CONTROLLER_PACKAGE_IDENTITY`；要讓控制器在這裡正常接手，得有可信的 SAT 原件身分，或改變信任邊界。依指示不放寬 peer 門、不搬原件、不拿另一個 fixture 代替，**列為阻點**。另一個 fixture 的 `test_76`／`test_78` 只算單元流程，不算接手證據。

### #199 第 4 輪退修（第 5 輪 head）

- **未完成的操作不會被關閉。** `UNFENCE_REFUSED` 只代表拒絕，不改變任何狀態，不算關閉。`recover` 要等全部補封成功、全量讀回也通過，才寫 `RECOVERED`；補封或讀回只要有一項失敗，就寫 `RECOVER_UNCONTAINED`，操作維持開啟。演練有覆核中間狀態：解封中斷後再下 `unfence` 會被拒，此時 `verify` 仍列出這筆開啟中的操作；`recover` 讀回失敗後，也仍是開啟。
- **在既有信任邊界內，把首筆寫入綁到這次的執行實例與核准操作。**
  - 持鎖的 wrapper 實例會寫一份 attestation：一個已刪除名稱的檔案，只經由繼承的 fd 4 以唯讀方式傳給子程序，wrapper 自己全程持有。內容記錄：
    - 這個實例啟動時讀到的自身 bytes（必須等於 seal）
    - 授權用的 registry digest 與 realpath
    - entry
    - 通過 `allowed_args` 的確切參數
    - 所持有鎖的 dev/inode
  - 控制器與 fence 寫入前，確認這個 fd 的 inode 確實在持鎖者自己開著的 fd 之中，再逐項比對上列內容與錨點 registry 一致。少了 attestation（`test_without_the_holder_attestation_the_lock_is_not_ours`）時，鎖不算本次操作持有。
  - **仍無法證明**：同一帳號下另一個程序實際執行的是哪份程式碼，要靠更強的信任邊界（例如 root 擁有的安裝）。這會新增正式前提，依指示列為阻點。第 4 輪加上的 root 擁有強制檢查已撤回，只回報 `install_root_owned`，不當作門檻。
- **唯讀提示要對上 registry 的封包位置。** registry 的 `package_dir` 不是本封包時，回 `allowed: false`（`REGISTRY_PACKAGE_DIR_IS_NOT_THIS_PACKAGE`）。提示裡的 wrapper 路徑取自 registry 的 `package_dir`。`test_78` 另外錨定一份 seal 相同、但指向另一個副本的 registry，驗證提示不放行。

### #199 第 5 輪退修（第 6 輪 head）

- **補封後要再全量讀回通過，才能結案。** `unfence` 失敗後補封；只有補封全部成功、而且之後重新做一次全量讀回也通過，才寫 `UNFENCE_FAILED`（結案）。補封不完整，或補封後的讀回沒過，就寫 `UNFENCE_UNCONTAINED`，操作維持開啟，直到 `recover` 成功。演練新增「補封後讀回仍失敗」的情境，驗證會維持開啟。
- **落實已核准的 root 安裝前提，並證明持鎖者執行的內容。**（owner 11/28 23:5x 核准）
  - **安裝前提**：從 `/` 到封包每個檔案，都必須由 root 擁有，群組與其他帳號不可寫。wrapper、控制器 `authorize`、lockcheck 都把這項列為強制條件；不符就拒絕。
  - **執行證據**：全部取自持鎖者本身，沒有新增特權入口。
    - **直譯器映像**：雜湊 `/proc/<holder>/exe`，這是正在執行的 inode 本身，就算路徑被換掉也一樣；結果要等於錨點 registry 的 `node_sha256`。wrapper 啟動時也會自驗 `/proc/self/exe`。
    - **沒有預載**：持鎖者的命令列只能是 `node <wrapper> …`，環境中不能有 `NODE_OPTIONS`；wrapper 自身的 `execArgv` 也必須是空的。
    - **wrapper bytes**：檔案位於 root 擁有的路徑，而且 inode 在持鎖者啟動之前就沒再變動過（ctime ≤ 啟動時間）。因此磁碟上的 bytes，就是 node 啟動時讀進去的那份，而且等於 seal。attestation 裡的 `wrapper_sha256_at_start` 也必須等於 seal。
  - **仍未涵蓋**：控制器與 fence 用的 Python 直譯器，本身不在這套證明之內（它們自行驗證自己）；也沒有核心層級的程式碼量測。正式安裝位置 `/usr/local/lib/jcv-podcast/shared-deploy-lock/releases/<package-sha256>/` 及其寫入授權尚未核准，隔離演練用的是 `/opt`。
- **唯讀提示和 wrapper 用同一套實體路徑規則。** registry 的 `package_dir` 原值必須本身就是實體路徑，而且就是本封包，否則回 `allowed: false`（`REGISTRY_PACKAGE_DIR_NOT_PHYSICAL`／`..._IS_NOT_THIS_PACKAGE`）。`test_78` 另外錨定一份經由符號連結別名指向本封包的 registry，結果不放行。

### #199 第 6 輪退修（第 7 輪 head）

- **同步失敗而未確認的終態，不算結案。** 結案行（`UNFENCED`、`UNFENCE_FAILED`、`RECOVERED`）先寫入並 fsync，接著補一行 `COMMIT`，內容記錄結案行的雜湊，同樣 fsync。重播時，只有後面跟著對應 `COMMIT` 的結案行才算數。
  - **結案行寫入失敗**：例如內容已經看得到，但同步失敗。視為沒有結案，`unfence` 會補封；之後的未結案行就算寫不進去，重播仍判定為開啟。
  - **只有 `COMMIT` 寫入失敗**：`unfence` 已解封並讀回，回 `UNFENCED_COMMIT_NOT_DURABLE`，不再補封。`COMMIT` 看不到的期間，操作維持開啟，直到 `recover`。`recover` 本身則回 `RECOVER_JOURNAL_NOT_DURABLE`，同樣維持開啟。
  - **演練涵蓋**：用合成 fixture 模擬良性儲存故障，跑兩種情境——`UNFENCED` 看得到但未同步、加上補封後讀回失敗、加上未結案行寫不進去；以及 `RECOVERED` 的 `COMMIT` 寫不進去。兩種情境都驗證操作仍開啟，再次 `recover` 才關閉。
- **唯讀提示套用 wrapper 載入 registry 的全部必填條件。** 必填欄位包括：schema v2、`runtime_root`、`package_dir`、`python`、`node`、`node_sha256`、`lock_owner_uid`、`production_lock_module_sha256`、`retained`。缺任一項，就回 `allowed: false`（`REGISTRY_INCOMPLETE_FOR_WRAPPER …`）。`test_78` 另外錨定一份缺 `node_sha256` 的 registry：提示不放行，直接執行 wrapper 也確實在取鎖前回 `REGISTRY_NODE_SHA256`。
- **保留不變**：root 安裝前提與實體路徑檢查。**仍是缺口**：wrapper 實際執行內容的獨立證明、SAT 的可信來源。兩者都沒有改信任邊界，也沒有新增特權入口。

### #199 第 7 輪退修（第 8 輪 head）：持久化與恢復契約

這輪不再疊加「先寫後同步」的標記，改把契約講清楚，寫在 `fence.Journal` 的 docstring：

1. **什麼算一行**：只有以換行結尾的內容才算一行。寫到一半的殘尾不算；下一次寫入前會先把殘尾截掉。
2. **什麼算結案**：結案行後面要接著一行 `COMMIT`，`COMMIT` 內記有結案行的雜湊。`COMMIT` 一定是結案時最後寫下的一行。
3. **依可見內容判斷**：程序看的是寫入後實際讀得到什麼，而不是寫入有沒有拋例外。
   - 結案行本身寫失敗：一律不補 `COMMIT`，判定為 `NOT_CLOSED`。
   - `COMMIT` 拋了例外、但讀得到：判定為 `CLOSED_UNCONFIRMED`，視同結案，不走補封。
   - `COMMIT` 讀不到：判定為 `NOT_CLOSED`。
   - 所以命令回報的結果，與重播看到的狀態，永遠一致。
4. **同步失敗後當機**：只可能丟掉尾端幾行。丟掉的若是 `COMMIT`，操作會從「已結案」退回「開啟」，也就是保留啟動管制的那一邊；`recover` 可重複執行。若連中段都丟了，journal 就讀不出來，所有命令一律拒絕（fail closed，交由 owner 檢查）。
5. **結案期間的訊號**：結案過程中暫擋 SIGTERM／SIGINT／SIGHUP。期間收到的訊號，等判定寫進 journal 之後，才依原本的處置方式送達；因此不會把已結案的操作導進補封分支。

**演練（合成 fixture、良性儲存故障）**

- `COMMIT` 可見但同步失敗：`unfence` 回 `UNFENCED`／`CLOSED_UNCONFIRMED`，沒有補封，`verify` 判定已結案；`recover` 同理。
- `COMMIT` 寫入後立刻收到 SIGTERM：訊號延到判定之後才送達，程序以 143 結束；結案結果成立，沒有補封。
- `COMMIT` 寫到一半：殘尾不算一行，操作未結案，封鎖補回；之後以 `UNFENCE_FAILED` 加 `COMMIT` 正常結案。
- 沿用的情境：`UNFENCED` 未同步、`COMMIT` 寫不進去，兩者都維持開啟，直到 `recover`。

**唯讀提示的 `lock_owner_uid`**：檢查規則與 wrapper 的 `Number.isSafeInteger` 一致。bool 不算；整數值的浮點數（例如 `1000.0`）算；只接受 |v| ≤ 2^53−1。`test_78` 補驗：`2**53+1` 時提示不放行，wrapper 也在取鎖前回 `REGISTRY_OWNER`。

### #199 第 9 輪窄修（僅 `recover`；不是完整 `unfence` 修復）

依 `plans/jcv-podcast-JP-107-journal-r9-plan.md` 第 1、2 項，只修 `recover`。`unfence` 的契約、journal 格式、信任邊界都沒改，也沒有新增標記。

1. **補封依據**：`recover` 只依同一操作自己的可信紀錄補封，也就是它的 `FENCED` 行，加上 `FENCE_INTENT` 記下的目錄身分。journal 這時就算寫不進去（例如 `RECOVER_START`、`REFENCED`），也照樣先改權限位元，寫不進去的行記在 `journal_problems`。
2. **結案前依序確認四件事**，任何一項未過都不結案：
   - 整批實際受管制：目錄身分相符、權限是 `0000`、非 root 帳號無法開啟啟動檔；
   - journal 與各受封目錄所在的檔案系統，`syncfs(2)` 全部沒有錯誤；
   - 全量讀回通過；
   - `RECOVERED` 與 `COMMIT` 都寫入並同步，過程沒有任何錯誤。
   未全部確認時，依情況回 `RECOVER_UNCONTAINED`（列出未受管制的入口）、`RECOVER_SYNC_FAILED`、`RECOVER_READBACK_FAILED` 或 `RECOVER_NOT_CONFIRMED`，exit code 都是 3。操作維持開啟，或交由下一個持鎖程序重新確認。
3. **結案的接受條件**：
   - **重播**：`RECOVERED` 結案只有在「現場仍顯示本操作的封鎖全部在位」時才成立；現場不符就回到開啟。
   - **持鎖命令**：`apply` 與 `unfence` 依賴 `RECOVERED` 之前，會自己重新確認一次（受控狀態加 syncfs），不符就拒絕，回 `RECOVERED_NOT_RECONFIRMED`。
   - **唯讀 `verify`**：只回報當下可以證明的狀態。

**新程序接手驗收**（合成 fixture、隔離 Linux 下的良性 I/O 失敗；同步失敗是真的沒有同步就回報 EIO，不是同步完才拋錯）：

| 情境 | `recover` 結果 | 接手程序看到的狀態 |
|---|---|---|
| `COMMIT` 的 fsync 失敗 | `RECOVER_NOT_CONFIRMED`（`CLOSED_UNCONFIRMED`） | 封鎖在位，重播依現場判定 |
| `RECOVERED` 的 fsync 失敗 | `RECOVER_NOT_CONFIRMED` | 操作開啟 |
| syncfs 回錯 | `RECOVER_SYNC_FAILED` | 操作開啟 |
| `REFENCED` 等行寫不進去 | `RECOVER_NOT_CONFIRMED`（權限位元已補回） | 操作開啟 |

以上四種情境，新程序的 `recover` 都會重新確認並結案，之後才能 `unfence`。另驗一種情況：`RECOVERED` 結案後現場遺失一個封鎖位元（模擬當機丟掉 mode 變更）。此時操作回到開啟，`verify` 失敗，`apply` 被拒，新程序 `recover` 補回並結案。

**仍 HOLD**：完整 `unfence` 需要一套能跨中斷維持啟動管制的方案；`unfence` 的 `CLOSED_UNCONFIRMED` 這輪未處理。wrapper 實際執行內容、SAT 獨立來源也都還沒驗。

### #199 第 10 輪（只動 `recover` 的三項）

1. **一套共用的當前狀態（`fence.op_state`）。** 命令、重播、掃描、`verify` 都改用同一個函式判斷狀態。依序讀取生命週期行，結案行要有 `COMMIT` 才算數，分成四種狀態：
   - `APPLIED`：本操作 `FENCED` 過的目錄都由它持有。
   - `OPEN`：逐一看各目錄的紀錄行決定。
   - `FENCED_CLOSED`：已提交的 `RECOVERED` 或 `UNFENCE_FAILED`。全部目錄都算重新持有，之前的 `RESTORED` 不再沿用。
   - `RELEASED`：已提交的 `UNFENCED`，本操作不再持有任何目錄。
   對 `recover` 的影響：已 `RELEASED` 的操作直接拒絕（`OPERATION_RELEASED`）；目標目錄若現在由其他操作持有，也拒絕（`HELD_BY_ANOTHER_OPERATION`）。`REFENCED` 寫不進去並不影響判斷，因為結案本身就代表「全部封鎖已補回」。
2. **沒確認的結案不放行。** 只要操作是 `FENCED_CLOSED`，`apply` 與 `unfence` 在依賴它之前，都要自己把確認重做一遍：受控狀態、綁定到受封 inode 的同步、整份 registry 的全量讀回。任一項不過就拒絕（`RECOVERED_NOT_RECONFIRMED`）。重播只有在現場封鎖仍然在位時，才採認這筆結案。
3. **同步要涵蓋實際受封的 inode。**
   - 本輪改過權限位元的目錄：改動前先開一個同 inode 的可讀 handle，改完直接 fsync 這個 inode，錯誤一律記下。
   - 每個受封 inode：對它的上層目錄做 syncfs，但只有上層與受封目錄在**同一裝置**時才採認。受封目錄本身若是掛載點，回 `SYNC_SCOPE_NOT_PROVEN`。
   - journal 所在的檔案系統也一併做 syncfs。

**驗收**（合成 fixture、隔離 Linux 的良性故障；同步失敗是真的沒有同步，就直接回 EIO）：

- **inode fsync 失敗**：回 `RECOVER_SYNC_FAILED`，操作保持開啟，由新程序接手完成回復。
- **`COMMIT` fsync 失敗**：回 `RECOVER_NOT_CONFIRMED`。重播看得到這筆結案，但在全量讀回壞掉（timer 漂移）期間，後續的 `apply` 和 `unfence` 都拒絕（`RECOVERED_NOT_RECONFIRMED`），也沒有建立新的操作。修好之後，新程序重新確認並完成回復。
- **其他同步或寫入失敗**：`RECOVERED` fsync、syncfs、`REFENCED` 寫入失敗，延續上輪的驗收。
- **掛載點邊界**：受封目錄是 tmpfs 掛載根時（sudo，限隔離 VM），`recover` 回 `RECOVER_SYNC_FAILED`／`SYNC_SCOPE_NOT_PROVEN`，封鎖保持在原位。

### #199 第 11 輪（只動 `recover`）

1. **重播的起點改成最近一次確認過的整批狀態。** `op_state` 以最後一筆已提交的結案作為基準：`RECOVERED`／`UNFENCE_FAILED` 代表全部已封的 id 都還持有，`UNFENCED` 代表全部釋放。只重播基準之後的紀錄行；被確認結案取代的舊 `RESTORED` 不會再生效。
   - 演練情境：補封時，某個 id 的 `REFENCED` 沒寫進去，但 `RECOVERED` 成功結案；之後下一次 `UNFENCE_START` 讓操作重新開啟，該 id 仍判為「受封」。
2. **`RECOVER_START` 加入開啟事件。** 回復一開始，操作就轉為開啟；在已提交的 `RECOVERED` 出現之前，`apply` 與 `unfence` 都會拒絕。
   - 演練情境：從 `APPLIED` 開始回復，寫完 `RECOVER_START` 就中斷。此時 `apply` 回 `OPEN_OPERATION_PRESENT`，`unfence` 回 `OPEN_RUN_RECOVER_FIRST`；由新程序確認回復完成後，下一筆 `apply` 才會成功。
   - `RECOVER_START` 寫不進去時，權限位元仍照樣先補回。之後重播仍是 `APPLIED`，也就是「全部受封」，與現場狀態一致。
3. **同步改由描述元本身決定。** 先以 `O_PATH` 開啟受封 inode，核對它就是紀錄中的那一個 inode；被 syncfs 的上層目錄描述元，也要回報相同的 `st_dev`，否則判 `SYNC_SCOPE_NOT_PROVEN`。journal 目錄同樣用描述元做 syncfs。
   - 補封前若無法取得可讀描述元，仍先補封，同步則記為失敗，不再在 chmod 之前中止。
   - syncfs 改走模組層 `_syncfs`，演練改從這裡注入故障。
4. **同一 fixture 的正常路徑。** `APPLIED` → `recover`（`RECOVER_START` 開啟，確認後的 `RECOVERED`＋`COMMIT` 結案）→ 下一筆 `apply` 成功。

### #199 第 12 輪（只修 `recover`）

1. **`RECOVER_START` 先落盤，才開始補封。** 這一行要寫入且同步、過程沒有任何錯誤，才會動第一個位元；做不到就不動任何東西，直接拒絕（`RECOVER_START_NOT_RECORDED`）。若這行看得到但同步失敗，操作照樣算開啟。另外，任何一筆操作還沒確認（回復或解封做到一半），其他操作的 `unfence` 也會一併拒絕（`OPEN_OPERATION_PRESENT`）；`apply` 原本就會拒絕。
2. **描述元查核失敗時安全收手，不誤報。** 可讀 handle 的開啟或 `fstat` 只要有一步失敗，就放棄這次精確 fsync。封鎖仍經由已核對身分的 O_PATH 描述元補回，同步則記為失敗，結果回 `RECOVER_SYNC_FAILED`，不會回報「已同步」。若連 O_PATH 描述元本身都核對不過，就不動這個目錄，記為 `REFENCE_FAILED`。
3. **同一 fixture 的正常流程逐步讀回。** `verify` 新增 `operations` 欄位，回報每筆操作的生命週期。演練在同一 fixture 依序讀回：`apply` 回 `APPLIED`（drain `PROVEN`）→ `recover` 確認，生命週期為 `FENCED_CLOSED` → 下一筆 `apply` 回 `APPLIED`，且 `verify` 回 `VERIFIED`。
   - 這兩次 `apply` 是在全新的 PID namespace 裡執行（`sudo unshare --pid --mount-proc` 之後立刻用 `setpriv` 降回本帳號），讓 drain 掃描看到的每個程序都能檢查。
   - 在一般主機上以非 root 執行時，root 的程序無法檢查，drain 無法證明，所以仍會回 `FENCED_DRAIN_INCOMPLETE`。這屬於 root 管制的缺口，已列入。
   - 本流程不把 `FENCED_DRAIN_INCOMPLETE` 當成通過。

### #199 第 13 輪（只修 `recover`）

1. **讀回失敗不再抹掉本次變更與同步失敗的紀錄。** `refence` 對每個 inode 都記錄三件事：權限位元是否改過、精確 fsync 是否成功、fsync 失敗的 errno。這三項放在 try 區塊外，所以即使之後讀回失敗（例如 O_PATH 的 `fstat` 出錯），`REFENCE_FAILED` 的結果也會帶著 `changed`、`inode_fsync` 和 `fsync_errno`。
2. **`sync_bound` 照這些紀錄判斷同步。** 位元改過但沒有確認 fsync 的，回 `INODE_FSYNC_FAILED`；其他沒有以 `REFENCED` 結束的，回 `REFENCE_NOT_CONFIRMED`。
3. **結案判定新增一條：** 本次每一筆補封都必須以 `REFENCED` 結束。只要有同步失敗或補封未確認，就不會回 `RECOVERED_FENCES_KEPT`，而是依序回 `RECOVER_SYNC_FAILED` 或 `RECOVER_REFENCE_FAILED`；操作維持開啟，交給新程序重新確認。
4. **演練情境 `recover-fsync-then-readback-fail`：** 同一次回復中、同一筆補封，先讓精確 fsync 發生良性 EIO，接著讓補封後讀回的 `fstat` 也發生 EIO。預期結果：
   - 回 `RECOVER_SYNC_FAILED`；
   - 該筆結果為 `REFENCE_FAILED`，`changed` 為 true，`inode_fsync` 為 false，`fsync_errno` 為 5；
   - `sync_failures` 含 `INODE_FSYNC_FAILED`；
   - 不結案；
   - 新程序正常接手並確認，之後 `unfence` 成功。

## 5. 操作與回退草稿（未核准、無時段，不執行）

1. owner 從正式盤點產出 registry v2：入口全集；保留入口的 argv、檔案、相依和確切允許參數（控制器 entry 含 `resume-unchanged`）；退役批次；`requires_root`／`dependency_of`；六個 timer 單元檔；`package_dir`、`python`、`node`；BASE 鎖模組 SHA。
2. root 寫信任錨點 `/etc/jcv-podcast/jp107-anchor.d/<registry SHA-256>.json`，綁定 registry 和控制器 `seal.json`。
3. root 依已核准的前提安裝封包：從 `/` 起每一層都由 root 擁有，檔案 `0444`、目錄 `0555`。正式位置（提案為 `/usr/local/lib/jcv-podcast/shared-deploy-lock/releases/<package-sha256>/`）與寫入授權**尚待核准**。registry 須含 `node_sha256`，也就是正式 node 映像的 SHA-256。
4. `fence.py verify`（唯讀）。
5. 每一批跑一次 `... --entry jp107-fence -- apply --batch N --state-dir S --operation-id op-bN`：先封，再等在途程序收尾。結果是 `APPLIED`，或 `FENCED_DRAIN_INCOMPLETE`（exit 4，不算成功，封鎖保留）。
6. 保留入口一律經 `deploy-staged.mjs --entry <id>` 啟動。
7. **失敗回復**：`... -- recover --state-dir S --operation-id op-bN`，從不解封。
8. **撤銷退役**（owner 另外核准，不屬於回復）：`... -- unfence ...`。
9. **停止條件**：缺錨點、封包不符或不是 root 擁有的安裝、鎖忙、相依不符、排空逾時或無法證明、讀回不符、程序鏈收尾無法證明（exit 72）、有未收尾的操作。任一出現就停在原狀態，管制不解除。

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

# JP-106｜正式機舊部署入口互斥設計（候選，NO-GO）

狀態：**候選設計，正式變更 NO-GO。** 本票只有設計與隔離 fixture 驗收。沒連正式機、沒改 #196、沒建索引、沒讀 `.env*` 或憑證，也沒產出可直接部署的請求。

推薦：**先保全原件、逐一退役舊部署入口，再讓仍保留的正式寫入入口共用一把全主機部署鎖。** 兩者缺一不可。只做全域鎖，舊入口不會遵守（fixture `test_02`）。只做退役，下一個新入口仍會回到各 attempt 各用一把鎖的狀態（`test_01`）。

依據：
- JP-105 盤點回執 `prod-requests/done-jcv-podcast-jp105-legacy-attempt-inventory.md`（11/28 09:14，READ_ONLY writes 0）
- BASE 回執 `prod-requests/done-jcv-podcast-jp105-v9-readonly-followup.md`（08:15）
- JP-106 補件 `prod-requests/jcv-podcast-jp106-legacy-entry-readonly.md`：寫本文時**還沒有 `## 結果`**
- `git show 4eedd5ee:deploy/prod-controller/controller.py`，即 #196 當時的 head，用來核對 rollback、quiesce gate 與 `PeerLocks` 的寫法
- 計畫 `tools/briefs/plans/jcv-podcast-JP-106-plan.md`

## 1. 已知入口

「仍可寫」指仍可能變更正式機的程式、unit、config、pin 或 state。只要沒有證據排除，就算仍可寫。

| # | 入口 | 已知（出處） | 鎖契約 | 操作角色／授權 | 放行前缺項 |
|---|---|---|---|---|---|
| 1 | `preflight-narrow-20261112-2ce3ba0c-v3` | `DRAINED`，schema v1，chenkuichen 700（09:14） | `v3.command.lock` | 未知（正式機沒有 runbook 或操作收據） | 誰能手動跑。`DRAINED` 後能否直接 install。退役的授權人 |
| 2 | `jp58-d561f472-v5` | `ROLLBACK_FAILED`，controller `eae18afb…`（09:14） | `v5.command.lock` | 未知 | 同上 |
| 3 | `jp58-d561f472-v4.command.lock` | 孤兒鎖，沒有目錄（09:14） | — | — | 原地保留，不清。登錄成 `KEPT_ARTIFACT` |
| 4 | `p3-120da3cd-v9` | `ROLLBACK_FAILED`，seal、inventory、archive 都與 state 相符（08:15），controller `7eea225a…` | `v9.command.lock` | 未知 | 同 1 |
| 5 | `sat-2f7dde62-r7` | 現行 BASE 當初的部署入口，state 屬 root，讀不到（09:14） | `sat-2f7dde62-r7.controller-lock`（root）加 `TICK_LOCK` | 未知 | root 唯讀取證。現行服務是否依賴它 |
| 6 | `sat-2f7dde62-r7-recover` | 有 `contract.json`、`recovery.py`，state 讀不到 | 同 5 | 未知 | 是否仍是獲准的 BASE 恢復入口 |
| 7 | `deploy-staging/sat-2f7dde62-r7` | BASE 的 staging 副本，manifest 與 sealed 一致（08:15） | 未知 | 未知 | 是否被現行服務或恢復流程引用。依賴釐清前不搬 |
| 8 | codex43、codex76 | root 700，讀不到 | 未知 | 未知 | JP-106 補件 |
| 9 | codex45/46/48/49/60/68/68r4/68r5/69 | 各有 `rollback.py`（root 700）、`restore.tar.gz` | 未知 | 未知 | JP-106 補件 |
| 10 | `prod-data-recovery-20261104-edcfbbea` | `rollback.py` 71 KB，屬 root | 未知 | 未知 | JP-106 補件 |
| 11 | `lock-recovery/codex47-2727450` | root 700 | 未知 | 未知 | JP-106 補件 |
| 12 | `deploy-staging/` 其他 codex 副本 | 只知道名稱 | 未知 | 未知 | 是否含可執行的控制器 |
| 13 | #196 的 `p3-120da3cd-v9r2`（尚未部署） | 自己的 `command.lock`，session 內另持有所有現存的 `*.command.lock`（`PeerLocks`） | 甲系，新增 peer 持有 | release owner | 見 §2 |

**範圍邊界（列出，不下結論）**

- **相鄰入口，非 P3 部署入口。** 09:14 快照看到 `vm-deploy-webhook.mjs`，HA 判為無關。依 mac 上 P1 checkout（`portfolio-dashboard@caa7535ec`，可能與正式機不同）的靜態讀碼：它是 P1 的 pm2 部署 webhook，會跑 `deploy/sync-nginx-podcast-cron.sh`，經 sudoers 改寫 `/etc/nginx/snippets/podcast-cron-location.conf`。它不寫 P3 的 runtime、unit 或 deploy-backups。是否算進「可變更 P3 正式路由的入口」，交 P1 asst 確認；本票不改 P1。
- **repo 端準備工具。** `deploy/install-drive-feed.py`、`install-ig-patrol.py`、`prepare-*.py` 自稱只準備、不啟用。有沒有在正式機被當成寫入入口用過，沒有證據。
- **runtime lane 不在本範圍。** production tick、release 等 lane 對正式資料的寫入，由既有的 `.production-tick.lock`、advisory lock（`producer.lock`、`drive-receive.lock`）與 quiesce 管。本設計的全域鎖只管「改變安裝內容」的部署、回退與恢復入口，不取代 runtime 的鎖。

以下幾項都不能拿來證明入口已退休或已互斥：
- 沒有 timer、unit 或 crontab 引用
- 一次快照裡沒有 controller 程序
- 檔案 owner 是誰（owner 不等於操作授權）
- 狀態是 `DRAINED`

classifier 把這幾項記成 non-evidence（`test_16`）。

## 2. 現行鎖契約與缺口

| 契約 | 誰用 | 能證明的範圍 | 證明不了的 |
|---|---|---|---|
| 甲：`<attempt>.command.lock`，用 `open('a')` 加 `flock` NB | v3、v5、v9、#196 | 同一個 attempt 一次只有一個命令 | 不同 attempt 拿不同的鎖，彼此不互斥（`test_01`）。鎖檔被刪後，`open('a')` 會建新 inode |
| 甲＋peer 持有（#196 `PeerLocks`） | #196 session | session 期間，鎖檔還在、且照自己 attempt 名取鎖的甲系舊控制器進不來（#196 已用真舊 v9 實測） | 乙系與 codex `rollback.py` 不在甲系。鎖被清後重建，就分裂成兩個 inode。只有新版單方面遵守 |
| 乙：`sat-2f7dde62-r7.controller-lock`（root）加 `TICK_LOCK` | SAT、recover | SAT 與 recover 彼此互斥（依回執，未讀原碼） | 與甲系互不相通。使用者權限的控制器不能，也不應去持有 root 的鎖 |
| 未知 | codex43–76、prod-data-recovery、lock-recovery | — | 全部未知 |

結論與 #196 §9 一致：**正式機上沒有一把涵蓋所有部署入口的共同鎖。**

## 3. 推薦設計

### 3.1 入口登錄（封閉集合）

deploy-backups 一層的每個名稱，以及 owner 確認的每個其他部署入口，都要登錄成以下四類之一：

- `RETAINED_GLOBAL_LOCK`：保留，且程式已證實會取全域鎖。以 controller SHA 對照已審過的版本。
- `RETIRED`：已依 §3.3 保全並退役，原位置不得再出現。
- `KEPT_ARTIFACT`：原地保留、從不開啟的檔案，例如退役 attempt 的舊 `command.lock`。
- `LEGACY_PENDING_RETIREMENT`：還沒退役的舊入口。登錄時附上它的鎖檔名；鎖契約未知就填空。只要它還在原位，一般持鎖者一律拒絕（`LEGACY_ENTRY_PRESENT`，`test_21`）。只有 §6 的 fence 能在它旁邊作業。

規則：
- deploy-backups 裡沒登錄的名稱，一律拒絕（`UNKNOWN_ENTRY`，`test_06`）。
- 呼叫者本身也要是登錄內的 `RETAINED_GLOBAL_LOCK`。沒登錄、或屬其他類別的呼叫者，在取鎖前就拒絕（`CALLER_NOT_RETAINED`，`test_20`）。
- 登錄要有 owner 的唯讀回執，宣告「已涵蓋全部入口」，才算封閉。回執只認本份登錄：回執記下登錄內容的 SHA256（`registry_sha256`，以排序後的 JSON 計算）。登錄在回執之後被改過，報 `ATTESTATION_MISMATCH`。以下情況都在取鎖前拒絕（`test_20`、`test_37`）；classifier 同樣判定（`test_15`）：
  - 沒有回執，或回執讀不到（`ENTRY_SET_NOT_CLOSED`、`ATTESTATION_UNREADABLE`）
  - 回執沒宣告封閉（`ENTRY_SET_NOT_CLOSED`）
- 保留入口在登錄裡要記下自己的 `controller_sha256`。呼叫者取鎖時，要拿自己的執行檔來比 SHA。以下情況都在取鎖前拒絕（`test_37`）：
  - 沒登錄 SHA，或沒提供執行檔（`CALLER_IDENTITY_MISSING`）
  - SHA 不符（`CALLER_IDENTITY_MISMATCH`）
- 登錄名稱與舊鎖名稱只接受單層的一般名稱，不能含 `/`、不能以 `.` 開頭（`REGISTRY_INVALID`，`test_35`）。

### 3.2 全域部署鎖契約

參考實作：`deploy/legacy-exclusion/exclusion_model.py` 的 `GlobalDeployLock`。

fixture 邊界分兩層：
- **直接傳入的路徑**：backups、登錄檔、回執、控制器、log、ready 檔、封存、副本根目錄、還原目錄、manifest，都要在開始任何讀寫前通過 fixture 邊界，路徑上沒有 `.jp106-fixture` 就拒絕（`test_11`、`test_19`、`test_36`）。
- **衍生的路徑**：由登錄或 backups 推出的路徑，包括入口目錄、`state.json`、操作紀錄、暫存檔、舊鎖。這些必須是 backups 內的單層名稱，而且解析後仍落在 backups 內，否則報 `PATH_ESCAPES`。讀取目標必須是一般檔：symlink 不跟隨，直接拒絕（`test_32`、`test_33`、`test_35`）。
- 暫存檔一律以 `O_CREAT|O_EXCL|O_NOFOLLOW` 建立。已有同名檔或 link 時拒絕（`TMP_EXISTS`，`test_34`）。log 與 ready 檔用 `O_NOFOLLOW` 寫入，最後一層是 link 就拒絕（`HARNESS_PATH`，`test_44`）。

1. **固定路徑，事先佈建。** 鎖檔是一般檔，nlink 1，由佈建一次建立。各入口只用 `O_RDONLY|O_NOFOLLOW` 開啟，不建立、不寫、不 chmod、不 unlink。鎖不存在、是目錄、是 symlink、有 hardlink 或讀不到，都在寫入前拒絕，而且不會順手建立鎖檔（`test_05`）。
2. **`flock(LOCK_EX|LOCK_NB)`。** 鎖忙就拒絕（`LOCK_BUSY`），不排隊後自行繼續（`test_03`）。
3. **取鎖後與每次寫入前，核實鎖由自己的 fd 持有。** 依序檢查四件事：
   - 自己的 fd 仍開著，且指向同一個 inode
   - 路徑仍指向那個 inode（一般檔、nlink 1）
   - 另開一個 open file description 取 `LOCK_NB` 必須失敗，表示有人持有
   - 在自己的 description 上再取一次 `LOCK_EX|LOCK_NB` 必須成功。若持有者是別的 description，這一步會失敗，表示鎖不是自己的

   以下情況都在寫入前停下：
   - 鎖已遺失（`LOCK_NOT_HELD free`，`test_22`）
   - fd 已關（`LOCK_NOT_HELD closed`，`test_22`）
   - 鎖被別人拿走（`LOCK_NOT_HELD other`，`test_38`）
   - 鎖檔被換掉，例如誤清後重建（`LOCK_REPLACED`，`test_09`）

   殘餘限制：flock 沒有查詢持有者的介面。若在第三步與第四步之間，別人剛好釋放鎖，第四步會把鎖重新拿回。這種「曾經遺失又拿回」的情況，只靠檢查偵測不到。所以契約另外規定：持鎖者在 close 前絕不 `LOCK_UN`，fd 也不交給別人。
4. **先記錄操作，才開始工作。** 持鎖者的第一筆寫入，是主機層的操作紀錄 `.jcv-deploy-operation.json`（`STARTED`）。最後一筆寫入是它的終態，寫完才釋放鎖。fixture 的 log 與 ready 檔也走同一套守衛：仍持有鎖，而且已寫過紀錄。紀錄寫入前，任何建目錄或寫檔都拒絕（`OPERATION_NOT_RECORDED`，`test_23`、`test_39`）。`test_39` 逐一記下寫入順序：第一筆是 `STARTED`，最後一筆是 `DONE`，中間的 log、建目錄、state、ready 與最後一筆 log，都在這兩筆之間。
5. **讀任何 state 前，先核前提**：
   - 登錄涵蓋 deploy-backups 的全部名稱
   - `RETIRED` 的項目已不在原位
   - 主機操作紀錄若存在，須已到終態
   - 保留入口只要建過目錄，就算開始過。開始過的入口都要有 state，且已到終態：`DEPLOYED_VERIFIED`、`ROLLED_BACK`、`RESUMED_UNCHANGED`、`DONE`。有目錄卻沒有 state，報 `STATE_MISSING`（`test_25`）

   `DRAINED`、`ROLLBACK_FAILED`、`INSTALLING`、`STARTED` 都不算完成（`test_08`）。持鎖者中斷時，核心會放掉 flock，但未到終態的紀錄仍會擋下下一筆，直到 owner 審查並記錄結果：
   - 在操作紀錄之後、建入口目錄之前中斷：`test_24`
   - 寫了 `INSTALLING` 之後中斷：`test_07`
6. **持鎖期間**：從操作紀錄寫入前，到最後一次寫入（操作紀錄的終態）為止，中間不釋放（`test_04`）。
7. **不清鎖、不改舊 state 或 journal。** 舊鎖登錄成 `KEPT_ARTIFACT` 原地保留，全程不開啟；`test_10` 核對 inode、size、mode、mtime 都沒變。
8. **root 的入口也要取同一把鎖。** 如果保留 SAT recover，它必須改成取這把鎖，或退役。不在使用者權限的控制器裡持有 root 的鎖。

第 5 項的終態檢查，在 inode 分裂時也是第二道防線。`test_09`：鎖檔被換掉後，B 拿得到新 inode 的 flock，但仍被 A 未收尾的操作紀錄擋下。它只是補強，不能取代「不清鎖」。

### 3.3 保全原件後退役

參考實作：`verify_retirement`。

1. **搬動前**：對原目錄取完整 manifest，包括每個路徑的型態、mode、uid、gid、size、SHA256 與 symlink 目標，不跟隨 symlink。回執另附控制器的 SHA。
2. **同檔案系統內 rename** 到退役容器，保留 inode、mode、owner 與 mtime。不複製後刪除，不重新打包。
3. **退役容器本身擋住執行。** 由不同於操作者的 owner（正式機上是 root）持有，mode 0700。原因：v9 控制器（`git show 914b51c9:deploy/prod-controller/controller.py` 第 183 行）把路徑寫死成 `~/.local/state/jcv-podcast/deploy-backups/<ATTEMPT>`，不跟著檔案位置走。搬走的副本若被直接執行，會回原路徑找 state；找不到時，可能在原路徑開一個全新的 attempt。其他舊控制器沒讀到原碼。只搬目錄、記 SHA，不算退役（`CONTAINER_ACCESSIBLE`，`test_14`）。
4. **退役後要核對以下項目**：
   - 原路徑已不存在
   - 封存內容與搬動前的 manifest 逐項相同
   - owner 提供的副本位置清單（例如 `deploy-staging/`）中，沒有任何與已知控制器同 SHA 的一般檔。不看執行位元，因為 `python3 controller.py` 不需要執行位元也能跑
   - 控制器身分從搬動前的 manifest 取得：用 `controller_paths` 指到 manifest 裡的檔案，其 SHA 必須與宣告的控制器 SHA 完全相同（否則 `CONTROLLER_IDENTITY_MISMATCH`，`test_40`）
   - 還原到空的 fixture 目錄後，manifest 相同

   結果見 `test_12`～`test_14`。以下任一情況都不算通過，維持未驗：
   - 沒給副本清單（`COPY_INVENTORY_MISSING`）
   - 沒做還原（`RESTORE_NOT_VERIFIED`）
   - 沒有控制器 SHA（`CONTROLLER_IDENTITY_MISSING`）
   - 副本位置讀不到（`COPY_ROOT_UNREADABLE`、`COPY_SCAN_UNREADABLE`）
   - 副本位置就是封存本身或在封存之內（`COPY_ROOT_IS_ARCHIVE`）；清單裡沒有任何實際掃到的位置（`COPY_INVENTORY_NOT_SCANNED`）

   見 `test_13`、`test_26`、`test_40`。
5. 操作授權由 owner 撤除，並有回執。現行服務若依賴原件（例如 SAT staging），不得退役（`CURRENT_SERVICE_DEPENDS`，`test_17`）。

### 3.4 與 #196 的關係（不改 #196）

#196 的 `PeerLocks` 是甲系內的補強。在全域鎖之下：
- #196，或它之後的新控制器，要改成取全域鎖。另開票、另審，本票不動。
- 已退役的甲系 attempt 不再需要 peer 持有。
- 乙系與 codex 入口只能退役或改取全域鎖。

#196 若在全域鎖佈建前上線，§2 的缺口照舊存在。

## 4. 資料保留

保留不動：
- controller、封包、seal、`inventory.json`、`restore.tar.gz`
- 舊 state.json 與 journal
- 所有舊 `.command.lock`、`.controller-lock`，包括孤兒鎖 v4
- 六支現行 timer 與它們的 unit

退役只改位置與容器權限，不改內容。任何一項核對不符，就停在原位等 owner 裁定。

## 5. 互斥驗收

| 項目 | 離線（本票，fixture） | 實機（另案，需核准） |
|---|---|---|
| 模型 I/O 都受 fixture 邊界限制；衍生路徑不得逃出 backups、不跟隨 link | `test_11`、`19`、`32`～`36`、`44` PASS | — |
| 只接受登錄內、且入口集合已封閉的保留呼叫者；回執綁定本份登錄，呼叫者 SHA 相符 | `test_20`、`21`、`37` PASS | 登錄由 owner 回執封閉 |
| 寫入前核實鎖由自己持有；操作紀錄是第一筆與最後一筆寫入 | `test_22`、`23`、`38`、`39` PASS | — |
| 兩個正常工作不重疊 | `test_03` PASS | 只在核准的窗口內，用無寫入的探針核鎖忙。不在正式機跑雙寫 |
| 鎖忙、鎖不可用、未知入口都在寫入前拒絕 | `test_03`、`05`、`06` PASS | preflight 唯讀列出登錄差異 |
| 持鎖中斷後，未收尾就不放行 | `test_07`、`08`、`24`、`25` PASS | 讀回各保留入口的 state 終態 |
| 不提前釋放 | `test_04` PASS | — |
| 鎖被換掉後停下 | `test_09` PASS | 讀回鎖檔 inode，與佈建紀錄比對 |
| 退役的保全與還原；缺證或只掃封存時維持未驗 | `test_12`～`14`、`26`、`40` PASS | 每批讀回原路徑、容器、manifest 與還原對照 |
| 封存、切換、回退都在 fence 內進行；回退沒證回原狀就不寫終態 | `test_27`～`31`、`41`～`43` PASS | 每批的 fence 由具權限的 owner 持有 |
| 舊入口不受新版約束（缺口重現） | `test_01`、`02` PASS | — |
| 證據分類 | `test_15`～`18` PASS。以 09:14 回執為輸入，判 NO-GO，共 20 項加集合未封閉 | 補件回來後重跑 classifier |

## 6. 可逆順序（草稿，未核准，不可直接執行）

只列順序與停止條件，不附可貼上的指令。每一步都要另寫正式請求並經核准。

**fence（封存、切換、回退共用的前提）**

參考實作：`Fence`、`retire_under_fence`、`switch_under_fence`。從封存開始、經切換，到任何回退結束，全程都在同一個 fence 內，中間不釋放：

- 持有全域鎖。
- 持有每個仍在原位、鎖契約已知的舊入口鎖：甲系的 `<attempt>.command.lock`，以及乙系的 `.controller-lock`。鎖檔只用唯讀方式開啟，不建立、不寫入。乙系鎖屬 root，fence 由具權限的 owner 持有，不在使用者權限的控制器裡持有。
  - 舊入口若正在持有自己的鎖，fence 在任何搬動前拒絕（`LEGACY_LOCK_BUSY`，`test_27`）。
  - fence 持有期間，舊入口與新的保留入口都起不來（`ATTEMPT_LOCK_BUSY`、`LOCK_BUSY`，`test_28`）。
- 鎖契約未知的舊入口，例如 codex `rollback.py`、`prod-data-recovery`、`lock-recovery`，鎖擋不住。要有 owner 回執證明兩件事，缺一項 fence 就拒絕（`START_CONTROL_UNPROVEN`、`IN_FLIGHT_UNPROVEN`，`test_30`）：
  - 新啟動已受控，例如操作授權暫停
  - 在途工作已退出（`in_flight_exited`）
- 每次搬動前、搬動後與回退前後，都核實 fence 仍持有全部鎖。
- 進入 fence 後，先核搬動前的 manifest 沒有漂移，再寫操作紀錄。核對失敗時，在同一個 fence 內 rename 回原位，並讀回 manifest（`ROLLED_BACK`，`test_29`）。
  - 核對過程拋錯，也一樣回退（`VERIFY_ERROR`，`test_41`）。
  - 回退後若與搬動前的 manifest 不符，或回退本身失敗，不寫 `ROLLED_BACK`，改寫非終態的 `ROLLBACK_FAILED`。之後所有持鎖者，包括下一個 fence，都會被擋下，等 owner 裁定（`test_42`）。
  - 中途中斷時，未收尾的操作紀錄同樣擋下之後所有持鎖者（`test_31`）。
- 切換（步驟 4）同樣在 fence 內進行。流程是：先核目前的 SHA（不符就報 `PRE_SWITCH_DRIFT`，不寫紀錄）、寫紀錄、替換、核對。核對失敗或拋錯時，在同一個 fence 內寫回舊位元組。SHA 確認回到舊值，才寫 `ROLLED_BACK`；否則寫 `ROLLBACK_FAILED`。切換期間，舊入口與保留入口都起不來（`test_43`）。

**步驟**

1. **補證。** 等 JP-106 補件的 `## 結果`。另由 release owner 書面確認：
   - 哪些入口保留
   - 實際操作角色與授權
   - SAT staging 與 recover 的依賴
   - 鎖契約未知的入口如何控管新啟動、如何確認在途工作已退出
   - 登錄已封閉

   任一項缺，就停在本文。
2. **佈建全域鎖檔。** 新增一個空檔。可逆：刪除前確認沒人持有。這一步不改任何入口。
3. **逐項退役，每批一個入口，都在 fence 內。** 先核 manifest，再寫操作紀錄，在同檔案系統內 rename 進 root 0700 容器。接著核對原路徑、封存、副本清單與還原，並讀回六支 timer 的基線。
   - 若核對不符、權限或引用出現非預期變化、或 timer 漂移，在同一個 fence 內依前置清冊 rename 回原位並讀回，之後才釋放 fence。
   - 若還原會重新打開一個沒證明互斥的入口，就維持封存，交 owner 裁定。
4. **保留入口改取全域鎖**（另票、另審）。切換本身也在 fence 內進行。部署前再跑一次 classifier。
5. **正式互斥放行。** 同一份回執要證明四件事：
   - 保留入口全都受全域鎖約束
   - 退役入口已退出操作途徑
   - 已沒有 `LEGACY_PENDING_RETIREMENT` 項目
   - 現行服務依賴與六支 timer 都已讀回

   BASE `465/465` 只當檔案基線；`configuration_sha256` 當次沒驗。

## 7. 尚缺證據（交 HA／owner）

1. JP-106 補件結果：表內 #5、#6、#8～#12 的路徑、型態、mode、owner、控制器 SHA、靜態鎖契約、state 的有限欄位。
2. 能啟動各入口的人（shell 帳號、sudoers 規則、其他自動化），以及授權人與退役授權人。
3. 現行服務或恢復流程是否引用 SAT r7、recover 或 staging 副本。
4. owner 宣告部署入口集合已封閉。範圍至少包括 deploy-backups、deploy-staging、lock-recovery、`~/.local/share` 下的封包，以及 §1 邊界兩項的歸屬。
5. v9 以外的舊控制器（v3、v5、SAT、codex `rollback.py`），其 state 路徑是否也寫死；這決定只靠容器權限是否足夠。
6. 全域鎖檔的佈建位置與 owner（root 入口若保留，也要能開啟同一檔）。
7. 鎖契約未知的入口如何控管新啟動、如何確認在途工作已退出；以及由誰持有包含乙系 root 鎖的 fence。

## 8. 本票驗證

- `python3 deploy/legacy-exclusion/test_legacy_exclusion.py`：44 項 PASS（macOS，Python 3.14，連跑 3 次）。Linux 結果見 PR。
- 第 1 輪退修（`b47293c0`，1 blocker、4 major）的對應：
  - fixture 邊界：§3.2 開頭，`test_11`、`19`
  - 呼叫者與封閉集合：§3.1，`test_20`、`21`
  - 持鎖與操作紀錄：§3.2 第 3～5 項，`test_22`～`25`、`07`
  - 退役缺證維持未驗：§3.3 第 4 項，`test_13`、`14`、`26`
  - fence：§6，`test_27`～`31`
- 第 2 輪退修（`82c14435`，1 blocker、4 major）的對應：
  - 衍生路徑邊界：§3.2 開頭，`test_32`～`36`、`44`
  - 回執綁定登錄、呼叫者 SHA：§3.1，`test_37`
  - 由自己的 fd 持鎖、寫入順序：§3.2 第 3、4 項，`test_38`、`39`
  - 副本掃描與控制器身分：§3.3 第 4 項，`test_40`
  - 切換與回退：§6 fence，`test_41`～`43`
- 10:44 的唯讀補件（`prod-requests/done-jcv-podcast-jp106-legacy-entry-readonly.md`）本輪沒有併入 §1 表格，因為不在窄修範圍。12:44 補件尚未收到。入口全集仍未驗。
- 沒驗的：任何正式機行為、SAT 與 codex 原碼（不在 Git）、#196 最新 head 的行為（只讀 `4eedd5ee`）、root 權限下的容器實效（fixture 用同一 uid 模擬 `container_uid`）。

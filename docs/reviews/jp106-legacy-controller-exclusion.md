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
- **一份目前登錄只對應一把鎖、一份操作紀錄。** 登錄位置固定在 `<fixture root>/registry.json`，backups 固定在 `<fixture root>/deploy-backups`；鎖與操作紀錄都在 backups 裡。同一個 fixture 裡若另有其他 backups 目錄，一律拒絕（`BACKUPS_NOT_CANONICAL`，`test_59`）。登錄位置呼叫者無法指定。每個持鎖者（包括 fence 與切換）都在取得全域鎖之後才讀這份登錄，並驗證它有回執，呼叫者無法沿用手上的舊登錄（`test_54`）。登錄檔只能有 `entries` 一個欄位，登錄不能自行指定回執的位置（`REGISTRY_INVALID`，`test_36`）。
- 呼叫者本身也要是登錄內的 `RETAINED_GLOBAL_LOCK`。沒登錄、或屬其他類別的呼叫者，在寫入任何東西前就拒絕並釋放鎖（`CALLER_NOT_RETAINED`，`test_20`）。
- 登錄要有 owner 的唯讀回執，宣告「已涵蓋全部入口」，才算封閉。
  - 回執的位置不由登錄指定：模型只在信任錨點 `<fixture root>/trusted/` 下，依登錄內容的 SHA256 去找 `registry-<digest>.json`。登錄裡另寫的回執路徑一律忽略。
  - 錨點目錄與回執檔都必須符合三件事：不是 symlink；group 與 other 都不可寫；owner 是受信任的 uid（正式機為 root）。否則報 `TRUST_ANCHOR_TYPE` 或 `TRUST_ANCHOR_UNTRUSTED`。
  - 登錄在回執之後被改過，digest 就找不到對應的回執，報 `ENTRY_SET_NOT_ATTESTED`。回執沒宣告封閉，報 `ENTRY_SET_NOT_CLOSED`。
  - 驗收：`test_20`、`test_36`、`test_37`。
- classifier 也不接受呼叫者交來的封閉聲明。它到 fixture 的信任錨點，依盤點 digest 找 `inventory-<digest>.json`：
  - 沒給錨點，報 `ENTRY_SET_NOT_CLOSED`
  - 錨點裡沒有對應的回執，報 `ENTRY_SET_NOT_ATTESTED`
  - 回執沒宣告封閉，報 `ENTRY_SET_NOT_CLOSED`

  見 `test_02`、`test_15`、`test_18`。
- 呼叫者身分綁定實際執行的檔案，不接受呼叫者自報的路徑。保留入口在登錄裡要記下 `entry_path` 與 `controller_sha256`。取鎖時，正在執行的檔案（模組本身的 `__file__`）必須同時符合：
  - 就是 `entry_path`（否則 `CALLER_ENTRY_MISMATCH`）
  - 是一般檔，且有執行權限（否則 `CALLER_ENTRY_UNUSABLE`）
  - SHA 與登錄相同（否則 `CALLER_IDENTITY_MISMATCH`）

  沒登錄 SHA 或路徑，報 `CALLER_IDENTITY_MISSING`。傳入的 entry 不是正在執行的檔案，報 `CALLER_NOT_RUNNING_ENTRY`（`test_37`）。fixture 因此在 fixture 裡放一份模型副本來執行；repo 裡那份模型不在 fixture 內，永遠不能當呼叫者（`test_36`）。
- 登錄名稱與舊鎖名稱只接受單層的一般名稱，不能含 `/`、不能以 `.` 開頭（`REGISTRY_INVALID`，`test_35`）。

### 3.2 全域部署鎖契約

參考實作：`deploy/legacy-exclusion/exclusion_model.py` 的 `GlobalDeployLock`。

**單一 I/O 層，以描述元操作。** 模型所有的檔案系統存取都經過 `Box`。這輪從根因修改：不再「先檢查路徑、再照路徑開檔」，因為兩步之間目錄可能變動，檢查結果會失效。改成以下做法：
- **找根目錄與開啟根目錄是同一趟描述元走訪。** 沒有另外的路徑查詢、取樣或重新開啟：
  - 從 `/` 起，沿 anchor 路徑的每一層以 `openat(O_DIRECTORY|O_NOFOLLOW)` 打開。
  - 每打開一層，就透過這個描述元檢查標記檔。
  - 帶有標記的那一層，其描述元直接保留為根描述元。
  - 路徑上任何一層是 link 就拒絕（`NOT_A_FIXTURE link on path`）。同一條路徑上出現第二個標記，報 `NESTED_FIXTURE`。

  `test_65` 停用所有路徑式查詢（`os.lstat`、`realpath`、`Path.resolve`／`is_file`／`exists`）後，`Box` 仍能建立，根描述元就是 fixture 目錄。舊的兩步定位函式已移除。
- 建立 `Box` 時開啟的 fixture 根目錄，就是後續所有操作的依據。fixture 的身分以這個已開啟的描述元為準，判斷方式如下：
  - 標記檔必須是這個目錄裡的一般檔。
  - 從這個描述元經 `..` 一路往上到檔案系統根，任何一層都不能再有標記（`NESTED_FIXTURE`）。
  - `(st_dev, st_ino)` 記為根身分（`test_64`）。

  路徑上的巢狀檢查也保留（`test_59`）。
- 同一條流程只用一個已驗證的根：job 建立的 `Box` 會傳給 `GlobalDeployLock`、`Fence` 與 legacy 開鎖。`verify_retirement()` 必須收到已驗證的 `Box`，`retire_under_fence()` 傳入的就是 fence 的 `Box`，不會再從封存路徑開一個新的根（`VERIFY_NEEDS_VERIFIED_ROOT`，`test_64`、`test_48`）。
- 之後每條路徑只做字面拆解，不再解析。從根描述元起，以 `openat(..., O_DIRECTORY|O_NOFOLLOW)` 逐層打開目錄，路徑上任何一層是 link 都不會被跟隨，也不會在檢查後重新解析（`test_57`）。
- 最終對象都經由上層目錄的描述元處理，包括開檔、stat、建目錄、rename、建 link、replace。
- 改 mode 只允許目錄，而且透過該目錄自己的描述元執行 `fchmod`，不會改到 fixture 外共用 inode 的檔案（`CHMOD_NOT_A_DIRECTORY`，`test_58`）。檔案的 mode 只在暫存檔建立時以 `fchmod` 設定。
- 走訪改用 `os.fwalk`，不跟隨 link。目錄內的項目只透過走訪提供的目錄描述元讀取與 stat。
- 每次開檔讀寫，包括讀檔、log 追加、ready、鎖檔、還原複製，開啟後都用 fstat 確認是一般檔，且 nlink 為 1。有 hardlink 就拒絕（`… LINKED`），因為同一個 inode 可能也在 fixture 外（`test_51`、`test_52`）。
- 新內容先寫成沒有名稱的檔案（`O_TMPFILE`），發布時才給名稱。
- 走訪只從真正的目錄開始。起點是 link 時記為錯誤，不會走進它指向的地方（`test_51`）。
- 還原複製也經由 `Box` 逐一開檔，不用 `shutil`。
- 根目錄的路徑只當作字面名稱使用；身分與所有操作都以描述元為準。
- **工作寫入與控制檔分開。** 這些位置都視為控制檔：登錄、信任錨點、全域鎖、操作紀錄、退役收據。寫入規則如下：
  - 工作寫入（`guarded_write`／`guarded_mkdir`）只能落在自己的入口目錄 `<backups>/<owner>`（`WORK_PATH_RESERVED`）。
  - 輔助輸出（log、ready）只能放在 `<root>/aux`，job 啟動時也會先檢查（`AUX_PATH_RESERVED`）。
  - 退役收據只能由持鎖者在進行中的操作內，以保留的點開頭名稱寫入（`control_write`）。
  - `test_63` 驗證：把 log 指到登錄時，job 在寫入前就被拒，登錄 bytes 沒變，下一筆工作照常啟動。
  - 已登錄的入口檔不能放在 `aux`、backups、信任錨點或登錄的位置，否則整份登錄無效（`REGISTRY_INVALID entry_path`）。`guarded_aux` 也拒絕寫入任何已登錄的入口檔（`test_66`）。

唯一的例外是 `_fdinfo`，只讀核心的 `/proc/self/fdinfo`。`test_45` 會解析模型原始碼：`Box`、`fixture_root`、`_fdinfo` 以外，若還有任何檔案 I/O 呼叫，測試就失敗。這項檢查附有反例對照，確認掃描器看得到 `open`、`.open`、`os.write`、`resolve`、`islink` 這類旁路。legacy 路徑也一樣：模型裡的舊入口先經同一個 `Box` 開鎖，鎖檔若是 link，在開啟前拒絕（`LEGACY_LOCK_PATH`，`test_47`）。

fixture 邊界分兩層：
- **直接傳入的路徑**：backups、登錄檔、回執、控制器、log、ready 檔、封存、副本根目錄、還原目錄、manifest，都要在開始任何讀寫前通過 fixture 邊界，路徑上沒有 `.jp106-fixture` 就拒絕（`test_11`、`test_19`、`test_36`）。
- **衍生的路徑**：由登錄或 backups 推出的路徑，包括入口目錄、`state.json`、操作紀錄、暫存檔、舊鎖。這些必須是 backups 內的單層名稱，而且解析後仍落在 backups 內，否則報 `PATH_ESCAPES`。讀取目標必須是一般檔：symlink 不跟隨，直接拒絕（`test_32`、`test_33`、`test_35`）。
- 新內容一律先寫進沒有名稱的檔案（`O_TMPFILE`），發布時才有名稱。舊式暫存名稱上的既有 link 不會被寫穿，也不會被刪除（`test_34`）。log 與 ready 檔用 `O_NOFOLLOW` 寫入，最後一層是 link 就拒絕（`HARNESS_PATH`，`test_44`）。

1. **固定路徑，事先佈建。** 鎖檔是一般檔，nlink 1，由佈建一次建立。各入口只用 `O_RDONLY|O_NOFOLLOW` 開啟，不建立、不寫、不 chmod、不 unlink。鎖不存在、是目錄、是 symlink、有 hardlink 或讀不到，都在寫入前拒絕，而且不會順手建立鎖檔（`test_05`）。
2. **`flock(LOCK_EX|LOCK_NB)`。** 鎖忙就拒絕（`LOCK_BUSY`），不排隊後自行繼續（`test_03`）。
3. **取鎖後與每次寫入前，核實鎖由自己的 open file description 持有，且檢查過程從不重新取鎖。** 依序檢查：
   - 自己的 fd 仍開著，且指向同一個 inode
   - 路徑仍指向那個 inode（一般檔、nlink 1）
   - Linux（部署目標）：讀 `/proc/self/fdinfo/<fd>`。核心只列出這個 description 自己持有的鎖，所以必須看到 `FLOCK … WRITE`。看不到時，另開一個描述符探測：
     - 鎖沒人持有，報 `LOCK_NOT_HELD free`
     - 鎖在別人手上，報 `LOCK_NOT_HELD other`
   - 讀不到 fdinfo 時（例如沒有 `/proc` 或其他平台），無法證明持鎖的是自己的 description，一律拒絕，報 `LOCK_OWNERSHIP_UNPROVEN`。拒絕後鎖已釋放，也沒有寫入（`test_53`，所有平台都跑）。所以凡是會取全域鎖的測試，只在 Linux 上跑（CI 與 linux-test）；在 macOS 上會略過。

   以下情況都在寫入前停下：
   - fd 已關（`LOCK_NOT_HELD closed`，`test_22`）
   - 鎖已遺失（`LOCK_NOT_HELD free`，`test_22`）
   - 鎖被別人拿走（`LOCK_NOT_HELD other`，`test_38`）
   - 鎖檔被換掉（`LOCK_REPLACED`，`test_09`）

   `test_46` 證明檢查不會把鎖拿回來：鎖遺失後連續檢查三次，鎖仍是空的。
4. **寫入範圍由操作狀態控制。** 狀態依序是 `IDLE`、`ACTIVE`、`CLOSED`：
   - `begin()` 寫入 `STARTED`，這是第一筆寫入，之後進入 `ACTIVE`。
   - `finish()` 寫入終態，或 `fail_closed()` 寫入 `ROLLBACK_FAILED`，這是最後一筆寫入，之後進入 `CLOSED`。
   - 只有 `ACTIVE` 期間接受工作寫入，包括 `aux` 下的 log 與 ready 檔。`IDLE` 時拒絕（`OPERATION_NOT_ACTIVE IDLE`，`test_23`）。`CLOSED` 之後，再寫、再 `begin` 或再 `fail_closed` 都拒絕（`test_39`）。
   - `test_39` 在 `Box` 層逐一記下寫入：第一筆是 `STARTED`，最後一筆是 `DONE`，其餘都在這兩筆之間。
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
   - 副本位置清單寫在退役紀錄裡，由 owner 對整份紀錄做回執：信任錨點下的 `retirement-<紀錄 digest>.json`，內含 `copy_inventory_complete: true`。模型只掃這份經回執的清單，不接受呼叫者另給的清單；`verify_retirement` 已沒有這個參數。清單被刪短，digest 就對不上，報 `RETIREMENT_NOT_ATTESTED`。回執沒宣告完整，報 `RETIREMENT_ATTESTATION_INCOMPLETE`（`test_48`）。
   - 清單裡每個位置都必須是真正的目錄，且實際掃過，其中沒有任何與已知控制器同 SHA 的一般檔。不看執行位元，因為 `python3 controller.py` 不需要執行位元也能跑。
   - **還原證明不產生具名產物。** 還原證明只能在退役容器裡、封存旁邊進行（受同樣的保護），其他位置一律拒絕（`RESTORE_OUTSIDE_CONTAINER`）；容器沒有受保護時也不做（`RESTORE_SKIPPED_CONTAINER_UNPROTECTED`）。做法如下：
     - 封存裡的每個一般檔，都以封存的 mode 寫進一個**沒有名稱**的檔案（`O_TMPFILE`），fsync 後讀回比對。
     - 關閉描述元後，檔案就消失。
     - 沒有 `O_TMPFILE` 的平台不做這項證明，記為 `RESTORE_NOT_VERIFIED_PLATFORM`（`test_67`）。
   - **回退不刪除任何東西。** 模型裡沒有 `unlink`／`rmdir`，也移除了 `rmtree`、`copytree`。這是因為「先核身分、再依名稱刪除」在 POSIX 下永遠有空窗。回退的做法如下：
     - 收據先寫成沒有名稱的檔案，等 fence 的完成紀錄寫好之後，才以 `linkat`（不覆寫）發布。在那之前失敗，不會留下任何具名產物。
     - 目前狀態檔同樣先寫成沒有名稱的檔案，再連到唯一的暫存名稱並 rename 覆蓋。rename 失敗時，這個唯一名稱會被保留，不刪除。
     - 寫入一律寫完全部 bytes：短寫會接著寫，寫入 0 byte 視為錯誤。
     - 驗證失敗、寫收據失敗、寫完成紀錄失敗，都走同一個回退（`VERIFY_ERROR`、`COMPLETION_ERROR`）。回退唯一會做的變更，是把原件搬回原位。
     - 所有搬移（搬入容器、搬回原位）一律用 `renameat2(RENAME_NOREPLACE)`，不會覆寫目的地：
       - 目的地已有東西，報 `RENAME_TARGET_EXISTS`，兩邊都原樣保留，結果是 `ROLLBACK_FAILED`（`test_80`）。
       - 平台無法拒絕覆寫時，報 `RENAME_NOREPLACE_UNSUPPORTED`，不搬。
       - 搬入容器時目標已存在：什麼都沒搬。先證明原件、還原目錄、backups 都與操作前相同，再把 `MOVE_REFUSED` 連同原因寫進歷史與目前紀錄。它不是 `ROLLED_BACK`，一般 `finish()` 也不能寫它（`test_81`、`test_85`）。
       - 終態分兩類：
         - 共用的 `TERMINAL` 只有原本四項：`DEPLOYED_VERIFIED`、`ROLLED_BACK`、`RESUMED_UNCHANGED`、`DONE`。保留入口的 `state.json` 與 `classify_entry()` 都只認這四項。
         - `MOVE_REFUSED` 只對主機操作紀錄有效（`host_operation_terminal()`）：紀錄必須帶有 `MOVE_REFUSED …` 原因，而且仍要通過「目前紀錄＝歷史最後一行」的核對。只有退役流程能寫入（`_record_outcome()`）。
         - 驗收見 `test_86`：入口的 `state.json` 是 `MOVE_REFUSED` 時視為未完成；classifier 判為非終態；沒有原因的主機紀錄、或與歷史不符的主機紀錄，都會被拒；真正的退役路徑寫入的 `MOVE_REFUSED` 才放行。
       - 搬回後再依搬動前的 manifest 驗證，但防覆寫靠的是搬移操作本身，不是事後核對。
     - 要同時確認以下幾件事，才寫 `ROLLED_BACK`；任何一項不成立，就保留現場、回報、寫入非終態 `ROLLBACK_FAILED`：
       - 原件與 manifest 相同
       - 比對範圍（`ROLLBACK_CONTROL_EXCEPTIONS` 與快照函式明列）：每個名稱都比型態、`(dev, ino)`、mode、大小與 SHA（link 則比目標）
         - **原件整棵樹**，遞迴：必須是同一批 inode、內容也相同；內容相同的複本不算原件（`ROLLBACK_ORIGINAL_CHANGED`）。
         - **還原目錄**，遞迴（`ROLLBACK_RESTORE_LEFT`）。
         - **backups 整棵樹**，遞迴：其他入口目錄裡的巢狀檔案也比；只略過下列控制紀錄例外，以及另外比對的原件（`ROLLBACK_LEFT`）。
       - 控制紀錄例外只有兩個：操作紀錄 `.jcv-deploy-operation.json` 和歷史 `.jcv-deploy-history.jsonl`。它們在操作中本來就會變，改由之後每個持鎖者套用的「目前紀錄＝歷史最後一行」規則檢查。
       - 驗收：`test_82`（同名原地改寫、同名換成另一個 inode）、`test_84`（原件子檔換成內容相同的複本、巢狀 backups 檔案原地改寫）。
     - 收據要在 `DONE` 之後才發布。若發布失敗，操作已經是 `DONE`、但沒有收據，報 `RECEIPT_PUBLISH_FAILED`；之後每次切換都會被拒，直到 owner 處理。

     驗收：
     - `test_69`、`test_71`
     - `test_72`：還原目錄裡的外來內容不受影響
     - `test_75`：收據暫存時 0 byte 短寫、寫一半出錯、fsync 失敗，都會乾淨回退；發布失敗時沒有收據，切換被拒
     - `test_79`：回退不刪除任何東西，出現的新內容保留並回報 `ROLLBACK_FAILED`；模型原始碼裡沒有 `os.unlink(`／`os.rmdir(`
   - 結論只來自明確證據，不再用簽章推測格式：
     - SHA 等於已知控制器，代表副本還在（`KNOWN_COPY_REMAINS`）。
     - 其他檔案，只有在 owner 回執過的退役紀錄 `copy_files` 列出、且 SHA 相同時，才算已檢查。
     - 沒列出的檔案，不論外觀是 zipapp、二進位檔，還是可以 UTF-8 解碼的封存，一律維持未驗（`COPY_SCAN_UNVERIFIED`）。列出後內容變了，報 `COPY_SCAN_DRIFT`。
   - 以下情況也都維持未驗（`test_55`、`test_56`、`test_60`）：
     - 副本位置裡的 symlink（`COPY_SCAN_LINK_UNVERIFIED`）
     - 非一般檔（`COPY_SCAN_TYPE_UNVERIFIED`）
     - 無法列舉的子目錄（`COPY_SCAN_UNREADABLE`）
     - 起點本身就是 link（`COPY_ROOT_UNREADABLE`）
   - `manifest()` 會記錄無法列舉的子樹與讀不到的檔案，因此空目錄與列不出內容的目錄不會被當成同一件事。封存端報 `ARCHIVE_UNLISTABLE`，還原端報 `RESTORE_UNLISTABLE`。搬動前的 manifest 只要有缺漏，就不會開始搬（`PRE_MOVE_MANIFEST_DRIFT`）。
   - 控制器身分從搬動前的 manifest 取得：用 `controller_paths` 指到 manifest 裡的檔案，其 SHA 必須與宣告的控制器 SHA 完全相同（否則 `CONTROLLER_IDENTITY_MISMATCH`，`test_40`）
   - 還原到空的 fixture 目錄後，manifest 相同

   結果見 `test_12`～`test_14`。以下任一情況都不算通過，維持未驗：
   - 沒給副本清單（`COPY_INVENTORY_MISSING`）
   - 沒做還原（`RESTORE_NOT_VERIFIED`）
   - 沒有控制器 SHA（`CONTROLLER_IDENTITY_MISSING`）
   - 副本位置讀不到（`COPY_ROOT_UNREADABLE`、`COPY_SCAN_UNREADABLE`）
   - 副本位置就是封存本身或在封存之內（`COPY_ROOT_IS_ARCHIVE`）
   - 退役紀錄沒有回執，或回執沒宣告完整（`RETIREMENT_NOT_ATTESTED`、`RETIREMENT_ATTESTATION_INCOMPLETE`）

   見 `test_13`、`test_26`、`test_40`、`test_48`。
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
| 單一 I/O 層，以描述元操作，找根與開根是同一趟描述元走訪：模型 I/O 都經 `Box`，不跟隨任何一層 link、不開 hardlink、改 mode 只限目錄、不從 link 起點走訪（含 legacy 開鎖）；工作與輔助寫入碰不到控制檔 | `test_11`、`19`、`32`～`36`、`44`、`45`、`47`、`51`、`52`、`57`～`59`、`63`～`66` PASS | — |
| 目前登錄只有一份，在鎖內讀取；回執只從信任錨點依 digest 取得；呼叫者就是實際執行、已登錄、可執行的入口 | `test_20`、`21`、`36`、`37`、`54` PASS | 錨點由 root 持有，回執由 owner 簽出 |
| 由自己的 description 持鎖，檢查不重新取鎖，無法證明就拒絕；收尾後不再接受寫入 | `test_22`、`23`、`38`、`39`、`46`、`53` PASS | — |
| 兩個正常工作不重疊 | `test_03` PASS | 只在核准的窗口內，用無寫入的探針核鎖忙。不在正式機跑雙寫 |
| 鎖忙、鎖不可用、未知入口都在寫入前拒絕 | `test_03`、`05`、`06` PASS | preflight 唯讀列出登錄差異 |
| 持鎖中斷後，未收尾就不放行 | `test_07`、`08`、`24`、`25` PASS | 讀回各保留入口的 state 終態 |
| 不提前釋放 | `test_04` PASS | — |
| 鎖被換掉後停下 | `test_09` PASS | 讀回鎖檔 inode，與佈建紀錄比對 |
| 退役的保全與還原（還原只在容器內、在掃描之前；失敗回退只清本次產物）；副本清單綁定經回執的紀錄；只有 owner 列出且 SHA 相符的檔案算已檢查，其餘維持未驗 | `test_12`～`14`、`26`、`40`、`48`、`55`、`56`、`60`、`67`、`69`、`71`、`72`、`75`、`79` PASS | 每批讀回原路徑、容器、manifest 與還原對照 |
| 封存、切換、回退都在 fence 內進行；切換要求退役收據，並在當下重驗封存現況；同一份 fixture 走完退役、切換與下一筆接手；回退沒證回原狀就不寫終態 | `test_27`～`31`、`41`～`43`、`49`、`50`、`61`、`62`、`68`～`70`、`73`、`74`、`76`～`78` PASS | 每批的 fence 由具權限的 owner 持有 |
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
- 鎖契約未知的舊入口，例如 codex `rollback.py`、`prod-data-recovery`、`lock-recovery`，鎖擋不住。fence 只讀信任錨點裡的 owner 回執 `legacy-<入口>-<目前登錄 digest>.json`，呼叫者傳入的任何東西都不算。回執必須對應這個入口與目前登錄，並證明兩件事；缺一項 fence 就拒絕（`START_CONTROL_UNPROVEN`、`IN_FLIGHT_UNPROVEN`，`test_30`）：
  - 新啟動已受控，例如操作授權暫停
  - 在途工作已退出（`in_flight_exited`）
- 每次搬動前、搬動後與回退前後，都核實 fence 仍持有全部鎖。
- 進入 fence 後，先核搬動前的 manifest 沒有漂移，再寫操作紀錄。核對失敗時，在同一個 fence 內 rename 回原位，並讀回 manifest（`ROLLED_BACK`，`test_29`）。
  - 核對過程拋錯，也一樣回退（`VERIFY_ERROR`，`test_41`）。
  - 回退後若與搬動前的 manifest 不符，或回退本身失敗，不寫 `ROLLED_BACK`，改寫非終態的 `ROLLBACK_FAILED`。之後所有持鎖者，包括下一個 fence，都會被擋下，等 owner 裁定（`test_42`）。
  - 中途中斷時，未收尾的操作紀錄同樣擋下之後所有持鎖者（`test_31`）。
- 切換（步驟 4）同樣在 fence 內進行，對象是某個保留入口的檔案：
  - 切換後的登錄要由 owner 事先回執，放在信任錨點。
  - 以下情況都在寫任何東西前拒絕（`test_49`）：
    - 目前的檔案 SHA 與登錄不符（`PRE_SWITCH_DRIFT`）
    - 下一份登錄沒有回執
    - 下一份登錄的 SHA 不是新位元組的 SHA（`SWITCH_REGISTRY_MISMATCH`）
    - 下一份登錄改到其他入口（`SWITCH_SCOPE`）
  - 切換前，先在 fence 內重讀目前登錄。它必須仍是 fence 取鎖時讀到的那份，否則報 `REGISTRY_DRIFT`（`test_49`）。
  - 只要還有舊入口留在原位，切換就在寫任何東西前拒絕（`SWITCH_LEGACY_PRESENT`）。下一筆一般工作遇到這種情況也會被擋，所以必須先退役、再切換。
  - 路徑不存在不等於已退役。每個 `LEGACY_PENDING_RETIREMENT` 入口都要有 `retire_under_fence()` 在操作內寫下的退役收據 `.retired-<入口>.json`，切換前逐項核對，缺一項就報 `SWITCH_RETIREMENT_UNPROVEN`（`test_62`）：
    - 狀態為 `RETIRED`，對應這個入口
    - 同一個根（描述元身分）
    - 同一份目前登錄 digest
    - 收據內的退役紀錄 digest 相符，且仍有 owner 回執
    - 收據裡要有封存位置與還原證明所用的目錄
    - 收據本身不直接採信。切換時在同一個根上重跑一次退役驗證，條件與退役時相同：封存與搬動前的 manifest 相同、容器受保護、原路徑不存在、經回執的副本清單內沒有未核檔案、還原證明再次通過。有任何 finding 就拒絕，報 `SWITCH_RETIREMENT_UNPROVEN … now: <finding>`（`test_68`：封存內容被改、容器權限被放寬，都會擋下切換；恢復原狀後才能切換）
    - 收據必須對得上該次退役的完成紀錄。每筆操作紀錄都**先**完整附加到只增不改的歷史檔 `.jcv-deploy-history.jsonl`（控制檔，工作與輔助寫入都碰不到），**再**寫入目前狀態檔。附加的步驟如下：
      - 寫完全部 bytes，fsync 後讀回檔尾，必須正好是這一行。
      - 失敗時把檔案截回寫入前的長度，歷史永遠是一行一行完整的紀錄。
      - 失敗時目前狀態維持原本的非終態，不會出現沒有完整歷史行的 `DONE`（`test_73`、`test_76`、`test_77`）。
    - 下一筆持鎖者只接受「目前狀態檔與歷史最後一行完全相同」的終態（`OPERATION_HISTORY_MISMATCH`）。歷史不是以換行結尾或有壞行，一律拒絕（`OPERATION_HISTORY_CORRUPT`，`test_77`）。
    - 目前狀態檔 rename 失敗時留下的唯一暫存名稱，一律保留、不刪除。它會讓之後的持鎖者以 `UNKNOWN_ENTRY` 停下，直到 owner 處理；本次回退也只會報 `ROLLBACK_FAILED`（`test_76`）。
    - 一般紀錄介面 `_record(status, findings)` 沒有可以帶入完成證據的參數，`finish()` 也不接受額外欄位（`test_73`）。完成證據只會由專用路徑 `GlobalDeployLock._commit_fence_completion(fence, …)` 產生，由 `Fence.finish_retirement()` 呼叫：
      - 必須傳入包住這把鎖的那個 `Fence` 物件，否則報 `FENCE_COMPLETION_INVALID`。
      - 介面只有明確的收據欄位：`_commit_fence_completion(fence, entry, receipt, receipt_sha256)`。收據資料寫在 `completion`，持鎖證據寫在 `fence_evidence`，兩者分開，不會合併。
      - `fence_evidence` 只在這裡由該 fence 的 `check()` 當下計算，欄位固定是 `by`、`locks`、`root_identity`。發布前再 `check()` 一次。
      - 呼叫端沒有任何參數可以設定或覆寫證據；多帶欄位會直接 `TypeError`（`test_83`）。
      - 兩條路徑共用的寫入函式是 name-mangled 的私有方法，只負責先寫歷史、再寫目前狀態。
      - fence 一旦失去任何一把鎖，就沒有證據可寫（`test_78`）。
    - 切換時，依收據的 `operation_id` 在歷史中找該次操作，條件如下（`test_70`、`test_74`）：
      - 第一行是 `STARTED`
      - 最後一行是 `DONE`，條件如下（否則報 `… no completion`）：
        - `fence_evidence` 欄位正好是 `by=Fence`、`locks`、`root_identity`（同一個根）
        - `completion` 正好是 `kind=retire`、這個入口、這份收據，且 SHA 與目前收據的 bytes 完全相同
        - 登錄 digest 相同
      - `fence_evidence` 列出的鎖，正好是全域鎖加上目前登錄每把已知舊鎖，inode 也與現場相同（否則報 `… fence evidence`）
  - 下一份登錄要整份比對：只允許這個入口的 SHA 改變，其他欄位不能多也不能少，否則報 `SWITCH_SCOPE` 或 `REGISTRY_INVALID`。
  - 寫紀錄後，以原 mode 寫入新位元組，並把下一份登錄寫到固定位置。接著呼叫下一筆工作啟動時會用的同一組函式，全部通過才寫 `DONE`：
    - `load_current_registry()` 必須讀回整份已回執的下一份登錄
    - `check_identity()` 必須接受同一個入口
    - 以一般持鎖者的身分執行 `preconditions()`，只略過自己尚在進行中的操作紀錄
  - `test_61`：同一份 fixture 的端到端流程，中間不補寫任何狀態：
    1. 舊入口在原位時，A 的一般工作與切換都被拒絕。
    2. 在 fence 內退役（`RETIRED`）。
    3. 在新的 fence 內切換（`SWITCHED`）。
    4. A 的入口直接用切換交出的登錄跑完一筆工作，B 也照常啟動。

    每一步的登錄 digest、錨點清單、操作紀錄與 backups 內容都記在測試的證據軌跡裡。
  - `test_43`：切換期間，舊入口與保留入口都起不來。切換後，測試端沒有改寫登錄或回執（前後比對 bytes 與錨點清單），同一個入口直接用切換交出的登錄，照正常流程跑完一筆工作；沒有被切換的 B 也照常啟動。
  - 核對失敗或拋錯時（例如新檔失去執行權限），在同一個 fence 內寫回舊位元組、舊 mode 與舊登錄。三者都確認回到原狀、入口重新可用，才寫 `ROLLED_BACK`；否則寫非終態的 `ROLLBACK_FAILED`（`test_50`）。
  - 切換完成後，fence 手上的登錄已經過時，必須釋放 fence，再用新登錄作業。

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

- `python3 deploy/legacy-exclusion/test_legacy_exclusion.py`：86 項。Linux 全數 PASS。macOS 14 項 PASS，72 項略過，因為持鎖證明（fdinfo）與無名還原證明（`O_TMPFILE`）只在 Linux 上有。儲存故障是在 fixture 內攔截 `os.write`／`fsync`／`replace`／`unlink`，每個規則只對一個指名的目標觸發一次，而且測試會確認每個規則都真的觸發過。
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
- 第 3 輪退修（`9ff9a294`，1 blocker、4 major）的對應：
  - legacy 開鎖與單一 I/O 層：§3.2 開頭，`test_45`、`47`
  - 回執取自信任錨點、身分綁定實際執行的入口、classifier 綁定 digest：§3.1，`test_20`、`36`、`37`、`02`、`15`、`18`
  - 檢查不重新取鎖、收尾後禁止寫入：§3.2 第 3、4 項，`test_38`、`39`、`46`
  - 副本清單綁定經回執的退役紀錄：§3.3 第 4 項，`test_48`
  - 切換保留 mode、驗證入口可用、更新登錄並驗證正常流程，回退三項都要回到原狀：§6，`test_43`、`49`、`50`
- 第 4 輪退修（`9fd4e1a0`，1 blocker、4 major）的對應：
  - `Box` 封住走訪起點 link 與 hardlink，還原複製也走 `Box`：§3.2 開頭，`test_51`、`52`、`45`
  - 目前登錄固定位置並在鎖內讀取；classifier 回執只從錨點取得：§3.1，`test_54`、`36`、`18`、`02`
  - 讀不到 fdinfo 就拒絕：§3.2 第 3 項，`test_53`
  - 副本走訪遇到 link、封包、無法列舉的子樹時維持未驗；manifest 記錄缺漏：§3.3 第 4 項，`test_55`、`56`
  - 切換整份比對登錄，並證明切換交出的登錄可直接使用：§6，`test_43`、`49`
- 第 5 輪退修（`39f92cbd`，1 blocker、4 major）的對應：
  - `Box` 改以描述元操作；改 mode 只限目錄；拒絕巢狀 fixture：§3.2 開頭，`test_57`～`59`、`45`
  - 一份登錄對應一個 backups、一把鎖、一份操作紀錄：§3.1，`test_59`
  - 無鎖舊入口的 owner 證據只從錨點取得：§6，`test_30`
  - 只有純文字算已檢查，ZIP 出現在任何位置都算容器：§3.3 第 4 項，`test_60`
  - 舊入口在原位時拒絕切換；切換依下一筆工作的前提檢查驗證；同一份 fixture 走完退役、切換、接手：§6，`test_61`
- 第 6 輪退修（`3826fb58`，1 blocker、3 major）的對應：
  - 根身分取自已開啟的描述元；同一條流程共用一個 `Box`；退役驗證沿用 fence 的根：§3.2 開頭，`test_64`、`48`
  - 工作與輔助寫入和控制檔分開：§3.2，`test_63`
  - 副本只依明確證據下結論，未知內容維持未驗：§3.3 第 4 項，`test_60`、`55`
  - 切換要求同根、同登錄、同入口的退役收據：§6，`test_62`；正向接手 `test_61` 保留，切換類測試改為先真正退役（`R2SwitchAndRollback.setUp`）
- 第 7 輪退修（`6ebb9532`，1 blocker、3 major）的對應：
  - 定位與開啟保持同一個根身分：§3.2 開頭，`test_65`
  - 入口不得放在輔助輸出或控制區，`guarded_aux` 拒寫入口：§3.2，`test_66`
  - 還原只在容器內、而且在掃描之前；也能重驗既有的還原結果：§3.3 第 4 項，`test_67`
  - 切換時在同一個根上重跑退役驗證，確認封存現況：§6，`test_68`、`62`
- 持鎖所有權與終態守衛（第 5 輪）、無鎖入口的 owner 證據與正向接手（第 6 輪）均已通過，本輪沒有改它們的判定。
- 第 8 輪退修（`14cf06f0`，1 blocker、2 major）的對應：
  - 找根與開根同一趟描述元走訪，標記在保留下來的那個描述元裡檢查：§3.2 開頭，`test_65`、`59`
  - 退役失敗時一併移除還原複本，確認還原目錄回到空的才寫 `ROLLED_BACK`：§3.3 第 4 項，`test_69`
  - 收據必須對得上歷史中該 `operation_id` 的 fence 內完成紀錄：§6，`test_70`
- 第 9 輪（`5ca5cec1`，0 blocker、2 major）的對應：
  - 回退只清本次建立、inode 相符的還原樹與收據；寫收據或完成紀錄失敗也走同一個回退：§3.3 第 4 項，`test_69`、`71`、`72`
  - 完成證據只由實際持鎖的 Fence 產生；歷史先寫，失敗時不會留下可放行的 `DONE`：§6，`test_70`、`73`、`74`
  - 根身分與正常接手（`test_61`、`65`）保留，沒有修改。
- 第 14 輪（`ce1dbcfa`，0 blocker、1 major）的對應：
  - `MOVE_REFUSED` 只算主機退役操作紀錄的終態（要有原因，也要通過歷史核對）；保留入口的 `state.json` 與 `classify_entry()` 維持原四項終態：§3.3 第 4 項，`test_86`、`08`
  - 回退、持鎖證據與正常接手保留不動。
- 第 13 輪（`e1817489`，0 blocker、1 major）的對應：
  - 搬入被拒時，先證明沒有任何變更，再持久記錄 `MOVE_REFUSED`，不報 `ROLLED_BACK`：§3.3 第 4 項，`test_81`、`85`
  - 已搬入的回退，比對原件整棵樹、還原目錄與 backups 整棵樹的身分與內容，控制紀錄例外明列；證據不足就保留現場、回報失敗：§3.3 第 4 項，`test_84`、`82`
  - 持鎖證據（第 12 輪已過）與正常接手保留不動。
- 第 12 輪（`fb100c87`，0 blocker、2 major）的對應：
  - 回退與搬移一律不覆寫目的地（`renameat2` `RENAME_NOREPLACE`），衝突或平台不支援時兩邊都保留、維持失敗；回退驗收逐一核對同名產物的身分與內容：§3.3 第 4 項，`test_80`～`82`
  - 專用完成提交改用明確欄位，收據資料（`completion`）與 Fence 自行驗出的持鎖證據（`fence_evidence`）分開，呼叫端無法覆寫：§6，`test_83`、`74`、`70`
  - 完整歷史與正常接手（`test_61`、`77`）保留不動。
- 信任邊界不變：已開啟的根描述元與 owner 回執。本輪用到的 `renameat2` 是 Linux 系統呼叫（經 ctypes 呼叫 libc），沒有新增外部依賴；不支援時直接拒絕搬移。
- 第 11 輪（`1892374d`，0 blocker、2 major）的對應：
  - 回退只做能證實的事：完成前不產生具名產物（無名還原證明、無名收據在 `DONE` 後才發布），模型完全不刪除；無法證明回到原狀時保留現場、不報 `ROLLED_BACK`：§3.3 第 4 項，`test_69`、`71`、`72`、`75`、`76`、`79`
  - 一般紀錄介面不接收完成證據；只有包住這把鎖的 Fence 經專用路徑、在當下驗鎖後產生：§6，`test_73`、`74`、`78`
  - 歷史完整寫入與正常接手（`test_61`、`77`）保留不動。
- 第 10 輪（`04e41c99`，0 blocker、2 major）的對應：
  - 寫入、同步、發布失敗後，只清本次的暫存與還原產物，清理綁定已驗的 inode：§3.3 第 4 項，`test_75`、`79`
  - 完成證據只由包住這把鎖的 Fence 當下計算；歷史完整寫入並讀回後才發布 `DONE`；短寫或寫入失敗會擋住下一筆：§6，`test_76`～`78`
- 信任邊界不變：owner 回執仍是唯一的外部證據來源。歷史檔是模型自己的控制檔，與操作紀錄同一個信任等級，沒有新增外部依賴。
- 殘餘限制：
  - fixture 只能用自己的 uid 模擬受信任 uid。正式機上，錨點必須由 root 持有，回執由 owner 簽出，這點本票驗不到。
  - 非 Linux 平台無法證明是哪個 description 持鎖，因此一律拒絕；模型在那些平台上只能做不需要鎖的部分。
  - `Box` 根目錄之下的操作已改用描述元，不再有「先檢查、再照路徑開檔」的空窗。根目錄本身在建立 `Box` 時解析一次。fixture 不作為對抗性隔離的證明。
  - 副本是否乾淨，最後要靠 owner 的 `copy_files` 清單；模型只核對清單與實際 SHA 是否一致，不判斷內容。
- 10:44／12:44 的唯讀補件（`prod-requests/done-jcv-podcast-jp106-legacy-entry-readonly.md`）沒有併入 §1 表格，因為不在窄修範圍。12:44 只補齊了讀取缺口，`codex47-2727450` 是留存的 PID 型舊鎖。入口全集、操作授權、SAT 依賴與跨入口互斥仍未驗。
- 沒驗的：任何正式機行為、SAT 與 codex 原碼（不在 Git）、#196 最新 head 的行為（只讀 `4eedd5ee`）、root 權限下的容器實效（fixture 用同一 uid 模擬 `container_uid`）。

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

deploy-backups 一層的每個名稱，以及 owner 確認的每個其他部署入口，都要登錄成以下三類之一：

- `RETAINED_GLOBAL_LOCK`：保留，且程式已證實會取全域鎖。以 controller SHA 對照已審過的版本。
- `RETIRED`：已依 §3.3 保全並退役，原位置不得再出現。
- `KEPT_ARTIFACT`：原地保留、從不開啟的檔案，例如退役 attempt 的舊 `command.lock`。

沒登錄的名稱一律拒絕（`UNKNOWN_ENTRY`，`test_06`）。登錄要由 owner 的唯讀回執，宣告為「已涵蓋全部入口」才算封閉。沒有這份宣告，就是 `ENTRY_SET_NOT_CLOSED`（`test_15`）。

### 3.2 全域部署鎖契約

參考實作：`deploy/legacy-exclusion/exclusion_model.py` 的 `GlobalDeployLock`。只能用於 fixture；路徑上沒有 `.jp106-fixture` 就拒絕（`test_11`）。

1. **固定路徑，事先佈建。** 鎖檔是一般檔，nlink 1，由佈建一次建立。各入口只用 `O_RDONLY|O_NOFOLLOW` 開啟，不建立、不寫、不 chmod、不 unlink。鎖不存在、是目錄、是 symlink、有 hardlink 或讀不到，都在寫入前拒絕，而且不會順手建立鎖檔（`test_05`）。
2. **`flock(LOCK_EX|LOCK_NB)`。** 鎖忙就拒絕（`LOCK_BUSY`），不排隊後自行繼續（`test_03`）。
3. **取鎖後先核 inode。** 路徑仍須指向手上持有的那個 inode。之後每次寫入前再核一次。鎖檔若被換掉（例如誤清後重建），持有者在下一筆寫入前停下（`LOCK_REPLACED`，`test_09`）。
4. **讀任何 state 前，先核前提**：
   - 登錄涵蓋 deploy-backups 的全部名稱
   - `RETIRED` 的項目已不在原位
   - 每個保留入口的 state 都已到終態：`DEPLOYED_VERIFIED`、`ROLLED_BACK`、`RESUMED_UNCHANGED`

   `DRAINED`、`ROLLBACK_FAILED`、`INSTALLING` 都不算完成（`test_08`）。持鎖者中斷時，核心會放掉 flock，但留下的未終態 state 仍會擋下下一筆，直到 owner 審查並記錄結果（`test_07`）。
5. **持鎖期間**：從第一次寫入前，到最後一次寫入、state 落盤與收尾完成為止，中間不釋放（`test_04`）。
6. **不清鎖、不改舊 state 或 journal。** 舊鎖登錄成 `KEPT_ARTIFACT` 原地保留，全程不開啟；`test_10` 核對 inode、size、mode、mtime 都沒變。
7. **root 的入口也要取同一把鎖。** 如果保留 SAT recover，它必須改成取這把鎖，或退役。不在使用者權限的控制器裡持有 root 的鎖。

第 4 項的終態檢查，在第 3 項 inode 分裂時也是第二道防線（`test_09`：鎖被換掉後，B 拿得到新 inode 的 flock，但仍被 A 的 `INSTALLING` 擋下）。它只是補強，不能取代「不清鎖」。

### 3.3 保全原件後退役

參考實作：`verify_retirement`。

1. **搬動前**：對原目錄取完整 manifest，包括每個路徑的型態、mode、uid、gid、size、SHA256 與 symlink 目標，不跟隨 symlink。回執另附控制器的 SHA。
2. **同檔案系統內 rename** 到退役容器，保留 inode、mode、owner 與 mtime。不複製後刪除，不重新打包。
3. **退役容器本身擋住執行。** 由不同於操作者的 owner（正式機上是 root）持有，mode 0700。原因：v9 控制器（`git show 914b51c9:deploy/prod-controller/controller.py` 第 183 行）把路徑寫死成 `~/.local/state/jcv-podcast/deploy-backups/<ATTEMPT>`，不跟著檔案位置走。搬走的副本若被直接執行，會回原路徑找 state；找不到時，可能在原路徑開一個全新的 attempt。其他舊控制器沒讀到原碼。只搬目錄、記 SHA，不算退役（`CONTAINER_ACCESSIBLE`，`test_14`）。
4. **退役後要核對以下項目**：
   - 原路徑已不存在
   - 封存內容與搬動前的 manifest 逐項相同
   - 已知的副本位置（例如 `deploy-staging/`）沒有同 SHA 的可執行控制器
   - 還原到空的 fixture 目錄後，manifest 相同

   結果見 `test_12`～`test_14`。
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
| 兩個正常工作不重疊 | `test_03` PASS | 只在核准的窗口內，用無寫入的探針核鎖忙。不在正式機跑雙寫 |
| 鎖忙、鎖不可用、未知入口都在寫入前拒絕 | `test_03`、`05`、`06` PASS | preflight 唯讀列出登錄差異 |
| 持鎖中斷後，未收尾就不放行 | `test_07`、`08` PASS | 讀回各保留入口的 state 終態 |
| 不提前釋放 | `test_04` PASS | — |
| 鎖被換掉後停下 | `test_09` PASS | 讀回鎖檔 inode，與佈建紀錄比對 |
| 退役的保全與還原 | `test_12`～`14` PASS | 每批讀回原路徑、容器、manifest 與還原對照 |
| 舊入口不受新版約束（缺口重現） | `test_01`、`02` PASS | — |
| 證據分類 | `test_15`～`18` PASS。以 09:14 回執為輸入，判 NO-GO，共 20 項加集合未封閉 | 補件回來後重跑 classifier |

## 6. 可逆順序（草稿，未核准，不可直接執行）

只列順序與停止條件，不附可貼上的指令。每一步都要另寫正式請求並經核准。

1. **補證。** 等 JP-106 補件的 `## 結果`。另由 release owner 書面確認：哪些入口保留、實際操作角色與授權、SAT staging 與 recover 的依賴、登錄已封閉。任一項缺，就停在本文。
2. **佈建全域鎖檔**（新增一個空檔，可逆：刪除前確認沒人持有）。這一步不改任何入口。
3. **逐項退役**，每批一個入口：搬動前取 manifest，在同檔案系統內 rename 進 root 0700 容器，然後核對原路徑、封存、副本與還原，並讀回六支 timer 的基線。若不符、權限或引用出現非預期變化、或 timer 漂移，立即停止，依前置清冊逆序 rename 回原位並讀回。若還原會重新打開一個沒證明互斥的入口，就維持封存，交 owner 裁定。
4. **保留入口改取全域鎖**（另票、另審），部署前再跑一次 classifier。
5. **正式互斥放行**：同一份回執證明保留入口全都受全域鎖約束、退役入口已退出操作途徑、現行服務依賴與六支 timer 都已讀回。BASE `465/465` 只當檔案基線；`configuration_sha256` 當次沒驗。

## 7. 尚缺證據（交 HA／owner）

1. JP-106 補件結果：表內 #5、#6、#8～#12 的路徑、型態、mode、owner、控制器 SHA、靜態鎖契約、state 的有限欄位。
2. 能啟動各入口的人（shell 帳號、sudoers 規則、其他自動化），以及授權人與退役授權人。
3. 現行服務或恢復流程是否引用 SAT r7、recover 或 staging 副本。
4. owner 宣告部署入口集合已封閉。範圍至少包括 deploy-backups、deploy-staging、lock-recovery、`~/.local/share` 下的封包，以及 §1 邊界兩項的歸屬。
5. v9 以外的舊控制器（v3、v5、SAT、codex `rollback.py`），其 state 路徑是否也寫死；這決定只靠容器權限是否足夠。
6. 全域鎖檔的佈建位置與 owner（root 入口若保留，也要能開啟同一檔）。

## 8. 本票驗證

- `python3 deploy/legacy-exclusion/test_legacy_exclusion.py`：18 項 PASS（macOS，Python 3.14，連跑 3 次）。Linux 結果見 PR。
- 沒驗的：任何正式機行為、SAT 與 codex 原碼（不在 Git）、#196 最新 head 的行為（只讀 `4eedd5ee`）、root 權限下的容器實效（fixture 用同一 uid 模擬 `container_uid`）。

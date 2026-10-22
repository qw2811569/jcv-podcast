# B4 original-FD／8eb retirement fixture 複核

## 結論

- **Spec compliance：ACCEPT_NARROW_B4_AND_FIXTURE**
- **Task quality：ACCEPT_NARROW_B4_AND_FIXTURE**
- 未發現本次最小差分的阻擋性 finding。只接受 B4 原 FD lock witness 與 NativePrivate retirement fixture 修正；不代表 fullNativeSession、整合矩陣、repin、部署或 formal 接受。

## 審查基準與誠實界線

採任務指定 **base `b7d1194` → head `066f92a`** 的 `packet/exact-diff.patch`，不是 HEAD~1；涵蓋先前 `8ebcd28` fixture 修正及 B4。沒有 graph 工具，採封包 exact-source fallback：完整閱讀 `native_transaction.py`、`native_systemd.py`、三份測試（owned_lease／retire_activation／unit_load）、工作單、報告、RED/GREEN、兩份 root receipt 及 FD/OFD native 收據。未執行命令、測試、改碼或派工。

核對工具回傳的來源 SHA：

| 檔案 | SHA256 |
|---|---|
| native_transaction.py | `9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e` |
| native_systemd.py | `b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5` |
| test_native_owned_lease.py | `36b940e15ecb2ec9edc3865106ca58cf8c3a214f2f840a636c9bf542e01f2dd5` |
| test_native_retire_activation.py | `c7eae2a55f7e5fbfb1c0736d2452a7d2baac5c62b51feb2e35a432cda93ace99` |
| test_native_unit_load.py | `c613691bd2eb1be11f8073f7a6a08e40a120490c4e51841f820b0647d91a225a` |

其餘 adapter／capture／trust／entry 本輪不變，依 root receipt 六 SHA 的 before/after 相同佐證；未讀它們的 source，**不重新簽認其實作**。封包沒有完整 Git graph／完整 head tree 證明，也未提供每份外部 raw 原件；相關結論明確依 receipt／報告，而非聲稱我另行重驗。Pi 與 root 同為 OpenAI，不能算跨 family 簽字，仍須獨立 Claude 複審。

## Spec compliance

### 1. B4：原 FD／open-file-description custody

生產差分僅 transaction 的 `_kernel_lock`、bounded reader 與 pure parser。沒有改 collector、lease schema、SOURCE28、Permit、predictor；沒有重試到綠、重新 flock 或以另開 producer 作 lock 授權。

- `_kernel_lock` 要求 fd／producer／凍結 process_identity 存在；fstat 的完整 device/inode 必須等於 acquire 時保存的 producer。
- 實際讀 `/proc/self/fdinfo/<self.fd>`，不是全域 `/proc/locks`。開的是 proc metadata reader，不是替代 producer FD。
- `_read_fdinfo` 最多取 **65536+1 bytes**，多出的 1 byte 用來偵測超限；caller 拒絕大於 64 KiB，且 finally 關 metadata FD。OSError 轉 `LEASE_FDINFO_UNAVAILABLE`；非 ASCII／格式錯誤／超限轉 `LEASE_KERNEL_LOCK_MALFORMED`。
- 每條 `lock:` 都解析，要求八欄及數字 id/PID、完整 hex-major:hex-minor:decimal-inode。`->` blocked row、多餘欄位等不能被略過。整個 rows 必須恰等於 `[wanted]`：**FLOCK / ADVISORY / WRITE / frozen PID / 完整 major:minor:inode / 0 / EOF**；缺列、重複與任一語意不符均拒絕。
- 回傳 `dict(wanted)` 並非只造正確 shape：此前已驗證實讀出的唯一 row 與 wanted **鍵值完全相等**。保留 collector 原有 `type/scope/access/pid/inodeKey/start/end`，inodeKey 仍是 kernel 的十六進位 device＋十進位 inode 表示，不把數值正規化成另一種字串。`_owned_guard_effects` 仍以該 row 做 membership、排序及 guard_delta，沒有改全球 audit 原件來遷就結果。
- `_Lease.check` 的路徑與 FD dev/ino/uid/gid、`_flock_proven`、目前 PID/startTicks/bootId 與凍結 tuple 相等、完整 producer `_row`、marker／reference check 均保留。`_kernel_lock` 不另取代這些 caller guards。

真 FD/OFD 收據顯示：原 FD 與 dup 都有同一 FLOCK row；獨立 reopen 同 dev/inode 沒有 lock；透過 dup unlock 後原 FD row 消失。這支持本修正的授權來源，而不只是假資料 parser 測試。

獨立 reopen 測試保留原描述的鎖，替換 lease.fd 後新 `_kernel_lock` 仍拒絕，不能借原／held-dup 的全域 row。實際 unlock 測試也在 `_owned_guard_effects` 設 guard_delta 前拒絕。fd=None 拒絕；實際已關閉的數字 FD 在 fstat 可拋 OSError，仍是失敗而非授權；數字被重用為獨立同 inode FD 也不能通過其 fdinfo lock witness。dup 共用描述有 witness，不代表能任意改 lease.fd：完整 check 的 producer row 包含原 fd 編號。

舊 direct `_kernel_lock` 會採到 reopen 不持有的 global row，但舊 `_Lease.check` 已由 `_flock_proven` 拒絕，**不是已證全 pipeline 安全旁路**。舊並行 backup 的 `LEASE_KERNEL_LOCK_IDENTITY` 是可用性拒絕；seq_file 假說不是已證 kernel bug。

### 2. Whole transaction caller／副作用與失效時點

已追 `acquire_guard → check → _kernel_lock`、`mutate → _owned_guard_effects`、`step` 前後 boundary、backup health、publish／release／close，以及 restore retained-lease 路徑。

- 不宣稱「所有寫入前都有 producer lease」：`begin` 在其 boundary 之後的第一寫入是 transaction `.begin` registry，接著 tx directory/WAL；`step.intent` 的 INTENT WAL 寫入也先於該步 fresh boundary。這是既有 journal 流程，不是 B4 新引入的產品異動。
- guard-acquire 第一個 guard 資源副作用是唯一一次 `flock(LOCK_EX|LOCK_NB)`；隨即保存原 FD／producer／process identity 並 check。之後 `_owned_guard_effects(acquire=True)` 再取真 lock row，通過後才建立純資料 effects 與 guard_delta。
- 後續步驟在 `step` 的 before boundary 後才 mutate；`_backup` 起首及串流 health 都 `lease.check(False)`，既有 filesystem／容量／archive budgets 保留。backup custody 的首次寫入為 originals 目錄；repo marker 的首次變更是 `publish` 先 check 後 `O_CREAT|O_EXCL`。
- 真 unlock 時，direct `_kernel_lock` 在無 row 處報 IDENTITY；完整 check 更早於 `_flock_proven` 報 ORIGINAL_FD_LOST；尚無 guard_delta。獨立 reopen 同理。失鎖後 release_marker／close_guard 都先 check，不能當作成功完成或偷偷 reacquire。
- `guard-close` 的 remove-effects 計算本身不重新證鎖，但隨後 `lease.close_guard` 必須 check 才真正 close／回傳 outcome；不是 guard 失效後仍可完成 release。`release_marker` 則先 check(True) 才 unlink。after boundary 失敗保留 `HELD_REQUIRES_OWNER`；不把未知部分結果當全綠。

boundary 內部未在本輪 source 審查範圍，以上不冒充重新驗證它的實作，也不聲稱消除了所有檢查與副作用間的既有時間間隙。

### 3. 8eb：retirement fixture 真正 called API

差分只在 `NativePrivateTests`，pure 13 tests 與 production helper b05e 未改。修正符合完整 helper 的呼叫契約：

1. `_MISSING_TIMER`＋三鍵 policy 交 `run_unit_reference`；missing branch 經 `_unit_load_policy` 驗檔，再由**單一 RefUnit 自己 load 並持有**，不是先 standalone LoadUnit、放掉暫時 ref 後仍假設 loaded。測試驗 initial exact loaded，以及 missing branch／唯一 RefUnit／SHA／before。
2. 原 StartUnit→StopUnit projector 與 activation pair 保留；unlink 前完整 file CAS、原 FD bytes、inventory assertions 保留。
3. 主流程 `holder.close(expected=stopped, gc=True)` 符合現行 keyword-only API。父端驗原 child PID/startTicks、control/source FD、sealed source SHA 與 child bus FD；child 在原 connection 上 verify current stopped，僅做 own Unref，要求同 manager epoch 的後序 UnitRemoved＋兩次 non-loading NoSuchUnit。父端再驗 proof 並 wait child exit0 才關自身 channel/source。
4. 接著 RetireUnit 仍由 LoadUnit 的 causal event＋兩次 exact missing readback 證明；保留 pair hash、檔案不變、service 從未啟動、原 FD bytes、無 global reload／foreign Unref 等斷言。retire 的歷史 stopped 是受限 policy 輸入，不是假稱當下仍有 loaded object。

**cleanup 不以單一 exit0 概括：** finally 的 fallback close 會記錄 `cleanupErrors`，不斷言它為空；若已 Start/Stop，使用 acquisition properties 也可能被 helper 正確拒絕。惟 fallback 只在主流程未完成、holder 尚存時執行；此時原例外仍會向外拋，不能把該失敗變成 passed。主流程 gc-close 的例外沒有被吞。成功路徑 holder 已 None；檔案不存在、timer/service exact missing 的 assertions 仍在。另核 root receipt：`cleanupErrors=[]`、originalChildPidsStillAlive=[]、兩個 UUID files absent、non-loading GetUnit negative。因此本次成功不是靠略過真 cleanup failure。將來重跑仍必須核 receipt，不能只看 unittest exit。

原 broken fixture 的 actual NoSuchUnit-beforeRef／REFERENCE_PROTOCOL 證據應保留；這是 fixture 前提修正，不放寬 helper。

## Task quality／證據分層

| 證據 | 可支持的範圍 |
|---|---|
| `b4-true-before-red.log` | Ran7、errors3、exit1：churn 是真語意失敗；reopen／synthetic 兩項是缺新 helpers 的結構失敗，不能算三個安全反例。 |
| `b4-new-green.log` | Cloud owned7 全通，包含真 12proc churn 的 300 次 lease checks；synthetic rows 明確標示。 |
| B4 Cloud report | 完整 owned7、backup churn 六次各通、其他 targeted suites；transaction 曾因缺 Node 有1 error，沒有藏成全綠。額外 raw 路徑有列，但未全部納本 read allowlist，無法逐檔重驗。 |
| `B4-root-receipt.json` | 六 production SHA 穩定；實際 owner FD/Git/FS/archive，但 approval 為 synthetic。owned6（2 canonical＋4新增，刻意不在 dev 跑 churn）、transaction31、backup2，全 exit0／0skip。 |
| `native-retire-fixed-receipt.json` | b05e exact source 上 root→owner userbus NativePrivate1＋pure13，兩命令 exit0，cleanup 與 child death 明確查驗；不是 fullNativeSession。 |

Root6 與 Cloud7 是重疊測試，**不能加成13 unique，也不是完整 native13**。Cloud stress 與 dev root 原生實驗環境分開，fixture 不混作 native-host Capture。測試覆蓋 custody、真 unlock/reopen、canonical integration 與惡意 row，足以支持此窄差分；沒有新增 skip 或放寬 schema 的跡象。

## 未解風險／交接驗收

- F1-first-baseline／Cloudproof 為另一 scope；不因其 pending 或 pins 暫 stale 捏造本輪 bug，也不把本輪 ACCEPT 當作它已完成。
- 最終 bytes 尚待其他 reviewed 工作凍結；仍缺同一最終 source 的完整整合 matrix、相應 pins 與獨立跨 family review。不能拿舊 matrix 當新 source 全綠。
- 原生／Cloud 部分 raw 及 full Git tree 未納本包，主責須保留並核 exact SHA；我的結論不超過已讀 source 與收據。

建議主責在核准開發／隔離環境（非正式機）使用既有 owner/PATH wrapper，沿收據命令重播：

```text
/usr/bin/python3 -I -B scripts/friday-operator/test_native_owned_lease.py CanonicalOwnedLeaseTests OriginalFdKernelLockTests.test_dup_of_original_description_preserves_the_same_witness OriginalFdKernelLockTests.test_unlock_through_shared_description_refuses_before_product_effects OriginalFdKernelLockTests.test_independent_reopen_of_same_inode_never_adopts_the_lock OriginalFdKernelLockTests.test_synthetic_fdinfo_rows_refuse_with_static_codes -v
/usr/bin/python3 -I -B scripts/friday-operator/test_native_transaction.py -v
/usr/bin/python3 -I -B scripts/friday-operator/test_native_backup_streaming.py -v
/usr/bin/python3 -I -B scripts/friday-operator/test_native_retire_activation.py RetireActivationTests -v
sudo -n /usr/bin/python3 -I -B scripts/friday-operator/test_native_retire_activation.py NativePrivateTests -v
```

前四項用真非零 owner／clear-groups，NativePrivate 由真 owner 經 sudo 執行、保持 SUDO_UID，用既有 immutable b05e bundle。每次核來源 before/after SHA、count／exit／skip；原生另核 cleanupErrors、原 child PID gone、UUID files absent 及 non-loading GetUnit negative。完整 owned7／12proc churn 僅在核准 Cloud stress 環境重播；不要求 dev 再跑該壓測。其他差分接受且最終 bytes 凍結後，沿既有 matrix runner 一次驗最終整合；封包未附該 runner 精確命令，不另猜。

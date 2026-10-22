# B4：lease kernel-lock witness 改讀原 FD 的 fdinfo（Claude Cloud）

## 狀態

- 分支 `claude/p3-r2-c1-absence-uz7ct5`。上一個 commit 是 retire fixture 修正 `8ebcd28`；本修正的 SHA／tree 見 push 回報。
- **只改**：
  - `native_transaction.py::_Lease._kernel_lock`，外加同檔兩個小 helper：bounded reader `_read_fdinfo` 與 pure parser `_fdinfo_lock_rows`；
  - `test_native_owned_lease.py`；
  - 本報告與 raw log。
- **未改**：其他 production、manifest、workflow、Capture、SOURCE28（含 collector 的 `kernel_lock_audit`）、Permit、release、trust；沒有 install、VM、deploy。原 FD/inode／process／boot／startTicks／marker／producer 檢查與 no-reacquire 規則都保留。
- **SHA256：**
  - `native_transaction.py`：`2f8e0840cbf76ab83572e64ac9582af488acb8a16db7552e1f4c22e01cd3592e` → **`9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e`**
  - `test_native_owned_lease.py`：→ `36b940e15ecb2ec9edc3865106ca58cf8c3a214f2f840a636c9bf542e01f2dd5`

  修改前的值見 `raw/b4/source-before-sha256.txt`。其他 source6 成員（adapter `8cd7f308…`、systemd `b05ef68c…`、capture `907a9d54…`、entry、trust）不變；集合沒有擴張，也沒有改名。
- 這是可用性上的拒絕修正，不是安全旁路的修補。seq_file 分段讀取的假說未被證明為 kernel bug，本報告也不如此宣稱。

## 1. 原行為與實測

- **原 `_kernel_lock`。** 以 `read_text()` 讀全域 `/proc/locks`，要求恰有 1 列同時符合 pid 與 `:<ino>` 後綴；只比 inode 號碼，不比 device。
- **最終 matrix（4c2679b）。** 20 個 suite 並行時，backup_streaming 出現 1 個 `LEASE_KERNEL_LOCK_IDENTITY`。同 source 單獨跑 3/3 通過；12 個程序的 flock churn 下重現 1/6（`raw/lock-race/`）。
- **本修正的 RED 中**，舊 source 在新的 churn 測試裡再次以 `LEASE_KERNEL_LOCK_IDENTITY` 失敗（§4）。

## 2. 修正

**依據的 OS 事實：**
- kernel `Documentation/filesystems/proc.rst` §3.8：fd 相關的 lock 列在該 fd 的 fdinfo；
- flock(2)：dup 出來的 FD 共用同一個 open description，獨立 open 同一 inode 則各自獨立。

本容器實測與 root 的 `fdinfo-original-description-native.json` 一致：
- 原 FD 與 dup 的 fdinfo 都有同一列 `lock:\t1: FLOCK  ADVISORY  WRITE <pid> fe:00:<ino> 0 EOF`；
- 獨立 open 同 dev/inode 的 FD 沒有 lock 列；
- 經 dup 解鎖後，原 FD 的 lock 列消失。

**`_kernel_lock()` 現在依序做：**
1. 要求 `fd`／`producer`／`process_identity` 都存在，且 `fstat(fd)` 的 `(dev, ino)` 等於 producer，否則 `LEASE_ORIGINAL_FD_LOST`。
2. `_read_fdinfo(self.fd)`：只讀**原保留 FD** 自己的 `/proc/self/fdinfo/<fd>`，上限 64 KiB，超過即 `LEASE_KERNEL_LOCK_MALFORMED`；OSError 則 `LEASE_FDINFO_UNAVAILABLE`。
3. `_fdinfo_lock_rows`（pure）：每一個 `lock:` 列都必須恰好 8 個欄位，格式為 `<n>:`、`<type>`、`<scope>`、`<access>`、十進位 pid、`<hex>:<hex>:<dec>`、`<start>`、`<end>`。blocked waiter（`->`）、多餘欄位、非數字 pid、壞 inodeKey 都拒絕，不會略過。
4. 要求列集合**恰為**一列，等於：
   ```
   {type:FLOCK, scope:ADVISORY, access:WRITE, pid:<凍結的 owner pid>,
    inodeKey:"%02x:%02x:%d" % (major(st_dev), minor(st_dev), st_ino), start:"0", end:"EOF"}
   ```
   即 device 與 inode 都要相符、range 為 0..EOF。缺列、重複、錯 device／pid／type／access／range 都是 `LEASE_KERNEL_LOCK_IDENTITY`。
5. 回傳的 canonical row 鍵與值都與原 schema 相同（`type/scope/access/pid/inodeKey/start/end`），也與 collector 的 `kernel_lock_audit` 由同一行文字產生的 row 相同。所以 `guard_delta.kernelLock`、`afterKernel` 與 `lock not in kernel` 比較都不變。

**沒有做：** 放寬全域比對、retry 到綠、無界讀取、接受缺列或重複、重新 flock、以替代 producer FD 當授權、寫死 row 或 coverage、改 collector 語意。

## 3. 測試（`test_native_owned_lease.py::OriginalFdKernelLockTests`）

真私有 producer 檔、真 flock，owner 為 1001／1002，`--clear-groups`：

- `test_original_fd_witness_stays_valid_under_unrelated_lock_churn`：12 個無關程序各持 60 個 flock 並反覆解鎖再上鎖，並斷言 `/proc/locks` 大於 16 KiB（多 chunk）。在這期間 `lease.check(False)` 加 `_kernel_lock()` 跑 300 次，每次都等於獨立算出的期望 row。
- `test_dup_of_original_description_preserves_the_same_witness`：dup 時與關閉 dup 之後，row 不變且 `check` 通過。
- `test_unlock_through_shared_description_refuses_before_product_effects`：經 dup 做真 `LOCK_UN` 之後：
  - `_kernel_lock` 為 `LEASE_KERNEL_LOCK_IDENTITY`；
  - `check` 為 `LEASE_ORIGINAL_FD_LOST`；
  - 產生 product effects 的 `backend._owned_guard_effects` 在產生 effects 前就以 `LEASE_KERNEL_LOCK_IDENTITY` 拒絕，`guard_delta` 仍為 None；
  - `close_guard` 也拒絕。fixture 只關自己的 FD，不重新上鎖。
- `test_independent_reopen_of_same_inode_never_adopts_the_lock`：獨立 open 同 dev/inode 的 FD，其 fdinfo 沒有 lock 列。把 lease.fd 換成它時，`_kernel_lock` 為 `LEASE_KERNEL_LOCK_IDENTITY`，`check` 為 `LEASE_ORIGINAL_FD_LOST`；換回原 FD 後恢復正常。
- `test_synthetic_fdinfo_rows_refuse_with_static_codes`（**SYNTHETIC**：以真 fdinfo 為底，只替換 lock 列的 bytes；不偽造 actual UID）：
  - 下列各情況為 `LEASE_KERNEL_LOCK_IDENTITY`：缺列、重複、錯 device（major+1）、錯 inode、錯 pid、POSIX、READ、range 0..100；
  - 下列各情況為 `LEASE_KERNEL_LOCK_MALFORMED`：blocked `->`、多餘欄位、非數字 pid、壞 inodeKey、超過 64 KiB；
  - 正確的列仍得到期望 row。
- 原兩個 `CanonicalOwnedLeaseTests` 不變。

## 4. RED（舊 transaction `2f8e0840…`，只換回這一個檔；raw 在 `raw/b4/red/`）

- **`owned_lease`**（`owned_lease-old-transaction-2f8e.log`）：Ran 7，FAILED (errors=3)，exit 1。
  - **churn 例：** 舊全域讀取在真 churn 下 `LEASE_KERNEL_LOCK_IDENTITY`，屬語意性失敗。
  - **reopen 例與 synthetic 例：** 舊檔沒有 `_read_fdinfo`／`_fdinfo_lock_rows`，屬結構性失敗。
- **reopen 的語意 probe**（`reopen_probe.py`，結果在 `reopen-probe.jsonl`）：
  - 舊 source 下，`_kernel_lock` 對獨立替代 FD 回傳原 description 的 lock row，`adopted: true`。舊 `check()` 仍會因 `_flock_proven` 拒絕，但 `_kernel_lock` 本身採用了不屬於該 FD 的列；
  - 新 source 為 `adopted: false`，`LEASE_KERNEL_LOCK_IDENTITY`。

## 5. 最終 B4 bytes 上的結果（raw 在 `raw/b4/final/`）

- 同時跑 12 個 suite，跑前後 SOURCE_STABLE，全部 0 skip。
- **OK：** owned_lease 7、backup_streaming 2、restore_canonical 22、ff_canonical 3、git_ff 9、git_undo 3、marker_git 5、reload_backend 17、adapter 25、capture 33、ci 112。
- **環境失敗：** transaction 31 個中 1 error（`test_10` 缺 Node，未安裝）。
- **churn 比較**（機率性，不是證明；raw 在 `raw/b4/churn/`）：
  - 同一 12 程序 churn（`/proc/locks` 約 36.5 KB）下，新 source 的 backup_streaming 0/6 失敗，owned_lease 3/3 OK；
  - 舊 source 先前為 1/6 失敗。
- **未跑：** typed_restore_canonical 與 20-suite 完整 matrix。依指示等其他已審差分的 bytes 凍結後，再統一跑一次整合 matrix。
- **不能在本容器驗：** NativePrivate（真 root→owner＋user manager）。
- **之後需要：** root/Pi 加一位獨立 Claude 審查，才可 repin 或接受。`nativeAllowed`／formal 不變。

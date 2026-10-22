# 獨立跨 family source 審查：B4 retained-FD kernel witness 與 retire-activation NativePrivate fixture

## 判定

| 項目 | 判定 | 一句話理由 |
|---|---|---|
| Spec compliance | **ACCEPT_NARROW_B4_AND_FIXTURE** | `_kernel_lock` 改讀**原保留 FD** 自己的 fdinfo，要求恰好一列精確的 FLOCK row；沒有重新 flock、沒有 fallback，也沒有改 collector。fixture 只移除過時的 LoadUnit 前提，production 的拒絕沒有放寬。 |
| Task quality | **ACCEPT_NARROW_B4_AND_FIXTURE** | 負例走真的 FD／flock，synthetic 案例有明確標示；RED／GREEN 保留舊 source 的原始 log；fixture 原有的有意義斷言都保留。另有兩項非阻擋觀察（§5）。 |

**接受範圍只有：**
- `native_transaction.py` 從 `2f8e0840…` 改為 `9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e`，限於 `_read_fdinfo`、`_fdinfo_lock_rows`、`_Lease._kernel_lock` 三處；
- `test_native_owned_lease.py`（`36b940e1…`）；
- `test_native_retire_activation.py`（`c7eae2a5…`）。

**不在本審範圍：**
- typed72／完整 20-suite matrix（仍 PENDING，等 F1–F4 source 凍結）；
- native／runtime pins（在 9c4e 之後暫時 stale）；
- F1 first-baseline candidate 與 Cloud release proof（另一位作者在 066 之後的工作）；
- full NativeSession、staging、formal、CI、deploy。

原 `SOURCE.json` 的 `nativeAllowed:false`、`formal:false` 不變。本審不授權任何 release plan、native、staging、CI 或部署。

## 1. 身分與 exact subject

- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`（`anthropic_cloud`）。`get_session` 回報 `session_context.model=claude-opus-5-5`、`last_served_model=claude-opus-5-5`。我沒有實作 B4 或這個 fixture。root 與 Pi 是 OpenAI，所以本審是跨 family 的獨立審查。
- 差分範圍：`b7d11946f28363142314b5cb50c6bc845425a636` → `066f92a94ce612acd79ced5db23e404276804f0d`，取自 `origin/claude/p3-r2-c1-absence-uz7ct5`。**不是 HEAD~1。** 中間有兩個 commit：`8ebcd28`（fixture）與 `066f92a`（B4）。
- 在 head 的 detached worktree 實算 production SHA：
  - transaction `9c4e919e…`；
  - adapter `8cd7f308…`、capture `907a9d54…`、entry `0ac17a54…`、systemd `b05ef68c…`、trust `2bf1dedf…`，與先前接受的值相同。
- 兩個測試檔的 SHA 與報告相符。
- production 差分只有 `native_transaction.py`（+71／−25 行中屬於它的部分）；其餘是兩個測試檔、兩份報告和 raw log。
- **我實際做的：** 讀完整個 diff；讀相關呼叫端，包括 `_Lease.acquire_guard`／`check`／`close_guard`、`_flock_proven`、`NativeBackend._owned_guard_effects`、collector 的 `kernel_lock_audit`、`native_capture._audit`、helper b05e 的 `run_unit_reference`／`UnitReference.close`／`_unit_load_protocol`、sibling 的 `test_native_unit_reference`；也讀了兩份報告與 `raw/b4/red`、`raw/b4/final`、`raw/b4/churn`、`raw/retire-fixture`。
- **我沒做的：** 沒有跑任何測試或 native 操作，沒有改 production、測試、pins 或 workflow。

## 2. B4：`_kernel_lock` 的實際副作用鏈

### 2.1 新程式

位置：`native_transaction.py:245-276, 341-362`。

1. **前置條件：** `fd`、`producer`、`process_identity` 三者都要存在，且 `fstat(fd)` 的 `(dev, ino)` 等於凍結的 producer；否則 `LEASE_ORIGINAL_FD_LOST`。
2. **`_read_fdinfo`：** 只讀 `/proc/self/fdinfo/<原 fd>`，上限 64 KiB 加 1 byte。迴圈邊界我逐步推過：讀到上限就停，超過上限由呼叫端以 `MALFORMED` 拒絕。開檔用 `O_CLOEXEC`，並在 `finally` 中 close。
3. **`_fdinfo_lock_rows`（pure）：** 每一個 `lock:` 列都必須剛好 8 個欄位，並逐欄驗格式；`->` 的 blocked waiter 列有 9 欄，因此會被拒絕。ascii decode 失敗也拒絕。
4. **比對 `rows == [wanted]`：**
   - `wanted` 包含 type、scope、access、凍結的 pid、`%02x:%02x:%d`（major:minor:ino）、`start="0"`、`end="EOF"`；
   - 相符就回傳 `dict(wanted)`，不相符就 `LEASE_KERNEL_LOCK_IDENTITY`。

### 2.2 呼叫端與第一個副作用

| 呼叫端 | 位置 | 時點 | 結果 |
|---|---|---|---|
| `acquire_guard` → `check(False)` | `:308-332` | 在 `flock` 和設定 `process_identity` 之後；guard_delta 尚未建立 | 失敗時 fd 被 close，例外往上拋；還沒有任何 product effect |
| `check()` | `:386-417` | 原有 `_flock_proven`、fd／path inode、process 與 boot 身分、producer bytes 的檢查之後 | 有 guard_delta 時，lock 也必須等於 `guard_delta["kernelLock"]`。原有的 marker 檢查全數保留 |
| `_owned_guard_effects(acquire=True)` | `:859-886` | 產生 effects **之前**就取 lock | 必須 `lock not in kernel`；之後 afterKernel 等於 beforeKernel 加 lock（排序）。失敗時 `guard_delta` 不會被設定（測試 `test_unlock_through_shared_description…` 有斷言） |
| `close_guard` | `:444-449` | 先 `check(False)`，之後才 `os.close` | 失敗時不關 fd、不 reacquire |

### 2.3 canonical 表示

- row 的鍵與值和 collector `kernel_lock_audit`（`source/friday-r14-collector/native_collector.py:284-295`）由同一行文字解析出的 row 相同：`type/scope/access/pid(int)/inodeKey(str)/start/end`。
- Linux 的 `/proc/locks` 和 fdinfo 的 `lock:` 列都由同一個 kernel `lock_get_status` 產生，device 印成 `%02x:%02x`。
- 就算格式有任何不一致，after-Boundary 也會拿 collector 實讀的 kernelLocks 與 `afterKernel` 做完整比較，結果是 `FULL_CAPTURE_DRIFT`／`OWNED_IDLE_DELTA_INVALID`，屬於 fail-closed。lease 端**沒有**辦法把不存在的 row 寫進 canonical 而被接受。
- 這個 witness 不讀全域其他 row，也不採用未知的 row。

### 2.4 與舊行為的比較

- 舊程式讀全域 `/proc/locks`，只比 pid 與 `:<ino>` 後綴。
- reopen probe（`raw/b4/red/reopen-probe.jsonl`）實測：舊 `_kernel_lock` 會把原 description 的 row 回傳給一個獨立 reopen 的 FD（`adopted:true`）；新程式回 `LEASE_KERNEL_LOCK_IDENTITY`。
- 依指示，我不把這說成整條 pipeline 的安全旁路：舊 `check()` 原本就會先以 `_flock_proven` 拒絕。這個改動是讓 witness 本身也正確。
- churn 下的舊 RED（`raw/b4/red/owned_lease-old-transaction-2f8e.log`）是語意上的 `LEASE_KERNEL_LOCK_IDENTITY`；另外兩個 error 是結構性的（舊檔沒有新函式），報告也照此標示。
- seq_file 分段讀取的解釋仍是**假說**，不是已證實的 kernel bug。

## 3. fixture（8ebcd28）

### 3.1 改動內容

- **setup：** 改用 b05e 既有的 `run_unit_reference(..., before=_MISSING_TIMER, policy={unit_install_dir, unit_file, file_state})`。簽名 `native_systemd.py:2199` 接受 `policy`；只送一次 RefUnit，同時 load 並 hold。新增斷言 `(branch, calls, sourceSha256, before) == ('missing', [RefUnit], SHA, _MISSING_TIMER)`，並保留原斷言 `initial == t.loaded(...)`。
- **主流程 release：** `holder.close(expected=stopped, gc=True)`，符合現行 keyword-only 簽名 `close(*, deadline_monotonic, expected, gc)`（`native_systemd.py:2174-2191`）。gc 分支要求精確的 `removed`、兩次 `noSuchUnit`、`after` 為 None；與已通過的 sibling 用法 `test_native_unit_reference.py:311` 相同。
- **之後的 `RetireUnit`：** `_unit_load_protocol`（`native_systemd.py:1665-1720`）只送一次 LoadUnit，要求 load-stage 事件，並兩次讀到 projection（等於 missing）。物件已被 GC 時這個順序才自洽；若 cached 物件還在，會明確失敗為 `SYSTEMD_RETIRE_REQUIRES_RELOAD`，不會靜默通過。
- **cleanup：** 只有在 holder 未正常釋放的失敗路徑上才會執行；用 `close(gc=False, expected=holder.proof['properties'])`，例外記入 `cleanupErrors`。

### 3.2 cleanupErrors 有沒有遮住洩漏

沒有。cleanup 之後原有斷言照舊執行：

- UUID 檔已不存在；
- `cleanupTimer == _MISSING_TIMER`；
- service 是 not-found＋inactive。

若 own ref 洩漏，被 held 的物件會讓 cleanupTimer 不等於 missing，斷言失敗。若是其他 foreign 的 Unref 或物件仍存在，同一組斷言也會失敗。原 try 區塊的例外已寫入 `record['error']` 並 `raise`。fixture 沒有 global reload，也沒有 external Unref。

### 3.3 原意義保留

- Start／Stop 兩個 activation proof；
- unlink 前的 dev/ino/uid/gid/bytes 與原 FD bytes 核對；
- RetireUnit 的 projection 與 readback 都是 exact missing；
- service 從未啟動；
- 只關閉自己的 holder。

這個 fixture 不呼叫 B4 的 transaction witness。

## 4. 證據分級

| 證據 | 層級 | 結論 |
|---|---|---|
| 本審 | 靜態 | 第 2、3 節 |
| `raw/b4/red/*` | Cloud 實跑，舊 source | churn 下語意 RED；reopen `adopted:true` → `false` |
| `raw/b4/final/*` | Cloud 實跑，B4 bytes | 12 個 suite 全 OK，0 skip；transaction 31 中 1 個缺 Node 的環境失敗**保留**；churn 下新 source 0/6 失敗 |
| `raw/retire-fixture/*` | Cloud 實跑，synthetic | pure 13 OK；NativePrivate 因容器限制失敗（1001 != 0），照實保留 |
| root 實跑 transaction 9c4e：owned_lease 選 6（canonical 2＋新 4，排除本機 12 程序 churn）、transaction 31（含 Node）、backup_streaming 2，皆 0 skip、exit 0，sourceStable 6 | **root 轉述，原始收據尚未在審查分支** | 收據回收前只當轉述，不當我自己跑的結果 |
| root 實跑 b05e 的 retire NativePrivate 1 案＋pure 13 PASS：沒有 cleanupErrors、children 已回收、UUID 檔不存在、不載入的 GetUnit 為負 | root 轉述，component 證據 | 不是 full NativeSession |
| root 原 FD native 實驗（原 FD 與 dup 有 lock；獨立 open 沒有；own unlock 後 row 消失） | root 轉述，也與 Cloud 本機觀察一致 | 不是 NativeSession |
| typed72／20-suite final matrix | **PENDING** | 不因 pending 而算成 code bug |

原 4c 的 backup ERROR 與相關 log 保留；我沒有把任何數字加總成 unique 或 full-native。

## 5. 非阻擋觀察（不是 bug，結果都是拒絕而非誤收）

- **N1 檔案系統的 device 表示。** wanted 的 device 取自 `fstat().st_dev`，kernel 印的是 superblock 的 `s_dev`。這兩者在 ext4、xfs 上相同；若 producer 檔位於 st_dev 與 s_dev 不同的檔案系統（例如 btrfs subvolume），新程式會 `LEASE_KERNEL_LOCK_IDENTITY` 拒絕。舊程式只比 inode，不會拒絕。這只影響能不能跑，不影響安全。我沒有觀察實際部署的檔案系統，請 native acceptance 時在真主機記錄 producer 檔所在的檔案系統。最小處置是記錄觀察，不改碼。
- **N2 B4 只修 lease 端。** Capture 端仍由原 SOURCE28 collector 讀全域 `/proc/locks`（`native_capture.py:403` → `kernel_lock_audit`）。全主機無關的 flock 變動，仍可能讓兩次 sample 的比對失敗（`CAPTURE_RACE`），或讓 Boundary 判為 drift。這是原設計的 fail-closed 行為，而 SOURCE28 不能修改，所以不屬 B4 範圍；只提醒 D1 時要在安靜窗口讀取。

## 6. 結論

**ACCEPT_NARROW_B4_AND_FIXTURE。** 範圍限於 transaction `9c4e919e…` 的 kernel-lock witness、以及兩個測試檔的 exact bytes。repin、final matrix、native／NativeSession、staging、formal 都另外待驗，我不預先簽署。

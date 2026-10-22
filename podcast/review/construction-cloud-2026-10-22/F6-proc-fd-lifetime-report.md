# F6：`_RealReader` proc FD 列舉生命週期修正（source／targeted tests checkpoint）

- 作者：同一位 Cloud 作者，F6 窄包。範圍只有 `native_capture.py` 與 `test_native_capture.py`。由 Root、Pi 與獨立 Claude 做差分審。
- Base：`5e0b93f`（F5 第一 checkpoint）。F6 與 F5 會一起進同一次最終 source freeze／matrix；**最終 matrix 沒有跑**。
- 依據：Root 的 sudo-root 實證收據（`native-proc-self-audit-root-probe.json`，2026-10-22T05:54:57Z，`euid=0`）與 Root 的未寫 production 原型（`native-proc-self-audit-probe.py`）。下文的引用直接取自 Root 的訊息；那份收據原件不在本 repo。

## 1. 根因

- 原 collector 的 `proc_audit(b)` 用 `(p/'fd').iterdir()` 逐一列出 FD，再對每個做 `os.readlink`。PID 仍存活時若遇到 `FileNotFoundError`，會正確地報 `FD_RACE`。
- `_RealReader.proc` 原本是普通 `Path("/proc")`。Python 3.13 的 `Path.iterdir` 會先把整份 listing 讀成清單，**再關掉自己用來列舉的目錄 FD**，然後才回傳。
- 掃描自己的 PID 時，清單裡因此會包含那個已關閉的 FD 號。之後讀 fdinfo 時的暫時 open 還會重用這個號碼，所以每次都會重現 `FD_RACE`。
- 原 `NativeBackend` 靠「exact type 時跳過 self」避開了這個問題，但 `_RealReader` 不是那個型別，所以這是既存的接線缺陷，也會擋住 native 採集。Root 已在 euid 0 下實證：原 Path 是 `FD_RACE`；原型 idle 結果為 `[]`；自己開 O_RDWR repo FD 會被原 collector 觀察到。

## 2. 修正（exact）

`native_capture.py`：

- 新增 `_StreamingProcPath(type(Path()))`，`iterdir` 改用 `with os.scandir(self)` 逐一 yield `type(self)(entry.path)`。
- `_RealReader.__init__` 只改一行：`self.proc = _StreamingProcPath("/proc")`。
- `/` 運算子會保持這個 subclass，所以 `/proc/<pid>/fd` 也是串流列舉；列舉用的 FD 會一直開著，直到原 loop 讀完。這個 FD 是 O_RDONLY，而且不在 repo 內，所以不會被判為 writer。

**沒做的事**：
- SOURCE28（含 collector `2763e678…`）一個 byte 都沒動；Capture、Permit、coverage、gaps 都沒變。
- 沒用 NativeBackend type 偽裝、沒加 PID／FD 白名單、沒排除 self 或 iterator FD、沒吞 `FD_RACE`、沒新增 auditor-owned lease exclusion。
- 沒有全域 monkeypatch pathlib，也沒有讓 caller 選擇 proc 根目錄。
- proc root、fdinfo、cgroup、kernel scope 都沒變。

F5 的 prep idle 改走同一個 pinned receiver：`modules['native_capture']._RealReader(...)._audit({})`，也就是原 `C.proc_audit`、`kernel_lock_audit`、`cgroup_audit`。F5 先前自寫的較鬆 `/proc` cgroup scanner 已刪除。

| 檔案 | before（5e0b93f） | after |
|---|---|---|
| `native_capture.py` | `5a18ef90254811e11cd73c63c9bbb657e2f2314af52b136b4ec0a816b0ddf6fa` | `f6916b61ea18279d1247f5624cc1c0325f46f49eb92439cc9ac703994535f47d` |
| `test_native_capture.py` | `ae18f585c15f3c6effcb4375ab2335679a4ce09af27de347d514cfb6236ac75f` | `8764ad2cde459531e9361c361b0fce6bb1d43e8195f2a4c9602f167fa108c8f0` |

Exact diff：`raw/f6-proc-fd-lifetime/f6-exact-diff.patch`，SHA256 `326334f75449b9bbaea0b1d5ebc3bd97050a2d38ccdffcc267b12be11bd0a5ca`，174 行。`native_capture.py` +14／−1。

## 3. Consumer 測試：`RealReaderProcLifetimeTests`（6 個）

每個 PID 的 stat、cmdline、cgroup、fd、fdinfo 讀取與所有 FD syscall 都是真的；**只有 PID 根目錄的列舉是 SYNTHETIC**：一個私有目錄，內含指向真 `/proc/<PID>` 的 symlink，加上指向 `/proc/locks` 的 symlink，因此不會列舉到其他 host 程序。

1. 驗證接收器型別。
   - `reader.proc` 是固定的 `_StreamingProcPath("/proc")`，`/` 會保持型別。
   - reader 不是 NativeBackend，所以沒有依型別跳過 self 的捷徑。
2. 自己 PID 的連續掃描。
   - 用 pre-F6 的 materialized `Path`：原 collector 回 `FD_RACE`，這就是回歸證據。
   - 用 streaming 版本連續掃 5 次，結果都是 `[]`，FD 數量不變。
3. 自己 PID 持有的 repo FD。
   - O_RDONLY：不是 writer。
   - O_RDWR：原 collector 產出確切的 row（pid、startTicks、`laneProcess:false`、writePathShas、cgroupSha）；完整的 `reader._audit({})` 也保留這個自己的 writer row（沒有 self-skip，可見 Guard／Boundary／predictor 對 own writer row 的預期沒被破壞）。
   - 關掉 FD 後不再有 writer。
4. 真的 foreign child：一個 `python3 -I -B` 子程序持有私有 repo 的 O_RDWR FD，被原 collector 觀察到（真 row，不是 mock）。
5. foreign FD 在 PID 仍活著時消失：child 真的在列舉中途 `close(90)`，原 collector 回 `FD_RACE`，沒被吞掉；child 仍存活；本程序 FD 數量不變。
   - 觸發點用 SYNTHETIC timing hook：先消化第一個 entry，再要求 child 關閉。listing 已經讀進還開著的 directory stream，仍會列出 90。
6. 提前結束與例外都不留 listing FD：for-loop 中 break、`next` 一次後 `del`、loop body 拋例外，以及 `proc_audit` 因 `PROC_PERMISSION_GAP` 中止（SYNTHETIC readlink 權限錯）之後，本程序 FD 數量都不變。

新類別已加進 `test_native_capture.py` 自己的 `__main__` suite（原本只載 `NativeCaptureTests`）。capture 的測試數因此從 47 變成 **53**，root 需更新 CI 的 pythonCounts／membership。

## 4. 結果（nonzero owner 1001/1002、`--clear-groups`、`env -i`、`-I -B`）

| 測試 | exit | 結果 | log |
|---|---|---|---|
| `test_native_capture.py` | 0 | 53 OK（含新 6 個），0 skip | `raw/f6-proc-fd-lifetime/test_native_capture.log` |
| `test_native_adapter.py` | 0 | 32 OK | F5 raw 目錄，同 bytes |
| `test_native_ci.py` | 0 | 112 OK | F5 raw 目錄，同 bytes |
| `test_native_unit_reference.py` | 1 | 44 OK，2 FAIL，0 skip | F5 raw 目錄，同 bytes |
| `test_native_trust.py` | 0 | 43 OK | F5 raw 目錄，同 bytes |
| `test_native_systemd.py` | 0 | 33 OK | F5 raw 目錄，同 bytes |
| `test_native_owner_observer.py` | 0 | 21 OK | F5 raw 目錄，同 bytes |

`test_native_unit_reference.py` 的 2 個 FAIL 是：既有的容器環境 `NativePrivateTests`，以及設計上必須 fail closed 的 staging-only native 測試。prep custody 的 idle 現在也走真 `_RealReader` 加原 collector，在 SYNTHETIC PID 根目錄上真讀自己 PID 的 FD。

**Mutation**（`raw/f5-staging-service-prep/mutation.log`）：
- `capture-reader-plain-path`：capture 1 個 failure。
- `capture-streaming-materialized`：capture 3 個 error；prep custody 16 個 error。
- 兩者都被抓到。

**沒有跑**：
- 已知「原完整 typed72」所屬的 transaction 與最終 matrix 沒跑，要等凍結後同版本一起驗證。
- 任何 root、整機或 native 層級的測試都沒跑。依 Root 原件，整機原型仍會因其他真程序的 FD 變動而 `FD_RACE`，這個拒絕照常保留，不冒稱整機或 native 已綠，也不偷偷跳過其他 PID。
- owner euid 1001 下的整機 `PROC_PERMISSION_GAP` 只是 owner 診斷，不能當 root 結果。

## 5. 交給 Root

- 重新 pin `native_capture.py`（以及 F5 的 `native_systemd.py`、`native_trust.py`），並做三方差分審。
- CI 的 capture count 從 47 改為 53；MEMBERS 加入 F5 的兩個新類別。
- 這個原型不是 installed bootstrap，也不是 NativeSession proof，不能取代真 staging。

## 6. 第二輪：對照 Pi `pi-CI-budget-proc-design/review.md`

**依據**：Pi 的報告 `dd70cd9a4af3fc410e8ecfc8bc7ea8861a39c01497ef36e8bf15cfde69e4f059`（root 分支 `f82eb2b`），結論是 PROC_DESIGN_ACCEPT。這只代表設計被接受，不代表 implementation 或 native 已被接受。

**Production 檔案沒改**：`native_capture.py` 仍是 `f6916b61…`。新 Path 沒有先把 fd iterator 轉成 list 或排序，沒有 selfskip、沒有偽裝 NativeBackend，SOURCE28 也沒動。

**本輪補上的測試**（逐項對應 Pi 的必加清單）：

| 測試 | 驗什麼 |
|---|---|
| `test_observable_pid_reuse_is_still_pid_reused` | 真的子程序讀完 fd 後，同一個 PID 名稱改指向另一個真程序（本程序），讓 start 與 end 的 startTicks 不同。原 collector 回 `PID_REUSED`，FD 數不變。改指向是 SYNTHETIC 列舉，stat 都是真讀。 |
| `test_pid_exit_during_fd_iteration_stops_early_without_fd_leak` | 真的子程序在第一個 fd entry 之後真的退出。原 loop 走自己的 early-stop（`break`）與 skip 路徑，結果是 `[]`，**suspended generator 及時關閉**，FD 數不變。 |
| `test_owned_lease_holder_keeps_its_own_writer_and_lock_rows` | 本程序以 O_RDWR 開啟 producer lock 並 flock，模擬 owned lease。`reader._audit` 保留自己的 writer row（pid 與 lock path 的 sha）和自己的 kernel FLOCK row，沒有被 self-skip 掉，原 Guard／Boundary 預期的 row 還在。 |

既有的 exception 與 early-stop 測試保留：for-loop 中 break、`next` 後 `del`、loop body 拋例外、`PROC_PERMISSION_GAP` 中止、`FD_RACE` 中止。每一種結束方式之後都量測 FD 數；這是實際量到的及時釋放，不是靠假設 with 會無條件清理。

**計數**：capture 從 53 變成 **56**（`RealReaderProcLifetimeTests` 共 9 個）。

**結果**（log 在 `raw/f6-proc-fd-lifetime/`）：

| 測試 | 結果 |
|---|---|
| capture | 連跑 3 次，每次 56 OK，0 skip（`test_native_capture-run1..3.log`） |
| adapter | 32 OK |
| trust | 43 OK |
| unit_reference | 44 OK，2 FAIL（同前：既有環境失敗與 staging-only fail closed） |

`test_native_capture.py`：`8cdb43deeb1a8afa56f98841fe604b063972f4dc5972a7b64c86c7129a6b8dfa`。

完整 F6 diff（以 5e0b93f 為基準）：`raw/f6-proc-fd-lifetime/f6-exact-diff.patch`，`b04350d9fe002e8ed70c935fb3457fd4dc4fb83c96a738be87fb841c3b8f1e1e`，219 行。

**沒有跑**：
- Pi 驗收清單中的 `test_native_typed_restore_canonical.py`（typed72）與 `run-checks.py`，屬最終 frozen matrix，要等 root 給整合後的 exact commit 再一次跑完。
- 任何 VM、CI 或部署操作。
- 沒有合併 root 的 manifest 或 pins，也沒有自行改 pin。

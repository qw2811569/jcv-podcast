# F5-C1 v3 實作 checkpoint（source/tests）

**依據**：
- Pi v3 ACCEPT_DESIGN，report SHA `7feb18607ac7717601fbee2332335aa5d0c3751770f836873f9e1eabbc7225a0`；
- 獨立 Claude ACCEPT_DESIGN P1–P4，report SHA `62c7a6a24854a3c5868bbcf96d69272fe3c6bc197b431d5e0c257896eaa3dcc3`。

**Base**：`8163cb3`（`native_systemd.py` 當時為 `9de4ced5…`）。

**前一版 WIP**：`eaaf6dc`。本版只增加 3 個測試，source bytes 與 WIP 相同。

**本次範圍**：`native_systemd.py`、`test_native_unit_reference.py`，以及新的 raw 目錄 `raw/f5-c1-v3/`。

**沒動的範圍**：
- G1、pins、CI、VM、MEMBERS；
- capture（`f6916b61…`）、trust（`16aa291d…`），兩者 bytes 都不變；
- Root `c685c1a` 的 hunk。

**也沒做的事**：
- 沒跑長 matrix；
- 沒有新增 driver、CLI 或 flag；
- 公開的 `prepare`、`check`、`close` signature 不變；
- 測試沒有任何 skip 或 expectedFailure。

本 checkpoint **不宣稱 source 已被接受**，交給 Pi 與獨立 Claude 做 source 審。

## Exact bytes

| 檔案 | SHA256 |
|---|---|
| `native_systemd.py` | `536c8b1e898cf24a52a82f67d8a4c3d45219691f15f4b972bfaa439b50c549ab` |
| `test_native_unit_reference.py` | `43ecf22a7b6bbc755ffce97d93ed23e9d75b371d73aa871ca0e4d8b693142c6b` |
| `raw/f5-c1-v3/f5-c1-v3-vs-8163cb3.patch` | `a9c64603691c769175cce8a35361b16474495fb81275775d488f777e65c27d49`（1597 行；+1030／−163） |
| `raw/f5-c1-v3/f5-c1-v3-tests-vs-wip-eaaf6dc.patch` | `27a585fcf090e9869b2ec8f6c3008fde605a393d632982d1481c9316a98d1861`（44 行，只有 tests） |

## 實作摘要（對照 v3 設計）

**傳遞方式**：沿用同一條 SEQPACKET。`watch` packet 以 `SCM_RIGHTS` 恰好傳 2 個 FD：
1. 一個 live inotify queue；
2. 一個 memfd，加了四種 seal，並經 `/proc/self/fd` 重開為 RO，作為 map。

**上限**：map ≤ 1 MiB，watches ≤ 512，events ≤ 4096。handoff 之後只有 child 讀 queue。

**child 收 FD 的規則**：
- 使用 `MSG_CMSG_CLOEXEC`；
- TRUNC、CTRUNC、FD 數量不對、FD 類型不對、map 的 sha 或 bytes 不符，一律拒絕，並把所有收到的 FD 全部關掉；
- 主迴圈收到任何多餘的 FD 也會拒絕。

**map 只是資料**：
- 用 canonical JSON 驗證，不執行其中任何內容；
- child 不依 path label 去 open 或 add_watch；
- child 依 kernel fdinfo 驗證 wd 集合、sdev（以 `>>20`／`&0xfffff` 拆出，對照 `os.major`／`os.minor`）、ino、mask。

**監看範圍**：
- held 的 template、pin、config、manifest，加上完整的固定 namespace ancestry（從 `/` 起，每層只篩下一個名稱；若有缺層，改由最近的現存祖先監看）；
- `unitDirs` 與 inventory 目錄整個目錄監看；
- policy 的 inode，以及 bootstrap 與全部 36 個 SOURCE／bootstrap closure 檔，每個都核對 entry witness 與 sha；
- 同一個 inode 用 `IN_MASK_ADD` 合併 mask。

**policy 凍結**：close 開始時，合法的 index advance 先寫入 INDEX_ADVANCE。之後 `ctx.seen` 凍結，close 窗口內的 policy 必須與它完全相同。

**epoch**：closing 窗口訂閱 `NameOwnerChanged`（`arg0=org.freedesktop.systemd1`），收到即拒絕。

**狀態真實性**：control 端 EOF 一律判為 `PREP_LOST`，不會誤報為仍持有。

## 實際的 first side effect 與順序 trace

完整 trace 見 `raw/f5-c1-v3/close-order-trace.log`，由 `trace_v3.py` 產生；用最終 bytes 重跑，結果與 WIP 版相同。

| # | 動作 |
|---|---|
| 001 | **第一個 side effect**：durable CLOSE_INTENT |
| 002 | 送出 `close` |
| 003–017 | child 的完整 verify：N absent 兩次，加上 jobs |
| 018 | FENCE |
| 019 | parent host round |
| 020 | 武裝 24 個 watch |
| 021 | `SCM_RIGHTS` 傳送 |
| 022 | WATCH_READY |
| 023 | 送出 `unref` |
| 024–028 | child tail：jobs → drain → epoch → Refs → drain |
| 029 | TAIL |
| 030 | **Root 的最後一次 host round**：fresh metadata、bootstrap、policy frozen、FD／inventory、idle audit |
| 031 | durable CLOSE_INTENT |
| 032 | commit |
| 033 | child 的非阻塞 drain（同時處理 callback、queue 到 EAGAIN、deadline） |
| 034 | **唯一一次** UnrefUnit |
| 035 | UNREF_SENT |
| 036 起 | 原有的 GC 與 reap |

摘要：`{"lastBusMethodBeforeUnref": 27, "lastHostRound": 30, "commit": 32, "unref": 34, "unrefCount": 1, "order_ok": true}`。

## 各失敗路徑的真實狀態（皆由測試斷言）

| 情境 | 結果 |
|---|---|
| tail 的 jobs、epoch、Refs 三點 × 14 種持續漂移（FS、metadata、bootstrap、policy、alias、parent、缺層） | `HELD_REQUIRES_OWNER`，最後 stage 為 HELD，Unref=0，child 存活，inotify FD 為 0 |
| commit 之後，queue 已通知的漂移（final-drain） | child 拒絕：HELD，Unref=0 |
| 最後一次 host round 之後才改 metadata | **RELEASED**，屬明列的 boundary（沒有 feed） |
| 無關的 sibling 目錄活動 | 不毒化：RELEASED |
| close 窗口內合法的 index advance | 拒絕，Unref=0。close 開始前的 advance 會先寫 INDEX_ADVANCE，再 RELEASED |
| 只在 reader 層、FS 沒有事件的 policy 漂移 | 最後一次 host round 回 `PREP_POLICY_DRIFT`，Unref=0 |
| 真的 IN_IGNORED、overflow、未知 wd、unmount、截斷事件 | `PREP_WATCH_GAP`（或 FILES_CHANGED），Unref=0 |
| forged map（inode、device、mask、少 wd、多 wd） | child 回 ERROR `PREP_WATCH_GAP`，`unrefSent:false` |
| SCM 或 map 錯誤 | 拒絕，所有收到的 FD 都已關閉 |
| close 窗口內收到 NameOwnerChanged | 拒絕，Unref=0 |
| handshake 每一個 stage 收到 abort | Unref=0 |
| root 祖先在 kernel 端 0 events 的反例 | 有完整 ancestry 後會被拒絕 |
| EVENTS 分 chunk 時斷線 | LOST，Unref=0；只有已收到的 128 筆 prefix 落盤，沒有捏造 |
| commit 前 CLOSE_INTENT fsync 失敗 | `HELD_REQUIRES_OWNER`，不 commit，Unref=0 |
| tail 等待中 child 死亡 | LOST，Unref=0 |
| control 端 EOF，但 process 仍被回報存活 | LOST，不會判為 held |
| Unref 已送出後才失去連線 | `UNKNOWN_PARTIAL`，再呼叫 close 也**不重送** |
| close 的每一條結束路徑 | close 專用的 FD 全部釋放 |
| 原有的第 6 次 hook 與 C2／C3 同點 | 保留，位置依語意改到 tail ListJobs（#4）：Unref=0 |

## 結果（nonzero owner 1001/1002、`--clear-groups`、`env -i`、`-I -B`）

| 測試 | exit | 結果 |
|---|---|---|
| `test_native_unit_reference.py` | 1 | 83 ran：81 OK，2 FAIL |
| `test_native_trust.py` | 0 | 43 OK |
| `test_native_capture.py` | 0 | 56 OK |
| `test_native_systemd.py` | 0 | 33 OK |
| `test_native_ci.py` | 0 | 112 OK |
| `test_native_owner_observer.py` | 0 | 21 OK |
| `test_native_adapter.py` | 0 | 32 OK |

unit_reference 的 2 個 FAIL 與先前相同：
- `NativePrivate`：既有的容器環境失敗；
- `StagingServicePrepNative`：staging-only 的 fail closed。

Prep pure 30 加 custody 34，共 64 個，連跑 3 次全部 OK（`stability-3x.log`）。

## Mutation（`mutation.log`、`c1mut.py`）

baseline 64 OK。12 個突變**全部被殺**：

| 突變 | 結果 |
|---|---|
| `no-last-host-round` | 5 F／1 E |
| `no-child-final-queue-drain` | 26 F |
| `no-ancestry` | 69 F／10 E |
| `no-fdinfo-verify` | 5 F |
| `sdev-raw-compare` | 80 F／12 E |
| `no-mask-add` | 1 F |
| `received-fds-not-closed` | 61 F |
| `no-commit-gate` | 11 F／21 E |
| `tail-refs-dropped` | 17 F／1 E |
| `ledger-prefix-dropped` | 5 F |
| `eof-not-lost` | 1 F |
| `policy-not-frozen` | 1 F |

WIP 時存活的 4 個突變（見 `mutation-wip.log`），由 3 個新測試殺掉：

| 新測試 | 殺掉的突變 |
|---|---|
| `test_c1_kernel_fdinfo_membership_is_checked_against_the_map` | `no-fdinfo-verify` |
| masks 測試新增 P1 情境：同一 inode 兩種 mask，fdinfo 得到聯集 | `no-mask-add` |
| `test_c1_control_eof_with_a_live_process_is_lost_not_held` | `eof-not-lost` |
| `test_c1_last_host_round_refuses_a_policy_drift_the_watch_cannot_see` | `policy-not-frozen` |

## 新測試配舊 source

結果見 `new-tests-on-old-source-9de4ced5.log`：exit 1，11 F／108 E。

主因是 harness 介面不相容：
- 116 個 TypeError，因為 `_prep_child_protocol` 多了 `parent_alive` 參數；
- 舊碼沒有 `_PrepHostWatch`。

所以這份 log **不是**語意層的 RED。C1 同點的語意 RED 仍以 `raw/f5-c1-red/` 為準：舊碼送出 Unref=1。

## 明列的 boundary（不宣稱原子化）

| 範圍 | 說明 |
|---|---|
| Refs | 沒有 change feed，tail 的 Refs 讀取（#27）之後不可觀測。Unref 只移除自己的引用，後序 GC 證明必須嚴格符合，因此不會產生假的 RELEASED。 |
| metadata、proc、mmap、mounts | 最後一次 host round（#30）之後的變化不在覆蓋範圍，有測試明示為 RELEASED。 |
| bind mount 與 reader 層的旁路 | 只由最後一次 host round 的 frozen 檢查覆蓋，它之後沒有 feed。 |

## 仍欠 native

以下都還沒驗證：
- 真實 overlay 或 btrfs 上的 sdev 編碼；
- 真 sd-bus 的 NameOwnerChanged 與 signal 時序；
- 真 systemd 下的 Unref 與 GC；
- 真 TTY 與 VM 上的 FD 和 proc_audit 交互。

這些項目，以及 integrate、repin、freeze 和唯一一次 final matrix，由 Root 負責。

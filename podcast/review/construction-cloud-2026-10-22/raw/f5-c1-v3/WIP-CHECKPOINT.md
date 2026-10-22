# F5-C1 v3 WIP checkpoint（非 source 接受申請）

- **依據**：Pi v3 ACCEPT_DESIGN（`7feb1860…`）＋獨立 Claude ACCEPT_DESIGN P1–P4（`62c7a6a2…`）。
- **Base**：`8163cb3`，其中 `native_systemd.py` 為 `9de4ced5…`。
- **狀態**：WIP，已由同目錄外的 `F5-C1-v3-implementation-report.md` 取代。這是給 Root、Pi、獨立 Claude 同步看實碼與原反例的 checkpoint，**不是**宣稱 source 已可接受。報告與最終 mutation 結果仍欠。
- **沒動的範圍**：G1、pins、CI、VM、MEMBERS、capture、trust，以及 Root 的 `c685c1a` hunk。沒跑長 matrix。
- **測試標記**：沒有任何 skip 或 expectedFailure。

## Exact bytes

| 檔案 | SHA256 |
|---|---|
| `native_systemd.py` | `536c8b1e898cf24a52a82f67d8a4c3d45219691f15f4b972bfaa439b50c549ab` |
| `test_native_unit_reference.py` | `1721e4e2fe8adf6c5c2cb32cbc810a88469b5616bbb14718600c98ff682c9fe7` |
| `f5-c1-v3-wip-vs-8163cb3.patch`（已移除，由 `f5-c1-v3-vs-8163cb3.patch` 取代）| `d8c204469dd25494a4e97b05e7f7ffb3d3fd6818998a4b853a77b6e3a292f590`（1571 行） |

## 目前真實狀態

**本 checkpoint 的 pure 加 custody**：62 個全部 OK（`wip-pure-custody.log`），其中 pure 29、custody 33。

**先前全套**（新增 fdinfo 測試之前那版 bytes；`test_native_*.log`）：

| Suite | 結果 |
|---|---|
| unit_reference | 80 ran：78 OK、2 FAIL。這 2 個是既有的 NativePrivate 容器環境失敗，以及 staging-only 的 fail closed，與先前相同。 |
| trust | 43 OK |
| capture | 56 OK |
| systemd | 33 OK |
| ci | 112 OK |
| owner_observer | 21 OK |
| adapter | 32 OK |

**順序 trace**（`close-order-trace.log`）：

1. 最後一個 bus method 是 #27，也就是 tail Refs。
2. 最後一次 host round 是 #30。
3. durable 是 #31。
4. commit 是 #32。
5. child 非阻塞 drain 是 #33。
6. 唯一一次 Unref 是 #34。

`unrefCount` 為 1，`order_ok` 為 true。

## 新測試配舊 source（`new-tests-on-old-source-9de4ced5.log`）

結果：exit 1，failures 11，errors 108。

主因是 harness 介面不相容，**不是**語意層的 RED：

- 116 個 TypeError，原因是 `_prep_child_protocol` 多了 `parent_alive` 參數。
- 2 個 AttributeError，原因是舊碼沒有 `_PrepHostWatch`。

C1 同點的語意 RED，仍以既有的 `raw/f5-c1-red/` 為準：舊碼送出 Unref=1。

## Mutation（`mutation-wip.log`、`c1mut.py`；61 或 62 tests）

**被殺的突變**：

- `no-last-host-round`
- `no-child-final-queue-drain`
- `no-ancestry`
- `sdev-raw-compare`
- `received-fds-not-closed`
- `no-commit-gate`
- `tail-refs-dropped`
- `ledger-prefix-dropped`

**存活的突變（修補中）**：

| 突變 | 現況 |
|---|---|
| `no-fdinfo-verify` | 已新增 `test_c1_kernel_fdinfo_membership_is_checked_against_the_map`，涵蓋 forged map 的 inode、device、mask、少 wd、多 wd。單測在突變版上 5 個 subtest 失敗，所以已殺；全量突變還沒重跑。 |
| `no-mask-add` | 同一 inode 的 mask 由 role 固定，現有測試觸發不到 mask 被取代的情境。待補的測試：同一 inode 用兩種不同 mask，驗 fdinfo 得到的是聯集（P1）。 |
| `eof-not-lost` | 現有的 disconnect 測試裡，thread 同時結束，`poll` 已經能判為 LOST。待補的測試：control 端已 EOF、但 proc 仍存活，應判為 LOST。 |
| `policy-not-frozen` | 這個漂移同時會被 watch 與 arm 階段的 seen 檢查擋下。待補的測試：只在 reader 層產生、FS 沒有事件的 policy 漂移，必須由最後一次 host round 拒絕。 |

## 仍欠

- 上述 3 個突變的測試，以及全量 mutation 重跑。
- 正式報告 `F5-C1-v3-implementation-report.md`。
- native 層面的驗證：真實 overlay 或 btrfs 的 sdev、真 sd-bus 時序、真 TTY。

## 明列的 boundary

| 範圍 | 說明 |
|---|---|
| Refs | tail 讀取 Refs 之後沒有 change feed。 |
| metadata、proc、mmap、mounts | 最後一次取樣之後的變化不在覆蓋範圍。 |
| bind mount | 明列為 boundary。 |

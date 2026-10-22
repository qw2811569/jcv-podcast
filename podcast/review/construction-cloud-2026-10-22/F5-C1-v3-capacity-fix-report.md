# F5-C1 v3：child ledger 容量與 gap marker 對齊（Pi R1，`085d30e9`）

## 依據

Pi 對 `70eaf241` 的窄審 `085d30e9` 判定 REVISE，只剩一項：真正的 child `_PrepWatch._add` 有 4096 筆的 lifetime 上限，新增的 gap marker 也走同一道上限，所以 ledger 一滿，marker 就被擋掉。

Root 用真 drain 加真 `watch._add` 重現，結果如下（`actualManagerCalls` 0）：

| 情境 | 結果 |
|---|---|
| ledger 是空的，送 4097 筆 | `SYSTEMD_JOB_CONFLICT`，記了 4096 筆，沒有任何 gap marker |
| 已有 4095 筆 history，再送 valid 加 parse 尾端 | `SYSTEMD_JOB_CONFLICT`，沒有 gap marker |

## 範圍

**本次修了**：只動 `_PrepWatch` 與 drain 相關的 hunk，並新增 capacity 測試。

**本次沒動**：
- Root 的 fixture-only `1ed519ef`（`setUp`、`prepare`、`stop_children` 與 R1 durable assertion，+32／−7）。本分支沒有合入，也沒有回退它。
- preflight probe 與 sink gap（Pi 已判可關）。
- Capture、Permit、SOURCE28、Boundary、FD、activation、journal authority。
- pins、CI、VM、長 matrix。

測試沒有任何 skip 或 expectedFailure。本 checkpoint 等待窄複審，未被接受。

## Exact bytes

| 檔案 | SHA256 |
|---|---|
| `native_systemd.py` | `20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89` |
| `test_native_unit_reference.py` | `ffad1af9a8f08e103a40c54388ca22dd8a4be82d42c4d0ed7eda2180ed5b510e` |
| `raw/f5-c1-v3-capacity/f5-c1-v3-capacity-vs-482a89e.patch` | `9596e535913ddf33ea1e4ad4bab242c2726cd6fb758a75da1aa064a6dfbcccfc`（203 行；source +31／−12，tests 只新增兩個方法） |
| `raw/f5-c1-v3-capacity/capacity-same-point-after.json` | `1ac08e0e873e3df05111a823cbb409e3c899b855fdbe69260c7c18790206a525` |

## 修正

**`_PrepWatch` 的兩種容量**：
- 一般事件：`ordinary` 計數，上限 `_PREP_LEDGER_LIMIT` = 4096，含 holding history，終生不重設。`_add` 的行為不變，超過仍是 `SYSTEMD_JOB_CONFLICT`。
- gap marker：走另外的 `_gap()`，使用獨立的有界保留空間 `_PREP_GAP_RESERVE` = 2，不佔一般容量。保留空間用完時拒為 `PREP_WATCH_GAP`。
- `room()` 回報實際剩餘的一般容量。

**drain 簽名**：改為 `_prep_watch_drain(fd, index, add, gap=None, room=None)`。

| 呼叫者 | 傳入 |
|---|---|
| child（接收 watch 之後、commit 之後） | `watch._add, watch._gap, watch.room` |
| parent | 不變，傳 `self._ledger.append` |
| probe | 不變 |

**drain 的行為**：
- 每個事件加入前先看兩個上限：每次 drain 的上限（`limit`），以及 consumer 實際剩餘的容量（`capacity`）。任一用盡，就加一個 marker，帶 `unaccountedEvents` 與 `tailBytes`，然後停止讀取。超出容量的完整事件只計數，不保存，也不猜壞掉的尾端。
- 每次 drain 最多兩個 marker：第一個 gap 的成因，加上 capacity／limit／parse 尾端其中一個。同一個 batch 裡若有第二個 gap 成因，事件照樣入帳，但不再另加 marker。gap 一出現，close 就以 `PREP_WATCH_GAP` 結束。所以保留空間是 2 就足夠。

**沒有做的事**：沒有把 4096 改成 4097，沒有清除未送或未 durable 的事件，沒有假推 cursor，沒有讓容量無界增長。

## 同點 before／after（真 drain 加真 child `_PrepWatch`，與 child protocol 的呼叫方式相同；SYNTHETIC raw 與 history）

| 案例 | before（Root，`70eaf241`） | after（`capacity-same-point-after.json`，source 前後同為 `20e345f3`） |
|---|---|---|
| `empty_then_4097_records` | `SYSTEMD_JOB_CONFLICT`，4096 筆，沒有 marker | `PREP_WATCH_GAP`，4096 筆，marker 為 `limit`、unaccountedEvents 1（每次 drain 上限與容量同時用盡） |
| `history_4095_then_valid_and_parse_gap` | `SYSTEMD_JOB_CONFLICT`，沒有 marker | `PREP_WATCH_GAP`：cookie 71 填進最後一格，再加 parse marker（offset 16、tailBytes 3） |
| `history_4096_then_valid_and_parse_gap`（新增） | — | `PREP_WATCH_GAP`：沒有容量可記 cookie 71，只有 capacity marker（unaccountedEvents 1、tailBytes 3） |

## 新測試

**`StagingServicePrepPureTests.test_c1_watch_gaps_are_named_by_the_real_child_ledger_at_capacity`**（用真的 `_PrepWatch`）涵蓋：
- Pi 的反例：4096 筆再加 1 筆；
- history 4095 筆時的 parse；
- history 已滿；
- history 4094 筆時的 unknown-wd 加 capacity、overflow 加 capacity；
- 同一 batch 兩個 gap 成因時只出一個 marker。

每個案例都檢查：history 保留，gap 之後不再讀取，`take()` 只把尚未送出的部分送一次，`ordinary` 與 `gaps` 各在上限內。另外也驗證：一般 bus signal 的 gate 不變（仍是 `SYSTEMD_JOB_CONFLICT`），保留空間有界（第三個 marker 會被拒）。

**`StagingServicePrepCustodyTests.test_c1_child_ledger_capacity_boundary_keeps_history_and_names_the_gap`**：真 child consumer，先排入 4088 筆 holding history。在 final-drain 時，從 child 自己的 ledger 讀出當下剩餘容量，注入剛好填滿的 batch，再接 gap。這樣做不受環境裡無關的 inotify 事件影響。涵蓋 parse、unknown wd、overflow、pure capacity 四種，每種都驗：
- history 恰好 durable 一次；
- 填充事件、前綴與 marker 依序 durable；
- Unref=0、HELD、child 存活、inotify FD 為 0。

**新測試配舊 source `70eaf241`**（`new-capacity-tests-on-70eaf241.log`）：以介面錯誤為主（`_gap`、`room` 還不存在）。語意層的 before 以 Root 的 before 收據為準。

**與 Root fixture 的相容性**：把 Root `1ed519ef` 的 test patch 套到本版 tests 上，可以乾淨套用（合併後的 tests 為 `a56d0723…`）。`PureTests`、`StagingServicePrepPureTests`、`StagingServicePrepCustodyTests` 共 89 個全部 OK（`with-root-fixture-1ed519ef-pure-custody.log`）。

## 結果（nonzero owner 1001/1002、`--clear-groups`、`env -i`、`-I -B`）

| Suite | exit | 結果 |
|---|---|---|
| unit_reference | 1 | 91 ran：89 OK，2 FAIL |
| trust | 0 | 43 OK |
| capture | 0 | 56 OK |
| systemd | 0 | 33 OK |
| ci | 0 | 112 OK |
| owner_observer | 0 | 21 OK |
| adapter | 0 | 32 OK |

unit_reference 的 2 個 FAIL 與先前相同：`NativePrivate` 與 `StagingServicePrepNative`，都需要真 root 加 systemd user manager。

prep 相關的 89 個連跑 3 次全部 OK。close 順序 trace 不變：最後一次 bus 讀取在 #27、最後一次 host round 在 #30、commit 在 #32、Unref 在 #34，Unref 只有 1 次。

這些都是作者在 Cloud 跑的結果，**不是** Root 的 182 個 MEMBERS 或 CI。

## Mutation（`mutation.log`，以最終 bytes 跑全量）

baseline 72 個全部 OK，**19 個突變全部被殺**。

本輪新增的 3 個：

| 突變 | 結果 |
|---|---|
| `gap-uses-ordinary-capacity`（marker 改回走 `_add`） | 5 F |
| `child-final-drain-no-room`（child 不傳 `room`） | 3 F |
| `gap-marker-via-add`（drain 一律用 `add`） | 5 F |

`gap-tail-not-accounted` 的突變字串已隨新的 source 形狀更新，結果 7 F。

## boundary

- gap 出現後，queue 中剩下、還沒讀的資料不會被讀，也不會被計數；marker 只計算當前 batch。
- bus 端的事件洪水在 4096 筆時，仍是原有的 `SYSTEMD_JOB_CONFLICT`。這不在本輪的 watch 範圍內，維持原行為。
- **仍欠 native**：真實 overlay 或 btrfs 的 sdev、真 sd-bus、真 systemd 的 Unref 與 GC、真 TTY 與 VM。

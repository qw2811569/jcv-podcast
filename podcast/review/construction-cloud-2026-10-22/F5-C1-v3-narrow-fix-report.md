# F5-C1 v3 窄修 checkpoint：三個已確認的 source 缺口

## 依據

| 來源 | 內容 |
|---|---|
| Root source 回饋 | 缺口 1：preflight watch；缺口 2：sink gap |
| Pi 窄審 `d8925b7d` REVISE | R1：parse prefix；R2：sink |
| 獨立 Claude `59df57c` REVISE | R1／R2 與上列重合；R3／R4 為 coverage |

## 範圍

- **Subject**：前版 `73a0c10` 的 `native_systemd.py` 為 `536c8b1e…`。
- **本次修了**：只修這三個 source 缺口，並補對應的回歸測試。
- **本次沒做**：
  - 不重開 v3、不加新 gate／selector／driver／CLI；
  - 不處理 N1–N5；
  - 不碰 Capture、Permit、SOURCE28、Boundary、canonical，以及 journal 既定 authority；
  - 不碰 pins、CI、VM、G1，也不碰 Root 的 `c685c1a`；
  - 沒跑長 matrix。
- **測試標記**：沒有任何 skip 或 expectedFailure。
- 本 checkpoint 等待窄複審，不宣稱已被接受。

## Exact bytes

| 檔案 | SHA256 |
|---|---|
| `native_systemd.py` | `70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690` |
| `test_native_unit_reference.py` | `1a7f68c237d10bfa8c61d07de64fa44840b355700ac6f60a33466ecc594d4e81` |
| `raw/f5-c1-v3-narrow/f5-c1-v3-narrow-vs-73a0c10.patch` | `3a1d843ee119417f156d62379b03c2073f2e277cdfda217aa2c0cff367ec0196`（330 行；source +108／−23，tests +120） |
| `raw/f5-c1-v3-narrow/same-point-after.json` | `5b1d852cac77e083a301f6f9cda0fd5b677a0541bca16daad329d0e583d04b60` |

`native_trust.py`（`16aa291d…`）與 `native_capture.py`（`f6916b61…`）都不變。

## 修正

### 1. Ref 之前的 watch 可行性 probe（Root 缺口 1，Pi §3.1）

- **位置**：`_acquire` 中，`_recheck(acquire=True)` 之後、`REF_ATTEMPTED` 與送出 ref 之前。
- **做法**：新增 `_watch_probe()`，使用同一組 ctx、host 與 verified provenance，依序執行：
  1. `_prep_arm_watch` 武裝；
  2. drain；
  3. 用 fdinfo 核對；
  4. `seal`（上限檢查）；
  5. `finally` 關閉 probe 用到的所有 FD。
- **失敗時**：走原本 pre-Ref 的 `_refuse`，結果是 REFUSED，Ref=0。
- probe 不移交、不當成持有期的 watch；close 時仍會重新武裝真正的 watch。

### 2. 拒絕分支的 sink gap 必須明示（Root 缺口 2，Pi R2，獨立 R2／R4）

- **改動**：`_keep_held` 與 `_refuse` 不再寫 `except Exception: pass`，改由 `_sink_failed` 拋出 `PREP_SINK_GAP`。
- **post-Unref 例外**：fixture 狀態若是 UNKNOWN_PARTIAL，拋出的仍是 `PREP_UNKNOWN_PARTIAL`。
- **例外上帶的資訊**：
  - 以 `raise … from` 串接原本的 sink error；
  - `.reason`：原本的拒絕原因，例如 `REFERENCE_NOT_OWNED`；
  - `.sinkGap`：`stage`、`state`、`reason`、`sinkError`、`durableEvents`、`pendingReceivedEvents`；
  - `.fixture`：同一個 handle。
  - 同一份資訊也可經 `fixture.sink_gap` 讀取。
- **保留不變的部分**：
  - 真實狀態（HELD_REQUIRES_OWNER、LOST 或 UNKNOWN_PARTIAL）；
  - holder、`_ledger` 與 `_durable` 都不動，cursor 不虛增，pending 的前綴不丟；
  - 不改成 RELEASED，不殺 holder，不重新 Ref 或 Unref；
  - 之後不會補寫，也不會覆寫失敗 append 留下的檔案。
- RELEASED 落盤失敗、且 UNKNOWN_PARTIAL fallback 也失敗時，`_teardown` 仍會執行（放在 `finally`）。

### 3. 同一個 raw batch 中，已解碼的前綴不丟（Pi R1）

- **`_prep_inotify_events`**：回傳 `(events, parse gap)`。截斷 header、長度超出剩餘 bytes、名稱無法解碼時，前面完整的 record 照原順序保留；壞掉的尾端只產生一個 `{'signal':'inotify-gap','gap':'parse','offset','tailBytes'}` 標記，不猜成事件。
- **`_prep_watch_drain`**：
  - 每個已解碼的事件先 `add`，再判斷；
  - 遇到 overflow、unmount、ignored、unknown-wd 時，在該事件後面緊接加入一個 gap 標記，同一 batch 其餘已解碼的事件**照樣入帳**；
  - 事件數到上限時，加入 `limit` 標記，帶 `unaccountedEvents` 與 `tailBytes`；
  - 只要有 gap 就停止讀取，並拒為 `PREP_WATCH_GAP`，不會宣稱已完整 drain。
- parent 端（移交前的 drain）與 child 端（`_prep_watch_drain(queue, index, watch._add)`）走同一個函式。

## 三個同點的 after 收據（`raw/f5-c1-v3-narrow/same-point-after.json`）

收據由 `same_point_after.py` 產生：真 prep protocol、真 inotify／SCM_RIGHTS／journal append，SYNTHETIC host 與 bus，故障只經固定 seam 注入。sourceBefore 等於 sourceAfter，都是 `70eaf241…`。

| 案例 | before（Root 收據，`536c8b1e`） | after |
|---|---|---|
| `watch_unavailable_before_prepare` | prepare 沒報錯；arm 0 次；Ref=1；到 close 才 `PREP_WATCH_GAP`，結果 HELD | prepare 時回 `PREP_WATCH_GAP`；在 Ref 前 arm 1 次（refsAtArm=[0]）；Ref=0、Unref=0；REFUSED；inotify FD 為 0 |
| 正常 probe，然後 close | — | refsAtEachArm=[0,1]，prepare 後 inotify FD 為 0，RELEASED，Ref=1、Unref=1，close 後 inotify FD 為 0 |
| `journal_failure_during_refused_close`（300 筆加 foreign Ref，HELD fsync 失敗） | 只回 `REFERENCE_NOT_OWNED`；pending 300 沒有明示 | 回 `PREP_SINK_GAP`，reason=`REFERENCE_NOT_OWNED`，cause 有串接；sinkGap 為 pending 300、durable 0；300 筆 job 依序仍在 ledger；HELD_REQUIRES_OWNER；Unref=0、Ref=1；child 存活 |
| valid（cookie 71）加 3 個壞 bytes（`740b16d6…`，19 bytes），parent 端 | received 為 `[]` | `PREP_WATCH_GAP`；durable 依序為 cookie 71 事件加 parse gap 標記（offset 16、tailBytes 3），各恰一次；HELD；Unref=0；child 存活；inotify FD 為 0 |
| 同上，child 端（final-drain） | 同上 | 同 parent 端 |

## 新增或強化的測試

**Pure**：`test_c1_watch_source_gaps_keep_every_decoded_event_in_order`。涵蓋 malformed tail、長度超出、壞名稱、`valid + unknown-wd + valid`、`valid + overflow + valid`、unmount、limit，以及無 gap 時的 FILES_CHANGED。每個案例都逐筆比對入帳順序與 gap 標記；gap 之後不再讀取。

**Custody**：

| 測試 | 驗什麼 |
|---|---|
| `test_c1_watch_feasibility_probe_runs_before_the_only_ref` | 四種 probe 失敗：arm、watch limit、map limit、fdinfo，都是 Ref=0、REFUSED、FD 不洩漏；正例為 arms=[0,1]、一次 Ref、一次 Unref |
| `test_c1_refused_close_sink_failure_is_explicit_and_keeps_the_pending_prefix` | write 與 fsync 兩種失敗：`PREP_SINK_GAP`、reason、cause、pending 300 依序、cursor 不虛增、HELD、Unref=0、child 存活、Ref 只有 1 次；再呼叫 close 回 `PREP_HELD` |
| `test_c1_precommit_second_close_intent_and_fallback_held_both_fail` | 第二筆 CLOSE_INTENT 與 fallback HELD 都失敗：`PREP_SINK_GAP`；有送 `unref`，**沒有** `commit`；Unref=0；pending 300 |
| `test_c1_post_unref_sink_failures_stay_unknown_partial_and_explicit` | RELEASED 與 LOST 都失敗：`PREP_UNKNOWN_PARTIAL` 帶 sinkGap；Unref 只有 1 次，不重送；FD 為 0 |
| `test_c1_watch_gap_prefix_is_durable_once_on_parent_and_child_paths` | Pi R1 的同點，經 parent 與 child 兩個真 consumer |

## 結果（nonzero owner 1001/1002、`--clear-groups`、`env -i`、`-I -B`；log 在 `raw/f5-c1-v3-narrow/`）

| Suite | exit | 結果 |
|---|---|---|
| unit_reference | 1 | 89 ran：87 OK，2 FAIL |
| trust | 0 | 43 OK |
| capture | 0 | 56 OK |
| systemd | 0 | 33 OK |
| ci | 0 | 112 OK |
| owner_observer | 0 | 21 OK |
| adapter | 0 | 32 OK |

unit_reference 的 2 個 FAIL 與先前相同，都需要真 root 加 systemd user manager：`NativePrivate` 與 `StagingServicePrepNative`。

`PureTests`、`StagingServicePrepPureTests`、`StagingServicePrepCustodyTests` 共 87 個，連跑 3 次全部 OK（`stability-3x.log`）。

close 順序 trace 重跑結果不變（`close-order-trace.log`）：`lastBusMethodBeforeUnref` 27、`lastHostRound` 30、commit 32、unref 34、`unrefCount` 1。

## Mutation（`mutation.log`、`c1mut.py`，以最終 bytes 跑全量）

baseline 70 個測試全 OK，**16 個突變全部被殺**：

- **原有 12 個**：`no-last-host-round`、`no-child-final-queue-drain`、`no-ancestry`、`no-fdinfo-verify`、`sdev-raw-compare`、`no-mask-add`、`received-fds-not-closed`、`no-commit-gate`、`tail-refs-dropped`、`ledger-prefix-dropped`、`eof-not-lost`、`policy-not-frozen`。
- **本輪新增 4 個**：

| 突變 | 結果 |
|---|---|
| `no-watch-probe` | 5 F |
| `sink-swallowed`（還原成 `except: pass`） | 3 F／1 E |
| `parse-prefix-dropped` | 5 F |
| `gap-tail-not-accounted`（gap 之後不再記錄同一 batch 其餘事件） | 2 F |

## 明列 boundary 與仍欠項目

- 已接受的 v3 boundary 不變：
  - tail 讀取 Refs 之後沒有 change feed；
  - 最後一次 host round 之後，metadata、proc、mmap、mounts 的變化不在覆蓋範圍；
  - bind mount。
- parse gap 只是 fault-seam 證據，不宣稱真 kernel 平常會回傳半個 record。
- **sink 壞掉時不保證落盤**：pending 前綴只留在記憶體的 ledger 裡，並經例外明示，不會另開一套 sink。
- **仍欠 native**：真實 overlay 或 btrfs 的 sdev、真 sd-bus 時序、真 systemd 的 Unref 與 GC、真 TTY 與 VM。這些項目，以及 freeze、repin 和唯一一次 final matrix，由 Root 負責。

# F5-C1 R1 容量窄複審

## 判定：ACCEPT_NARROW_C1_SOURCE

承接前審 `085d30e9` 唯一 R1；`70eaf241 → 20e345f3` 的 capacity 差分已閉合真正 child consumer 會擋掉 source-gap marker 的缺口。未見本差分／整合接線尚須 REVISE 的確切 source 漏洞。前審已關閉的 feasibility probe、sink gap 不重開；沿 accepted Root v3 有限最後 local-check 契約，不擴 N1–N6／T1T2。

本 worker **僅讀包內 source、差分與收據，未執行測試、shell、metadata、CI 或 native 操作**。下列測試結果均為包內作者／Root 收據，不冒充本 worker 實跑。

## Exact subject

| 包內檔案 | SHA256 |
|---|---|
| `packet/native_systemd.py` | `20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89` |
| `packet/exact-capacity-diff.patch` | `9596e535913ddf33ea1e4ad4bab242c2726cd6fb758a75da1aa064a6dfbcccfc` |
| `packet/test_native_unit_reference.py`（Root combined） | `a56d072334bf27cf66e6a5a5df9580d48c5d09d2c3a208efb9634fabb5cb18ed` |
| `packet/accepted-root-fixture.patch` | `98ca5b0cac29b110b2c6d7bb357b59a0a22b14b0eff4902e3ba332d04ea50dd7` |

審查作者 checkpoint `f164c489a433d9b25af13a3e35a897fc889bbd4b` 所對應 capacity patch，加上 Root 保留的 `1ed519ef` fixture-only delta；不把作者原 tests `ffad1af9…` 當成 combined tests。獨立補件 `3bfb329` 的 ACCEPT_FIXTURE_DELTA 僅涵蓋 fixture，不當作新容量 source 的跨模型簽字。

## R1 關閉依據

### 1. lifetime ordinary 與 reserve 的界線正確

`_PrepWatch._add` 僅按 `ordinary` 計數，4096 上限保留；job、manager、owner、load 以及已接納的 inotify event 共用此 lifetime 容量。`room()` 是 `4096 - ordinary`，不是未送長度，也不是每次 drain 重算的空額。`take()` 只推原 cursor、不清 history、不重設 ordinary／gaps。

`_gap()` 使用獨立兩格 reserve，仍追加至同一 `events`，不經 `_add`。因此 ordinary 已滿時仍可明示 gap；ordinary≤4096、gaps≤2，總陣列≤4098，沒有無界擴容。一般 bus 事件超限仍拒 `SYSTEMD_JOB_CONFLICT`。

### 2. 兩格 reserve 足夠，不靠重試或清空

每個 drain 第一個 overflow／unmount／ignored／unknown-wd cause 可產生一個 marker；同 batch 後續 cause 的完整事件仍按容量入帳，但 `if not gapped` 不再重複加 cause marker。其後最多再有一個容量／limit marker，或一個 parse marker：

- capacity／limit 分支加 marker 後把 `parse = None` 並 break，不會再加第三個 parse marker。
- 沒碰容量則 batch 結尾最多一個 parse marker。
- 出現任何 gap 後不再讀下一批，最後固定拒 `PREP_WATCH_GAP`，不被先前 relevant event 改成一般 files-change。

兩個真 child drain 不會各耗兩格後還繼續：第一個 drain 若 gapped，close 立即進 refusal／held，無法到第二個；第一個成功則耗用 reserve 為零。第二個若 gapped，同樣在 Unref 前結束並保持 held；後續 command 受 `held` gate 拒絕，不能重新 close 消耗 reserve 或重送 Unref。因此兩格對這個 lifetime protocol 已足夠。

### 3. producer／兩個實際 consumer 接點一致

`_prep_child_protocol` 接收 watch 後的 drain，以及 `_prep_final_local` commit 後的 drain，均明確傳入：

```python
_prep_watch_drain(queue, index, watch._add, watch._gap, watch.room)
```

每筆 decoded event 加入前先看每次 drain 的 `limit`，再看 lifetime `room()`；不會先呼叫已滿的 `_add` 才嘗試補 marker。parent 仍用 `self._ledger.append`，`gap=None` 回退到同一 append；probe 仍是無 authority 的 feasibility 路徑。沒有清 history、假 cursor、新 field／CLI／selector 或新的 authority。

### 4. source gap 與 exact-once

- parse：保留所有有空額的完整前綴，原 offset／tailBytes marker 走 reserve。
- unknown-wd／overflow／unmount／ignored：先入 cause event，緊接第一個 cause marker；同 batch 可入帳尾端不丟失。
- capacity／limit：未入帳完整事件只計當前 batch 的 `unaccountedEvents`，同時記該 batch 的 parse `tailBytes`；不猜壞尾，也不宣稱未讀 queue 已完整計數。兩上限同時到達時優先標 `limit`，分類明確。

marker 與前綴沿原 `events()` → EVENTS chunks／ERROR → parent `_final` operation ledger → `_record` durable cursor 傳遞。最大 4098 筆只需最多 32 個 EVENTS chunks 加最後 reply，未碰原 `_final` 64-message 邊界。成功 append 才推 `_durable`，已 durable history 不重送；sink failure 仍保留 pending 並明示 PREP_SINK_GAP。兩個 drain 的 refusal 均在 `state['unref'] = True` 前，原 close-only FD 清理、HELD connection、不再釋放的控制流保留。

## 回歸／整合證據

- `root-capacity-before.json` 的空 ledger 4097 筆及 history4095+valid+parse，原為 `SYSTEMD_JOB_CONFLICT`／無 marker；`root-capacity-after.json` 同點分別為 `PREP_WATCH_GAP` 加 limit／parse marker。新增 history4096 案明示 capacity、unaccountedEvents=1、tailBytes=3。三案 ordinary≤4096、gaps≤2，actualManagerCalls=0。
- 新 Pure capacity 測試確實用 `_PrepWatch`，覆蓋 history、最後格 parse、全滿、unknown／overflow+capacity、多 cause+parse、一般 bus gate 與第三個 reserve marker 拒絕。Custody 新測試從 child 真 room 注入 parse／unknown／overflow／pure capacity 四案，核 history 與前綴／marker durable 恰一次，Unref0、HELD、childAlive、close-only inotify FD0。
- combined tests 保留已獨立接受的 fixture cleanup 與 parse exact-once assertion；無關 sibling 真事件保留，所有 gap marker 仍參與精確斷言，沒有藉篩選把重複 gap 藏掉。
- `root-portable-184.json` 與 raw log 一致：Root MEMBERS **184 tests／28.682s／OK，無 skip**；包含兩個新增 capacity 方法。收據列六個 source 與 combined test 前後 exact。這是 portable private FS／FD／inotify／SCM_RIGHTS 加 synthetic host／bus，不是 native 或 Cloud CI112。
- `root-batch-after.json` 保留 valid-only 的 SYSTEMD_FILES_CHANGED，以及 valid+parse、unknown／overflow 前後完整事件與 marker。
- `root-gap-after.json`：pre-Ref arm fault Ref0；sink fault PREP_SINK_GAP、pending300、HELD／Unref0／childAlive。`root-semantic-after.json` 五個 pre-Unref 語意點均真正注入並維持 Unref0／HELD／childAlive；legacy 第六 ListJobs 注入時已 Unref1、UNKNOWN_PARTIAL，仍是誠實負例，不算 precommit 漏放。
- 作者 stability log 為 89 tests 三次 OK；mutation log baseline72 OK、19 mutants 全殺，含 marker 改走 ordinary／漏 room 接線的新增 mutants。僅作補強，沒有用它取代 Root184。

## 界線與交主責

本次只接受上述 capacity source／整合接線，關閉 `085d30e9` R1。未改 Capture／Permit／SOURCE28／Boundary／FD／activation；不是 freeze、repin、完整 matrix、CI、VM 部署、native 或 formal 接受。

仍缺真正 manager／sealed child 的 native 收據與後續完整 matrix／CI；本包獨立補件也尚未對新 capacity source 簽字。這些是後續驗收界線，不是本窄審的 source REVISE。v3 對最後 sample 後無可靠 change feed 的有限涵蓋界線原樣保留。

主責若要重驗，於批准的非正式 checkout、nonzero owner、clear-groups、umask 022，核 exact hashes 後沿原入口跑：

```sh
python3 -I -B scripts/friday-operator/test_native_unit_reference.py PureTests StagingServicePrepPureTests StagingServicePrepCustodyTests
python3 -I -B scripts/friday-operator/test_native_ci.py
```

同 bytes 保存 Root capacity／batch／gap／semantic probes 與 mutation 收據；其 runner 不在本包，故不臆造 CLI。後續 native／matrix 另案依既有批准流程，不由本接受授權。

唯一寫入：本 `review.md`；未修改 production source 或 tests。

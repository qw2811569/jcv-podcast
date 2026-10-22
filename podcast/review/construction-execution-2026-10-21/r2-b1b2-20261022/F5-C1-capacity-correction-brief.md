Pi70eaf窄審085d30e9 REVISE僅剩一項同R1接線：真正child _PrepWatch._add的lifetime4096容量會拒新增gap marker，空list.append測試抓不到。Root已FULL讀/apply並用真drain+真watch._add重現，actualManagerCalls0，見下原件。preflight/sink/通常容量rawprefix可關。請只修actual remaining capacity協調/有界gap診斷空間＋真child consumer容量邊界回歸；不能4096→4097硬加一格、清未送/未durable事件、假推cursor或無界增量。保持既有finite boundary與SOURCE28/Capture/Permit/FD/activation，不加driver/CLI。先交小source/tests checkpoint/同點after，不等長矩陣。
Root剛只改test-fixture的cleanup/setUp/prepare/stop_children與existing R1 durable assertion那幾hunk（見先前ownership訊息），請勿touch/revert；Root測試FD baseline四輪4→4，原182 FAIL5(EMFILE/無關CBM事件)保留，fixture修後Root182 PASS0skip27.843秒，six production byte完全仍70eaf／a8等。你可在同file增加新capacity方法，勿改Root這些hunk；Root會commit/push並供finalmatrix使用。新SourceR1只你擁有PrepWatch/drain相關hunk與新capacitytests。

--- ROOT ACTUAL BEFORE ---
{
  "at": "2026-10-22T08:32:19.687704+00:00",
  "sourceSha256": "70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690",
  "scope": "actual drain plus actual child _PrepWatch._add; controlled raw/history, no kernel/manager acceptance",
  "actualManagerCalls": 0,
  "results": [
    {
      "case": "empty_then_4097_records",
      "error": "SYSTEMD_JOB_CONFLICT",
      "recordedEvents": 4096,
      "gapMarkers": [],
      "lastRecorded": {
        "signal": "inotify",
        "wd": 1,
        "mask": 2,
        "cookie": 4095,
        "name": ""
      }
    },
    {
      "case": "history_4095_then_valid_and_parse_gap",
      "error": "SYSTEMD_JOB_CONFLICT",
      "recordedEvents": 4096,
      "gapMarkers": [],
      "lastRecorded": {
        "signal": "inotify",
        "wd": 1,
        "mask": 2,
        "cookie": 71,
        "name": ""
      }
    }
  ]
}


--- PI FULL ---
# F5-C1 三項窄修 source 複審

## 判定：REVISE（僅 R1：child accumulator 容量會擋掉新 source-gap marker）

承接 previous Pi／independent source review 與 accepted Root v3，不重開設計、不簽 native。本 worker 只有讀寫工具，**未執行測試、命令或 live metadata 查詢**；以下新增反例是 exact source 的靜態控制流判讀，交 Root 實跑。

### Exact subject

| 包內檔案 | SHA256 |
|---|---|
| `packet/native_systemd.py` | `70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690` |
| `packet/test_native_unit_reference.py` | `1a7f68c237d10bfa8c61d07de64fa44840b355700ac6f60a33466ecc594d4e81` |
| `packet/exact-narrow-diff.patch` | `3a1d843ee119417f156d62379b03c2073f2e277cdfda217aa2c0cff367ec0196` |

審查的是 brief 所列 `536c8b1e→70eaf241`（checkpoint `482a89e`）的三項修正及其原 consumer，不推定其他 checkout／commit bytes 相同。

## R1 — drain 的 limit marker 無法通過真正的 child consumer

**位置：** `scripts/friday-operator/native_systemd.py` 的 `_prep_watch_drain` → `_PrepWatch._add`；child `_prep_child_protocol` 與 `_prep_final_local` 都傳入 `watch._add`。parent 則傳入沒有此容量限制的 `self._ledger.append`。

新增 drain 在第 4097 個 decoded event 前會呼叫：

```python
add(_prep_gap_marker('limit', unaccountedEvents=..., tailBytes=...))
```

但真 child 的 `_PrepWatch._add` 仍是：

```python
if len(self.events) >= 4096: _fail('SYSTEMD_JOB_CONFLICT')
self.events.append(event)
```

因此，即使沒有先前 history，前 4096 個 event 已把 accumulator 填滿，**limit marker 自己就被拒掉**。child 只送 `ERROR/SYSTEMD_JOB_CONFLICT` 和已有前綴；parent `_final`／`_keep_held` 能把此前綴落盤，但無從補出未收到的 source-gap marker、`unaccountedEvents` 或 `tailBytes`。

還有同一根因的較早碰撞：`watch.events` 是 lifetime ledger，`take()` 只推 cursor、不清陣列。若 holding／acquisition history 已佔 4095 格，新的 `valid(cookie71) + malformed-tail` 會先成功加入 valid 至第 4096 格，然後 parse marker 被 `_add` 擋掉；若 history 已滿，第一個新 decoded event 就會被擋掉，亦沒有明列未入帳尾端。unknown／overflow 新增 marker 同樣使用這個 consumer。

這不是要求取消 4096 上限，也不是重開 N3 的背景活動可用性觀察；**有界停止完全可接受，但停止時必須能輸出已承諾的明確 source gap**。目前 producer 新增的 marker 在實際 consumer 上沒有容量保證，正是本輪要求核對的 limit／父子 consumer 接線缺口。Unref 仍為 0，不是錯誤放行，而是拒絕 ledger 不如實標示缺段。

### 最小可驗反例（尚未由本 worker 執行）

沿現有測試的 `m`／`mock`，不用真 kernel 半筆 record：

```python
import struct
w = m._PrepWatch()
index = {1: {'wd': 1, 'bindings': [
    {'role': 'held-file', 'path': '/diagnostic', 'names': []}]}}
record = lambda cookie: struct.pack('iIII', 1, m._IN_MODIFY, cookie, 0)
batches = [b''.join(record(i) for i in range(4096)), record(4096)]
with mock.patch.object(m, '_prep_inotify_read', side_effect=batches):
    m._prep_watch_drain(-1, index, w._add)
```

依現碼，拋出點是 `_PrepWatch._add` 的 `SYSTEMD_JOB_CONFLICT`，`w.events` 恰有 4096 筆、沒有任何 `inotify-gap`；預期契約應是有界保留前綴、明示剩餘 1 event 的 limit gap，拒絕 `PREP_WATCH_GAP`。第一個 raw 為 65536 bytes，沒有超過原 read bound。

再用既有 custody fixture：prepare → 排入 4095 筆合法 holding history → 在 `final-drain` seam 注入 cookie71 完整 record 加三個壞 bytes。這會驗到 history 已經 chunk／durable 後，child 陣列仍佔容量的情況；不可只以空 `list.append` 代替 child accumulator。

### 最小修正／驗收

- 讓 drain 與 child accumulator 的**實際剩餘容量**協調，保留有界的 gap 診斷空間（或等效獨立有界欄位，沿原 events wire 傳回）；容量耗盡時保留已接受前綴，明列 decoded 未入帳數／parse tail，不讓 marker 再被同一容量 gate 吞掉。
- 單純把 4096 改成 4097 不足：holding history、gap marker 本身及多次 drain 都會佔同一 lifetime ledger。不能靠清除未送事件、假推 cursor 或無界增加容量解決。
- 新增實際 `watch._add` 的 limit 測試，以及 parent／child custody 的 capacity 邊界回歸；涵蓋純 limit、history 接近上限後的 parse／unknown／overflow。確認順序／gap 明確、成功 append 後恰一次 durable、Unref=0、child 存活、close-only FDs 關閉。被上限截斷的完整事件可只計數，不要求全部保存或猜測損壞尾端。

現有 `test_c1_watch_source_gaps_keep_every_decoded_event_in_order` 的 limit 案把 drain limit patch 為 2，且 consumer 是無界 `received.append`，所以測不到這個接線錯誤。新增 custody prefix 案只用一筆有效 event，也未碰容量邊界。

## 其餘兩項修正與通常容量下的 parser：本輪可關閉

### pre-Ref feasibility probe

`_acquire` 在 `_recheck(acquire=True)` 後、`REF_ATTEMPTED`／ref command 前呼叫 `_watch_probe`。使用原 ctx／host／verified provenance，arm → drain → fdinfo verify → bounded seal；成功與失敗皆 `finally: probe.close()`。arm 內部失敗亦由 `_prep_arm_watch` 關閉 owned FDs。外層走 pre-Ref `_refuse`／reap／host+journal teardown，無 Ref／Unref。正常 probe 不留作 holding watch，close 重新武裝，沒有改 authority。

### PREP_SINK_GAP

`_keep_held` 先設定真狀態並保留 opaque fixture，再嘗試 append；失敗由 `_sink_failed` 保留原 reason、sink cause chain、stage/state、durable cursor 與 pending count，例外／`fixture.sink_gap` 均可讀。未推 `_durable`、未丟 pending、未殺 HELD holder，亦不再重試 release。

precommit 第二筆 CLOSE_INTENT 失敗會先 abort／收 child ledger，再走 fallback HELD；fallback 也失敗時明示 sink gap且不送 commit。close 的 `exc.fixture is self` 分支仍關 parent close-only watch，不會再次吞掉該例外。

post-Unref fallback 失敗仍回 `PREP_UNKNOWN_PARTIAL`，不變成 HELD／RELEASED、不重送；特別是 RELEASED append 與 LOST fallback 都失敗時，新 `finally` 仍執行 `_teardown(reap=False)`，此時 GC／reap 已完成。pre-Ref `_refuse` 的 sink failure 亦在 teardown 後明示。這些窄差分未見另一個確切 source 漏洞。

### 通常容量下的 raw prefix／gap

parser 回 `(events, parse)`，保留完整有效前綴；短 header、超長 size、UTF-8 fault 只記 parse offset/tailBytes。drain 遇 unknown／overflow 等先記 cause、緊接 marker，仍處理該 batch 已解碼尾端，再停止讀取並拒絕。parent 的 ledger 與 child 的 events → EVENTS/ERROR → `_final` → `_record`，在容量足夠時順序與 durable cursor 去重成立。R1 只保留上述實際容量交界未閉合部分。

## 收據解讀與邊界

已讀 Root gap／batch before-after／semantic after、作者 after／report、stability 與 mutation logs：

- Root 新 helper watch fault：prepare arm=1、Ref=0；sink fault：PREP_SINK_GAP、pending300、HELD、Unref0、childAlive。
- Root batch after 支持小 batch 的 cookie71+parse marker，以及 unknown／overflow 後已解碼尾端保留；不涵蓋上列 child 容量碰撞。
- 五個 pre-Unref 語意點仍實際注入、Unref0、HELD／childAlive；legacy 第六次 ListJobs 注入時已 Unref1，UNKNOWN_PARTIAL 不算 pre-Unref regression。
- 作者記錄 portable 87（含 Pure17）三次 OK、16 mutants 全殺；這是包內收據，非本 worker 實跑，也不證明未覆蓋的 capacity 接線。

以上使用 synthetic host／bus authority；私有真 FS／FD／inotify／SCM_RIGHTS 不等於 native manager／VM acceptance。作者 Cloud CI112 未合 Root MEMBERS，**不是完整 Root 或已 CI**。本包沒有 Root 整合 portable 最終結果，不推定其通過或失敗；缺這項或 native／長 matrix 本身都不算 source 錯誤。

## 交主責驗收

批准的非正式 checkout、nonzero owner、umask 022，補上 R1 回歸後跑：

```sh
python3 -I -B scripts/friday-operator/test_native_unit_reference.py PureTests StagingServicePrepPureTests StagingServicePrepCustodyTests
python3 -I -B scripts/friday-operator/test_native_ci.py
```

同 exact bytes 重跑既有 Root 三項 after／五語意點及全量 mutations，保存前後 hashes。包內沒有 probe／mutation runner 原始碼與完整 CLI，故不臆造其命令；Root 應沿既有入口實跑。Root CI 要包含其整合 MEMBERS 後另驗。

唯一寫入為本 `review.md`。待 R1 source／consumer 回歸與同點收據窄複審；不擴 N1–N5、Capture／Permit／SOURCE28／Boundary，不授 freeze／repin、部署、VM、native 或 formal。

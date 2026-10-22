# F5-C2／C3 修正與 C1 設計 checkpoint

- **依據**：Pi corrected-F5 review（subject `5e0b93f..1e6cce5`），判定 REVISE，只剩 C1、C2、C3 三項。Root 已在 `63cab718` 上實際重現這三個同點反例。
- **Base**：`1e6cce5`。
- **本次範圍**：
  - C2、C3 的 source 修正與測試；
  - C1 只交設計檔：`F5-C1-close-fence-design.md`（`75a654dd9be3eb2e793da6d797ecea99c09b87c5917b7be5fddd3be9bd8c3a54`），沒有實作新機制，等 Root 與 Pi 審。
- **沒動的範圍**：
  - Root 的 G1 部分（`_ci_checkout_witness`、`_verify_ci` checkout 區塊、`M1_FAST_SHA256` 及其測試）沒碰。本次 `native_trust.py` 的 bytes 不變。
  - F6（`native_capture.py`）不變。
  - pins、VM、CI、部署都沒動，也沒跑最終 matrix。
- **Raw 目錄**：放在新目錄 `raw/f5-c2-c3/`，沒有覆寫既有的 before 原件。

## C2：已收到的 service 失效 signal（Unref 前必拒）

`_PrepWatch` 把四個時段分開處理：

| 時段 | 規則 |
|---|---|
| acquisition | jobs 與 manager 事件一律拒；Ref 本身預期會產生的 UnitNew 與 PropertiesChanged 允許。 |
| holding | 合法的 N job 與 reload 只記錄；**service 的 job 照舊 sticky 拒絕**。 |
| closing（pre-Unref strict） | jobs 與 manager 事件拒；**service 的 PropertiesChanged、UnitNew、UnitRemoved 也拒**（`SYSTEMD_PROPERTIES_CHANGED`）。 |
| gc（最後一次 drain／callback／deadline 之後，才把 `watch.gc` 設起） | 自己 Unref 之後的 GC signal 視為歷史，只記錄。 |

拒絕走的是真 adapter 的 callback_error 路徑，會由最後一次 drain 加 callback 檢查擋下，所以 Unref=0，連線保持。

## C3：每個 close 拒絕路徑都完整、只寫一次 ledger

- `_keep_held` 與 `_refuse` 現在會帶入「這一步已收到的完整事件」。
- **close 的 ERROR**：寫入 fence 事件加上 ERROR 事件（含所有 EVENTS chunk）。
- **FENCE 的 host 拒絕**：寫入 fence 事件加上 abort 回覆的事件。
- **送出 `unref` 之後的回覆**：改用 `_final` 讀取（可能是 UNREF_SENT，也可能是分 chunk 的 pre-Unref ERROR），完整消費。
- **Unref 之後的失敗與 RELEASED 落盤失敗**：已收到的事件一併寫入 LOST 紀錄（UNKNOWN_PARTIAL）。
- **READY 與 pre-Ref 的 ERROR**：事件同樣寫入 HELD 或 REFUSED 紀錄。
- 未知是否已 Unref 時照舊**不重送**。

## 同點反例（新增測試）

**Pure**（21 → 23）：

- `test_received_service_invalidation_before_unref_refuses`：在第 6 次 jobs 讀取時注入「Environment 改變加上 PropertiesChanged」，以及 UnitRemoved。兩者都得到 ERROR `SYSTEMD_PROPERTIES_CHANGED`、`unrefSent:false`，事件已記錄，child 仍存活。
- `test_acquire_holding_and_own_gc_service_signals_stay_legal`：Ref 時的 UnitNew 與 PropertiesChanged 可以得到 READY；持有期的 PropertiesChanged 可以 CHECK；自己 GC 時的 PropertiesChanged 與 UnitRemoved 可以 RELEASED。這證明合法 signal 不會被毒化。

**Custody**（19 → 24）：

| 測試 | 驗什麼 |
|---|---|
| `test_c2_received_property_change_in_last_read_is_unref_zero` | **Root C2 同點**：第 6 次 jobs 改 Environment，並排入真的 PropertiesChanged。結果拒絕，狀態 HELD_REQUIRES_OWNER，沒有 RELEASED，Unref=0。 |
| `test_c3_refused_close_makes_the_whole_ledger_durable_exactly_once` | **Root C3 同點**：300 筆歷史事件加 foreign Ref。HELD 紀錄裡依序、恰好一次記下 300 筆 job id。 |
| `test_c3_fence_host_refusal_keeps_the_whole_ledger` | 300 筆事件之後，在 FENCE 時 host 拒絕。300 筆全部寫入。 |
| `test_c3_chunked_error_after_the_unref_command_is_consumed_whole` | 300 筆事件經過 FENCE，送出 `unref` 後 child 帶 150 筆 strict job 事件拒絕。parent 用 `_final` 完整收下，durable 結果是 300＋150 筆、依序；狀態 HELD，Unref=0，**沒有**誤判成 UNKNOWN_PARTIAL。 |
| `test_c1_host_drift_after_the_fence_reply_is_unref_zero` | **Root C1 同點**，以 `@unittest.expectedFailure` 標示 OPEN：第 6 次 jobs 真改 host-config bytes，要求 Unref=0。現碼仍會送出 Unref，等 C1 設計審過、實作後，再移除這個標記。 |

**舊 source 對照**（`same-point-before-63cab718.log`）：把 `1e6cce5` 的 `native_systemd.py`（`63cab718…`）配上新測試執行：

- 新 C2 pure 測試：2 個 subtest ERROR，因為舊碼會繼續送出 Unref。
- custody 的 C2：FAIL（`Refused not raised`）。
- custody 的兩個 C3 ledger 測試：FAIL（durable 記錄為 `[]`）。
- custody 的 chunked 測試：FAIL（舊碼把 chunk 誤判為 `PREP_UNKNOWN_PARTIAL`）。
- C1：expected failure。

Root 回報的三案都在測試中重現。

**Mutation**（`mutation.log`）：

| 突變 | pure | custody |
|---|---|---|
| `c2-load-not-refused` | 2 個 error | 1 個 failure |
| `c3-held-drops-ledger` | OK（pure 不驗 durable，這是預期） | 3 個 failure、1 個 error |

兩者都被抓到。

## 結果（nonzero owner 1001/1002、`--clear-groups`、`env -i`、`-I -B`；log 在 `raw/f5-c2-c3/`）

| 測試 | exit | 結果 |
|---|---|---|
| `test_native_unit_reference.py` | 1 | 66 ran：63 OK，1 expected failure，2 FAIL，0 skip |
| `test_native_trust.py` | 0 | 43 OK |
| `test_native_capture.py` | 0 | 56 OK，0 skip |
| `test_native_systemd.py` | 0 | 33 OK |
| `test_native_ci.py` | 0 | 112 OK |
| `test_native_owner_observer.py` | 0 | 21 OK |
| `test_native_adapter.py` | 0 | 32 OK |

unit_reference 的 66 個由以下組成：PureTests 17、NativePrivate 1、PrepPure 23、PrepCustody 24、PrepNative 1。1 個 expected failure 是 C1。2 個 FAIL 與先前相同：既有的容器環境失敗，以及 staging-only 的 fail closed。

## Exact bytes

| 檔案 | SHA256 |
|---|---|
| `native_systemd.py` | `9de4ced5d0e0d2c23e3f1b06680b5a73abe9b885314b68dfda7e808cd70f24ee` |
| `test_native_unit_reference.py` | `d0a18da477d07ca8169321d1d38ab1e47a457c155f4b6412e4441512ece46332` |
| `native_trust.py` | `16aa291d…`（不變） |
| `test_native_trust.py` | `a6976f77…`（不變） |
| `native_capture.py` | `f6916b61…`（不變） |

增量 diff：`f5-c2-c3-incremental-vs-1e6cce5.patch`，`7813a920828444dc96135d572289282471c84532c019ca410b1d5d68dc0ff6a9`，271 行。

## 交 Root／Pi

1. 審 C1 設計檔，三個取捨（a）、（b）、（c）見設計檔 §6。審通過後由我實作，並把 C1 測試從 `expectedFailure` 改為正式測試。
2. Root 用 C2、C3 的同點 probe 重跑。
3. 之後才進入 freeze、repin、MEMBERS，以及唯一一次的 final matrix。

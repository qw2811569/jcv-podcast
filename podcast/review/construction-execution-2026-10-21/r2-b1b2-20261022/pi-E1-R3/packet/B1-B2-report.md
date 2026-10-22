# B1／B2 修正報告（Claude Cloud）

## 狀態

- **B1**：root 現在自己推導有效 reference 授權，在第一個對應 Ref／Unref 之前拒絕「backend 自洽但錯」的 spec。
- **B2**：最後一次 manager 讀取與唯一 Unref 之間補了 deadline 重檢。

在本 Cloud 容器 owner 環境下，synthetic manager＋真 FS／WAL 的 consumer suite 全綠（§4）；只有環境缺 Node／user manager／root→owner native 的案例失敗（§5）。

**這不是 B3、native 或 M2 接受。** 下列後續獨立 gate 仍開著，不因本包消失：
- 全 native C1；
- PROPS12；
- loaded Environment；
- approved baseline。

`main` 不動（0fc991e），本分支只推 WIP。原 `T1-correction-report.md`、`T1-report.md` 未改動。

## 1. 身分、base 與分支

- Session `session_014ssXXWA8Muu1wDgc3uyMPS`，cwd `/home/user/jcv-podcast`。
- Base 是 `0c7d58c07ea75bfc1a77426a7c0bba9a8ca55200`，其 production 等於 eaea2bf。
- 分支 `claude/p3-r2-b1b2-uz7ct5`。
  - Checkpoint `778dc54`：production＋B2 helper 測試＋第一批 B1 測試。
  - 本報告 commit：B1 consumer 矩陣補完＋報告。
  - 其後 E1 是**另一個獨立 commit**（§6）。最終 SHA／tree 以 push 後訊息為準。
- Production SHA256：base → 本包。本報告 commit 與 778dc54 的 production 相同。

  | 檔案 | base | 本包 |
  |---|---|---|
  | `native_adapter.py` | `86afbf6c…ecadde` | `8cddcc2880636f34a8527df7ce2ff1e58459be8b0c5e2e11bdfd50388e1f50fa` |
  | `native_transaction.py` | `46392bc6…9352c2` | `2f8e0840cbf76ab83572e64ac9582af488acb8a16db7552e1f4c22e01cd3592e` |
  | `native_systemd.py` | `f7f0649d…a30d3c75e` | `d130601fbe01bc255859a087a61a78bf35dc3f8e2846304f29bf491735349190` |

- 變更路徑共 5 檔＋本報告：
  - `scripts/friday-operator/native_adapter.py`
  - `scripts/friday-operator/native_transaction.py`
  - `scripts/friday-operator/native_systemd.py`
  - `scripts/friday-operator/test_native_typed_restore_canonical.py`
  - `scripts/friday-operator/test_native_unit_reference.py`
- 未碰：
  - native_capture／trust／entry；
  - manifest pins、SOURCE28、workflow；
  - Capture／Permit／baseline／schema；
  - 原 FD/inode custody、activation；
  - nativeAllowed／formal、正式 writer；
  - 外部 checkout、VM、lock。

## 2. 實作

### 2.1 B1：root 獨立有效 reference 授權（`native_adapter.py`）

**位置。** `_Boundary.check_intent` 在 sealed readback 之後，對六種 reference kind 要求：

`_freeze(spec) == _freeze(self._reference_authority(expected, spec))`

不一致就回 `REFERENCE_AUTHORITY_INVALID`。這一關在 durable INTENT 之後、preflight 與 manager 呼叫之前。沿用既有 closed table 與 `check_intent`，沒有第二個 parser 或 framework。

**授權來源。** `_reference_authority` 只用 root 自己持有的東西推導，**不呼叫 backend `_reference_spec`**：
- frozen plan／現行 expected Capture；
- root 已 accept 的本 leg outcome prefix（`_proven`）；
- restore 時用已驗證的 immutable history（`_Boundary(history=…)`，由 `_restore_boundary` 傳入）；
- pinned helper 的 `_source_bytes()`，以及純 `_unit_load_policy`。

**推導內容：**
- **kind、unit、leg、before/after、policy、gc、acquire、sourceSha256 與 causes 都由 root 推導。**
- **G acquire**：
  - unit 是 frozen plan 的 guard（舊 active timer）；
  - leg 是 `apply-guard`；
  - causes 恰為本 leg 已 proven 的唯一 `guard-acquire` outcome。
- **N acquire**：
  - 本 leg 最後一個 proven outcome 必須是 N 的 `unit` creates outcome，path 為 `unitInstallDir/unit`；
  - row／ref 的 sha 與 bytes 核對，sealed text 以 sha 驗證；
  - `after` 是 helper 純 `_unit_load_policy(file_state)`；
  - causes 為該 file outcome。
- **release**：
  - acquire 是 opened ledger 中該 unit 自己的那個 acquire；
  - leg 必須相容；
  - gc 只在 restore 且 role unit 時為真；
  - apply release 的 causes = `[acquire]`。
- **restore release**：
  - fresh leg 的 `action.leg[:1]` 必須等於本 leg 的 restore acquire；
  - same-process leg 的 acquire 必須在 `action.causes`。
- **restore acquire**：
  - 必須恰有一個該 unit 的 apply release，且它在 `action.causes`；
  - `action.leg == []`；
  - spec causes 等於 action causes。

**transaction 端（`native_transaction.py`）。**
- `_reference_spec` 對 apply kind 補上 causes（`_apply_reference_causes`，從 frozen prefix 推）。
- `predict` 從 `outcomes[:prefixes[(seq,sha)]]` 重驗 causes，保持純粹、零 I/O。
- restore kind 的 causes 仍由 `intent`／`step` 從 action 複製。

### 2.2 B2：唯一 Unref 前重檢 deadline（`native_systemd.py::_reference_release`）

在最後的 `drain → check_jobs(jobs) → drain` 與 GC 的 `removed.clear()` 之後，`bus.unref(unit)` 之前，加一行 `_deadline_check(value['deadline'])`，與 acquire 路徑對稱。

## 3. 測試矩陣

### 3.1 B1 consumer 負例（`test_native_typed_restore_canonical.py`）

**做法。**
- 實際 NativeSession 加 backend，走 durable INTENT、合法 action 與 digest。
- `tamper_spec` 讓 backend 自己的 `_reference_spec` 對單一 row 一致地變錯：sealed INTENT 與 preflight 一致，所以 backend 自身檢查擋不住。
- 每個負例都斷言：
  - tamper 點之後 manager 呼叫 = `[]`，也就是錯的 Ref／Unref = 0；
  - 拒絕來自 `native_adapter.py` 的 `REFERENCE_AUTHORITY_INVALID`。

**Apply：**
- `test_b1_guard_acquire_wrong_target_refused_before_ref`：Pi 原反例，換成另一 lane timer。
- `test_b1_guard_acquire_wrong_leg_refused_before_ref`
- `test_b1_guard_acquire_missing_cause_refused_before_ref`
- `test_b1_guard_acquire_foreign_cause_refused_before_ref`
- `test_b1_guard_acquire_wrong_source_binding_refused_before_ref`
- `test_b1_unit_acquire_wrong_after_refused_before_ref`：N 綁定的 file outcome 與 after policy。
- `test_b1_unit_release_operation_flipped_to_ref_refused`：operation selection，release 被改成 Ref。
- `test_b1_unit_release_wrong_pairing_refused_before_unref`：release 綁定的不是自己的 acquire。
- `test_b1_unit_release_wrong_gc_refused_before_unref`
- `test_b1_guard_release_wrong_target_refused_before_unref`

**Fresh restore：**
- `test_b1_fresh_restore_acquire_wrong_target_refused_before_ref`
- `test_b1_fresh_restore_unit_release_without_gc_refused_before_unref`
- `test_b1_fresh_restore_release_wrong_pairing_refused_before_unref`：配到 apply 的同 unit guard acquire。那是真實、已認證的 outcome，但不是本 leg 的 acquire。
- `test_b1_fresh_restore_acquire_wrong_leg_refused_before_ref`

**Same-process：**
- `test_b1_same_process_release_wrong_pairing_refused_before_unref`

**誠實限制。** restore kind 的 spec causes 由 `intent`／`step` 在 `_reference_spec` 之後從 sealed action 複製，所以 backend 的 `_reference_spec` seam 無法讓 restore causes 與 action 分歧。這一題原本的 causes-diverge 測試因此改成可達的 leg tamper。action causes 本身的錯誤仍由 closed restore table 與 `_reference_authority` 對 history 的 causes 要求覆蓋，即 apply release 必須在 action causes 之內。

### 3.2 正例（不變）

- 原 typed suite 的 apply G／N 與 fresh restore 正例全部仍綠：`COMMITTED`、`RESTORED`、原 rows、零 I/O 純預測。
- 新增 `test_same_process_recovery_with_open_holders_restores_and_releases_own`：
  - apply 在 commit-seal 前中斷，same-process recovery 得到 `RESTORED`；
  - Ref／Unref 序為 `Ref(old guard)`, `Ref(N)`, `Unref(N)`, `Unref(old guard)`；
  - N 回到 `_MISSING_TIMER`。
- Root 回報：在 778dc54（同三個 production SHA）上，原 full positive（Node 有設定）與原 foreign-runtime injection 都 PASS。這是 root 的結果，不是本容器跑的。

### 3.3 B2 helper 測試（`test_native_unit_reference.py`）

- `test_deadline_crossed_during_last_jobs_read_refuses_before_unref`：gc False／True 兩種。clock 在第 3 次 jobs 讀取，也就是最後一次 jobs／drain 時越過 deadline，結果 `AUTHORITY_EXPIRED`、UnrefUnit = 0、refs 不變。
- `test_deadline_not_crossed_still_sends_single_unref`：未越過時仍恰好一次 Unref。

### 3.4 RED on base（`/srv/p3/base` = `0c7d58c`，只複製測試檔）

- **B1**：15 個 `test_b1_*` 在 base 上 `FAILED (failures=15)`，exit 1，用時 302.994s。失敗內容有三類：
  - 實際送出錯的 `RefUnit`（postclose／release／recording-preflight／friday-cards-deadline）或 `UnrefUnit`；
  - 錯誤 spec 走到 `COMMITTED`；
  - 只在 backend 晚期才以 `REFERENCE_REUSED`／`REFERENCE_ORIGINAL_FD_LOST` 拒絕，而不是 root 授權。
- **B2**：前一回合在 base 上 RED（3 failures）。
- 複製進 base 的測試檔已移除，base worktree 已回到乾淨。

## 4. 指令與結果（本容器 owner 環境）

**執行方式。** 每個 suite：
```
cd /tmp && setpriv --reuid=1001 --regid=1002 --clear-groups env -i PATH=/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8 /usr/bin/python3 -I -B scripts/friday-operator/<file>
```
包在 `/srv/p3/run.sh <dir> <file>`。owner 為容器內 `p3owner` uid1001／gid1002、groups[]。所有 suite 都是 0 skip。

| suite | exit | ran | 結果 |
|---|---|---|---|
| test_native_adapter | 0 | 25 | OK |
| test_native_backup_streaming | 0 | 2 | OK |
| test_native_capture | 0 | 29 | OK |
| test_native_ci | 0 | 112 | OK |
| test_native_ff_canonical | 0 | 3 | OK |
| test_native_git_ff | 0 | 9 | OK |
| test_native_git_undo | 0 | 3 | OK |
| test_native_manager | 0 | 55 | OK |
| test_native_marker_git | 0 | 5 | OK |
| test_native_owned_lease | 0 | 2 | OK |
| test_native_owner_observer | 0 | 11 | OK |
| test_native_reload_backend | 0 | 17 | OK |
| test_native_restore_canonical | 0 | 22 | OK |
| test_native_systemd | 0 | 33 | OK |
| test_native_trust | 0 | 26 | OK |
| test_native_typed_restore_canonical | 0 | 38 | OK（592.552s） |
| test_native_retire_activation | 1 | 14 | 1 failure，環境 |
| test_native_transaction | 1 | 31 | 1 error，環境 |
| test_native_unit_load | 1 | 11 | 1 failure，環境 |
| test_native_unit_reference | 1 | 18 | 1 failure，環境（17 PureTests 綠） |

## 5. 不能在本容器驗的

- **`NativePrivateTests`**（retire_activation、unit_load、unit_reference 各 1 個）：需要真 root 降到真批准 owner，並有真 systemd user manager。本容器 euid 1001 執行，也沒有 user manager，失敗訊息為 `1001 != 0 …`。我沒有安裝 manager，也沒有用 root 結果冒充 owner 結果。
- **`test_native_transaction.test_10_node_observes_native_marker_busy`**：容器沒有 Node（`FileNotFoundError: 'node'`），未安裝。
- **真 manager 行為**：全 native C1、PROPS12 等值、loaded Environment pins、approved baseline、真 GC 因果與 no-ABA，都只在 synthetic manager 上覆蓋，仍是後續獨立 gate。

## 6. E1：held not-found stub 的 observer consumer 修正（獨立 commit）

B1/B2 報告 commit 為 `b480fa121b74085b205faa0987b692544f6e4dba`（tree `071c9692d213b3c1d24978ad0ff60a05d3be6a67`）；Root/Pi 對該 SHA 回覆 ACCEPT_NARROW_B1_B2。E1 為其後另一個 commit。

**缺陷。** 一個被 RefUnit 持有、但沒有 fragment 的 timer，GetUnit 仍有 object，typed Properties.Get 讀到 `LoadState=not-found`。舊 `_canonical_observation` 對每個實讀 row 都放入 `environment[name]=[]`。parent `_validate_observer_proof` 只接受 loaded row 的 environment，所以完整 observation 一律被拒為 `CHILD_FAILURE`。

**修正**（只改 `native_systemd.py::_canonical_observation`）：
- 只有實讀且 `LoadState == "loaded"` 的 row 才放入 environment；
- not-found stub 保留原本實讀的 typed properties；
- 不補造 loaded pins，不放寬 parent validator，不改 coverage；
- known-fragment＋NoSuchUnit 的 `UNIT_NOT_LOADED` 拒絕不變；
- 不碰 NoSuchUnit／canonical sentinel 語意（當時待 owner 裁示）。

原始反例 `observer-stub-before.json` 不在本 repo 這個 checkout，由 root 保存；本 commit 不刪不改任何證據檔。

**新增 consumer 測試**（`test_native_owner_observer.py`，synthetic bus）：
- `test_held_not_found_stub_passes_full_observation_and_validator`：
  - held not-found timer stub 走完整 `_canonical_observation`，再進 `_validate_observer_proof` 通過；
  - stub 保留實讀 InvocationID 等 typed 欄位，且不在 environment；
  - loaded service 的 Environment pins 原樣不變，loaded timer 仍是 `[]`；
  - manager mutation calls（Load/Ref/Unref/Start/Stop）= `[]`。
- `test_forged_not_found_row_with_environment_is_still_refused`：not-found row 被偽造出 environment 時，validator 仍 `CHILD_FAILURE`。

**RED → GREEN。**
- 在 b480fa1 的 `native_systemd.py` 上跑新測試檔：`FAILED (failures=1)`，stub 出現在 environment。
- E1 source：`Ran 13 tests … OK`，`SYNTHETIC_BUS_ONLY tests=13 failures=0 errors=0 skipped=0`，exit 0。
- E1 source SHA256：
  - `native_systemd.py` `67f72bcf009f0b7ce89289fa78c1c072e324fc700f48a97d03a06690ab02e5a2`；`test_native_owner_observer.py` `296dbe2af1e538e5cd774d2962d8a9d9693ab60846e0a9f6e9fcddef8c5252e1`
  - `native_adapter.py`、`native_transaction.py` 與 B1/B2 相同。

**E1 source 上的完整 matrix。** 同 §4 指令，同時跑全部 20 個 suite，跑前後 `native_systemd.py` SHA 一致（SOURCE_STABLE）。
- 結果與 §4 相同，唯一差異是 owner_observer 由 11 個變為 13 個 OK。
- typed 38 OK（595.944s）。
- 仍只有 §5 的四個環境失敗（NativePrivate ×3、Node ×1），0 skip。

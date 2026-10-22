# R3：timer 實際目標在副作用前綁到 root action（Claude Cloud）

## 狀態

- root `_Boundary.check_intent` 現在對 `timer`／`restore-timer` 獨立推導有效 `timerSpec`，在第一個 timer manager／file mutation 之前拒絕「backend 自洽但錯」的 spec。
- 本修正是分支 `claude/p3-r2-c1-absence-uz7ct5` 上的**第一個、獨立的小 commit**，基於 E1 commit `e036bf93134170dc8446d8de3d85246154706797`。C1 已批准表示的修正在它之後另作 commit。
- 這不是 whole B3、native、M2 或 repin 接受。
- 下列項目均不變：SOURCE28、Capture／schema、Permit、baseline、原 FD/inode/activation、manifest pins、正式 writer、`nativeAllowed`／formal。

## 1. 缺陷（root 實證）

- **實證來源**：root 在 B1 checkpoint（三個 production SHA 與 B1/B2 報告相同）上的 `timer-authority-before.json`。
- **觸發**：root 批准的 action 是 recording-preflight resume，`active=True`，sealed digest 合法。backend `_timer_spec` 一致地把 `spec.unit` 改成現行 inactive 的 postclose timer。
- **舊行為**：
  - `step` preflight 只拿 backend 和自己比；
  - root `check_intent` 不核 `timerSpec`；
  - `_timer` 依 `spec.unit` 送出 `StartUnit(postclose)`，要到完整 after-Boundary 才 `FULL_CAPTURE_DRIFT`／HELD。
- **本容器重現**：在 e036bf9 的 `native_adapter.py` 上，`test_r3_resume_wrong_unit_refused_before_start` 失敗，訊息為 `[('StartUnit', 'jcv-podcast-postclose.timer')] != []`。

## 2. 修正（只改 `native_adapter.py`）

**接點。** `check_intent` 在 sealed readback 之後、`_pending` 設定之前：
- `kind=='timer'`：要求 `_freeze(timerSpec) == _freeze(root 推導)`。
- `kind=='restore-timer'`：
  - `restoreSpec` 的鍵必須恰為 `{decision, causes, timerAction, timerSpec}`；
  - causes 等於 root 表列的 action causes；
  - `timerAction` 與 `timerSpec` 都等於 root 推導；
  - spec 不得是 noop，也不得帶 file operation。這保留原 activation 回退裁示，不授權額外 Start/Stop。
- 任一不符即 `TIMER_AUTHORITY_INVALID`。

沿用既有 closed table／`check_intent`，沒有新 runner 或 parser。

**`_timer_authority(action, sealed)`** 只用 root 狀態推導，不呼叫 backend `_timer_spec`：
- **輸入**：
  - root 表列 action，restore 時為 lane/stage；
  - root frozen expected Capture，即 timers、unitProperties、private catalog；
  - pinned helper 的 `_source_bytes()`，以及純 `_unit_file_policy`。
- **target**：固定是 `jcv-podcast-<action.lane>.timer`。
- **noop**：只有 enabled 與 active 都已等於 action 時才成立，所以必要操作不能被 noop 吞掉。
- **兩者都要變時**：拒絕，與 backend 規則相同。
- **source**：`sha256(helper._source_bytes())`。
- **fileOperation／files**：只在 enabled 要變、且 catalog 中 wants 連結的實體狀態與 action 不符時才存在：
  - `files.file_state` 是 root catalog 中 `unitInstallDir` 的列；
  - sealed 的 unit text 必須先通過 catalog row 的 sha256 與 bytes 核對，才被採用；
  - 再經 helper `_unit_file_policy` 驗證。

  因此不會選到表外的檔案副作用。
- **restore-timer**：`timerAction = {kind:'timer', lane, enabled: current.enabled, active: stage=='resume'}`，與 backend `_restore_spec` 同義，但由 root 自己的 Capture 推導。
- **helper 需求**：helper 只有在非 noop 時才需要。原 restore_canonical fixture 的真 noop timer 不需要 helper，與 backend 一致。

## 3. 測試（`test_native_typed_restore_canonical.py`）

**做法。**
- 實際 NativeSession 加 backend，走 durable INTENT、合法 action 與 digest。
- `tamper_timer` 讓 backend 自己的 `_timer_spec` 對單一 lane/active 一致地變錯；intent、preflight 與 restore spec 都用它。
- 每個負例都斷言：
  - tamper 後 manager calls = `[]`；
  - 拒絕碼為 `native_adapter.py` 的 `TIMER_AUTHORITY_INVALID`。

| 測試 | tamper | e036bf9 adapter（RED） | 本修正 |
|---|---|---|---|
| `test_r3_resume_wrong_unit_refused_before_start` | resume 的 unit 改成 postclose（root 原反例） | 送出 `StartUnit(postclose)` | 無呼叫，root 拒 |
| `test_r3_resume_noop_swallowing_start_refused` | 必要的 Start 被改成 noop | 後續照常送出 StartUnit（deadline 等） | 無呼叫，root 拒 |
| `test_r3_quiesce_wrong_source_refused_before_stop` | sourceSha256 錯 | 送出 `StopUnit(recording-preflight)` | 無呼叫，root 拒 |
| `test_r3_quiesce_extra_file_operation_refused_before_any_call` | 表外加上 `DisableUnitFiles` | 只在 backend 晚期被拒（非 root） | 無呼叫，root 拒，wants 連結保留 |
| `test_r3_fresh_restore_timer_wrong_unit_refused_before_job` | fresh restore 的 deadline quiesce 改成 postclose | 錯 job 只被 synthetic manager 的 before-image 擋下（`SYSTEMD_STATE_MISMATCH`） | 無呼叫，root 拒 |

正例仍綠：
- `test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation`
- `test_same_process_recovery_with_open_holders_restores_and_releases_own`
- `test_foreign_service_property_outside_restore_timer_scope_is_preserved`
- `test_missing_timer_event_witness_refuses_before_any_restore_change`
- `test_restore_backend_table_attacks_refuse_with_zero_mutation`
- B1 代表例 `test_b1_guard_acquire_wrong_target_refused_before_ref`

## 4. 指令與結果

**執行方式。** owner 為 `p3owner` uid1001／gid1002、groups[]，所有結果都是 0 skip。
- 一般 suite：`/srv/p3/run.sh <dir> <file>`，即 `cd /tmp && setpriv --reuid=1001 --regid=1002 --clear-groups env -i PATH=/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8 /usr/bin/python3 -I -B <dir>/<file>`。
- 選定的 typed 測試：`/srv/p3/one.py <file> <names…>`。

**本 commit 的最終 adapter**（`native_adapter.py` `5e79aa5387b9b7d53079d0e70305366136d5945efff4618fe8dc5201a72bb605`）：
- typed：R3 五負例＋三正例＋B1 代表例，`Ran 8 tests in 126.751s OK`，exit 0。
- `test_native_adapter`：25 OK。
- `test_native_restore_canonical`：22 OK。

**修正前的中間版本（第一版 adapter，`541c3da6…`）：**
- `test_native_restore_canonical` 有 1 error：真 noop 被要求 helper。已修正如 §2，並以上列最終 bytes 重跑。
- 在該版上，`test_native_ci` 112 OK；`test_native_transaction` 31 個中 1 error（Node 不存在，環境）。
- 另有：typed 的五負例＋一正例共 6 OK；四個正例 4 OK。

**RED。** 把整個測試目錄複製到 `/srv/p3/r3red`，只換回 e036bf9 的 `native_adapter.py`，跑同五個 R3 測試：`FAILED (failures=4, errors=1)`，exit 1，內容如 §3 表格。

**完整 matrix。** 依 root 指示，不對每個小 delta 重跑全 typed matrix：
- B1 的 38 案證據保留在 B1/B2 報告；
- E1 已在其 source 上跑過完整 matrix；
- R3 只覆蓋變更路徑；
- 最後在 C1 完成後做**一次**完整整合 matrix。

## 5. 不能在本容器驗的

- 無 Node，也無 systemd user manager。NativePrivate 與 Node 測試的情況同 B1/B2 報告 §5。
- 以上 manager 都是 synthetic（SyntheticTypedManager），不是 native bus。

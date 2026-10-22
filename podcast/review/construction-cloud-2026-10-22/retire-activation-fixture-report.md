# NativePrivate retire-activation fixture 修正（Claude Cloud，只改測試）

## 範圍

- **只改** `scripts/friday-operator/test_native_retire_activation.py::NativePrivateTests.test_real_uuid_load_start_stop_cas_unlink_and_retire_exact_missing`。
- **未改** production、其他測試、manifest、schema、policy、formal、VM。
- **source6 與最終 matrix（4c2679b）相同：**
  - adapter `8cd7f308…`
  - transaction `2f8e0840…`
  - systemd `b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5`
  - capture `907a9d54…`
  - entry `0ac17a54…`
  - trust `2bf1dedf…`
- **測試檔 SHA256：** `test_native_retire_activation.py` 由 4c2679b 版改為 `c7eae2a55f7e5fbfb1c0736d2452a7d2baac5c62b51feb2e35a432cda93ace99`。

## 原因（依 root 的原生實跑；本容器無法重現）

root 在核准的 dev root→chenkuichen 1001/1002、真 user bus、私有 UUID 上，以 helper b05e 實跑原測試，結果是：
- `run_unit_load('LoadUnit')` 回傳後，唯讀 GetUnit 已經是 NoSuchUnit。helper 自己的暫時 reference 已放開，inactive unit 被合法 GC。
- 但測試仍把 `LoadState=loaded` 當 before 交給不帶 policy 的 `run_unit_reference`，於是 production 正確地以 `REFERENCE_PROTOCOL` 拒絕，時點在 StartUnit 之前。

這是測試前提過時，**不是 product bug**。本報告不宣稱 child 拒絕的確切原因，只沿用 root 的實際 NoSuchUnit 觀察。

## 修正（只移除過時前提，不放寬 production 拒絕）

1. **setup 改用既有 missing-unit 單一 Ref primitive：**
   ```
   run_unit_reference(owner, home, unit, dict(_MISSING_TIMER), …,
                      policy={unit_install_dir, unit_file: ref, file_state: files})
   ```
   由這一個 RefUnit 自己 load 並 hold。
   - 先追過 caller：`_reference_payload` 的 missing 分支要求 `_LOAD_UNIT`（`jcv-private-load-<32hex>.timer` 符合）、`before == _MISSING_TIMER`、policy 鍵恰為三鍵且 install dir 相符、file_state 的目錄 owner 等於 owner。
   - expected 由同一個 `_unit_load_policy(LoadUnit)` 推出；parent 驗 `branch == 'missing'`、`calls == [RefUnit]`、`properties == expected`。
   - 與提案相容，沒有衝突。
2. **斷言：**
   - `initial = holder.proof['properties']`，且等於 `t.loaded(unit, directory=native_directory)`（原斷言保留）；
   - 新增 `(branch, calls, sourceSha256, before) == ('missing', [RefUnit], SHA, _MISSING_TIMER)`。
3. **另一個過時呼叫。** 原 `holder.close(deadline_monotonic=…)` 不符合現行 `UnitReference.close(*, deadline_monotonic, expected, gc)` 的 keyword-only 簽名，修好 setup 之後也必會在此 `TypeError`。改為：
   - **主流程：** `close(expected=stopped, gc=True)`。fragment 已 unlink、timer 已 stop，自己的 holder 是唯一的 reference，所以 release 必須證明本 unit 的 GC（removed 加兩次 NoSuchUnit）。做法與已通過的 `test_native_unit_reference.py` NativePrivate 案例 `holders.pop('other').close(expected=stopped, gc=True)` 相同。
   - **之後的 `RetireUnit`：** `_unit_load_protocol` 不讀 live before。它對已不存在的 fragment 發 `LoadUnit`，要求 load-stage 的 `UnitNew`／`PropertiesChanged` 之後兩次讀到 `_MISSING_TIMER`。只有 object 已被 GC 時，這個前提才自洽；若 unit 仍以 cached fragment 存在，就會 `SYSTEMD_RETIRE_REQUIRES_RELOAD`。
   - **cleanup：** 改成與 sibling 相同的 `close(expected=holder.proof['properties'], gc=False)`，錯誤記入 `cleanupErrors`。之後原本的 cleanup 斷言照舊（UUID 檔不存在、timer／service not-found＋inactive）。
4. **原意義全部保留：**
   - StartUnit→StopUnit 兩個 activation proof；
   - file-CAS unlink 前的 dev/ino/uid/gid/bytes 核對，與原 FD bytes；
   - 只關閉自己的 holder；
   - RetireUnit 之後 projection 為 exact missing，readback 也是 exact missing；
   - service 從未啟動；
   - 沒有 global reload，也沒有 external Unref。

   standalone LoadUnit／RetireUnit 由 `test_native_unit_load.py` 的 NativePrivate 案例另行驗證（root 回報已通過），兩者的證據範圍不合併。這不是 full NativeSession。

## 本容器結果（不能冒充 native）

- `python3 -I -B scripts/friday-operator/test_native_retire_activation.py RetireActivationTests`（owner 1001／1002，`--clear-groups`，`env -i`）：**Ran 13，OK，exit 0**，0 skip。raw log 為 `raw/retire-fixture/RetireActivationTests-pure.log`。
- 整檔：Ran 14，FAILED (failures=1)，exit 1。唯一失敗是 NativePrivate 的 `1001 != 0 : Native proof requires real root -> real approved owner`。容器沒有核准的 root→owner 與 user manager。raw log 為 `raw/retire-fixture/test_native_retire_activation-full.log`。
- **未驗：** 修正後的原生案例，由 root 從 immutable bundle 實跑並檢查 cleanup。
- **唯一的原生假設是「Unref 後本 unit 被 GC」。** 依據是 root 已觀察到同類 inactive unit 在暫時 reference 放開後即被 GC。若實際未 GC，`close(gc=True)` 會以 `REFERENCE_GC_UNOBSERVED`／`REFERENCE_PROTOCOL` 明確失敗，不會被當成通過。
- 本差分只動測試，不使最終 matrix 對 source6 的結果失效。依指示不重跑 20 分鐘 matrix。

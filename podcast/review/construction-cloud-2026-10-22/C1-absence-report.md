# C1：本人批准的「尚未載入」canonical 標記（Claude Cloud）

## 狀態

- 依本人裁示 `B3-MANAGER-ABSENCE-20261022`。原文見 `origin/p3/b3-r2-completion-20261022` 的 `r2-b1b2-20261022/owner-decision-manager-absence.json`，`questionAnswerSha256 f4e5a57d…960cb8e`。
- 分支 `claude/p3-r2-c1-absence-uz7ct5` 上的 commit 依序為：
  1. E1 `e036bf93134170dc8446d8de3d85246154706797`；
  2. R3 `8ce254d011de5fd7cd886f9f505f75f3c504fc3f`（獨立）；
  3. 本 C1 設計／接線＋首批測試 checkpoint；
  4. 之後是 consumer 測試與最終整合 matrix（§6）。
- B1/B2 分支的 final 停在 E1 `e036bf9`，留存可審。
- **這不是 whole B3、native、M2 或 repin 接受。** 全 native C1、PROPS12、loaded Environment、approved baseline 的真實相容性，仍照原 gate 補證。

## 1. 批准語意與邊界（照抄裁示）

**語意。** 既有 canonical missing row 代表 manager 物件不存在，包括已批准新 N 完成 file-only CAS 之後、RefUnit 之前的受控狀態。它不是「以 Properties.Get 讀到 LoadState」的主張。

**必須保持：**
- SOURCE28 bytes；
- Capture schema；
- Permit；
- immutable approved baseline bytes；
- 原 FD/inode custody 與 owner activation；
- 每個 primitive 的完整 before/after Boundary 與 durable outcome/checkpoint；
- 實際 NoSuchUnit witness 與實際 disk inventory；
- 只有驗證過的狀態能前進。

**未批准：**
- 補造 loaded Environment 或 coverage；
- 無證據把 `allLoadedPins` 改成 true；
- 以 LoadUnit 當 getter；
- 跳過或合併 full after-Boundary 與下一個 Ref；
- formal、nativeAllowed、部署。

## 2. 設計：raw NoSuchUnit witness 與 canonical sentinel 分開

### 2.1 Observer（`native_systemd.py`，owner 子程序內，只讀）

- **新增 `_absent_allowance(absent, configured)`**：允許表最多一筆，形式為 `{name: exact path}`。
  - name 必須在本次 configured names 內，是 `.timer`，且不是 template；
  - path 必須是絕對、normalized、無控制字元的路徑，basename 等於 name；
  - 其他形狀一律 `SYSTEMD_OBSERVER_INVALID`。
- **`_canonical_observation(bus, configured, absent=None)`**：
  - **GetUnit 回 NoSuchUnit 且 ListUnitFiles 列出非 template fragment 時：**
    - 只有在 `absent[name] == 實際列出的 fragment path` 時才接受；
    - 接受時 row 是既有 `_missing_observation(name)`，對 timer 即 `_MISSING_TIMER`。這就是 canonical absence sentinel，**對 N 沒有發出任何 Properties.Get**；
    - 另把實讀 witness 放在新的 `absence[name] = {"getUnit":"NoSuchUnit","fragmentPath":<ListUnitFiles path>,"unitFileState":<ListUnitFiles state>}`；
    - 其餘情況（無 allowance、path 不同、他名 known fragment）仍是 `UNIT_NOT_LOADED`。
  - 有 object 的 unit 一律照原樣實讀 typed row，即使在 allowance 中也一樣。E1 的 loaded-only environment 規則不變。
- **`_validate_observer_proof(..., absent)`**（parent 端，root）：
  - proof 鍵多一個 `absence`；
  - `absence` 的鍵 ⊆ allowance；
  - 每筆必須等於 `{getUnit:"NoSuchUnit", fragmentPath: allowance path, unitFileState: 非空字串}`；
  - 對應 row 必須是 `_missing_observation(name)`，且不在 environment；
  - 否則 `CHILD_FAILURE`。
- **`observe_owner_units(..., absent=None)`**：驗證 allowance，放進 sealed payload 交給子程序，再以同一 allowance 驗 proof。

這是 observer witness 的內部協定，**不是 Capture schema**。Capture 中只出現既有 missing row，形狀與原 named ABSENT／cached FragmentPath projector 一樣：只是既有 canonical 形狀，不造任何 native property。

### 2.2 Reader（`native_capture.py::_RealReader`）

**`_absence_allowance(catalog, phase, baseline)`** 只產生 N 的一筆 allowance。N 是 `jcv-podcast-<DEADLINE>.timer`，path 是 `unitInstallDir/N`。下列條件**全部**成立才給：

1. `phase` 與 `baseline` 都存在，即 `read(phase, baseline)`。phase 是 root 核准、經 `_validate_phase` 驗過的那一個；baseline 是 NativeCapture 持有的 immutable approved baseline 文件。
2. baseline 中 N 的 `unitProperties` 恰為原 missing row，且 baseline catalog 沒有 `unit:<path>`。也就是說它是新 N，不是其他 known fragment。
3. root phase 的 `unitBytes["unit:<path>"]` 是一個 file row，即 root 預測／核准這個 cut 上 N 的 bytes 存在。
4. 該 row 的 `sha256` 與 `bytes` 等於 release `unitRefs[N]`，即已批准的 unit bytes。
5. 本次實際 inventory 的 `catalog["unit:<path>"]` 與該 row 完全相同。外來改寫 bytes 或 inode 都會讓 allowance 消失，observer 回到 `UNIT_NOT_LOADED`。

**`_units(catalog, phase, baseline)`**：
- 把 allowance 傳給 observer；
- 要求 witness 的 `absence` ⊆ allowance；
- 對 allowance 中的 N：
  - row 是 missing row 時，**必須**有對應 exact path 的 NoSuchUnit witness，且 N 不在 environment，否則 `UNIT_NOT_LOADED`；
  - row 是實讀（loaded 或 held stub）時，**不得**附 absence witness。
- 兩次 sample 都各自實讀，再照原規則比較。

**Capture 不變。**
- N 的 row 仍是 `_MISSING_TIMER`；
- `timers` 中沒有 DEADLINE（not-found）；
- `pins.loaded` 沒有 N；
- coverage 算法不變（`allLoadedPins` 仍只看 loaded service 的實讀 pins）。

### 2.3 Root／predictor：不需要改

- **file-only CAS 的 after 預測。** root 對 N `unit` outcome 的預測本來就是：N 的 unitProperties 等於 before（`_MISSING_TIMER`），catalog 多了 `unit:<path>`。Reader 現在能真實產出這個 Capture，完整 after-Boundary 照常比對。
- **下一筆 Ref。** `unit-reference-acquire` 仍是下一筆獨立 primitive。root `_reference_authority` 本來就要求：
  - `props[N] == _MISSING_TIMER`；
  - DEADLINE 不在 timers；
  - 上一個 proven outcome 是 N 的 creates file outcome。

  不需改 `native_adapter.py`／`native_transaction.py`。
- **restore 的對稱 cut。** N 被 GC Unref 之後、fragment 被 retire 之前，也是同一個實體狀態：fragment 在、manager 無 object、phase 核准該 bytes。所以由同一條件放行，仍需實讀 witness。

### 2.4 仍然拒絕

- 他名 known fragment 加 NoSuchUnit；
- 錯 name、錯 path、錯 epoch（owner 前後不一致時 `SYSTEMD_OWNER_CHANGED`，兩 sample 不一致時 `CAPTURE_RACE`）；
- 錯 source（observer proof 的 sourceSha256／pid／ticks 照原驗證）；
- baseline 不是原 missing row，或 baseline 已有該 fragment；
- phase 沒核准該 file，或 bytes 與 release ref 不符；
- 實際 inventory 與 phase 不符（foreign drift）；
- witness 缺漏、偽造，或附在 loaded row 旁。

loaded Environment 缺席仍是 coverage 不足，不從 disk pins 補。

## 3. 變更（本 checkpoint）

**Production：**
- `native_systemd.py` `fe93e74f15d07ae7467bf533c22153542a1a96095ab4a5ee10904e749d1cb3bd`
- `native_capture.py` `907a9d540575e16c2a0d7eaced62087233380392d0e094f75e1fdb36ad200e65`

**未改：**
- `native_adapter.py`（`5e79aa53…72bb605`，即 R3）；
- `native_transaction.py`（`2f8e0840…cd3592e`）；
- `SOURCE.json`／source28；
- `native_entry.py`／`native_trust.py`；
- `deploy/vm-runtime-manifest.json` 的 pins。

本包與前幾包一樣不 repin；manifest 中 native_* 的 pin 與現行 bytes 已不一致，留給 root 的 repin gate。

**Tests：**
- `test_native_owner_observer.py`：+6 個 C1 測試。原 E1 測試保留；`validate` helper 多帶 allowance 參數。
- `test_native_capture.py`：
  - +4 個 C1 Reader 測試；
  - 既有 4 個 synthetic observer／units stub 只改簽名，接受 `absent`／`phase`／`baseline`，並回 `absence:{}`，斷言不變。

## 4. 首批測試（synthetic，明標）

- `test_native_owner_observer`：`Ran 19 … OK`，`SYNTHETIC_BUS_ONLY tests=19 failures=0 errors=0 skipped=0`。
  - `test_c1_allowed_absence_is_canonical_missing_row_with_separate_witness`：
    - row 等於 `_MISSING_TIMER`；
    - witness 獨立存在；
    - 對 N 沒有 Properties.Get；
    - validator 通過；
    - loaded pins 不變；
    - mutation calls 為 `[]`。
  - `test_c1_without_allowance_or_with_wrong_path_still_refuses`
  - `test_c1_allowance_does_not_admit_another_unexpected_known_fragment`
  - `test_c1_malformed_allowance_refuses`
  - `test_c1_loaded_or_held_n_keeps_its_actual_typed_row`
  - `test_c1_validator_refuses_forged_absence_witness`
- `test_native_capture`：`Ran 33 … OK`，`SYNTHETIC_ONLY tests=33 failures=0 errors=0 skipped=0`。
  - `test_c1_reader_allows_only_the_approved_file_only_cut`
  - `test_c1_reader_grants_no_allowance_outside_the_approved_cut`：6 個 subTest，分別是無 phase、baseline 非原 missing、baseline 已有 fragment、phase 未核准、外來 bytes drift、release ref 不符。
  - `test_c1_reader_requires_the_actual_nosuchunit_witness`
  - `test_c1_reader_keeps_loaded_n_row_and_refuses_witness_beside_it`

## 5. 端對端 consumer（`test_native_typed_restore_canonical.py`，SYNTHETIC bus）

**接線。**
- `SyntheticOwnerBus`：一個 synthetic owner bus。
  - 只有 loaded 或被 Ref 的 unit 才有 GetUnit object；
  - typed `Properties.Get` 由 fixture manager 的 typed 值反推，有限 timestamp 不可反推時直接 fail；
  - ListUnitFiles 讀**真實** unit dir。
- `ObserverChainCapture` 在 typed fixture 的每次 observe 都走：
  1. 真 `_canonical_observation`；
  2. 真 `_validate_observer_proof`；
  3. 真 `_RealReader._units(catalog, root phase, approved baseline)`（allowance、witness、cached-fragment projector）；
  4. Capture／phase；
  5. root Boundary／WAL／NativeSession。

  只有 bus 是假的。這不是 native bus 或 native manager 的 positive。
- 新 class `ObserverChainTypedTests` 由 `load_tests` 載入。它跑 6 個繼承的 covering 案例加 5 個 C1 案例，不重跑整個 typed matrix。

**指令。**
```
cd /tmp && setpriv --reuid=1001 --regid=1002 --clear-groups env -i PATH=/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8 \
  /usr/bin/python3 -I -B /srv/p3/one2.py scripts/friday-operator/test_native_typed_restore_canonical.py ObserverChainTypedTests <names…>
```
`one2.py` 只做 `unittest.TestSuite(cls(name) for name in argv)`，verbosity 2。raw log 在 `raw/c1-consumer/`。

| 選測（raw log） | 名稱 | 結果 |
|---|---|---|
| `c1-chain1.log` | `test_c1_baseline_and_loaded_rows_are_actual_typed_reads`、`test_c1_file_only_after_boundary_passes_on_real_observer_before_single_ref` | Ran 2，OK，exit 0 |
| `c1-neg.log` | `test_c1_foreign_drift_of_n_bytes_never_grants_absence`、`test_c1_missing_nosuchunit_witness_refuses`、`test_c1_unexpected_known_fragment_still_refuses` | Ran 3，OK，exit 0 |
| `c1-inh.log` | 繼承：full apply→fresh restore（原 inode／activation／zero-I/O）、same-process restore、原 after-file-CAS foreign injection（零 Ref／root HELD prefix replay）、B1 N after、B1 fresh restore release 不帶 gc、R3 resume 錯 unit | Ran 6，OK，exit 0 |
| `c1-red.log`（pre-C1 的 `native_systemd.py`／`native_capture.py`，取自 8ce254d） | 正例 file-only cut、full apply→restore | Ran 2，FAILED (failures=2)，exit 1 |

**RED 的內容。**
- `native_systemd.py::_canonical_observation` 對 N 的 after-file Boundary 回 `UNIT_NOT_LOADED`；
- 經 `native_adapter.py::check` 與 `native_transaction.py::step` 收成 HELD；
- 沒有 RefUnit。

這正是原 C1 缺口。

**正例證據**（`test_c1_file_only_after_boundary_passes_on_real_observer_before_single_ref`）：
- 每個帶 absence witness 的 observation 都同時滿足：
  - witness 只含 N，為 `NoSuchUnit`＋exact fragment；
  - row 為 `_MISSING_TIMER`；
  - 該 observation 的 root phase 核准 `unit:<path>`；
  - 都發生在唯一一次 `RefUnit(N)` 之前。
- outcome 序是 `unit` 之後緊接 `unit-reference-acquire`；Ref 之後 N 是 loaded。

## 6. C1 中間版完整 matrix（R3 修正前的 source；不是最終）

在 C1 source 凍結時跑了一次完整 matrix。之後依 Pi/root 指示要再改 R3，所以它是**中間 source 的結果**，保留但不當最終。

- **source。** production 為 adapter `5e79aa53…`、transaction `2f8e0840…`、systemd `fe93e74f…`、capture `907a9d54…`。全部 native／test 檔案的 SHA 見 `raw/c1-intermediate-matrix/source-and-test-sha256.txt`。跑前跑後一致（SOURCE_STABLE）。
- **執行。** 20 個 suite 同時以 `/srv/p3/run.sh <dir> <file>` 跑，raw log 在 `raw/c1-intermediate-matrix/`。0 skip。
- **結果：**
  - adapter 25、backup_streaming 2、capture 33、ci 112、ff_canonical 3、git_ff 9、git_undo 3、manager 55、marker_git 5、owned_lease 2、owner_observer 19、reload_backend 17、restore_canonical 22、systemd 33、trust 26 皆 OK；
  - **typed_restore_canonical 54 OK**（844.580s），為原 38、R3 v1 的 5、chain 的 11；
  - 環境失敗僅有 retire_activation、unit_load、unit_reference 的 NativePrivate 各 1（需真 root→owner＋user manager），以及 transaction `test_10` 缺 Node。

## 7. 08507c5 的 matrix（保留）與 Pi C1-1／Q2 修正

### 7.1 08507c5 bytes 的完整 matrix（原樣保留，不是最終）

- **source。** HEAD `08507c51770543cd631634bdfb972e76c8dc8a98`，production 為 adapter `8cd7f308…`、systemd `fe93e74f…`、capture `907a9d54…`、transaction `2f8e0840…`。跑前後 SOURCE_STABLE。raw log 在 `raw/matrix-08507c5/`。
- **結果：**
  - typed **Ran 72，FAILED (errors=5)**；
  - 其餘 suite 結果與 §6 相同；
  - 四個環境失敗不變。
- **5 個 ERROR：**
  - `TypedCanonicalRestoreTests` 的 `test_r3_resume_wrong_unit_refused_before_start`、`test_r3_resume_noop_swallowing_start_refused`、`test_r3_quiesce_wrong_source_refused_before_stop`、`test_r3_quiesce_extra_file_operation_refused_before_any_call`；
  - `ObserverChainTypedTests.test_r3_resume_wrong_unit_refused_before_start`。
- **原因。** 都是 `AttributeError: 'SyntheticVerifyBackend' object has no attribute 'recording-preflight'`，正是 Pi Q2：新 helper 與舊 `r3_apply` 同名，覆蓋了舊 helper，測試在 consumer 之前就失敗。

### 7.2 Pi C1-1／P1：sealed observer child 入口 schema 與 parent payload 不一致

- **缺陷。** parent `observe_owner_units` 送五鍵 payload（多了 `absent`），但 sealed child 的 `_main` observer 分支仍只准四鍵，所有真呼叫都會在 `_observer_child` 之前 `BAD_INPUT`。
- **為何先前沒抓到。** 先前的 C1 綠燈（owner_observer 直接呼叫、capture 注入、`ObserverChainCapture` 同程序 closure）都繞過了真 dispatch。
- **修正**（`native_systemd.py::_main` 的 observer 分支）：
  - 鍵集合改為恰好 `{owner, home, names, absent, timeout}`；
  - 在 names 驗證之後，以同一個 `_absent_allowance(p["absent"], p["names"])` 驗 allowance；
  - 其他 account/home／timeout／source SHA／pid/ticks／demotion／parent proof gate 不變；
  - 不容許任意額外鍵。
- **SHA。** `native_systemd.py` `fe93e74f…` → `b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5`。
- **新 dispatch regression**（`test_native_owner_observer.py`，SYNTHETIC bus）：
  - **跑法。** in-process 執行真 `_main`：
    1. memfd 放真 source，argv 為 `/proc/self/fd/N --sealed-observer-child <sha>`，`_main` 照常 pread 並核 SHA；
    2. stdin 送 payload；
    3. `_main` 的 schema gate；
    4. `_observer_child` 的 uid/gid／groups／environment 檢查（環境為 owner 的固定 env）；
    5. 輸出交 parent `_validate_observer_proof`，帶真 pid／startTicks。

    只有 `_ObserverBus` 被換成 synthetic bus。不 spawn，不連 user bus。它不是真 `observe_owner_units`；真入口由 root 在核定環境跑。
  - `test_c1_sealed_dispatch_reaches_observer_with_empty_or_approved_allowance`：`{}` 與合法 `{N:path}` 兩種都 exit 0，到達 observer（bus 建立 1 次）；後者得 witness 與 `_MISSING_TIMER`；mutation calls 為 `[]`。
  - `test_c1_sealed_dispatch_refuses_malformed_payload_before_any_bus`：下列各情況都得到 exit 70＋錯誤碼，bus 建立 0 次：
    - legacy 四鍵 → `BAD_INPUT`；
    - 多一鍵 → `BAD_INPUT`；
    - malformed allowance → `SYSTEMD_OBSERVER_INVALID`；
    - allowance 不在 names 內 → `SYSTEMD_OBSERVER_INVALID`。
- **RED（fe93）／GREEN（b05e）。** raw log 在 `raw/c1-fix/`。
  - RED（`dispatch-red-systemd-fe93.log`）：Ran 21，FAILED (failures=3, errors=1)。
    - 合法 payload 得 exit 70，bus 0 次，即 `BAD_INPUT`；
    - legacy 四鍵過了 gate，卻在 `_observer_child` `KeyError: 'absent'`；
    - 兩個 allowance 例得到 `BAD_INPUT`，而不是 allowance 驗證。
  - GREEN（`dispatch-green-systemd-b05e.log`）：`Ran 21 … OK`，`SYNTHETIC_BUS_ONLY tests=21 failures=0 errors=0 skipped=0`。

### 7.3 Pi Q2／P2：`r3_apply` 同名覆蓋

- **修正。** 恢復舊 `r3_apply(lane, active, mutate)`；新 generic seam helper 改名為 `r3_apply_backend`，只更新新增 scope／before-image／enable 案的三個呼叫點。沒有刪任何測試。
- **選測**（`raw/c1-fix/q2-typed.log`）：`/srv/p3/one2.py … TypedCanonicalRestoreTests` 跑以下 7 例，全部 ok，`Ran 7 … OK`，exit 0：
  - `test_r3_resume_wrong_unit_refused_before_start`
  - `test_r3_resume_noop_swallowing_start_refused`
  - `test_r3_quiesce_wrong_source_refused_before_stop`
  - `test_r3_quiesce_extra_file_operation_refused_before_any_call`
  - `test_r3_apply_scope_missing_unit_properties_refused_before_job`
  - `test_r3_true_enable_text_refused_before_file_change`
  - `test_r3_apply_wrong_sealed_before_image_refused_before_job`
- **chain 繼承例**（`q2-chain.log`）：`ObserverChainTypedTests test_r3_resume_wrong_unit_refused_before_start`，Ran 1，OK，exit 0。
- **同 source 的其他 suite：** capture 33、systemd 33、manager 55，全部 OK。

## 8. 最終整合 matrix（4c2679b，凍結 source）

### 8.1 Source 與執行

- **HEAD** `4c2679bf4c293beb28d955190b6c3f3f8bd0e48d`，tree `c1533ae0ce9924663040dd922b9b3bfcf1ddb7e4`。
- **source6：**
  - adapter `8cd7f308eabb3c90ee7f0e45ea223ed5afebced700ec17ffc5f394bc3176386c`
  - transaction `2f8e0840cbf76ab83572e64ac9582af488acb8a16db7552e1f4c22e01cd3592e`
  - systemd `b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5`
  - capture `907a9d540575e16c2a0d7eaced62087233380392d0e094f75e1fdb36ad200e65`
  - entry `0ac17a54…`（未改）
  - trust `2bf1dedf…`（未改）

  全部 native 與 test 檔的 SHA 見 `raw/matrix-4c2679b/source-and-test-sha256.txt`。
- **執行。** 20 個 suite 同時以 `/srv/p3/run.sh <dir> <file>` 跑，即 owner uid1001／gid1002、`--clear-groups`、`env -i`、`python3 -I -B`。跑前後 SOURCE_STABLE。raw log 在 `raw/matrix-4c2679b/`，總表為 `summary.txt`。所有 suite 都是 0 skip。

### 8.2 結果

| suite | exit | ran | 結果 |
|---|---|---|---|
| adapter | 0 | 25 | OK |
| backup_streaming | 1 | 2 | **1 ERROR `LEASE_KERNEL_LOCK_IDENTITY`**（見 §8.3） |
| capture | 0 | 33 | OK |
| ci | 0 | 112 | OK |
| ff_canonical | 0 | 3 | OK |
| git_ff | 0 | 9 | OK |
| git_undo | 0 | 3 | OK |
| manager | 0 | 55 | OK |
| marker_git | 0 | 5 | OK |
| owned_lease | 0 | 2 | OK |
| owner_observer | 0 | 21 | OK |
| reload_backend | 0 | 17 | OK |
| restore_canonical | 0 | 22 | OK |
| systemd | 0 | 33 | OK |
| trust | 0 | 26 | OK |
| **typed_restore_canonical** | 0 | **72** | **OK**（1104.674s） |
| retire_activation | 1 | 14 | NativePrivate 1 FAIL（環境：需真 root→owner＋user manager） |
| transaction | 1 | 31 | `test_10` 缺 Node（環境） |
| unit_load | 1 | 11 | NativePrivate 1 FAIL（環境） |
| unit_reference | 1 | 18 | NativePrivate 1 FAIL（環境） |

### 8.3 backup_streaming 的 `LEASE_KERNEL_LOCK_IDENTITY`（既有 production 行為，fail-closed）

此錯誤只在 20 個 suite 並行時出現。之前三次並行 matrix 都 OK。

**證據**（raw 在 `raw/lock-race/`）：
- **單獨重跑同一 source：** 3/3 OK（`alone-run1..3.log`）。
- **另以 `churn.py` 製造負載：** 12 個程序持有並反覆 flock，使 `/proc/locks` 由 49 B 增至約 37 KB。再跑 6 次，**1/6 重現**同一 `LEASE_KERNEL_LOCK_IDENTITY`（`churn-run1..6.log`）。

**判斷（推論，未對 kernel 做進一步驗證）。**
- `native_transaction.py::_OwnedLease._kernel_lock` 以 `Path('/proc/locks').read_text()` 讀取，然後要求本 pid＋inode 的列恰好 1 列。
- `/proc/locks` 是 seq_file。檔案超過一次讀取的 chunk 時，會分多次 `read()`；其他程序在兩次讀取之間增刪 lock，可能讓本程序那一列被跳過或重複，結果就是拒絕。
- 這段程式不在本分支任何差分內：transaction 自 base 起即為 `2f8e0840…`。它的行為是拒絕（HELD），不會放行，所以不是安全缺口。但在多程序 lock 頻繁的主機上會造成可用性上的誤拒。
- 依指示 source6 本步凍結，我**沒有修改**。建議另開小工單：以單一 syscall 讀足 `/proc/locks`，或同一快照重讀兩次一致才採用。要不要修、怎麼修，由 root／owner 決定。

**本矩陣不宣稱：** native C1 正例、PROPS12、loaded Environment、approved baseline、GC foreign ABA、M2、CI、deploy、repin。`nativeAllowed`／formal 仍為 false。

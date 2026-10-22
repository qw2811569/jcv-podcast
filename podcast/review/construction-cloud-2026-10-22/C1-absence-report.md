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

## 5. 下一步（同分支，未完成前不宣稱完成）

- **consumer 測試。** typed fixture 的 unit 觀察改走真鏈：synthetic owner bus → `_canonical_observation` → `_validate_observer_proof` → `_RealReader._units(catalog, phase, baseline)` → Capture／phase → root Boundary。要證：
  - file-only after-Boundary 正常通過後才有單一 Ref；
  - wrong unit／missing witness／foreign drift／unexpected known fragment 不會放行；
  - loaded typed row 原樣；
  - held stub 與 cached FragmentPath／ABSENT／GC 路徑維持。
- **RED。** 同鏈在 C1 之前的 source 上，於 N 的 after-file Boundary 以 `UNIT_NOT_LOADED` 停住。
- **保留驗證：** B1/B2／R3 授權與期限反例、fresh/same restore、inode／activation／zero-I/O。
- **最後**做一次完整整合 matrix。

## 6. 結果

（consumer 測試與最終整合 matrix 完成後補上。）

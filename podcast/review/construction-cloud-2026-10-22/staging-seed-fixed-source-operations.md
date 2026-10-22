# Staging seed：固定來源下的 consumer 追蹤（只做操作準備）

## 前提

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。本文只做操作準備，**不是** native、release 或任何批准。
- **來源固定：** `git archive e35de7d6c688a95e5a614f61f996de4351c81c03`，tree `8eafbc1653dcaf44d37eb096f9fc6fb57409367f`。已用 `git rev-parse e35de7d^{tree}` 核實。
- **六個 native 檔：** adapter `ce844b95`、capture `f6916b61`、entry `001ab927`、systemd `20e345f3`、transaction `9c4e919e`、trust `a8ab7605`。
- **SOURCE28 原件：** `source/friday-r13-operator/friday_operator.py`、`source/friday-r14-collector/native_collector.py`。
- **方法：** 只做靜態追蹤。沒有碰 VM、CI 或 metadata，沒有安裝任何東西，也沒有改 code、test 或 pin。
- **承接：** `1219e70` 的 operator-sequence 修訂（N 的各階段狀態、REPL 的 module map）。
- **兩種 artifact 不可混稱：**
  - **36 檔 immutable artifact：** bootstrap 的 `artifactRoot`，由 entry 的 `verified_modules` 讀取。
  - **6645 檔完整來源 archive：** release `source.artifactRef`，見 Q4。
- **值的狀態：**
  - uid／gid 1001:1002 與 staging ID `3948745368206475401` 只是 07:29 的歷史快照，Root 窗口會重新讀取，不代表現況；
  - `<…>` 一律是**未觀察**的值；
  - 「0fc」只是 Root 提供的前綴，完整 SHA 未觀察，本地物件也找不到。

## Q1：OLD10 timer 需要什麼狀態？OLD10 沒載入時 baseline 能否 complete？

### Consumer 鏈

1. **讀取方式**（`native_capture.py:629-680`、`native_systemd.py:2365-2435`）：observer 只呼叫 ListUnits、ListUnitFiles、GetUnit 與 Properties.Get，**從不 LoadUnit**。
2. **某個非 template 名稱 GetUnit 回 NoSuchUnit 時：**
   - 磁碟上**有** fragment：整個讀取拒為 `UNIT_NOT_LOADED`。唯一例外是 phase 中的 N absence allowance（`native_capture.py:608-627`），baseline 不適用。
   - 磁碟上**沒有** fragment：得到 missing row（`LoadState=not-found`），這個 timer 不會進入 `snapshot.timers`。
3. **LoadState 只接受 `loaded` 或 `not-found`**，其他值拒為 `UNIT_LOAD_UNSUPPORTED`。只有 `loaded` 的 unit 才讀它的 Environment pins。
4. **`validate_plan`**（`native_adapter.py:248-258`）要求：
   - `set(timers)` 必須是 OLD_LANES（10 個）或 LANES（11 個）；
   - `set(services)` 等於 LANES；
   - `pins.loaded` 必須有全部 11 個 `jcv-podcast@<lane>.service`，而且每一個都等於 `{manifest: s.source.manifest, config: s.config}`；
   - `_idle`（`friday_operator.py:260-264`）要求每個 service 都是 `active=False`、`pid=0`，writers 為空。

### 結論

| 對象 | 要求 |
|---|---|
| OLD10 的 timer | 每個都必須 **`LoadState=loaded`**。`enabled`／`active` 可以是任何 bool，`lastTrigger` 照讀。**不要求 active。** |
| N timer | baseline 時磁碟與 manager 都**不存在**，所以 `timers` 就是 OLD10 的集合，`closed_apply_table` 會走「建立新 unit」的路徑（`native_adapter.py:97`）。 |
| 11 個 instance service | 都必須是 loaded，並帶有**現況**的 manifest／config pins。deadline service 由 F5 的 Ref 保持 loaded，其他 10 個需要在 manager 中已存在（timer 載入時是否把它對應的 service 一起載入，屬於 systemd 的行為，必須實際觀察，不能假設）。 |
| 其他名稱 | `jcv-podcast-lane-health.{service,timer}`，以及 ListUnitFiles 中任何 `jcv-podcast*` 非 template 的 fragment，同樣適用「有檔就必須 loaded」。 |

- **OLD10 沒載入時，baseline 不可能 complete。**
  - 有檔但沒載入：讀取直接被拒（`UNIT_NOT_LOADED`）。
  - 沒有檔：`BASELINE_LANE_SCOPE` 不符，加上 `allLoadedPins=False`，結果是 GAPPED（`native_capture.py:848-850`、`:1002`）。

### 「future 2099 active seed」

- consumer **不要求** active。native 路徑中也沒有任何動作會為 OLD10 執行 LoadUnit；唯一的 LoadUnit 是 N 的 `unit-reference-acquire`。
- 若 Root 為了讓 OLD10 處於 loaded 但不會觸發的狀態而先改 host（例如改寫、啟用 timer 檔），那是 native 之外的**前置 host 變更**：
  - 它會成為 baseline 的一部分，capture 只把 OLD timer 的 bytes 記入 `snapshot.units`，不會解析內容；
  - INSTALL_UNITS 中已存在的兩個（biaotai-preview、postclose）會在 apply 時被 `unitRefs` 的 bytes 覆蓋，restore 時回到 baseline，也就是 seed 之後的 bytes；
  - native restore 只會回到 baseline，**不會**回到 seed 之前的狀態。
- 所以必須另行保存並記錄：seed 之前每個檔的 bytes／sha、enabled／active／lastTrigger，以及 Root 自己撤銷 seed 的步驟與讀回。
- 另一個會影響時序的事實：apply 結束時 `_final` 要求 OLD 的 timer 狀態（含 `lastTrigger`）**等於** before（`native_adapter.py:591-595`）。若 OLD timer 在窗口內觸發，service 會變成 active，`lastTrigger` 也會改變，結果是 `WAIT_FOR_NATURAL_IDLE` 或 `FINAL_TIMER_STATE_INVALID`。
- 依約不做：不預裝 N，不讓私有 timer 指向真 service，不偽造 LoadState 或 getter。

## Q2：`release.unitRefs` 是否必須等於 `source.rows` 中對應的 deploy 檔？

- **現有 consumer 沒有這條等式。** 所有綁定如下：

| 位置 | 檢查 |
|---|---|
| `native_trust.py:1286-1293` | `set(unitRefs)` 等於 UNITS 三個；每個 Ref 在 vault 中的 bytes 經 sha 後等於 `plan.unit_shas[name]` |
| `native_trust.py:431` | `plan.unit_shas` 涵蓋三個 UNITS，值為 64 位 hex |
| `native_adapter.py:222` | `unit_shas` 等於 `{k: unitRefs[k].sha256}` |
| `native_transaction.py:1874-1898` | 寫入時重讀 Ref，`bytes ≤ 65536` 且 sha 吻合；N 尚不存在時，before 必須是 `_MISSING_TIMER`，而且 `[Timer]` 非空、`[Install]` 恰為 `WantedBy=timers.target`（`_unit_sections`，`native_systemd.py:235-251`；這個 parser 只限制 section 名稱，不限制 key） |
| `native_adapter.py:587-589` | apply 後安裝的檔 sha 等於 `plan.unit_shas` |

- **結果：** 這三個 unit 的 bytes 可以不同於 e35 中 `deploy/systemd-user*/…timer` 的 bytes，code 不會拒絕。
- **未來 2099 這類 data plan 是否合法，code 不裁決。** 它是否可接受，屬於 operator-release review 的範圍：unit bytes 經 `unit_shas` 進入 `planDigest`，再由兩方 review 綁定。本文**不推定**它在已接受設計內。
- **限制：** `deadline_enabled` 與 `deadline_active` 必須都是 true（`native_adapter.py:207-208`），所以 apply 成功後，N 會以那份 bytes 處於 active。

## Q3：current HEAD = 0fc（default），target = e35（其後代）時，如何區分？

- **這個 before／target 的形狀正是 code 要求的。** `validate_plan` 要求 `s.repo.targetIsDescendant is True` 且 `s.repo.head != plan.target`（`native_adapter.py:236-237`），所以 source 不會讓這種組合無法成立。

| 一側 | 欄位 | 必須等於 | 來源 |
|---|---|---|---|
| before（baseline） | `s.repo.head` | `<0fc 完整 SHA，未觀察>`，worktree 乾淨 | capture |
| before | `s.source.manifest` | sha256(0fc 中 `deploy/vm-runtime-manifest.json`) | `_candidate_source` |
| before | `s.source` 的三個 bool | 全為 true（0fc 宣告的 pin 檔與 live 一致） | `native_adapter.py:255-256` |
| before | `s.pins.disk` | `{manifest: s.source.manifest, config: sha256(現況 configPath)}` | `:252` |
| before | `s.pins.loaded[lane]`（11 個） | 同上 | `:253` |
| target | `plan.target` = `source.head` | `e35de7d6…` | `:217` |
| target | `source.tree` | `8eafbc16…`，且 owner repo 本地已有 e35 物件（`rev-parse` 與 `ls-tree` 都在本地，`native_trust.py:669-676`；不允許 fetch 代替） | trust |
| target | `manifestRef` | 等於 `rows["deploy/vm-runtime-manifest.json"]` 的 bytes／sha，也就是 **e35 的 manifest** | `native_trust.py:537-542` |
| apply 後 | `s.pins.disk` 與 `s.pins.loaded`（11 個） | `{manifest: manifestRef.sha256, config: targetConfigRef.sha256}` | `native_adapter.py:578-583` |

- **pin 檔的轉換：** `pins` 動作（`native_transaction.py:830-836`）用 `replace_pins` 把磁碟上的 before pins 換成 target pins。**沒有** pinRef。
- **first-baseline-input** 應填 `{"head":"e35de7d6…","tree":"8eafbc16…"}`。前提是 owner repo 已有 e35 的物件，而 HEAD 仍停在 0fc。
- **窗口內必須 fresh 觀察的值：**
  - `<0fc 完整 SHA>`、0fc manifest sha、`<configPath sha>`；
  - 11 個 loaded service 的 Environment 中 `PODCAST_VM_MANIFEST_SHA256`／`PODCAST_VM_CONFIG_SHA256`。

  只要有一個不等於 before 那一列，就拒為 `BASELINE_PINS_INVALID`，baseline 也會是 GAPPED。

## Q4：`source` 各欄與 plan／pins 的對應（手動組裝骨架）

| `source` 欄位 | 內容 | consumer 檢查 | 與 plan／pin 的關係 |
|---|---|---|---|
| `head` | `e35de7d6c688a95e5a614f61f996de4351c81c03` | SHA40；本地 `rev-parse` | 等於 `plan.target` |
| `tree` | `8eafbc1653dcaf44d37eb096f9fc6fb57409367f` | 等於 `head^{tree}` | — |
| `rows` | e35 完整 6645 列 `{path,bytes,sha256,mode,type,blob}` | 等於本地 `ls-tree -r` 的完整集合（`GIT_FULL_TREE_MISMATCH`） | — |
| `exports` | `len(rows)`，也就是 6645 | `SOURCE_COUNTS` | — |
| `artifactRef` | vault 內 e35 的 `git archive` **tar.gz** 檔的 `{path,bytes,sha256}` | 成員集合恰為 `rows`，每個成員的 bytes／sha／blob／mode 都吻合（`native_trust.py:472-530`） | `plan.package_sha` = `artifactRef.sha256`（`native_adapter.py:218`） |
| `nativeRows` | `rows` 的子集合：6 個 native 檔加 SOURCE28 的 28 個原件 | 每列都等於 `rows`；28 個原件比對 SOURCE.json | `plan.operator_sha` 必須是其中某個 `…native_adapter.py` 的 sha256（`:223-224`），即 `ce844b95…` |
| `manifestRef` | vault 內 e35 `deploy/vm-runtime-manifest.json` 的 Ref | 等於 rows 中該列；檔中 `files` 的每列都存在於 rows 且 sha 相同 | 成為 apply 後 loaded／disk 的 `manifest` pin |
| `pins` | `len(manifest.files)` | 必須等於 manifest 實際列數，且 > 0 | — |
| `sourceManifestRef` | vault 內 SOURCE28 `SOURCE.json` 的 Ref | sha 為 `6e78ef80…`；`nativeAllowed`／`formal` 皆為 false；28 列 | — |

Release 中與 plan 直接相關的其他欄位：`targetConfigRef.sha256` 等於 `plan.target_config`，也就是 apply 後的 `config` pin。

```json
{"source":{"head":"e35de7d6c688a95e5a614f61f996de4351c81c03","tree":"8eafbc1653dcaf44d37eb096f9fc6fb57409367f",
  "artifactRef":{"path":"<VAULT>/<未觀察>.tar.gz","bytes":"<未觀察>","sha256":"<未觀察>"},
  "manifestRef":{"path":"<VAULT>/<未觀察>","bytes":"<e35 manifest bytes>","sha256":"<e35 manifest sha>"},
  "pins":"<len(manifest.files)>","exports":6645,"rows":["<6645 列>"],"nativeRows":["<34 列，取自 rows>"],
  "sourceManifestRef":{"path":"<VAULT>/<未觀察>","bytes":"<未觀察>","sha256":"6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae"}},
 "plan":{"target":"e35de7d6…","package_sha":"=artifactRef.sha256","operator_sha":"ce844b95c67a3dd2840115038edfd137d35847930c52b43393dee63c370374e6",
  "target_config":"=targetConfigRef.sha256","unit_shas":{"<3 UNITS>":"=unitRefs[*].sha256"},
  "before":"=baseline.snapshot（完整）","deadline_enabled":true,"deadline_active":true}}
```

## 操作待辦（沿用 G1–G7，不新增 gate）

1. 窗口開始時，fresh 讀取 OLD10 timer、11 個 service，以及 lane-health 的 LoadState／Environment，和 0fc 的 manifest 與 config sha。任何一項不符，就停在 GAPPED，不補造。
2. 若決定做 seed：先保存 seed 前每個 unit 的 bytes、enabled／active／lastTrigger，再列出撤銷步驟；native restore 不涵蓋 seed。
3. 確認 owner repo 本地已有 e35 物件、HEAD 仍是 0fc、worktree 乾淨。
4. N 與 INSTALL_UNITS 的 bytes 是否採用非 repo 的版本，交由 operator-release review 決定，本文不推定。

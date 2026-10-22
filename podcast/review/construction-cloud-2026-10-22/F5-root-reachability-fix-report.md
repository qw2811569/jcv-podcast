# F5 corrected checkpoint：修正 Root 三個同點反例

- **依據**：Root 的 `F5-root-reachability-probe.py`／`F5-root-reachability-before.json`，針對 `5e0b93f`。
- **範圍**：第一次 F5 source 修正，只有三個窄修與必要測試，沒有其他改動。
- **沒做的事**：沒跑最終 matrix；沒動 VM、CI、部署、pins 或 manifest；沒合併 root 的 runtime manifest 或 pins；SOURCE28 沒變；deploy 模板和 manifest 的 bytes 都沒改。
- **所有原負例都保留**。

## 1. 三項修正

### R-1：既有模板會被拒

真正模板 `deploy/systemd-user-formal/jcv-podcast@.service`（`569195b4…`）在 Description、ExecStartPre、ExecStart、ExecStopPost、StandardOutput、StandardError 都有 `%i`，另有 `CPUQuota=100%`。舊版 `_prep_expected` 遇到任何 `%` 都拒絕。

修正後採**封閉**的 v1 規則：

- `%` 只能以 `%i`（instance）出現，而且只限 `_PREP_SPECIFIER_KEYS` 這六個 directive，也就是模板實際用到的那些。這六個 directive 裡，其他 specifier（`%n`／`%I`／`%h`…）、`%%`、結尾單獨的 `%` 都拒絕。
- `CPUQuota` 的 `%` 是字面百分比，systemd 不會把它當 specifier 展開，所以只接受 `^[1-9][0-9]{0,4}%$`。`%i`、`100%%`、`100%i` 都拒絕。
- 其他所有 directive 出現 `%` 一律拒絕，Environment 也照舊拒絕。
- Environment 的 reset、quote、duplicate、extra、EnvironmentFile、dependency 與未知 directive 照舊拒絕。

模板沒有改，也沒有改用假的 `/usr/bin/true` 模板；只是讓 parser 接受這份真模板。

### R-2：真 manifest 過大會被拒

真 `deploy/vm-runtime-manifest.json` 是 80,123 bytes（`bc3c01cc…`），超過舊的 `_prep_read` 固定上限 65,536。

修正後上限依檔案類別而定：

- template 與 pin：維持 unit-file 上限 65,536（與 `_manager_inventory` 一致）。
- config 與 manifest：改用同一個 closure 的 trust `MAX_DOCUMENT`（64 MiB），也就是 root custody 文件讀取既有的上限。上限值存在 held item 裡，持有期 pread 時用 `limit+1` 檢查。

strict regular、no-follow、原 FD、size、hash、witness 的檢查與超界拒絕都照舊。manifest、SOURCE28 與 coverage 都沒有縮減。

### R-3：index advance 沒實作 C2 的 descriptor 與 baseline 限制

修正後，新的 release descriptor 必須同時符合：

- `set(body) == trust.RELEASE_KEYS`（同一個 closure），而且 schema、id、scope 都相符。
- `baselineRef` 是原本的三欄 `REF_KEYS`，並依序通過：
  - `_validate_ref`：必須在 vault 內，且第一段不是 `staging-service-prep`；
  - 不在 `candidates/` 或 `staging-service-prep/` 內；
  - `trust._read_regular(expected=baselineRef)`：root custody，bytes 與 sha 相符。

不驗 plan、CI、reviews、時間窗口，也不產生 Permit；正常 gate 會獨立全驗。沒有新增 reader、driver 或 gate 例外。last-durable accepted 比較基準和 acquisition 的永久封存都維持不變。

## 2. 測試（nonzero owner 1001/1002、`--clear-groups`、`env -i`、`-I -B`）

**Pure 新增** `test_existing_repo_template_parses_and_specifiers_stay_closed`：

- 正例：直接讀 repo 的真模板。expected Environment 是模板四項加兩個 pin。
- 16 個負例：
  - `%n`、`%I`、`%h`、`%%`、結尾單獨的 `%`；
  - WorkingDirectory 與 UMask 出現 `%i`，Environment 出現 `%i`；
  - CPUQuota 寫成 `%i`、`100%%`、`100%i`；
  - EnvironmentFile、reset、duplicate、dependency、未知 directive（`Restart`）。

**Custody 新增**：

- `test_real_repo_template_and_runtime_manifest_bytes_prepare`：用真模板和真 manifest（>64 KiB）跑完整 custody 鏈，prepare → HELD → close 得到 RELEASED。紀錄中的 manifest row bytes 是 80,123。
- `test_manifest_bound_truncation_and_drift_refuse`：
  - 把 bound 調到低於真實大小（SYNTHETIC bound），結果 `PREP_FILES_UNSUPPORTED`，child 沒有 spawn。
  - 持有期間 truncate 或內容漂移時，check 和 close 都回 `SYSTEMD_FILES_CHANGED`，Unref 為 0，狀態仍是 HELD。

**持有期 policy 測試擴充**：descriptor 改為結構完整的 `RELEASE_KEYS`，正例的 baseline 有真實 bytes 與 sha。新增負例：

| 情況 | 結果 |
|---|---|
| `NOBASE`（沒有 baselineRef） | `PREP_POLICY_DRIFT` |
| `CANDIDATEBASE`（`candidates/unapproved.json`） | `PREP_POLICY_DRIFT` |
| 少一個 key、多一個 key | `PREP_POLICY_DRIFT` |
| 錯誤的 id | `PREP_POLICY_DRIFT` |
| baselineRef 格式錯誤（兩欄、或非 dict） | `PREP_POLICY_DRIFT` |
| baseline 在 vault 外 | `REF_OUTSIDE_VAULT` |
| baseline bytes 或 sha 漂移 | `REF_DRIFT` |
| baseline 在 prep namespace | `REF_PREP_NAMESPACE` |
| baseline 在 candidates | `PREP_POLICY_DRIFT` |

**結果**（log 在 `raw/f5-root-reachability-fix/`）：

| 測試 | exit | 結果 |
|---|---|---|
| `test_native_unit_reference.py` | 1 | 49 ran：47 OK，2 FAIL，0 skip |
| `test_native_trust.py` | 0 | 43 OK |
| `test_native_capture.py` | 0 | 56 OK，0 skip |
| `test_native_systemd.py` | 0 | 33 OK |
| `test_native_ci.py` | 0 | 112 OK |
| `test_native_owner_observer.py` | 0 | 21 OK |
| `test_native_adapter.py` | 0 | 32 OK |

unit_reference 的 49 個由以下組成：PureTests 17、NativePrivateTests 1、StagingServicePrepPureTests 17、StagingServicePrepCustodyTests 13、StagingServicePrepNativeTests 1。

2 個 FAIL 與先前相同：
- `NativePrivateTests`：容器環境失敗，`1001 != 0`。
- `StagingServicePrepNativeTests`：設計上的 staging-only fail closed。

**Mutation**（`mutation.log`、`mutate.py`）：

- 共 23 種，全數被抓到：原有 18 種，加上新的 `descriptor-shape-unchecked`、`baseline-custody-unread`、`specifier-any-in-known-keys`、`specifier-all-refused`、`manifest-unit-bound`。
- harness 已修正：scratch copy 現在把 `scripts/friday-operator/` 與 `deploy/` 放成和 repo 相同的結構，因此這次未突變的基線是乾淨的（prep pure 17 OK、custody 13 OK、capture 56 OK）。
- 唯一例外是 `test_native_trust.py` 在 copy 外的 20 個 error，那是 copy 不在 git checkout 內造成的固定噪音；`trust-no-prep-ns` 在這之上多出 3 個 failure。

## 3. Exact bytes

| 檔案 | SHA256 |
|---|---|
| `native_systemd.py` | `18051f84831ca973acd39d5fb4825d693c93fc19f878ec3a8325d1dbd569ccd8` |
| `test_native_unit_reference.py` | `7b34f23febd45e2232467bca641c3e43ceeba3981d80c545e5ac8b191ecd23f9` |
| `native_trust.py` | `272a6975…`（不變） |
| `test_native_trust.py` | `f17e1d20…`（不變） |
| `native_capture.py` | `f6916b61…`（F6，不變） |
| `test_native_capture.py` | `8cdb43de…`（F6，不變） |

entry、adapter、transaction 與 collector 的 bytes 都不變。

| Diff | SHA256 | 行數 |
|---|---|---|
| `f5-corrected-vs-5e0b93f.patch`（Root 審的那個 checkpoint 到現在的 F5 四檔差分） | `95ecdeea96f34790527f36faea15e962d1a9d6815e8121a382a5ef188d5c667f` | 490 |
| `f5-reachability-incremental-vs-b4c8b9f.patch`（只含本次三修） | `ebfaccf1694d019b3079642c2d760ad719fa6404fdd69686624c7de3b8f472dc` | 211 |
| `f5-f6-exact-diff-vs-3daa37a.patch`（F5+F6 全部 source/tests） | `6d9581897b69b301fdaf4e1be4f3ba5baca125d4808e9feee8bcebd95187e252` | 2221 |

## 4. 交 Root

- 用同一支 probe 重跑三個原反例。依修正後的碼，預期結果是：
  - 真模板通過 parser；
  - 真 manifest 通過 hold；
  - `NOBASE` 與 `CANDIDATEBASE` 回 `PREP_POLICY_DRIFT`。
  - 這只是依碼推得的預期，本 worker 沒有跑 Root 的 probe。
- 審查通過後由 Root repin `native_systemd.py`、`native_trust.py`、`native_capture.py`，並在 MEMBERS 加入 F5 的 pure 與 custody 兩個類別。
- 計數更新：unit_reference 49；capture 56。
- 最後跑一次 final portable matrix。

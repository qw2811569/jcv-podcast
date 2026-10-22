# 3a2 原 G1/G2/G5/G6 資料組裝 recipe：input／output 表

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`（本 recipe 的 author／helper）。因為我是作者，之後 operator-release 的 fresh 獨立審查**不能**由我擔任。
- **source：** frozen `3a2a6d1c639bd6391ec899e252723ac186682dae`，tree `d7cf2a89b70c1419715e426f63f2346d97f3ada5`。我以 `git archive` 放在私有目錄閱讀，consumer 的 sha 列在 `raw/native-release-data-3a2/consumer-sha256-at-3a2.txt`，Native6 與基線一致（trust `a8ab7605`、adapter `ce844b95`、systemd `20e345f3`）。
- **交付物：** `native-release-data-3a2.recipe.py`，一段資料生產片段。
  - Root 的特權載入**只能**取自 Root-owned、不可寫、而且 sha256 已與交付值核對過的副本，再以 `runpy.run_path` 載入。
  - **不可**直接從可寫的 repo checkout 執行。
  - 它不是 CLI 或 dispatcher；不做 Permit、manager／unit 呼叫、apply 或 restore。
  - native 只取自呼叫者傳入的 `modules = entry['verified_modules']()`，其餘都是標準庫。
  - **沒有**修改任何 source、test、workflow 或 pin，也沒有跑 CI、長 suite 或操作 VM。
- **coverage 更正：** 以 Root 的更正為準，**14 個**。recipe 要求 `set(coverage) == guard.COVERAGE_KEYS == operator.COVERAGE`，而且每一個值都必須是 `True`。不寫死數量，也不增刪任何 key。五欄 Capture 原樣保留。
  - 出處：`capture_guard.py:16-20`、`:90-92`；`friday_operator.py:28-31`（Root 寫 :27，實際從 :28 起），`:242`。

## 1. 呼叫順序與 input（全部必填，都由呼叫者提供；缺少就拒絕）

| # | 函式（recipe） | 呼叫者必須提供 | 來源（由 Root 填） | 對應的 consumer 行號 |
|---|---|---|---|---|
| 0 | `context(modules)` | `modules`（root-installed entry 的 `verified_modules()`），以 root 執行 | entry `:154-203` | `_contracts` adapter `:715-718`；`_host_document` trust `:235-293` |
| G1 | `approve_baseline` | `candidate_id`、`sidecar_sha256`（取自候選 inspect 的輸出）、**`approved_capture_sha256`（Root 明示核准的值）**、`approved_baseline_path`（vault 內，不在 candidates／prep 下，父目錄由 Root 預先建立） | 候選 inspect 的原始 stdout，以及 Root 的核准紀錄 | capture `:1072-1130`、`:1002-1004`；guard `_validate` `:71-125`、`_semantic` `:128-135`；trust `:1266-1274` |
| G2s | `build_source` | `artifact_ref`、`manifest_ref`、`source_manifest_ref`（vault Ref，路徑由 Root 提供，不猜 vaultRoot） | Root 的 vault 原件 | `_verify_artifact` `:472-530`；`_verify_source` `:687-745`（含 owner repo 的 full tree 比對） |
| G2p | `build_plan` | `reviewed_plan_path`、`target_config_ref`、`unit_refs`（3 個 timer）、`changed_paths`、`backup_upper_bytes`、`lease_token`；後三項**各需附 `*_source` 說明** | Root 的 staging 觀測值；lease_token 是 Root 自己的 nonce | `_plan_data` `:417-436`；`validate_plan` adapter `:199-262`；lease nonce transaction `:543`、`:662` |
| G2e | `write_envelope` | `release_id`（SAFE_ID，而且尚未存在）、`envelope_path` | Root | entry `main` `:235-238`；`_plan_envelope` `:439-453` |
| G5a | `build_subject` | `round_id` 與其來源；**`ci`（原 CI_KEYS 的 exact dict，全部是真原件 Ref）與 `ci_source`**；`subject_path`。CI 必須先到終態，才能建 subject | Root 收集的 CI 原件（run／job API、checkout、tree、log、workflow） | `_verify_reviews` `:1026-1033`；每個 Ref 都經 `_verify_ci` `:916-1015` 逐檔讀驗，再把 ci 原樣複製進 subject |
| G5b | `codex_argv`／`cloud_brief` | 只產生 argv 與 brief 文字；由 Root 經**既有** launcher 或官方 `--cloud` 路徑執行 | — | trust `:1076-1087`、`:1180-1191` |
| G5c | `build_report` ×2 | `raw_ref`（審查者實際輸出的原件）、`report_path` | Root 收集的 raw | `:1058-1062` |
| G5d | `build_codex_launcher` | `observed_argv`、`observed_exit`（必須為 0）與其 `observed_source` | Root 的 launcher 紀錄 | `:1076-1087` |
| G5e | `build_cloud_launcher` | `observed_argv`、`observed_exit` 與其來源，加上 `cloud_refs`（五份 root-custody 收據） | Root 的 Cloud 收據 | `:1098-1099`、`:1154-1237` |
| G5f | `build_reviews` | `reports`、`launchers`、`app_delta_refs`（明示的 list）、`aggregate_path` | 上一步的結果 | `_verify_reviews` `:1018-1091` |
| G5g | `build_descriptor` | `release_id`、`notBefore/AfterUtc`、`permitTtlSec`（1 到 3600）及其來源；**與 subject 內完全相同的 `ci` dict**（由 `subject_binding` 比對，不同就拒絕：`SUBJECT_CI_NOT_DESCRIPTOR_CI`）；`recovery_allowed`、`recovery_not_after_utc` 及其來源；`descriptor_path` | Root | RELEASE_KEYS `:30`；`_verify_ci` `:916`；`verify_release` `:1240-1305` |
| G5h | `data_only_unindexed_preflight` | `release_id`、`descriptor_ref`、`envelope_ref` | 上一步的結果 | 標為 **`DATA_ONLY_UNINDEXED_PREFLIGHT`** 的普通 dict 資料核對，細節見 §3a；回傳 `nativeAccepted: false` 與 `pendingOriginalEntry` |
| G6 | `append_host_index` | `expected_host_raw_sha256`（Root 自己讀到的舊 raw）、**held fixture** | Root | `_host_document`、`_policy` `:220`；F5 `_prep_policy_holding` systemd `:3863-3913` |
| F5 | 呼叫者自己執行 `fixture.check()`，再呼叫 `confirm_index_advance(result, release_id)` | — | — | systemd `:4245-4273`、`:4059-4065` |
| 後續 | 只用 `entry['main'](['inspect','--plan',P,'--plan-sha256',S,'--release',ID])`；apply 也只走原 `main` | — | — | entry `:216-246` |

## 2. Output

| 產物 | 內容 | 位置 |
|---|---|---|
| approved baseline | 候選 capture 的 **exact bytes**，0600 root，以 O_EXCL 建立，原件保留在 candidates/ | 呼叫者指定的 vault 路徑 → `baselineRef`，另有 `baselineSemanticSha256` |
| source | rows 7704 筆／841223243 B，nativeRows 34 筆（Native6 加 28 個 original），pins 等於 manifest 的 files 數，exports 7704 | 記憶體中的 dict，完整放進 descriptor |
| reviewedPlan | `canonical(plan 的 11 欄，不含 reviewed_plan_sha)` | `reviewedPlanRef`；它的 sha 就是 `plan.reviewed_plan_sha` |
| plan／envelope | 12 欄的 plan，`planDigest = guard._digest(plan)`；envelope 為 `{release, plan}` 的 canonical | `envelope_ref`（它的 sha 就是 `planFileSha256` 與 `--plan-sha256`） |
| subject | round、target、tree、planDigest、scope `operator-release`、origin `NATIVE`；所有 Ref；**ci 的 exact copy**；`sourceRowsSha256` 與 `nativeRowsSha256`；`hostConfigSha256`；格式指示（要求實際讀 CI 原件與 artifact）。**沒有 verdict** | `subjectRef` |
| report／launcher／aggregate | report 從 raw 最後一行 JSON **轉錄**；aggregate 只在兩份 report 都是 ACCEPT、runAllowed 為 true、scope 為 operator-release 時才寫，否則以 `REVIEWS_NOT_ACCEPTED` 停止 | vault Ref，組成 `reviews`（REVIEW_KEYS） |
| descriptor | RELEASE_KEYS 全集，scope `staging`，`hostConfigSha256 = policySha256` | `descriptor_ref` |
| host index | 只 append `releaseRefs[release_id]` | `/etc/jcv-podcast/friday-host.json`，回傳前後 raw 的 sha 與不變的 policySha |

**依賴方向（無環）：**
- reviewedPlan → plan → planDigest
- (envelope, 終態 ci) → subject → 兩份 raw review → report／launcher → aggregate
- (ci, reviews, envelope sha) → descriptor → index
- reviewedPlan 不含 plan 自身的 sha，也不含 planDigest。

## 3. 拒絕與保守規則

- 呼叫者沒給的值一律拒絕；recipe 不產生 token、round、時間窗、CI 或 ACK。
- `approved_capture_sha256` 必須等於候選 bytes 的 sha。此外要求：sidecar 為 UNREVIEWED、approved=false、COMPLETE；canonical bytes 相同；semantic 相同；`input.target` 是 3a2 的 head／tree。
- 所有 vault 寫入都是 O_EXCL，不覆寫、不 mkdir，寫完以 `_read_ref` 讀回。
- **index append 的保護：**
  - CAS 檢查舊 raw sha，release id 必須是新的，原 policy digest 不變，舊 entry 逐一保持相同。
  - 只能沿用舊檔**已經使用**的序列化格式（4 種候選）；對不上就回 `HOST_RAW_FORMAT_UNMAPPED`，不自行挑格式。
  - 寫入前重讀一次，確認沒有競爭；寫入後以 `_host_document` 讀回。
  - **一旦 append 就無法撤回**，所以必須先過資料預檢。

### 3a. 資料預檢（`DATA_ONLY_UNINDEXED_PREFLIGHT`）

- **不做的事：**
  - 不構造 `_Custodied`，也不替換 `_private`；
  - 不呼叫 `verify_release`、`load_host_config`、`host_session`、Gate、authorize 或 `derive_request`；
  - 沒有 Permit，也沒有 WAL。
- **用的檢查：** 只用原本就存在的純檢查：
  - descriptor 的 schema、日期與 TTL；
  - policy sha、envelope／planFileSha、planDigest、reviewedPlan；
  - baseline 的 Capture 驗證、semantic sha 與 `before` 綁定；
  - `_verify_source`、unit 與 config 的 sha；
  - `_verify_ci`、`_verify_reviews`、`subject_binding`、recovery；
  - `validate_plan`，對象是普通 dict。
- 結果**永遠不是 native 接受**。
- **只有原 entry 能驗、尚待驗的項目**（`PENDING_ORIGINAL_ENTRY`）：
  1. release id 是否在已安裝的 index 中（trust `:1243-1244`）；
  2. host raw／witness 重讀並綁定 custody receiver（`:1247-1249`）；
  3. `verify_release` 整體，包括共用的 observed 與凍結結果；
  4. derive_request、Gate、Permit、WAL，以及 host_session 的 live 讀取；
  5. inspect 當下的 live staging 狀態。
- 上述各項只能在真正 append 並完成 F5 check 之後，由 `entry['main'](['inspect',...])` 驗證。
- **source 的提供方式：** rows（7704 筆）與 nativeRows（34 筆）完全可以從 artifact 的 bytes 重新導出，所以 subject 只放 artifact Ref 與兩個 rows sha，descriptor 才放完整 rows。CI 部分只接受真原件 Ref，不接受任何 Root 摘要。

## 4. F5（不重開設計）

- **3600 秒窗口：** 只在 `prepare_staging_deadline_fixture` 凍結一次（systemd `:2615`、`:4426-4431`），不續期，也不換 holder。
- **300 秒門檻：** `require_window(fixture)` 只讀取凍結的 deadline 值，剩餘少於 300 秒就拒絕。
  - holder 保持 opaque：不呼叫任何方法，不續期，也不換 holder。
  - 持有 fixture、`check()` 與 `close()` 都由真實的 Root TTY 負責。
  - append 時會自動呼叫；開始 review 或 apply 之前，由 Root 自己呼叫。
- **append 之後、close 之前：** 呼叫者必須在 fixture **held** 狀態下呼叫 `fixture.check()`。
  - 這會經由 `_recheck(acquire=False)` 跑到 `_prep_policy_holding`，接受 append-only 的推進，並寫入 durable `INDEX_ADVANCE`（`:4059-4065`）。
  - 接著 `confirm_index_advance` 要求 `policyAdvance == [release_id]`。
  - `close()` 之後由 `_recheck_frozen` 嚴格凍結（`:4275-4297`），所以**不能在 close 開始後才 append**。
- **由呼叫者自行執行的副作用：** 兩次 review 的 launch、`fixture.check()`／`close()`，以及 `entry['main']` 的 inspect 和 apply。recipe 本身只寫 vault 檔與 host index。
- host policy、seed 與 11 個 loaded service 的條件，沿用既有的真實滿足狀態，recipe 不檢查也不改。

## 5. 靜態分析、實跑、待辦

- **靜態分析：**
  - consumer 行號如上。
  - 沒有找到 consumer 之間真正的矛盾。
  - `validate_plan` 對呼叫者的值有硬性要求：
    - baseline head ≠ target，而且 targetIsDescendant；
    - changed_paths 不可與 dirty 或 protected 重疊（`:240-244`）；
    - `freeBytes > RESERVE + backup_upper_bytes`（`:260`）；
    - `_idle`。
  - 這些都在資料預檢中以原函式判定；最終仍以原 entry 為準。
- **實跑（只在 Cloud，Python 3.13；SYNTHETIC）：**
  - `compile` 通過。
  - 沒有重跑 typed72 或其他長 suite。
  - `raw/native-release-data-3a2/synthetic_roundtrip.py` 以 3a2 的 operator、collector、guard 與 trust 純資料函式，驗證以下各項，全部 true：
    - coverage 三處集合相等（14）；
    - reviewedPlan 不含自身 sha；
    - `_plan_data` 與 envelope 的 roundtrip；
    - planDigest 等於 guard digest；
    - verdict 解析，以及 4 個負例（`VERDICT_MISSING`／`VERDICT_UNBOUND`）；
    - descriptor、Cloud launcher 與 reviews 的 key 集合分別等於 consumer 常數；
    - 4 種 host 格式的 policy 都穩定；
    - Cloud brief 包含 5 個綁定值。
    - **35c 修正的負例：** subject 的 ci 與 descriptor 的 ci 不同時，以 `SUBJECT_CI_NOT_DESCRIPTOR_CI` 拒絕（相同時通過）；
    - **35c 修正的負例：** 以 AST 掃描資料預檢路徑（`data_only_unindexed_preflight`，以及它呼叫的 recipe 內函式），沒有 `_Custodied`、`_private`、Permit、`host_session`、authorize、TrustedGate、`derive_request`、`verify_release`、`load_host_config` 或 execute；整份 recipe 也完全沒有 `_Custodied`。
  - 輸出在 `synthetic-roundtrip.out.json`。**這不是 native、CI 或 staging 的驗收。**
- **待辦（Root）：**
  - 其餘 3 個 CI job 跑到終態後的 `ci` dict；
  - 兩份真實 review；
  - 所有 vault 路徑、round、時間窗與 lease_token；
  - 實機的資料預檢、append、`fixture.check()` 與 `entry['main']` inspect。

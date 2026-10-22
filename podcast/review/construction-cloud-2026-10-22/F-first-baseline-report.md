# F1–F4：首次 baseline 候選採集＋真實 Claude Cloud 證據（Claude Cloud 實作）

## 狀態

- 依 Pi 設計 `design-review.md`（SHA256 `bc90980f7a42447ce072c97a998fba4d706bfa4eb76ce25e99866a8380f2e459`，root ACCEPT_DESIGN）實作。設計來源為 `origin/p3/b3-r2-completion-20261022` 的 `50404104060321f3e8d595eaeeceb9335da6b16c`，只 fetch 來讀，沒有 reset 或 merge 本分支。
- **分支** `claude/p3-r2-c1-absence-uz7ct5`：B4 `066f92a` 之後的實作 checkpoint 是 `446acef646f6ae94df8fc1aeb5a2bbcbf64fc684`（tree `0eff522a0e6813354c657c8b06d03c5771c4d308`）。本報告 commit 見 push 回報。
- **這不是** baseline 批准、release／plan 審批、whole B3／native、repin、CI、M2 或 deploy。
  - 候選永遠是 UNREVIEWED；`nativeAllowed`／formal 仍 false。
  - AllLoadedPins、PROPS12、staging 正例仍未觀察；沒有預先 Load／Ref，也沒有用 getter 補值。
  - 真正的 Cloud release 正例要等 root 有實際 release target／tree／CI／baseline／planDigest／輪次審查＋raw report＋完整 Git diff 與 custody 後才可能；本包不偽造。

## 1. 範圍與 SHA256

**Production**（只改設計列出的四檔）：

| 檔案 | before | after |
|---|---|---|
| `native_entry.py` | `0ac17a54…` | `cc5ba3c37d6508d425a4ac4263e8da842224d1493df3f7407145105e84d926c9` |
| `native_adapter.py` | `8cd7f308…` | `4c749c6548cacd7d68563aeb3f341a54a9edf0a49464c8eb2546f5ff4b2dc611` |
| `native_capture.py` | `907a9d54…` | `2492a4f14894e0c133e7b955589a353bb5e3d7c61188fa18a5ec8bb2e7c21912` |
| `native_trust.py` | `2bf1dedf…` | `4cb30a5d677853e386020b321b70d15e476469ee8c95b66772924d410897b818` |

- **未改：**
  - `native_systemd.py` `b05ef68c…`
  - `native_transaction.py` `9c4e919e…`（B4，與先前相同）
  - SOURCE28／`release_gate.py`、Capture／Permit／coverage、approved baseline、FD/inode、activation
  - NATIVE-SOURCE／pins／bootstrap／workflow／M2

  六模組集合不擴張，沒有新 executable／driver／wrapper／動態 import。
- **測試：**
  - `test_native_adapter.py` `3670612c…`
  - `test_native_capture.py` `49a9d6cb…`
  - `test_native_trust.py` `015625c1…`

  以上三檔都已在 CI 入口內，`native_ci` 不需要改 membership。
- **文件：** `NATIVE-INTEGRATION.md` 新增 §13（`a65b8390…`）。
- before／after SHA 清單在 `raw/f-first-baseline/source-{before,after}-sha256.txt`。

## 2. 實作對照設計

**F1 entry／adapter**
- inspect-only exact envelope `{"release":"__FIRST_BASELINE_CANDIDATE__","candidate":"friday-native-first-baseline/v1"}`。
- 以下情況都在 `verified_modules()` 之前以 `CANDIDATE_ENVELOPE_SCHEMA` 拒絕，所以不會有 policy、Permit、backend、WAL：apply／restore、多 key、caller sink／phase、錯 schema、`--release` 不符、正常 envelope 用保留 ID、在真 release 上帶 candidate key。
- 順序：raw SHA → strict envelope → 驗過的 bootstrap closure → `native_adapter.first_baseline_candidate`。
- adapter 只組合以下步驟，絕不建 NativeCapture、gate、backend、session：
  1. `load_capture_host_policy`
  2. `first_baseline_input`
  3. `collect_candidate`
  4. bootstrap recheck
  5. policy／input recheck
  6. `seal_candidate`
- `host_session` 對保留 ID 以 `CANDIDATE_NOT_A_RELEASE` 拒絕。

**F2 trust（capture-only receiver）**
- `_host_document` 是共用的嚴格讀取。
- `load_host_config` 仍要求 releaseRefs 非空，回 `_Custodied`。
- `load_capture_host_policy` 回 **不同型別** `_CapturePolicy`：
  - releaseRefs 可為 `{}`，但每個 entry 仍逐一驗證；
  - 任何 ref 都不得指進 `vaultRoot/candidates`（正常 loader 同樣如此）；
  - `candidates` 必須由 root 事先安裝：physical、root 0700、與 vault 同 filesystem、和所有 product scope 不重疊。不 mkdir。
- `verify_release`、`derive_request`、`TrustedGate` 依型別拒絕 `_CapturePolicy`；`verify_release` 在**讀取之前**就拒絕指進 candidates 的 baselineRef。
- `first_baseline_input`：
  - 固定 leaf `first-baseline-input.json`，root custody 讀取，exact schema；
  - 以既有 pure preflight 加固定非零 owner 的 `rev-parse`／`ls-tree` 驗證本機 Git objects 的 head 與 tree；不 fetch，不吃 caller path；
  - recheck 函式偵測 input 與 host index drift。

**F3 capture**
- `read(phase, baseline)` 與 `read_candidate(target)` 共用 `_read_samples`：兩次 whole sample、四次 audit、metadata 首尾、index witness、manager epoch、保守 freeBytes、完整 catalog。
- 候選路徑只有三處差異：
  - `_candidate_source`：用 `_source_facts(strict=True)`。manifest 用 strict JSON，有宣告 bytes 就驗；manifest 本體必須在 HEAD、index、live 三者一致。三個 bool 不由 caller 提供，drift 時一律為 false 並帶 gap。
  - 無 lease：任何 `lexists` marker（含 dangling symlink）都拒絕。
  - 無 N allowance：`_units(catalog, None, None)`。
- 正常 `_current_source` 的 expected comparator 不變（有測試證明）；正常 `_observed_lease` 也不變。
- **觀察（未修）：** 正常路徑 `claimed is None` 時用的是 `marker.exists()`，會跟隨 symlink，dangling symlink 會被當成不存在。候選路徑已改用 `lexists`。正常路徑依「不弱化、不擴範圍」原則保持原樣，是否收緊請 root 決定。
- **`collect_candidate`**：經同一個 canonical `Capture` 與 guard `_validate`，只有原五欄。無法表達的狀態一律 static refusal，不捏造 Capture。結果分三類：
  - COMPLETE：無 gap、coverage 全真、source 三 bool 全真；
  - GAPPED；
  - REFUSED。
- **`seal_candidate`**：只寫 `vaultRoot/candidates/fb-<32hex>.{capture,sidecar}.json`。
  - 以 `O_RDWR|O_CREAT|O_EXCL|O_NOFOLLOW` 建立 0600 檔，要求 root owner、nlink 1、同 device；
  - bounded 全量寫入，fsync 檔案與 parent，同 FD 加獨立 no-follow 的 readback，最後重驗 parent 身分；
  - 失敗時保留未 sealed 的部分檔，不覆寫、不自動刪除；
  - sidecar 是 provenance 契約，**不是第六欄**；stdout 只有 opaque ID、hash 與 static 狀態；
  - 不更新 releaseRefs、approved file，也不更新 active baseline。

**F2b Cloud 證據分支**
- 新 discriminator `friday-native-cloud-review-launch/v1`，只給 claude／anthropic；local 四 argv 加 `--local` 的分支完全不變。
- `cloudRefs` 是 root 的**本地 custody 索引**，官方不會回傳這些欄名。
- 只 normalize root 實際觀察過的 CLI 2.1.306 格式（root 白名單 projection，不是未修改的 API body）：
  - creation（PTY `--cloud` 帶 brief **內容**；`terminalSession`；mode 字面值；`nativeCreated`；exit 0）；
  - message（`--print` ack `{ok,session_id,url}`）；
  - session（`lastServedModel` 必須是 `claude-…` 實際 served model，requested alias 不算）；
  - environment（progress 與 status-route 兩種 projection；`anthropic_cloud`；同 session；status-route 另驗 `cse_`／cliId 後綴、http 200、tier）。
- 未知版本或格式一律 fail closed：`*_FORMAT_UNMAPPED`、`CLOUD_CLI_VERSION_UNMAPPED`。
- **brief 必須點名本 release** 的 subject SHA、planDigest、round、target、tree，所以 source-only review 永遠不能挪用成 release review。
- **完成性**不從 creation／message ack 或 worker idle 推論。必須有 root 的 `friday-native-cloud-review-binding/v1`，綁定：
  - 該 session 實際交付 report 的 Git blob id（必須等於 raw report）、report commit、branch（必須是該 session 的 `currentBranches` 之一）；
  - base≠target、full-diff Ref；
  - subject／plan／round，以及 pair 的 report／rawRef；
  - 排除作者 session（禁止自簽）。
- 收據有時間順序要求；所有 ref 都在 observed 內，由 `TrustedGate._fresh` 重讀。

## 3. 測試

所有測試以 owner uid1001／gid1002、`--clear-groups`、`env -i`、`python3 -I -B` 執行，0 skip。raw log 在 `raw/f-first-baseline/{green,red}/`。

**新增 consumer 測試**

`test_native_adapter.py::FirstBaselineCandidateTests`（3 例；module 為 SYNTHETIC spy，entry 與 adapter 為真 code）：
- exact inspect 只到達封閉方法；BLOCKED 時 exit 3；
- 8 種錯誤 shape 都在任何 module 之前拒絕；
- 組合順序；任何 release 用的 trust 函式、NativeCapture、NativeBackend 被呼叫就 fail；保留 ID 進 `host_session` 被拒。

`test_native_capture.py`（7 例；真私有 repo／Git objects／index／catalog／sink；host edges 為 SYNTHETIC spy）：
- 兩次 whole sample 加四次 audit／metadata／root；units 收到 `(None, None)`；receipt target 為 input head；UNREVIEWED；lease 為 None。
- 4 種 drift（live bytes、x bit、宣告 bytes、staged 但未 commit 的 manifest）都讓三 bool 為 false 並帶 `SOURCE_LIVE_CLOSURE_DRIFT`。
- strict manifest 拒絕重複 key；**正常 phase comparator 不變**：正確 phase 得 closureExact=true，錯 exports 則為 false。
- dangling symlink marker 得 `UNOWNED_MARKER_PRESENT`；manager epoch 變動得 `CAPTURE_RACE`；非 SHA40 target 被拒。
- collect＋seal：
  - product 狀態不變（HEAD、index bytes＋inode、config/pins、approved baseline bytes＋inode）；
  - 只新增兩個 0600／nlink1 檔；capture 恰為五欄，guard 驗證通過，SHA 相符；
  - sidecar 為 UNREVIEWED／approved:false；semantic SHA 相符；
  - public 輸出不含 catalog 或 repo 路徑。
- 拒絕時只有 sidecar，沒有偽造的 Capture，status 為 BLOCKED。
- sink 8 種失敗：symlink namespace、0750、非 root、collision、名稱處為 dangling symlink、oversize、fsync EIO、readback mismatch。每種都得到 static code，product 不變，且沒有 sidecar（不稱 sealed）。

`test_native_trust.py`（SYNTHETIC custody：root owner 換成 fixture UID）：
- `CaptureOnlyReceiverTests`（7 例）：
  - empty index 只有 capture receiver 接受，`load_host_config` 拒絕；
  - verify_release（含保留 ID）／derive_request／TrustedGate 全拒；
  - namespace 的 6 種 custody／scope／ref 問題；
  - 指進 candidates 的 baselineRef 在讀取前被拒；
  - first-baseline-input 用**真 Git** 驗證，加上 8 種 schema／object 負例與 drift；
  - host index drift。
- `CloudReviewEvidenceTests`（5 例）：
  - SYNTHETIC typed 正例（兩種 environment projection）；
  - **52 個逐欄負例**，各自命中 exact code；
  - cloudRefs 缺項或重複；
  - Cloud 分支僅限 claude；
  - **actual specimens**：對 `5040410` 的 6 個檔核 byte-exact SHA，各自 normalize 成功。但實際 source-only brief（SHA 等於 creation 記錄的 briefSha256）沒有點名 subject／plan，所以 `CLOUD_BRIEF_SUBJECT_UNBOUND`；作者 session 的 status-route readback 不能當 reviewer 的證據（`CLOUD_ENVIRONMENT_INVALID`）。

**RED（同一份測試檔對 B4 HEAD 的舊四檔 production）**
- adapter：Ran 28，FAILED (failures=9, errors=1)。舊 entry 沒有候選路徑，只回通用的 `REQUEST_ENVELOPE_SCHEMA`。
- capture：Ran 40，FAILED (errors=17)。只有新候選案例失敗（API 不存在），舊 33 例全綠。
- trust：Ran 37，FAILED (errors=63)，因為 receiver 與 Cloud 分支都不存在。舊碼對 Cloud launcher 一律 fail closed。

**本輪修掉的自己的錯誤**
- sink 原本以 `O_WRONLY` 開檔，同 FD 的 readback 會 EBADF。測試抓到，已改為 `O_RDWR`。
- capture fixture 的 patch 在 start 失敗時會洩漏。已改用 `ExitStack`，RED 因此乾淨。

**GREEN（commit 446acef 的 bytes）：** adapter 28、capture 40、trust 37，全部 OK，exit 0。

## 4. 446acef 的完整 matrix（修正前 source，保留）

- **結果：** typed 72 OK（1314.061s）；backup_streaming 2 OK；其餘可攜 suite 全 OK；仍只有 4 個環境失敗（NativePrivate×3、`test_10` 缺 Node）；SOURCE_STABLE，0 skip。
- **位置：** raw log 在 `raw/f-first-baseline/matrix-446acef/`（含 `summary.txt` 與 `source-and-test-sha256.txt`）。
- **定位：** 這是修正前 source 的結果，**不是**最終 matrix。

## 5. 審查後的修正（各自獨立 commit）

| commit | 內容 | 驗證 |
|---|---|---|
| `0e100e1` | **R1**：只有 exact Cloud schema 進 Cloud 分支；無 schema 或 SOURCE28 合法的 `friday-operator-launcher/v1` 留在原 local 分支；其他 schema、local-kind 文件帶 `cloudRefs` 一律拒絕 | 446 policy 上：codex／claude／both 加合法 schema 都 `REVIEW_LAUNCHER_INVALID`；修正後 schemaless／codex／claude／both 全接受；kind confusion 與 malformed Cloud 不會走 local |
| `dfb7cab` | root `f8c8ebab…` workflow，只 cherry-pick（timeout 50＋9 個步驟），我未改 workflow | — |
| `9cc0490` | **F4**：`REQUIRED_COMMANDS` 為原 6 個加 owned_lease、owner_observer、backup_streaming、ff_canonical、git_ff、git_undo、marker_git、restore_canonical、typed_restore_canonical；friday-operator 的 timeout 恰為 50，其他 job 仍恰為 45 | 446 policy 對新 workflow：`CI_WORKFLOW_TIMEOUT`。修正後真 `_verify_ci`／`_workflow_jobs` 正例；以下負例都拒絕：缺 typed／observer／lease 的 log、缺 required command、python counts、workflow 缺步驟、20／49／45、其他 job 50、新步驟加 `continue-on-error`／`if` |
| 本 checkpoint | **R2／R3／R4＋Q1／Q2**（見下） | 見下 |

**R2 — 被 manifest pin 的 source 型別漂移（只改候選 strict 路徑）**
- pin 必須是 Git `100644`／`100755`，live 為 regular file 且 x 位一致；Git symlink（120000）即使 link bytes 等於 live regular file 的內容，也不算 exact。
- manifest 本身的 live type／mode 也要與 Git entry 一致。
- 正常 phase comparator 不變。
- 測試：
  - `test_r2_pinned_git_symlink_vs_live_regular_is_source_type_drift`：Pi／root 的原反例，經真 collect＋seal，結果 GAPPED，三 bool 皆 false，帶 gap；
  - `test_r2_manifest_own_live_type_and_mode_are_bound`：manifest 被 chmod +x 時為 GAPPED。

**R3 — 忙碌狀態不得成為 COMPLETE**
- canonical 化之後，對候選 snapshot 唯讀執行原 `_operator._idle`。沒有 own lease，所以 `excludedOwnLease` 為 None，也不排除任何 lease。
- 忙碌時為 static REFUSED（`WRITER_OR_AUDIT_GAP`／`WAIT_FOR_NATURAL_IDLE`），`document=None`，沿用既有路徑；stdout 為 BLOCKED。不放寬 Capture，不過濾 foreign rows。
- `_idle` 拋出的是 operator 自己的 `Refused`，因此明確捕捉該類別；沒有 operator 時 fail closed（`CANDIDATE_IDLE_CHECK_UNAVAILABLE`）。
- 測試：
  - 穩定的 foreign proc（audit spy，四次 audit 都成功）、foreign cgroup member、active service（manager spy，只讀）：各自 REFUSED，seal 後只有 sidecar，product 不變；
  - `test_r3_real_private_flock_on_a_runtime_file_refuses`：真 kernel flock，用真 `kernel_lock_audit`；proc／cgroup 仍是 spy。

**R4 — sealed provenance**
- sidecar 的 `input.witness` 是實際取得的 witness。
- adapter provenance 帶 policy witness，以及 `bootstrap{path, rawSha256, witness, artifactRoot, files{sha256, witness}}`。後者由 `native_entry.verified_modules` 從**同一個**已驗 closure 以唯讀 `MappingProxyType` 注入（`_BOOTSTRAP_PROVENANCE`），caller 或 envelope 都不能選。缺少或不完整時，在讀任何 policy 之前就 `BOOTSTRAP_PROVENANCE_REQUIRED`。
- `current.tree` 在每個 sample 內由實際 HEAD 以 `rev-parse` 取得，兩個 sample 會比對；不是 prospective tree。
- Capture 仍只有原五欄。
- 測試：
  - `test_r4_sealed_sidecar_keeps_witnesses_and_actual_current_tree`：prospective 為另一棵 tree，sidecar 存的是 current tree；
  - `test_r4_current_tree_is_compared_across_both_samples`：兩 sample 的 tree 不同時 `CAPTURE_RACE`；
  - `test_verified_closure_injects_read_only_bootstrap_provenance`：明示的 trusted-closure fixture，驗 stub 模組實際收到的唯讀 mapping。

**Q1 — 寫入期間 namespace 被換掉**
- `test_q1_namespace_replaced_between_first_write_and_final_walk_is_not_sealed`：第一次寫入後 rename 並重建 `candidates`，結果 `CANDIDATE_SINK_CUSTODY`；live namespace 裡沒有任何東西；approved baseline 的 bytes 與 inode 不變。

**Q2 — 端對端組合**
- `FirstBaselineEndToEndTests`（3 例）：真 adapter → 真 trust 的 `load_capture_host_policy`／`first_baseline_input` → 真 capture 的 `collect_candidate`／`seal_candidate`。私有真 Git／FS，canonical contracts。
- SYNTHETIC 的部分明示如下：root custody（真 bytes 加真 fstat witness，但 owner 換成 fixture UID）、bootstrap closure fixture、metadata／peer／audit、manager bus、container 的 Git preflight。
- composition 方法本身沒有 mock；verify_release／TrustedGate／derive_request／NativeCapture／NativeBackend 一旦被呼叫即 fail。
- 斷言：
  - input witness 與 policy witness 等於實際檔案的 stat；
  - closure hash 正確；current head 與 tree 正確；UNREVIEWED；
  - approved baseline 與 index 的 bytes＋inode 不變；
  - 同 bytes 換 inode 的 input → `FIRST_BASELINE_INPUT_DRIFT`；採集期間 host policy drift → `HOST_CONFIG_DRIFT`；兩者都發生在 sink 之前，沒有落盤。

**RED（`9cc0490` 的 entry／adapter／capture，只換回這三檔）**
- capture：Ran 47，FAILED (failures=5, errors=1)：
  - R2 兩例為 exact／COMPLETE；
  - R3 兩例被 seal 成 `CANDIDATE_UNREVIEWED`；
  - R4 tree race 沒被偵測，witness 缺失。
- adapter：Ran 32，FAILED (failures=1, errors=2)：沒有 provenance 注入，也沒有 witness。
- trust：42 OK（不受影響）。
- Q1 與兩個 sink 前 drift 例在舊碼已正確；它們是保護既有行為的回歸測試，不算新修。
- **Pi 原 probe 重跑**（`raw/.../pi-probe/`）：舊 bytes `exit=0`（反例重現）；新 bytes 在第一個 R2 斷言即失敗（三 bool 為 false），`exit=1`。

**本 checkpoint 的 source SHA256：**
- entry `001ab927…`、adapter `ce844b95…`、capture `5a18ef90…`、trust `262ca60c…`；
- transaction `9c4e919e…` 與 systemd `b05ef68c…` 不變；
- tests 的 SHA 見 `raw/f-first-baseline/r2-r4-q1-q2/source-sha256.txt`。

**本 checkpoint 的 targeted 結果：** adapter 32、capture 47、trust 42、ci 112、owned_lease 7、systemd 33、owner_observer 21 皆 OK；transaction 31 中 1 個為 Node 環境失敗。全部 0 skip。

**完整 matrix：** 依 root 指示，等所有審查 findings 收齊、source 凍結後只跑一次。

## 6. 不能在本容器驗的與後續

- **真 root custody 與真 host。** 真 vault／host file 的 root 擁有權在測試裡以 SYNTHETIC UID 替代。真 root 安裝 policy、input、vault 後的 inspect 由 root 實跑。
- **Git preflight。** 本容器的 `/etc/gitconfig` 帶 lfs filter，會被 pure preflight（正確地）拒絕，所以 input 正例只 stub 了這一步；rev-parse／ls-tree 是真的。
- **未觀察，不推論為壞：** Cloud 真 release 正例、loaded Environment、PROPS12、真 approved baseline、staging。
- **後續：** root/Pi 與獨立 Claude 審本差分 → root repin → 同 tree CI。

## 7. 446acef → 9c7621d 審查交接（source-only）

**範圍**（`git diff 446acef 9c7621d -- scripts .github`：8 檔，+549／−22）：
- production 只有 `native_entry.py`（+10）、`native_adapter.py`（+10／−）、`native_capture.py`（+40）、`native_trust.py`（+19）；
- workflow 為 root 的 `f8c8ebab…` cherry-pick（`dfb7cab`），我沒有自行修改；
- 其餘是三個測試檔；
- `native_transaction.py`（B4 `9c4e919e…`）與 `native_systemd.py`（`b05ef68c…`）不變；
- SOURCE28、Capture、Permit、coverage、approved baseline、FD/inode、activation 不變。

**Commit 對應：**
- R1：`0e100e1`
- workflow：`dfb7cab`
- F4：`9cc0490`
- R2／R3／R4＋Q1／Q2：`9c7621d`

每一項的 RED（舊 bytes）與 GREEN raw log 都在 `raw/f-first-baseline/{r1-schema,f4-ci-policy,r2-r4-q1-q2}/`。Pi 原 probe 的新舊結果在 `r2-r4-q1-q2/pi-probe/{red,green}.log`。

**最終 source SHA256（9c7621d）：**

| 檔案 | SHA256 |
|---|---|
| `native_entry.py` | `001ab9274bd9900d328248c604b2411f8762edae93888b2f7d5790aad593369a` |
| `native_adapter.py` | `ce844b95c67a3dd2840115038edfd137d35847930c52b43393dee63c370374e6` |
| `native_capture.py` | `5a18ef90254811e11cd73c63c9bbb657e2f2314af52b136b4ec0a816b0ddf6fa` |
| `native_trust.py` | `262ca60cd7c28ebd8dafa8e86575d84fa7a870d02e12987c4e11b7ea39a557ef` |
| `native_transaction.py` | `9c4e919e15cbd090ac022a073c6702f6e9a9bcc9bf72e95372d57059869c935e` |
| `native_systemd.py` | `b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5` |
| `test_native_adapter.py` | `590dc1aace7962aa8f6161c829134fad4e005b77f3cf5b91b4a1208c937abe92` |
| `test_native_capture.py` | `ae18f585c15f3c6effcb4375ab2335679a4ce09af27de347d514cfb6236ac75f` |
| `test_native_trust.py` | `3868319fab3840ca8a960c48df8582f9c2227a9fd8ee071a24eb04e38b8b3178` |

**Targeted 證據：**
- 本 Cloud：adapter 32、capture 47、trust 42、ci 112、owned_lease 7、systemd 33、owner_observer 21 全 OK；transaction 31 中 1 個為 Node 環境失敗；全部 0 skip。
- root 回報：已以 owner1001 獨立重跑 R2／R3／R4 同輸入 consumer，全 GREEN；capture 47、adapter 32、trust 42 全 PASS 0 skip；R1 legacy 全接受，F4 parser 接受 50、拒絕舊值。

**刻意不做（等 root）：**
- **完整 22 分鐘 matrix：** 等 root 宣告最終 source freeze 後才跑一次。446acef 的完整 matrix 原樣保留，不覆寫。
- **staging-only service Ref 準備：** 未授權，沒有任何相關程式碼；等 root／Pi 的 exact scope。
- **Cloud 證明：** 不做推測性改寫。

**仍開著的真 gate（不是本包 bug）：**
- M1 service 實際 not-loaded，N fragment 不存在；
- loaded Environment pins、PROPS12、真 approved baseline、真 Cloud release review binding、同 tree CI、D1／D2；
- repin。

`nativeAllowed`／formal 仍為 false。

**待 root 裁示的觀察：** 正常路徑的 `_observed_lease(None)` 使用 `marker.exists()`，dangling symlink 會被當成不存在（候選路徑用的是 `lexists`）。我未修改。

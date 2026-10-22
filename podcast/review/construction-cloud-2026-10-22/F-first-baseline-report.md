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

## 4. 完整 matrix（凍結 source，一次）

（結果見下節，跑完後補上。）

## 5. 不能在本容器驗的與後續

- **真 root custody 與真 host。** 真 vault／host file 的 root 擁有權在測試裡以 SYNTHETIC UID 替代。真 root 安裝 policy、input、vault 後的 inspect 由 root 實跑。
- **Git preflight。** 本容器的 `/etc/gitconfig` 帶 lfs filter，會被 pure preflight（正確地）拒絕，所以 input 正例只 stub 了這一步；rev-parse／ls-tree 是真的。
- **未觀察，不推論為壞：** Cloud 真 release 正例、loaded Environment、PROPS12、真 approved baseline、staging。
- **後續：** root/Pi 與獨立 Claude 審本差分 → root repin → 同 tree CI。

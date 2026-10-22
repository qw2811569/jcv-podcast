# 獨立跨 family source 審查：F1–F3 first-baseline 候選與 Cloud review 證據（checkpoint `446acef`）

## 判定

| 項目 | 判定 | 一句話理由 |
|---|---|---|
| Spec compliance | **REVISE** | root 已確認的 R1 屬實：`_verify_reviews` 用 `"schema" in launch` 分流，原件真實的 local launcher（schema 為 `friday-operator-launcher/v1`）被送進 Cloud 分支後拒絕。設計要求「local 原 branch 完全保留」，這一點被違反。**更正：** 我初版寫「沒有找到第二個阻擋缺陷」是錯的。Pi 報告與 root 在同一份 446 上實跑的反例證實另有 R2、R3、R4 三個候選採集缺陷；我已逐一對照 446 原碼確認（§7 addendum）。 |
| Task quality | **REVISE** | local review fixture 沒有 schema，所以 R1 沒被測到。另有兩個測試缺口（Q1 parent-swap 沒測；Q2 entry→adapter→trust→capture 沒有一條真 composition 測試），以及三項 Cloud 證據的殘留 gate（§4）。 |

**需要修的是 R1–R4，並補 Q1、Q2 測試**（R2–R4 見 §7）。其餘部分在本 checkpoint 範圍內可沿用。修正完成後，對修正差分做一次窄審即可，不必整包重來。

**範圍：** base `066f92a94ce612acd79ced5db23e404276804f0d` → head `446acef646f6ae94df8fc1aeb5a2bbcbf64fc684`，取自 `origin/claude/p3-r2-c1-absence-uz7ct5`。**不是 HEAD~1。** 作者分支現在已前進到 `7b8207b`，那不在本審範圍。

設計依據是 `origin/p3/b3-r2-completion-20261022` 的 `8840b9c`：work order 與 `pi-first-baseline-design/design-review.md`，後者 SHA256 實算為 `bc90980f…f2e459`，與宣稱值相符。

## 1. 身分與 exact bytes

- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`（`anthropic_cloud`）。本對話稍早由 `get_session` 回報 `session_context.model` 與 `last_served_model` 都是 `claude-opus-5-5`。我沒有實作 F1–F3。root 與 Pi 是 OpenAI，所以本審是跨 family 的審查，但**只限 source**，不是未來 operator-release 的 review。
- 在 `446acef` 實算 production SHA256：

| 檔案 | SHA256 | 狀態 |
|---|---|---|
| native_adapter.py | `4c749c65…dc611` | 新 |
| native_capture.py | `2492a4f1…21912` | 新 |
| native_entry.py | `cc5ba3c3…26c9` | 新 |
| native_trust.py | `4cb30a5d…b818` | 新 |
| native_systemd.py | `b05ef68c…a5` | 不變 |
| native_transaction.py | `9c4e919e…935e` | 不變 |

- 測試檔 SHA 與 `raw/f-first-baseline/source-after-sha256.txt` 一致。
- `SOURCE.json`、`source/`、`NATIVE-SOURCE.json`、`.github` 都沒有差分。pins 刻意保持 stale，我不把它算成 bug。
- **我實際做的：** 讀完整個 diff 與相關呼叫端，包括 entry main、adapter、trust 的 host、input 與 review 函式、capture 的 reader、candidate 與 sink、SOURCE28 `release_gate.py:185-200`、新測試，以及 `raw/f-cloud-specimens`、`raw/f-first-baseline` 的 log。
- **我沒做的：** 沒有跑測試、native、CI 或 VM。root 回報的 capture 40／trust 37／adapter 28 PASS，與 `raw/f-first-baseline/green/*.log` 的 `Ran 28/40/37 … OK exit=0` 相符；這不是 native 驗收。

## 2. 阻擋 finding

### R1（root 已確認，我獨立重追）：真實 local launcher 被送進 Cloud 分支後拒絕

**位置：** `native_trust.py::_verify_reviews` 第 964-969 行。

```python
if "schema" in launch:
    _need(launch.get("schema") == CLOUD_LAUNCH_SCHEMA and provider == "claude", ..., "REVIEW_LAUNCHER_INVALID")
```

**為什麼真實 local launcher 會帶 schema：** SOURCE28 `source/friday-r18-gates/release_gate.py:192-194` 對 local launcher **要求** `fields(launch, 'schema provider …')`，並且 `launch['schema'] == 'friday-operator-launcher/v1'`。也就是說，原件合法的 launcher 本來就有 `schema` 鍵。

**066 的行為：** local 分支（`:970-979`）沒有限制鍵集合，所以帶 `schema:"friday-operator-launcher/v1"` 的 launcher 會被接受。

**446 的行為：** 同一份 launcher 先撞到 `"schema" in launch`：
- codex 因 `provider != "claude"` → `REVIEW_LAUNCHER_INVALID`；
- claude 因 schema 不是 Cloud 版 → `REVIEW_LAUNCHER_INVALID`。

**反例：** 在 `test_native_trust.py::CompleteValidatorTests.review_fixture`（`:520-539`）的 codex 或 claude（或兩者）launcher body 加上 `"schema":"friday-operator-launcher/v1"`，並重算 launcherRef 的 bytes 和 SHA，連同 aggregate pair 一起更新。結果：
- 066 接受；
- 446 為 `REVIEW_LAUNCHER_INVALID`；
- 沒有 schema 的對照組，兩版都接受。

**現有測試為什麼沒抓到：** `review_fixture` 和 `CloudReviewEvidenceTests` 的 codex launcher 都沒有 schema（`test_native_trust.py:529-533`、Cloud fixture `:796-798`）。

**影響與第一個副作用：** `verify_release` → `_verify_reviews` 在建立 gate、Permit、backend 之前就拒絕，所以沒有任何 mutation。這是 fail-closed，但結果是所有使用原件 launcher 的 release 都無法通過，等於設計要保留的 local 分支實際上失效。

**最小修法（只描述，root 已另送作者，我不實作）：**
- 只有在 `launch.get("schema") == CLOUD_LAUNCH_SCHEMA` 時才走 Cloud 分支（且限 claude）；
- schema 不存在、或剛好等於 `friday-operator-launcher/v1` 時，走原 local 分支；
- 其他任何 schema 一律拒絕；
- 補上帶 local schema 的正例（codex、claude、兩者），以及互換 kind 的負例。

## 3. 已審且符合設計的部分

**F1 entry 與 adapter：**
- `native_entry.main` 依序做 raw SHA 與 strict JSON 檢查。只要 release 是保留 ID，或 envelope 有 `candidate` 鍵，就要求 action 為 inspect、鍵集合恰好是兩個鍵、值完全相等；否則在 `verified_modules()` **之前**以 `CANDIDATE_ENVELOPE_SCHEMA` 拒絕（`native_entry.py:214-224`）。通過後才驗整個 closure，再呼叫 `first_baseline_candidate`。
- `host_session` 拒絕保留 ID（`CANDIDATE_NOT_A_RELEASE`）。正常的三個 action 和兩種 envelope 不變。
- adapter 的 `first_baseline_candidate` 不建立 gate、backend、Permit、WAL、NativeCapture 或 session。它在 sink 之前會重驗 bootstrap、policy 與 input。

**F2 trust：**
- `_host_document` 是共用的嚴格讀取。`load_host_config` 仍要求 releaseRefs 非空。
- `load_capture_host_policy` 回傳獨立型別 `_CapturePolicy`。`verify_release` 與 `TrustedGate` 都要求 `_Custodied`，所以會依型別拒絕它。
- candidates 目錄只檢查不建立，必須 root-owned、0700、與 vault 同一檔案系統，且不與任何 product scope 重疊。
- 若 releaseRefs 或 baselineRef 指向 `candidates/`，分別以 `RELEASE_REF_CANDIDATE_NAMESPACE`、`BASELINE_CANDIDATE_NOT_APPROVED` 拒絕；baselineRef 是在讀內容之前就拒絕。`_absolute` 拒絕 `.`、`..` 與空段，所以不能用別名繞過這個 namespace 判斷。
- `first_baseline_input` 讀固定 leaf，嚴格 schema，並用既有 `_verify_git_target` 的非零 owner、固定 argv、不 fetch 來驗 target 的 tree。

**F3 capture：**
- `read_candidate` 和正常 `read` 共用 `_read_samples`，所以兩次完整 sample、四次 audit、metadata 首尾、index witness、manager epoch、freeBytes 取保守最小值都保留。
- 候選的差異有三處：
  - `_units(…, None, None)` 不給 N allowance，符合設計；
  - `_candidate_source` 用 strict manifest，並要求 manifest 本身的 hash 在 HEAD、index、live 三處一致。**更正：** 三個 bool 雖然只由內在事實算出，但 pin 比對沒有檢查 Git／live 的檔案型別，manifest 自身的 mode 也沒比，見 §7 R2；
  - `_unowned_candidate_lease` 用 `lexists`，連 dangling symlink 也拒絕，符合設計。
- **更正：** 「COMPLETE」的判定忽略了 writers 與 services，見 §7 R3。
- 正常 `_current_source` 仍用原本的 expected comparator（測試 `test_candidate_strict_manifest_and_normal_phase_comparator_unchanged` 有涵蓋）。
- 輸出仍是原本五欄的 canonical Capture；拒絕時只寫 sidecar，不捏造五欄。
- sink 的寫法：`O_EXCL|O_NOFOLLOW`、0600、nlink=1、相同 dev、bounded 迴圈寫入、fsync 檔案與父目錄、用同一 FD 和另一個 no-follow FD 各讀回一次、最後重新走一次目錄比對 identity。
- sidecar 固定為 UNREVIEWED、`approved:false`。stdout 只有 hash、opaque ID、static gaps。**更正：** sidecar 少了設計要求的 witness 與 current tree，見 §7 R4。

## 4. 非阻擋：測試缺口與殘留 gate（不是缺陷）

**Q1（測試缺口）：** `seal_candidate` 寫完後重新走一次目錄並比對 `again_identity == identity`（`native_capture.py` seal 尾段），但沒有任何測試在兩次 walk 之間替換 `candidates`。sink 案例目前涵蓋 symlink、mode、owner、collision、dangling、oversize、fsync、readback，唯獨沒有設計要求的 parent-swap。最小補法：在第一個 `_exclusive_write` 之後，把 `candidates` rename 掉、換成新的 0700 目錄，斷言 `CANDIDATE_SINK_CUSTODY`，並確認原目錄裡的檔案沒有被當成已封存。

**Q2（測試缺口）：** entry 測試 mock 了 `verified_modules` 和 adapter；adapter 測試的 trust 與 capture 是 spy，只斷言呼叫順序。真 trust 與真 capture 各自有測，但沒有一條測試把真 `load_capture_host_policy` → 真 `first_baseline_input` → 真 `collect_candidate` → 真 `seal_candidate` 串起來，經真 adapter 的 `dict(policy)`、target、provenance 傳遞。我靜態追過，介面一致：target 的五個鍵被 capture 和 seal 正確使用，`dict(policy)` 會去掉 `_private`，policy hash 也已排除 `_` 開頭的鍵。所以這不是 bug。建議補一個 SYNTHETIC host 的整合 consumer 測試，鎖住這段 composition。

**G1（殘留 gate）：** `reviewBindingRef` 的 `reportCommit`、`base` 只驗格式；`fullDiffRef` 只做 custody 讀取（`_read_ref`），程式沒有核對 diff 內容就是 base→target。`reportBlob` 只綁 raw report 的 bytes。這些語意由 **root 寫入並 custody 的 binding 文件**擔保，而這份文件又經 `reviewsSha256`、`observed` 與 `TrustedGate._fresh` 重跑 `verify_release` 綁定。這不是 trust bypass，但 root 的批准程序必須實際比對 Git commit、blob 與 full diff。

**G2（殘留 gate）：** `messageRef` 只證明同一個 session 收到過一則訊息（`briefSha256` 只驗格式，沒有連到任何內容），它不是完成證據。完成證據只有 binding，與設計一致。另外 `sessionRef` 和 `environmentRef` 只要求時間不早於 creation、不晚於 binding，**沒有要求在 report 交付之後才讀取**。所以 `lastServedModel` 可能是 review 寫完之前讀到的值。family 都在 `claude-` 內，跨 family 的結論不受影響；但若要證明「產出報告的就是這個 model」，root 應在 report commit 之後再讀一次。

**G3（格式與來源）：**
- `argv` 由 launcher 文件提供。creation receipt 本身沒有記錄 argv，所以實際 argv 只靠 `briefSha256` 和 `modelRequested` 間接連結。測試中的 `real_argv` 是由註解提到的 tty script 重建出來的形狀，不是原始收據。
- 程式把 argv 嚴格限定為 `claude --model X --cloud <brief>`；若實際呼叫帶有其他旗標會 fail-closed。
- specimen 都標明是 root 白名單投影、不是 API body（`PROVENANCE.json`），這點誠實。
- 作者 session 的 running 投影不能代替 reviewer session，已有測試證明。
- source-only specimen 被拒為 `CLOUD_BRIEF_SUBJECT_UNBOUND`，符合要求。

**小觀察：** `first_baseline_input` 用 `rev-parse <head>^{tree}`，沒有確認 head 的物件型別是 commit。不過 input 由 root 安裝，而 reader 裡的 `merge-base --is-ancestor` 會把非 commit 判為非 descendant。影響很低，順手修即可。

## 5. 證據分級

| 證據 | 層級 |
|---|---|
| R1 與 §3、§4 | 靜態追蹤（R1 另有 root 實跑確認） |
| `raw/f-first-baseline/green`：adapter 28、capture 40、trust 37 OK | 作者／root 實跑，候選 host 邊界為 SYNTHETIC spy |
| `raw/f-first-baseline/red` | 舊 source 的 RED，保留 |
| staging M1 唯讀：`jcv-podcast@friday-cards-deadline.service` 的 GetUnit 為 not loaded，三個 N 路徑 fragment 都不存在，VM 已 TERMINATED | root 轉述。這是真實 gate，**不能**因此放寬 loadedEnvironment／coverage，也不能推論正式 snapshot 有問題 |
| 完整 final matrix | PENDING，要等 bytes 凍結；這本身不是 bug |

## 6. 結論

**REVISE**（Spec 與 Quality 都是）。阻擋項目是 R1，以及 §7 的 R2、R3、R4；必要的測試補強是 Q1、Q2。
- 候選採集的分類與 provenance 有 R2–R4 三處缺陷；sink 的 I/O custody 本身忠實；
- Cloud 分支在既有可見格式上是 fail-closed，殘留 gate 由 root custody 承擔。

本審不授權 release plan、native Permit、staging、formal、CI 或部署。SOURCE28、Capture、Permit、原 approved baseline、FD/inode、activation、coverage 在本差分中都未被改動。

## 7. Addendum（更正）：R2、R3、R4 在 446 上成立

### 7.1 依據與方法

- **依據：** `origin/p3/b3-r2-completion-20261022` 的 `e8a3d635586ec4f587ff5d72dc1380052398a73b`，目錄 `podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/`：
  - `pi-F1-source/review.md`（全文）；
  - `F1-Pi-candidate-counterexamples.py`、`-before.json`、`-before.log`；
  - `F1-Pi-correction-work-order.md`。
- **root 實跑（轉述，不是我跑的）：** owner 1001／1002、clear-groups，在 exact 446 上 `exit 0`、0.683s，代表「反例成立」，不是產品 PASS。六個 source SHA 前後一致；log 印出兩行，分別說明 R2/R4 與 R3 重現。Git、FS、canonical Capture、collect 與 seal 是真 consumer；host 與 audit 邊界是 SYNTHETIC，**不是 native 證據**。
- **我做的：** 只拿這些反例對照 446 原碼重新追一次，沒有擴大審查範圍，也沒有自己跑測試。
- **更正：** 初版 §2 與 §6 說「只有 R1 阻擋」、§3 說 F3 那三處「都符合設計」，這些說法不成立，已在上文標註更正。

### 7.2 R2：被 pin 的 source 檔型別不同，三個 exact bool 仍為 true

**位置：** `native_capture.py:466-473`（`_source_facts` 的 pin 迴圈）與 `:480-482`（manifest 自身的檢查）。

**比對內容：** pin 迴圈只比下列項目：
- live 的 `type=="file"`；
- live 的 sha256、HEAD row 的 sha256；
- index tuple；
- 可執行位元與 `row["mode"]=="100755"` 是否一致。

**缺口：** `_git_rows`（`:406-420`）允許 `120000`，而 symlink blob 的 sha256 就是連結目標字串的 hash。當 HEAD／index 是 symlink（目標字串為 `one\n`）、live 是 0644 的一般檔且內容也是 `one\n` 時：
- hash 相等；
- `120000=="100755"` 為 False，live 不可執行也是 False，兩者「相等」；
- strict 的 bytes 檢查也是 4 等於 4。

所以三個 bool 都是 true、沒有 `SOURCE_LIVE_CLOSURE_DRIFT`，`collect_candidate:965` 判為 COMPLETE。manifest 自身（`:480-482`）只比 hash 與 index，不比 live mode，因此對 manifest `chmod +x` 不會改變 exact。

**為何正常路徑沒受影響、這次卻成為缺陷：** 這段比對邏輯在 066 就有（`066:native_capture.py:454`），正常 phase 路徑也共用它。但正常路徑之後還會把整份 catalog 與 approved baseline 做語意比較，型別不同會變成 `FULL_CAPTURE_DRIFT`，所以舊路徑不會因此被誤判。候選路徑沒有 baseline，這三個 bool 就是唯一的 source 宣稱，因此在 F3 構成缺陷。

**第一個副作用：** `seal_candidate` 以 O_EXCL 建立私有的 `.capture.json` 與 sidecar，標記為 COMPLETE。沒有 product 或 approved 檔案被寫入，也沒有 Permit。

**最小修法（同 root 工單）：**
- 被 pin 的 Git mode 限定為 `100644`／`100755`，並要求 live 是一般檔、mode 一致；
- manifest 自身也要比 live type 與 mode；
- 因為這段邏輯共用，修正會同時收緊正常路徑，須補正常 phase 的回歸測試，以及 type swap、chmod 的 consumer 負例。

### 7.3 R3：穩定的 foreign writer 被判為 COMPLETE

**位置：** `collect_candidate`（`native_capture.py:965-967`）的 `complete` 只看 `contract_gaps`、`coverage` 與 source bool；`_read_samples` 的 coverage（`:823-826`）以「audit 有成功」作為 `rootProcFdCgroupFresh`／`allLocksAndLeases`，並不代表「沒有 writer」。

**缺口：** 四次 audit 都穩定回傳同一筆 foreign proc 時：
- 不會產生 gap；
- `snapshot.writers.proc` 如實保留這筆資料；
- 但 `complete` 不讀 writers 或 services，結果仍是 COMPLETE，stdout 為 `CANDIDATE_UNREVIEWED`／exit 0。

設計 §2.4 第 3 點要求 busy 不能被忽略、不能成為可批准的完整 baseline，這點被違反。

**影響界線：** 正常 apply 在 `validate_plan` 會呼叫原 `_operator._idle`，所以這**不是** Permit 或 apply 的 bypass。這是候選分類與拒絕契約的缺陷。

**最小修法：** 對候選以原 `_idle` 的語意做唯讀檢查，不排除任何 lease；忙碌時給 static refusal 並回 BLOCKED，不刪除 foreign rows，也不改 Capture schema。測試要涵蓋穩定 proc、私有 flock、cgroup、active service，以 mutation=0 作為斷言；audit spy 必須明確標示為 synthetic。

### 7.4 R4：sealed sidecar 遺失已取得的 witness 與 current tree

**位置：**
- `native_capture.py:1060`：sidecar `input` 只有 path、rawSha256、bytes、target，**丟掉了** `first_baseline_input` 回傳的 `witness`；
- `:1053-1056`：`current` 有 head、indexSha、trackedIndexSha、source（含 manifest），但**沒有**從實拍 current HEAD 推出的 tree；
- `native_adapter.py:735-738`：provenance 只有 policy 的 path、rawSha、policySha 與 closure digest，沒有 `policy._private["witness"]`，也沒有 bootstrap／artifact 的 witness。bootstrap witness 只存在 `native_entry.verified_modules` 的私有 `witnesses`（`native_entry.py:168,174-179`），沒有傳到下游。

設計 §2.3 與 §3 要求 sidecar 同時綁定 input、policy、bootstrap 的 hash **和** witness，以及 current HEAD／tree／index／manifest。

**影響界線：** 現有的 recheck 在採集當下有效，問題是交付之後 provenance 不完整，無法事後確認這次讀到的是哪個 inode。這不是自動批准，也沒有寫入任何 approved 檔案。

**最小修法（同 root 工單）：**
- 把既有的 witness 以 JSON list 原值寫進私有 sidecar；
- bootstrap 的 provenance 只能從同一個已驗 closure 唯讀注入，不能由 caller 或 envelope 提供；
- current tree 由實拍 current HEAD 推出，並在兩次 sample 之間比較，不可拿 prospective `target.tree` 代替；
- Capture 的五欄不動。

### 7.5 沒有改變的結論

- R1、Q1、Q2、G1–G3 維持初版判斷。Q1、Q2 由 root 交給作者作為定點測試。
- 我沒有發現新的 Cloud 證據 bypass；Pi 的追蹤結論與我一致。
- 我不重複寫 root 工單已涵蓋的程式碼。
- 修正後需要做 delta 窄審，final matrix 等 bytes 凍結後再跑。
- loaded Environment 與 native baseline 仍是真實 gate。staging 已 TERMINATED、window key 已移除。

本 addendum 不授權 release、Permit、staging、formal、CI 或部署。

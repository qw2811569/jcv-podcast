# 獨立跨 family delta 審查：F1–F4 修正（`446acef` → `9c7621d`）

## 判定

| 項目 | 判定 | 一句話理由 |
|---|---|---|
| Spec compliance | **ACCEPT_NARROW_F1_F4_SOURCE** | R1–R4 都在原接點用最小改動修正，沒有新增 action、Permit、自動批准或原 baseline 寫入；F4 的 CI 成員資格由 `requiredCommands` 集合相等，加上每個指令都要在 log 中恰好出現一次來強制，不只是 workflow 字串存在。 |
| Task quality | **ACCEPT_NARROW_F1_F4_SOURCE** | Q1（parent-swap）與 Q2（真 adapter→trust→input→collect→seal 組合）已補上，被驗的方法本身沒有被 mock；R2、R3、R4 的反例改為 consumer 測試，SYNTHETIC 邊界都有標示。另有三項非阻擋觀察（§5）。 |

**接受範圍只有：** 下列 exact bytes 與本差分的修正。

| 檔案 | SHA256 |
|---|---|
| native_entry.py | `001ab927…3369a` |
| native_adapter.py | `ce844b95…374e6` |
| native_capture.py | `5a18ef90…df6fa` |
| native_trust.py | `262ca60c…557ef` |
| native_transaction.py | `9c4e919e…935e`（不變） |
| native_systemd.py | `b05ef68c…a5`（不變） |

另外包含 `.github/workflows/friday-operator-ci.yml` 的變更，以及三個測試檔。

**不在接受範圍：** final matrix、native CI 以 50 分鐘實跑、真正同 tree 的完整 CI、repin、approved baseline、loaded pins、release-plan reviews、native／staging／formal／deploy。這些都還是 gate，本審不預先簽署。`nativeAllowed`／`formal` 仍是 false，SOURCE28 不變。

## 1. 身分與範圍

- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`（`anthropic_cloud`）。本對話稍早由 `get_session` 回報 model 與 last served 都是 `claude-opus-5-5`。root 與 Pi 是 OpenAI，所以本審是跨 family 的審查，只限 source。
- 差分範圍：`446acef646f6ae94df8fc1aeb5a2bbcbf64fc684` → `9c7621d96a6ffa2263df0410c59fa2b55c937bd2`，取自 `origin/claude/p3-r2-c1-absence-uz7ct5`，共四個 commit：`0e100e1`（R1）、`dfb7cab`（workflow）、`9cc0490`（F4 policy）、`9c7621d`（R2–R4、Q1、Q2）。
- 我在 head 的 worktree 實算六個 SHA，與上表一致。
- 依據：Pi `5011a6b` 的報告、我在 `83104bd` 的 addendum，以及本差分全文。B4 與 R2 中沒有變動的部分不重審。
- **我實際做的：** 只做靜態閱讀，沒有跑測試、CI、VM 或 native。root 實跑的結果（capture 47／adapter 32／trust 42 PASS、0 skip，原 R1–R4 輸入重跑，parser 對 50／20／45／49／51 的結果）**以轉述記錄**；`F1-Pi-candidate-counterexamples-after.*`、`F1-R2-R4-root-receipt.json`、`local-launch-schema-after-R1-F4.json`、`F4-workflow-parser-after-policy.json` 在派工時尚未推上，所以我沒有讀到原件。

## 2. R1–R4：修正內容與第一個副作用

### R1：local 與 Cloud 分支怎麼分（`native_trust.py::_verify_reviews`）

- 只有 `launch.get("schema") == CLOUD_LAUNCH_SCHEMA` 才走 Cloud，而且必須是 claude，其他 provider 一律 `REVIEW_LAUNCHER_INVALID`。
- 其餘都走 local 分支，條件是 schema 不存在或恰為 `LOCAL_LAUNCH_SCHEMA="friday-operator-launcher/v1"`（也就是 SOURCE28 `release_gate.py:192-194` 的合法值），**且**沒有 `cloudRefs`。之後仍套用原本的四段 argv 與所有 binding。
- 未知 schema、或在 local 文件上夾帶 Cloud receipts，都是 kind confusion，會被拒絕。
- 新測試涵蓋：合法 schema 的 codex、claude、兩者都帶；schema-less 的對照；以及 kind confusion 的負例。
- **第一個副作用：** 無。拒絕發生在 `verify_release` 之內，早於任何 gate 或 Permit。

### R2：pin 的型別與 manifest 自身（`native_capture.py::_source_facts`，只在 strict 時生效）

- 被 pin 的檔案現在要求 `row["mode"] in ("100644","100755")`，Git symlink（120000）一律判為 drift。
- manifest 自身現在也比對：Git mode 必須是 regular，live 必須是 `type=="file"`，而且 live 的可執行位元要與 `100755` 一致。
- 正常路徑（`_current_source` 以 strict=False 呼叫）**沒有改變**，原本的 phase comparator 保留。
- 測試：`test_r2_pinned_git_symlink_vs_live_regular_is_source_type_drift` 重現 Pi 與 root 的原反例，現在是 GAPPED，三個 bool 都是 false，並有 `SOURCE_LIVE_CLOSURE_DRIFT`；`test_r2_manifest_own_live_type_and_mode_are_bound` 驗證 chmod 0755 之後 `closureExact` 變 false。
- **第一個副作用：** 只是私有 sidecar 的 O_EXCL 建立，結果標為 GAPPED，不會被當成 COMPLETE。

### R3：忙碌必須拒絕（`collect_candidate`）

- canonical 化之後，對 `snapshot` 的副本呼叫原本的 `_operator._idle`。它檢查：
  - services 不是 active、pid 為 0、cgroupPids 為空；
  - writers 的 proc、cgroup、gaps、locks 都為空；
  - `excludedOwnLease == lease`，候選情況下兩者都是 None，所以**沒有任何排除**。
- 只要拒絕，就是 `{"result":"REFUSED","reason":<static>,"document":None}`，public 結果為 BLOCKED／exit 3。
- coverage 演算法與 Capture schema 都沒動，foreign rows 沒有被刪。
- 若 `contracts.operator._idle` 不存在，fail-closed 為 `CANDIDATE_IDLE_CHECK_UNAVAILABLE`。正式的 `native_adapter._contracts()` 本來就帶 `operator=_operator`，capture 測試的 contracts 也補上了真的 R13 operator。
- 測試涵蓋：穩定的 foreign proc、cgroup member、active service（走真的 `_units` 再改 services），以及**真的私有 flock** 經真 `kernel_lock_audit` 讓 `writers.locks` 不為空。每個案例都斷言 BLOCKED、只有 sidecar、product state 前後相同。proc 與 cgroup 的 audit 是標示過的 spy。
- **第一個副作用：** 只有 refusal sidecar 的 O_EXCL 建立。

### R4：provenance 與 current tree

- **entry（`native_entry.verified_modules`）：** 用同一份已驗 closure 的 `bootstrap_raw`、`bootstrap_witness`、`raws`、`witnesses`，建立巢狀的 `MappingProxyType` `_BOOTSTRAP_PROVENANCE`，注入每個 pinned module。它不能由 caller 或 envelope 選取，也沒有新增 factory 或 path。
- **adapter：** 要求 provenance 存在，且 `files` 的集合等於 `_VERIFIED_BUNDLE`；否則在讀 policy 之前就以 `BOOTSTRAP_PROVENANCE_REQUIRED` 拒絕。provenance 寫入 policy 的 witness、bootstrap 的 path／rawSha／witness／artifactRoot，以及每個檔案的 sha 與 witness。
- **capture：** 候選路徑在每次 sample 中用 `rev-parse <observed HEAD>^{tree}` 取得**實拍的 current tree**，並納入兩次 sample 的 tuple 比較，不一致就 `CAPTURE_RACE`。sidecar 的 `current.tree` 取這個值；`input.witness` 保留原值。Capture 的五欄沒有改。
- 測試涵蓋：
  - 以 orphan branch 做 prospective commit，證明 `current.tree` 等於實際 base tree，並不等於 target tree；
  - 第二次 sample 的 tree 被替換時得到 `CAPTURE_RACE`；
  - entry 注入的 provenance 確實是唯讀。
- **第一個副作用：** 無新增；仍然只寫私有 sink。

## 3. Q1 與 Q2

- **Q1：** `test_q1_namespace_replaced_between_first_write_and_final_walk_is_not_sealed` 用真的 `_exclusive_write`，在 capture 寫入之後把 `candidates` rename 掉、換成新目錄，最後重新走目錄時得到 `CANDIDATE_SINK_CUSTODY`。新目錄是空的，product state 不變。被移走的舊目錄裡留有沒封存的診斷檔，這符合設計「保留、不採用」的要求。
- **Q2：** `FirstBaselineEndToEndTests` 沒有 mock 下列被驗的方法：真 adapter `first_baseline_candidate`、真 `trust.load_capture_host_policy`／`first_baseline_input`（包括真的 `git rev-parse` 驗 target）、真 `capture.collect_candidate`／`seal_candidate`、真 `recheck_*`。
  - 被禁止的 consumer 都設了 tripwire：verify_release、TrustedGate、derive_request、NativeCapture、NativeBackend。
  - 斷言內容：witness 原值流進 sidecar；`current.head` 與 `current.tree` 等於實際值；approved baseline 與 `.git/index` 的 bytes 和 inode 都不變。
  - 另有兩個負例：input 用相同 bytes 換 inode，得到 `FIRST_BASELINE_INPUT_DRIFT`；host policy 漂移，得到 `HOST_CONFIG_DRIFT`；兩者都在寫入 sink 之前拒絕，sink 保持空的。
  - **已宣告的 SYNTHETIC 邊界：** `_read_regular` 的 root custody 以 fixture UID 代替（仍讀真 bytes 與真 fstat）；`_secure_parents` 被略過；`_pure_git_preflight` 因容器的 `/etc/gitconfig` lfs 設定被略過；host metadata、peer、audit、manager 都是 spy。
  - 所以 Q2 證明的是組合與介面正確，**不證明** root custody 或 native。`_pure_git_preflight` 本身由 trust 的既有測試涵蓋。

## 4. F4 CI 成員資格

- **workflow：** 仍只有四個 job。friday-operator 的 timeout 從 20 改為 50，其他 job 維持 45。新增九個明確的步驟，都是 `python3 -I -B scripts/friday-operator/test_native_<suite>.py`；沒有 if、continue-on-error、sudo 或 filter。
- **trust policy：** `REQUIRED_COMMANDS` 加入這九個（總共十五個 native 指令）；`_workflow_jobs` 對 friday-operator 只接受 50。
- **成員資格不能被省略**，以下三道檢查各自獨立：
  1. descriptor 的 `requiredCommands` 必須與 `REQUIRED_COMMANDS` 集合相等，否則 `CI_REQUIRED_COMMANDS`；
  2. workflow 文字必須包含每個指令，否則 `CI_WORKFLOW_COMMAND_MISSING`；
  3. 最關鍵的一道：每個指令都必須在 friday-operator job 的 log 中**恰好出現一次** Run，在其他 job 中出現零次，否則 `CI_COMMAND_LOG_MISSING`。

  另外 `pythonCounts` 必須等於 log 中所有 `Ran N … OK` 的序列，而且 `OK (skipped=…)` 會被拒絕。所以只把指令放在註解裡、或在步驟裡跳過，都會在第 3 道或 pythonCounts 失敗。
- 新測試涵蓋：刪除 log、刪除 required、刪除 workflow 步驟，以及 timeout 20／45／49 和 other job 50 的負例。

## 5. 非阻擋觀察

- **N1：** R2 的型別檢查只在 strict（候選）路徑生效。正常 phase 路徑仍是 066 以來的比對方式，但它之後會把整份 catalog 與 approved baseline 做完整比較，型別不同會變成 `FULL_CAPTURE_DRIFT`。這是刻意保留的「正常路徑不變」，不是缺陷。
- **N2：** 9c 的本機時間顯示，九個 suite 中光 typed_restore 在 446 上就約 1314 秒。50 分鐘預算夠不夠、self-hosted runner 的使用者能否 0 skip 跑完 owned_lease 與 owner_observer 這類需要 owner 的 suite，都要靠真正同 tree 的 CI 證明。目前**待驗**，不能拿來當作綠燈。
- **N3：** Q1 失敗後，舊目錄留下未封存的診斷檔（`candidates.moved`）。這符合設計，但 root 日後安裝或清理時要知道它們永遠不是候選。
- 我在 `83104bd` 列出的殘留 gate G1、G2、G3（Cloud binding、post-report 的 model readback、argv witness）不在本差分範圍，維持不變。我不把它們說成 bypass，也不視為已完成。未來 root 的 publisher 仍須實際核對 Git binding，並在 report 之後讀取實際 model。

## 6. 結論

**ACCEPT_NARROW_F1_F4_SOURCE**，Spec 與 Quality 都是。範圍限於上表六個 exact SHA、workflow 與三個測試檔的這次修正。

這個 source-only 接受**不授權**未來的 Permit、release plan、staging、formal、CI 綠燈或 deploy。loaded Environment、approved baseline、PROPS12、full native、真正同 tree 的 CI、final matrix、repin 都仍待完成。root 正在另案評估的 staging service 準備設計不在 9c 之中，不算 9c 的缺陷，也不能用來預先安裝 N 或削弱 coverage。

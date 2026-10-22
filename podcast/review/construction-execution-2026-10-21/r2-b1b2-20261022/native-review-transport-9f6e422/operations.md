# Native operator-release 雙 review：transport 與 launcher 順序（只做操作準備）

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。本人不得當這次 release 的 reviewer，必須列入 `authorSessions`。
- **性質：** 只做靜態追蹤。沒有改 code、test、pin，沒有碰 VM、metadata 或 Root 環境，也**不**核准任何尚未觀察的 baseline。第四輪 CI（run 39776747044／39776747153）仍在跑，不能據此認定 CI 已綠，也不代表 staging 已可執行。
- **來源：** `git fetch --no-auto-maintenance` 後，以 `git archive 6dbfd958b15e9caa116cb55dcdbc94f8466c13f2` 讀取，tree `d335096b9ef9245b5066b49448a28c6843c3de61`（已核實）。
- **Native6 與 e35 完全相同：**

| 檔案 | sha256 前綴 |
|---|---|
| trust | `a8ab7605` |
| entry | `001ab927` |
| adapter | `ce844b95` |
| capture | `f6916b61` |
| transaction | `9c4e919e` |
| systemd | `20e345f3` |

- **承接：** `staging-first-baseline-operator-sequence.md` 與 `staging-seed-fixed-source-operations.md`，不重做。以下的行號都指 `scripts/friday-operator/native_trust.py`，SOURCE28 的指 `source/friday-r18-gates/release_gate.py`。

## 1. Subject、report 與 launcher 的實際契約

**Subject（`reviews.subjectRef`）。** 程式裡**沒有**名為 NativeSubject 的封閉 schema。consumer 只要求：
- 它是 vault 內的 JSON 物件（`_doc_ref` :411-414）；path 位於 vaultRoot 之下，不可在 `staging-service-prep`（`_validate_ref` :372-384）；
- `round` 是非空字串，`(target, tree, planDigest) == (source.head, source.tree, release.planDigest)`（:1026-1033）。

其他鍵**不檢查**。SOURCE28 舊 gate 的 `friday-operator-subject/v1` 有一組固定鍵（`release_gate.py:163-166`），但 native 路徑不呼叫它。

**Root 原稿要修正的地方：** 「不能塞額外 schema key」並不是 consumer 的限制，而是 Root 自訂的紀律。若要遵守它，建議 subject 只用**既有的名稱**，不發明新的 schema 字串：

| 鍵 | 值 |
|---|---|
| `round`、`target`、`tree`、`planDigest` | 必要 |
| `scope` | `"operator-release"` |
| `origin` | `"NATIVE"` |

加上**與 release descriptor 同名**的引用：`planFileSha256`、`reviewedPlanRef`、`baselineRef`、`baselineSemanticSha256`、`source`（或只放它的 `artifactRef`／`manifestRef`／`sourceManifestRef`）、`targetConfigRef`、`unitRefs`、`ci`、`hostConfigSha256`。

- 這些值在 descriptor 寫成之前就已確定。但 subject **不能**引用 descriptor 本身，因為 descriptor 含有 `reviews`，會形成循環。
- **交付格式從哪裡傳達：** Codex 的 subject 檔本身就是 brief（launcher 的 argv[3]＝`subjectRef.path`，:1084），launcher 另外會組裝共用的 context。scope 由 `scope`／`origin` 兩個值表達。報告的鍵要求寫在 Root 派工時的 brief 之外說明，或寫在 subject 中既有的 `scope` 語意裡。subject **不得**夾帶判決。

**report（`reportRefs`，每個 provider 一份）的必要值**（:1056-1061）：

| 鍵 | 值 |
|---|---|
| `provider` | `codex` 或 `claude` |
| `model_family` | `openai` 或 `anthropic` |
| `status` | `ACCEPT` |
| `runAllowed` | true |
| `round` | 與 subject 相同 |
| `scope` | `operator-release` |
| `origin` | `NATIVE` |
| `target`／`tree`／`planDigest` | 與 subject 相同 |
| `rawRef` | 等於 pair 的 rawRef，且 raw 的 sha 吻合 |

**誰負責什麼：**
- **Root 可以封裝的：** 身分欄位（provider、model_family、round、target、tree、planDigest、rawRef）。
- **必須由模型實際回報、寫在 raw 中的：** 判決 `ACCEPT`、`runAllowed=true`，以及接受的範圍是 operator-release。Root 只能**照實轉錄**；raw 沒有寫明的，就不能填 ACCEPT。
- 兩份 raw 的 bytes 必須不同（:1034-1036）。

**local launcher（Codex，`launcherRefs`）的必要值**（:1075-1088）：
- `schema` 不寫，或是 `friday-operator-launcher/v1`；不可有 `cloudRefs`；
- `provider=codex`、`model_family=openai`、`exit==0`；
- `round`、`report`、`rawRef` 等於 pair 的值，target、tree、planDigest 與 subject 相同；
- `argv` **恰為** `["bash","/home/chenkuichen/app/jcv-agent-bridge/scripts/launch-codex.sh","--local",<subjectRef.path>]`（:1078、:1084）。

**aggregate（`aggregateRef`）的必要值**（:1030-1042）：round、target、tree、planDigest，`status=ACCEPT`、`runAllowed=true`、`scope=operator-release`、`origin=NATIVE`；`reviews` 為兩筆 `{provider, report, launcher, rawRef}`，各自都是完整的 `{path,bytes,sha256}`。

**`appDeltaRefs`：** 只會被讀取並核對 sha（:1025），可以是空 list。它的語意是 app delta，**不應**挪用來放 transport manifest。

## 2. Dev 上的 Codex 與只讀 transport 副本

- **為什麼需要相同的 absolute path：** argv[3] 必須是 `subjectRef.path`，而這個 path 位於 **Stage 的 vaultRoot** 之下（:377-383）。所以要在 Dev 上執行 launcher，Dev 必須有一個**相同 absolute path** 的檔。
- **建立步驟：**
  1. 先確認 Dev 上這個路徑**目前不存在**；
  2. 由 root 建立**獨立目錄**，放入 exact-byte 的 subject 與 subject 內所列每個 Ref 的副本，設為唯讀（0444 檔、0555 目錄）。
- **這只是 transport：** native **不會**讀 Dev 的副本，`verify_release` 只在 Stage 讀原件，也就是原本的 FD、custody 與 witness（`_read_ref` :401-408）。Stage 的 vault 與 candidates 維持 root 0700，不放寬。Dev 上也不建立 host policy，不跑 native entry。
- **可審的映射：** Root 另外保存一份 transport 對照表，**作為 Root custody 證據，不放進 release**。每一列記錄：
  - Stage 原件的 `{path,bytes,sha256}`；
  - Dev 副本的 path、實際讀回的 bytes、sha 與 mode；
  - 在 Dev 上建立副本後，以 Dev 的 sha 等於 Stage 的 sha 作驗證。

  `launcher.argv[3]` 記的是同一個 path 字串，執行地點寫明是 Dev，**不得**寫成 Stage 執行。
- **憑證：** Dev 用自己的 Codex 憑證，不轉交。
- **launch-codex.sh：** 它在 P2 repo，**不在本 repo**，我沒有讀它的原始碼。Root 原稿所說的「單一 brief 檔、共用 context、redactor、`CODEX_LAST_MESSAGE`」，我**沒有獨立核實**，列為 UNKNOWN。
- **回收：** exit 碼、redacted 輸出、模型最後訊息（raw），都由 root 依實際結果寫回 Stage vault，成為 `rawRef`、`launcherRef` 與 `reportRef`。

## 3. 獨立的 Claude Cloud review

**前提：**
- 必須是新建的 session，不可以是本 session（`0129…`）或既有作者、審查 session（`014…` 等）。所有這些 session 都列在 `binding.authorSessions`，必須是非空 list，且不含 reviewer 本身（:1235-1237）。
- 現有的 code 審查都是 source-only，**不能**升格成 operator approval。

**argv 與 brief：**
- argv 恰為 `["claude","--model",<modelRequested>,"--cloud",<brief 內容>]`，不可有 `--print`／`-p`（:1185-1189）。
- brief 是**內容**而不是路徑：必須含換行、不可以 `/` 開頭，sha 等於 `creation.briefSha256`（:1190-1192）。
- brief 內必須逐字包含 subjectSha256、planDigest、round、target 與 tree（:1195-1196）。

**各份收據的鍵（集合必須完全相等，多一個或少一個都 fail closed）：**

| 收據 | 必備內容 |
|---|---|
| creation（`_CREATION_KEYS` :1107-1108） | at、sessionId（`session_…`）、`url == "https://claude.ai/code/"+sessionId`、`cliVersion == "2.1.306"`、**`sourceHead == target`**（:1197）、briefSha256、`mode == CLOUD_CREATE_MODE`、`nativeCreated` true、`exit` 0、`terminalSession` 正整數（PTY）、modelRequested、`noLocalInference` true、sourceAcceptance（:1175-1184） |
| message（:1109、:1199-1206） | `--print` 到**既有** session 的 ACK；`nativeResponse` 恰為 `{ok:true, session_id, url}`，url 以該 session 的 URL 加 `?` 開頭；exit 0 |
| sessionRef（`_MODEL_KEYS` :1110-1111、:1208-1212） | `lastServedModel` 是實際 served 的 `claude-…`，不是 alias；`environmentKind == "anthropic_cloud"` |
| environmentRef（:1112-1116、:1137-1151） | 兩種已觀察的投影之一（status tier 或 progress），`currentBranches` 是 dict |
| reviewBindingRef（`_BINDING_KEYS` :1117-1119、:1222-1233） | 綁定的 session、round、target／tree／planDigest；`subjectSha256` 等於 Stage subject 的實際 sha；`base` 必須是 SHA40 且**不等於 target**（:1227），也就是 full diff 的基準（建議為 before 的 HEAD）；`fullDiffRef` 可讀；`reportBranch` 必須出現在 environment 的 `currentBranches` 中；`reportBlob` 等於 raw bytes 的 git blob sha1，也就是說 **raw 必須是該 session 實際提交到 Git 的 report 檔原樣** |

- **時間順序**（:1214-1219）：message、session、environment、binding 都必須晚於 creation，而 binding 必須晚於其他三份。

**evidence branch 的 transport：**
- consumer **不檢查**證據如何傳輸。但 `creation.sourceHead` 必須等於 target（:1197），所以 Cloud session 必須在 **target 6db… 上建立**。若在 evidence branch 的 HEAD 上建立，會被拒為 `CLOUD_SUBJECT_MISMATCH`。
- **可行的做法：**
  1. session 在 6db 上建立；
  2. brief 中列出獨立 evidence-only branch 的名稱與 full commit SHA，以及每個 `原 absolute Ref.path → evidence branch 中的 path → full sha256`；
  3. 模型自己 fetch 真 bytes 並逐一比對 sha；
  4. report 提交到 session 自己的 `reportBranch`。
- 目標 source branch 6db 維持凍結。evidence branch 只放可公開審查的原件；含有 secret 或 host 私有資料的 Ref 不可放上去，若因此少了某個 Ref，就列為 review 範圍的缺口，不可以摘要代替。

## 4. 最小先後順序

| 階段 | 動作 | 前提或負責人 |
|---|---|---|
| **A. 在 Root TTY 之前** | `source` 欄位：已知 rows 7413、821238692 bytes、tar.gz 286077986 bytes，sha `c76e1244…`；manifest507 `e6cb5011…`；SOURCE28 `6e78ef80…`；NATIVE-SOURCE36 `0a551f83…` | 已知值，可先準備 |
| A | 同樹完整 CI 的 `ci` Refs | 要等第四輪 CI 全部 terminal 且通過，**目前尚未** |
| A | Dev 上的 Codex launcher 是否可用、憑證、目標 path 是否空閒；Claude CLI 2.1.306 與 PTY 主機 | 都 **UNKNOWN**，必須先實際驗證 |
| A | evidence-only branch 的命名與推送權限 | **UNKNOWN** |
| **B. 在 Root TTY 窗口內（3600 s）** | 開 F5 fixture → candidate → 核准 baseline → 用真 snapshot 組 plan、planDigest、reviewedPlan → 寫 subject | **planDigest 依賴實際的 baseline**，所以 subject 只能在窗口內產生，不能提前 |
| B | 製作 Dev 副本與 transport 對照表，將 subject 與 Refs 推上 evidence branch | 在 subject 寫成之後 |
| B | 同時發動 Codex local 與 Claude Cloud；回收原件 → report、launcher、raw → aggregate → descriptor → index append → apply → restore → close | 依 `staging-first-baseline-operator-sequence` 的既有規則 |
| B | 剩餘時間少於 300 s 時，不開始新的 review 或 apply | 時限 |
| B | 同一個 Root TTY 持有 fixture，並負責 close；review 逾時或失敗就停在該 gate，依既有規則停止並讀回 | 不補造任何結果 |

**UNKNOWN（不捏造）：**
- Stage 的 vaultRoot、subject、Refs 的實際 path；
- round 的值；
- 會被核准的 baseline 與 planDigest；
- Codex 的 exit 與 raw；
- Cloud 的 session ID、served model、branch、commit；
- launch-codex.sh 的實際行為；
- 兩份 review 能否在窗口內完成。

**風險：** 兩份模型 review 都必須在同一個 3600 s 窗口內完成，時間很緊。這是**操作上的風險**，不是新 gate。若時間不夠，結果是 HELD／停止並讀回，不能放寬。

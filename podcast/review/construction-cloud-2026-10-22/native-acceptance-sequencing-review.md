# Native acceptance 排序審查（唯讀準備，非 source review、非 native 驗收）

審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。前一輪由 `get_session` 回報的模型是 `claude-opus-5-5`。本輪只讀 repo 原件，沒有接觸任何主機、VM、CI 或模型，也沒有改程式、測試、pins 或 workflow。

依據的 bytes：`285f7fc` 的六個 production 檔。本輪 SHA 與 `47e4369` 已接受的 exact 六 bytes 相同，`native_entry.SOURCE_SHA256` 也等於 `SOURCE.json` 的實算 `6e78ef80…efae`。

root 在隔離 WIP 已做的 36／507 repin，我**沒有看到**那個 commit，所以只能引用 root 的說法，不能獨立確認。

## 0. 前提與界線

- root 已指出：舊 NativePrivate activation-retire fixture 錯把「單獨 LoadUnit 後 inactive UUID 物件會留著」當前提。真 GetUnit 在 `run_unit_reference` 之前已經是 NoSuchUnit。production 正確地拒絕了過時的 loaded 前提。**這不是 production regression**，修的是 fixture，由實作 worker 在 final matrix 之後處理。
- 原 `SOURCE.json` 的 `nativeAllowed:false`、`formal:false` 是原件的不變條件，不是 native 入口的總開關。`native_entry.validate_bundle` 反而**要求**這兩個值是 false（`native_entry.py:121-124`）。
- 以下不重複寬範圍 source review，也不宣稱 native、環境或模型驗收。

## 1. 第一個完整 baseline：現有程式**沒有**可用的取得路徑

### 1.1 code-supported path：無

| 現有入口 | 實際行為 | 能不能產出第一個 baseline |
|---|---|---|
| `native_entry.py inspect` → `host_session` | `trust.load_host_config` 要求 `releaseRefs` 非空（`native_trust.py:243`）；接著 `verify_release` 在建 Capture 前就要讀 `baselineRef`，並驗 no gaps、semantic SHA、`plan.before==baseline.snapshot`，以及 source／CI／reviews 全套（`native_trust.py:885-939`，呼叫點 `native_adapter.py:721,727`）。 | 不能。inspect 本身需要一份已含 baseline 的 release。 |
| `NativeCapture(config, contracts, release)` | 建構子用 `_baseline(release)` 找已驗 baseline，找不到就 `APPROVED_BASELINE_REQUIRED`（`native_capture.py:54-68`）；並要求 baseline 的 `receipt.policySha256` 等於 host policy（`:805-806`）。 | 不能。 |
| `NativeCapture.inspect()` | 只回 receipt 的 hash／metadata／gaps（`native_capture.py:851-878`），**不輸出 Capture 文件**。 | 不能，它只給 hash。 |
| `_RealReader.read(phase, baseline)` | 唯一會組出完整五欄 Capture dict 的程式（`native_capture.py:614-780`）。但它需要 phase：source summary 的三個 exact bool 是拿 `phase.source` 比對算出的（`:455-461`）；`_observed_lease(phase.lease)`（`:519`）；N allowance 會讀 `phase.unitBytes`。它是 private 方法，沒有 CLI／entry。 | 沒有入口；而且 phase 只能從 baseline 推出。 |
| 原 R14 `native_collector.py inspect` | 固定舊 `IDENTITY`（jcv-dev）和 `TARGET`（`:21-23`），一律加上固定 gaps（`:424, :446`），只印出 receipt（`:503-519`）。 | 不能。結果必有 gaps，`_complete` 會拒絕（`native_adapter.py:49-54`）。 |

### 1.2 已觀察的原件不相容（只引用，不擴大）

Pi native-facts §3A（root `ACCEPT_NATIVE_FACTS_WITH_LIMITS`）的觀察：原 `systemctl show -p` 十二欄命令在 dev systemd 255.4 上，對缺席 service 少兩欄（LastTriggerUSec、NextElapseUSecRealtime），對 timer 少兩欄（MainPID、ControlGroup）。原 `_unit_state` 的十二欄條件因此必定 `UNIT_PROPERTIES_INCOMPLETE`。

這只是 dev 原命令的觀察，**不證明**正式 baseline 無效，也**不證明**新 reader 與原 collector 等值（Pi §3B／§3C）。

### 1.3 真正的循環前提

這不是 hash 的循環：policy hash 已排除 `releaseRefs`（`NATIVE-INTEGRATION.md` §9）。問題出在取得順序：

1. release descriptor 需要 `baselineRef`、`baselineSemanticSha256`，以及 `planDigest`（plan 的 `before` 必須等於 baseline snapshot）。
2. reviews 綁定 `planDigest`（`native_trust.py:938` 的 `_verify_reviews(..., doc["planDigest"])`）。
3. host config 必須已有 `releaseRefs`，現有入口才跑得起來（`native_trust.py:243`）。
4. 現有任何入口都需要先有 1–3，才能讀主機。

所以**缺的是**：一個在 release 存在之前，以 bootstrap 驗證過的 bytes 唯讀產出完整五欄 Capture，並寫入 vault 的 baseline 取得入口。它對應的資料路徑有三段：

- 沒有 `releaseRefs` 的 host policy；
- 沒有 baseline 時的 phase 來源；
- baseline 文件寫入 vault 的 sink。

`NATIVE-INTEGRATION.md:42` 只規定 baseline 「is never computed from the first live capture and then declared approved」，**沒有**規定第一個 baseline 怎麼取得。合約本身也沒有覆蓋這一步，這是規格上的缺口。

**不在本報告做的事：** 我不寫這個入口，也不建議 wrapper。新增入口會改動 native closure，需要新的 source review、pins 和 owner 對「第一個 baseline 如何產生、誰批准」的解釋（見 §4 O1）。

## 2. allLoadedPins 與 deadline lane：逐一追常數

### 2.1 常數鏈

- 原 collector：`LANES` 有 11 個，包含 `DEADLINE='friday-cards-deadline'`（`source/friday-r14-collector/native_collector.py:24-25`）。adapter 用原 R13 的 `LANES = OLD_LANES + (DEADLINE,)`（`friday_operator.py:23-26`）。
- Reader `_units` 一定把 `jcv-podcast@friday-cards-deadline.service` 列入要觀察的名稱（`native_capture.py:563-566`）。
- 只有 `LoadState=='loaded'` 的 row 才讀 Environment 和 pins：
  - 讀 pins：`native_capture.py:597-605`；
  - Environment 只來自 loaded object：`native_systemd.py` E1。
- `allLoadedPins=set(loaded)==set(C.LANES)`（`native_capture.py:768`）。
- `_complete` 要求 coverage 全部為 true，而且沒有 gaps（`native_adapter.py:49-54`）。
- `validate_plan` 另外要求 baseline 的 `pins.loaded` 包含全部 LANES，且每個值都等於 disk pins（`native_adapter.py:251-253`）。

### 2.2 tracked unit 裡誰會讓 deadline 實例被載入

`deploy/systemd-user-formal/` 中，只有 `jcv-podcast-friday-cards-deadline.timer` 有 `Unit=jcv-podcast@friday-cards-deadline.service`（grep 結果），而這個 timer 正是 B3 要安裝的 N。其他 lane 的 service 實例因為各自的 timer 已 loaded 而被帶入。

template `jcv-podcast@.service` 本身沒有 pin 的 Environment。pins 來自 host 的 `pinFile`，它不在 repo，**我沒有看過**。

### 2.3 已有的觀察

dev 唯讀 GetUnit `jcv-podcast@friday-cards-deadline.service` 的結果是 "not loaded"（`coverage-getunit-dev-native.json`）。同一份檔案也標明 `approvedBaselineObserved:false`、`formalVmObserved:false`。

**推論界線：** 依 tracked unit 和 dev 觀察，在 N 不存在的主機上，誠實的不載入觀察**預期**會得到 `allLoadedPins=false`，結果是 `D1_CAPTURE_INCOMPLETE`／`BASELINE_PINS_INVALID`。但 staging 或正式主機可能有我沒看到的 drop-in 或其他引用，所以**不能說不可能**。這是缺少的觀察，不是已證明的事實。

### 2.4 不違反現有決定、可能合法的情形

1. **真主機觀察到實例本來就 loaded。** 例如 host 上有既存、已記錄的引用；而且它不是 active/failed，否則 `_idle` 會拒絕（`friday_operator.py:260-264`）。這種情況下程式不需要改。
2. **另一個獨立記錄並批准的安裝步驟。** 在 baseline 之前，用 operator 以外的安裝讓 manager 有正當引用，例如事先 enabled 的 N timer。但這等於在 operator 之外做 B3 的目標變更，並且讓 baseline 走 `timers==LANES` 這條分支：`validate_plan` 允許這種情況（`native_adapter.py:244-246`），但 N 就不再是 missing 形狀，`unit-reference-acquire` 分支不會出現。**這需要 owner 決定，不是工程可以自行選的路。**
3. **明確排除的做法：**
   - 用 LoadUnit／RefUnit 當 getter（Pi native-facts §4 為 REJECT；owner decision 的 `notApproved`）；
   - 把 disk pins 抄成 loaded pins；
   - 把 `allLoadedPins` 改為 true；
   - 修改 Capture／coverage 語意。

## 3. B3 staging 完整入口（D1）的前提與最小順序

### 3.1 現在、在 wholeNative 未證時可以做的事（不碰主機、不需授權）

| # | 動作 | 現有命令形狀 | Done |
|---|---|---|---|
| A1 | final frozen 4c matrix（作者 Cloud 正在跑，不平行重跑） | `python3 -I -B scripts/friday-operator/test_native_<suite>.py`，以 owner clear-groups 方式執行（同 Pi C1-R3 §6） | 每個 suite exit 0、0 skip，source before/after SHA 相同；環境失敗照實標註 |
| A2 | NativePrivate activation-retire fixture 修正（只改 fixture） | 同 A1，加上 root 私有 UUID 入口 | production 六 SHA 不變；修正前後的原始 log 都保留 |
| A3 | 原回歸 | `python3 -I -B scripts/friday-operator/run-checks.py` | 結果與既有 SOURCE28 一致 |
| A4 | CI membership 盤點（只看，不改） | `.github/workflows/friday-operator-ci.yml:47-60` 只有 run-checks 和六個 native 入口 | 由 root 決定是否把 owner_observer、typed／restore_canonical 等列入 `requiredCommands`。這是 workflow 變更，不歸本審 |

### 3.2 需要 root／owner 授權的順序（每一步都依賴前一步）

1. **S1 真主機唯讀觀察（缺少的觀察；需授權的 staging 讀取窗口）。**
   - 沿用 `coverage-getunit-dev-native.json` 既有的命令形狀：`sudo -n setpriv --reuid=<owner uid> --regid=<owner gid> --clear-groups /usr/bin/busctl --address=unix:path=/run/user/<uid>/bus --json=short call org.freedesktop.systemd1 /org/freedesktop/systemd1 org.freedesktop.systemd1.Manager GetUnit s jcv-podcast@friday-cards-deadline.service`。這只用 GetUnit，不呼叫 Load 或 Properties。
   - 同時記錄 repo 的 `.git` 是真目錄，不是 worktree 的 `.git` 檔，否則 Reader 會 `GITDIR_UNSAFE`（`native_capture.py:251-253`）。
   - Done：收據寫明 host、uid、systemd 版本、exit 和 stderr。
2. **S2 OWNER 解釋 O1／O2（見 §4）。** 必須等 S1 結果出來才能決定。
3. **S3 第一個 baseline 取得入口（工程缺口，見 §1.3）。** 必須依 O1 派工；寫成之後要走新的 source review 與 repin。在那之前**不可以**手工組 baseline，也不可以把 synthetic fixture 放進 vault。
4. **S4 依序產生的物件：**
   - 以 final candidate 固定 source／tree；
   - 同 tree 跑完整 CI（`friday-operator-ci.yml` 只在 push 到 main／migration 分支或 `workflow_dispatch` 時觸發，`:3-27`；由 root 操作），取得 `ci.*Refs`；
   - S3 產出 baseline 放進 vault，算出 `baselineSemanticSha256`；
   - 寫 plan，`before` 必須等於 baseline snapshot；
   - reviewedPlan；
   - 兩個 family 的 reviews，綁定 `planDigest`；
   - release descriptor（`scope:'staging'`，keys 見 `native_trust.py:30`）；
   - host config 的 `releaseRefs`（`HOST_KEYS`，`native_trust.py:29`；vault 必須 0700、與 repo 同一個 filesystem，`:255-266`）；
   - `/etc/jcv-podcast/friday-bootstrap.json`，以及 `/opt/jcv-podcast/friday-operator/<name>/` 下 root-owned 的 36 個檔（`native_entry.py:15-16, 169-178`）。

   **review family 的解釋：** release_gate 要求 codex/openai 與 claude/anthropic 的 actual provider，加上 launcher 的 exit0／argv 證據（`NATIVE-INTEGRATION.md:46`）。Claude Cloud session 能不能滿足「既有 launcher」證據，需要 owner／root 解釋；`progress.md` 只記錄了 user steering 改用 Cloud，沒有寫到 release_gate 是否接受。
5. **S5 D1 staging 實跑（必須以 root 身分、`-I -B` 執行）。** 先寫 envelope：apply／inspect 用 `{"release":<id>,"plan":{…}}`，restore 用 `{"release":<id>,"transaction":<txid>}`（`native_entry.py:210-214`）。
   - **inspect**：`python3 -I -B /opt/jcv-podcast/friday-operator/<name>/native_entry.py inspect --plan <envelope> --plan-sha256 <envelope 原始 bytes 的 sha256> --release <id>`。
   - **負例**（都必須 `status:BLOCKED`、exit 3，且沒有任何 mutation）：
     - 錯的 `--plan-sha256` → `PLAN_SHA256_MISMATCH`；
     - envelope 多一個 key → `REQUEST_ENVELOPE_SCHEMA`；
     - 不在 `releaseRefs` 內的 release → `RELEASE_UNKNOWN`；
     - 從 repo checkout 執行 entry → `FIXED_ARTIFACT_ENTRY_REQUIRED`。
   - **正例**：同一個形狀改用 `apply`，預期 COMMITTED。
   - **回退**：`restore`，預期 RESTORED。
   - 結束後停機，讀 TERMINATED（`docs/superpowers/plans/2026-10-21-b3-native-backend-completion.md:54`）。
   - **觀察提醒（不是 bug）：** baseline semantic 包含 timers 的 `lastTrigger`、unitProperties 的 `LastTriggerUSec`、`NextElapse`、`InvocationID`。從取 baseline 到 apply 之間，只要有 lane 被觸發，就會 `APPROVED_BASELINE_DRIFT`（`native_adapter.py:685`）。staging 預設停機有助於避免，但仍需安排一個安靜的窗口。

現在主機上沒有 bootstrap／host／artifact。照 `native_entry.py:228-229`，這時跑任何 action 都會得到 `NATIVE_TRUST_WIRING_NOT_PROVISIONED`：先讀 plan 檔，再遇到缺檔的 FileNotFoundError。這只是「尚未 provision」的負面證據，不能拿來驗收。

## 4. 需要 OWNER 解釋的事項 vs 缺少的觀察

| 編號 | 類型 | 問題 |
|---|---|---|
| M1 | 缺少的觀察 | staging／正式主機上，N 不存在時 `jcv-podcast@friday-cards-deadline.service` 是否被正當引用而 loaded，以及 `pinFile` drop-in 的位置與內容。 |
| M2 | 缺少的觀察 | 新 reader 在真主機的完整雙 sample Capture，以及它與原 collector 是否等值（Pi native-facts §3B 未證）。 |
| O1 | OWNER | 第一個 approved baseline 由哪個入口產生、由誰批准。現有合約沒有寫，也不能從第一次 live capture 直接宣告 approved。 |
| O2 | OWNER（只在 M1 為 not loaded 時才需要） | N 尚未存在時，deadline lane 的 loaded pin 要用什麼正當證據證明。可能的選項只有 §2.4 的 1、2；「改 coverage」和「Load getter」已被排除。 |
| O3 | OWNER／root | Claude Cloud session 能不能算 release_gate 的 claude/anthropic launcher 證據。 |

## 5. 下一張工單（建議）

- **負責：**
  - root：S1 讀取、S4 打包、S5 執行；
  - owner：O1／O2／O3；
  - 實作 worker：A2，以及 O1 之後的 S3；
  - 跨 family 審查：S3 source，以及 S4 的 plan／release。
- **依賴：** A1 → A2 → S1 → O1／O2 → S3（新 source 經 review 與 repin）→ CI → S4 → S5。O3 必須在 S4 的 reviews 之前定案。
- **Done：**
  - S1 有原始收據；
  - O1／O2／O3 有逐字的 owner 決定檔；
  - S3 通過 source review，六個以上檔案的 SHA 已重新 pin；
  - 同 tree CI 全綠；
  - D1 的 inspect、負例、apply、restore 都有原始 JSON；
  - 停機後讀到 TERMINATED。
- **拒絕條件：**
  - 任何一步以 synthetic、fixture 或手工組成的 baseline 進 vault；
  - 用 Load／Ref 當 getter；
  - 把 `allLoadedPins` 或 coverage 改成 true；
  - SOURCE28、Capture、Permit、FD、inode 或 activation 決定被改；
  - 從 worktree（`.git` 是檔案）做 full capture；
  - CI 有 skip，或 tree 混版。
- **回退：**
  - S1 到 S4 都是唯讀，或只寫 vault 文件，可以原樣丟棄；
  - S5 若 apply 出問題，只用既有的 `restore` envelope；
  - 結果是 `HELD_REQUIRES_OWNER` 時交給 owner，不刪 marker，也不重送。

## 6. 本報告的限制

- 只做靜態閱讀，沒有觀察任何主機、VM、CI 或 systemd。
- root 隔離 WIP 的 repin commit 我沒有看到。
- `docs/superpowers/plans/2026-10-20-p3-completion.md` 不在這個 repo（`progress.md` 有引用它），所以沒讀。
- 我沒做 native、環境或模型驗收；final matrix 仍是 PENDING。

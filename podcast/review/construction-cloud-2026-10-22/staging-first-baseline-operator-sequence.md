# Staging first baseline：操作接線順序（僅操作準備）

- 作者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`（跨 family 獨立審查者，非 implementer）。
- 對象：root `origin/p3/b3-r2-completion-20261022` @ `04b52be`。六個 native 檔 SHA 前綴：

| 檔案 | SHA 前綴 |
|---|---|
| adapter | `ce844b95` |
| capture | `f6916b61` |
| entry | `001ab927` |
| systemd | `9de4ced5` |
| transaction | `9c4e919e` |
| trust | `c4f41f57` |

- 性質：本文只是**靜態閱讀 source 後整理出的操作順序**。我沒有執行任何步驟，沒有碰 VM、CI、metadata，也沒有派模型。所有 `<…>` 都是**尚未觀察的值**，只能由 root 在 host 上實際觀察後填入，不能猜。
- 舊的 `native-acceptance-sequencing-review.md`（F1 之前寫的）結論不沿用。
- 本文不是 release、approval、CI 綠燈、staging 或 formal 的證明。

---

## 1. 安裝依賴與順序（全部由 root 安裝，不新增 CLI 或 wrapper）

**1. Artifact 與 bootstrap**（`native_entry.py:15-18,140-158`）
- artifact 目錄：`/opt/jcv-podcast/friday-operator/<ARTIFACT_ID>/`，內容是 `SOURCE.json`、`NATIVE-SOURCE.json`、六個 `NATIVE_FILES`，以及 SOURCE28 原件。
- `/etc/jcv-podcast/friday-bootstrap.json` 的鍵必須恰好是 `{"schema":"friday-native-bootstrap/v1","artifactRoot":"<上述目錄>","files":{<name>:<sha256>…}}`。
- 這兩者都必須是 root 擁有、不可變。`<ARTIFACT_ID>` 與各檔 SHA 依 repin 結果填入，**目前尚無 installer 或 publisher**（見 §3 缺口 G7）。

**2. 固定 host policy**：`/etc/jcv-podcast/friday-host.json`（`native_trust.py:23,29,235-299`）
- 鍵集合恰為 `HOST_KEYS`：schema repo home owner identity origin shared sharedHelper peerReceipt peerMaxAgeSec unitDirs unitInstallDir pinFile configPath producer markerPath protected aliases vaultRoot releaseRefs。
- 各鍵的要求：

| 鍵 | 要求 |
|---|---|
| schema | `friday-native-host/v1` |
| owner | `{name:<OWNER>,uid:<非0>,gid:<非0>}` |
| identity | staging 固定為 `{"name":"jcv-staging","project":"jcv-code-dev-20261005","instanceId":"3948745368206475401"}`（`native_systemd.py:2611`） |
| shared | `{revision:<int>0>,stateSha256:<64hex>}` |
| peerMaxAgeSec | 1..86400 |
| protected | 恰 6 筆 `rel→sha256` |
| producer | Ref，path 必須是 `<REPO>/podcast/.tmp/post-close/producer.lock` |
| markerPath | `<REPO>/podcast/data/.production-tick.lock` |
| sharedHelper／peerReceipt | Ref |
| vaultRoot | 0700，與 repo 同一個檔案系統，不與任何 scope 重疊 |

- F5 另外要求 `unitInstallDir == <HOME>/.config/systemd/user`，且這個目錄必須在 `unitDirs` 之中；`pinFile` 必須位於該目錄下某個合法 drop-in `.d/*.conf`（`native_systemd.py:2665-2685`）。
- **releaseRefs：** capture／F5 路徑允許空的 `{}`（`native_trust.py:305`）。release 路徑（`load_host_config`，`:299`）必須是非空的 `{<SAFE_ID>:{path,bytes,sha256}}`，而且不可指向 `candidates/`。

**3. Vault**（root 預先建立；程式不會 mkdir）
- `<VAULT>/candidates/`：root(uid 0)、0700、與 vault 同一個 st_dev，不可與 repo／home／unit／pin／config／marker／aliases 重疊。
- `<VAULT>/first-baseline-input.json`：`{"schema":"friday-native-first-baseline-input/v1","target":{"head":"<40hex>","tree":"<40hex>"}}`。head 必須是 owner repo 中既存的 commit，且其 tree 恰為所列值（`native_trust.py:346-360`）。
- `<VAULT>/staging-service-prep/`：F5 journal 的命名空間，root custody（`_PREP_NAMESPACE_OWNER=0`）。

**4. Owner Git**
- `<REPO>` 必須有真實的 `.git` **目錄**（不可是 gitfile），由 owner 擁有。
- 執行時不帶任何 `GIT_*` 環境變數（否則 `GIT_ENV_UNSAFE`）。
- `<REPO>/deploy/vm-runtime-manifest.json` 需存在（F5 會讀）。

**5. Timer 現況**
- `OLD_LANES` 十個 timer 維持既有狀態（`friday-r13-operator/friday_operator.py:24`）。
- N（`jcv-podcast-friday-cards-deadline.timer`）**必須不存在**。adapter 只接受 timer 集合等於 OLD_LANES 或 LANES（`native_adapter.py:244`）。
- 服務實例：`jcv-podcast@friday-cards-deadline.service`。template 為 `<HOME>/.config/systemd/user/jcv-podcast@.service`，必須通過 F5 v1 closed parser。**真實 template 能否通過，pending**（我先前的 S1 probe 顯示 v1 parser 會拒收真實 template；之後是否已修正，以 root 對真檔實跑的結果為準）。

---

## 2. 同一個 root REPL 路徑（v3 strict check/close 設計不重開）

在 `sudo` 的真實 root 下執行 `/usr/bin/python3 -I -B -i`，cwd 為 `/`，不帶 `GIT_*`：

```python
import runpy
entry = runpy.run_path('/opt/jcv-podcast/friday-operator/<ARTIFACT_ID>/native_entry.py')
modules = entry['verified_modules']()                        # bootstrap 閉包驗證與注入
contracts = modules['native_adapter']._contracts()
policy = modules['native_trust'].load_capture_host_policy(contracts=contracts)   # _CapturePolicy
fixture = modules['native_systemd'].prepare_staging_deadline_fixture(policy)    # 3600 s 一次凍結
fixture.check()                                              # 只讀、不續期
# 在同一個 fixture 持有期間，於另一個 root 終端以原 entry main 跑 candidate inspect（下方）
fixture.close()                                              # 至多一次 own Unref
```

- **Candidate inspect** 透過原 entry `main`（`native_entry.py:216-233`），不經 wrapper：
  ```
  python3 -I -B /opt/jcv-podcast/friday-operator/<ARTIFACT_ID>/native_entry.py inspect \
      --plan <ENV> --plan-sha256 <sha256(ENV bytes)> --release __FIRST_BASELINE_CANDIDATE__
  ```
  其中 `<ENV>` 的 bytes 恰為 `{"release":"__FIRST_BASELINE_CANDIDATE__","candidate":"friday-native-first-baseline/v1"}`。
- **輸出：**
  - 產物只有 `<VAULT>/candidates/fb-<32hex>.capture.json` 與 `.sidecar.json`，狀態永遠是 UNREVIEWED。
  - 程序結束碼：0 表示 sealed，3 表示 BLOCKED。
  - 這一步不建立 gate、Permit、WAL 或 session（`native_adapter.py:723-744`）。
- **C1 實作狀態：** 在 `9de4ced5` 中，`close()` 已有 FENCE 訊息（`native_systemd.py:2987,3785`），但 grep 找不到 v3 的 SCM_RIGHTS watch handover。`04b52be` 的 commit 訊息是「C1 implementation dispatch」。所以 F5 的實際執行必須等 C1 v3 實作完成並通過獨立複審。**目前 pending**。

---

## 3. Candidate 成功後的資料依賴順序（只用現有 consumer 接受的欄位）

| # | 資料 | 現有 consumer 與必要欄位 | 現有 publisher |
|---|---|---|---|
| 1 | 核准後的完整 canonical Capture（`baselineRef`） | `verify_release`（`native_trust.py:1271-1281`）：Ref 不可位於 `candidates/`；需通過 `Capture(**doc)` 與 `guard._validate`；`contract_gaps` 必須為空；`sha256(guard._semantic)` 等於 `baselineSemanticSha256`。 | **無**（G1：candidate 審核後搬到核准命名空間的步驟） |
| 2 | Plan 與 envelope | 恰 12 欄：before target package_sha operator_sha reviewed_plan_sha target_config unit_shas changed_paths backup_upper_bytes lease_token deadline_enabled deadline_active（`friday_operator.py:56`；`_plan_data` `:417`）。envelope 為 `{"release":<ID>,"plan":{…}}`，且必須已正規化（`:439`）。綁定關係見表下。 | **無**（G2：plan、reviewedPlan、targetConfig、unit 檔 producer） |
| 3 | Reviews：同 subject 的 Pi 加新的 Claude operator-release brief | `REVIEW_KEYS`：subjectRef aggregateRef reportRefs launcherRefs rawReportRefs appDeltaRefs（`_verify_reviews` `:1018`）。條件見表下。 | Pi 一側的 launcher／raw Ref 打包器未確認；Claude 的 cloud receipts 加 root binding **沒有 collector**（G3） |
| 4 | CI Refs | `CI_KEYS`：runRefs jobRefs checkoutRefs treeRefs logRefs workflowRefs requiredJobs requiredCommands pythonCounts allowedSkipCase（`_verify_ci` `:916`）。四個 job（fast、friday-cards、bug45、friday-operator）必須都是 completed；log 必須帶有 `p3-checkout-witness.py` 的 header、rows 與 seal（`:826`）。 | **無**（G4：從 API 拉 run／job／raw log 存入 vault 並算出 Ref 的 collector） |
| 5 | Release descriptor | `RELEASE_KEYS`（`:30`）。條件見表下。 | **無**（G5） |
| 6 | Host index append | 在 `friday-host.json.releaseRefs` 加入 `<ID>:{path,bytes,sha256}`，只能 append。改動後 policySha 會變，所以 descriptor 的 `hostConfigSha256` 必須在 append **之後**計算。 | **無**（G6）。以上加上 G7（artifact／bootstrap installer），共七項缺口 |

**表內未展開的條件：**

- **#2 Plan 綁定：**
  - `before` 等於 baseline 的 `snapshot`；
  - `target` 等於 `source.head`；
  - `reviewed_plan_sha` 等於 sha256(reviewedPlanRef bytes)；
  - `target_config` 等於 sha256(targetConfigRef)；
  - `unit_shas` 涵蓋 UNITS 三個，各自等於 sha256(unitRefs)；
  - `deadline_enabled` 與 `deadline_active` 都必須為 true（adapter `validate_plan`）。
- **#3 Reviews 條件：**
  - aggregate 需為 `status:"ACCEPT"`、`runAllowed:true`、`scope:"operator-release"`、`origin:"NATIVE"`，並綁定 `(target,tree,planDigest)`；
  - 必須恰好兩組，provider 為 codex 對應 openai、claude 對應 anthropic；
  - Claude 一側使用 `friday-native-cloud-review-launch/v1`，`cloudRefs` 恰為 creationRef messageRef sessionRef environmentRef reviewBindingRef，CLI 版本為 `2.1.306`（`:1095-1160`）；
  - **目前的 source-only 審查 session（包括本 session）不構成 operator-release 證明。**
- **#5 Release descriptor 條件：**
  - `schema` 為 `friday-native-release/v1`，`scope` 為 `staging`；
  - 須在 `notBeforeUtc` 與 `notAfterUtc` 之間；`permitTtlSec` 介於 1..3600；
  - `hostConfigSha256` 等於 policySha；`planFileSha256` 等於 sha256(envelope)；`planDigest` 等於 `_digest(plan)`；
  - `source` 恰為 SOURCE_KEYS，`unitRefs` 恰為三個 UNITS；
  - `recovery` 為 `{allowed,notAfterUtc,scope:"only-owned-cas"}`（`:1240-1300`）。

**順序與停止條件：**
- 順序是 1 → 2（plan 需要 baseline snapshot 與 source.head）→ 4（CI 必須在同一個 source tree 上完成）→ 3（review 綁定 planDigest 與 tree）→ 5 → 6。
- 若現有 Root API 或 helper 找不到對應的 G1–G7 producer，那就是**操作待辦**。不擴寫成新的 code gate，不要求本人重新批准，也不補造任何 approval、CI、model、status 或 ID。

---

## 4. 3600 s 視窗、apply／restore、失敗時的保全

**時間視窗：**
- `prepare_staging_deadline_fixture` 凍結單一 monotonic deadline，等於 now + 3600（`native_systemd.py:3851-3858`），之後不延長、不重開。
- **操作規則：**剩餘時間少於 300 s 時，不再開始新的 apply 或 review。CI（§3 #4）必須在進入視窗**之前**完成，不能邊跑邊等。

**Apply：**
```
native_entry.py apply --plan <ENVELOPE> --plan-sha256 <sha256(ENVELOPE)> --release <ID>
```
- envelope 鍵恰為 `{release,plan}`，`release` 必須等於 `--release`。
- 成功時回傳 `{"status":"COMMITTED","transaction":<txid>}`（`native_adapter.py:677-705`）。
- 失敗時進入 `_recover`，只回收自己擁有的 CAS。

**Restore：**
- 需要新的 envelope 檔，內容為 `{"release":<ID>,"transaction":"<64hex txid>"}`，同樣用 `--plan`、`--plan-sha256`、`--release` 傳入。
- 原 apply envelope 的 bytes 由 `load_transaction` 從 `<VAULT>/transactions/<txid>` 取回，並重跑 `verify_release`（`native_adapter.py:746-753`；`native_transaction.py:483`）。所以 release 的 `notAfterUtc` 與 `recovery.notAfterUtc` 必須涵蓋 restore 的時點。

**保全規則（成功與失敗都適用）：**
- **WAL：** `<VAULT>/transactions/<txid>` 不可刪、不可改。重跑不刪鎖（CLAUDE.md）。
- **連線：** fixture 被拒時進入 `HELD_REQUIRES_OWNER`，連線仍在 `_PREP_HELD` 中物理持有。程序結束碼為 3，root REPL 不得結束。Unref 結果不明時記為 `UNKNOWN_PARTIAL`，絕不重送。
- **RELEASED** 只在下列全部成立後才算：觀察到確切的 UnitRemoved、兩次 NoSuchUnit 讀取、jobs／FS／epoch 檢查都通過，最後 reap。
- **N 不存在：** apply 前後都必須用唯讀方式確認 N timer 仍不存在。
- **Shutdown：** 只能在 `close()` 回到 RELEASED 之後才關閉 REPL。若卡在 HELD 或 LOST，就停在原處，交由 owner 處理。

**Pending（全部尚未觀察）：**

- **C1 v3：** 實作與複審。
- **真實 host 值：** `<ARTIFACT_ID>`、`<OWNER>`、`<HOME>`、`<REPO>`、`<VAULT>` 與 pin SHA。
- **真實 template：** 是否能通過 v1 parser。
- **CI：** 四個 job 的實跑 log，以及 check_run 的對映。
- **Producer：** G1–G7。
- **Review：** Pi 與 Claude 的 operator-release 審查。
- **staging 實際結果：** candidate、apply 與 restore 的實際執行結果。

在這些觀察之前，任何 repo、check 或 timer 狀態都不代表 staging 已經可以執行。

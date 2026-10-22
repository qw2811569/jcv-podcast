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
- **修訂紀錄：** 本版依 Root 全文閱讀後提出的意見，更正前版 `d7fbad2`（保留作歷史）的六處事實錯誤：
  1. index append 與 `hostConfigSha256` 的關係；
  2. CI 的實際時序；
  3. 各階段 N 的狀態；
  4. 已修正的 parser 問題；
  5. HELD 時自訂的停留規則（已刪除）；
  6. REPL 與 `entry.main` 的 module map 關係。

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
- apply 之前，N（`jcv-podcast-friday-cards-deadline.timer`）**必須不存在**（各階段 N 的狀態見 §4）。adapter 只接受 timer 集合等於 OLD_LANES 或 LANES（`native_adapter.py:244`）。
- 服務實例：`jcv-podcast@friday-cards-deadline.service`。template 為 `<HOME>/.config/systemd/user/jcv-podcast@.service`，必須通過 F5 v1 closed parser。template 與 manifest parser 的缺口已在 `1e6cce5` 修正，root 也已對原 bytes 實跑：`r2-b1b2-20261022/F5-manifest-bound-controlled.json` 中，真 80123 bytes 的 manifest（sha256 `4b1943bf…`）以 0644 受控 fixture 讀取，結果為 PASS。真開發 worktree 中的 manifest 權限是 0664，被拒絕的原因是 custody 正當拒收，不是 parser 不通。這是已關閉的 source 問題，不重開；**只有實際 staging 安裝檔仍是 pending**。

---

## 2. 同一個 root REPL 路徑（v3 strict check/close 設計不重開）

在 `sudo` 的真實 root 下執行 `/usr/bin/python3 -I -B -i`，cwd 為 `/`，不帶 `GIT_*`：

```python
import runpy
entry = runpy.run_path('/opt/jcv-podcast/friday-operator/<ARTIFACT_ID>/native_entry.py')
modules = entry['verified_modules']()                        # bootstrap 閉包驗證與注入
contracts = modules['native_adapter']._contracts()           # 由同一個 verified_modules map 產出
policy = modules['native_trust'].load_capture_host_policy(contracts=contracts)   # 同一 map 的 _CapturePolicy
fixture = modules['native_systemd'].prepare_staging_deadline_fixture(policy)    # 3600 s 一次凍結；opaque，保持存活
fixture.check()                                              # 只讀、不續期
rc = entry['main'](['inspect', '--plan', '<ENV>', '--plan-sha256', '<sha256(ENV bytes)>',
                    '--release', '__FIRST_BASELINE_CANDIDATE__'])   # 原 parser 路徑
# ……§3／§4 的後續步驟，fixture 持續存活……
fixture.close()                                              # 至多一次 own Unref
```

- **`modules`、`contracts`、`policy` 與 `fixture` 都來自同一個 `verified_modules()` map。**
  - 這條路徑不從可寫 source 匯入 module，不新增 dispatcher，也不 monkeypatch `verified_modules`。
  - `fixture` 是 opaque 物件，整個流程中必須保持存活。
- **Candidate inspect 走原 entry `main` 的 argparse 路徑**（`native_entry.py:207-233`），呼叫形狀如上方 `entry['main']([...])`。
  - `main` 每次都會自己呼叫 `verified_modules()`，重新驗證 bootstrap，並產生**另一份** module map。
  - 不可為了讓兩邊共用同一份 map，而把它 override 成 lambda。
  - 所以 `main` 用的 module object 與上方 `modules` **不是同一個**。
- 也可以在另一個 root 程序中跑原 CLI：
  ```
  python3 -I -B /opt/jcv-podcast/friday-operator/<ARTIFACT_ID>/native_entry.py inspect \
      --plan <ENV> --plan-sha256 <sha256(ENV bytes)> --release __FIRST_BASELINE_CANDIDATE__
  ```
  那是另一個程序、另一份 module object，不是 REPL 中的同一份。
- 上述兩種寫法中，`<ENV>` 的 bytes 都恰為 `{"release":"__FIRST_BASELINE_CANDIDATE__","candidate":"friday-native-first-baseline/v1"}`。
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
| 6 | Host index append | 在 `friday-host.json.releaseRefs` 加入 `<ID>:{path,bytes,sha256}`，只能 append。`hostConfigSha256` 綁的是**穩定 policy digest**：`_policy` 會先 pop `releaseRefs` 再計算（`native_trust.py:220-223`），所以追加 index 不會改變它，descriptor 與 index 之間不存在 hash 循環。真正會改變的是 raw SHA 與完整 host read witness。F5 的處理順序見表下。 | **無**（G6）。以上加上 G7（artifact／bootstrap installer），共七項缺口 |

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
  - `hostConfigSha256` 等於穩定 policy digest（不含 `releaseRefs`）；`planFileSha256` 等於 sha256(envelope)；`planDigest` 等於 `_digest(plan)`；
  - `source` 恰為 SOURCE_KEYS，`unitRefs` 恰為三個 UNITS；
  - `recovery` 為 `{allowed,notAfterUtc,scope:"only-owned-cas"}`（`:1240-1300`）。
- **#6 Index append 時 F5 的處理：**
  - holding 期間先驗證這次 append 合法，並 durable 記下 `INDEX_ADVANCE`（`native_systemd.py:3595`）；
  - 之後改用最後看到的 raw 與 witness；
  - close 起點之後 strict freeze，不再接受新的 advance。

**依賴資料與實際時序要分開看：**
- **依賴資料：**
  - baseline（#1）、確切的 source／tree 是 plan（#2）的輸入；
  - reviews（#3）綁定 `(target,tree,planDigest)`；
  - CI（#4）綁定 `source.head`／`tree`；
  - descriptor（#5）引用以上全部；index（#6）引用 descriptor。
- **實際時序：**
  1. **視窗之前：**
     - 凍結確切的 source／tree；
     - 長 CI 在這個 tree 上跑完；
     - CI Refs（G4）先準備好；
     - artifact 與 bootstrap（G7）安裝完成。
  2. **開 3600 s fixture 之後：**
     - 跑 candidate inspect；
     - 用真實的 baseline snapshot 完成核准 baseline（G1）與 plan（G2）；
     - 跑兩個 operator-release review（G3 與 Pi）；
     - 寫出 descriptor（G5）並 append index（G6），由 F5 記 `INDEX_ADVANCE`；
     - 依序 apply → restore → close（見 §4）。
  3. **視窗內不再等長 CI。**
- 若現有 Root API 或 helper 找不到對應的 G1–G7 producer，那就是**操作待辦**。不擴寫成新的 code gate，不要求本人重新批准，也不補造任何 approval、CI、model、status 或 ID。

---

## 4. 3600 s 視窗、apply／restore、失敗時的保全

**時間視窗：**
- `prepare_staging_deadline_fixture` 凍結單一 monotonic deadline，等於 now + 3600（`native_systemd.py:3851-3858`），之後不延長、不重開。
- **操作規則：**剩餘時間少於 300 s 時，不再開始新的 apply 或 review。CI（§3 #4）必須在開 fixture **之前**，就在確切凍結的 source／tree 上完成。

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
- **連線：**
  - fixture 被拒時，依 source 進入 `HELD_REQUIRES_OWNER`，連線仍在 `_PREP_HELD` 中物理持有。
  - LOST 與 `UNKNOWN_PARTIAL` 都如實記錄；Unref 不重送。
  - 守住真 holder 與原受控復原的界線。
- **RELEASED** 只在下列全部成立後才算：觀察到確切的 UnitRemoved、兩次 NoSuchUnit 讀取、jobs／FS／epoch 檢查都通過，最後 reap。不假造 RELEASED，也不在現在自動 Unref。
- **N 的各階段狀態**（對應原 CLI 既定的 apply → restore 順序，不改測試目標）：
  - **apply 前：** N 不存在。
  - **apply 成功後：** 觀察到經批准的 N，包括磁碟、manager 與 activation 三方面。
  - **fresh restore 完成後與 F5 close 時：** 才證明 N 不存在，以及後續的 GC。
  - 原本不變的 baseline 全程保留。
- **停止：**
  - 依既有 staging 的停止預設，最後必須停止 VM，並讀回 TERMINATED。
  - 若當時真有未解的復原，如實記錄並交接。
  - 本文件不授權摧毀 holder，也不承諾任何尚未執行的關機。

**Pending（全部尚未觀察）：**

- **C1 v3：** 實作與複審。
- **真實 host 值：** `<ARTIFACT_ID>`、`<OWNER>`、`<HOME>`、`<REPO>`、`<VAULT>` 與 pin SHA。
- **實際 staging 安裝檔：** template、pin 與 manifest 尚未安裝，也沒有觀察過（parser 問題已關閉）。
- **CI：** 四個 job 的實跑 log，以及 check_run 的對映。
- **Producer：** G1–G7。
- **Review：** Pi 與 Claude 的 operator-release 審查。
- **staging 實際結果：** candidate、apply 與 restore 的實際執行結果。

在這些觀察之前，任何 repo、check 或 timer 狀態都不代表 staging 已經可以執行。

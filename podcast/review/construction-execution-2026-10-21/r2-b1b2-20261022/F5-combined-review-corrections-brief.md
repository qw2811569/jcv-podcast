Root 已 FULL read/apply Pi F5 original-source review，REVISE；independent Claude d07eecf亦 REVISE F5 / ACCEPT CI workflow source。以下兩全文請作同一次 F5窄修清單；Root三項同點反例已先交，不是叫你回退549/b4已修部分。F6保持你的最小proc iterator實作，另待獨立差分審。請按現碼判斷每項是否已修，有具體反證可指出，不以欠native當bug。
Root採納Pi R1-R8及Claude S1-S5，去重：原模板parser、full proc/kernel idle、Ref後host after fence、close最後已收到signals/epoch/refs/drift不得Unref、合法N activation記錄而service真正執行sticky拒、strict release/baselineRef、prep namespace在_validate_artifact_ref同樣先拒、RELEASED sink failure不得留下HELD、backup hardlink合法ctime處理、不讀私有全域也能取Ref後失敗opaque handle、事件ledger超過128要完整持久化。Root另已證真manifest80123超64KiB必拒，與上列合併修。
新增必要窄ownership：你可改native_trust._validate_artifact_ref及其測試補相同prep namespace前讀拒；不改別的release/gate政策。
R3close host fence可用既有sealed prep協定的封閉資料/原RO witness/監聽與parent recheck；不加caller callback、driver、任意selector或新CLI。不可能原子化所有外部世界，至少已可觀測的FS/metadata/source/signal反例必在相應mutation前拒；Ref後不可封falseREADY。
Claude S2：只在prep私有持有FD身分處理合法backup硬連結造成ctime不可逆；原SOURCE28/canonical/交易CAS/FD/inode/witness不改。仍驗同(dev,ino,mode,uid,gid,size,mtime)+同FDraw/freshpath/parent；不是廣泛忽略外來變動。
Root正補CI實際checkout head/tree/full rows/job身分讀回，四job會明列PR head checkout；既有完整M1所有tests保持。Root只持有workflow/CIwitness與之對應M1_FAST_SHA256常數接線，請先不要觸那一個常數；你其他trust變更照常，不回退Root變更。最後整合再給exact freeze，現在不重跑22分鐘matrix。

--- PI FULL REVIEW sha256 399f045c25eb16212ef6c5d429347471e8f070c17a2ab76caf4bd2f83d057e5f ---
# F5 exact source 審核

## 判定：REVISE

Subject：`3daa37a..5e0b93f6ca98b266c6a1c33b759ca1b85131a89e`。以下是 F5 實作缺陷，不重開 F1–F4 或已接受設計；也不因 Root 尚未交 TTY/native 證據而退件。

本 worker 僅讀封包，未執行任何命令、測試、VM、CI 或安裝。完整讀過工單、Pi 設計、C1–C4、獨立設計、exact diff、四份完整 source（systemd/trust/entry/operator）、兩份 tests 及作者報告。作者報告的測試數字不是本審實跑結果；其 raw logs 不在本包。下列最小重現均為**交主責新增／執行的反例**，不是宣稱已跑出的收據。

### 精確 bytes

| 封包檔 | task_read 回報 SHA256 |
|---|---|
| `exact-F5-diff.patch` | `6a5738fe3eb19e913a2738ee40129e86a1501d792824572b4a0ba24d0a4f5e46` |
| `native_systemd.py` | `168da4e6af40d820c6ad1cb8c37ac21fa3f9c63d59a0953f8197f220a5ac481e` |
| `native_trust.py` | `272a6975004a23cf328ecf83fc1ec4f0131770b0293d3281be6081797932c729` |
| `test_native_unit_reference.py` | `842943debd118a2e76c26a628541a059dfea0261c0d8f6c9ddba517c92494fd9` |
| `test_native_trust.py` | `f17e1d20c3e19aa0d1198ba3e428fe52cc89074f1181e70ca9bd862d7cf7ea87` |

以下 production 路徑均相對 repo 的 `scripts/friday-operator/`；以函式及精確語句定位，不杜撰工具未提供的行號。

## 必修發現

### R1 — P1：v1 parser 把原模板必要的非 Environment `%i` 一併拒絕

**位置：** `native_systemd.py::_prep_expected`：

```python
if key not in _PREP_ALLOWED[section] or not value or '%' in value:
    _fail('PREP_FILES_UNSUPPORTED')
```

這不是只拒絕 Environment specifier，而是所有 directive 的 `%` 都拒絕。包內 `independent-approved-design.md` §1 已明列實讀 tracked 原模板：`Description`、三個 `Exec*`、`StandardOutput/StandardError` 含 `%i`，而四個 Environment 是靜態值。已接受的 v1 是拒絕 **Environment** specifier，不是拒絕這個原模板形狀。

**錯誤路徑：** 正常原模板 → `_prep_host` → `_prep_expected` → `PREP_FILES_UNSUPPORTED`，尚未 spawn／Ref。不能把這個可從 source 證明的矛盾一律列作「等 native 看 parser 能否通」。

**同點最小重現：** 沿現有 `TEMPLATE_TEXT` 只把 Description 改成 `Description=JCV %i`，或加入 `ExecStart=/usr/bin/true %i`；其餘 pin/digests 不變，直接呼 `_prep_expected`。現碼必拒。補以原受審模板 exact bytes 的正例；不要叫 Root 改掉原模板來迎合測試。封包沒有該模板完整 raw bytes，故本審未替其 actual SHA 簽字。

**tests 為何漏掉：** 正例模板是 `/usr/bin/true` 加單一靜態 lane Environment；specifier 負例只測 `Environment=LANE=%i`，沒有原模板的非 Environment specifier 正例。

### R2 — P1：first Ref 前的 idle proof 沒有 writer／完整 proc/kernel audit

**位置：** `native_systemd.py::_prep_idle` 及 `_prep_host`／`StagingDeadlineFixture._recheck` 的唯一 idle 呼叫鏈。

`_prep_idle` 只核 marker、含 `jcv-podcast` 的 cgroup、producer inode 在 `/proc/locks` 是否出現；沒有 argv、repo writable FD、PID/startTicks 穩定性或其他 kernel locks 的完整採集。讀 `/proc/<pid>/cgroup` 的 OSError 直接 `continue`，locks 也沒有 oversize 拒絕。其回傳的 `producerLocked:false` 不是完整 writer/lease proof。

**錯誤路徑：** 普通 shell/cgroup 中的程序持有 repo 的 O_WRONLY/O_RDWR FD，沒有 producer lock/marker → `_prep_idle` 回乾淨 → first Ref 仍可送出。這違反工單的 first Ref 前 P3 idle／原 writer-audit 不新增 exemption；稍後 candidate 四 audit 會阻擋，不能追回已發生的 prep mutation。

**同點最小重現：** 在現有 custody fixture 的 `repo` 建一個普通檔，以真 `O_RDWR` 保持 FD，再 `prepare()`；不用 mock `_prep_idle`。現碼沒有任何讀 fdinfo 的路徑，會走原正例並送 Ref。另加真子程序 argv 含 `podcast/tools/`、非 producer 的相關 kernel lock、受控 proc 讀取 gap 負例。RO product FD 正例及 writable FD 負例應經**原 audit consumer**分別證明，不能清空 audit rows 或加 holder whitelist。

**tests 為何漏掉：** custody 正例雖用真檔案 FD，並沒有接真 proc-audit consumer；目前 idle 負例主要是 marker。作者的「不排除 writer」不等於已實作會發現 writer。

### R3 — P1：Ref 後沒有 host after boundary；close 的 host proof 又停在送命令前

**位置：** `StagingDeadlineFixture._acquire` 收 READY 後只 `_identity()`、`_record('READY',...)`；`check()` 的 `_recheck` 在 child request 前；`close()` 的 `_prep_host_check` 第二次則在已收到 RELEASED **之後**。

child payload 沒有 host custody/inventory witness，也沒有在最終 child boundary 完成後向 parent 取得封閉的 host 重驗確認。它能驗 bus，卻不能代替原 template/pin/config/manifest FD、metadata、policy/source 的 after 驗證。

**錯誤路徑 A：** parent precheck 完成 → Ref/兩次 typed 讀期間檔案或 metadata 漂移 → child properties 仍是舊 cache → parent 封 READY。工單明列 post-Ref metadata/FS race 不得 READY。

**錯誤路徑 B：** parent close precheck 完成 → child 同步讀期間 host 漂移 → Unref 已送 → parent 才發現 FS 差異、回 UNKNOWN_PARTIAL。這不是要求的「已可觀測的 close 前 drift，Unref=0」。

**同點最小重現：** 沿 custody 正例包一層 `self.bus.reference`，先呼原 reference，再以真 write 改 template/config，保持 synthetic loaded row/Environment 不變。`prepare()` 現會封 READY；下一次 check 才拒。close 則在 child `bus.jobs()`／property 讀取鉤子改同檔，會看到 Unref 已發生。還應在同點注入 metadata／bootstrap witness drift。

**修正界線：** 補真正的 before/after 及 close 協定內 custody fence／監聽；不要把 expected 改成新檔案、新 pins，也不要只在 RELEASED 後核 FS。

### R4 — P1：最後 ListJobs 可已處理到衝突 signal，但 Unref 前沒有再 drain／檢 callback error

**位置：** `native_systemd.py::_prep_release` 尾段：

```python
_prep_zero_jobs(bus.jobs())
bus.removed.clear()
_deadline_check(deadline)
state['unref'] = True
cookie = bus.unref(_PREP_SERVICE)
```

真 `_ManagerBus.jobs()` 用 `_call`／`_array`，兩者不檢 `callback_error`。同步 sd-bus call 可以 dispatch signal；`_SDBus.subscribe` 把 watch 的拒絕存進 `callback_error`。最後 jobs 回空，不代表沒有已完成的短命 job；這裡既不 `drain()` 也不檢 error 就呼 `unref`，而 `unref` 的 `_call` 也不在 mutation 前檢它。

**同點最小重現：** 擴充現有「第 5 次 jobs 越 deadline」測試：在第 5 次 jobs 注入已完成 target `JobNew`/`JobRemoved`，令真 callback-equivalent 設 `callback_error=Refused('SYSTEMD_JOB_CONFLICT')`，ListJobs 仍回 `[]`、deadline 不變。synthetic `drain` 必模擬真 adapter 遇 callback_error 就 raise。現碼最後不 drain，會送 Unref；應為 Unref=0 並保持連線。另測最後 jobs 期間已觀察到 epoch/Refs 漂移。

這不是要求證明不可觀測 ABA，而是不能忽略程式**已收到**的衝突。現有 deadline 負例只推 clock；`PrepBus.drain()` 是 no-op，剛好消除了這個關鍵 consumer 行為。

### R5 — P1：持有期間合法 N timer activation 會永久毒化 holder，restore 後也無法 close

**位置：** `_PrepWatch.job`：

```python
if self.strict or unit in (_PREP_SERVICE, _PREP_TIMER):
    _fail('SYSTEMD_JOB_CONFLICT')
```

READY 後雖設 `strict=False`，N 的合法 StartUnit/StopUnit job 仍必 raise；真 bus 保存 `callback_error`，之後每次 drain 都失敗。這違反設計 §5／工單：持有期正常 B3 reload/N activation 走原 Permit/WAL，holder 此時記 raw events，不把合法變化永久當 cleanup 禁令。

**錯誤路徑：** prepare → 原授權 apply 啟動 N timer（遠未來 calendar 仍有 timer start job，不需 service 執行）→ 原 restore 完整回 acquisition 狀態並 GC N → prep close 讀 queued JobNew → 永久 `SYSTEMD_JOB_CONFLICT`、Unref=0。即使不在交易中呼 check，也只是延到 close 才讀到，不會解決。

**同點最小重現：** READY 後向有真 callback-error 語意的 bus 注入 N JobNew/JobRemoved，恢復零 jobs、N absent、原 properties/Environment，再 close。現碼必保持失敗。不能用 Start/Stop 真 deadline service 或提早 close prep 來規避；需分清交易持有期 ledger 與 acquisition/close 嚴格窗口。

**tests 為何漏掉：** `test_watch_is_strict_until_ready_then_records_and_fails_on_target` 反而把這個不合契約的永久 target 拒絕寫成期望；lifecycle 正例完全沒有經過合法 N activation 的事件歷史。另 `_PrepWatch.take()` 每次只取 128 筆，最後 RELEASED 沒有完整 flush，亦須補超過單批事件的完整持久化測試，不能把剩餘 ledger 留在將退出的 child。

### R6 — P1：index advance 接受三欄假 release，沒驗 strict release shape 或 baseline namespace

**位置：** `native_systemd.py::_prep_policy_holding` 新 Ref body 只驗 `body.get('schema')`／`id`／`scope`。

C2 明列新增 descriptor 必為 strict `friday-native-release/v1` schema，且 `baselineRef` 不得在 candidates/prep。現碼不要求 `set(body)==trust.RELEASE_KEYS`，也沒有讀/驗 `baselineRef`。因此缺 baseline、未知 key、baseline 指向候選或 prep 都能成為已接受 index。

**同點最小重現：** 現有 `test_holding_policy_accepts_only_append_only_staging_release_index` 的 `release()` 正是只產生 `{schema,id,scope}` 三鍵；這個現有正例本身就證明假 descriptor 被接受。再分別附 `baselineRef` 指向 `vault/candidates/x` 或 `vault/staging-service-prep/x`，更新正確 bytes/SHA，現碼仍可接受並推 seen。

**修正界線：** 用完整閉合 descriptor shape 與 baseline Ref scope 校驗，不要求 prep 驗 plan/CI/reviews/timewindow，也不發 Permit。不要以「正常 verify_release 日後會拒」免掉 C2 的明列 index scope。

已做對的部分是：比較基準用 `ctx['seen']`，CHECK/CLOSE_INTENT durable 後才推進，acquisition private witness 留在紀錄；這些應保留。

### R7 — P1：正常 source artifact consumer 繞過 prep namespace 拒絕

**位置：** `native_trust.py::_verify_source` → `_verify_artifact` → `_validate_artifact_ref` → `_open_regular`。

新增拒絕只放在 `_validate_ref`；`_validate_artifact_ref` 是另一條獨立 validator，仍接受 vault 第一段為 `staging-service-prep` 的路徑。於是正常 source.artifactRef 會打開 prep namespace；其後即使 tar parsing 拒絕，也已違反「所有正常 Ref consumer 不可讀 prep」的隔離。

**同點最小重現：** 用 bytes=1／有效 SHA 的 Ref 指向 `/root/vault/staging-service-prep/x`，呼 `_validate_artifact_ref`，現碼返回 Path 而非 `REF_PREP_NAMESPACE`。再以 `_open_regular` sentinel 接 `_verify_artifact`，可證明已進入 reader。若放的是其他 valid archive，更不能靠 JSON/tar 格式偶然不同作隔離。

**tests 為何漏掉：** 名稱為 `test_prep_namespace_refs_are_refused_by_every_vault_ref_consumer`，實際只測 `_validate_ref`／`_read_ref`，沒有 `_validate_artifact_ref`／真 source artifact 路徑。請 Root 確認此必要窄 trust 修補的 owner/scope，不能因原作者只列 `_validate_ref` 就宣稱完整 consumer 已覆蓋。

### R8 — P1：最終 RELEASED journal 失敗會留下假的 HELD 狀態；sink 測試未覆蓋 mutation 後故障

**位置：** `StagingDeadlineFixture.close` 最後：

```python
receipt = self._record('RELEASED', 'RELEASED', ...)
self._teardown(reap=False); self._state = 'RELEASED'
```

這段在前面的 exception-to-UNKNOWN_PARTIAL 保護之外。到此 child 已 close bus、GC proof 回來、parent `wait()` 已 exit 0；若 RELEASED 的 open/write/fsync/readback 失敗，exception 直接離開，`fixture.state` 仍是 `HELD`，未 `_keep_held(UNKNOWN_PARTIAL,...)`，host FD/journal/control cleanup 亦未完成。這是 source 可確定的狀態錯報，不是 native pending。

**同點最小重現：** custody 正例準備好後，在 journal `append` 只對 `stage=='RELEASED'` 注入 OSError／PREP_JOURNAL，其餘 phase 真 append；呼 close。會觀察單次 Unref、child 已退出，卻 `fixture.state=='HELD'`。另在 UNREF_SENT／READY／CHECK 各 phase 注入 partial write/fsync/readback 失敗，核對真 stage、不可重送及可存取 handle。

不應把此例誇大為已證第二次 Unref：下一次 `_identity` 通常會先發現 child 死亡；問題是第一次失敗返回時已錯報 HELD。必須在已送 Unref 後的所有失敗路徑立即鎖成 UNKNOWN_PARTIAL/LOST，不能要求 caller 再 call 一次才更正。現有 sink 測試只有 schema、collision、parent swap，沒有這些 phase fault injection。

## 窄範圍已核對、應保留的實作

- 公開三方法沒有 caller unit/VM/path/bus/expected/deadline override；固定 service、固定 staging 三元組、3600 秒 deadline、fresh link-local metadata/no proxy/Google header/bounded reads。
- `_prep_context` 沿 injected 同 map 的真 `_CapturePolicy` type 與 bootstrap recheck；沒有 source-tree root fallback。C1 TTY/runpy 接線由 Root 交，不以尚無 transcript 當 source 缺陷。
- 新 payload 在原 sealed-reference-child exact discriminator 分流，舊 timer validator／allowlist／before／missing branch 的差分沒有放寬，沒有新增正常 CLI action 或 candidate mutation。
- template/pin/config/manifest 及 immediate parents 確有 no-follow O_RDONLY 持有及同 FD/fresh path 比對；這是 RO custody 的 source 證據，**不是**原四 audit 已過。
- service observer 使用 typed Service MainPID=0 與完整 Environment；absence 是 prep-specific 雙 NoSuchUnit，不造 canonical missing service row。
- same child connection／own sender-only Refs／manager epoch／bus inode 與 frozen deadline、後序 exact UnitRemoved cookie＋雙 nonloading negative 都有實作；R3/R4/R5 指出的是尚未閉合的實際邊界，不是要求另開任意 transport。
- journal 有 exclusive0600/no-follow/fullwrite/file+dir fsync/readback/hash chain；尚不足以由此推論 phase failure、完整 nested schema 或完整事件持久化都已驗。

## 測試層級與後續驗收

目前 custody tests 明確替換 root、metadata、bootstrap、trust reader、spawn 及 `_identity`；thread-backed child 未經真正 demotion、SO_PEERCRED、四 seals、/proc child FD 身分鏈。這種標為 synthetic 的分層是合法的，但作者的 synthetic positive 不能證明 production 前提全部可達。尤其上面 R1/R4/R5/R6/R7 展示了正例 fixture／mock 消掉關鍵真 consumer 或接受了錯誤預期，不能用表面 PASS 反駁。

**建議主責：先加入上述反例並修 source，複審及重 pin 後才凍結最後矩陣。** 可在正確非零 owner、非正式 checkout 跑：

```text
python3 -I -B scripts/friday-operator/test_native_unit_reference.py PureTests StagingServicePrepPureTests StagingServicePrepCustodyTests
python3 -I -B scripts/friday-operator/test_native_trust.py
```

Root 整合 portable MEMBERS 後再跑 `python3 -I -B scripts/friday-operator/test_native_ci.py`；整份約22分鐘 matrix／run-checks／same-tree CI 依 Root 最終凍結指令**只跑一次**。不要現在重跑全檔 root/native selectors，也不要讓 portable CI 執行 NativePrivateTests 的 Start/Stop。

仍待 Root 真 native 證明：固定 installed artifact/TTY context、fresh staging metadata、完整 search domain、實際 loaded Environment 順序/Refs、原 proc/FD/cgroup 四 audit、合法 B3 持有期及 restore 後仍同 sender、N 在 prep 存活時 GC、service close 的後序 GC/雙 negative、原 baseline FD/inode/bytes 保全與最後 TERMINATED。缺完整模板原件、collector/adapter 全文及 raw 測試收據，這些沒有猜作已過，也沒有把待驗本身當退件理由。

**權限界線：** 本報告只是 OpenAI/Pi source review；Root/Pi 同 family，不能冒跨 family 簽字。即使後續改為 ACCEPT_NARROW_F5_SOURCE，也不授 operator-release、Permit、native、CI、VM、formal 或部署。本輪不改碼、不改 schema/gate/coverage、不要求偽 missing row、不預裝 N、不跳過 FD/inode，也不新增 driver。

--- INDEPENDENT CLAUDE FULL REVIEW d07eecf ---
# 獨立跨 family 窄 source 審查：F5 staging deadline service prep（`3daa37a` → `5e0b93f`）與 root CI workflow

## 判定

| 項目 | 判定 | 一句話理由 |
|---|---|---|
| F5 Spec compliance | **REVISE** | 有三個阻擋的契約衝突：(S1) 固定 v1 parser 拒絕**既有真 template**；(S2) 持有 FD 的 custody 比對包含 ctime，B3 prepare-backup 一定會讓 close 失敗；(S3) 持有期間只要有命名 N 的 job，bus 就永久錯誤，合法的 B3 N activation 之後無法 close。另有兩項 C1–C4 未落實：(S4) prepare 在 Ref 後失敗時，handle 沒有交給 root；(S5) C2 的 descriptor `baselineRef` namespace 沒檢查。 |
| F5 Task quality | **REVISE** | pure 與 custody 測試的覆蓋面大，但 template fixture 沒有 `%`（`test_native_unit_reference.py:342-343`），也沒有任何測試走「持有 → B3 custody link／N job → restore → close」的路徑，所以 S1–S3 都沒被抓到。 |
| CI workflow `3b98303e…` | **CI_WORKFLOW_ACCEPT** | 改動只在 friday-operator job，只用 nonloading 的 `GetUnit` 加 Properties 讀取 runner 自己的 service、self cgroup、root-owned fragment／drop-in 的 read witness；沒有改動其他 job、guest、controller 或 VM。這是 source 層面的接受，**尚未有真 job 實跑**，不能宣稱 loaded 50 已成立。 |

找到的是具體的 source 與契約衝突，不是「缺 native 證據」（那部分維持 pending，不作為否決理由）。S1、S2 各附一個可重跑的 portable 反例（§3）；S3、S4、S5 是可重現的程式路徑追蹤。

## 1. 身分、exact subject 與範圍

- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。本對話稍早由 `get_session` 回報 model 為 `claude-opus-5-5`。root 與 Pi 是 OpenAI。
- 差分：`3daa37a` → `5e0b93f6ca98b266c6a1c33b759ca1b85131a89e`，取自 `origin/claude/p3-r2-c1-absence-uz7ct5`（該分支目前已前進到 `549eba7`，不在本審範圍）。我用 detached worktree 閱讀，**沒有 cherry-pick 作者的實作**。
- production SHA256，在 `5e0b93f` 實算：
  - `native_systemd.py`：`b05ef68c…` → **`168da4e6af40d820c6ad1cb8c37ac21fa3f9c63d59a0953f8197f220a5ac481e`**
  - `native_trust.py`：`262ca60c…` → **`272a6975004a…`**（+6／−2）
  - entry `001ab927…`、adapter `ce844b95…`、capture `5a18ef90…`、transaction `9c4e919e…` 不變。
- 設計依據：root `f82eb2b` 的 `F5-staging-service-prep-work-order.md`、`F5-design-consolidation-C1-C4.md`、Pi `pi-staging-service-reference-design/review.md`（`8cc8d0b2…`），以及我的 `a871f76`。
- workflow：`f82eb2b:.github/workflows/friday-operator-ci.yml`，SHA256 實算為 `3b98303e8c2814bd7878f2827b420fe3b65878d00f73364347b10d84805f6bcc`；與 `9c7621d` 的差異來自 commit `8ba3df1`。
- **我實際做的：**
  - 逐行讀 `native_systemd.py:2595-3753`（F5 全部新增）、`native_trust._validate_ref` 的差分、相關 helper（`_stat_signature`、`_ManagerBus.drain`），以及 B3 custody（`native_transaction.py:590-612`）；
  - 讀測試的結構與 fixture、作者報告與 raw log；
  - 跑兩個只用真 FS 與純函式的 portable probe（§3）。
- **我沒做的：** 沒有跑 matrix、測試套件、systemd manager、VM、CI 或 metadata，也沒有改 source、pins 或 coverage。

## 2. 已確認符合的部分（不重複列細節）

- **`_validate_ref`：** 在 vault 分支中先確認 `path != vault`，再拒絕第一段為 `staging-service-prep` 的路徑（`REF_PREP_NAMESPACE`）。順序在任何讀取之前，涵蓋 releaseRefs（經 `_host_document`）與 `verify_release` 的所有 Ref。candidate 規則沒有被弱化。
- **Ref 前的完整拒絕順序：** `_prep_context` 依序做 root、注入 closure、同 map 的 `_CapturePolicy`、`recheck_capture_policy`、policy 與 metadata identity 三元組。接著 `_prep_host` 處理 owner、持有 FD、inventory、expected 與 idle。sealed child 先送 BEFORE（兩次 NoSuchUnit 加三次 ListJobs 為空），然後才是 INTENT durable → 再 recheck → REF_ATTEMPTED durable → `ref` → child 再做一次 absence → `RefUnit`。這符合設計。
- **同一條 connection、epoch 與 deadline：** Ref、check、Unref 都在同一個 child 的 bus 上。`_prep_release` 在 Unref 前三次 `_deadline_check`，並重驗 epoch、Refs、jobs；`bus.removed.clear()` 之後只接受 cookie 大於 Unref reply 的 UnitRemoved，再做兩次 NoSuchUnit。失敗後：
  - 若 `state['unref']` 為 true，child 結束，parent 記 UNKNOWN_PARTIAL；
  - 若 Unref 次數為 0，記 HELD，連線保留。
- **lost 與 held 的區分：** `_keep_held` 依 `proc.poll()` 分成 LOST、HELD_REQUIRES_OWNER、UNKNOWN_PARTIAL；只有 pre-Ref 的 `_refuse` 才會 reap。
- **C2 先 durable 後採用：** `check`／`close` 先寫 CHECK／CLOSE_INTENT 記錄，之後才把 `ctx['seen']` 換成新的 index。比較基準是上一個已接受狀態，其他 HOST_KEYS 與 stable policy 都要 exact，而且有兩次讀回。
- **sealed discriminator：** `_main` 只有在 `schema == _PREP_PAYLOAD_SCHEMA` 時才進 prep 分支，舊的 timer validator 原樣保留。
- **無新 CLI、無 driver：** 沒有新增 CLI action 或 driver。prep 由 C1 的 REPL 呼叫 library，`StagingDeadlineFixture` 不能被建構、序列化或複製。

## 3. Findings

### S1（阻擋）：固定 v1 parser 在既有真 template 上不可達

- **位置：** `native_systemd.py:2697` `_prep_expected`：
  ```python
  if key not in _PREP_ALLOWED[section] or not value or '%' in value: _fail('PREP_FILES_UNSUPPORTED')
  ```
- **問題：** 這行對**所有**允許的 key 都禁止 `%`。但 tracked 的 `deploy/systemd-user-formal/jcv-podcast@.service`（SHA256 `569195b4…7a4a`）在以下 7 個 directive 中都有 `%`：Description、ExecStartPre、ExecStart、ExecStopPost、StandardOutput、StandardError 的 `%i`，以及 `CPUQuota=100%` 的字面百分號。
- **設計原意：** Pi §3 與 C 收斂只要求拒絕「specifier Environment」與 EnvironmentFile。Exec 與 log 欄只在服務**執行**時才生效，與 Ref 載入無關，也不影響 expected 的 12 欄或 Environment。
- **portable 反例（實跑）：** `scratchpad/probe/f5_template_probe.py`，用 `5e0b93f` 的真 `_prep_expected` 加上 tracked template，結果：
  - `refused: PREP_FILES_UNSUPPORTED`，offending 正是上述 7 個；
  - 對照組：同一份 template 刪掉含 `%` 的行後，`ACCEPT env=6`，即模板 4 項加 2 個 pin。
- **第一個副作用：** 無。在 `_prep_host` 中，於任何 spawn 或 Ref 之前就 `PREP_FILES_UNSUPPORTED`。但結果是這個功能在既有格式上永遠無法達成目的，作者報告 §266 把它當作「真 installed bytes pending」，這個說法不成立。
- **最小修法：** `%` 的禁止只套用在 `Environment`（以及 Environment 相關的 key）。Exec、Description、Standard* 這些在載入時不生效的 key 照字面接受，並讓 `CPUQuota`、`MemoryHigh` 這類值的格式可被列舉。補上以真 tracked template bytes 為正例的測試。

### S2（阻擋）：持有 FD 的 custody 比對含 ctime，B3 prepare-backup 必定讓 check 與 close 永久失敗

- **位置：**
  - `_prep_held_check`（`native_systemd.py:3028-3043`）使用 `_stat_signature`（`:1113-1114`），其中包含 `st_ctime_ns`；
  - 這個 check 由 `_prep_host_check` → `close()` 的 `_recheck(acquire=False)` 呼叫（`:3642`）。
- **觸發路徑：** B3 每次 apply 的 prepare-backup custody 會對每一個要被取代的原 regular file 執行 `os.link(name, vault/number)`（`native_transaction.py:608`）。這包括 pinFile、configPath 與 repo 中的 manifest，正是 prep 所持有的四個檔案中的三個。link 會改變 nlink，因此 ctime 也會改變；restore 之後原 inode、bytes、mtime 都回來了，但 ctime 不會回到原值。
- **portable 反例（實跑，真 FS）：** `scratchpad/probe/f5_ctime_probe.py`，用真的 `_prep_hold`／`_prep_held_check`：
  - link 之前：OK；
  - 執行 custody link 之後：`SYSTEMD_FILES_CHANGED`；
  - 移除 link 後，inode、bytes、mtime 都相同，仍是 `SYSTEMD_FILES_CHANGED`。
- **影響：** 設計（Pi §5／§7、C4「預留正常 restore＋close」）要求原 restore 驗回之後才 close。照這個 source，**任何真實的 B3 apply 之後，close 都只能 Unref=0 並落入 HELD**，最後只剩程序死亡（LOST）這條路。也就是說，close 在預期流程中不可達。
- **第一個副作用：** 無；close 在 Unref 前拒絕，連線仍保留。
- **最小修法：** 持有 FD 的身分比較改為：(dev, ino, mode, uid, gid, size, mtime) 加上同 FD 讀出的 bytes 相同；對同一個 inode 排除 ctime 與 nlink，pathname 解析也照同樣規則。目錄維持原本不比 mtime 的做法。補測試：「持有中 hardlink 再移除 → check 與 close 仍通過」；「bytes 或 inode 換掉 → 拒絕」。

### S3（阻擋）：持有期間只要有命名 N 的 job，callback error 就是 sticky，合法的 B3 N activation 之後無法 close

- **位置：**
  - `_PrepWatch.job`（`native_systemd.py:2772-2775`）：當 `self.strict` 為 false（READY 之後），只要 `unit in (_PREP_SERVICE, _PREP_TIMER)` 就 `_fail`；
  - `_ManagerBus.drain`（`:773-776`）中的 `callback_error` 一旦設定就**永遠不會清除**，之後每次 drain 都會 raise。
- **觸發路徑：** prep 持有期間，正常 B3 apply 會對 N 發 StartUnit job（activation），restore 會發 StopUnit。這兩個 JobNew／JobRemoved 都命名 `_PREP_TIMER`，於是 child 的 bus 永久錯誤。之後 `_prep_verify` → `bus.drain()` 一定 raise，close 的結果是 Unref=0 並進入 HELD。
- **與設計的衝突：** Pi §5 寫明「正常 B3 apply 自己授權的 reload／N activation 依原 Permit、WAL、Boundary 驗證……holder 在交易期間只保 connection、記事件」；consolidation 也要求 restore 之後 close。命名 service 的 job（代表服務被執行）應維持 fail；但命名 N 的 job 是合法的 B3 事件，應該記錄而不是永久封死。作者報告 §274 也預期「原 restore 把 N 移除後 close 能通過」，與現碼不符。
- **第一個副作用：** 無（close 在 Unref 前拒絕）。
- **最小修法：** non-strict 期間對 `_PREP_TIMER` 的 job 與 manager 事件只記入 ledger，不設 callback error；命名 `_PREP_SERVICE` 的 job 維持 sticky fail。close 前另外要求：完整 ListJobs 為空；N 用 nonloading GetUnit 兩次都是 NoSuchUnit（restore 已移除 N）；service 的 Invocation、PID、cgroup 等於 expected。補測試：持有中模擬 N 的 Start／Stop job 加 reload 事件，restore 後 close 成為 RELEASED；service job 則仍 HELD。

### S4（C 收斂未落實）：prepare 在 Ref 後失敗時，root 拿不到 opaque handle

- **位置：** `_acquire` 中 Ref 之後的失敗會呼叫 `_keep_held(...)`，接著 `raise`（`:3576`、`:3592`）；`prepare_staging_deadline_fixture` 直接呼叫 `fixture._acquire()`（`:3714`），例外向外傳出。fixture 只被放進私有的模組全域 `_PREP_HELD`（`:2645`、`:3525`）。
- **與 consolidation 的衝突：** 原文要求：「原公開 prepare 失敗若 Ref 已送，要可由原 opaque 本機 handle／例外附同 handle 診斷並留下真 stage」。現在拋出的例外是一般的 `Refused(code)`，沒有附帶 handle。測試只能透過私有的 `m._PREP_HELD[-1]` 取得（`test_native_unit_reference.py:882`）；root operator 若照 C1 固定語句操作，只會拿到例外，無法對同一個 handle 做 `state`、`prep_id` 或後續診斷。
- **第一個副作用：** 已送出 Ref，狀態保持持有；這不是安全漏洞，但不符合契約，而且 root 會被迫使用私有屬性。
- **最小修法：** 在 Ref 後的失敗例外上附加同一個 handle（例如 `exc.fixture = fixture`，型別仍不可序列化），或讓 prepare 改為回傳狀態為 `HELD_REQUIRES_OWNER`／`UNKNOWN_PARTIAL`／`LOST` 的 fixture。pre-Ref 的拒絕維持現行的 raise 加 reap。補一個不讀 `_PREP_HELD` 的測試。

### S5（C2 欄位缺漏）：index-advance 沒有檢查新 descriptor 的 `baselineRef` namespace

- **位置：** `_prep_policy_holding`（`:3333-3343`）只檢查新 release Ref 本身的路徑、schema、id、scope，沒有檢查 `body['baselineRef']`。
- **與 C2 的衝突：** C2 明文要求「baselineRef 不能在 candidates 或 staging-service-prep」。
- **影響界線：** 正常的 `verify_release` 仍會以 `BASELINE_CANDIDATE_NOT_APPROVED`／`REF_PREP_NAMESPACE` 拒絕這種 release，所以**不是** Permit 的繞過；只是 prep 會把這種 index 推進當作合法並採用。
- **最小修法：** 對 `body['baselineRef']` 呼叫 `trust._validate_ref(…, vault, …)`（這已涵蓋 prep namespace），再加上 `_in_candidates`；失敗就 `PREP_POLICY_DRIFT`。補一個負例測試。

## 4. CI workflow（`3b98303e…`）

**判定：** CI_WORKFLOW_ACCEPT（source 層面）。

- **範圍：** 只在 friday-operator job 的 setup-python 之後新增一個步驟「Native P3 runner loaded budget and source」。其他 job、M1 fast body、`timeout-minutes: 50`、以及九個 portable suite 都不變。
- **只讀的實際讀取：**
  - 以非 root 的 `jcvp3ci` 身分（斷言 uid／gid > 0、名稱相符），透過 system bus 呼叫 `Manager.GetUnit("jcv-p3-ci-runner.service")`。GetUnit 不會載入 unit，失敗就 exit。
  - 以 `get-property` 讀已載入物件的 `RuntimeMaxUSec`、`FragmentPath`、`DropInPaths`、`ActiveState`、`MainPID`、`ControlGroup`，並斷言型別。沒有任何 Load、Ref、Start、Reload 或 Set。
- **斷言內容：**
  - `RuntimeMaxUSec == 50*60*10^6`；
  - `active`，且 `MainPID > 0`；
  - 自身的 cgroup v2 位於該 service 的 ControlGroup 之下（證明 job 確實在這個 runner service 內執行）；
  - fragment 與 drop-in 都是絕對、正規化的 regular file，`O_NOFOLLOW` 開啟，root-owned 且不可被 group／other 寫入，bounded 讀取；fstat、fstat、lstat 三次的 signature 相同。
  - 只輸出 hash 與 metadata。
- **與 trust parser 相容（靜態）：** heredoc 中的 Python 行（例如 `if result.returncode:`）不符合 `_workflow_jobs` 的 `if:`／`continue-on-error:` bypass 規則；步驟有明確的 name；log 中不會出現 required command 的 Run 行，也不會產生多餘的 `Ran N tests`。
- **非阻擋：** 只檢查 fragment 與 drop-in 葉節點的 root custody，沒有逐層檢查 parent 目錄的擁有者。作為 budget witness 足夠，若要升格為 custody 證據，需要再補 parent 檢查。
- **未驗：** 真 job 尚未實跑，所以「loaded 50」與 self-cgroup 斷言都還沒有被觀察；不能把這個 workflow 的存在當成綠燈或已載入。

## 5. 證據分級與未驗項

| 項目 | 層級 |
|---|---|
| S1、S2 | 我在本容器實跑的 portable probe（真 FS 加真函式，無 manager 或 root） |
| S3、S4、S5、§2、§4 | 靜態程式路徑追蹤 |
| 作者 raw logs | 作者實跑。unit_reference 共 46 案，其中 2 個 FAIL `1001 != 0`（NativePrivate 與 StagingServicePrepNative 只能在 root 加 staging 環境執行，照實標註，不算 PASS） |
| 真 staging prep、真 installed template／drop-in bytes、UnitFileState=static、Environment 順序、持有時 reload 保留 own Refs、N GC 與 prep 持有的互動 | **pending native**，不因 pending 否決 source |
| final matrix、same-tree CI、repin | pending |

## 6. 結論

- **F5：REVISE。** 必須修 S1、S2、S3（阻擋可達性）與 S4、S5（C 收斂、C2 欄位），並補對應的 consumer 測試；之後只需對修正差分做窄審。其餘部分已確認符合。
- **CI workflow：CI_WORKFLOW_ACCEPT**，限 source；loaded 50 尚未實證。

本審不授權 Permit、release、VM 操作、staging 或 formal native，也不代表 CI 已完成或可部署。SOURCE28、Capture、Permit、coverage、activation 在本差分中都沒有改動。

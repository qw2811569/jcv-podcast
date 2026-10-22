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

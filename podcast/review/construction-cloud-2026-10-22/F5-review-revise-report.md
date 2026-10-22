# F5 review REVISE 修正（Pi R1–R8 ＋ 獨立 Claude S1–S5，Root 去重清單）

- **依據**：
  - Pi F5 原 source review `399f045c25eb16212ef6c5d429347471e8f070c17a2ab76caf4bd2f83d057e5f`（REVISE）。
  - 獨立 Claude `d07eecf`（F5 REVISE／CI workflow ACCEPT）。
  - Root 採納後的去重清單。
- **Base**：`4a99448`（已含 Root 三個同點反例的修正）。`549eba7`、`b4c8b9f`、`4a99448` 已修的部分都保留，沒有回退。
- **F6 沒動**：`native_capture.py` `f6916b61…`、`test_native_capture.py` `8cdb43de…`，等待獨立差分審。
- **沒做的事**：沒跑最終 matrix；沒動 VM、CI、部署、pins、manifest、workflow、test_native_ci membership；`M1_FAST_SHA256` 沒碰；SOURCE28、canonical、交易 CAS、FD、inode、witness 都沒改。
- **原負例全部保留**。

## 1. 逐項對照現碼

| 項 | 在 5e0b93f 的狀態 | 現碼 |
|---|---|---|
| R1／S1 原模板 parser | 缺陷 | `4a99448` 已修：封閉的 `%i` 規則加上 CPUQuota 的字面 `N%`；以真模板為正例，另有 16 個負例。 |
| R2 完整 proc／kernel idle | 缺陷 | `549eba7` 已改走同一個 pinned `_RealReader._audit`（原 proc、kernel-lock、cgroup audit）。**本輪補兩處**：runtime 檔案（podcast/data、podcast/.tmp、.tmp、podcast/ep*）的 kernel lock 判為 busy，對應 candidate 的 `writers.locks`；並補上真子程序 argv 含 `podcast/tools/`、runtime flock、`PROC_PERMISSION_GAP` 三個負例。 |
| R3 Ref 後的 host after 與 close fence | 缺陷 | **本輪修**，見 §2.1。 |
| R4 最後一次 ListJobs 已收到的 signal | 缺陷 | **本輪修**，見 §2.2。 |
| R5／S3 合法 N activation 永久毒化 | 缺陷 | **本輪修**，見 §2.3。 |
| 事件 ledger 超過 128 筆 | 缺陷 | **本輪修**，見 §2.4。 |
| R6／S5 strict release 與 baselineRef | 缺陷 | `4a99448` 已修：`RELEASE_KEYS` 加 schema、id、scope，baselineRef 三欄、custody、namespace。 |
| R7 `_validate_artifact_ref` | 缺陷 | **本輪修**，見 §2.5。 |
| R8 RELEASED 落盤失敗 | 缺陷 | **本輪修**，見 §2.6。 |
| S2 backup hardlink 讓 ctime 改變 | 缺陷 | **本輪修**，見 §2.7。 |
| S4 opaque handle | 缺陷 | `549eba7` 已加 `exc.fixture`。**本輪**把 close 後的 UNKNOWN_PARTIAL、fence 拒絕、RELEASED sink 失敗都附上 handle；測試改成不讀 `_PREP_HELD` 也能從例外取得 handle。 |
| 真 manifest 80123 > 64 KiB | Root 已實證 | `4a99448` 已修：config 與 manifest 改用 trust 的 `MAX_DOCUMENT`。 |

## 2. 本輪修正

### 2.1 R3：Ref 後的 host after 與 close fence

全部在原有 sealed prep 協定內完成，沒有 callback、driver、selector 或 CLI。

**READY**：parent 收到 READY 後，先完整執行 `_recheck(acquire=True)`，涵蓋：
- held FD 與 inventory；
- fresh metadata；
- bootstrap；
- exact policy；
- idle；
- frozen deadline。

通過才封存 READY。任何漂移都記為 `HELD`（HELD_REQUIRES_OWNER），例外附上 handle，絕不封存 false READY。

**close**：child 做完最終的同步讀取（verify、N 缺席、零 jobs）後，送出 `FENCE`（observed 加上完整事件），然後等待。parent 收到 FENCE 後的處理：
1. 比對 observed 與 acquisition 值是否一致；
2. 完整執行 `_recheck(acquire=False)` 與 identity 檢查；
3. 通過才送出精確的 `{'op':'unref','sequence':n}`；否則送 `abort`。

child 收到 `abort` 會拒絕：Unref 為 0，連線保持實際持有，之後的命令一律回 `PREP_HELD`。

第一次 close 前的 recheck 仍保留。收到 RELEASED 之後的 FS 檢查只是事後驗證，不再是 Unref 前唯一的關卡。

### 2.2 R4：已收到的 signal

在 `_prep_release` 最後一次 ListJobs 之後、Unref 之前，依序：
1. `drain()`；
2. 重讀 epoch 與 Refs；
3. 再 `drain()`；
4. 若有 `callback_error` 就 raise；
5. 檢查 deadline；
6. 才送出單次 Unref。

### 2.3 R5／S3：合法 N activation

`_PrepWatch` 在 non-strict（持有期）下的行為：
- N 的 job 與 manager（reload）事件只寫入 ledger，不設 callback error；
- **service 的 job 維持 sticky 拒絕**，因為那代表服務會真的執行。

close 開始時：
1. 先 drain，把持有期間排隊的歷史記錄下來；
2. 再切換為 strict 窗口；
3. 要求 N 以 nonloading GetUnit 兩次都是 NoSuchUnit；
4. 要求完整 ListJobs 為空。

### 2.4 事件 ledger 超過 128 筆

`take()` 取出全部未送事件。child 先把它切成多個 `EVENTS` chunk（每個 ≤128 筆）送出，最後一則訊息再帶剩下的部分。parent 的 `_final()` 依同一個 sequence 收集並合併（上限 64 個 chunk），寫入 CHECK、READY、UNREF_SENT、RELEASED 等紀錄。

### 2.5 R7：`native_trust._validate_artifact_ref`

這是經授權的窄 ownership。vault 相對路徑第一段為 `staging-service-prep` 時，在任何讀取前回 `REF_PREP_NAMESPACE`；`_verify_artifact` 不會打開 reader。其他 release／gate 政策沒有改動。

### 2.6 R8：RELEASED 落盤失敗

RELEASED 的 append 若失敗：
- 立刻 `_keep_held('UNKNOWN_PARTIAL')` 並 teardown，例外 `PREP_UNKNOWN_PARTIAL` 附上 handle；
- 狀態絕不會留在 HELD，之後 close 回 `PREP_UNKNOWN_PARTIAL`，不會重送 Unref。

Unref 之後的其他失敗路徑也都附上 handle。

### 2.7 S2：hardlink 與 ctime

held 檔案的身分改用 `_prep_custody`：`(dev, ino, mode, uid, gid, size, mtime)`，並且：
- 同一 FD 讀出的 bytes 必須相同；
- fresh path 與 parent 目錄的 row 必須相同。

只在 prep 私有的 held FD 上不比 ctime 與 nlink，**不是**廣泛忽略外來變動。`_stat_signature` 本身與其他使用者沒有改。

## 3. 新增與修改的測試（nonzero owner 1001/1002、`--clear-groups`、`env -i`、`-I -B`）

**Pure**（17 → 21）：
- `test_signal_already_received_in_the_last_pre_unref_read_refuses_the_unref`：在最後一次 pre-Unref ListJobs 時注入三種情況：已完成的短命 job、epoch 漂移、foreign ref。三者都是 Unref=0，連線保持。
- `test_legal_n_activation_is_recorded_and_close_after_restore_releases`：
  - N 的 Start／Stop job 加 reload 被記錄，check 通過；
  - N 仍在 manager 時 close 拒絕；
  - restore 把 N 移除後，close 得到 RELEASED；
  - service 的 job：check 與 close 都 sticky 拒絕。
- `test_event_ledger_beyond_one_message_is_sent_completely`：300 筆事件分 2 個 chunk 加最後訊息送達，完整且依序。
- `test_fence_abort_keeps_the_connection_held_with_zero_unref`。
- watch 的單元測試改為新契約：N 被記錄、service 被拒、ledger 一次全取。
- 既有的 close 測試改走 FENCE 協定。
- 「最後一次讀取越過 deadline」的測試：觸發點改為第 6 次 ListJobs，結果仍是 Unref=0。

**SYNTHETIC bus 調整**：`PrepBus` 現在像真 adapter 一樣，把 sink 的拒絕存成 `callback_error`，之後每次 `drain`／`process` 都會 raise。Pi 指出原本 no-op 的 `drain()` 掩蓋了 R4。

**Custody**（13 → 19）：
- `test_host_after_fence_at_ready_never_seals_a_false_ready`：在 Ref 之後注入 config bytes、template bytes、metadata、bootstrap 漂移。
  - 結果：拋出例外並附 handle，狀態 HELD_REQUIRES_OWNER，stages 為 `INTENT, REF_ATTEMPTED, HELD`，沒有 READY，Unref 為 0。
- `test_close_fence_refuses_observable_host_drift_before_the_unref`：在 child 的 close 窗口內注入 config bytes、pin inode 換掉、metadata 漂移。
  - 結果：在 fence 拒絕，最後兩個 stage 是 `CLOSE_INTENT, HELD`，Unref 為 0，child 仍存活。
- `test_journal_phase_faults_record_the_true_state`：走真 append 路徑，對 RELEASED、UNREF_SENT、READY、CHECK、CLOSE_INTENT 各注入零 byte write 或 fsync 失敗。結果：

| 失敗階段 | 結果 |
|---|---|
| RELEASED | UNKNOWN_PARTIAL，附 handle，不重送，Unref 只有 1 次 |
| UNREF_SENT | UNKNOWN_PARTIAL |
| READY | HELD_REQUIRES_OWNER，附 handle |
| CHECK | 仍是 HELD，之後可以正常 close |
| CLOSE_INTENT | 仍是 HELD，Unref 為 0 |

- `test_legal_backup_hardlink_keeps_custody_but_real_drift_refuses`：
  - 對 pin、config、manifest 建立 backup hardlink 後，check 通過；移除 link 後 close 得到 RELEASED。
  - mtime 改變、inode 換掉但 bytes 相同、bytes 改變：都回 `SYSTEMD_FILES_CHANGED`。
- `test_lane_process_runtime_lock_and_audit_gap_refuse_before_any_child`：
  - 真子程序 argv 含 `podcast/tools/`：`PREP_BUSY`；
  - 真 runtime flock：`PREP_BUSY`；
  - SYNTHETIC readlink 權限錯：`PROC_PERMISSION_GAP`。
  - 三者都沒有 spawn，也沒有 journal。
- `test_held_n_history_and_a_long_ledger_are_journaled_completely`：N 的歷史加 298 筆事件，CHECK 紀錄完整收到 300 筆；N 移除後 close 得到 RELEASED。
- 修改既有測試：Ref 後失敗的 handle 只從 `caught.exception.fixture` 取得，不讀 `_PREP_HELD`。

**Trust**：`test_prep_namespace_refs_are_refused_by_every_vault_ref_consumer` 新增三項：
- `_validate_artifact_ref` 拒絕 prep namespace；
- `_verify_artifact` 在 `_open_regular` 之前就拒絕；
- 一般的 artifacts 路徑仍可通過。

**結果**（log 在 `raw/f5-review-revise/`）：

| 測試 | exit | 結果 |
|---|---|---|
| `test_native_unit_reference.py` | 1 | 59 ran：57 OK，2 FAIL，0 skip |
| `test_native_trust.py` | 0 | 43 OK |
| `test_native_capture.py` | 0 | 56 OK，0 skip |
| `test_native_systemd.py` | 0 | 33 OK |
| `test_native_ci.py` | 0 | 112 OK |
| `test_native_owner_observer.py` | 0 | 21 OK |
| `test_native_adapter.py` | 0 | 32 OK |

unit_reference 的 59 個由以下組成：PureTests 17、NativePrivate 1、PrepPure 21、PrepCustody 19、PrepNative 1。

2 個 FAIL 與先前相同：一個是既有的容器環境失敗，另一個是設計上的 staging-only fail closed。custody 連跑 3 次都是 19 OK。

**Mutation**（`mutation.log`）：

- 共 34 種：原 23 種，加上 11 種新的，即 `r4-no-final-drain`、`r5-n-job-poisons`、`close-no-n-absence`、`close-not-strict`、`ledger-first-128`、`ready-no-host-fence`、`close-fence-no-recheck`、`released-sink-unguarded`、`s2-ctime-compared`、`runtime-lock-ignored`、`artifact-ref-no-prep`。
- `artifact-ref-no-prep`：copy 的整檔 summary 只看得到 copy 環境本來就有的 20 個 error；改成直接跑 `CustodyTests` 時，目標測試確實失敗，紀錄見 log 最後兩行。
- **33 種被抓到**。唯一存活的是 `prep-idle-ignores-flock`，屬於 **equivalent mutant**：固定的 producer.lock 路徑在 `podcast/.tmp` 底下，所以 runtime 檔 kernel-lock 檢查會拒絕同一個 flock。這代表該 guard 是重複的，而不是沒被測到。

## 4. Exact bytes

| 檔案 | SHA256 |
|---|---|
| `native_systemd.py` | `63cab7184111ac6ed0749de96b22e9e94360a6fdbe4f7274c48dc209c2368ce2` |
| `native_trust.py` | `16aa291d9134d4ce67a5e7c84448e3987f5cb6341411bce2b3847d343f857e3b` |
| `test_native_unit_reference.py` | `2c3bd857ee55ccfb7063addc0bf9f72f2b4d3a7d36b34555e363f1ceaacd353b` |
| `test_native_trust.py` | `a6976f773655ea1f4d4da79047ea26fda9a1e2e6216c7ea3a6807fee1fccf664` |
| `native_capture.py` | `f6916b61…`（F6，不變） |
| `test_native_capture.py` | `8cdb43de…`（F6，不變） |

entry、adapter、transaction、collector 的 bytes 都不變。

| Diff | SHA256 | 行數 |
|---|---|---|
| `f5-review-revise-incremental-vs-4a99448.patch`（本輪） | `16cb5f76372bc3c3693ac583a99dda0d6b32c615fe073c5f618fd9a207bd6649` | 708 |
| `f5-corrected-vs-5e0b93f.patch`（Pi／Claude 審的 checkpoint 到現在的 F5 四檔） | `f5ec77b7cca024764ed229e5ba0be54b67ae78d7742c2953415d766b41bb06ab` | 1111 |
| `f5-f6-exact-diff-vs-3daa37a.patch`（F5+F6 全部） | `983d70988b4418f25222313242f9a2eaca885e6892fdbabdb8cd8b1e7172f56b` | 2578 |

## 5. 仍是 native pending（不算缺陷）

- 真 TTY／installed context；
- 真 owner manager 的 signal dispatch；
- `callback_error` 在真 sd-bus 上的時序；
- 真 B3 hardlink 與 N 的 Start／Stop 序列；
- 真 GC cookie。

## 6. 交 Root

- 差分審：Pi、獨立 Claude、Root 三方，加上同點反例重跑。
- 審查通過後 repin：`native_systemd.py`、`native_trust.py`、`native_capture.py`。
- CI membership 與計數：unit_reference 59、capture 56。
- 最後跑一次 final portable matrix。

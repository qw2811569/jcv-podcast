# T1 定點修正報告（Claude Cloud，唯一一次 T1 correction）

## 狀態

R2 單 primitive 引擎與 root 固定表已實作，可供審核。在本 Cloud 容器的 owner 環境下，synthetic manager／真 FS／WAL 的全部 consumer suite 皆綠（數字見 §4）。

**這不是 whole B3 或 native 接受。** 下列 native gate 仍明確開著（§5）：
- C1 對受控 N 中間態的真 reader 缺口；
- canonical 12 欄與原件的等值、`allLoadedPins`、真批准 baseline；
- A1/A2 只到元件層證據；
- GC 只有排序界線，沒有唯一因果或 no-ABA。

本報告不宣稱 M2、CI、nativeAllowed、formal、部署或發布。原 `T1-report.md` 與 `T1-root-review.md` 未改動。

## 1. 身分、base 與分支

- Anthropic Claude Code cloud session `session_014ssXXWA8Muu1wDgc3uyMPS`，`anthropic_cloud`，session 回報 model `claude-opus-5-5`。cwd `/home/user/jcv-podcast`，容器 host `vm`，uid 0。
- Base：`git fetch origin p3/b3-r2-completion-20261022` 取得的 `FETCH_HEAD`，核對等於 `0bd04633795efddc17c91c5797e2ff1ad27f27ea`。新分支 `claude/p3-b3-r2-t1-fix-uz7ct5` 從這個 exact base 開出；沒有 merge 我的 report branch。
- Checkpoint：`9277a12`（helper）→ `5172f17`（引擎＋root 表）→ `1493a23`（capture epoch／consumer matrix）→ 本報告 commit。最終 HEAD 與 tree 見本檔所在 commit；push 後另以訊息回報。
- 最終 production 檔 SHA256：
  - `native_adapter.py` `86afbf6cea22f164e4f6426bd993068c2d2d7f6f1f31c7a91df8267934ecadde`（與 checkpoint 5172 相同）
  - `native_transaction.py` `46392bc6018f1dc9889e72bac943d9d65cacda6ea73f75798bb827a84d9352c2`（同 5172）
  - `native_systemd.py` `f7f0649d694667d2cc8d74a32521c698286b855cf534e212666c34a630d3c75e`（同 5172）
  - `native_capture.py` `03c019699145cfb58bcc3e810a9ae681e168f902c5cae537f5910f19afba11f4`（5172 之後只改這一檔）
- 變更路徑共 14 檔，全在 `scripts/friday-operator/`：4 個 production 檔（adapter、capture、systemd、transaction），加上 10 個直接必要的 native 測試檔：`test_native_adapter`、`capture`、`ff_canonical`、`git_ff`、`owner_observer`、`reload_backend`、`restore_canonical`、`transaction`、`typed_restore_canonical`、`unit_reference`。
- 未碰：source/28、SOURCE.json、manifests、trust/entry/workflow、baseline/schema/Permit、外部 checkout、VM/timer、lock。沒有新增 production module、framework、session 或 wrapper。

## 2. 實作對照（原 T1 六項）

### 2.1 單一副作用 primitive

- **guard-acquire／guard-close**：`native_transaction.mutate` 中 guard-acquire 只做 `lease.acquire_guard()`，guard-close 只做 `lease.close_guard()`。`intent()` 在仍有任何 holder 時，於寫 WAL 前就拒絕 guard-close（`REFERENCE_STILL_HELD`）。
- **四種 apply 參照動作**：`guard-reference-acquire`、`unit-reference-acquire`、`unit-reference-release`、`guard-reference-release` 各自是一個 WAL step：`_reference_spec` → `_reference_step` → `_reference_projection`。每個 step 恰好一次 `RefUnit` 或一次 `UnrefUnit`。
- **N 的 file CAS 為 FILE-ONLY**：`_unit`／`_unit_spec`／`_unit_projection`，proof schema `friday-native-unit-file/v1`、`creates:true`。它先自己 durable predict、after-check、寫 outcome＋checkpoint，之後才是獨立的 `unit-reference-acquire`。
- **missing branch 的單次 Ref**：`unit-reference-acquire` 以 `run_unit_reference(..., policy=file-only state)` 送出一次 `RefUnit`，由它自己 load＋hold。helper 端是 `_reference_payload` 的 missing branch 與 `_reference_acquire`：Ref 前用 GetUnit 確認 NoSuchUnit，檔案不變，Ref 後兩次 typed read 等於 `_unit_load_policy`。
- **舊複合流程已移除**：accepted path 不再呼叫 `run_unit_load`，`_retire_activation` 已刪除。
- **原 after-file-CAS foreign 注入（RED→GREEN）**：測試 `test_original_after_file_cas_foreign_injection_holds_without_ref`。
  - 第一個 file outcome durable，WAL 有 `HELD_REQUIRES_OWNER` 且 `after.kind=unit, creates=true`；
  - root 的 `_replay` 實際重播該 HELD prefix；
  - 注入之後 Load/Ref/Unref 呼叫為 0；
  - foreign 檔的 bytes 與 inode 都保留。
  - root 已在 5172 獨立確認 GREEN：sequence 9、zero-I/O 18、`managerCalls=[]`。

### 2.2 named ABSENT、restore 順序、GC

- **restore retire 為 FILE-ONLY**：`_restore_spec` 的 role=retire 與 `_restore_unit_projection`，schema `friday-native-restore-unit/v2`。unit 仍由本 leg 持有，cached FragmentPath 指向已 ABSENT 的檔案。
- **named ABSENT 的呈現規則**（`_absent_presented`）：只有在 immutable 原 catalog 本來就有明示 ABSENT，或目前 unitProperties 仍引用該路徑時才保留。predict 的 catalog patch、restore-unit、reference release、restore-reload 都用同一條規則，範圍涵蓋 catalog、`snapshot.units`、aliases 與 receipt。
- **真 reader 同步**：`native_capture._RealReader._units` 對「已不存在但仍被引用」的 fragment，以實際 `_row` 呈現 named ABSENT；若檔案存在卻不在已盤點的 unit 目錄內，仍以 `UNIT_FRAGMENT_UNOBSERVED` 拒絕。
- **restore 順序**（`undo_actions`／`closed_restore_table`）：file/inode 先還原 → 若 apply 有 reload outcome 則 restore-reload → N 自己的 release（GC）→ resume → guard releases → guard-close。
- **held reload 的模型**：held N 不放進 reload 的 before，而是以 `held` 傳入。`native_systemd._held_reload_policy`／`_held_reload_stub` 把 reload 後的狀態預測為 not-found stub（FragmentPath、UnitFileState、DropInPaths 清空），helper 以 `held_show` 在同一 bus 上 typed 讀取並比對。`_reload_held` 與 `_reload_held_presentation` 則讓 catalog 同步丟掉 named ABSENT。stub 其餘欄位（InvocationID、Result、LastTrigger）只是模型，由 typed read 驗證，沒有偽造 native 證明。
- **N 的 GC release**（`_reference_release`）：
  - UnitRemoved match 在 acquire 時就已安裝在原 bus 上；
  - Unref 前 drain 並清空舊事件（held reload 期間產生的 UnitRemoved 一律作廢）；
  - 只接受 manager 在 Unref reply **之後**送出的事件，判斷依據是同一 manager 連線的 serial（cookie）較大，且 sender＝epoch、header path＝`/org/freedesktop/systemd1`、payload name 與 objectPath 都精確相符；
  - 之後再要求兩次非載入 GetUnit 皆為 NoSuchUnit，並確認 epoch 不變。

### 2.3 Holder witness 與 check／release

- **witness 欄位**（`run_unit_reference`／`UnitReference`）：
  - 原 bus FD 號碼與 socket dev/ino（parent 經 `/proc/<pid>/fd` 核對）；
  - unique sender、manager epoch 與 `GetConnectionUnixUser`；
  - 原 control/source 描述符、PID/startTicks；
  - 精確 objectPath、當前 sealed 12 欄、own Refs。
  - leg、tx、seq、intent、permit、cause 由 transaction 的 `friday-native-reference-step/v1` proof 與 sealed `referenceSpec` 綁定，permit 透過 step 的 apply/recovery permit。
- **typed getter 搬到 `_SDBus`**：`get_unit`、`get_property`、`manager_owner`、`manager_uid`、`unique_name`、`bus_fd`。各 helper child 只在自己既有的 bus 上讀單一目標（`_local_observation(unit, timeout, bus)`），不做 discovery。
- **check 唯讀**（`_reference_verify`）：比對當前 sealed props、own Refs、epoch、bus 身分，不重 Ref。
- **root checkpoint 9277 的 RED 已修**：ListJobs 有同 unit 的 pending job 時，check 與 release 都在 Unref 前拒絕（`SYSTEMD_JOB_CONFLICT`）。整個 release 視窗會重新啟用原本已訂閱的 job/manager sink。測試：`test_pending_same_unit_job_refuses_check_and_release_before_unref`。
- **release 比對當前 sealed props**：`NativeBackend._drop_reference` 取 step 的 expected，不用 acquire 時的 props。
- **lost／ambiguous／foreign holder**：沒有任何補取或代釋路徑。`_check_references` 一律回 `REFERENCE_ORIGINAL_FD_LOST`。

### 2.4 COMMITTED 與 fresh restore

- **apply**：每個 holder 都在 guard-close 之前有自己受證的 release（root 表的 suffix 規定）。
- **fresh restore 的閘門**（`undo_actions` 的 `RESTORE_FRESH_GATE` 與 root 的 `closed_restore_table`，兩邊各自推導）：必須是完整 COMMITTED、lease 已 released、每個 apply acquire 都有配對且 `proof.acquire` 指向它的受證 release、沒有 restore 已開始。通過後才走獨立 restore Permit 的新 leg：guard-acquire → 排序後的 RG acquire → RN acquire。
- **RG／RN 的推導**：從 committed C 與 history 中的 creation／ref／activation 推得，不看 baseline 是否存在。
- **same-process recovery**：保留原 holder。若有 holder 在 apply suffix 已受證 release 但尚未 COMMITTED，則 `RESTORE_RELEASED_HOLDER_REQUIRES_OWNER`，維持 HELD，下一個 manager mutation 為 0。測試：`test_failure_after_unit_release_holds_without_reacquire`、`..._after_guard_release_...`。

### 2.5 Root 表與 mandatory hook

- **root 自己推導完整表**：`native_adapter.closed_apply_table(plan)` 與 `closed_restore_table(history, proven)`，在任何 mutation 前凍結。restore 的 leg 相依 cause（本 leg 的 acquire、本 prefix 中 N 的 quiesce Stop）只從 root 已經受證的 prefix 取得。
- **`_Boundary.check_intent`**：逐項核對 schema、transaction、`sequence==cursor+1`、`beforeSubject==root 追蹤的 phase subject`、`kind`、完整 action（unit/lane/key/operation/causes/leg）與 digest，並用 `backend.read_intent` 讀回 durable sealed INTENT 要求逐 byte 相等。全部發生在 preflight 與 mutation 之前。
- **`_Boundary.accept`**：每個 outcome 都經 root `_replay` 獨立驗證後 cursor 才前進。batch restore（`restore_owned`）在每一步後都必須呼叫 accept，才能進行下一個 mutation。
- **hook 為強制**：`NativeBackend.step` 在 hook 不存在時直接拒絕，連 INTENT 都不建立（`ROOT_INTENT_HOOK_REQUIRED`）。`restore_owned` 同樣需要 accept。
- **路徑修正**：execute、`_recover`、restore 三條 production 路徑都改用帶表的 boundary。
- **narrow empty-HELD 與 empty DONE**：empty-HELD 維持原 identity，empty DONE 照舊拒絕。
- **pure predictor**：不讀 WAL。reference ledger 用凍結的 `_reference_prefixes`，原 catalog 用 `_original_catalogs`（在 begin 與 `_verified_history` 時凍結）。typed 的 zero-I/O 斷言保留且通過。
- **root 的 consumer RED（tampered beforeSubject）**：已 GREEN，root 在 5172 確認，測試 `test_tampered_returned_sealed_intent_stops_before_first_ref`。

### 2.6 Capture

- **兩次 sample 的 manager epoch**：`native_capture._units` 回傳 observer 的 owner unique name，放進 sample tuple 一起比較，不同即 `CAPTURE_RACE`。不進 canonical schema。測試在 `test_real_reader_complete_algorithm...` 內。
- **NoSuchUnit 不捏造 not-found**：已知 fragment 存在時回 `UNIT_NOT_LOADED`（`native_systemd._canonical_observation`），native_capture 原樣傳遞，不轉成 gap。template 名稱除外，見 §5。
- **missing service 形狀**：改為 `MainPID="0"`，依據是 root 用原 reader 拍的 applicable 欄位證據；註解已標明這**不是**已批准的 12 欄原件列。
- **未做的事**：沒有製造 loaded pins、沒有把 coverage 設成 true、沒有重批 baseline、沒有把 LoadUnit 當成讀取（N/H/L 的 L 類例外照 root 裁示不採用）。

## 3. 測試 fixture 的處理

- canonical／typed fixture 現在扮演 root：先宣告完整表（`declare(...)`），再經真 backend 與真 hook 逐步執行；表外 action 到不了 mutation。restore 與 recover 都走 production 的 root 表。
- typed 的 synthetic manager 只改到能準確模擬新的一次呼叫 primitive：
  - Ref 在 missing branch 載入；
  - holder 以當前 props 做 check；
  - release 時移除 own ref，GC 模型為「無 ref、inactive、記憶體中沒有 reload 建立的 Wants=」；
  - held reload 產生 stub；
  - `load()` 改成 tripwire，任何 LoadUnit/RetireUnit 呼叫都會讓測試失敗。
- 沒有任何手寫的成功收據：proof 都由 synthetic 的狀態推導，backend 與 root 再真實驗證。
- 其他 component 測試的 root double（`test_native_transaction`、`test_native_reload_backend`）會讀回 sealed INTENT 並核對 row，並未關閉 hook。
- `test_native_git_ff`／`test_native_ff_canonical` 不經 begin 建 tx，因此補上 begin 會凍結的原 catalog。

## 4. 指令與結果

執行方式：容器內建立本機帳號 `p3owner`，uid 1001／gid 1002。這只存在於本 Cloud 容器，不是 root 的主機，也沒有 systemd user manager。每個 suite 以下列方式執行：

```
cd /tmp && setpriv --reuid=1001 --regid=1002 --clear-groups \
  env -i PATH=/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8 \
  /usr/bin/python3 -I -B <絕對路徑>/test_native_<x>.py
```

worktree 在 `/srv/p3`，讓 owner 可讀。base 對照（`20693dc`，T1 之前）：canonical 22 OK、typed 7 OK；`0bd0463` 重現 root 回報的 canonical 21 個 `CLOSED_ACTION_SEQUENCE_INVALID`。

| suite | 最終 source 結果 | 未過原因 |
|---|---|---|
| test_native_adapter | 25／OK，0 skip | — |
| test_native_transaction | 31：30 OK、1 ERROR | `test_10_node...` 需要 `node`，容器沒有；base 時同樣失敗 |
| test_native_restore_canonical | 22／OK | — |
| test_native_typed_restore_canonical | 22／OK（原 7＋新 15），兩輪獨立執行各約 330 秒 | — |
| test_native_capture | 29／OK | — |
| test_native_systemd | 33／OK | — |
| test_native_manager | 55／OK | — |
| test_native_owner_observer | 11／OK | — |
| test_native_unit_reference | 16：15 OK | 1 FAIL 為 NativePrivateTests，需要 euid 0 加 user bus |
| test_native_unit_load | 11：10 OK | 1 FAIL 為 NativePrivate，同上 |
| test_native_retire_activation | 14：13 OK | 1 FAIL 為 NativePrivate，同上 |
| test_native_reload_backend | 17／OK | — |
| test_native_ci（components） | 110／OK | 數量從 103 增為 110，因 reference PureTests 擴充 |
| trust 26、git_ff 9、git_undo 3、marker_git 5、owned_lease 2、ff_canonical 3、backup_streaming 2 | 全部 OK | — |
| `git diff --check 0bd0463` | 乾淨 | — |

新增的 typed consumer 測試（15 個，全部經實際 `NativeSession.execute`、`restore`、`_recover`）：
- tampered sealed INTENT；backend 自己的表後來偷換成 foreign unit；
- restore 表的 insert／reorder／duplicate／foreign unit／foreign cause 五種攻擊，manager mutation 皆為 0；
- 原 after-file-CAS 注入；
- 各 cutpoint：guard-ref 前 drift／expiry、unit-ref 前 producer inode 被換、unit release 前 InvocationID 改變、guard release 前 Result 改變、guard release 前 holder 遺失；
- unknown partial（own Unref 後回執遺失，不重送）；
- unit release 後失敗、guard release 後失敗；
- reference witness 被竄改或遺失；
- fresh holder 遺失後不補取。

**root 端的 lock 觀察**：root 在 5172 跑 typed 7 時，曾有 1 次 full-positive 在 prepare-backup 以 `LEASE_KERNEL_LOCK_IDENTITY` 失敗；同一份 bytes 重跑單測則通過（events=[]）。我在本容器的四輪 typed 都通過。原因未證實，**不宣稱是環境問題**。可供 root 診斷驗證的具體假設：`_Lease._kernel_lock` 以 `Path('/proc/locks').read_text()` 多次 `read()` 讀取，seq_file 只在單次 syscall 內一致；主機上其他行程的 lock 若在兩次 read 之間變動，可能讓自己那一列被跳過或重複，使列數不等於 1。prepare-backup 每讀一塊檔案就呼叫一次 `health()`，讀取次數最多，與失敗位置一致。我沒有修改這段 guard code，也沒有放寬任何檢查。

## 5. 仍未關閉的 gate 與確切 blocker

1. **C1 受控 N 中間態（full-native contract 層 blocker）**：N 的 file-only CAS 完成後、獨立 Ref 之前，真 reader 會看到 ListUnitFiles 有 N 的 fragment，manager 卻回 NoSuchUnit，依 C1 回 `UNIT_NOT_LOADED`。因此真 native 的完整 apply 會停在 N file CAS 的 after-boundary：file outcome durable，狀態 HELD。
   - 12 欄 schema 沒有能如實表達「檔案存在、manager 尚未載入」的值，而 v1 的「file CAS 後仍為 not-found」投影正是 C1 所禁止的捏造。
   - synthetic 引擎為了跑通正例，仍沿用 v1 投影（manager 狀態以 `_MISSING_TIMER` 表示），這一點已明示。反例見 `test_native_owner_observer.test_nosuchunit_with_on_disk_fragment_is_not_fabricated_as_not_found`。
   - 要解決需改 immutable contract 或另行授權；本修正未改。
2. **canonical 12 欄與原件等值、`allLoadedPins`、真批准 baseline**：非載入 reader 下，未被引用的 deadline service 沒有 loaded Environment，`allLoadedPins` 為 false，完整 native 入口會拒絕；template 名稱也缺原 reader 的證據。C1 對 `jcv-podcast@.service` 這類 template 名稱刻意豁免（template 無法被載入），不另外宣稱它與原件一致。missing service 列只有 applicable 欄位的證據。真批准 baseline 尚未取得。
3. **A1/A2**：root 的私有 UUID 直接方法實驗與 sealed helper 元件證明，支持「held reload 後成為 not-found stub、own Unref 後收到精確 UnitRemoved 並兩次 NoSuchUnit」這條正常路徑。但那是元件層，不是 NativeSession，也沒有觀察 stub 的 InvocationID/Result 等欄位。
4. **GC 證據界線**：cookie 排序加精確事件加兩次 NoSuchUnit 加同 epoch，只證明 manager 在處理我們的 Unref **之後**才移除 unit；不證明唯一因果，也不排除不可觀察的 foreign ref 先加後撤（ABA）。
5. **O1 C1–C6 狀態**：C1 已做（template 例外）；C2、C3、C4 已做；C5 只到 applicable 欄位；C6 新增了 C1、single-target、job、GC 的反例，但 masked／unknown-interface 等原七類 typed 反例尚未逐一補齊。
6. **INTENT-only 的參照 step**：mutate 中途失敗、尚未寫 witness 時，`_verified_history` 先以 `NATIVE_WITNESS_MISSING` 拒絕，`WAL_AMBIGUOUS_INTENT` 不會先出現。兩者都是 fail-closed、維持 HELD、需要 owner 處理，不會重送 mutation。
7. **D3 的因果**：cause 是直接列表（apply 的 acquire／release／creation／activation，加上本 leg 的 acquire 與本 prefix 中 N 的 quiesce Stop），不是完整的傳遞圖。
8. **root 表的輸入**：root 表以 `_verified_history` 的已驗 outcome 為輸入，root 再逐 outcome 以 predict 重播；root 本身沒有第二套 WAL 解析器。
9. **未能在此執行**：NativePrivateTests（需 root 加 owner 的 user manager）、`node` 驗證測試。source36 與 pins 的 repin 屬於 root。

## 6. Rollback

revert `claude/p3-b3-r2-t1-fix-uz7ct5` 上 `0bd0463` 之後的 commit 即可。這些改動純屬 source 與 tests，沒有部署、沒有 timer 或 VM 操作、沒有刪除 lock，也沒有改動外部 checkout。

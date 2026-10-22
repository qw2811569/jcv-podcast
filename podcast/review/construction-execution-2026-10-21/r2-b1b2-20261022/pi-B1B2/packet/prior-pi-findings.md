# Pi — T1 final source review

## 結論：REVISE

**接受下述已成立的窄 primitive 工程成果，但不能對目前整份候選簽 `ACCEPT_NARROW_PRIMITIVE_SOURCE_WITH_GAPS`。** 原因是 §2 的 D1／apply ancestry 與 Unref 期限檢查問題，不是要求先補 full-native C1 才能合 primitive。此次只交審查，沒有修改 production、另開施工輪、wrapper、retry 或新 authority。

whole B3／R2 native／M2／CI／nativeAllowed／formal 一律未批准。Pi 與主責同 OpenAI，**不是 Claude 獨立跨 family 簽字**。

## 1. 身分與證據界線

- 審查 seal 所列 HEAD `eaea2bf11ab4a7b8a22407b2893d100b4cb7fdfc`、tree `c918f167f43ae58482372d7a714d7004db6acd0f` 的封包。沒有 shell，未獨立執行 Git tree 驗證、host metadata 查驗或測試。
- `task_read` 回傳的四個 production SHA 與 seal 相同：`native_adapter.py` `86afbf6c…ecadde`、`native_transaction.py` `46392bc6…352c2`、`native_systemd.py` `f7f0649d…3c75e`、`native_capture.py` `03c01969…ba11f4`。三個提供的測試檔 SHA 亦符合 seal。
- 已閱讀四個 production 檔、`test_native_typed_restore_canonical.py`、`test_native_capture.py`、`test_native_unit_reference.py`，並追 execute／restore／_recover 的 production callers。原 canonical 基底測試、其他七個變更測試及 SOURCE28 原件不在本次可讀包，不能宣稱已獨立審完全部 14 檔 diff。
- 最終六套的 local 收據在封包凍結時仍 **running／not available**。correction report 的 Cloud 結果是作者回報，不是本 worker 執行結果；其中 transaction 的 node ERROR 與 NativePrivate FAIL 不能改算全綠。

## 2. 確切 source blockers

### B1 — root before-hook 只閉合 action，未閉合真正執行的 reference authority（D1，並缺 apply causal binding）

**路徑／函式：** `scripts/friday-operator/native_adapter.py::{closed_apply_table,_Boundary.check_intent}`；`native_transaction.py::{intent,step,_reference_spec,_reference_step,predict}`。

`check_intent` 確實在 mutation 前核 transaction、sequence、beforeSubject、kind、完整 **action**、digest，並讀回 durable INTENT 比相等；這部分不是事後檢查。然而：

1. apply 參照 action 只有 `{kind,unit}`；沒有原因、operation 或 leg。`_reference_spec` 也沒有 apply causes，`friday-native-reference-step/v1` proof 的精確 key 集合只有 schema/kind/leg/unit/acquire/reference/release。guard ref 未明綁 guard-acquire、N ref 未明綁 N file outcome；release 的 acquire 配對由 backend ledger 決定。
2. 真正選擇目標、Ref／Unref、leg、GC 與 acquire pairing 的是 `intent.authority.desired.referenceSpec`。root before-hook **沒有檢查這份 spec**；digest／sealed bytes 一致只證明 backend 寫入的內容一致，不證明它等於 root 的授權。
3. `step` 的 `REFERENCE_PREFLIGHT_DRIFT` 是 backend 再呼叫自己的 `_reference_spec` 比自己；不能代替 root 的獨立閉合。`_reference_step` 隨後依 spec.unit 及 spec.acquire 是否為 None 執行。`predict` 才比 spec.unit 與 action.unit；leg 更只有 proof 與 spec 自洽比較。

**具體反例（靜態推演，未執行）：** 對第一筆 guard-reference-acquire，令 backend 的 spec derivation 一致地把 `unit/before/after` 換成 expected 中另一個合法、已 loaded 的 OLD timer；action 仍是 root 核准的原 timer。INTENT digest 正確、讀回 bytes 相同、backend 自己 preflight 亦相同，root hook 會放行。`_hold_reference` 因而先對表外目標送一次 **RefUnit**，到 `predict` 的 `REFERENCE_SPEC_INVALID` 才拒絕。它最後 HELD 並不補救「錯目標的 Ref 已發生」。另僅把 acquire spec.leg 改成 `restore-guard`，proof 跟隨它，現有 root 前後驗證也沒有獨立的 apply-leg 判斷。

這是 v2.1 明訂要防的 backend-consistency 錯誤模型，不是要求防任意可改 root 的 Python 攻擊者，也不是要求第二套 generic WAL parser。

**最小修法：** 在既有 root 表／`check_intent` 接點，從 root plan、當前 sealed expected、root 已接受 prefix 派生並比較有效 reference binding：目標、Ref/Unref 選擇、apply/restore leg、acquire pairing、GC、source binding，以及必要 causes；不可只讓 backend spec 自己同意。apply 至少明綁 G→guard-acquire、N→file outcome、release→其 own acquire。restore 的 action.causes／leg 也須與有效 spec/acquire 選擇一致。沿用現有 hook，不增 owner authority 或新框架。

**必要 consumer 負例：** 保持 action 與 sealed digest 合法，只讓 backend spec derivation 一致改 unit／operation-selection／leg／acquire／causes；斷言 root 在第一個對應 Ref/Unref **之前**拒絕，而不是 predictor 事後 HELD。

### B2 — release 最後的 manager reads 可跨過期限，仍送 Unref

**路徑／函式：** `scripts/friday-operator/native_systemd.py::_reference_release`。

目前順序是 `_deadline_check(value['deadline'])` → re-arm sinks → drain／ListJobs／drain →（GC 時清舊事件）→ `bus.unref(unit)`。最後一組同步 manager reads 後、Unref 前沒有再次檢查期限。parent `UnitReference.close` 與 child command 的早先期限檢查也不能涵蓋這段等待。

**觸發／副作用時點：** deadline 在最後一次 ListJobs 回覆前後到期；jobs 合法、沒有 conflict，隨後仍進 `bus.unref`。即使 root after-Boundary 最終以過期返回 HELD，own Unref 已發生，不符合 v2 expiry 切點的「mutation 前已到期則零副作用」。

**最小修法：** 在 `bus.unref(unit)` 緊前重做 `_deadline_check`（如 acquire 緊前的做法），保留原單次 Unref／未知 partial 不重送規則。補 synthetic bus 在最後 jobs/drain 期間令 monotonic 跨 deadline 的 consumer/helper 負例，斷言 Unref calls 為 0；不要加 retry 或放寬 Permit。

## 3. 可以接受的窄 source 成果

以下不因 full-native C1 未解而否定：

- guard-acquire／guard-close 已不包 Ref/Unref loop；每筆 reference 走獨立 INTENT、before Boundary、helper、prediction、after Boundary、outcome，成功時更新 checkpoint。after-Boundary drift 保存受證單步 outcome 為 HELD、不更新成功 checkpoint；沒有繼續下一個 manager mutation。
- `_unit` 現為 file-only CAS；N 的單次 Ref 是下一筆獨立 step。production transaction 已無 `run_unit_load` caller，typed manager 的 LoadUnit/RetireUnit seam 是 tripwire，而不是成功替身。
- restore 順序已閉合為 quiesce → sorted install-link CAS → reverse apply file mutations → 有 apply reload outcome 才一次 restore-reload → N release/GC → baseline resume → sorted G releases → guard-close。same-marker 先 marker-release，不重取 guard；fresh 只接受 COMMITTED、前 holders 全部受證配對 release，另取 restore Permit／新 leg。
- partial apply suffix 已釋 holder 而未 COMMITTED 時，root/backend 都拒絕 `RESTORE_RELEASED_HOLDER_REQUIRES_OWNER`，不補 Ref、不再 Unref。same-process 保留原 guard／marker／holder 描述符；遺失即拒絕。
- `restore_owned` 每步呼叫 root `accept`，其 replay 成功才前進，不再把整批執行完等 `_finish_restore`。root 的動態 release leg 只來自 `_proven` 的本 leg acquire／N quiesce Stop。
- named ABSENT 依 immutable original catalog 或仍被 cached FragmentPath／DropInPaths 引用而保留；真 reader 用 `_row` 查實際缺席，存在但未盤點的 fragment 仍拒絕。
- 原 holder check 使用當前 sealed props、原 child/control/source/bus FD、sender、epoch、own Refs；helper check 不 Ref/Unref。release 有原連線預裝 match、作廢舊 removal、精確事件與兩次確切 NoSuchUnit；foreign ref 不被代釋。
- predictor 使用凍結 reference prefix／native witnesses／original catalog，不在 replay 中讀 WAL。typed 正例的 zero-I/O tripwire實際包住 production predict，但是否通過仍以主責最終收據為準。
- `_replay` 的 empty HELD 僅容許 identity 結果且比對 expected/phase；empty DONE 仍拒絕。`_finish_restore` 的 empty/None HELD 直接返回 HELD，不冒 RESTORED。

## 4. D3、history 依賴及測試覆蓋判斷

### direct causes 不等於自動違反 D3

restore 表對 N 明列原 creation、apply acquire／已證 release、實際 activation outcomes；release 再帶 root 已證本 leg acquire 與實際 quiesce Stop。無 activation 就不造 Start/Stop。**在每條 binding 都受證且可由固定 history/prefix 唯一追溯時，不必為了表示法把所有 ancestor 重複展開成第二套傳遞圖。** 因此不以 report 的「不是完整傳遞圖」一句單獨判 REJECT。

但目前不能簽 D3 完成：B1 的 apply causes 缺席與 effective spec 未受 root before-hook 獨立核對是真缺口，不是列表表示法；missing/future/foreign/duplicate/unfinished 的 this-leg ancestry 負例亦未齊。

### authenticated history 是允許依賴，不要求另一套 parser

`_restore_history` 核 apply envelope SHA／release／plan／immutable baseline；backend `_verified_history` 以 WAL chain、witness、逐步 pure prediction、checkpoint 一致性取得 history。root 從此 history 自己排 restore 表、逐次比 action，再 accept 重播 outcome。這種分工本身可接受；不因共用 approved predictor 就要求另一套 WAL parser。

可是歷史驗真、before-hook 授權、after replay 是不同義務。witness 存在和事後 prediction 不能補 B1 的「錯 reference 先做了」。此次要求的是現有 root 接點補有效 binding，不是新增 parser。

### 已見 actual consumer 與仍缺的矩陣

- typed 檔確實經 `NativeSession.execute/restore/_recover`，使用真 Git/FS/FD/flock/WAL；不是只測 token 或手填成功 outcome。manager、host approval、verification subprocess 明示 synthetic。
- apply 負例有 returned beforeSubject tamper、backend 後換 apply table 的 foreign unit；restore table 有 insert/reorder/duplicate/foreign-unit，以及刪去一個合法 cause 的攻擊。這些測到 **action 層**，沒有測 B1 的合法 action＋錯 authority spec。
- restore 的 `foreign-cause` 測例實際是截短合法 causes，不是另外證明 future／foreign tx／duplicate／unfinished cause；未見動態 release leg 的 missing/future/duplicate 攻擊、批次 accept 失敗後零下一步的專門注入。
- reference witness 竄改／刪除有 guard acquire 個案；source mismatch 有 reload 個案。不能概括成 v2 §4 八種 Ref/Unref 的每個 witness/source/holder 切點都已覆蓋。
- partial release 測試有 N release 後與 G release 後；fixture 只有一個 active G，不能冒稱「多個 G 的每個 release 後」皆驗。
- helper 測到 pending same-unit job 拒絕、舊 removal 作廢、錯 sender、GC 未觀察、foreign own refs 分離；仍未齊延遲舊 cookie、錯 header/name/path、一次 NoSuch 後重建、release epoch 漂移等完整矩陣。O1 C6 原七類反例（含 masked／unknown-interface）仍未逐一證成。

## 5. 原 RED→GREEN 與測試誠實界線

- `T1-final-unit-boundary.json`：transaction hash 與 final 相同；sequence 9 file-only unit outcome durable，root replay HELD prefix 成功，zero-I/O predictions=18，foreign bytes/inode exact，注入後 manager calls=[]。接受這個原反例的窄 GREEN，不叫 full-native 成功。
- `T1-checkpoint-2-intent-tamper.json`：adapter/transaction hash 均與 final 相同；root `check_intent` 在第一個 Ref 前拒絕 returned beforeSubject tamper，manager calls=[]。接受此窄 GREEN，不延伸為所有 sealed authority tamper 已覆蓋。
- 早前 5172 的 adapter25／transaction31／canonical22 結果與 typed7 的 6pass1failure 依 seal 保留。`checkpoint-2-lock-diagnostic.json` 只證同三個 production hashes 的單正例 97.679s、events=[]、無 guard bypass；不把它當 final typed22／六套全通。
- `LEASE_KERNEL_LOCK_IDENTITY` 的一次失敗原因仍未明。report 的 `/proc/locks` seq_file 假說不是已證原因；不得改稱環境問題，也不得放寬 guard 或用 retry 掩蓋。
- capture 在 5172 後變更；舊套件結果不能覆蓋最後 capture hash。最終六套 raw completion、exit code、skip/failure、source hash 清單仍缺。

## 6. 獨立的 full-native gaps（不拿來阻擋合法 primitive）

1. **C1 真 after-file Boundary 會拒絕：** `_canonical_observation` 對 non-template 的 known fragment＋GetUnit NoSuchUnit 回 `UNIT_NOT_LOADED`，`native_capture` 原樣傳遞。因此受控 N file-only CAS 後、Ref 前，真 fullCapture afterBoundary 也無法過。該單步 file outcome 可保存為 HELD，但不能宣稱真 apply 可走到 Ref。synthetic 正例沿用 missing timer 模型，檔首／report 都有揭露；未見 production 用 synthetic reader 冒 native 成功。
2. 原 PROPS12 的 inapplicable 欄位完整等值、missing service 原件、template 例外仍未證；MainPID=0 的 applicable 證據不是完整十二欄批准。缺 deadline service loaded Environment 時不能把 disk pins 當 loaded；allLoadedPins／原 approved baseline 等值仍未證。
3. A1/A2 與 root 私有 UUID observations 只到元件正常路徑，非 NativeSession full-native；stub 的全部 InvocationID/Result 等欄位未有原生觀察覆蓋。
4. cookie 只建立同 manager epoch 的排序界線；精確 removal＋NoSuch2 不證唯一 Unref 因果，也不排除 foreign ABA。
5. 未發現四個 production 檔把 LoadUnit 當 getter 或直接改 SOURCE28/schema；但 SOURCE28、manifest、完整 diff 不在本包，這不是其 byte-exact 重驗。seal 明示 native/runtime manifests 尚未 repin；只能在 source 被接受後由 root 沿既有流程處理，不能為本次 REVISE 候選先批准 pins/nativeAllowed。

## 7. 建議主責驗收（本 worker 均未執行）

先在**開發隔離的完整候選 checkout**驗 exact HEAD/tree、七個 seal hashes、全部 14 檔 diff 與 SOURCE28 不變；不要從缺基底依賴的 review packet 直接跑，也不要在正式機跑測試。

沿既有批准的非零 owner、groups=[] 環境執行；以下變數須由主責核定，不猜 UID/home：

```sh
# SRC=完整 checkout；OWNER_UID／OWNER_GID／OWNER_HOME=已核定測試 owner
for suite in adapter transaction restore_canonical typed_restore_canonical capture systemd; do
  (cd /tmp && setpriv --reuid="$OWNER_UID" --regid="$OWNER_GID" --clear-groups \
    env -i PATH=/usr/bin:/bin HOME="$OWNER_HOME" LANG=C.UTF-8 \
    /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_${suite}.py") || exit 1
done
(cd /tmp && setpriv --reuid="$OWNER_UID" --regid="$OWNER_GID" --clear-groups \
  env -i PATH=/usr/bin:/bin HOME="$OWNER_HOME" LANG=C.UTF-8 \
  /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_unit_reference.py" PureTests -v)
```

這是已知入口的最低回歸建議，不冒稱 seal 未列名的「六套」就是上述清單。另沿 report 所列既有入口驗 manager／owner_observer／reload_backend／native_ci 與原 source/pins 回歸；這些測試 source 本次未可讀。保留兩個原 root injection 的同點驗收。B1、B2 與上列 ancestry 負例目前沒有現成測試名稱，不能捏造已可執行命令或結果。

NativePrivate 只能另依既有批准的私有 root/userbus 驗收程序操作；本審不授權重跑有副作用 probe，更不授權正式操作。主責須提供最終套件 completion/raw 與鎖失敗診斷，不能以單正例或 synthetic 全綠替代。

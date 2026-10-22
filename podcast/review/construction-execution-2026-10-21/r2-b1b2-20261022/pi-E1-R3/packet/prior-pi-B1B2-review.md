# Pi — exact B1/B2 source review

## 判定：ACCEPT_NARROW_B1_B2

| 項目 | 判定 | 範圍 |
|---|---|---|
| Spec compliance | **ACCEPT_NARROW_B1_B2** | prior-pi-findings 的 B1／B2 已在原 production 接點修正；未見仍可通過該接點的合法 action＋錯 referenceSpec 反例。 |
| Task quality | **ACCEPT_NARROW_B1_B2** | 修法集中、consumer 注入可達、正例未換成硬塞 outcome；接受 source 與測試設計，不代簽仍未完成的 root 全套驗收。 |

**不是 whole B3／native／M2／CI／deploy 接受，不批准 source/runtime repin。** 原 v2／v2.1、完整 Capture／Permit／SOURCE28、原 baseline、FD/inode custody、owner activation 裁示保持；nativeAllowed/formal 仍 false。E1、C1 owner 新標記／實作不在本 diff，不在本判定內。Pi 與 root 同 OpenAI，不是跨 family 簽字。

## 1. 審查身分與可證範圍

- 依 seal 審 Cloud HEAD `b480fa121b74085b205faa0987b692544f6e4dba`、tree `071c9692d213b3c1d24978ad0ff60a05d3be6a67`，base `0c7d58c07ea75bfc1a77426a7c0bba9a8ca55200`。
- 已讀三項指定原件：`packet/work-order.md`、`B1-B2-report.md`、**固定 base→b480 完整** `review-package.diff`，不是 HEAD~1；並讀三個 production 全檔、兩個變更測試全檔、prior findings、v2／v2.1 與五份 root 結果／收據。
- `task_read` 回傳的 production SHA256 與 seal 相符：
  - `native_adapter.py`: `8cddcc2880636f34a8527df7ce2ff1e58459be8b0c5e2e11bdfd50388e1f50fa`
  - `native_transaction.py`: `2f8e0840cbf76ab83572e64ac9582af488acb8a16db7552e1f4c22e01cd3592e`
  - `native_systemd.py`: `d130601fbe01bc255859a087a61a78bf35dc3f8e2846304f29bf491735349190`
- diff 只列三個 production、兩個測試與報告，共六路徑；未列 native_capture／trust／entry、manifest／workflow 的修改。**SOURCE28 未變是 root seal 的證明，本 worker 未獨立讀驗包外 SOURCE28。** 亦未自行驗 Git tree、live metadata 或執行任何測試。
- typed 測試依賴的 `test_native_restore_canonical.py` 基底不在可讀包；可追本檔新增 consumer 呼叫及 production 路徑，但不宣稱獨立審完基底、其他 suite 或 root probe 原始碼／raw logs。

## 2. B1：已閉合真正執行的 reference authority

**路徑／函式：** `scripts/friday-operator/native_adapter.py::_Boundary.{check_intent,_reference_authority,accept}`、`closed_apply_table`、`closed_restore_table`；`native_transaction.py::{intent,step,_reference_spec,_reference_step,_apply_reference_causes,predict,restore_owned}`。

### 授權與副作用時點

實際鏈為 `NativeSession.execute/restore/_recover` → `NativeBackend.step` → `intent` 寫 durable INTENT → **root `check_intent`** → backend preflight → full before-Boundary → mutate／`_reference_step`。真正 Ref／Unref 選擇仍取決於 spec.acquire 是否為 None，但現在在它之前：

1. root 核 cursor、transaction、sequence、beforeSubject、kind、完整 action、digest，並讀回 durable INTENT 比 exact。
2. 對六種 reference kind，root 自行重建 spec，再以 `_freeze` 全值比較 sealed `referenceSpec`；backend `_reference_spec` **沒有被用作 root oracle**。
3. 錯 unit／operation selection／leg／pairing／GC／source／causes 在這裡拒絕，尚未進 preflight 或對應 manager mutation。事後 HELD／predict 不再是第一道授權檢查。

### 獨立推導的內容

- unit/kind 取 root 預期 action；apply 表來自 frozen plan，restore 表來自已驗 history＋root `_proven`。before 取 root 當前 expected Capture；source 取 pinned helper bytes 的 SHA。
- **G acquire → guard-acquire：** root `_proven` 必須恰有一筆 guard-acquire，causes 精確等於該 outcome 身分。
- **N acquire → file outcome：** 最後 root-proven outcome 必須為 creates=true 的 `unit` 且 file.path 是 N；catalog row 的 SHA／bytes 綁 release unitRef。sealed text 並非自行授權：先驗 SHA／長度等於批准 ref，再用 root Capture 的 row／完整 file_state 與 pinned 純 `_unit_load_policy` 推導 after。沒有新增 LoadUnit caller。
- **release → own acquire：** root 用 authenticated history＋本 leg `_proven` 重建 opened ledger，逐 release 驗 acquire 配對；目標 unit 必須仍有自己的 open acquire。apply release 必為 apply leg、gc=false、causes=[own acquire]。
- **restore：** `_restore_boundary` 傳入已驗 history，Boundary 另深拷 outcomes。fresh acquire 要求同 unit 的已證 apply release 在 action.causes 且 action.leg=[]；fresh release 配本 leg已接受的 restore acquire；same-process release 配仍開啟的 apply acquire。gc 僅 restore 的 unit role 為 true。
- `check_intent` 已先比對完整 root restore action，故 causes 並非僅靠 `_reference_authority` 的「包含 apply release」檢查：`closed_restore_table` 獨立生成完整有序 causes／leg，包括實際本 leg Stop；漏項、外來、重複或未來 cause 不能靠 spec 自洽放行。這不需要第二套 generic parser。

### replay／prefix

transaction 的 apply causes 由 frozen prefix 派生；`predict` 使用該 INTENT 對應的 `prefixes[(sequence,sha)]` 切片，沒有拿後續 outcome 補 ancestry，也未新增 WAL／manager I/O。root `accept` 成功 replay 單一 outcome 才更新 `_expected/_proven/cursor`；`restore_owned` 在下一 step 前必呼叫 accept。這保留逐步 root 接受，不是 batch 執行後才驗。

**最小修法判斷：已採原建議，不需再改 production。** 錯誤 spec 不再能先 Ref／Unref 才在 predictor 發現。

## 3. B2：最後 jobs/drain 跨期限的缺口已修

**路徑／函式：** `scripts/friday-operator/native_systemd.py::_reference_release`。

順序現為早先 deadline check → re-arm audit → `drain/ListJobs/drain` → GC 清除舊 removal → **再次 `_deadline_check` → 唯一 `bus.unref(unit)`**。中間沒有另一個同步 manager read 消耗剛驗過的期限。最後 jobs 或 drain 跨 deadline 時，GC/non-GC 均在 Unref 前以 AUTHORITY_EXPIRED 拒絕。

沒有加入 retry／第二次 Unref；child 的 release-error 路徑仍回報失敗並結束，不把未知 partial 重送。此次零呼叫是 **Unref 方法呼叫為 0**；synthetic bus 的 refs 不變斷言不應擴寫成真 child 結束後原 bus holder 仍存活的 native 證明。

**最小修法判斷：三行窄修改符合原建議，無 B2 source blocker。**

## 4. 新測試是否真的到 consumer／注入點

### B1 新 15 個負例

`test_native_typed_restore_canonical.py::tamper_spec` 包的是實際 backend 的 `_reference_spec`，先呼叫原 derivation，再一致修改回傳值。`intent` 仍由 production 生成合法 action、digest 並 append；若 root 未拒絕，step 的第二次 derivation 也會得到同樣錯值。因此這不是只驗新 validator 或故意令 backend 自己前後不一致。

- **apply 10 個：** G 錯 target／leg／missing cause／foreign cause／source，N 錯 after，N release 改 acquire=None（選 Ref）／錯 pairing／GC，以及 G release 錯 target。
- **fresh restore 4 個：** acquire 錯 target、unit release 關掉 GC、release 配 apply 同 unit acquire而非本 leg acquire、unit acquire 錯 leg。
- **same-process 1 個：** execute 在 commit-seal 前中斷，經真 `_recover`，只於 recover seam 安裝 restore guard release 錯 pairing。

`state['calls']` 在目標 derivation 到達時設置；`assert_authority_refused` 要求該點實際到達、之後 manager mutation calls=[]，且追蹤到 **native_adapter.py 的 REFERENCE_AUTHORITY_INVALID**。因此僅 backend 晚拒絕、未抵達注入點或提前環境失敗不能冒綠。錯 target／操作選擇另有錯 Ref 未發生或既有 Ref 次數的斷言。

### restore causes seam 限制（已追，不因報告自述跳過）

production `intent` 在 `_reference_spec` 後、`step` preflight 在重新 derivation 後，皆把 restore spec.causes **覆寫成 action.causes**。所以僅在這個 seam 修改 restore spec.causes 不能代表可執行的 causes-diverge 攻擊；改測 spec.leg 是可達注入。既有 `test_restore_backend_table_attacks_refuse_with_zero_mutation` 的截短 causes 會走 durable action 並被 root 完整表比對拒絕，但不應把它描述為完整 future／foreign-transaction／duplicate／unfinished 或所有動態 release-leg 負例已實跑。

### 正例與 B2 helper

- 原完整 typed 正例真走 execute→COMMITTED→fresh restore→RESTORED，查原 inode／ABSENT、derived activation、Ref/Unref 順序；production predict 被 zero-I/O tripwire 包住。
- 新 `test_same_process_recovery_with_open_holders_restores_and_releases_own` 真走 execute→_recover，要求 RESTORED、兩次原 acquire＋兩次 own release，沒有 restore reacquire；N 回 missing、原 rows 保留。沒有直接餵成功 outcome。
- B2 `PureTests.test_deadline_crossed_during_last_jobs_read_refuses_before_unref` 真呼叫 production `_reference_verify`（兩次 jobs）和 `_reference_release`；第三次 jobs 正是最後 pre-Unref 讀取，令 clock 由1→3跨過deadline2。兩支 gc 均要求 AUTHORITY_EXPIRED、Unref0、refs 不變。未過期正例亦兩支要求單次 Unref。它是 helper synthetic bus 驗收，不冒 NativeSession 或真 manager 測試。
- typed 的 Git/FS/FD/flock/WAL/Boundary 是真路徑；manager／bootstrap approval／issuer／verify subprocess 明示 synthetic。`run_unit_load` seam 是會失敗的 tripwire，非可成功替代品。

**非阻擋建議：** 新 B1 共用 assertion 可再明列目標 durable INTENT 的 action／digest 與 after=None，讓收據更直接；目前 production append→hook 順序及 root 拒絕 trace 已可支持窄 source 判定，不為這項加開工單。

## 5. 驗收誠實與仍未完成事項

以下是**包內 root 收據**，不是本 worker 執行：

- `root-counterexamples.json`：B1 同點 recording-preflight→postclose 注入後 calls=[]、root REFERENCE_AUTHORITY_INVALID；B2 gc false/true 均 jobsReads=3、AUTHORITY_EXPIRED、unrefSentAt=[]。該收據 sourceHead 是 `d06109f…`，不是 b480；可沿用的依據是三個 production SHA 與本包相同，不能把 HEAD 寫成同一個。
- fast receipt：adapter25／transaction31 exit0、skip0；covering receipt：PureTests、原 foreign-runtime、before-subject probe exit0；canonical receipt：canonical22 exit0、skip0。均列 production before/after exact。
- full-positive receipt：指定完整 typed apply/fresh restore **單正例** exit0，同 production SHA；不是完整 typed suite。
- 本人提供的原 foreign-runtime seq9 durable／root HELD prefix replay／zeroIO18／foreign bytes+inode exact／零後續 manager 結果保持；包內 covering receipt提供 probe exit0，但未附該 probe JSON/raw，本 worker不另稱逐欄重驗。
- **缺 root 完整 typed22 最終 completion/raw、exit/count/skip；seal 仍寫 running。** Cloud typed38 綠及 base上15 RED 是作者回報，本 worker未執行；不能冒 root 完整38通。Cloud 原件保留三個 NativePrivate root/user-manager FAIL 與 transaction 缺 Node ERROR，沒有改算全綠。

本 source仍有 prior §6 已知 full-native障礙：`native_systemd._canonical_observation` 在 non-template known fragment＋GetUnit NoSuchUnit 時拒絕 UNIT_NOT_LOADED；故真 N file-only CAS 後的 fullCapture 仍不能藉本包通過。另 PROPS12原件等值、loaded Environment／allLoadedPins、approved baseline、完整native C1、GC唯一因果／foreign ABA均未因B1/B2消失。未見本 diff 以放寬Capture、換baseline、補holder或改owner activation去掩蓋它們。

沒有另發現足以退回本窄 B1/B2 source 的新增 load-bearing 缺陷；這不等於對整個未驗 native surface 作安全完成宣告。報告末尾指向不存在的 §7 是 E1 後續敘述殘留，不能當 E1 已交付或本 diff 含 E1 的證據。

## 6. 建議主責驗收命令（本 worker 未執行）

在**開發隔離的完整 checkout**核 exact HEAD/tree、上述 production hashes、固定 base→b480六路徑diff與 SOURCE28；不要直接從缺依賴的 packet 執行，不在正式機跑。先收回仍 running 的 typed22最終結果，再對 exact b480測試來源跑新38項，不以舊22或單正例代替新增矩陣：

```sh
# SRC=主責核定的完整 exact b480 checkout
for suite in adapter transaction restore_canonical typed_restore_canonical; do
  sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups \
    /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin \
    /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_${suite}.py" || exit 1
done
sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups \
  /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin \
  /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_unit_reference.py" PureTests -v
```

沿既有 probe 入口保留 B1/B2 同點與原 foreign-runtime／before-subject回歸，收 before/after source SHA、raw completion、exit/count/skip。NativePrivate 不包含在以上命令；另案授權的 root/user-manager驗收、C1/E1、repin／CI／部署均不由本審啟動或批准。

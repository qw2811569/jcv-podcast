# Pi — R2 v2 限定 delta 審

## 結論：REVISE

**C1 的 authority／fresh-leg 方案可接受；I1 尚須補「root 在 mutation 前驗固定表」，以及兩個封閉分支。** 不是要求重做 O1，也不是否定單 primitive 方向。以下修正限既有 adapter/backend/helper 接點，不需新 runner、session 或 owner authority。

可先合法施工獨立 R2 單 primitive 工程與元件測試；不可據此啟用完整 native apply/restore、宣稱設計全接受或 nativeDone。`65675ebaf9d08267c77c609a4a7ad85dd4a5a652` 仍 WIP，whole B3 仍 REJECT。

本審是 OpenAI/Pi source/design review，**非跨 family 簽字**。只用 task_read/task_write，未執行測試、shell、網路、VM metadata 查驗或 native 操作。

## 審核綁定與範圍

先完整讀 Claude v2，再核 v1、O1 歷史報告、四個 production 檔、original collector/guard、兩份測試及 source seal。v2 SHA256：`78b8af51367016bee82fb9654dd629605674cf7c6cf4bb6317a9c28441fc48eb`。

封包現況以 `source-seal.json` 的 65675 WIP 為準，不把 v2/O1 報告裡的 0836 舊行號當成目前 source。工具回傳 capture/systemd SHA 與 seal 相符：

- `native_capture.py`：`5b4d612832b3979037e679ff9d41132bc503e3984de664dd819b8c3abea857e2`
- `native_systemd.py`：`d3594cbd41e3cd557c72080ec3a9398f6316cfd0042c8e194da46b97a7911acc`
- `native_adapter.py`（seal 未列，另以本次讀取綁定）：`55c90e89abe30c79562b7da25419c50f0e0b3a760e3b079964e18cbf71a2b145`
- `native_transaction.py`（同上）：`60f471e80c6953feaf2178c1a9b45c1422c9f902783b5989b073494d6bba75cf`

未取得前輪 Pi 原報告；本輪 C1/I1 標籤依使用者與 Claude v2 所述對應，不冒稱逐字核過原閉合表。O1 舊報告是 0836 的歷史資料，不能把 R1–R13 全部照抄成 65675 新缺陷，也不重派已完成 observer 修正。

## C1／I1 閉合表

| 項目 | 本輪判斷 | 理由／剩餘 gate |
|---|---|---|
| C1：COMMITTED 後 fresh restore 新 holder 是否偷補 lost FD | authority 設計閉合 | 前次每個 acquire 都須有受證 release，完整 COMMITTED、無 ambiguous／restore-started；用獨立 restore Permit 和全新 leg witness。不能從 open/lost/unknown holder 補取。 |
| C1：same-process recovery | 部分閉合 | 保留原 holder 正確；但 apply 尾段已釋部分 holder、尚未 COMMITTED 的分支須明列 HELD，見 D2。 |
| I1：root 自己派生 sequence/unit/cause | 部分閉合 | `closed_restore_actions` 方向正確；只在 `_replay` 驗結果太晚，見 D1。固定表亦缺精確 prefix／file-undo／cause 分支，見 D2/D3。 |
| A1：new-unit Unref 排在 restoreReload 後 | 設計位置接受，native 待驗 | 不把 manager GC 時機當成已實測；無 apply reload outcome 的直接釋放分支也須驗。 |
| A2：loaded cached path → held not-found stub → GC | 設計義務接受，native 待驗 | reader/projector/helper 必須共同表達三個中間態，不能只改最後 target。 |
| A4：N 的 missing-before RefUnit 分支 | 封閉設計接受 | 只容許 plan/immutable baseline 確認的唯一 N；file-only checkpoint 完成後單次 Ref，自行 load+hold，不先 LoadUnit/name-show。 |

## 四個 production 檔的實際 caller 核對

| 檔案／接點 | 本封包實際行為 | R2 最小施工義務 |
|---|---|---|
| `native_adapter.py`：`execute`、`_recover`、`restore`、`_finish_restore` | execute 只比 normal `closed_actions`；specials 另外串接。`_recover` 建 restore request/新 Permit，但共用 backend；fresh `restore` 另 authorize/取 restore lease。restore_owned 跑完才 `_finish_restore`→`_replay`。 | root 派生完整 apply/restore 表並 mutation 前逐筆驗；recovery/fresh 模式由 root 決定，不採 backend 自報。 |
| `native_transaction.py`：`mutate`、`_unit`、`_restore_native` | guard-acquire=flock+Ref loop；guard-close=Unref loop+close。`_unit`=file CAS+`run_unit_load(LoadUnit)`+hold；retire=file CAS+drop+`run_unit_load(RetireUnit)`。 | 拆 durable file/ref/release/flock primitives，移除上述 R2 路徑的 Load/Retire 整包；每筆單副作用，保留完整 Boundary/WAL/witness。 |
| `native_systemd.py`：reference/helper | `_reference_payload` 仍只允許 loaded；release 只送 Unref、關 bus、回 receipt，尚無 v2 bus/sender/epoch/objectPath/Refs/GC witness。 | A4 窄分支、新 leg 身分、當前 sealed expected check/release、同原 connection typed getter、精確 GC 證據；不是沿用現有 release 收據便算完成。 |
| `native_capture.py`：`_RealReader._units/read` | 已經走 `contracts.native_systemd.observe_owner_units`，沒有舊 ambient import；只收實際 loaded services 的 pins。cached FragmentPath 要求 catalog 有 key，inventory 不會自動補已刪 leaf。 | A2 在閉合範圍用實際 `_row` 補 named ABSENT；同步 units/catalog/aliases 和 pure prediction，最後回 immutable omission/ABSENT 形狀。不得忽略 cached path。 |

另核 O1 R7 所列四個 helper caller，避免誤把 observer 元件完成當 reference custody 完成：

1. `_child`→`_protocol(..., _show)`；
2. `_manager_child`→reload 的 `_show/_environment` 或 unit-files 的 `_show`；
3. `_unit_load_child`→`_unit_load_show`；
4. `_reference_acquire`→`_unit_load_show`。

目前三個 getter 都經 `_local_observation` **另開 `_ObserverBus`**；reference 的 typed reads 並不在原 `_ReferenceBus` 上。v2 要求在原 holder bus 上讀/核對，是 R2 custody 施工接點，不是重開 observer O1。尤其 `_show` 目前拒絕 not-found；A2 不能只改 `_reload_disk_properties` 而漏掉 restore-reload 的讀取/validation 分支。

## 尚須修正的限定 delta

### D1 — I1 必須 root-before-mutation，不能只有 after-the-fact replay

v2 §3 寫「`_replay` 每處理 outcome，read_intent 後比對下一筆」。實際 apply 是 `backend.step` 完成 mutation/after boundary 後才 replay；fresh/recovery 更是 `restore_owned` 跑完整串後才 `_finish_restore` replay。這只能抓到錯誤，不能阻止表外／重排動作已執行。現有 `_Boundary.check` 沒有 intent/action/cause 參數；backend 的 `intent()`→`undo_actions()` 自驗不等於 root 獨立驗證。

必要補文／實作：

- root 先從 approved plan 和已驗 immutable intents/outcomes/witness 派生、凍結完整表及 cursor；進入 fresh leg 前先核全部 apply holder 配對 release、COMMITTED、無 pending/restore-started。
- 每筆 durable INTENT 產生後、任何副作用前，root 必須驗 sealed intent 的 kind、完整 action（unit/lane/key/operation/causes）、sequence、beforeSubject 和當前 cursor；之後才容許 full before Boundary 和單次 mutation。可在既有 root boundary 增必要窄接點，不新增通用 wrapper。
- `_replay` 再獨立核同一筆、純預測結果；只有受證 outcome 才推進 cursor。HELD prefix 同樣能 zero-I/O 重播，不借新觀察補完成。
- 測試須讓 backend 試圖 insert/reorder/duplicate/換 unit/換 cause，並斷言 **mutation 呼叫數為 0**；只斷言最終 root 拒絕不夠。

這是缺 root 固定表 enforcement，不是缺新的 restore authority。

### D2 — 固定表補 exact prefix、file undo 與尾段 recovery

v2 表裡 R-n1～R-n5 尚不能單獨作完整 dispatch 規格，至少須補下列確切列／分支：

1. fresh：先滿足全部 fresh gate，再 R-p1 flock、RG 按 unit 名排序 acquire、RN acquire。same-process：原 guard/marker FD 與原 holder 逐項 check；已有 guard 不再 acquire；若 marker 尚在，先獨立 `marker-release`，不能把 fresh R-p1 照抄。原 FD 不明即 HELD。
2. 固定 normal undo 次序須包括既有 `restore-step`：quiesce 當前 owned active timers → install-link CAS（key 排序）→ 按 apply mutation 反序的 fragment file-only CAS／pins restore-step／config restore-step／ff restore-step → 若有 apply reload outcome，restore-reload → N release → baseline active timers resume → guard ref releases → guard-close。每筆 file undo 的 originalSequence/originalIntentSha256、每筆 timer 的 lane/order/causes 都由 root 定義，不能只寫「既有」或接受 backend 的列表；零 ref/無 reload/未 activation 分支要有 exact 空列規則。
3. apply 尾段 A-s2 或部分 A-s3 已受證 release、但 A-s4 未 COMMITTED 時，不能假定 same-process 還有全部原 holder，也不能跳 acquire 後再 release 已釋 holder。最窄安全規則：**若 undo 所需原 holder 已釋，這種非 COMMITTED 尾段保持 HELD；不補 Ref、不重送 Unref。** 若要支援別的分支，須另列封閉行為並審，不可暗用 fresh-leg 例外。
4. guard-close 在兩種模式都只能 close flock；apply COMMITTED 必須以前述配對受證 release 和完整表終點為前提。restore guard-close 不得被誤標成 apply COMMITTED。

第 3 點是未列分支，不是允許擴權；以 HELD 收斂即可先施工。

### D3 — cause ancestry 要能指向本 restore leg，且不得用可變 history 補

v2 R-s1/R-s2 的 cause 指向 R-p3/R-p2，但現有 `_restore_causes` 只在初始 history 裡找、並排除 `_RESTORE_KINDS`；`_restore_histories` 又是 restore 前 history。僅「新增 kind」不會令新 leg ancestry 自動成立。

固定表應明定兩類 binding：

- 原始授權 ancestry：N 的 creation file/ref、受證 apply release（fresh）、已驗 activation Start，以及本次 quiesce Stop（有才列）；existing guard 的原 acquire/release 配對。
- 本 leg custody ancestry：fresh 的 restore acquire，或 same-process 尚開啟的原 apply acquire；release 唯一配對該 holder。

root 從 frozen apply history 加當前已受證 restore prefix 派生 direct causes/可驗的 transitive ancestry，固定排序，不允許未完成／未來／foreign／重複 cause。N 未 activation 不自造 Start/Stop；R-s1 不能只憑一個 acquire pointer 而丟失 creation/activation 證明。projector 只讀凍結資料，不開 WAL；現有 `_retire_activation/_activation_events` 的 WAL 讀取不能照搬到 pure predictor。這仍是同一 root table 必要接點，不是新 owner decision。

## A1/A2：列 native 驗證 gate，不冒實測

接受 newUnitUnref 在 restoreReload **之後**的排列；v2 的「必然 HELD／GC 不會發生」在本審只能當 manager 行為假設，不能作 native 結果。

主責須在 root 私有 UUID／真 nonzero owner bus 核：

- file CAS 後持 ref 的 N 是否仍 loaded、保留 cached FragmentPath；該 leaf 真的 ABSENT，reader/projector 完整形狀一致。
- 移除 install link 後、reload 前的 manager dependency；reload 後是否成 held not-found stub、FragmentPath 清空，十二欄精確何值。`_reload_spec/_reload_validate_spec` 現在要求 fragment file 存在，`_reload_policy/_reload_disk_properties` 同樣須有 **只限受證 N** 的封閉遷移，不全域放寬 loaded/file 規則。
- Unref 前在原 bus 安裝 match；signal envelope sender=manager epoch、header path=Manager path，UnitRemoved 內容的 name/objectPath 精確等於 N（不能把 unit objectPath 誤當 Manager signal header path）。再兩次非載入 GetUnit NoSuchUnit。
- 無 apply reload outcome、foreign ref 未 GC、GC timeout、manager epoch 改變：按表 HELD，不補 load/reload/ref，不釋 foreign reference。

失敗保留確切缺口；不改 baseline/schema/owner target 來使測試過。

## O1 R13／allLoadedPins：原契約缺口與 consumer bug 分開

### 可由 source 確認的契約鏈

- `original-collector.py` 的 LANES 含十條舊 lane **加新 deadline**；`_sample`（使用者所指約 :444）明定 `coverage['allLoadedPins'] = set(loaded_lanes)==set(LANES)`，不是只要求「有 loaded 的那些」。`_unit_state` 以前對 configured names 跑 name-show，service 未 loaded 時可能由讀取誘發載入。
- `native_capture._units` 現在使用 nonloading GetUnit；new deadline service 若 NoSuchUnit，只有 truthful missing properties，沒有 Environment loaded pins，因此 lane 不進 lanepins。`read` 的 allLoadedPins 必為 false。
- `original-capture-guard._validate` 只驗 coverage keys/types，**允許 false**；`_semantic` 仍比較該值。它不是執行 authority，也不把 false 變 complete。實際 native authority 的 `native_adapter._complete` 要求無 gap 且全 coverage true；`validate_plan` 又要求 loaded pins keys 精確等於全部 LANES、值等於 disk pins。
- 即使跳過上述入口，`native_transaction._reload_before` 也要求所有 lane service 已 loaded；這不是只有 coverage 一個 bool 的問題。

### 分類判斷

| 分類 | 本輪判斷 |
|---|---|
| `native_capture` bug？ | **新 deadline service 真未 loaded 時 coverage=false 不是 bug，是遵守原 all-LANES 契約。** 不得填 disk pins 冒充 loaded Environment、不縮 LANES、不改 true。A2 cached-path 缺 named ABSENT 才是另外可修的 reader/projector 工程缺口。 |
| 原 contract 衝突？ | 在「該 service 未 loaded＋嚴格非載入＋all LANES loaded pins 必全」這組前提下確實不相容；舊 name-show 能取得 loaded 值，不代表其無載入副作用。R2 新 timer Ref 不能倒過來替 apply 前的完整 baseline/Boundary 補證。 |
| 已證真 baseline 壞了？ | **尚未。** 本包無 SOURCE28/批准 baseline 原件與全 Capture native 收據；typed fixture 每個 service 都設 loaded/pins 只是 synthetic 前提。不能把 O1 舊 R13 的機制判斷升格為這個真 baseline 的逐列事實，也不能宣稱所有自然 manager 狀態永遠不可能完整。 |

因此：若私有 native 當下新 deadline service 未 loaded，完整 apply/restore native 的入口會被擋；若 immutable baseline 本來含 reader-induced loaded rows，還會有 semantic drift。必須保存逐列 baseline/current GetUnit、Environment、coverage 和 refusal 收據。不能為驗收先偷偷 load/ref service，也不任意改 SOURCE.json/source/28、normalize/reapprove baseline。是否另開 baseline/contract 授權案由主責/owner 決定，本審不代選。

**這個缺口不代簽、也不禁止獨立 R2 工程。** 可以在既有邊界內實作 file-only／單 Ref／單 Unref／root pre-dispatch／frozen ancestry，做標明 synthetic 的 protocol/cutpoint 測試及另案受控私有 native primitive 驗證；完整 canonical/nativeDone 須等真 baseline 與 coverage gate 證明，不能用假 full Capture 代替。

## 缺件、風險及建議驗收

缺：真批准 baseline/SOURCE28 bytes、原 owner decision bytes、私有 UUID native receipts、issuer/trust 原件、前輪 Pi 原閉合表。只能核可見 caller 已分開 restore request/Permit，不冒稱重驗 issuer 或 owner 原件。source seal 所稱 observer component native 是上游範圍描述，本輪未拿到其實測原件。

主責在 **開發／批准的私有測試環境**（不是正式 writer）先核 physical repo/host、nonzero owner 與 clear groups，再跑已存在入口；下列命令本輪均未執行：

```sh
python3 -I -B scripts/friday-operator/test_native_owner_observer.py
python3 -I -B scripts/friday-operator/test_native_systemd.py
python3 -I -B scripts/friday-operator/test_native_manager.py
python3 -I -B scripts/friday-operator/test_native_capture.py
python3 -I -B scripts/friday-operator/test_native_restore_canonical.py
python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py
```

canonical/typed 須按原測試環境以真 nonzero owner、`setpriv --clear-groups` 既有安全入口執行；owner 名稱/uid/gid 命令參數本包未提供，不猜。其餘 prototype79/source36/pins 的 runner 路徑不在允讀包，請沿主責既有命令，不捏造入口。新 R2 suite 入口待實作提供。

新驗收必含 D1 mutation-before 拒絕、D2 部分 release 尾段 HELD、D3 cause attacks；每筆 ref primitive 的 drift/expiry/lostFD/partial/missing-tampered witness/durability cuts；原 file-CAS 注入點的 durable first outcome、rootReplayedHeldPrefix、後續 Load/Ref/Unref=0、foreign bytes/inode exact。最後另跑 A1/A2 真 manager gate、完整 apply→COMMITTED→fresh restore、原 inode/ABSENT/activation target、zero-I/O replay 和 cleanup。測試數是既有 suite 標籤，不宣稱本輪通過。

本次只新增此報告；沒有修改 production code、SOURCE28、Capture schema、Permit、immutable baseline 或任何 native 狀態。

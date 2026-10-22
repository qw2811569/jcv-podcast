# 獨立跨 family source 審查：B3/R2 native source 修正（B1／B2／E1／R3／C1＋4c 修正）

## 判定

| 項目 | 判定 | 一句話理由 |
|---|---|---|
| Spec compliance | **ACCEPT_NARROW_R2_SOURCE** | B1／B2／E1／R3／C1 都在既有 production 接點修正，root 在第一個 job／file／Ref／Unref 之前用自己的狀態綁定；Pi 的 C1-1（`_main` 四鍵）已在 4c 修正。 |
| Task quality | **ACCEPT_NARROW_R2_SOURCE** | 修法集中，負例確實經過 consumer 與 root hook；Pi 的 Q2（`r3_apply` 同名覆蓋）已改名修正。只剩兩處文件註解過時（非阻擋）。 |

**接受範圍只有：** 下列六個 exact production bytes，加上本輪 B1／B2／E1／R3／C1 source 修正與 4c 的 `_main`／測試 helper 修正。
**不接受、不預簽：** final frozen matrix（仍在作者 Cloud 跑，**PENDING**）、native acceptance、PROPS12、loaded Environment／allLoadedPins、approved baseline、full-native、staging、formal、repin、CI、deploy。`SOURCE.json` 的 `nativeAllowed:false`、`formal:false` 未變，也不因本審改變。

## 1. 審查身分與 exact subject

- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`（`environment_kind=anthropic_cloud`）。`get_session` 回報 `session_context.model=claude-opus-5-5`、`external_metadata.last_served_model=claude-opus-5-5`。我不是實作 session（實作為 `session_014ssXXWA8Muu1wDgc3uyMPS`）。root 與 Pi 是 OpenAI family，所以本審是跨 family 的審查。
- head：`285f7fcff723b7996dee89c916def60944ae5278`（含 Cloud 實作 `4c2679b`），從 `origin/p3/b3-r2-completion-20261022` 取得。
- base：`eaea2bf11ab4a7b8a22407b2893d100b4cb7fdfc`。審的是 `eaea2bf..285f7fc` 的完整差分，**不是 HEAD~1**。
- 我在 head 的 detached worktree 實算六個 SHA256，全部與指定值相同：

| 檔案 | SHA256 |
|---|---|
| `native_adapter.py` | `8cd7f308eabb3c90ee7f0e45ea223ed5afebced700ec17ffc5f394bc3176386c` |
| `native_systemd.py` | `b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5` |
| `native_capture.py` | `907a9d540575e16c2a0d7eaced62087233380392d0e094f75e1fdb36ad200e65` |
| `native_transaction.py` | `2f8e0840cbf76ab83572e64ac9582af488acb8a16db7552e1f4c22e01cd3592e` |
| `native_entry.py` | `0ac17a541b0a540ac5d9bbf766b9a3b1b46fc3e885ea9be9bd2cc317aeb5cf00` |
| `native_trust.py` | `2bf1dedf6bf28460fe56bfc46f6f4b2d256e5b4b475880c68622bb5a4ca4fd0f` |

- `git diff eaea2bf 285f7fc` 對 `SOURCE.json`、`NATIVE-SOURCE.json`、`source/`、`native_entry.py`、`native_trust.py`、`.github` 都是空的。production 差分只有 adapter／capture／systemd／transaction 四檔（另有四個測試檔）。SOURCE28 bytes 不變，synthetic `nativeAllowed`／`formal` 仍是 false。
- 既有 runtime／native pins 是刻意保持 stale，等本 source review 後才 repin；本審不把這件事當成新的 source bug。
- **我實際做的：** 讀 repo `CLAUDE.md`／`AGENTS.md`；逐行讀四個 production 差分與相關呼叫端（`_Boundary.check_intent`、`NativeBackend.step`、`_reference_spec`、`_apply_reference_causes`、`_timer_spec`／`_restore_spec` 的 restore-timer 分支、`_unit_file_state`、`closed_restore_table`、`_RealReader._units`／`_absence_allowance`、`_canonical_observation`、`_validate_observer_proof`、`observe_owner_units`、`_main`、`_reference_release`）；讀 4c 的測試差分。讀 v2 協定、v2.1 addendum、owner decision、三份 Pi review、Cloud C1 report，以及第 6 節列出的 JSON／raw log。
- **我沒做的：** 沒有跑任何測試、模型、native probe、CI 或 VM。沒有改 production、manifest 或 pins。Native graph index 是 stale 的，所以我只用 exact source／`git diff`／`grep`，**沒有 graph 證明**。

## 2. 實際副作用順序（durable intent → root hook → boundary → mutate → after → outcome）

`NativeBackend.step`（`native_transaction.py:2653-2700`）的實際順序如下：

1. `self.intent(...)` 寫入 durable sealed INTENT（WAL append＋fsync，`_append` `:446-460`）。
2. `check_intent(intent)` 呼叫 root `_Boundary.check_intent`（`native_adapter.py:288-333`）。它先比對 cursor 列、kind/action、sequence、beforeSubject，以及 durable `read_intent` 與傳入物件完全相同；**接著做本輪新增的 referenceSpec／timerSpec／restoreSpec／effects 綁定**。
3. 才輪到 backend preflight（`*_PREFLIGHT_DRIFT`）。
4. 然後是完整 before-Boundary（`boundary.check`），再 `mutate`。
5. 接著 `predict`，然後完整 after-Boundary；失敗就寫 `HELD_REQUIRES_OWNER`。
6. 最後是 durable outcome／checkpoint，再由 root `accept` → `_replay`，cursor 才前進。

root 若拒絕，INTENT 已 durable 但沒有 outcome，成為 ambiguous／HELD。在那之前沒有任何 manager job、file CAS、Ref 或 Unref。所有 restore leg（`_recover` `:672`、`restore` `:709`）都經 `_restore_boundary`，會帶入已驗 history；apply（`:686`）不帶 history。所以 `(restore or self._history is None)` 能擋住 apply 的 reference kind 混進 restore leg。

## 3. 各修正項（Spec compliance）

### B1：root 自己推導有效 referenceSpec — 符合

位置：`native_adapter.py::_Boundary._reference_authority`，由 `check_intent` 對 `_REFERENCE_KINDS` 呼叫。

- 輸入只有 root 狀態：
  - `self._expected`（root 自己 replay 的 Capture）；
  - `self._proven`（本 leg root 已 accept 的 outcome）；
  - `self._history`（restore 才有，已驗 immutable apply history）；
  - `session.release['unitRefs']`；
  - pinned helper 的純 policy（`_unit_load_policy`、`_MISSING_TIMER`、`_source_bytes`）。

  沒有呼叫 backend 的 `_reference_spec`、`_reference_open_history` 或 WAL。
- **ancestry**：從 history＋proven 重建 `opened`，同 unit 重複 acquire、release 沒配對 acquire 都會拒絕。
  - guard acquire：cause 必須是唯一的 `guard-acquire`。
  - N acquire：before 必須是 `_MISSING_TIMER`；baseline timers 不含 DEADLINE；`_proven[-1]` 必須是建立 N 的 `unit` file-only CAS。
  - release：cause 是自己 leg 的 acquire。
  - restore acquire：要求 history 中恰好一筆前次 release，在 causes 內，而且 `leg==[]`。
  - restore release：
    - fresh 時 `legs[:1]` 等於 restore acquire；
    - same-process 時原 apply acquire 必須在 causes 內。
  - 只有 restore 的 unit-role release 會有 `gc=True`。
- **N 的 sealed 文字**：只有在 bytes 的 SHA／長度同時等於 catalog row 與 release ref 時才使用，再交給純 policy 算 `after`。
- **與 backend 等值（正例不會被誤擋）**：我逐鍵對照 `native_transaction.py:1702-1745` 的 `_reference_spec`＋`_apply_reference_causes`。
  - 兩邊鍵集合都是 kind／unit／leg／before／after／policy／gc／acquire／sourceSha256／causes。
  - `file_state` 兩邊都排除 ABSENT（`_unit_file_state` `:1828-1833`）。
  - `unit_install_dir`：root 用 `str(directory)`，backend 用 `str(path.parent)`，兩者相等。
  - restore 的 causes 兩邊都取 root 表列的 `action.causes`。

  靜態上看不出合法路徑會被誤擋。
- backend 在 preflight（`:2677-2680`）與 mutate（`:2536-2542`）又各驗一次 apply causes。這是第二道防線，不是 root 的 oracle。

### B2：Unref 之前最後一次檢查 deadline — 符合

`native_systemd.py::_reference_release` 在 drain／job 檢查之後、`bus.unref(unit)` 之前，加了 `_deadline_check(value['deadline'])`，與 acquire 路徑（`:1694`）對稱。過期時 child `_fail`，不送 Unref，INTENT 沒有 outcome，結果是 HELD。剩下的是 check 與 unref 之間不可消除的極短窗口，與 acquire 相同；這是能力界線，不是 bug。

### E1：只有 loaded row 提供 Environment — 符合

在 `_canonical_observation` 裡，只有 `row["LoadState"]=="loaded"` 才寫 `environments[name]`；not-found stub 保留自己的 typed row，但沒有 Environment。Reader 對非 not-found 要求 `LoadState=="loaded"` 並讀 env（`native_capture.py:597-605`），所以語意一致。這沒有偽造 Environment，`allLoadedPins` 的算法也沒變。

### R3：root 固定 timer／restore decision 與 effects scope — 符合

- `_RESTORE_ACTIVATION_DECISION` 是 root 常數，與 backend `_RESTORE_DECISION`（`native_transaction.py:40`）同值，但 root 不向 backend 取值。
- restoreSpec 只能有恰好四個鍵 `{decision,causes,timerAction,timerSpec}`，並且：
  - causes 必須等於 root 表列；
  - root 自己推出的 `timerAction` 必須相等；
  - 必須非 noop，而且沒有 fileOperation。
- `_timer_authority` 從 root Capture 推出：
  - unit 名稱；
  - noop；
  - 是否 enable／activate 二擇一；
  - pinned source SHA；
  - link 是否真的需要改。

  需要改 link 時，sealed text 必須先對上 catalog SHA／bytes，再跑純 `_unit_file_policy`。我逐行對照 backend `_timer_spec`（`:2086-2120`）與 `_restore_spec` 的 restore-timer 分支（`:2855-2865`）：結構等值，**`physical==enabled` 時 `noop=False` 但 `files=None`** 這個分支兩邊一致。
- `_timer_effects` 用 root 的 `_expected` 產生每列 before image，pairs 的順序與 backend `_timer_scope`（`:2122-2131`）相同；未列的 link 記為 `{'type':'ABSENT'}`。它與 sealed `authority.effects` 做精確比較，所以缺列、多列、重複、before image 錯都會在 job／file call 之前被擋。
- root 原件證據（實跑，synthetic manager）：

| 收據 | before | after |
|---|---|---|
| `timer-envelope-decision-*` | adapter `5e79…` 先送出 `StopUnit` 才 `RESTORE_SPEC_INVALID` | adapter `8cd7…` `TIMER_AUTHORITY_INVALID`，在 `check_intent` 擋下，`callsAfterTamper=[]` |
| `timer-envelope-scope-*` | 先 `StopUnit` 才 `OUTCOME_EFFECT_SCOPE` | `TIMER_AUTHORITY_INVALID`，`callsAfterTamper=[]` |

  after 的 systemd 是 `fe93…`。差別只在 `_main`／`_reference_release`，不影響這條 timer root gate。

### C1：manager-object-absence sentinel — 符合 owner 裁示

依 `owner-decision-manager-absence.json`（B3-MANAGER-ABSENCE-20261022），missing row 代表「檔案已 durable、但 manager 物件還不存在」，**不是**從不存在的物件讀到的 properties。

- **Reader allowance**（`native_capture.py::_absence_allowance`）：只對 N。下列條件全部成立才給 `{N:path}`：
  - baseline 的 N 是 canonical missing row，而且 fragment 是 ABSENT；
  - root phase `unitBytes[key]` 是 file row；
  - release ref 的 SHA／bytes 相同；
  - **實際 inventory** 的 `catalog[key]` 等於核准 row。

  只要一項不成立就是 `{}`，回到原本拒絕。allowance 綁的是 baseline＋root 核准的 filephase／release＋exact inventory，最多一筆 N。
- **Observer**（`_canonical_observation`）：
  - `_absent_allowance` 驗格式：≤1 筆、在 configured 內、非 template、`.timer`、絕對路徑、已正規化、basename 相符、無控制字元。
  - 只有 GetUnit 回 NoSuchUnit，**而且** ListUnitFiles 列出的 exact fragment 路徑等於 allowance 時，才產生 canonical missing row，並另外輸出原始 witness `{getUnit:"NoSuchUnit",fragmentPath,unitFileState}`。
  - 其他已知 fragment 仍是 `UNIT_NOT_LOADED`。
  - NoSuchUnit 時 `_typed_unit_row` 不做 Properties.Get，沒有 LoadUnit getter。
- **Parent validator**（`_validate_observer_proof`）：
  - 保留 source SHA／pid／startTicks／uid／gid／groups 的綁定；
  - absence 必須是 allowance 的子集，path exact，row 是 missing，沒有 Environment。
- **Reader 再驗一次**：
  - missing row 必須有對應的 witness；
  - 非 missing row 不得帶 witness；
  - N 不得出現在 environment。

  所以 loaded pin 無法被捏造。
- **cached fragment**：Reader 對 `FragmentPath` 不在 catalog 的情況，先以 `_row` 確認葉節點真的 ABSENT，才加入 named ABSENT；未知的實體檔仍然拒絕。
- **完整邊界仍在**：file-only CAS 有自己的完整 after-Boundary；root `accept` 之後才進到下一筆獨立的 `unit-reference-acquire`（Ref primitive）。
- **4c 修正（Pi C1-1）**：`_main` observer 分支要求恰好 `{owner,home,names,absent,timeout}` 五鍵，並在 names 驗證後呼叫同一個 `_absent_allowance(p["absent"],p["names"])`。其餘 account／home／timeout／source SHA／demotion 不變。
  - `observe_owner_units` 送出的 payload 也是這五鍵，parent 與 child 一致。
  - 多鍵、少鍵、壞 allowance、不在 names 內的 allowance 都在建立 bus 之前拒絕。

## 4. Task quality

- **Q2 已修**：舊 `r3_apply(self, lane, active, mutate)`（`test_native_typed_restore_canonical.py:1184`）恢復，新 helper 改名為 `r3_apply_backend`（`:1261`）。三個新呼叫點（`:1281`、`:1303`、`:1368`）已更新。用 `grep` 確認：沒有 5 參數呼叫走到舊 helper，舊四案仍用 3 參數。沒有刪任何測試。
- **新 dispatch regression**（`test_native_owner_observer.py::dispatch`）：在 in-process 跑真的 `_main`，包括 memfd source 與 SHA、stdin payload、schema gate、`_observer_child` 的 uid／gid／groups／env 檢查，最後交 parent validator。只換掉 `_ObserverBus`（SYNTHETIC），並明確標示。正例有 `{}` 與合法 `{N:path}`；負例有 legacy 四鍵、多鍵、壞 allowance、不在 names 內，且都斷言 bus 建立 0 次。
- **非阻擋 N1（只是文件）**：
  - `native_systemd.py::_missing_observation` 的註解仍寫「NoSuchUnit projection for a name WITHOUT an on-disk fragment」，現在它也用於 C1 有 fragment 的 absence。
  - `_absence_allowance` 的 docstring 提到「GC release 之後、fragment retire 之前」這個切點，但 root restore 表的順序是 retire → reload → N release，這個切點不會出現。

  兩者都不影響行為。最小修法是下次碰到這些檔案時順手改註解，不必為此另開 commit 或 repin。
- **非阻擋 N2（設計註記，不是 bug）**：`_timer_authority` 本身不檢查「resume 只用在 baseline 曾 active 的 lane」。不過 action 已被 `check_intent` 強制等於 root 的 `closed_restore_table` 列，而該表只對原始 active lane 產生 resume；backend `_restore_spec` 也有同樣檢查。這裡沒有可走通的反例。

## 5. Findings

**沒有阻擋 finding。** 我沒有找到「合法 action 配上錯的 spec／scope／before／cause，卻能在 root hook 之前或繞過它產生副作用」的路徑，也沒有找到合法路徑會被 root 誤擋的不等值。上述都是**靜態**結論，我沒有執行任何測試。

## 6. 證據分級（實跑 vs 靜態 vs 待驗）

| 證據 | 層級 | 能證明什麼 |
|---|---|---|
| `timer-envelope-{decision,scope}-before/after-correction.json` | root 實跑，synthetic manager＋真 Git/FS/WAL | R3 兩個同點反例 RED→GREEN（`TIMER_AUTHORITY_INVALID`，`callsAfterTamper=[]`） |
| `observer-wire-before.json`／`-after.json` | root 實跑，真 root→owner sealed observer | 只證明 wire 從 `BAD_INPUT`（fe93）變成到達真 observer（b05e，`wireReachedObserver:true`）；after 是 `UNIT_NOT_LOADED`、`proofReturned:false`。**不是** fullCapture 成功 |
| `r3-helper-collision-after.json` | root 實跑，legacy 4＋chain 1 | `exit 0`、`ran 5`、107.096s，SHA 為六個 exact bytes |
| `c1wire-fix-receipt.json` | root 實跑，local owner | observer 21 PASS（synthetic bus） |
| `native-reference-b05e-receipt.json` | root 實跑，私有 UUID reference component | 只證明 b05e 的 reference component 可用，cleanup GetUnit 為 not loaded；**不是** NativeSession 全流程 |
| Cloud `raw/c1-fix/*`（dispatch red/green、q2-typed 7、q2-chain 1、capture／systemd／manager） | Cloud 實跑，synthetic | 對應 4c 修正；我讀了 log，沒有重跑 |
| Cloud `raw/matrix-08507c5` | Cloud 實跑，舊 bytes | 72 tests，5 個 legacy-helper ERROR（Q2 成因）。保留原樣，**不是**最終結果 |
| **final frozen 4c matrix** | **PENDING**（作者 Cloud 仍在跑） | 未收到，不算 pass，也不算 code bug |
| 本審 | 靜態 source 審查 | 第 3 至第 5 節 |

先前 Pi 的 findings（C1-1、Q2）與各份 report 保留原樣，本審不覆寫。Pi B1B2 的 ACCEPT_NARROW 與 E1 窄接受也不由本審取代，本審只是另加一份跨 family 的獨立意見。

## 7. 接受界線（再次明示）

- 只接受上述六個 exact production SHA，以及 B1／B2／E1／R3／C1＋4c 這些 source 修正。
- final matrix、native acceptance、PROPS12、loadedEnvironment／allLoadedPins、approved baseline、full-native、GC foreign ABA、staging、formal、pins repin、CI、deploy 都**未證明、未預簽**。
- `SOURCE.json`／SOURCE28 不變，`nativeAllowed:false`、`formal:false` 不變。
- 本審沒有改 production、沒有開 PR、沒有 merge、沒有部署。

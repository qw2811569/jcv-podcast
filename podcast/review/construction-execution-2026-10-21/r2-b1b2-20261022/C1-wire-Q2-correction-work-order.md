Continue the same authorized Cloud P3 work; no P1 storage work (user assigned that elsewhere). Pi exact08507c5 review delivered: R3 production correction narrowly ACCEPT, C1+test package REVISE for two concrete mechanical integration errors below. Fix only the precise sealed observer schema/absent validator and duplicate r3_apply helper, add true dispatch tests. Preserve C1/source28/Capture/Permit/baseline/FD/activation and old failures. Do not turn one matrix cap into stopping the overall task. If a matrix is already running on085 bytes, preserve that source until it ends; work in an isolated dev copy, push corrected checkpoint with small targeted regressions first, then one final same-source matrix after these demonstrated errors are fixed. Root is doing actual sealed parent-child observer BAD_INPUT reproduction and the legacy R3 caller reproduction. Root's original two R3 envelope seams both GREEN on8cd7/calls[]; C1 three selected actual observer->parent->reader->root cases GREEN33? (count3,89.726s,0skip; checkpoint unit capture33/observer19 separately), but these bypass real child dispatch and do not cover this new wire bug. Also root ran genuine private UUID Reference NativePrivateTests: PASS1,2.275s,owner chenkuichen actual user bus, exactfe93 source; all UUID files absent/non-loading GetUnit refuses names, holders reaped. That is component proof only, not full-native or source-ready approval. Read and act on original review, do not rewrite it.

# Pi — exact C1＋R3 correction review

## 判定

| 項目 | 判定 | 理由 |
|---|---|---|
| Spec compliance | **REVISE** | R3 原兩個 root gate 缺口已修；C1 實際 sealed observer caller 與 child 入口 schema 不一致，合法 observation 必被拒。 |
| Task quality | **REVISE** | 新增 consumer seams 大致正確，但同名 `r3_apply` helper 被覆蓋，破壞四個既有 R3 測試及一個 chain 繼承選例。 |

**本合包不給 `ACCEPT_NARROW_C1_R3_FIX`。** 以下兩項為未實跑的靜態 findings，不是把缺最終 matrix 當 code bug。R3 production correction 本身可窄接受；不推翻先前 E1／B1/B2 的限定結論。

## 1. Exact subject／已讀範圍

- base：`8ce254d011de5fd7cd886f9f505f75f3c504fc3f`
- head：`08507c51770543cd631634bdfb972e76c8dc8a98`
- tree：`c6bb4b3a82b7c938b761896de6aadc08dd399557`
- 依 `source-seal.json`、完整 `exact-diff.patch` 審查，**不是 HEAD~1**。
- 已完整讀四份 production：`native_adapter.py`、`native_transaction.py`、`native_systemd.py`、`native_capture.py`；四份測試：capture、owner_observer、restore_canonical 基底及 typed_restore_canonical。另讀 owner decision、兩工單、兩 report、前次 Pi review、checkpoint receipt 與四份 timer-envelope before/after JSON。
- `task_read` 回傳 production SHA 與 seal 相符：
  - adapter：`8cd7f308eabb3c90ee7f0e45ea223ed5afebced700ec17ffc5f394bc3176386c`
  - transaction：`2f8e0840cbf76ab83572e64ac9582af488acb8a16db7552e1f4c22e01cd3592e`
  - systemd：`fe93e74f15d07ae7467bf533c22153542a1a96095ab4a5ee10904e749d1cb3bd`
  - capture：`907a9d540575e16c2a0d7eaced62087233380392d0e094f75e1fdb36ad200e65`
- GraphVerify 沿 parent 指定的 `jcv-podcast-temp-review`／generation `2026-10-07T03:37:38Z`，native paths missing、exact Git fallback；**本 worker 無 MCP，未查 graph**。無 shell，未執行測試、Git、metadata 或 native 操作，未改碼／派工。
- SOURCE28、包外 entry/trust、manifest／flags 未改依 seal，沒有自行驗算 Git tree 或包外 closure；本輪未讀 entry/trust 原件，不替它們另簽。

## 2. 阻擋 findings（靜態，未實跑）

### C1-1／P1：所有真 `observe_owner_units` payload 都被 `_main` 擋在 observer 之前

**位置：** `scripts/friday-operator/native_systemd.py::{observe_owner_units,_main,_observer_child}`；實際 caller 為 `native_capture.py::_RealReader._units`。

新增的 parent payload 為：

```python
payload = {"owner": owner, "home": home, "names": names,
           "absent": absent, "timeout": timeout_sec}
```

但同一份 sealed source 的 `_main` observer 分支仍要求：

```python
if type(p) is not dict or set(p)!={"owner","home","names","timeout"}:
    _fail("BAD_INPUT")
```

故不論 allowance 是 `{}` 或合法 `{N:path}`，parent 都送五個鍵，child 卻只准四個鍵，必在 `_observer_child` 之前 `BAD_INPUT`。反過來刪掉 payload 的 absent 也不是修法：`_observer_child` 已直接取 `payload["absent"]`。

**實際鏈／時點：**

`NativeCapture.observe → _RealReader.read → _units → observe_owner_units → sealed memfd／Popen(--sealed-observer-child) → _main schema gate: BAD_INPUT → exit 70 → parent _fail(BAD_INPUT) → Reader 轉 canonical Refused(BAD_INPUT)`。

這不是預測 user bus 是否可用；在合法 owner/home、bootstrap 等既有前置條件通過後，即可由本包 exact source 確定。child 尚未建 `_ObserverBus`，沒有 List/Get，更沒有 Ref/job/file mutation。這條新增路徑的 OS 副作用是 memfd 建立／寫入及子程序啟動；在正常 apply 的 initial capture 就會拒絕，早於 `backend.begin` 的 transaction/product 寫入，並非先出錯 job 才晚拒。stale pins 可能更早擋住部署入口，不消除此程式協定矛盾。

**為何現有綠燈未涵蓋：** owner_observer 測試直接呼叫 `_canonical_observation`／validator；capture 測試注入 observer；`ObserverChainCapture` 也用同程序 closure 取代 `observe_owner_units`，直接呼叫真 canonical＋validator。它們確實測到重要 consumer，但都繞過真正的 parent→sealed-child `_main` dispatch。不得把 synthetic chain 綠燈延伸到此入口。

**最小修法：** 同步 `_main` observer 的精確鍵集合為五鍵，並在此分支驗 `_absent_allowance(p['absent'],p['names'])`，保持其他 account/home、source SHA、pid/ticks、demotion 與 parent proof gate 原樣；不要靠容許任意額外鍵或直接繞過 child 解套。

**最小驗收：** 補真正經 `_main` 的 sealed payload dispatch regression，至少 `{}`、合法一筆 allowance 兩正例，以及 malformed/extra-key 負例。可只替換最底 bus／child handler 作 dispatch 測試，明標 synthetic；另由 root 在核定隔離環境跑真 `observe_owner_units`，不能用直接呼叫 `_observer_child` 代替。保留修前 BAD_INPUT→修後到達 observer 的原始診斷。

### Q2／P2：新增 `r3_apply` 定義覆蓋舊 helper，使原 R3 四案在 consumer 之前失敗

**位置：** `scripts/friday-operator/test_native_typed_restore_canonical.py::TypedCanonicalRestoreTests`。

同一 class 內先有：

```python
def r3_apply(self, lane, active, mutate):
    state = self.tamper_timer(lane, active, mutate)
    ...
```

本差分後段又定義：

```python
def r3_apply(self, name, match, mutate, kind='timer', lane=None, **kwargs):
    state = self.tamper_backend(name, match, mutate) if name else kwargs['state']
```

Python class 最後定義取代前者；原四個 apply 負例仍用 `(self.old_active, bool, mutate)` 呼叫。實際會走 `tamper_backend → getattr(backend, 'recording-preflight')`，而非 `tamper_timer`，在 `execute_with`／durable INTENT／root gate 前即 `AttributeError`。讀到的 `SyntheticVerifyBackend`／`NativeBackend` 無該 lane 名稱屬性，這不是推測 seam 可能不可達。

受影響：
- `test_r3_resume_wrong_unit_refused_before_start`
- `test_r3_resume_noop_swallowing_start_refused`
- `test_r3_quiesce_wrong_source_refused_before_stop`
- `test_r3_quiesce_extra_file_operation_refused_before_any_call`

第一案亦列在 `ObserverChainTypedTests.INHERITED`，所以 chain 的六個繼承選例也有一案受影響。此時該案尚未送 manager/file call，也未密封被攻擊 INTENT；fixture setup 的私有 Git/FS 寫入不算 consumer 被測副作用。**不宣稱本 worker 已觀測五個 ERROR**，只判定最終 source 的呼叫必錯，不能沿用較早的綠燈。

**最小修法：** 保留原 `r3_apply(lane,active,mutate)`；將新 generic-seam helper 改名（例如 `r3_apply_backend`），只更新新增 scope／before-image／enable 案的呼叫。不要刪除舊四案或 chain 繼承案。

**驗收：** 先明確選原四案及 chain 繼承的 wrong-unit 案，確認不再 AttributeError，確實到 durable INTENT＋root `TIMER_AUTHORITY_INVALID`＋seam 後 calls=[]。再跑新增 18 案及凍結後完整矩陣；缺最終結果本身不另列 bug。

## 3. C1 語意／consumer 的已符合部分

owner decision 原件明示「採用，繼續修正（建議）」；批准的是 canonical manager-object absence，不是 Properties.Get 的 LoadState 證明，故不再要求另一次 owner 裁示。

- `_absence_allowance` 固定只選 N＝deadline timer；NativeCapture 從已驗 release 存 baseline 私有副本，驗 phase 後把兩者交 Reader。需 baseline 的 N 完整 missing row、fragment ABSENT／未列、phase exact file row、release SHA＋bytes 相符及 actual inventory 全列相等才給 `{N:path}`。沒有用 phase 直接取代 observation。
- `_SDBus.get_unit` 只把 exact D-Bus `org.freedesktop.systemd1.NoSuchUnit` 投成 None；`_typed_unit_row` 無 object 就不發 Properties.Get。canonical 另要求 ListUnitFiles 的 exact path 相符才給 raw `absence`，其他 known-fragment 仍拒絕；loaded／held typed row 不被換成 sentinel。
- parent validator 仍綁 source SHA、pid/ticks、uid/gid/groups、discovered/unit/environment 形狀；新增 absence 只准 allowance 子集、exact path、NoSuchUnit、canonical missing row 且無 Environment。sealed memfd、owner demotion 與 reader 兩 sample epoch 比較未被刪弱。**但真入口目前受 C1-1 阻斷。**
- Reader 再核 missing row 的必要 witness，拒 loaded row 旁偽 witness；coverage／allLoadedPins 算法、loaded service pins 來源未改，未補 Environment。
- cached FragmentPath 仍經 `_row` 確認葉節點真 ABSENT 才增 named catalog row；有未知實體檔仍拒。transaction 的 `_absent_presented`、`_presentation_pairs`、held reload projector 與 GC projection 保留 immutable-original／其他 cached references 的對稱判斷。
- 真 restore 表先 retire fragment，held cached path 暫呈 ABSENT；reload 清掉 stub path 後移除非原始 named ABSENT，自己的 GC release 再回 missing row。若處於 phase 仍批准 fragment 而 manager 已 absent 的表示切點，C1 的同一 allowance 條件亦適用；不能把報告的對稱語意解讀成所有 restore 都先 GC 再 retire。
- file CAS 的 `_unit_projection` 不變更 unitProperties，after-Boundary 仍完整觀察；root accept/replay 後才准下一筆獨立 `unit-reference-acquire`。Ref 的 source/policy/after、GC 與原 holder FD custody 仍由現有 root authority／witness 綁定，無預先 Ref 或 LoadUnit getter。
- chain 接線實讀：`SyntheticOwnerBus → 真 canonical → 真 parent validator → 真 Reader._units → canonical Capture/phase → 真 root Boundary/Session/backend`。其宿主仍是 `IndependentPrivateCapture` 的 synthetic host/coverage，非完整真 NativeCapture host observation；沒有 native child dispatch 證明。
- 新五案包含 file-only cut 唯一 Ref 的順序、foreign bytes、missing witness、unexpected known fragment、baseline/loaded row；六繼承案覆蓋 full fresh restore、same-process、after-file foreign drift、B1 wrong-after、B1 gc tamper 與 R3 wrong-unit。最後一案受 Q2 影響，不能代簽全部六案已在最終 bytes 通過。

## 4. R3 correction：原 R3-1／R3-2 在 source 已封住

實際順序為 `NativeSession.execute/restore/_recover → NativeBackend.step → intent durable append → boundary.check_intent → preflight → full before-Boundary → mutate → _timer/_restore_native → predict → full after-Boundary → durable outcome/checkpoint`。

- root 固定 `_RESTORE_ACTIVATION_DECISION='B3-RESTORE-ACTIVATION-20261021'`，在原 hook 比值，不向 backend 取 oracle；保留 exact wrapper keys、causes、timerAction、非 noop／無 fileOperation 限制。
- `_timer_effects(authority)` 用 root `_expected` 推每列 before：noop 只有 timers；非 noop 加完整 unitProperties；file operation 再加 units、固定 wants-link catalog key（未列為 `{'type':'ABSENT'}`）及 aliases。精確序列／值比較使缺、額外、重複、錯 before 都在 job/file call 前拒。未呼叫 backend scope 或 spec 作 oracle。
- `_timer_authority` 仍從 root action/current Capture 固定 unit、noop、source、Enable/Disable；sealed text 先核 catalog SHA/bytes，再交 pinned 純 policy。沒有把外部 files/state 當授權來源。
- root 四份 receipt：old adapter `5e79…` 加同 C1 helper/capture 的兩個 RED，分別先 Stop 才 OUTCOME_EFFECT_SCOPE／RESTORE_SPEC_INVALID；after 的 root head=`a163847…`，六個 production SHA 與本 seal 相同且 sourceStable，兩者都 `TIMER_AUTHORITY_INVALID`、callsAfterTamper=[]。這只接受兩個同點 probe，不等於 typed72 或 full-native。scope 拒絕後的 NATIVE_WITNESS_MISSING 是 ambiguous intent 收尾，不是先執行錯 job 或成功 restore。
- 新 18 案：apply/restore 各三 scope、wrap_intent wrong-before、四 restore wrapper、restore source、六 true enable policy。restore scope 使用 `_restore_scope` 避免污染 apply-history replay；extra Disable 帶完整 files；enable 先 assert 原 operation 確為 Enable。共用 assertion 要求 seam 到達、root trace、後續 manager calls=[]、目標 INTENT 無 outcome；有 root hook-before-mutate 順序支持，非只靠 synthetic finish 的 calls 計數。
- 報告保留首輪四個 seam 錯誤及改正四案綠燈；其餘九個在 old5e79 本已拒，不能當九個新增漏洞。v1 數量已更正為五負＋二正＋B1＝8，保留 noop 的中間 1 error。

本節是 timer／restore-timer 窄結論，**不替其他未審 domain 的 sealed effects scope 預簽**。Q2 是測試退化，未看到它推翻上述 production gate 修法。

## 5. 證據界線／待驗

- `c1-checkpoint-receipt.json`：capture33／observer19、exit0／skip0／sourceStable，adapter 仍5e79；適用各自相同 capture/systemd bytes 的 synthetic scope，不是新 adapter 整合驗收，也不涵蓋 sealed child。
- C1 中間 20-suite／typed54 是5e79版。NativePrivate 三個 root/userbus 環境失敗與 transaction 缺 Node 一個失敗保留，不冒全綠；原 typed22 等舊成果不混版加總。
- Cloud reports 的選測 raw logs、本次 probes 的實作腳本不在 allowlist；已讀 reports/receipt JSON，不宣稱已開原始 log 或 probe code。v1 的八名稱與算式已自洽，但 raw-bytes 獨立回收仍交主責。
- final integrated matrix 明確 PENDING，未收到最終 bytes 的完整結果。不要把以上兩個新 source findings 混稱 Cloud 已實跑失敗，也不要以 pending 自動否決其他已證窄修。
- 包外 manifest pins 暫 stale／未 repin，SOURCE28 不變依 seal；full-native／PROPS12／loaded Environment／approved baseline／GC foreign ABA／D1／M2 CI／deploy 未完成。nativeAllowed/formal 不變；本 review 不授權 repin、部署或正式 writer。
- Pi 與 root 同 OpenAI family，本審不是獨立跨 family 簽字。

## 6. 建議主責驗收（未執行）

先在核定開發隔離完整 checkout 確認 `$SRC`、owner uid1001/gid1002 與 source/test before/after SHA；不要在 packet 或正式 writer 執行。先補 C1-1 dispatch regression、Q2 helper 改名，做小選測；凍結後沿既定入口只跑一次最終矩陣。

```sh
# 明確選原四案＋chain 繼承案，確保沒有 helper signature 退化
sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups \
  /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin \
  /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_typed_restore_canonical.py" \
  TypedCanonicalRestoreTests.test_r3_resume_wrong_unit_refused_before_start \
  TypedCanonicalRestoreTests.test_r3_resume_noop_swallowing_start_refused \
  TypedCanonicalRestoreTests.test_r3_quiesce_wrong_source_refused_before_stop \
  TypedCanonicalRestoreTests.test_r3_quiesce_extra_file_operation_refused_before_any_call \
  ObserverChainTypedTests.test_r3_resume_wrong_unit_refused_before_start -v

# frozen source 的必要 suite；不取代主責既定全矩陣
for suite in capture owner_observer adapter transaction restore_canonical typed_restore_canonical; do
  sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups \
    /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin \
    /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_${suite}.py" || exit 1
done
```

新增 dispatch regression 的精確測試名稱及 root 真 observer/probe 入口未提供，不猜命令。主責需保留 malformed payload 零 bus/mutation、合法 payload 真到 handler／observer 的證據；重跑 root 原兩個同點 probes 與既有 foreign-runtime／custody／activation 覆蓋。各收 exact SHA、命令、exit/count/skip 與 raw，不能用這兩個 probes 冒完整矩陣。

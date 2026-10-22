Continue the already authorized work in the same real Cloud session and current C1 branch. Root is handling the user's development-disk maintenance; it does NOT cancel your engineering work. Preserve the C1 f7a0059 checkpoint and finish its actual end-to-end consumer evidence. Pi exact E1+R3 source review is delivered: E1 narrowly ACCEPT, R3 REVISE for restore decision and sealed effects scope/before-image reaching the manager before predict rejects. Implement the minimal corrections in the existing root timer hook, not a generic framework. Use the owner's existing exact restore decision constant as independently fixed root authority, derive scope and each before image from root frozen expected. Keep SOURCE28/Capture/Permit/baseline/FD-inode/activation unchanged and nativeAllowed/formal false. You own native_adapter/native_transaction/native_systemd/native_capture and necessary consumer tests/reports only; do not overwrite main/local dirty work or root evidence. Reproduce the concrete new seams first then prove zero side effects after the seam, plus the true enable policy cases identified by Pi. Preserve old negative receipts, fix report count using actual raw selected names/command/status. Push an early correction checkpoint and reports. Small relevant consumer selections only while editing; ONE integrated full matrix after both C1 and this correction are frozen. Root will run its same-point independent probes and Pi will review the exact delta. Do not repin/merge M2/trigger CI/deploy. The 300s Pi timeout was delivery-only, its 900s retry delivered this actual review; it is not a product test failure.

Full original review follows (do not rewrite the reviewer report):

# Pi — exact E1＋R3 source review

## 兩項判定

| 項目 | 判定 | 理由 |
|---|---|---|
| Spec compliance | **REVISE** | E1 符合窄工單；R3 已封住原錯 target，但 restore decision 與 sealed effect scope 尚未由 root 在副作用前完整綁定。 |
| Task quality | **REVISE** | 原 consumer 注入可達且未冒 native；但缺 wrapper／scope 負例與真正 enable 分支的 policy tamper，最終選測數量亦無法從報告自洽確認。 |

**E1 可窄接受；本 E1＋R3 合包暫不給 ACCEPT_NARROW_E1_R3。** 不推翻前次 B1/B2 窄接受，也不因它已接受而替新差分簽字。以下是靜態 source findings，新增反例尚未由本 worker 執行。

## 1. Exact subject 與審查界線

- 固定 base：`b480fa121b74085b205faa0987b692544f6e4dba`。
- head：`8ce254d011de5fd7cd886f9f505f75f3c504fc3f`；tree：`80d0f37a09bef8dcc6dca012751ba2b680310bda`。依 `source-seal.json` 與完整 `review-package.diff` 審，不是 HEAD~1；包含 E1 `e036bf9` 與 R3 `8ce254d`。
- 已讀 E1／R3 工單、兩 report、完整 diff、三份 production、兩份 consumer 測試、前次 review、root R2 規則及五份 root E1／R3 結果。
- `task_read` 回傳 SHA 與 seal 一致：
  - `native_adapter.py`：`5e79aa5387b9b7d53079d0e70305366136d5945efff4618fe8dc5201a72bb605`
  - `native_transaction.py`：`2f8e0840cbf76ab83572e64ac9582af488acb8a16db7552e1f4c22e01cd3592e`
  - `native_systemd.py`：`67f72bcf009f0b7ce89289fa78c1c072e324fc700f48a97d03a06690ab02e5a2`
- production 差分只有 adapter 新 root timer gate 與 systemd observer 條件；transaction 未改。未見 SOURCE28、Capture/schema、Permit、baseline、原 FD/inode/activation、manifest pins 或正式 writer 的修改。包外檔案未獨立讀驗；SOURCE28／manifest 不變依 seal，不冒自行重算 Git tree／closure。
- Graph Verify：brief 指定 `jcv-podcast-temp-review`、generation `2026-10-07T03:37:38Z`，native 路徑 missing、parent 已讀 exact Git source fallback。**本 worker 無 MCP，未查 graph。** 此處以包內 exact source 追 callers。
- 無 shell、未跑測試、未改 source／派工／repin／native。typed suite 依賴的 `test_native_restore_canonical.py` 基底、root probes 原始碼及 Cloud 選測 raw log 不在包內，不能宣稱已獨立審完它們。

## 2. 阻擋 findings 與最小修法

### R3-1／P2：restore wrapper 只驗 decision 鍵存在，錯值可先執行 job 才拒絕

**原件：** `scripts/friday-operator/native_adapter.py::_Boundary.check_intent` 的 `restore-timer` 分支（新段約 316–326）；`native_transaction.py::{_restore_spec,step,_restore_native,_timer,predict}`。

root 要求 restoreSpec 鍵恰為 `{decision,causes,timerAction,timerSpec}`，並核 causes、timerAction、timerSpec；**完全沒有核 `restore['decision']` 的值**。`B3-RESTORE-ACTIVATION-20261021` 只在 backend `predict` 的 restore 分支驗證，已在 mutation 之後。

**可達觸發設計：** 合法 apply 完成後走 fresh restore；只包實際 backend `_restore_spec`，在目標 `restore-timer`（例如 deadline quiesce）將 `decision` 一致改成其他字串，保留合法 action、causes、timerAction、timerSpec。production `intent` 自行產生合法 digest 並 durable append，step 的第二次 `_restore_spec` 也回相同錯值，故不是前後不一致的假反例。

**第一個副作用與拒絕順序：**

`intent/WAL → root check_intent 放行 → restore preflight 相等 → full before-Boundary → mutate → _restore_native → _timer → run_timer_job(StopUnit, deadline) → witness → predict: RESTORE_SPEC_INVALID`。

錯 decision 不會自行選出另一個 unit，但未批准的 restore wrapper 已獲 root 放行並消耗 job；事後拒絕還可能留下無可接受 outcome 的 partial INTENT。這不符合本輪要求的有效 restore authority 副作用前綁定，也不能以最終 HELD 當作零 mutation 成功。

**最小修法：** 在現有 root `restore-timer` gate 驗 decision 恰等於原 owner 裁示的固定字串；不要只向 backend 取其自選常數／spec 當 oracle。保持既有 stage、causes、timerAction、非 noop／無 fileOperation 要求與 activation 回退規則。

**必要測試：** 沿 `_restore_spec` seam 做上述合法 sealed consumer 負例；記下到達該 row 時的 calls，要求 root `TIMER_AUTHORITY_INVALID`、該點以後 manager/file calls=[]、目標 INTENT 無 outcome。不要只改 `_timer_spec`：那個 seam 改不到 wrapper decision。

### R3-2／P2：timer 的 sealed effect scope／before-image 未在 root hook 綁定

**原件：** `native_adapter.py::_Boundary.check_intent`；`native_transaction.py::{intent,_timer_scope,_restore_scope,step,predict}`。R3 工單要求必要 policy／scope，root R2 D1 要求副作用前綁定有效授權。

新 root gate 全值比較 timerSpec，但不檢查 `intent['authority']['effects']` 的 scope 或 before 值。這些列由 backend `_timer_scope`／`_restore_scope` 選取；只有 mutation **之後** `predict` 才比 effects 數量、scope 與 sealed before-image。

**具體可達觸發設計：** 包 backend `_timer_scope`，只在一個正常非 noop timer row 一致刪去 `('private_observations','unitProperties')`；其他 spec／action 不變。production `intent` 會密封這個縮小的 scope；root timerSpec 比較仍通，step 也不在 mutation 前重驗 sealed effects。對 restore-timer，同一 `_timer_scope` 由 `_restore_scope` 使用，故同類缺口存在。

**第一個副作用：** apply quiesce 的 `run_timer_job(StopUnit, recording-preflight)` 可先執行；`_timer_projection` 回正常兩個 effects，之後 `predict` 因 scope 縮小才 `OUTCOME_EFFECT_SCOPE`。也可只改 sealed before-image，走到 job 後才 `OUTCOME_BEFORE_MISMATCH`。這裡不宣稱可逃出已綁定的實體檔案路徑；缺陷是 root 未獨立認證實際密封的 mutation scope，晚拒仍造成 partial。

**最小修法：** 仍在現有 timer gate，按 root 已推導的 action/spec 建立固定 scope：noop 僅 timers；非 noop 加 unitProperties；file operation 再加 units、該固定 wants link 的 catalog key、aliases。從 root `_expected` 取每列 before，精確比較 sealed effects（拒絕缺項、額外、重複與錯 before）。restore 使用相同已推導 timer action/spec。不呼叫 backend `_timer_scope` 作 root oracle，不新增 generic framework。

**必要測試：** apply／restore 沿上述 scope seam 至少覆蓋缺項或額外項，另覆蓋錯 before-image；要求 durable INTENT 可達、root 拒絕且注入點以後 calls=[]。單測 predictor 拒絕不算修好。

### Q1：補變更分支負例並更正最終選測證據

`test_native_typed_restore_canonical.py` 新增五個 R3 負例，其中 restore 只有錯 unit；沒有 wrapper decision、timerAction、scope，亦沒有 restore noop／source／額外 fileOperation 負例。apply 的 extra fileOperation 案是在原本只有 Stop 的 row 加檔案操作，**沒有進到 root `_timer_authority` 的 enable=True policy 重建分支**。

最小補測：沿既有 consumer seam，在真正需要 EnableUnitFiles 的 deadline row，測必要 fileOperation 被刪／翻向、files 中 directory／catalog row／text／file_state 被換，並確認原 link/檔案不變；restore 在 `_restore_spec` seam 測 wrapper decision／timerAction，在 `_timer_spec` seam 測 noop／source／fileOperation。可用小型 subTest 表，不需新測試框架。

`R3-timer-report.md` §4 寫「五負＋三正＋B1」卻引 `Ran 8`，列舉算式與執行數不一致，且 §3 又列更多正例。**不能替作者改算為 9，也不能推定哪三個正例實跑。** 請附最終 `5e79…/67f…` 的 exact 選測命令、測試名稱、raw completion／exit/count/skip，依原件更正文句。中間 `541c…` 的 ci112 與 transaction 缺 Node 結果已清楚標為中間版，應保留，不移作最終來源結果。

## 3. 已符合的窄範圍

### E1：ACCEPT（限本工單）

實際鏈：`observe_owner_units → _observer_child → _canonical_observation → _typed_unit_row`；child proof 回 parent 後由 `_validate_observer_proof` 消費。

- 修改只把 Environment 插入條件改為**實讀 row 的 LoadState==loaded**。not-found 的整份 typed row 保留，沒有換成 `_MISSING_TIMER`、沒有清掉 InvocationID、沒有補 service loaded pins。
- `_validate_observer_proof` 未放寬；偽造 not-found Environment 仍 CHILD_FAILURE。known-fragment＋NoSuchUnit 仍 UNIT_NOT_LOADED；coverage 未改。C1 缺席標記雖已獲 owner 批准，實作不在此 head，不能用批准代稱完成，也不拿該另包問題否決此 E1 窄修。
- 新正例真跑 observation→parent validator，assert row 物件保留與 InvocationID=`11…`，loaded service 兩個 Environment pins 原樣、loaded timer `[]`；不是只測 if。負例在 observation 後偽造 Environment 再交真 validator。
- FakeBus mutation calls=[] 是 synthetic read-only 證明，不是 native bus 驗收。

### R3：原錯 unit／noop／source／檔案操作選擇已明顯改善

實際鏈：`NativeSession.execute/restore/_recover → NativeBackend.step → intent durable append → root check_intent → preflight → full before-Boundary → mutate → _timer`。restore 由 `_restore_native` 交 wrapper 中 timerAction/spec 給同一 `_timer`。

- root 沒有呼叫 backend `_timer_spec` 推導 authority。unit 固定由 root action.lane 生成；noop 由 root current frozen Capture 的 enabled／active 相等決定，必要 Start 不可被 sealed noop 吞掉；兩者都變時拒絕；非 noop source SHA 取 pinned helper bytes。
- fileOperation 只於 enabled 變更、catalog 實體 link 與批准 action 不符時選 Enable／Disable。directory 來自 frozen session config；file_state／row 來自 root catalog；sealed text 先核 SHA＋bytes 等於該 catalog row，才交 pinned 純 `_unit_file_policy`。沒有把 backend files／text 當授權來源。批准 baseline 的原件及 root 接受的 unit file outcome 提供其 ancestry；並非所有舊 timer text 都應硬比新版 release unitRefs。
- helper policy 限定 fragment、WantedBy、完整 tree、owner/mode、固定 wants link、別名／symlink chain，排除表外 unlink；root 對 spec 全值比較也拒絕額外欄位。
- restore lane／stage／causes 先來自 root `closed_restore_table`：quiesce 是 history expected 的 owned active rows，resume 由 immutable original baseline active rows選出。`_timer_authority` 再用 current enabled 與 stage 推 active，要求非 noop／無 fileOperation。因此沒有看到它繞過 baseline 去新增 resume；**但這不補上 R3-1 漏驗 decision。**
- 真 noop 不需 helper 的最終修正與 backend 一致；不把第一版 canonical 1 ERROR 藏掉。

## 4. 測試是否抵達 seam，及證據可用範圍

### 新 R3 五例

`tamper_timer` 先調原 backend `_timer_spec`，在指定 lane/active 一致換值，intent／preflight 都會看相同值；`state['calls']` 記錄 seam 已到。共用 assertion 要求該欄存在、後續 manager mutations=[]，並 trace 到 **native_adapter.py 的 TIMER_AUTHORITY_INVALID**。不是僅 backend 自己拒絕就綠。

- resume 錯 unit 與 noop、quiesce 錯 source 與多餘 Disable、fresh restore 錯 unit，皆走 production Session/backend 路徑。
- restore 錯 unit 的舊版會被 synthetic manager 的 before-image／activation algebra 擋住；這不是舊 root 成功。新 assertion 要求 root code，避免把這種晚拒算修好。
- extra fileOperation 舊版亦是 backend 晚拒；新碼須 root 拒且 wants link 保留。calls 記錄在 synthetic `finish` 才增加，單看 calls=[] 並不普遍證明沒進 helper；此處另有 root trace 與 production hook-before-mutate 順序支持五例窄判斷。新增 wrapper／scope 例也須同樣驗拒絕來源。
- 完整正例仍是真 execute→COMMITTED、fresh restore→RESTORED，含原 inode／ABSENT、derived InvocationID、own Ref/Unref 順序、zero-I/O predictor tripwire；same-process 正例走 `_recover` 保留原 holders，不是硬塞成功 outcome。

### Root／Cloud 結果不能混版擴張

- `root-r3-red.json`：原錯 recording-preflight→postclose 注入後 wrongStartSent=true，晚 FULL_CAPTURE_DRIFT；`root-r3-green.json`：同點後 calls=[]、wrongStartSent=false、root TIMER_AUTHORITY_INVALID。GREEN sourceHead=`4246a20…`，不是 `8ce…`；可對應本包的依據是**三份 production SHA 完全相同且 sourceStable**。它只證明原反例轉綠，不證明上述尚未測的 wrapper／scope 無洞。
- GREEN 後續 recovery 的 NATIVE_WITNESS_MISSING 是拒絕後 ambiguous INTENT 的安全收尾，不是先有錯 job 的證據，也不等於成功 restore。
- `root-e1-before/after.json` 是 synthetic observer→actual parent consumer，同 helper `67f…` 轉綠且 mutations=[]。`root-e1-observer13.json` 列 owner clear-groups、exit0、13／skip0、sourceStable；其 adapter 仍 `8cdd…`，故只沿用與本包完全相同的 helper／observer 測試證據，不當作 R3 整合套件。
- B1/B2 root earlier adapter25／transaction31／pure17／canonical22／typed22 結果不是這份 `5e79…/67f…` 的完整矩陣。Cloud E1 完整矩陣、B1 typed38 亦不能替本 head 的新 R3 全套簽字。
- 最終 adapter 的 adapter25／canonical22 與選測結果是報告記載，本 worker 未執行；Cloud 選測數量有 Q1 未解。C1 後最後一次整合矩陣仍 pending，**不預簽 typed43 或整套 PASS**。

## 5. 主責後續驗收（建議，非已執行或授權部署）

先修 R3-1／R3-2、補上述最小 consumer 負例與報告原件；先做 targeted RED→GREEN，保留原 root timer 注入點。不要每個小 delta 重跑全套；待 C1 與此次修正的最終 bytes 凍結，再依原安排跑一次最後整合矩陣。

在開發隔離的**完整 checkout**（不是缺依賴的 packet），主責核定 `$SRC`、owner 及 source before/after SHA 後，可沿既有入口：

```sh
# targeted：新增 R3 測試仍沿 test_r3_* 命名
sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups \
  /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin \
  /usr/bin/python3 -I -B \
  "$SRC/scripts/friday-operator/test_native_typed_restore_canonical.py" -k test_r3_ -v

# 最終 frozen source：整合矩陣的必要部分；不取代主責既定全矩陣
for suite in adapter transaction owner_observer restore_canonical typed_restore_canonical; do
  sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups \
    /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin \
    /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_${suite}.py" || exit 1
done
sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups \
  /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin \
  /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_unit_reference.py" PureTests -v
```

原 foreign-runtime／before-subject／R3 root probe 依主責既有入口重驗，入口檔不在本包，不猜命令。收 exact source/test hashes、每案命令／exit/count/skip／raw log，確認 wrong unit/source/file operation 在第一個對應 job/file call 前拒絕。

**未解界線：** 缺新 findings 的主責實跑證據、Cloud 最終選測原始名稱／log、最終 C1 後整合矩陣；full-native 的 C1、PROPS12／loaded Environment／approved baseline 與 GC/foreign ABA 等既有 gates 仍另驗。whole B3／M2／CI／deploy／manifest repin 均未授權，nativeAllowed/formal 仍 false。Pi 與 root 同 family，本審不是獨立跨模型簽字。

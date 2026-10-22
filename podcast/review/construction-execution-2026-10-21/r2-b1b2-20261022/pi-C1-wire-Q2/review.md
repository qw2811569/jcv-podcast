# Pi — C1-1 sealed observer wire／Q2 helper collision 窄審

## 判定

| 項目 | 判定 |
|---|---|
| Spec compliance | **ACCEPT_NARROW_C1_WIRE_Q2** |
| Task quality | **ACCEPT_NARROW_C1_WIRE_Q2** |

原 Pi 的 **C1-1／Q2 兩項 finding 在本 exact delta 已修正**，未見新增阻擋 finding。這是 source／有限回歸證據的窄接受，**不是 wholeNativeCapture、全體工程、完整 matrix、repin 或部署接受**。沿用原 review 已接受的 R3 production correction 與 C1 policy 結論，不重審原 20-file 包。

## 1. Exact subject 與審查方式

- base：`08507c51770543cd631634bdfb972e76c8dc8a98`
- cloud head：`4c2679bf4c293beb28d955190b6c3f3f8bd0e48d`
- root WIP：`be9aac0e9ed1d6f3d3d0497dc725ca92e7cc6a08`（依 seal，不當成 cloud commit）
- 完整 `exact-diff.patch` SHA256：`71214bce16f4b275e251a6b2238f362ca3ef02fdc724b8c630e6cdd7af8e6aba`。
- 完整讀取 `native_systemd.py`、`test_native_owner_observer.py`、`test_native_typed_restore_canonical.py`，另讀 prior review、source seal、owner decision、C1 report、fix receipt、wire probe／before／after 及四份 dispatch／Q2 raw logs。
- `task_read` 回傳的實際檔案 SHA256：
  - systemd：`b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5`（與 seal 相同）
  - owner_observer tests：`df33666792729a6cd262bcc36e02f3ba33a21fc31c192798fe4614d7f19efb41`
  - typed tests：`b17bf0a8466b71d9ddbc7328dcce56f0afec24bac34ba0c92d5d49e0859e80a4`
- exact diff 僅含 observer `_main` 兩行 production 修正、dispatch regression，以及 generic helper 改名／三個 callsite。adapter／capture／transaction 等未變依 seal 與差分；本輪沒有重新讀其包外原件。
- 只有 `task_read`／`task_write`；**未執行 shell、測試、Git、metadata、user bus 或 production 操作，未派工**。以下實跑結果均歸屬封包作者／root，不是 Pi 重跑。
- Graph 既有 index 過期且不涵 native；本輪用封包 exact-Git source fallback，無 MCP／Graph 查詢，不冒 graph coverage。Git 關係與包外 SOURCE28 不宣稱已獨立運算驗證。

## 2. Spec compliance — C1-1 已關閉

### 真實 caller→child→parent 鏈

已從整份 source 核對：

`observe_owner_units → _absent_allowance → _source_bytes → sealed memfd → Popen(--sealed-observer-child) → _main → _observer_child → _canonical_observation → parent _validate_observer_proof`。

1. parent payload 恰為 `{owner, home, names, absent, timeout}`；預設 `absent=None` 在 parent 正規化為 `{}`。`_main` 現在要求**精確相同五鍵**，沒有用子集或任意額外鍵放行。
2. `_main` 仍先 pread source FD 核 SHA、限制輸入、strict JSON 拒重複鍵；observer branch 驗 account/home/timeout、home 等於 passwd home、names 形狀，再呼叫 `_absent_allowance(p['absent'], p['names'])`，之後才進 `_observer_child`／建立 bus。舊四鍵與多鍵在 `BAD_INPUT` 拒絕；不合法 allowance 在 bus 前拒絕。
3. `_absent_allowance` 的既有規則未放寬：空表合法；最多一筆 configured、非 template timer 對 normalized absolute path，basename 必須相同。reader 只產生已批准 N 的更窄 policy 沿原 review，不把低層 validator 誤稱只能辨認 N。既有 `None` 空 allowance 語意也未改。
4. 合法 `{}` 能進 observer；合法 `{N:exact_path}` 在 exact NoSuchUnit＋ListUnitFiles path 相符時產生 `_MISSING_TIMER` 與獨立 absence witness，沒有對 N 補 Properties.Get／Environment。其他 known fragment 仍 `UNIT_NOT_LOADED`；loaded／held object 保留 typed row。
5. parent 成功回傳仍必經 `_validate_observer_proof`，使用**相同 allowance**，綁 source SHA、spawn PID、parent 讀到的 startTicks、owner uid/gid/groups、discovered／units／environment 及 absence witness，未跳過或更換 proof gate。

### 不放鬆其他邊界

- `_source_bytes` 的 root verified bundle 要求、memfd 完整寫入、四種 seals 加入／回讀、固定 Python `-I -B`、限定 pass_fds 均未變。
- demote 仍先清 supplementary groups，再設 gid／uid／chdir(home)；child 仍驗真／有效 uid/gid、空 groups、**完整 env exact**（含固定 owner user bus address）。
- timeout 範圍、method timeout、parent `communicate(timeout+2)`、timeout kill-group、輸出上限及結束清理未變。未新增可繞 authority deadline 的鍵；timer／reference／manager deadline checks 原樣保留。
- 原 FD/inode custody、root authority、Permit、full before/after Boundary、WAL outcome/checkpoint 不在本 delta；沿 prior review，不以本 wire 修正重新授權或宣稱全面驗證。
- owner decision 明確不批准 LoadUnit getter、補 coverage／loaded pins、合併 file after-Boundary 與下一個 Ref、改 formal/nativeAllowed 或部署。dev 的 `UNIT_NOT_LOADED` **不是要求 LoadUnit／RefUnit 的授權**。

## 3. Task quality — dispatch regression 的有效範圍

新增 `dispatch()` 確實跑真 `_main`，不是 patch `_observer_child` 成成功 stub：真 source 放 memfd、stdin JSON、argv SHA、真 child identity/env gate、真 canonical、成功時真 parent validator（本程序 PID／ticks）。只有 `_ObserverBus` 換 synthetic factory。

- 正例同時覆蓋 `{}` 與合法 N allowance，bus 建立一次；N witness／missing row 正確，mutation calls=[]。
- 負例涵舊四鍵、額外鍵、relative allowance path、allowance 不在 names，assert `(70, exact error, [])`；因此驗的是 bus **尚未建立**，不是事後拒絕。
- `dispatch-red-systemd-fe93.log`：21 tests，3 failures／1 error、skip0、exit1。合法五鍵為 BAD_INPUT；舊四鍵穿過舊 gate 後 KeyError(absent)，與原 finding 相符。
- `dispatch-green-systemd-b05e.log`：21 tests，failure0／error0／skip0、exit0。

**界線：** 這是 in-process 真 dispatch＋synthetic bus，memfd 未加 production seals、未 spawn／demote、沒有真 user bus；parent validator 綁的是本程序，不是新 child。不能用它單獨證 production launch／seals／真 manager。它有效補上先前 chain 跳過 `_main` 的漏洞，而不是把 synthetic 改名 native。

## 4. Q2 — 同名覆蓋已消除，原 assertion 未被換掉

整個 class 現在只有各一份、名字不同的 helper：

- `r3_apply(lane, active, mutate)` → `tamper_timer` → `execute_with` → `HELD_REQUIRES_OWNER` → `assert_authority_refused(..., TIMER_AUTHORITY_INVALID)`。
- `r3_apply_backend(name, match, mutate, ...)` → `tamper_backend`（或明傳 state）→ 相同 consumer/root gate assertion，另要求 tampered INTENT 無 outcome。

已逐一核對 callsites：

- 原四案仍呼叫 `r3_apply`：wrong-unit resume、noop resume、wrong-source quiesce、extra-file-operation quiesce。lane 不再誤送 `getattr(backend, lane)`，原先 consumer 前的 AttributeError 路徑已消失。
- 只有新增 wrong-sealed-before-image、`_r3_apply_scope`、`_r3_enable_policy` 的三個 callsite 改為 `r3_apply_backend`。
- `ObserverChainTypedTests.INHERITED` 仍保留 wrong-unit 案，解析到原 `r3_apply`；其 `ObserverChainCapture` 仍透過 synthetic bus 的真 canonical／validator／Reader，再進真 Boundary/Session/backend，不經 sealed dispatch。兩種證據不混稱。
- 新增 18 案未刪：apply scope3＋restore scope3＋before-image1＋restore wrapper4＋restore source1＋true-enable policy6。動態 setattr、load_tests 的 typed class 掃描及 chain 的六繼承＋五專屬例未改。
- 原四案仍要求 seam 到達、root `TIMER_AUTHORITY_INVALID` trace、seam 後 manager calls=[]，並保留各自 wrong Start／Stop／wants-link assertion；generic 案仍驗 durable INTENT 無 outcome。沒有以「任何 exception 都算通過」替代原 consumer assertion。

作者同 source raw 選測：`q2-typed.log` 的原四案＋scope／enable text／before-image，共7 PASS、exit0；`q2-chain.log` 的繼承 wrong-unit 1 PASS、exit0。這支持修正可達 consumer，但**不是新增18全數或72案已在最終 bytes 全通**。Q2 不改 production timer gate，原 R3 production 接受維持。

## 5. Root native wire 證據與尚未完成項

- 已讀 `observer-wire-probe.py`：root 載 exact systemd bytes 注入 `_VERIFIED_BUNDLE`，由 SUDO_UID 取 owner，呼叫真 `observe_owner_units(..., names=[], timeout_sec=5)`；沒有 fake bus 或呼叫 mutating helper。空 names 仍會 discovery 已知 podcast units，不代表不讀 manager。
- before：source `fe93…`，`proofReturned:false`、`BAD_INPUT`、`wireReachedObserver:false`、sourceStable。
- after：source `b05e…`，`proofReturned:false`、`UNIT_NOT_LOADED`、`wireReachedObserver:true`、sourceStable；六 production before/after SHA 與 seal 一致。
- source 支持此診斷：UNIT_NOT_LOADED 出自真 canonical observation 的 on-disk/nonloaded refusal，故已越過 schema、owner/env gate 並到 observer。**probe exit0 是診斷程式正常返回，不是 observer 成功，也不是 wholeNativeCapture PASS。** 未有成功 proof，更沒有證完整 host Capture/PROPS12/loaded Environment/coverage。
- `c1wire-fix-receipt.json` 記 root 主責的 owner-clear-groups observer21、exit0、skip0、sourceStable/allPass；這個 suite 仍屬 synthetic bus。receipt 所列 root raw log 不在本 packet，不能說已逐行讀 root 那份 log；本包可直接讀的是作者 green21 raw。
- 原 `08507c5` matrix72 的5個 AttributeError ERROR **原樣保留**（C1 report §7.1；該 matrix raw 不在本 allowlist），不改寫為歷史全綠。
- 依本輪交接，root 原五選測仍進行、Cloud frozen-source 完整 matrix 正在跑；封包未含最終結果。**不因 pending 捏造 code bug，也不宣稱它已完成。** 全體工程仍未完成。
- 缺：最終 frozen source/test hashes 對應的完整 matrix raw/count/skip/exit、root 原五選測最終收據，以及成功 wholeNativeCapture 等原 gate 證據。原 manifest pins／SOURCE28／部署及 formal/nativeAllowed 均不因本審變更。
- Pi 與 root 同 OpenAI family，**不是獨立跨 family 簽字**。

## 6. 建議主責驗收（Pi 未執行）

先收回正在進行的同版結果，避免為 pending 重開重複 matrix。若確需重跑，只在已核定開發隔離 checkout，確認 `$SRC`、owner uid/gid、Node PATH 與 source/test 前後 SHA；不要在 packet 或正式 writer 跑。

```sh
# Q2 原四案＋chain 繼承案；可明確確認沒有 helper collision 退化
sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups \
  /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin \
  /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_typed_restore_canonical.py" \
  TypedCanonicalRestoreTests.test_r3_resume_wrong_unit_refused_before_start \
  TypedCanonicalRestoreTests.test_r3_resume_noop_swallowing_start_refused \
  TypedCanonicalRestoreTests.test_r3_quiesce_wrong_source_refused_before_stop \
  TypedCanonicalRestoreTests.test_r3_quiesce_extra_file_operation_refused_before_any_call \
  ObserverChainTypedTests.test_r3_resume_wrong_unit_refused_before_start -v

# observer21 含真 _main dispatch（synthetic bus）；typed 全檔含新增18及chain
for suite in owner_observer typed_restore_canonical; do
  sudo -n setpriv --reuid=1001 --regid=1002 --clear-groups \
    /usr/bin/env PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/usr/bin:/bin \
    /usr/bin/python3 -I -B "$SRC/scripts/friday-operator/test_native_${suite}.py" || exit 1
done
```

完整 matrix 沿主責既定 frozen-source 入口驗收並留 raw，不以這兩檔取代。真 wire 已有 before/after；若核定重跑，只沿既有唯讀 probe，不為消除 UNIT_NOT_LOADED 而載入、引用 unit 或操作正式機。完整 matrix runner／wholeNativeCapture 的核定精確命令未在本包提供，不另猜。

# Pi：新原生事實的窄影響審查

## 結論：ACCEPT_NATIVE_FACTS_WITH_LIMITS

接受封包內 **dev 私有 UUID 方法實驗的有限觀察**，支持 R2 v2 A1/A2 的指定正常路徑；不接受將它升格為已安裝 Bootstrap／NativeSession、原 collector 完整等值或正式 baseline 驗證。獨立 primitive 工程沿既有批准繼續；本審不重開 wrapper／retry，不重審舊整包。

僅靜態讀取 allowlist，未執行命令、測試或 live 身分查驗。Pi 與主責同 OpenAI，不是跨 family 簽字。whole R2/B3、M2、CI、nativeAllowed、formal 均未獲本審批准。

## 1. 接受的事實及精確限度

依 `packet/private-v2-native-probe.py` 與 `packet/private-v2-native-probe.json`：

- 腳本在操作前斷言 UID1001／GID1002／groups=[]；收據記錄 systemd `255.4-1ubuntu8.18`、manager `:1.6312`、own sender `:1.19836` 與原 bus FD/dev/ino。這是封包所報的執行條件，不是本 worker 的 live 驗證。
- calls 中恰一個 `RefUnit`：先有 fragment，GetUnit 仍缺席，單 Ref 後 loaded 且 `Refs` 含 own sender；沒有先送 LoadUnit。
- 私有 timer 經 Start／Stop；檔案 CAS 刪除後仍 loaded 且保留原 FragmentPath；held Reload 後是 not-found、FragmentPath 空、own Refs 仍在。支持 A1/A2 的此一 install/reload/quiesce/restore 路徑，不證明所有 no-reload／失敗切點。
- 這證明 cached FragmentPath 可指向已 ABSENT 的檔案。consumer 必須保留該路徑並明列 named ABSENT，不能刪欄遮掩；**本腳本沒有實跑 `native_capture._row` 或完整 Capture，故未證明 consumer 已正確實作此要求**。
- 一次 own `UnrefUnit` 後，記錄精確 UnitRemoved 與兩次 GetUnit 缺席，manager epoch 未變；cleanupBeforeClose 的三個 UUID 均缺席，私有檔案及 install link 已移除。這支持當次正常收尾，非一般 crash-cleanup 證明。
- 非零 realtime `4070880000000000` 的 formatter 與同次原命令輸出 `Thu 2099-01-01 00:00:00 CST` 相等。補足「非零值完全未實拍」這一窄缺口；不代表其他時區、DST、精度及全部 timestamp 邊界已驗。

腳本 SHA256（task_read）：`22ff9c8b0d264d918420e9396287b191e70a6b1f4ca554740cd1caaf1af92f19`；結果 JSON：`469afbfa579a8289897242d2caa8b3d3b6aeef88fb568e62b4d8c771995f1329`。JSON 的 sourceSha256 `d3594cbd…1acc` 是其匯入的 `native_systemd.py`，**不是 probe 腳本 hash**；該模組及最後修正 source 不在本包，不能據此簽最終 source。

## 2. R-s1：不能把 Reload 的 UnitRemoved 當 GC

**明確反例已觀察到**：`install-reload`、`restore-reload-while-held` 都有同 manager sender、同 name、同 objectPath 的 UnitRemoved；後者 snapshot 仍有 own Refs。因此「曾看過匹配的 UnitRemoved」不足以證明 own Unref 後 GC；同名／同 path 也不是 generation 身分。

### 必要 source 驗收條件（不新增框架）

1. **原 bus／原 holder**：原控制 FD、child 身分、bus socket dev/ino、unique sender、manager epoch 均受證；不可另開 observer 代替 holder。release 的 before/check 比當前 sealed expected，並核 own Refs；不是沿用 acquire 舊 properties。
2. **正確 match**：在原 connection、Unref 前完成安裝及既有 Subscribe；核 signal sender=該 manager unique epoch、interface=Manager、member=UnitRemoved、header path=`/org/freedesktop/systemd1`，並核 payload name=N、payload objectPath=已綁 path。不能把 unit objectPath 當成 Manager signal 的 header path。
3. **階段隔離**：完成 restore-reload 及其 after 驗證，在同 bus drain 已有事件，清空／作廢既有 removal 候選，再綁定本 leg、intent、epoch 的 release 觀察窗口。callback 的可變 `stage` 字串只是本地處理標籤，不能單獨證明 signal 由 Unref 產生；不得把延遲處理的 reload event 重新貼成 release 證據。drain 不是排除所有在途事件的魔法屏障。
4. **own effect 與缺席合取**：恰一次 own Unref，有成功回覆及對應受證 witness；只接受本 release 窗口中的精確 event，隨後同 connection 兩次 GetUnit 均為確切 NoSuchUnit，epoch 在整段不變。其他 bus error／timeout 不得當缺席。中間若觀察到重建／path 漂移／epoch 漂移，不能挪用之前的 removal。
5. **單次副作用與失敗保全**：foreign ref 使 unit 留存、無合格 signal、只有一次 NoSuch 或回覆／收據不明，都不得宣稱 GC 完成；已證 own Unref 只保存其單一效果，HELD，不重送 Unref、不補 Ref、不釋 foreign ref。仍遵守 v2.1 root 動作表、prefix replay、causes 與 outcome durability。

**判斷**：原 bus match＋已處理事件隔離＋phase/epoch 綁定＋受證單次 own Unref＋兩次 NoSuch 的合取，足以在 v2 §5 已明示界線內，作「本次 own release 已受證，且 removal／最終缺席已觀察」的有限驗收；不能宣稱每個 signal 都唯一由該 Unref 引起，或證明全程沒有 foreign ABA。若實作只有 `any(events)` 或只改 stage 名稱，則不夠，必須 REVISE。

正例：reload removal 被排除；held before 合格；單 Unref 成功；窗口內精確 removal；兩次 NoSuch；同 epoch → 可接受該次 release/GC 觀察。反例：只提供 reload removal，即使 sender/name/path 完全相同也不得通過；foreign ref 令 GetUnit 仍回 path，亦不得通過。

原 probe 在 reload 後有 settle/drain，但它不是完整 holder/WAL/root release 驗收。最終 source 應以注入舊 reload event、延遲 callback、錯 sender/header/name/path、epoch 變動、一次 NoSuch 後重建、foreign ref 留存等反例證明上述條件；本包無該 source／測試收據，不預先簽已完成。

## 3. 原 R14 命令不相容 ≠ 已證原件等值 ≠ 正式 baseline 壞

### A. 已觀察：原命令的 PROPS12 與原檢查不相容

`packet/native_collector.py` 的 `NativeBackend.command('unit-show', name)` 要求十二欄，`_unit_state` 直接要求 `set(PROPS) <= set(d)`。

同次私有 raw 輸出 exit=0，但：

| 原命令對象 | 實際缺欄 | 已觀察的其他值 |
|---|---|---|
| 缺席 UUID service | `LastTriggerUSec`, `NextElapseUSecRealtime` | `MainPID=0`、`Result=success`、`LoadState=not-found` |
| active UUID timer | `MainPID`, `ControlGroup` | loaded/active/waiting、非零 NextElapse |

兩者都只有十個所求 key；將這些 raw map 交給原 `_unit_state` 的十二欄條件，均會 `UNIT_PROPERTIES_INCOMPLETE`。這是**指定 dev 版本的實測命令輸出與原 source 條件不相容**，不是完整 collector 在正式機的執行結果。

C5 的窄更正成立：此缺席 service 實拍 `MainPID='0'`，不能再把 `MainPID=''` 稱為已有原件依據。但 raw 根本未含 Timer 兩欄，故不能藉此宣稱已取得完整 canonical missing-service PROPS12。補空欄／正規化／依型別省欄都不是本審批准的原件等值修正。

### B. 未證：新 reader 與原 collector 完整等值

不能在保持 SOURCE28／Capture／baseline 原樣的前提下，**以目前證據證成完整原件等值**。非零單欄相等不等於十二欄、loaded Environment、catalog、完整雙 sample、coverage、receipt 全部等值。`capture_guard.py` 比的是完整 Capture 語意（只排除其明定的容量／時間等欄），不存在自行縮成共同 key 子集的豁免。

原 source `allLoadedPins = set(loaded_lanes) == set(LANES)`，含 deadline service。`packet/coverage-getunit-dev-native.json` 只證明 dev 該次非載入 GetUnit 回「not loaded」，未讀 Properties／Environment、未執行完整 Capture。strict reader 若在真實 capture 也遇到這個情形，便沒有該 lane 的 loaded Environment 證據；不得從 disk pins 複製成 loaded pins，亦不得把 allLoadedPins 改真。按 v2.1 應保持 gate 拒絕，不能用 UUID 成功補洞。

### C. 未觀察：真正批准的 release baseline

未提供正式批准 baseline 原件及其原始產生／雙 sample 證據；dev coverage 收據明示 `approvedBaselineObserved=false`、`formalVmObserved=false`。因此不能推出正式 baseline 無效、正式部署壞掉，亦不能斷言所有環境下 strict reader 絕無合格狀態。只報「目前完整等值未證、正式 baseline 未觀察」。

## 4. Claude O1 §4 的具體建議：REJECT

拒絕的是 **L 類 `LoadUnit` 後 typed Get、且當作不寫 WAL 的 getter** 這項建議，不是拒絕上述原生事實。

LoadUnit 會改 manager 載入／cache 狀態；不改磁碟、不建 job、不增加 own ref，不代表沒有 manager 副作用。原工單要求 strict nonloading，root 未接受改義，本審無權以「原命令也 load-on-read」偷偷放寬。兩次 sample 相等也不能把前一次載入副作用抹掉。

正例：GetUnit NoSuch 時如實 refusal／gap，缺 loaded Environment 就保持 coverage 不完整。反例：先 LoadUnit deadline service，再以其 loaded pins 宣稱 strict nonloading coverage 成立。N 的 RefUnit 是 v2 中明列、有 INTENT／Boundary／witness 的單一 mutation，並非 L getter 的例外授權。

不採用 O1 §5 的 schema／coverage 替代案，不代 owner 選新路線、不開新工單。

## 5. 精確 gaps 與主責驗收

尚缺：最後修正的 primitive source 與上述 R-s1 反例結果、完整 holder/root/WAL release 證據、consumer named ABSENT 實測、原 collector 全原件等值證據、真正批准 release baseline 的原件及採集依據。這些不得由本封包推補。

可先在開發工作樹跑下列**純封包自檢**；本 worker 未執行。它只驗收收據一致性與原十二欄條件的反例，不是 native／完整 collector 測試：

```sh
B=podcast/review/construction-execution-2026-10-21/r2-completion-20261022/pi-native-facts/packet
python3 -I -B - "$B" <<'PY'
import json, pathlib, sys
p = pathlib.Path(sys.argv[1])
r = json.loads((p/'private-v2-native-probe.json').read_text())
assert r['formal'] is False and r['nativeSessionAcceptance'] is False
assert all(r[k] is True for k in ('success', 'nonzeroTimestampExact',
    'cachedFragmentAfterAbsent', 'heldStubAfterReload', 'twoNoSuchUnit',
    'exactUnitRemoved', 'sameManagerEpoch', 'filesAbsent', 'sourceStable'))
assert all(v is None for v in r['cleanupBeforeClose'].values())
assert [x['method'] for x in r['calls']].count('RefUnit') == 1
assert [x['method'] for x in r['calls']].count('UnrefUnit') == 1
props = set(('LoadState ActiveState SubState UnitFileState MainPID ControlGroup '
    'FragmentPath DropInPaths InvocationID Result LastTriggerUSec '
    'NextElapseUSecRealtime').split())
for key, missing in (
    ('originalMissingService', {'LastTriggerUSec', 'NextElapseUSecRealtime'}),
    ('originalActiveTimer', {'MainPID', 'ControlGroup'})):
    x = r[key]
    assert x['exit'] == 0
    raw = dict(line.split('=', 1) for line in x['stdout'].splitlines() if '=' in line)
    assert raw == x['properties']
    assert props - set(raw) == missing
    assert not props <= set(raw)  # 原 _unit_state 必拒絕此 map
assert r['originalMissingService']['properties']['MainPID'] == '0'
g = json.loads((p/'coverage-getunit-dev-native.json').read_text())
assert g['nonloadingGetUnitOnly'] is True
assert g['approvedBaselineObserved'] is False and g['formalVmObserved'] is False
print('PACKET_ONLY_LIMITED_CHECK_OK')
PY
```

主責另沿**既有** primitive 驗收入口跑 R-s1 正反例、v2.1 動作表／causes／partial-release HELD、原 R2 注入點 RED→GREEN 與既有回歸。最後 source／測試入口未在 allowlist，故無法提供其精確命令，不猜測檔名。不要為本窄審重跑有副作用的私有 probe、啟用正式操作或新開 wrapper/retry。

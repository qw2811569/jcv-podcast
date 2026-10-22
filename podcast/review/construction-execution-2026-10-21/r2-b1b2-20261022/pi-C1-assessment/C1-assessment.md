# C1 最小可行性審核

## 結論

**現版 C1 不能完成指定的 file-only → after-Boundary → Ref 路徑；這個切點是局部契約矛盾，不只是少一份 native 收據。** 但 PROPS12 補欄及批准 baseline／closure 尚未比對，主要仍是等值證據不足，不能據此判正式 baseline 無效，亦不能停掉獨立 B1/B2 工程。

本審只靜態讀取本封包，未測試、未查 live metadata、未操作正式機。Pi 與 root 同 OpenAI，不是跨 family 接受；不批准 whole R2/B3、native、CI 或部署。SOURCE28、Capture、Permit、immutable baseline、coverage、原 FD／activation／durability 均不變。`native_transaction.py`、`native_trust.py`、原 operator 與批准 release 原件不在可讀包內；其內部行為不作推補。

## 1. 完整 consumer 鏈的實際門檻

封包中的接線是：

1. `native_systemd._canonical_observation`：ListUnits／ListUnitFiles → 每名 GetUnit → 存在時 typed Properties.Get；精確 NoSuchUnit 才進缺席分支。
2. `native_capture._RealReader._units`：每 row 必為 PROPS12 字串；LoadState 只接受 `loaded`／`not-found`。只有 loaded 才列入 loaded pins；not-found timer 不列入 `snapshot.timers`。
3. `_RealReader.read`：兩次完整 sample 相等；`allLoadedPins = set(loaded) == set(C.LANES)`，包含 deadline service，非只十條舊 lane。
4. `NativeCapture.observe`：先以原 Capture／guard 驗證實拍，再逐項比 source、config、disk/loaded pins、units、timers、lease 與 phase，最後比完整 semantic subject。
5. `native_adapter._Boundary.check`：expected 與 actual 都經 `_complete`（零 contract gaps、所有 coverage 真）；完整 semantic 相等，再交原 `_operator._idle`，且前後 revalidate Permit。lease 排除只作用於獨立 idle view，未刪完整 Capture 觀察。

原 `capture_guard._validate` 沒有逐一規定 unit row 的內層型別／LoadState；這種結構寬鬆**不是**任意發明 sentinel 的授權。`_semantic` 保留 unitProperties、services、catalog、coverage 等完整資料，只排除明定的 freeBytes／at／snapshotSha256。省欄／換值／縮共同 key 都會改 subject。

另須區分：原 `CaptureGuard.__call__` 的 `NATIVE_AUTHORITY_UNAVAILABLE` 是該 synthetic bridge 的入口限制；本 native root 用的是其 `_validate`／`_semantic`，不是呼叫該 synthetic guard 來授權。因此不能拿那一行作本次不可行性的理由。

## 2. 問題一：fragment 已存在、GetUnit NoSuchUnit

### 2.1 指定切點現版必拒絕

Claude v2 §2 `A-n.u` 明訂 file-only CAS 後 N 的 manager 仍 NoSuchUnit、`unitProperties[N]` 不變；`A-n.r` 的 Ref 是下一筆獨立 primitive。v2 §2 的共同流程又要求每筆 full after-Boundary，再 durable outcome/checkpoint。v2 A4 與目前 `_reference_payload` 的 missing branch 都依賴原 missing 形狀；目前 `_MISSING_TIMER` 含：

```
LoadState=not-found, ActiveState=inactive, SubState=dead,
Result=success，其餘欄空
```

但現版 `_canonical_observation` 對同一非 template 名稱作：

```
GetUnit == NoSuchUnit
且 name in file_records
→ UNIT_NOT_LOADED
```

所以只要 ListUnitFiles 如實包含新 N，完整 capture 在 `_units` 之前就中止；已有 durable file outcome 也不能使 after-Boundary 成功，更不能因此進下一筆 Ref。模板豁免不適用 N。

### 2.2 既有表示能否解？

在「NoSuchUnit 不可冒稱 manager 的 LoadState」及「v2 缺席 row 不變」同時成立時，**沒有封包已建立的真實表示可讓此完整邊界通過**：

| 候選 | 為何不成立 |
|---|---|
| 複製 baseline 的 not-found 十二欄 | baseline 是預測依據，不是當次 Properties.Get；NoSuchUnit 只證不在 memory，未證該十二欄。磁碟存在也不表示 loaded。 |
| 用 `LoadState=MISSING`、空值、None，或省掉 N row | 沒有既有 canonical 語意；reader／observer validator 或既有 expected subject 不接受；亦違反 v2 的 row 不變。 |
| 以 ListUnitFiles 的 disabled／path 補 manager properties | disk install state 與 manager cached UnitFileState／FragmentPath 不同；不能互代。 |
| 將不在 ListUnits 當成忽略條件 | N 本就在 configured 集合，也須涵蓋磁碟 discovery；省略會改 coverage／完整比較。 |
| 沿用 `_local_observation` 的 fallback | 該函式確實無條件將 NoSuchUnit 轉 `_missing_observation`，但沒有多出 native properties 證據；換入口不能解語意衝突。 |
| gap／refusal | 誠實且安全，但 `_complete` 必拒絕，故不是成功路徑。 |

這是**此指定狀態與目前契約的矛盾**，不是宣稱所有真實主機狀態都不可能合格。額外蒐集相同 NoSuchUnit 收據不會產生不存在物件的 LoadState。

### 2.3 仍可做的 root／reader 技術修正

- 分別保留 disk inventory 與 manager observation；不得藉 phase 把 not-loaded 改 loaded，也不得把 fragment 存在誤判成磁碟 ABSENT。現版 known-fragment refusal 在 owner 未釐清前應保留。
- file-only 與 Ref 保留分筆 INTENT、Boundary、witness、outcome/checkpoint；after 失敗仍保留已證 file effect，停止後續 manager mutation、走原 HELD／recovery 規則。不能先 Ref、合併 durability 或跳 after。
- **另有可獨立修的真 source 缺陷**：`_canonical_observation` 對 GetUnit 有物件的 row 一律加入 `environment[name]`；但 `_validate_observer_proof` 要求 environment 每個 key 的 row 必為 loaded。A2 的 held not-found timer stub 因而會被 `CHILD_FAILURE` 拒絕，即使 env 是 `[]`。可只對 loaded row 放 environment，仍保留實讀 not-found 十二欄。這不補缺 pin、不改 Capture／coverage，也不能拿來解上述 NoSuchUnit 切點。
- A2 cached FragmentPath → named ABSENT 的現有 `_units`／`_row` 接線可繼續驗；不能刪 cached path。尚未由完整 consumer native 證明。

### 2.4 真正需要 owner 回答的單一問題

> **是否確認／修訂 Claude v2 §2 A-n.u「NoSuchUnit、unitProperties[N] 不變」及 A4 missing branch 的語意：批准 baseline 中既有的 missing row 可作「manager 無該物件」的 canonical 缺席標記，即使新 fragment 已 durable 存在，也不把其中 `LoadState=not-found` 當成當次 manager property？**

這不是請 owner 新增 authority／framework／schema 或放寬 coverage，而是釐清唯一卡死切點的既有表示語意。若 owner 不允許上述 sentinel 解釋，則在本題其他固定前提下不可行；需要 owner 明確改該 v2 表示契約，工程端不得自行改 getter／排序／baseline 解套。

即使答「可」，仍須先核批准 baseline 的實際 missing row 是否相符，並以原 operator／完整比較驗收。未有正式決策前，本審不把 sentinel 當已批准，也不提供造 LoadState 的 patch。只刪 `UNIT_NOT_LOADED` 分支並不足夠。

## 3. 問題二：inapplicable 欄值的依據與等值

### 3.1 原始十二欄檢查確實失敗，但不證正式 baseline 壞

原 `source/friday-r14-collector/native_collector.py:_unit_state` 是 `set(PROPS) <= set(d)`，沒有缺欄補值。probe 中兩次原命令 exit=0：

| 實拍 | 缺的 key | 能證的值 |
|---|---|---|
| `originalActiveTimer` | MainPID、ControlGroup | 其餘十欄；含非零 NextElapse 字串 |
| `originalMissingService` | LastTriggerUSec、NextElapseUSecRealtime | MainPID=`0`、Result=`success`、LoadState=`not-found` 等十欄 |

這兩份 raw 各自必觸發原 `UNIT_PROPERTIES_INCOMPLETE`，不是產生完整 Capture 後「與新版不同」。把缺欄說成原件已給空字串不誠實；缺席 service 的 MainPID 也不能改說空字串。

### 3.2 新 source 的實際補值與 consumer 條件

- `_typed_unit_row` 先令十二欄全為空字串，再讀適用的十欄；timer 留 MainPID／ControlGroup 空，service 留兩個 timer 欄空。它才是目前 `_units` 的實際路徑。
- `native_capture._project_unit_properties` 對 raw 補同樣兩欄，但目前 `_units` **沒有呼叫它**；只驗這個 parser 不能簽 live reader。
- 空值有**現存 helper 執行條件**支持：`project_timer_activation`、`_unit_file_policy`、`_reference_payload` 要求 timer MainPID／ControlGroup 為空；`_reload_policy` 要求 service MainPID=`0`、兩個 timer 欄為空。這能說明 closed projection 怎樣運作，卻不是 SOURCE28 原 collector 曾輸出該空值的證據。
- 原 guard 沒有規定這兩欄必須是空字串，但其完整 `_semantic` 會比較它們；`validate_plan` 又將 plan.before 與批准 snapshot 綁死，`NativeCapture` 不會替批准 baseline 正規化。故不能只因 validator 通過就稱原件等值。

### 3.3 最小補證，不先升格為政策問題

先唯讀取得**既有批准** Capture 的 `private_observations.unitProperties` 及 `snapshot.services[*].properties`，核上述四種 type-inapplicable 欄是否本來就是空字串，並核 missing-service 的完整列。再取得其採集／closure 依據，不能只拿一份任意 dict 冒充批准原件。

若批准原件本來如此，則在新 root／reader 中實作封閉、只補 type-inapplicable 欄、適用欄缺失仍拒絕，是可沿原授權推進的**同 source 技術修正／等值驗證**；不必改原 `_unit_state`、SOURCE28、政策或 baseline。原始十欄、typed 十欄、補入兩欄的來源須分開記錄；不得將補欄後資料標成原 raw。

若原件不存在於本包，只是缺證；若取得原件後確有差異，先列出精確 key／值／subject 差異，不改批准 baseline。只有要求改 canonical 表示或採用新 baseline 時才須明確 owner 決策，不能因前輪寫 gap 就自動說必須改政策。

同樣，NoSuchUnit 的整列 fallback 與「已有物件、僅補 type-inapplicable 兩欄」是不同問題；後者補證不能授權前者。

## 4. 問題三：批准 baseline／closure 的既有取得接線

### 4.1 封包可證的程式入口與 shape

`native_adapter.host_session(release_id, plan_bytes, operation='apply', transaction=None)` 的現有接線：

```
trust.load_host_config(contracts=...)
→ trust.verify_release(config, release_id, plan_bytes, contracts=...)
→ release['baseline']
→ NativeCapture(... release ...)
```

restore 則先 `NativeBackend.load_transaction(...)` 取 `applyEnvelopeBytes`，再交同一 `verify_release`；不是採用可變 checkpoint。這是可定位的**既有 verified loader 接線**，不是要求新增入口。

可證的資料 lookup：

- `native_capture._baseline` 只收已驗 data：`baseline`／`baselineCapture`／`approvedBaseline`，值是 canonical Capture 或具有五欄的 dict：`snapshot`、`private_catalog`、`contract_gaps`、`receipt`、`private_observations`。root 真正驗 plan 使用 `release['baseline']`。
- 查 `snapshot.pins.loaded` 的十一 lane、`coverage.allLoadedPins`、deadline service 的完整 properties、`private_observations.unitProperties`、`private_catalog`、receipt 的 policy／snapshot／catalog digests。
- `release['source']` 在 adapter 可見的 lookup 有 `head`、`artifactRef.sha256`、`manifestRef.sha256`、`nativeRows[*].path/sha256`、`pins`、`exports`；另有 `reviewedPlanRef.sha256`、`targetConfigRef.sha256`、`unitRefs[*].sha256`、`planFileSha256`。這些是已知存取 shape，不聲稱其完整 schema 或實際 path 值。
- 當前 source 的明確 repo 相對路徑是 `deploy/vm-runtime-manifest.json`；reader 讀其 `files[{path,sha256,(bytes)}]`，再與 HEAD／index／live catalog 核對。這是**當前 manifest**，不是批准 baseline 或原 closure archive 的儲存位置。

**限制**：`native_trust`／backend constructor 的 source 未附，故不能證明直接呼叫整個 `host_session` 的建構過程完全唯讀，也不能從本包給出正式 release 檔／closure archive 的實體路徑、release ID 或 plan envelope 路徑。主責應沿既有 verified loader 取已驗 data、核其讀取性，不呼叫 authorize／execute／restore；不要由本審發明正式路徑或新 wrapper。

`NativeSession.inspect → NativeCapture.inspect` 是現有只讀觀察接點，但輸出僅 receipt/hash/gaps，**不回傳批准 baseline／closure 原件**，而且仍會走目前可能 refusal 的完整 reader。原 collector CLI `inspect --policy ...` 也只印當前 receipt，不能拿來當批准原件取得工具；其原 systemctl name-show 亦不是本題要求的 strict nonloading 替代品。

### 4.2 相容性如何決定

`validate_plan` 明確要求 baseline `snapshot.pins.loaded` 等於全部 `_operator.LANES`，且每 lane 等於 baseline disk pins；同時 `_complete` 要全 coverage 真。`_RealReader._units` 對 deadline service 若無 loaded Environment，就不會有該 loaded lane：不得複製 disk pins、不准改 allLoadedPins 真。

因此：

- 既有批准 baseline 未觀察，**不等於無效**。
- 取得 baseline 後，還要以 strict nonloading 當前實讀比它；baseline 寫了 loaded pins 不能證明今天 manager 仍 loaded。
- 若當前 deadline service 真缺席，就在該次完整入口拒絕；不能由 UUID Ref／GC 正例補洞。
- reader 的 `closureExact` 是由其 manifest／HEAD／index／live 的 `exact` 推導。沒有批准 closure 原件與其獨立驗證 source，不能單憑這個布林或 exports 數量簽完整 transitive closure 等值。

## 5. 最小實作／驗收路徑與可獨立推進項

1. **先補既有原件，不採新 baseline**：主責沿上述 loader 核 baseline 十二欄、十一 lane loaded pins、source refs／closure 依據。只讀取得即可，不啟正式 writer／Permit mutation。
2. **在原授權可先修／測**：held not-found stub 的 environment witness bug、適用／不適用欄的窄型別處理、named ABSENT、typed formatting、manager epoch 雙 sample；完整比較與 coverage 一律保留。
3. **Q1 等 owner 唯一語意裁示**。若允許既有 missing sentinel，root 與 reader 應一致實作其窄分支，限定已批准 N／既有 missing baseline／當次精確 NoSuchUnit／已受證 file CAS，保留磁碟實拍；先做 synthetic consumer 全鏈，再做受控 native。不因裁示省略任何 Boundary 或增加 Ref。
4. **B1/B2 不受此語意等待阻塞**：繼續驗 root 固定表、causes、原 FD、單 Ref／Unref、partial-release HELD、durable outcome/checkpoint、zero-I/O replay、owned activation target、原 inode／ABSENT。合成 manager 必標 synthetic，不當 native C1 綠燈。
5. 完整 C1 正例須真走 observer → Reader → Capture／phase → root Boundary；測 file-only 後的觀察與獨立 Ref，及 held cached-fragment／reload stub／release。原 foreign-runtime 注入仍要 file outcome durable、root 已驗 prefix、後續 LoadUnit／RefUnit／UnrefUnit 全零、foreign bytes/inode exact。此處不預簽 native_transaction 的實作。

### 主責可跑的封包自檢命令（本 worker 未執行）

在包含本報告封包的開發工作樹執行；只驗 raw 反例與 source 可解析，不產生 native／baseline 驗收：

```sh
B=podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/pi-C1-assessment/packet
python3 -I -B - "$B" <<'PY'
import ast, json, pathlib, sys
p = pathlib.Path(sys.argv[1])
for f in ('native_adapter.py', 'native_capture.py', 'native_systemd.py',
          'source/friday-r14-collector/native_collector.py',
          'source/friday-r15-bridge/capture_guard.py'):
    ast.parse((p/f).read_text(), filename=f)
r = json.loads((p/'private-v2-native-probe.json').read_text())
props = set(('LoadState ActiveState SubState UnitFileState MainPID ControlGroup '
             'FragmentPath DropInPaths InvocationID Result LastTriggerUSec '
             'NextElapseUSecRealtime').split())
for label, missing in (
    ('originalActiveTimer', {'MainPID', 'ControlGroup'}),
    ('originalMissingService', {'LastTriggerUSec', 'NextElapseUSecRealtime'})):
    x = r[label]
    raw = dict(line.split('=', 1) for line in x['stdout'].splitlines() if '=' in line)
    assert x['exit'] == 0 and raw == x['properties']
    assert props - set(raw) == missing and not props <= set(raw)
assert r['originalMissingService']['properties']['MainPID'] == '0'
assert r['formal'] is False and r['nativeSessionAcceptance'] is False
print('PACKET_SOURCE_PARSE_AND_RAW_COUNTEREXAMPLES_OK')
PY
```

主責另跑既有 canonical22／typed7／adapter24／transaction31、source36／pins 驗收入口及上述定點 consumer 正反例；本包未附測試檔與 runner，**缺精確 CLI，不能猜檔名或宣稱已通過**。不為本 source 審重跑有副作用 probe，不用正式部署補證。

## 未解風險／交付界線

- Q1 的既有 missing row 語意尚未明確接受；現版 known-fragment 分支與 v2 成功路徑不相容。
- 批准 baseline／closure 原件、其生成依據與精確實體路徑缺席；PROPS12／loaded Environment 完整等值未證。
- held not-found environment bug 是可修的 source 問題，不應被包成新政策需求。
- 原 operator `_idle` 細節、transaction／trust source 及最新 B1/B2 修正不在包內；本審只對可見 consumer 條件與上述局部矛盾負責。正式 baseline 有效性、full native 接受均未下結論。

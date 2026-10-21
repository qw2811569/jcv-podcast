# Claude — O1 修正候選窄 delta 審核（0836a17 → 65675eb）

## 結論：REVISE

修正候選處理了前一份報告（`claude-O1-review.md`，對 0836a17 判 REJECT，該報告不覆寫，root 已另存 `claude-O1-original-review.md`）中 R1–R7 的元件層問題：import、ControlGroup 介面、unit-file discovery、timer Result、timestamp 0／UINT64_MAX、helper 改走 typed reader。這些在 source 層成立。

仍有三類問題，必須分開看：

| 類 | 性質 | 項目 |
|---|---|---|
| (a) native_capture／observer 本身的 bug，在原 scope 內可修 | source | C1 NoSuchUnit 被寫成 `LoadState=not-found`（root 自己的 native 收據已顯示）；C2 兩次 sample 未綁 manager epoch（R10 未修）；C3 helper 讀取另開連線，不在 holder 原 bus（T1 未做）；C4 helper 單 unit 讀變成全前綴 discovery；C5 missing service 形狀沒有原件依據；C6 原 refusal 測試被刪減 |
| (b) 原 contract 與「嚴格非載入」不能同時成立 | contract | `native_collector.py:444` `allLoadedPins=set(loaded_lanes)==set(LANES)`，`LANES` 含 `friday-cards-deadline`，baseline 須 coverage 全真（`friday_operator.py:242`、`:254`；`native_adapter.py:52-53`、`:141-142`） |
| (c) 尚未取得真正批准的 release baseline | 證據 | 收據 host 的 unit 是 `jcv-podcast-today-*` 與私有 UUID 名稱，不是 Friday configured 名稱；任何 baseline 等值主張目前都無法驗證 |

§4 給出原 scope 內可實作的固定分類表（建議採用）；§5 另附一個需要改 contract 的最小方案，供比較。§5 沒有取得 owner 批准，本審也不代選。

只審 source/design。不代 whole B3、native NativeSession、CI、D1/D2/D3、Friday 合入或 staging/formal。

## 身分與範圍

- Anthropic Claude Code cloud session `session_014ssXXWA8Muu1wDgc3uyMPS`（`anthropic_cloud`；model 回報 `claude-opus-5-5`）；host `vm`；cwd `/home/user/jcv-podcast`。
- source：`git fetch origin p3/b3-r2-completion-20261022` → `65675ebaf9d08267c77c609a4a7ad85dd4a5a652`。差分 `0836a17..65675eb`：`native_capture.py`（+5/−2）、`native_systemd.py`（+168/−…）、四個測試檔、O1 收據 JSON 與 `O1-root-status.md`。
- 收據的 source 對應：`O1-fix-*.json` 的 `native_systemd.py` sha `d3594cbd…acc`、`native_capture.py` sha `5b4d6128…57e2`，與 65675eb 的 blob 相符（本機 `git show | sha256sum`）。
- 原 contract 已實讀（前一份報告說「未讀」，是因為 Pi packet 沒附這些檔；它們在 repo 裡是 tracked 的，以此更正）：`scripts/friday-operator/SOURCE.json`；`source/friday-r14-collector/native_collector.py`（sha `2763e678…c2`，與 SOURCE.json 及 `native_adapter._original` 釘選值相符）；`source/friday-r15-bridge/capture_guard.py`（sha `03a2d8b2…b800`，相符）；`source/friday-r13-operator/friday_operator.py`（相關段）。
- systemd 官方原始碼：`systemd/systemd` tag `v255` 的 `src/core/dbus.c`、`src/core/manager.c`（raw.githubusercontent.com 抓取）。host 的 systemd 版本不在收據內，須 root 對照。
- cloud 重跑（`python3 -I -B`，cwd=/tmp，scratch worktree 65675eb；不是 native）：observer 9 OK、systemd 33 OK、manager 55 OK；capture 27 跑、1F/2E，與 cc910b8 的同一批 cloud Git 環境失敗相同；typed 7F（cloud 沒有 nonzero owner）。root 回報的 owner `--clear-groups` 收據：observer 9 ✓、capture 27 ✓、systemd 33 ✓、CI 103 ✓。但 `O1-fix-local-receipt.json` 是 observer exit 1、CI exit 1、`allPass=false` 的那一輪；`O1-fixture-closed-receipt.json` 的 `allPass=true` 只含 2 個 result。哪一輪對應哪個 commit，請主責在 status 寫清楚。

## 1. 已修、source 成立

| 前報告項 | 修正接點（65675eb） | 判斷 |
|---|---|---|
| R1 ambient import | `native_capture.py:546-549` 改用 `contracts.native_systemd.observe_owner_units`，缺席 → `SYSTEMD_READ_GAP` | ✔。test 改注入 pinned 模組（`test_native_capture.py` 新 contracts） |
| R2 ControlGroup | `native_systemd.py:2020` 改走 Service 介面；timer 不讀 | ✔（native 收據中 service 有讀到） |
| R3 discovery | `:1995` 取 basename；`:1990-2002` 驗絕對／正規化路徑、同名不同路徑拒絕 | ✔。shadowing 一律拒絕，比只保留更保守 |
| R4 timer missing | `:2009` → `_missing_observation`，timer 回 `_MISSING_TIMER` | timer ✔；service 見 C5 |
| R5 Timer.Result | `:2023` | ✔ |
| R6 timestamp | `:1940-1949` `_timestamp`：0／UINT64_MAX → `""`；其餘 `%a %Y-%m-%d %H:%M:%S %Z` localtime | 與 fixture `'Wed 2026-10-21 00:00:00 UTC'` 同形。限度：依 child 的 `/etc/localtime`（沒有 TZ）；`%a` 靠 Python 不對 LC_TIME 呼叫 setlocale。native 收據**沒有任何非零 realtime 值**（唯一 active timer 是 `--on-active` monotonic，`NextElapseUSecRealtime=""`），非零格式只有 synthetic 證據 |
| R7 helper name-show | `_show` `:947`、`_environment` `:954`、`_unit_load_show` `:1518` 都改呼叫 `_local_observation` `:2184` | 不再 name-show ✔；但見 C3、C4 |
| R11 proof 形狀 | `_validate_observer_proof` `:2054-2081` | ✔（schema／owner／calls／discovered 與 units 對等／environment 限 loaded） |
| 其他 | `:1987`、`:2012` object path 必須等於 `_load_object_path(name)`（`:1332-1335`）；ListUnits 名稱重複即拒絕 | ✔ |

## 2. (a) 類：native_capture／observer 仍要修

### C1 Critical — NoSuchUnit 不能寫成 `LoadState=not-found`（native 收據已證）

- 接點：`native_systemd.py:2007-2010` `if path is None: rows[name]=_missing_observation(name)`。
- 證據：`O1-fix-native-root.json` 的 `result.units["jcv-podcast-today-recording-refresh.timer"]` 是 `LoadState=not-found`、`UnitFileState=""`；同一份收據的 `O1-fix-native-owner.json` `unitFileSample` 列出 `/home/chenkuichen/.config/systemd/user/jcv-podcast-today-recording-refresh.timer` 為 `disabled`。`…-author.timer`、`…-biaotai-preview.timer` 也是同樣情形。
- 因果：GetUnit 的 `NoSuchUnit` 意思是「manager 記憶體裡沒有這個 unit」；`LoadState=not-found` 是「載入時找不到 fragment」。檔案存在、只是被 GC 的 disabled timer 被報成 not-found，等於捏造 LoadState。下游 `native_capture._units`（`:556-569`）會把它當成 deadline 式的缺席，`timers[lane]` 消失。
- 修正：只有「名稱沒有任何 fragment／drop-in 檔案」（同一次 ListUnitFiles 與 catalog 都看不到）時才投影為 missing 形狀。NoSuchUnit 但檔案存在時，嚴格模式應回 `UNIT_NOT_LOADED:<unit>` refusal；§4 的 L 類則依原 contract 的讀取語意處理。
- 正例：baseline deadline timer 沒有檔案 → `_MISSING_TIMER`。反例：disabled timer 有檔案、manager 已 GC → 不得出現 `not-found`。

### C2 Important — 兩次完整 sample 仍未綁 manager epoch（R10 未修）

- 接點：`native_capture.py:549` 取得 `witness["owner"]` 後丟棄；`:705` `first_stable==second_stable` 只比 props。
- 修正：`_units` 回傳 `witness["owner"]`，放進 sample tuple，讓 `:705` 一起比較（不進 Capture schema）。反例：兩次 sample 之間 user manager 重啟、屬性剛好相同 → 必須 `CAPTURE_RACE`。

### C3 Important — helper 讀取另開連線，不在 holder 原 bus（T1）

- 接點：`_local_observation` `:2184-2192` 每次 `new _ObserverBus`。`_reference_acquire` `:1722-1736` 在 `_ReferenceBus` 之外再開連線做 Ref 前／後讀；`_child`、`_manager_child`、`_unit_load_child` 也一樣。
- 後果：讀到的 sender 與 mutation 的 sender 不同，manager epoch 只在讀取連線內自比，不能證明「同一 holder 原 bus」；v2 §1 要求的 bus FD／unique sender／manager epoch 綁定無法由這條路徑提供。
- 修正（不加 wrapper）：把 `get_unit`／`get_property`／`manager_owner` 從 `_ObserverBus`（`:2084` 起）移到 `_SDBus` 基類（`:635`），`_canonical_observation` 的單 unit 行讀抽成函式，傳入**各 child 既有的 bus**。

### C4 Important — 單 unit helper 讀變成全前綴 discovery

- 接點：`_local_observation` 呼叫 `_canonical_observation(bus,[unit])`，後者會做 ListUnits＋ListUnitFiles，並逐一 Get 所有 `jcv-podcast*`（native host 有 17 個）。
- 後果：Start/Stop/Load/Ref 的前後讀被無關 unit 牽動：任一無關 unit 有 shadow 檔、非 `_MANAGED_UNIT` 名稱、或在 ListUnits 與 GetUnit 之間被 GC（`:2008` `if name in loaded_paths: _fail`），都會讓 mutation 判 `SYSTEMD_PROTOCOL_ERROR`。讀取次數也乘上 17。
- 修正：helper 只讀目標 unit 一列（GetUnit＋typed Get），discovery 只留給 Capture observer。

### C5 Important — missing service 形狀沒有原件依據

- 接點：`_missing_observation` `:1952-1960` 給 service `MainPID=""`，註解寫「pre-existing approved canonical」，但 repo 裡沒有 service 的 missing 常數，只有 `_MISSING_TIMER`（`:1329`）。
- 原 contract 讀法：`native_collector.py:317-321` 對每個名稱 `systemctl show -p <PROPS>`，並要求 `set(PROPS)<=set(d)`。not-found 的 service stub 仍有 Service vtable，`MainPID` 預期是 `0`，不是空字串。
- 修正：root 在私有 UUID 名稱上用原 r14 命令（`native_collector.py:203`）實拍一次 not-found service 的輸出，以那個為準；在此之前不得宣稱「approved」。

### C6 Minor — 原 refusal 測試被縮減

`test_native_systemd.py` 的 `test_show_refuses_missing_applicable_unknown_malformed_duplicate_and_failure` 原本有 masked、unknown key、duplicate、malformed、socket、nonzero exit 七類反例，現在只剩一個 missing 案例。typed reader 下對應的反例應該移到 `_canonical_observation`：masked LoadState、錯 variant、未知 interface、bus error。數量至少與原本相當。

### R8 — object-path Get 的 GC 載入：官方依據與限度

- 依據（systemd v255，官方原始碼）：
  - `src/core/dbus.c:275-312` `find_unit()`：除了 `/unit/self`，一律呼叫 `manager_load_unit_from_dbus_path()`。
  - `src/core/manager.c:3294-3334`：解析 path → 若是 invocation-ID 形式，只查 hashmap（不載入）；否則 `manager_load_unit(m, n, …)`。
  - GC 規則 `src/core/manager.c:1306-1340` `unit_gc_sweep`：被 `UNIT_ATOM_REFERENCED_BY` 依賴或 `refs_by_target` 引用的 unit 不 GC（這也是 v2 A1 的依據）。
  - `src/core/manager.c:2247-2262` `manager_unit_cache_should_retry_load`：not-found stub 在 unit cache 變動後會被重新載入。這說明了 N（deadline）在 file CAS 前不能先被讀出 stub。
- 結論：沒有 ref 保護的 unit，若在 GetUnit 與 Properties.Get 之間被 GC，該 Get **會重新載入它**；observer 本身會產生載入副作用。
- 限度：這是 v255 原始碼。host 版本未知，須 root 核對 `systemctl --version` 並對照同版原始碼。GC 由 manager event loop 非同步處理，兩次 D-Bus 呼叫之間可以發生，但頻率無法由 source 判定。可偵測（同連線 `Subscribe`＋`UnitNew`/`UnitRemoved` match → `SYSTEMD_OBSERVER_RACE`），不可完全排除。被本 transaction 持 ref 的 unit 沒有此 race。invocation-ID 路徑可以免載入，但只適用於 InvocationID 非空的 unit，不是通解。

## 3. (b) 類：原 contract 與嚴格非載入不能同時成立

原件事實：

- `native_collector.py:311-329`：讀所有 configured＋discovered 名稱，每個 `systemctl show`（依 path GetAll）。依上面的 `find_unit` 依據，這個讀法本身會載入。
- `native_collector.py:425-444`：deadline timer 允許 not-found（`:427-428`），但 `allLoadedPins` 要求所有 `LANES`（含 `DEADLINE='friday-cards-deadline'`，`:24-25`）的 `jcv-podcast@<lane>.service` 都有 loaded pins。
- `friday_operator.py:242` baseline coverage 必須全真；`:254` `set(pins.loaded)==set(LANES)`。`native_adapter.py:52-53`（`_complete`）、`:141-142`（validate baseline）、`:266-267`（final）同此。

推論：baseline 時 deadline timer 不存在，沒有任何 unit 以 `Triggers=` 引用 `jcv-podcast@friday-cards-deadline.service`。manager 的自然狀態下它不在記憶體，只有「讀」能讓它 loaded。所以：

- 嚴格非載入 reader → deadline service 是 NoSuchUnit → 沒有 loaded pins → `allLoadedPins=False` → `BASELINE_COVERAGE_INCOMPLETE`。正例不存在。
- 原 contract 能成立，正是因為它的讀法會載入。

disabled 且 inactive 的舊 lane timer 也一樣：沒有 `Wants=` 保住它，GC 後 strict reader 讀不到 loaded 形狀（C1 的 native 收據就是實例），而原 collector `:429-431` 要求 timer 是 loaded 的 enabled/disabled。

這不是 native_capture 的 bug，是 v1 O1「不用 name-based show」與原 contract 的讀取語意互斥。

## 4. 原 scope 內的固定分類表（建議）

不改 SOURCE.json／source/28、Capture schema、Permit、baseline、owner activation 裁示；只修正 v1 O1 的措辭，由 root/Pi 接受即可，不需要 owner 重批。理由：原 contract 釘選的讀法本來就是 load-on-read，immutable baseline 也是這樣拍的。「非載入」只在因果上必要的地方強制。

每個名稱只能屬於一類；類別由 root 依 plan／history 決定，不採用 observer 當下的 discovery：

| 類 | 成員 | 讀法 | NoSuchUnit 時 | 理由 |
|---|---|---|---|---|
| N | `jcv-podcast-friday-cards-deadline.timer`：baseline 為 `_MISSING_TIMER`、且在本 transaction create set 內；範圍是 apply 的 `unit-reference-acquire` 之前，以及 restore 的 `restore-unit-reference-release` 之後 | 只 GetUnit；有 path 才 typed Get | `_MISSING_TIMER`（只有這一類可以） | 防止讀出 not-found stub 被 cache，影響 RefUnit 載入（`manager_unit_cache_should_retry_load`） |
| H | 目前由本 transaction 某個 leg 持有 ref 的 unit | 在 holder 自己的 bus 上 GetUnit＋typed Get（C3） | 不可能；出現即 `REFERENCE_ORIGINAL_FD_LOST` | 有 ref 就不會 GC，無 R8 race |
| L | 其餘 configured 名稱（`native_collector.py:311` 清單）及 discovery 補入的名稱 | 依原 contract 語意：`LoadUnit(name)` 後 typed Get（與 `systemctl show` 同一個載入效果，但走 typed 欄位）；**不寫 WAL**（讀 getter，不遞迴 journal） | 不會發生（LoadUnit 必回 path）；載入結果才是 LoadState | 與 baseline 產生方式同義；deadline service、disabled timer、template 名稱都能得到與原件相同的列 |

固定規則：

1. N 類永遠不 LoadUnit、不 name-show；N 的歸屬隨 v2 動作表的 A-n.r／R-s1 切換（A-n.r 後到 R-s1 前屬 H）。
2. L 類不得包含任何 N／H 名稱。一個名稱同時符合兩類 → root 拒絕。
3. L 類的 LoadUnit 不是 mutation：不改檔、不改 ref、不建 job。兩次 sample 都會做，結果必須相等（`:705`）。
4. 因為 L 類保證 loaded，C1 在 L 類不會發生；在 N 類，NoSuchUnit 依定義對應 missing 形狀，而且檔案狀態由 catalog 明列（file CAS 後 catalog 有檔、unitProperties 仍是 missing，與 v1「file CAS 後 missing-unit manager 仍 not-found」一致）。
5. R8 在 L 類的效果是「GC 後被 Get 重新載入」，結果仍是 loaded；非持久 timer 的 `LastTriggerUSec` 可能在 GC／重載後歸零，兩次 sample 不等時 → `CAPTURE_RACE`，不 normalize。

正反例：

| # | 情境 | 期望 |
|---|---|---|
| P1 | baseline：deadline timer 無檔、deadline service 未在記憶體 | N → `_MISSING_TIMER`；L(service) → LoadUnit → loaded＋pins；`allLoadedPins=True` |
| P2 | disabled 舊 timer 已 GC | L → loaded/disabled/inactive，與原 baseline 列相同 |
| P3 | apply file CAS 之後、RefUnit 之前 | N 只 GetUnit → NoSuchUnit → `_MISSING_TIMER`；catalog 有新檔 |
| P4 | A-n.r 之後 | H，holder bus 讀 loaded |
| P5 | restore R-s1 收到 UnitRemoved 之後 | 回 N → NoSuchUnit → `_MISSING_TIMER`；deadline service 由 L 讀 → loaded（與 baseline 同） |
| X1 | 有人把 deadline timer 放進 L | root 拒絕（第 2 條） |
| X2 | N 名稱在 file CAS 前被 LoadUnit／name-show | 測試必須失敗（呼叫計數＝0） |
| X3 | H 名稱讀取在非 holder bus | `REFERENCE_IDENTITY` |
| X4 | L 讀取兩次 sample 不等 | `CAPTURE_RACE` |
| X5 | NoSuchUnit 出現在 L | `SYSTEMD_OBSERVER_INVALID`（LoadUnit 後不應發生） |

## 5. 需改 contract 的最小替代方案（未批准，僅供比較）

如果 root/Pi 不接受 §4 的 L 類載入，唯一能讓嚴格非載入成立的作法是改原 contract，這需要重 pin SOURCE.json／source/28 並重新批准 baseline。本審**沒有取得也不代表 owner 批准**。最小範圍：

- `native_collector.py:444` 與 `friday_operator.py:242`、`:254`、`native_adapter.py:141-142`：baseline 的 `allLoadedPins` 改為「每個 manager 已載入的 lane service 都有 pins 且等於 disk；未載入的只允許 `DEADLINE` lane，且其 timer 為 missing、service 為 NoSuchUnit，並記 gap `deadline-service:NOT_LOADED`」。final（`native_adapter.py:266-267`）不改：apply 後 deadline timer active，`Triggers=` 會讓 service 自然 loaded。
- disabled-inactive timer 需要一個新的「有檔未載入」列形狀（UnitFileState 取自 ListUnitFiles），這是改 Capture 的列語意，等同 schema 變更。
- restore 的 R-s1 需多等 deadline service 的 `UnitRemoved`（N 被 GC 後 service 失去引用）。
- 正例：apply 前的 deadline service 未載入 → gap、coverage 真。反例：非 DEADLINE lane 的 service 未載入 → coverage 假。

代價：改了已批准 contract、需要新 baseline，而且 disabled timer 的列語意屬 schema 層變更。因此我建議採 §4。

## 6. (c) 類：真批准 baseline 尚未取得

- 收據 host 的名稱是 `jcv-podcast-today-*`、`jcv-podcast-today@*.service` 與私有 `jcv-podcast-observer-<uuid>`，不是 `native_collector.py:311` 的 Friday configured 名稱，所以無法比對任何 Friday baseline 列。
- `O1-fix-native-*.json` 自述是 component tier（「not full NativeSession or D1」），我同意這個定位。可接受為證據的部分：`absentAfterReadNotLoaded=true`（缺席 UUID 名稱讀後仍是 NoSuchUnit）、三個私有名稱清理後 not loaded、owner uid 1001／gid 1002／groups=[]、manager unique name `:1.6312`。
- 尚未證明：非零 realtime timestamp、service missing 形狀（C5）、§4 L 類讀法對原 baseline 的逐列等值、兩次完整 Capture、NativeSession。

## 7. 必要測試（依類別）

| 類 | 測試 |
|---|---|
| (a) | C1 有檔＋NoSuchUnit 不得成為 not-found；C2 epoch 改變 → CAPTURE_RACE；C3 helper 讀取的 sender == mutation sender；C4 無關 unit 異常不影響目標 helper 讀；C5 service missing 形狀依 root 實拍；C6 typed 反例至少七類 |
| (b)/§4 | P1–P5、X1–X5；N 名稱的 LoadUnit/RefUnit 呼叫計數在 A-n.r 前為 0 |
| (c) | root 私有 UUID：非零 realtime timer；以原 r14 命令與 §4 讀法拍同一 unit，逐欄相等；兩次完整 Capture |

## 8. 未變條件

delta 未改 SOURCE.json／source/28、Capture schema、Permit、baseline、FD custody、owner `B3-RESTORE-ACTIVATION-20261021`；pins 尚未重 pin。`claude-R2-protocol-v2.md`（ac88f1d）仍適用；§4 的 N/H/L 分類是它在 Capture 讀取端的補充。

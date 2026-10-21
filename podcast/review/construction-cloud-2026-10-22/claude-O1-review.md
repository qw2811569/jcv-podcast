# Claude — O1 非載入 owner 觀察差分 source 審核

## 結論：REJECT（本 commit 0836a17 的 O1 delta）

方向（GetUnit → object path typed Get、root → nonzero owner sealed memfd child、不讀 root bus、manager epoch 比對）可保留；但本 commit 作為 source 不成立：consumer 在精確入口無法 import，原生 property 介面錯誤會讓每個 loaded unit 拒絕，unit-file discovery 實際失效，canonical 形狀與 immutable baseline／既有 helper 不一致。以下 R1–R13 修完（R13 可能只能以確切缺口收斂）後須重審，不是 ACCEPT_O1_SOURCE。

本結論只涵蓋 O1 source；**不代表 whole B3/R2 native、CI、D1/D2/D3、Friday 合入或 staging/formal 任何簽字**。cloud 內沒有 owner systemd user manager，本報告任何測試結果都不是 native 證明。

## 身分與範圍

- 審核者：Anthropic Claude Code cloud session（`environment_kind=anthropic_cloud`，session `session_014ssXXWA8Muu1wDgc3uyMPS`）；session 回報 `session_context.model` 與 `last_served_model` 均為 `claude-opus-5-5`。非 Remote Control、非本機推論。
- host：container `vm`（uid 0）；cwd `/home/user/jcv-podcast`。
- source：`git fetch origin p3/b3-r2-completion-20261022` → `FETCH_HEAD=0836a17a5b20cb32dbcb2854761250a9cbadf4e8`，本地 HEAD 同此 commit；差分 `cc910b8..0836a17`（6 檔，+521/−29）。
- 已讀：`R2-protocol-v1.md`、`pi-design-v1.md`、`REVIEW-STATUS.md`；`native_capture.py`、`native_systemd.py`、`native_transaction.py`、`native_adapter.py`、`native_entry.py`（loader 段）、`test_native_owner_observer.py`、`test_native_capture.py`、`test_native_typed_restore_canonical.py`、`test_native_restore_canonical.py`（fixture 段）；`construction-cloud-2026-10-21/resume/owner-restore-decision.json`。
- 未讀／不可得：SOURCE.json／source/28 的已批准 baseline 原件 bytes、root 私有 UUID native 收據、Pi packet 外檔案。凡依賴這些者在下文標「須 native／原件核」。
- 不改 production code 或原 tests；只新增本檔與 `claude-R2-protocol-v2.md`。

## 我在 cloud 實跑（只作 source 事實，不作 native 證明）

均以 `python3 -I -B <絕對路徑>`，cwd=/tmp：

| suite | 0836a17 | cc910b8（對照，scratch worktree） |
|---|---|---|
| test_native_capture.py | `native_capture.py:22` `ModuleNotFoundError: No module named 'native_systemd'`，0 測試 | 26 跑，1F/2E（cloud 的 Git 環境／hook fixture 差異，與 O1 無關） |
| test_native_typed_restore_canonical.py | 同上 import 錯誤 | 7F：`Private canonical fixture requires a real nonzero owner` |
| test_native_restore_canonical.py | 同上 import 錯誤 | 22F（同類 owner fixture 缺席） |
| test_native_owner_observer.py | 5 OK（`SYNTHETIC_BUS_ONLY`） | n/a |
| test_native_systemd.py | 33 OK | — |

主責回報的 import 失敗獨立重現。synthetic5／舊 systemd33 通過不代表 consumer26、typed7、canonical22 已跑。

## 發現（嚴重度序）

### R1 Critical — consumer 走 ambient import，繞過 pin loader，且精確入口必失敗

- 接點：`native_capture.py:22` `from native_systemd import observe_owner_units`；呼叫點 `native_capture.py:548`。
- 因果：`native_entry.py:182-189` 以 `_VERIFIED_BUNDLE` 逐一 exec 已驗 bytes 成 `_jcv_verified_*` 模組；`native_adapter._contracts()`（`native_adapter.py:376-379`）把已驗 `native_systemd` 交給 `contracts.native_systemd`。`-I` 不把 script 目錄放進 `sys.path`，所以：
  - 反例（現況）：測試入口與 root entry 皆 `ModuleNotFoundError`。
  - 反例（若有人把目錄塞進 sys.path「修」它）：會載入未經 pin 的磁碟 `native_systemd.py`，該模組沒有 `_VERIFIED_BUNDLE`，root 下 `_source_bytes()`（`native_systemd.py:1137-1146`）→ `CHILD_FAILURE`；更糟的是 authority 改由 ambient 檔案決定。
- 最小修正：刪 import；`_units` 呼叫 `self.contracts.native_systemd.observe_owner_units(...)`，缺席即 `SYSTEMD_READ_GAP`／refusal（依 R9）。test_native_capture 的 `contracts` 也須注入同一 pinned 模組，不得 monkeypatch `_units` 了事。
- 正例：entry 載入順序 native_systemd 先於 native_capture（`native_entry.py:182`），`contracts.native_systemd` 在 `_RealReader` 建構時已存在。

### R2 Critical — ControlGroup 讀錯介面，native 上每個 loaded unit 都拒絕

- 接點：`native_systemd.py:1973` `"ControlGroup": ("org.freedesktop.systemd1.Unit","s")`，迴圈 `:2033-2034`。
- 因果：systemd 的 `ControlGroup` 屬 cgroup-context 型別介面（`org.freedesktop.systemd1.Service`、Slice/Scope/Socket…），不在 `org.freedesktop.systemd1.Unit`（主責原件亦如此回報）。Properties.Get 回 `UnknownProperty` → `get_property` `rc<0` → `SYSTEMD_BUS_UNAVAILABLE`（`:2130`）。FakeBus `get_property` 不看 interface（`test_native_owner_observer.py:25-35`），故 synthetic 測不出。
- 最小修正：service 讀 `org.freedesktop.systemd1.Service` 的 `ControlGroup`；timer 不讀、固定 canonical `""`（原 `_project_unit_properties` 的 timer inapplicable，`native_capture.py:228-231`）。

### R3 Critical — ListUnitFiles discovery 失效

- 接點：`native_systemd.py:2008-2012`；`list_unit_files` `:2105-2108`。
- 因果：`ListUnitFiles` 回 `a(ss)` 的第一欄是**unit file 完整路徑**（如 `/home/u/.config/systemd/user/jcv-podcast-x.timer`），不是 unit 名稱，`name.startswith("jcv-podcast")` 永遠為假，unit-file discovery 全滅。舊路徑 `systemctl list-unit-files` 印的是名稱。
- 反例：一個未 load、只有檔案的 `jcv-podcast-stray.timer` 舊實作會被 show 出來，新實作完全看不到 → Capture 漏列，違反 R2-protocol-v1「discovery 含 unit-file names」。FakeBus 回名稱（`test_native_owner_observer.py:17-18`）掩蓋。
- 最小修正：以 `os.path.basename` 取名並要求路徑為絕對、正規化、位於已知 unit search path；同名多路徑（user/runtime/transient）全部保留供審計，不得以名稱去重遮蔽 shadowing。

### R4 Critical — NoSuchUnit canonical 形狀與 `_MISSING_TIMER`／baseline 不一致

- 接點：`native_systemd.py:2018` 產 `{"LoadState":"not-found", 其餘 ""}`；對照 `_MISSING_TIMER`（`native_systemd.py:1359`：`not-found, inactive, dead, …, Result=success`）。
- 真 consumer：`native_transaction._unit_spec` `:1689` 要求 deadline 原狀 `== helper._MISSING_TIMER`（否則 `UNIT_LOAD_BEFORE_INVALID`）；`_restore_spec` retire `:2675-2676` 要求 baseline 為 `_MISSING_TIMER`；typed fixture `test_native_typed_restore_canonical.py:292`。
- 反例：新 observer 擷取 deadline 缺席 → apply 第一個 unit step 拒絕；或與用舊 `systemctl show`（會 load stub、印 `ActiveState=inactive` 等）拍下的 immutable baseline 比對失敗。
- 修正規則：不可為通關改 `_MISSING_TIMER` 或 normalize baseline。`NoSuchUnit` 投影必須逐 byte 等於**已批准原件中的 missing 形狀**；若原 SOURCE28／baseline 的 missing 形狀和 typed 讀法無法同義，依 R2-protocol-v1「原批准 baseline 形狀不符即拒絕」保存確切缺口。須原件核：service 的 missing 形狀（`MainPID` 為 `"0"` 或 `""`）。

### R5 Important — timer Result 未讀

- 接點：`native_systemd.py:2029-2031` timer 只加 `LastTriggerUSec`、`NextElapseUSecRealtime`；`row` 初值 `""`（`:2032`）。
- 因果：`org.freedesktop.systemd1.Timer` 有 `Result`；baseline／fixture timer 列為 `success`（`test_native_typed_restore_canonical.py:298-301`），`project_timer_activation` 要求 `Result` 不變（`native_systemd.py:148-151`）。新 observer 給 `""` → 與 baseline 及 helper `_show` 的觀察不等。
- 修正：timer 加 `Result=("org.freedesktop.systemd1.Timer","s")`。

### R6 Critical — timestamp canonical 與 baseline／helper 不同表示

- 接點：`native_systemd.py:2041` `"" if t==0 else str(value)`。
- 因果：舊 `systemctl show` 對 `LastTriggerUSec`／`NextElapseUSecRealtime` 印**格式化時間字串**（fixture `'Wed 2026-10-21 00:00:00 UTC'`），0／USEC_INFINITY 印 `n/a` 或空（helper 容忍 `"", "n/a"`：`native_systemd.py:162-174, 481, 493`）。新 observer 對非零給十進位 µs、對 `UINT64_MAX` 給 `"18446744073709551615"`。
- 真 consumer 斷點：`project_timer_activation` 以 `before`（observer）比 `observed`（helper `_show`）的 `LastTriggerUSec` 相等（`native_systemd.py:148-151`）→ 任何曾觸發過的 timer 一 Start/Stop 就 `SYSTEMD_STATE_MISMATCH`；`derive_restore_target` `native_transaction.py:2763-2767` 亦直接比較／拷貝這兩欄。
- 修正規則：同一 Capture 內所有 reader（observer 與 helper）必須產**同一** canonical；0 與 `UINT64_MAX` 都映射為原件 canonical 的「無值」字串（主責指示為空字串；若原件 baseline 是 `n/a`，以原件為準並拒絕，不自動改寫）；非零值的表示必須與 immutable baseline 原件一致。若原件為 locale/TZ 依賴的格式化字串，typed `t` 不能無損還原成同字串（TZ 來源不在 Capture 內），此時須保存為確切 native/schema 缺口，不得 normalize。須原件核。

### R7 Important — 剩餘 name-show 路徑（helper 端）未換，與 O1 形成雙表示

確切接點：

| helper | 定義 | 呼叫者 | 影響 |
|---|---|---|---|
| `_show` | `native_systemd.py:947` | `_child` `:1124`（Start/Stop job）；`_manager_child` `:1253`（reload）、`:1258`（unit-file change） | 名稱 show = 依 path GetAll，未載入會 load；表示與 observer 不同（R4/R5/R6） |
| `_environment` | `:980` | `_manager_child` `:1253`（reload） | `shlex.split` 字串 pins，與 observer `as` 型別不同源 |
| `_unit_load_show` | `:1548` | `_unit_load_child` `:1646`；`_reference_acquire` `:1769`（Ref 前）、`:1774`（Ref 後兩讀） | Ref 前對缺席 unit 的 name show **先 load**，違反 v1 第 2 項「RefUnit 自行 load+hold，不先 LoadUnit」 |

最小修正：把 `get_unit`／`get_property`／`manager_owner` 與單一 typed row 函式放在既有 `_SDBus` 基類（`native_systemd.py:635`），各 child 在**自己既有的同一 connection** 上讀，不另開連線、不新增 wrapper/session；`_reference_acquire` 的 Ref 前讀改 GetUnit（NoSuchUnit 允許、對應 missing 形狀），Ref 後兩讀改 typed（持有 own ref 後無 GC race）。`_reference_payload` 目前要求 `before.LoadState=='loaded'`（`:1723`），新 unit leg 需依 v2 動作表開一個封閉分支，而非放寬。

### R8 Important — object-path Get 的 GC race 可能造成載入

- 接點：`native_systemd.py:2015-2050`。
- 因果（須 native 核）：systemd 以 unit object path 處理 Properties.Get 時經 `manager_load_unit_from_dbus_path()` 依名稱 `manager_load_unit()`。若 unit 在 GetUnit 後、Get 前被 GC（未被引用的 inactive unit），Get 會重新載入它——observer 產生載入副作用，且兩次 sample 相同時無從看出。
- 最小修正：觀察期間在同一 connection `Subscribe` 並 match `UnitNew`／`UnitRemoved`；任何 observed 名稱出現這兩個 signal → `SYSTEMD_OBSERVER_RACE` 拒絕。仍屬能力界線：只證明「此次觀察未見 load/GC signal」，與 v1 的 foreign-ref ABA 界線同級，不得寫成「從未載入」。被本 transaction 持 ref 的 unit 沒有這個 race。

### R9 Important — 錯誤語意由 gap 變 refusal

- 接點：`native_capture.py:548-551` 把任何 `native_systemd.Refused` 轉為同名 `contracts.Refused`；`:639-641` 只把 `SYSTEMD_READ_GAP` 轉 gap。
- 因果：舊 `_systemctl` 失敗 → `SYSTEMD_READ_GAP` → gap `SYSTEMD_UNAVAILABLE`；新路徑 `SYSTEMD_BUS_UNAVAILABLE`／`SYSTEMD_LIBRARY_UNAVAILABLE`／`CHILD_*` 直接 refusal。這改了 Capture 的 gap/refusal 契約。
- 修正：bus/library unavailable 與 child timeout 映射回 `SYSTEMD_READ_GAP`（維持原契約）；型別錯誤、owner 變更、protocol 錯誤保持 refusal。

### R10 Important — 兩次完整 sample 未綁 manager epoch

- 接點：observer 單次內比 `GetNameOwner`（`native_systemd.py:1990, 2054`），但 `native_capture._units` 丟棄 `witness["owner"]`；`first_stable==second_stable`（`native_capture.py:704`）只比 props。
- 反例：兩次 sample 之間 user manager 重啟（unique name 從 `:1.9` 變 `:1.42`），所有屬性剛好相同 → 被接受為穩定 Capture。
- 修正：`_units` 回傳 owner unique name 並納入 sample tuple 比較（不進 Capture schema）；不等 → `CAPTURE_RACE`。

### R11 Minor — 封包／權限／cleanup

- 已核成立：root 檢查（`:2177`）；`_validate` 嚴格驗 owner/home（`"observer.timer"` 符合 `_UNIT`，`:97`，非錯誤）；memfd 寫入、四種 seal 並回讀（`:2187-2196`）；demote `setgroups([])→setgid→setuid→chdir(home)`；env 封閉；child 端 `_main` 以 `/proc/self/fd/N` 回讀 sha（`:2228-2240`）並驗 uid/gid/groups/env（`:2166-2167`）；`sd_bus_open_user` 依 `DBUS_SESSION_BUS_ADDRESS=/run/user/<uid>/bus`，不碰 root bus；parent 核 pid/startTicks/sourceSha/uid/gid/groups（`:2210-2211`）；timeout `killpg`、finally 關 memfd。
- 缺：`communicate()` 先無界讀完 stdout 才比 `_MAX_MANAGER_INPUT`（`:2203-2205`）；parent 不驗 proof 的 `schema/calls/discovered/owner` 形狀（交給 consumer，但 consumer 也不看 owner）；建議 `GetConnectionUnixUser(org.freedesktop.systemd1)==owner.uid` 綁 manager 身分（同 uid 的冒名者在 manager 不在時可搶名）。非阻擋，與 R10 同修。

### R12 — MainPID／InvocationID／Environment／inactive Result：成立部分

- `MainPID` 由 `org.freedesktop.systemd1.Service` 以 `u` 讀（`:2027`），`str(int)`；0 → `"0"`，與 fixture service `'0'` 一致。✔
- `InvocationID` `ay`，長度僅 0／16，→ `""`／32 hex（`:2046-2049`）。✔（須 native 核：null id 是否以空陣列送出）
- service `Result` 由 Service 介面讀，不因 inactive 清空。✔
- `Environment` 由 Service 介面 `as` 讀，consumer 逐項 `KEY=` 比對、要求 sha64 且唯一（`native_capture.py:563-567`）。✔ timer 回 `[]`，與舊 timer show 空值等價。
- `configured` 含 `jcv-podcast@.service` template：GetUnit 必 NoSuchUnit → 走 R4 missing 形狀；舊 `systemctl show` 對 template 的輸出形狀須原件核。

### R13 Critical — immutable baseline 含「讀取誘發載入」的列，非載入 reader 無法同義重現

- 接點：舊 reader `native_capture.py`（cc910b8）`_units` 以 `systemctl show <name>` 讀每個 configured 名稱；新 reader `native_systemd.py:2015-2018` 對未在記憶體的名稱回 NoSuchUnit 形狀。
- 因果：`systemctl show` 依 unit object path GetAll，manager 會先 load 該名稱。因此原 baseline 中下列列的 `loaded` 形狀可能是**讀取本身造成**，不是 manager 的自然狀態：
  1. 沒有被 timer `Triggers=` 引用的 template instance，例如 deadline timer 缺席時的 `jcv-podcast@<deadline>.service`（fixture `test_native_typed_restore_canonical.py:302` 對每個 lane service 都給 `loaded/inactive/dead/static`）；
  2. 有檔案但 disabled、inactive、無 `WantedBy` 依賴的 timer（fixture `:296-301` 偶數 index 才 enabled）；manager 可隨時 GC；
  3. `jcv-podcast@.service` template 名稱本身。
- 反例：新 observer 依 GC 時機讀到 `not-found` 或 `loaded`，兩次 sample 可能一致地都是 `not-found`，與 baseline 的 `loaded` 不等 → 每次 Capture 都 `APPROVED_BASELINE_DRIFT`（`native_adapter.py:349`），或 GC 時序不同造成 `CAPTURE_RACE`。
- 判斷（source 可判，不是含糊待 owner）：在「immutable baseline 不變、不 normalize、不 reapprove」下，嚴格非載入 reader **不能**對上述列產生與 baseline 相等的值；以未 load 的狀態合成 loaded 屬性就是捏造。最小具體作法：root 在私有 UUID native 上逐列核對 baseline；凡只能靠 load 重現的列，O1 reader 回確切 refusal `BASELINE_READER_INDUCED_LOAD:<unit>`，保存為缺口。是否以非載入 reader 重新擷取並重新批准 baseline，是此輪範圍外的 owner 動作，本審不代選。被 timer `Triggers=` 引用的 service instance、enabled timer（`timers.target` 的 `Wants=` 會保住它們）不在此列，可以直接讀。

## synthetic 測試與真 native 缺口

`test_native_owner_observer.py` 五例只對 `_canonical_observation` 與 FakeBus：

- FakeBus 不分 interface（遮 R2、R5）、ListUnitFiles 回名稱（遮 R3）、timestamp 全 0（未測 nonzero／UINT64_MAX，R6）、沒有 NoSuchUnit 形狀對 `_MISSING_TIMER` 的斷言（R4）。
- 「未呼叫 LoadUnit/RefUnit…」斷言是同義反覆：FakeBus 根本沒有這些方法；也無法表達 R8 的 path-Get 載入語意。
- 未覆蓋：`observe_owner_units` parent/child（memfd、demote、identity）、`_ObserverBus` ctypes 解碼、consumer `_units` 經 `contracts.native_systemd`、兩次 sample epoch。

必要新測試（不得做 token 斷言）：

| # | 層 | 正例 | 反例 |
|---|---|---|---|
| T1 | consumer | `_RealReader._units` 經注入的 pinned `contracts.native_systemd` | 移除 contracts.native_systemd → GAP；ambient import 存在即測試失敗 |
| T2 | observer | service ControlGroup 自 Service 介面；timer 不 Get | Unit 介面讀 ControlGroup → 拒絕 |
| T3 | observer | ListUnitFiles 路徑取 basename；shadow 多路徑保留 | 非絕對／非 search path → 拒絕 |
| T4 | observer | NoSuchUnit timer == `_MISSING_TIMER` | 任一欄不同 → 不得被 consumer 接受 |
| T5 | observer | timer Result 讀出；0 與 UINT64_MAX → canonical 無值；非零與原件同表示 | 錯 variant 型別 → 拒絕 |
| T6 | helper | `_child`/`_manager_child`/`_unit_load_child`/`_reference_acquire` 與 observer 同 row 函式、同 connection | Ref 前出現 name show／LoadUnit → 失敗 |
| T7 | race | 觀察中 UnitNew/UnitRemoved 於 observed 名稱 → `SYSTEMD_OBSERVER_RACE` | 無 signal 時接受，報告措辭不得寫「從未載入」 |
| T8 | sample | 兩次 owner 相同 → 接受 | owner 改變、props 相同 → `CAPTURE_RACE` |
| T9 | 錯誤語意 | bus unavailable → gap `SYSTEMD_UNAVAILABLE` | 型別錯 → refusal |

真 native（只能在 root 私有 UUID owner bus 做，cloud 不代）：MainPID `u`、InvocationID null 編碼、ControlGroup 介面、Timer Result、0／UINT64_MAX／非零 timestamp 對原件、object-path Get 在 GC 中的載入行為、ListUnitFiles 路徑、template GetUnit、兩次 full Capture/audit、原 canonical22／typed7／consumer26／prototype79／source36 與 pins 重跑。

## 不變條件核對

本 delta 未改 SOURCE.json／source/28、Capture schema、Permit、immutable baseline、原 FD custody、owner `B3-RESTORE-ACTIVATION-20261021` 裁示；pins 尚未重 pin（`REVIEW-STATUS.md`）。上述修正均可在既有邊界內完成，唯 R4/R6 若原件形狀無法由 typed 讀法同義重現，須保存缺口而非改 schema。

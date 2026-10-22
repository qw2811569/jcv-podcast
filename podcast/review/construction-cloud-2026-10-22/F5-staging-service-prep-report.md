# F5 staging deadline service prep：source／tests checkpoint

- 作者：Cloud implementer session（同一作者另領的 F5 窄包）。這份是 **source／tests checkpoint**，不是 native 正例，也沒有 operator-release、批准或部署的效力。
- 依據：Pi ACCEPT_DESIGN `8cc8d0b219cbf78cacfbc51c195379eaf62e286984610bc8913742290f3213f2`（`origin/p3/b3-r2-completion-20261022` @ `a30d3f5`，`podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/pi-staging-service-reference-design/review.md`）。SHA 已在本機重算。
- Base：`3daa37a`（tree `8ac5d4e…`）。branch：`claude/p3-r2-c1-absence-uz7ct5`。
- **沒做的事**：沒跑最終約 22 分鐘的 matrix（要等 F1 差分複審、F5 source 複審和 root 的凍結指令）；446 那份完整 matrix 和所有 RED 原樣保留。沒有 repin，沒動 NATIVE-INTEGRATION／NATIVE-SOURCE／bootstrap／CI membership／workflow。沒有安裝，沒碰 VM 或 CI 操作。沒新增 executable／driver／wrapper／factory／CLI action／flag。沒預裝 N。Capture、Permit、coverage、SOURCE28、原 approved baseline、FD/inode、activation 都沒改。

> **第二 checkpoint 說明**：§1 的表格與 diff 是第一 checkpoint `5e0b93f` 的值。之後依 root 採用的 C1–C4 與 F6 修訂，完整說明與 current bytes 見 §7。§2 已同步改成現況，不保留過時的 idle 描述。

## 1. 變更範圍與 exact bytes（第一 checkpoint `5e0b93f`）

| 檔案 | before（3daa37a） | after |
|---|---|---|
| `native_systemd.py` | `b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5` | `168da4e6af40d820c6ad1cb8c37ac21fa3f9c63d59a0953f8197f220a5ac481e` |
| `native_trust.py` | `262ca60cd7c28ebd8dafa8e86575d84fa7a870d02e12987c4e11b7ea39a557ef` | `272a6975004a23cf328ecf83fc1ec4f0131770b0293d3281be6081797932c729` |
| `test_native_unit_reference.py` | `cb047346c59e56945cbc9f31d27a87154ae83ad4802348667ad2b2d949fe9851` | `842943debd118a2e76c26a628541a059dfea0261c0d8f6c9ddba517c92494fd9` |
| `test_native_trust.py` | `3868319fab3840ca8a960c48df8582f9c2227a9fd8ee071a24eb04e38b8b3178` | `f17e1d20c3e19aa0d1198ba3e428fe52cc89074f1181e70ca9bd862d7cf7ea87` |

以下四檔的 bytes 沒變：`native_entry.py` `001ab927…`、`native_adapter.py` `ce844b95…`、`native_capture.py` `5a18ef90…`、`native_transaction.py` `9c4e919e…`。

- Exact diff：`raw/f5-staging-service-prep/f5-exact-diff.patch`，SHA256 `6a5738fe3eb19e913a2738ee40129e86a1501d792824572b4a0ba24d0a4f5e46`，共 1885 行。
- 規模：4 files，+1808／−2。
- `native_systemd.py` 只有新增，沒有刪改任何既有行；`_main` 的 reference 分支前插入一段 discriminator。
- `native_trust.py` 只動 `_validate_ref`（另加常數 `PREP_DIR`）。
- 舊 timer 契約逐字不變：`_reference_payload`、`_REFERENCE_UNITS`、`_REFERENCE_PRIVATE`、`_MISSING_TIMER`、`_unit_load_policy`、`_reference_acquire/verify/release/child`、`UnitReference`、`run_unit_reference`。

## 2. 實作對照設計

### API（只有這三個，沒有其他 override）

- `prepare_staging_deadline_fixture(capture_policy) -> StagingDeadlineFixture`
- `fixture.check()`
- `fixture.close()`

`inspect.signature` 已證明這三個入口除 `capture_policy` 外都沒有參數。`StagingDeadlineFixture()` 不能直接建構，`copy`／`deepcopy`／`pickle` 都會拒絕。deadline 只在 prepare 時凍結一次：`time.monotonic()+3600`，之後不續期、不重開。

### Receiver 與 closure（`_prep_context`）

1. 要求 uid/euid 都是 0。
2. 檢查注入的 `_PINNED_NATIVE_MODULES` 是否齊全：要有 `native_systemd`、`native_trust`、`native_adapter`，而且 `native_systemd.__dict__ is globals()`；同時要有 `_BOOTSTRAP_RECHECK`、`_BOOTSTRAP_PROVENANCE` 和 `_VERIFIED_BUNDLE`。缺任何一個，或是 source-tree fallback，都回 `PREP_NOT_VERIFIED`。
3. 呼叫 `_BOOTSTRAP_RECHECK()`。
4. `type(capture_policy) is modules['native_trust']._CapturePolicy`，而且 `_private` 必須是確切四鍵並指向 `HOST_CONFIG_PATH`。plain dict、其他 module 的同名型別、`_Custodied` 都回 `PREP_RECEIVER_REQUIRED`。
5. `trust.recheck_capture_policy`：raw policy 若漂移，回 trust 原碼 `HOST_CONFIG_DRIFT`。
6. 身分要同時符合 policy 與 fresh metadata。
   - policy 必須是固定三元組 `{jcv-staging, jcv-code-dev-20261005, 3948745368206475401}`。
   - fresh metadata 走 `http.client` 直連 `169.254.169.254`：沒有 proxy、沒有 redirect，要求 `Metadata-Flavor: Google` 回應 header 和 200，每項讀取 ≤4096 bytes。
   - 不符回 `PREP_IDENTITY`，取 metadata 失敗回 `PREP_METADATA`。

### 第一個 Ref 前的 before（`_prep_host`）

**Owner**

- passwd、home、uid/gid 都要與 policy 一致。
- `unitInstallDir == home/.config/systemd/user`，而且必須列在 `unitDirs` 內。

**持有的 custody FD**

- 以 no-follow 方式，`O_RDONLY` 持有 template、pin、config、`repo/deploy/vm-runtime-manifest.json`，以及它們各自的 parent directory。
- 持有期每次檢查都比對：同一 FD 的 signature 和 bytes；fresh pathname 解析到同一 file／parent inode。
- `(dev,ino,mode,uid,gid)` 也要不變。目錄刻意不比 mtime，因為原 B3 合法寫入／移除 N 後，restore 回來時 mtime 已不同。

**封閉 parser（`_prep_expected`）**

- template 只允許 `[Unit] Description` 和既有 reload policy 的 Service key 子集，且必須 `Type=oneshot`。
- 會拒絕：`[Install]`、`EnvironmentFile`、`%` specifier、空值 reset、重複 key（override）、引號、多重賦值、續行、dependency。
- pin 檔必須恰好是 `[Service]` 兩行，manifest 在前、config 在後，值等於持有 FD 讀到的實際 manifest／config SHA256。
- 產出 `expected`：12 欄的 Service 投影（`MainPID "0"`、`UnitFileState static`、`FragmentPath`＝template、`DropInPaths`＝pinFile、timer 欄位空）。Environment 為 template 項目加上兩個 pin，兩 pin 排在最後且各唯一。這是純期待值，從不拿來當 observed。

**TemplateDropIns inventory（`_prep_inventory`／`_prep_inventory_policy`）**

- 盤點範圍是每一層 unitDir，包含不存在的層（記成 `ABSENT`）。
- 盤點的名稱：
  - instance 與 template 的 fragment；
  - 所有 drop-in 目錄名稱及其完整內容，包括 instance `.d`、`@.service.d`、`service.d`，以及每一個 dash 截斷前綴（`_prep_dropin_names`）；
  - N 與 `N.d`；
  - 所有 `.wants`／`.requires`／`.upholds` 裡指向 service、template 或 N 的 link。
- 只接受兩樣東西：install dir 的 template，以及批准的 pinFile。shadow、額外 drop-in、instance override、N 的 file／drop-in／link，或是某層 unitDir 本身是 symlink，一律回 `PREP_FILES_UNSUPPORTED`。

**Idle（`_prep_idle`，F6 後的現況）**

- 走 candidate 同一個 pinned receiver：`modules['native_capture']._RealReader(...)._audit({})`，也就是原 collector 的 `proc_audit`、`kernel_lock_audit`、`cgroup_audit`，經 F6 修好的串流 `/proc` 路徑。
- 只要觀察到 writer、lane 或 `jcv-podcast` 程序，或有已填入的 `jcv-podcast` cgroup，或 producer flock（用原 kernel-lock rows 比對 inode），或 marker 存在任何 entry，就是 `PREP_BUSY`。audit gap（例如 `FD_RACE`）照原碼拒絕。
- 不排除任何 PID、FD、self 或 lease。第一 checkpoint 自寫的較鬆 cgroup scanner 已刪除。

**Manager 缺席（child 在 Ref 前，`_prep_absent`）**

- 同一 owner connection 上做兩輪：完整 ListJobs 必須是空的（`_prep_zero_jobs`，任何 unit 有 job 都拒絕，不只看 target），再對 service 和 N 各做非載入的 GetUnit，結果都必須是 exact NoSuchUnit。
- 結果型別是 `managerAbsent`。沒有讀不存在物件的 Properties、沒用 `_MISSING_TIMER`、沒動 canonical 12 props。
- 在 Ref 之前已安裝的 subscription：JobNew／JobRemoved、Reloading／UnitFilesChanged、UnitRemoved、service 物件的 UnitNew／UnitRemoved／PropertiesChanged，以及 manager Subscribe。

### 單次 Ref 與 READY（`_prep_child_protocol`）

1. parent 收到 BEFORE 後依序做：
   - 驗 binding（child pid、startTicks、sha、prepId、uid/gid、空 groups、epoch、sender、bus FD）；
   - 寫入 durable `INTENT`；
   - 完整 recheck：bootstrap、exact policy、fresh metadata、FD 與 inventory、idle、deadline；
   - 寫入 durable `REF_ATTEMPTED`；
   - 送出 `{'op':'ref','sequence':1}`。
2. child 在 Ref 前再做一次 deadline 檢查、一次雙 NoSuchUnit 與零 jobs，確認 epoch、sender 沒變、沒有任何事件，然後只呼叫一次 `RefUnit(jcv-podcast@friday-cards-deadline.service)`。
3. Ref 後在同一 connection 讀兩次 typed row 與完整 Environment `as`，兩次都要零 jobs，並與 expected 做封閉比對（多出、缺少、重複、錯值都拒絕）。Refs 必須恰好等於 `[sender]`，epoch 不變。到 READY 之前只允許 load signal；job 或 manager signal 都會拒絕。

### check／close

- `check()`：只讀。
  - parent 端：identity、deadline、bootstrap、持有期 policy、metadata、FD／inventory、idle。
  - child 端：`_prep_verify`，即零 jobs、epoch、sender、bus FD 的 dev/ino、typed row、Environment、Refs 恰為 `[sender]`。
  - 不 Ref、不 Unref、不續期。
- `close()`：固定 GC，只會有一次自己的 Unref。
  - parent 先完整 recheck，寫入 `CLOSE_INTENT`。
  - child 依序：loop verify → `_prep_release` 再 verify → drain → 重驗凍結的 deadline、epoch、Refs 與零 jobs → 清除早期的 UnitRemoved → 最後一次 deadline 檢查 → 單次 `UnrefUnit`。
  - GC 證明：只接受同 epoch sender、同 manager header path、exact service name 與 objectPath，且 cookie 大於 Unref reply cookie 的 UnitRemoved；之後兩次 NoSuchUnit 加零 jobs，epoch 不變。
  - 收到 RELEASED 後，parent 再驗 FS／inventory 與 bootstrap，然後才 reap（exit 必須是 0）。
- **失敗語意**：

| 情況 | 結果 |
|---|---|
| Unref 前的漂移（foreign ref、狀態、jobs、Environment、epoch、deadline） | child 回 ERROR，`unrefSent:false`，連線保持實際持有（沒有 finally close／kill）。parent 記 `HELD`／`HELD_REQUIRES_OWNER`，並放進 `_PREP_HELD`（同一程序內保留，避免 GC 斷線）。之後 check／close 一律回 `PREP_HELD`。 |
| Unref 已送出但結果不明 | `LOST`／`UNKNOWN_PARTIAL`，不再送 Unref，也不重 Ref。 |
| child 死亡 | `LOST`／`LOST`。 |

### Dispatch 隔離

- `_main` 的 `--sealed-reference-child` 分支：只有 `p.get("schema") == "friday-native-staging-service-prep-payload/v1"` 時才進 prep；沒有 discriminator 的 payload 走原 `_reference_payload`。原 validator 本來就拒絕任何多出來的 key，所以帶別的 schema 值的 payload 會回 `BAD_INPUT`。
- `run_unit_reference` 只呼叫原 validator，無法進入新 schema（測試已驗 service／timer 名稱都在 spawn 前被拒）。
- argv 白名單 tuple 沒變。`native_entry` 的 3-action parser、adapter、capture、trust、transaction 都不引用任何 prep 名稱（有 token 測試）。

### 持有期 policy（`_prep_policy_holding`，只用既有 trust code，沒新增 trust API）

- raw 與 witness 若都與上次接受的一致，就視為不變。
- 否則用 `trust._host_document` 重讀（它已驗證每個 Ref，包括候選與 prep 的 namespace），並要求：
  - `policySha256` 與 stable doc（不含 releaseRefs）完全一致；
  - 舊 releaseRefs 每項保留原值；
  - 至少新增一項；
  - 每個新 id 都通過 `SAFE_ID`、確切 `REF_KEYS`、`_validate_ref`（在 vault 內、不在 prep namespace），並且不在 candidates／prep 內；
  - `trust._read_regular(expected=ref)` 通過 root custody，bytes/sha 相符；
  - `_strict_json` 讀出 `schema friday-native-release/v1`、`id==rid`、`scope=="staging"`。
- 驗完再讀一次 `_host_document` 確認同 raw、同 witness、同 doc，才把結果寫入 `CHECK`／`CLOSE_INTENT` 紀錄的 `policyWitness.added`／`addedRefs`，並推進 seen。
- 其他任何 raw 漂移都回 `PREP_POLICY_DRIFT`，包括刪除、改綁、production scope、bytes 漂移，以及索引沒推進的純格式變更。
- **沒有需要另交的 trust 缺口**：上面每一項都用 trust 既有函式完成；唯一的 trust 改動是授權範圍內的 `_validate_ref`。

### Journal（`_PrepJournal`）

- 位置：`vaultRoot/staging-service-prep/`。要求 root 預先建立、mode 0700、與 vault 同一 filesystem，且與所有 product scope 不重疊（含 unitDirs、markerPath、aliases）。
- 每筆紀錄：
  - fresh 檢查 namespace dev/ino 沒有被 parent swap；
  - `O_RDWR|O_CREAT|O_EXCL|O_NOFOLLOW` 加 0600；檢查 mode、owner、nlink==1；
  - full write loop，file 與 directory 都 fsync；
  - 用同一 FD pread 讀回，再做一次獨立的 no-follow readback（dev/ino/nlink 相符）。
- 檔名 `prep-<32hex>.<seq>.<STAGE>.json`。schema `friday-native-staging-service-prep/v1`，鍵集固定（設計 §5 的 33 個欄位）。`formal:false`、`deployAllowed:false`。`sequence` 與 `priorRecordSha256` 串成 hash chain。
- `before`／`expected`／`observed` 分開存，validator 驗證 READY／CHECK 的 observed 與 expected 一致，INTENT／REF_ATTEMPTED／CLOSE_INTENT 的 observed 必須是 null。
- Stage：INTENT、REF_ATTEMPTED、READY、CHECK、CLOSE_INTENT、UNREF_SENT、RELEASED、HELD、LOST，另加 **REFUSED**（來自設計 §7 的狀態機：確定沒送 Ref 的 pre-Ref 拒絕）。這是相對工單九階段的唯一新增，請 root／Pi 複核。
- `native_trust._validate_ref`：vault 相對路徑的第一段若是 `staging-service-prep` 就回 `REF_PREP_NAMESPACE`（在讀檔之前）。只看第一段：同名前綴的兄弟目錄、巢狀同名目錄、`vault=None` 的呼叫都不受影響。

## 3. First side effect trace

原始檔：`raw/f5-staging-service-prep/first-side-effect-trace.log`，用 `trace.py` 產生；標為 SYNTHETIC custody host，bus 與 spawn 為 synthetic，其餘是真碼。

| 序號 | 事件 |
|---|---|
| 000–041 | 只有 `O_RDONLY` no-follow open：custody FD、inventory、journal namespace。 |
| 042 | spawn sealed child（同一份 `--sealed-reference-child` argv）。 |
| 043–047 | match 與 manager Subscribe（只監聽）。 |
| 048–051 | 雙輪 GetUnit：service 和 N 都是 NoSuchUnit。 |
| 052/057 | **第一個檔案寫入**：私有 `INTENT` 紀錄（O_EXCL 0600）。 |
| 059–092 | Ref 前的 parent 完整 recheck（只讀）。 |
| 093/098 | 私有 `REF_ATTEMPTED`。 |
| 100–103 | child 在 Ref 前再做一次雙 NoSuchUnit。 |
| **104** | **第一個 manager mutation**：`RefUnit`，全程只有這一次。 |
| 105–106 | 兩次 typed read。 |
| 之後 | READY → CHECK → CLOSE_INTENT → **單次 `UnrefUnit`** → UNREF_SENT → RELEASED。 |

彙總：`{"firstManagerMutationIndex":104,"firstFileWriteIndex":57,"journalBeforeRef":["INTENT","REF_ATTEMPTED"],"refCount":1,"unrefCount":1}`。

整條路徑沒有 LoadUnit、Start、Stop、Enable、Reload、ExecStart，也沒有寫入任何 product 或 unit 檔。

## 4. 增量測試（nonzero owner p3owner 1001/1002、`--clear-groups`、`env -i`、`python3 -I -B`）

| 測試 | exit | 結果 | log |
|---|---|---|---|
| `test_native_unit_reference.py`（全檔） | 1 | 46 ran：44 OK，2 FAIL，0 skip | `raw/f5-staging-service-prep/test_native_unit_reference.log` |
| └ `PureTests` | — | 17 OK（原樣） | |
| └ `StagingServicePrepPureTests` | — | 16 OK | |
| └ `StagingServicePrepCustodyTests` | — | 11 OK | |
| └ `NativePrivateTests` | — | FAIL `1001 != 0`。既有的容器環境失敗，與 446 matrix 一致（容器沒有 root／user manager）。 | |
| └ `StagingServicePrepNativeTests` | — | FAIL `1001 != 0 : staging root only, via the installed bootstrap`。設計上就是 fail closed：只在 jcv-staging 上由 root 透過 installed `verified_modules()` 執行，不從 source tree 跑 prep。 | |
| `test_native_trust.py` | 0 | 43 OK（原 42 個加新增方法；另擴充 candidate namespace 測試），0 skip | `test_native_trust.log` |
| `test_native_systemd.py` | 0 | 33 OK | `test_native_systemd.log` |
| `test_native_ci.py` | 0 | 112 OK。新類別尚未列入 MEMBERS，由 root 處理。 | `test_native_ci.log` |
| `test_native_owner_observer.py` | 0 | 21 OK | `test_native_owner_observer.log` |
| `test_native_adapter.py` | 0 | 32 OK | `test_native_adapter.log` |
| `test_native_capture.py` | 0 | 47 OK | `test_native_capture.log` |

沒跑：`test_native_transaction.py` 與其餘 matrix 成員（屬最終凍結 matrix），以及 `run-checks.py`／npm suites。

### 新測試覆蓋（對照設計 §8）

**正例**
- 固定 absence。
- 批准的 template 與 drop-in。
- 一次 Ref 加兩次 typed read。
- 12 欄（MainPID=0、template FragmentPath）、完整 Environment、唯一 own Refs。
- 同一 deadline 下 check 不產生 mutation。
- close 單次 Unref 後的 GC 與雙 NoSuchUnit。
- journal 的 hash chain、0600、exact schema。

**Ref 前負例**（Ref=0；child 沒 spawn，或只做過讀取後已 reap；FD 數不洩漏）
- 身分：dev、另一台 staging、formal、metadata 失敗、policy 自稱 staging。
- 權限與 receiver：非 root、plain dict、同名異 module 型別、`_Custodied`、modules／provenance／bundle 缺失或 source-tree module。
- payload：raw policy 漂移、過期、NaN、bool deadline、超過 3600 s 窗口、任意 unit／template／pin／extra key。
- manager：service 已 loaded、N 在 manager 中、任何 job、manager uid 不符。
- 檔案：EnvironmentFile、pin 漂移、instance override、shadow template、dash／額外／`service.d` drop-in、N 的 file／drop-in／wants link、template 是 symlink 或 group-writable、unitDir 是 symlink。
- 其他：marker、journal 缺失／mode／owner、Ref 前 recheck 時身分或檔案漂移（INTENT→REFUSED）、BEFORE 與 ref 之間 unit 被載入、ref 命令錯誤、ref 命令逾時或過期。

**Ref 後負例**（HELD，沒有 Unref，連線仍在）
- Environment 缺 pin、pin 重複、多出項目、pin 錯值。
- MainPID 非 0、Invocation 非空、cgroup 非空、foreign ref。
- custody 層：prepare 記錄 `INTENT, REF_ATTEMPTED, HELD`，fixture 放入 `_PREP_HELD`，之後 check／close 回 `PREP_HELD`。

**close／failure**
- foreign ref、任何 job、property／Environment／epoch 漂移：都是 Unref=0 並轉 HELD，連線保持。
- 最後一次 pre-Unref ListJobs 讀取時越過 deadline：`AUTHORITY_EXPIRED`，Unref=0。
- 只有 stale UnitRemoved、foreign sender 的 UnitRemoved、Unref 後 unit 仍在：都是 `REFERENCE_GC_UNOBSERVED`，只送一次 Unref；custody 層為 `UNREF_SENT→LOST/UNKNOWN_PARTIAL`，不重送。
- deadline 到期：check 與 close 都回 `AUTHORITY_EXPIRED`，沒有 CLOSE_INTENT。
- child 死亡：記 `LOST`。

**持有期 policy**
- 正例：append-only 的 staging release 索引推進，記錄 `added`。
- 拒絕：刪除、改綁、production scope、prep namespace（trust `REF_PREP_NAMESPACE`）、candidate namespace、bytes 漂移、stable policy 變更、索引沒推進的 raw 變化。

**Sink**
- 拒絕不合 schema 的紀錄，且不會產生檔案。
- 拒絕 O_EXCL 衝突、namespace parent swap、namespace 越出 vault。
- prep namespace 的 Ref 進入 `_read_ref` 時，在讀檔前就拒絕。

**隔離**
- `_main` dispatch 四種情況。
- `run_unit_reference` 無法進入 prep。
- 3-action CLI／adapter／capture／trust／transaction 都沒有 prep token。
- argv 白名單不變。

### Mutation 證據（`raw/f5-staging-service-prep/mutation.log`、`mutate.py`）

方法：在 scratch copy（`/tmp/p3-f5-mut`）上做單點突變，repo 本身不動。共 11 種突變，**全數被測試抓到**：

- `trust-no-prep-ns`：trust 測試在基線外多出 3 個 failure；custody 測試 1F+1E。
- `close-refusal-not-held`
- `jobs-target-only`
- `no-discriminator`
- `refs-own-once-only`：第一輪沒被抓到（check 路徑缺測試）。補上 `test_check_is_read_only_and_refuses_a_foreign_ref_or_drift` 後被抓到。
- `policy-raw-drift-ok`
- `gc-any-removed`
- `inventory-ignores-shadow`

說明：`test_native_trust.py` 在 scratch copy 裡的基線本來就有 20 個 error，原因是 copy 不在 git checkout 內。這與突變無關；在 repo 內同檔是 43 OK。

### 本輪自己抓到並修掉的缺陷

1. close 在 loop verify 階段就被拒時，child 沒有轉成 held，下一個 close 仍可能送出 Unref。已修：被拒的 close 一律轉 held。
2. synthetic harness 的 child 端 FD 計數與 spawn race（只屬 test 層），已修。

## 5. 精確缺項與交 root 的事項（沒有自行處理）

1. **CI membership**：`StagingServicePrepPureTests`、`StagingServicePrepCustodyTests` 由 root 加入 `test_native_ci` 的 MEMBERS。`StagingServicePrepNativeTests` 是 staging-only，不能列為 portable。
2. **Pins／NATIVE-SOURCE／bootstrap**：`native_systemd.py` 與 `native_trust.py` 的 bytes 已改。source 複審通過後由 root repin；在那之前，installed closure 就是舊 bytes，prep 不存在。
3. **Operator library 接線**：設計 §2 要求 root 既有 operator 必須有一個常駐的 Python context，持有 `StagingDeadlineFixture` 直到原 restore 驗完。本包沒有那份 operator source，接線要由 root 提供 exact 版本。holder 只活在呼叫程序裡：parent 一結束，child 會收到 EOF，連線斷開，引用可能隨之消失，這只能記為 LOST，不會被冒稱成仍持有。
4. **Native 未證**（staging 由 root 照原窗口執行）：
   - 真 installed template／drop-in／pin bytes 能否通過 v1 parser；
   - unitDirs 是否含 symlink 層（例如 `/lib`）——若有，會 genuine 回 `PREP_FILES_UNSUPPORTED`；
   - 真 manager 的 Environment `as` 順序（v1 假設 unique key 依解析順序附加）；
   - Ref 後 loaded／static／DropInPaths 的實讀值；
   - 真 GC 的 UnitRemoved cookie 順序；
   - holder 的 cgroup／FD 在原四次 audit 下的結果；
   - 持有期間原 B3 reload 是否保留 own Refs。
5. **已知語意邊界（照設計，不是缺陷）**：
   - 原 B3 交易期間 N 合法存在時，`check()` 會因 inventory／FS 不同而只讀拒絕；close 要等原 restore 把 N 移除、狀態回到 expected 才能通過。
   - prep 的 idle 只是 prep 自己的忠實觀察，不取代 collector 的四次 audit。
   - GC 等待窗口固定 30 s（child timeout）。
6. **Stage 的增補**：見 §2 Journal 的 `REFUSED`。

## 6. 下一步

等 F1 差分複審、這份 F5 source 複審和 root 凍結指令都到齊，才一次跑最終同 tree matrix。446 那份 matrix 與所有 RED 原件已保留，沒覆寫。

## 7. 第二 checkpoint：root 採用的 C1–C4 與 F6 對 prep 的修訂

**依據**：root 已完整讀過獨立 Claude `a871f76` 的 F5 設計審（ACCEPT_DESIGN），並採用 C1–C4。另依 F6 指示：F5 的 audit 必須走同一條 canonical 路徑、同一個 pinned receiver。

**Current bytes**：

| 檔案 | SHA256 |
|---|---|
| `native_systemd.py` | `dc470272f012447c3f54674ca565712adfbc684fb3399935d333b297c02a266e` |
| `native_trust.py` | `272a6975004a23cf328ecf83fc1ec4f0131770b0293d3281be6081797932c729`（不變） |
| `native_capture.py` | `f6916b61…`（F6） |
| `test_native_unit_reference.py` | `4cd0f77d593f1f1f0494ed347ff1f010a133b66b2b0e914f2ae3589f81f0c27c` |
| `test_native_trust.py` | `f17e1d20…`（不變） |

**Diff**：
- 以 3daa37a 為基準的完整 F5 diff：`raw/f5-staging-service-prep/f5-exact-diff.patch`，`dd65848f31dff7be9c40a61365f627c450c887afdbefca3fdce4fea427f56bb4`，1923 行。
- 只含 C1–C4 的增量：`f5-c1-c4-incremental-diff.patch`，`fbe81bece9f49e0ddfb68059fff6989e393de56807c2c9089a6f20e6d2a33bf6`，333 行。

**修訂內容**：

- **C1**：native selector 改用 `runpy.run_path(<固定 absolute、非 symlink 的 installed native_entry.py>)['verified_modules']()`，再用同一份 map 的 `_CapturePolicy` 呼叫 prep，不從 checkout 載入任何東西。
  - 互動 TTY、cwd、transcript 與 history 由 root 操作端處理，本包沒加任何 supervisor 或維生機制。
- **C2**：
  - **Durable 先於基準**：持有期 recheck 接受 append-only 索引推進時，先寫入 durable `INDEX_ADVANCE`（status `HELD`，`policyWitness.added` 必填，observed 為 null），然後才把新 raw、witness 設為下次比較基準；接著才寫 `CHECK` 或 `CLOSE_INTENT`。check 因此只會追加 `INDEX_ADVANCE`／`CHECK`，沒有 Ref、Unref、續期或產品寫入。
  - **新 release descriptor 規則**：必須有三欄的 `baselineRef`，通過 `_validate_ref`（prep namespace 回 `REF_PREP_NAMESPACE`），並且不在 candidates 或 prep 內，否則回 `PREP_POLICY_DRIFT`。
  - **不做的事**：不驗 plan、CI、reviews、時間窗口，也不產生 Permit。
  - acquisition 時的原始 raw 與 witness 永久保留在 `policyWitness.acquired`；candidate 的 `recheck_capture_policy` 仍然嚴格比對完整 raw。
- **C3**：屬 root 的 fixture 與 timer 準備，不需改 code；N 保持 absent。
- **C4**：
  - **Prepare 失敗**：Ref 命令送出之後，prepare 拋出的例外會附上同一個不透明的本機 handle（`exc.fixture`），只能在同一程序內使用，不能 JSON 重建；同時保留真實 stage（`HELD`／`LOST`），沒有 finally 關 bus 或 kill。
  - **期限**：到期後不會自動 Unref 或續期（已有測試）。
  - **Namespace**：`_validate_ref` 對全域拒絕 vault 第一段為 `staging-service-prep` 的路徑；prep 的私有 reader 是分開的。
- **F6 帶來的 idle 改動**：見 §2 Idle。custody 測試的 modules 加入真 `native_capture`；只把 PID 根目錄的列舉改成 SYNTHETIC（自己 PID 的 symlink），原 collector 的讀取都是真的。新增 busy 案例：自己持有的 O_RDWR repo FD、真的 producer flock。

**增量結果**：

| 測試 | 結果 |
|---|---|
| `StagingServicePrepPureTests` | 16 OK |
| `StagingServicePrepCustodyTests` | 11 OK |
| `test_native_unit_reference.py` 全檔 | 44 OK，2 FAIL（同 §4 說明：既有環境失敗與 staging-only fail closed），0 skip |
| trust | 43 OK |
| capture | 53 OK |
| systemd | 33 OK |
| ci | 112 OK |
| owner_observer | 21 OK |
| adapter | 32 OK |

Trace 重新產生，結果不變：`firstFileWriteIndex 57`（INTENT）、`firstManagerMutationIndex 104`（唯一一次 RefUnit）、Unref 1 次。

**Mutation**：共 18 種，全數被抓到。除第一輪的 11 種外，新增：`capture-reader-plain-path`、`capture-streaming-materialized`、`prep-idle-ignores-proc`、`prep-idle-ignores-flock`、`index-advance-not-durable`、`baseline-unchecked`、`no-held-handle`。

**仍交 root**：§5 各項，加上新的 capture count（53）與 repin 範圍（`native_capture.py`）。

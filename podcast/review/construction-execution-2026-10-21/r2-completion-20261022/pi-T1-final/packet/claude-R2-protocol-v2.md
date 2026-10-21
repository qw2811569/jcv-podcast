# R2 封閉協定 v2（最小、可派工）— Claude 跨 family 設計審

Base：`0836a17a5b20cb32dbcb2854761250a9cbadf4e8`（WIP；whole B3/R2 仍 REJECT；native pins 未重 pin）。本檔只補 Pi C1／I1 指出的「commit → fresh restore 的 reference 生命週期」與「root 固定動作表」，其餘沿用 `R2-protocol-v1.md`。不改 SOURCE.json／source/28、Capture schema、Permit、immutable baseline、原 FD custody、owner `B3-RESTORE-ACTIVATION-20261021`。不新增通用 runner/session/wrapper；唯讀 getter（GetUnit、typed Get、GetNameOwner、`check`）不遞迴 journal。

審核者／環境：Anthropic Claude Code cloud session `session_014ssXXWA8Muu1wDgc3uyMPS`（`anthropic_cloud`，model 回報 `claude-opus-5-5`），cwd `/home/user/jcv-podcast`。讀取範圍與 `claude-O1-review.md` 相同。本檔是設計，不是 native、CI、D1/D2/D3、Friday 合入或 staging/formal 的簽字。

## 0. 主責方案的審核結論

主責建議：**apply 每個 holder 在 COMMITTED 前各自受證 release；fresh restore 以獨立 restore Permit／checked lease，從 immutable committed history 派生新的 restore-owned holder（新 leg，不冒充前次 FD）；只有「前次 holder 已受證 release 且 transaction 完整 COMMITTED」才可新取得；原 FD 丟失／未知 disconnect／partial／open holder 絕不補取；同 process recovery 保留原 holder；新 unit 依本 transaction 的 creation/ref/activation 因果及 committed current state 列入；只釋本 leg 的 own ref。**

判斷：**成立，保持既有 restore authority**，附 4 項必要修正（A1–A4），沒有一項需要新的 authority 或 owner 選擇：

- 對 Permit：restore 已由 `NativeSession.restore` 以 `operation='restore'` 的 request 取得獨立 Permit（`native_adapter.py:369-374`），`_recover` 另取 restore Permit（`:327-342`）。新 leg 用的是這張 Permit，不借 apply Permit。✔
- 對 owner 裁示：裁示只核准「immutable baseline ＋ 已驗 owned activation undo history」推導 target（`native_transaction.derive_restore_target` `:2755-2775`）。restore-owned ref 是 manager 的 bus-track 引用，不是 unit 狀態，`Refs` 不在 Capture 的十二欄 `PROPS` 內（`native_systemd.py:19-21`），也不改 target 推導。✔
- 對原 FD custody：apply holder 在 COMMITTED 時已經以受證 Unref 結束，沒有「活 FD」可延續；新 leg 有自己的 child、socketpair、bus FD 與 witness，`_hold_reference` 已拒絕同一 unit 重複 holder（`native_transaction.py:1600`）。只要禁止從 lost／unknown 狀態進入新 leg，就沒有冒充。✔

必要修正：

- **A1（新 unit 的 release 位置）**：v1 第 3 項把新 unit 的 Unref 放在 restore-file CAS 之後立即執行，但 apply 的 `reload` 已讓 `timers.target` 在記憶體裡持有 `Wants=<deadline>.timer`（`REFERENCED_BY`）。restore 刪 install link 只改磁碟；在 `restore-reload` 之前 GC 不會發生 → 收不到 `UnitRemoved` → 必然 HELD。最小修正：**new-unit release 固定排在 `restore-reload` 之後**（見 §2 R 段）。歷史中沒有 reload outcome（apply 在 reload 前停住）時，記憶體裡沒有這條依賴，可以直接 release。須 native 核 GC 行為。
- **A2（restore-reload 的中間態）**：restore-file 之後、reload 之前，held unit 仍是 `loaded`、`FragmentPath` 指向已無檔案的路徑；reload 之後 held unit 變成 `not-found` stub、`FragmentPath=""`。`restore-reload` 的 typed prediction 必須涵蓋這個遷移（接點 `_reload_spec`／`_reload_projection` `native_transaction.py:1797-1900`、`native_systemd._reload_disk_properties`）。consumer 的 `_units` 要求 `"unit:"+FragmentPath in catalog`（`native_capture.py:558-560`），reader 必須以 `_row` 明示 named ABSENT，不能刪 cached path。
- **A3（root 列表）**：restore 動作目前只由 backend `undo_actions` 決定，root 的 `_finish_restore`→`_replay`（`native_adapter.py:226-255, 311-325`）只驗序號、binding 與 prediction，沒有驗「這是 root 預期的下一個 action／unit／cause」。必須新增 root 端純函式 `closed_restore_actions(plan, history)`（native_adapter 唯一允許的新接點），由 `_replay` 逐筆比對。
- **A4（`_reference_payload` 的封閉分支）**：`native_systemd._reference_payload`（`:1715-1733`）只接受 `LoadState=='loaded'` 且 `FragmentPath==home/.config/systemd/user/<unit>` 的 timer。apply 的 new-unit leg 在 file CAS 後 manager 仍是 not-found（v1 第 2 項），所以要加一個**只對 `INSTALL_UNITS` 中、baseline 為 missing 形狀的那一個 unit** 的分支，before 取 missing 形狀、Ref 後兩次 typed read 取 loaded 形狀；不是放寬為任意 before。

## 1. Holder 身分（窄 typed witness，不入 Capture）

每個 holder 的 acquire／check／release 收據都綁定以下欄位；任一欄不符 → `REFERENCE_ORIGINAL_FD_LOST` 或 `REFERENCE_IDENTITY` → HELD。lost 時不得重新 open、不得 Ref。

| 群組 | 欄位 | 現況 |
|---|---|---|
| leg | `leg ∈ {apply-guard, apply-unit, restore-guard, restore-unit}`、`transaction`、`sequence`、`intentSha256`、`permitKind ∈ {apply, recovery, restore}` | 缺 leg/permitKind |
| owner | `uid`、`gid`、`groups=[]`、owner name、home | 有（`UnitReference._binding` `native_systemd.py:1878-1881`） |
| child | `pid`、`startTicks`、cmdline、`sid==pid` | 有（`_identity` `:1853-1877`） |
| source | memfd `dev/ino/mode`、四種 seal、`sourceSha256` | 有 |
| control | parent socket `dev/ino`、child `/proc/pid/fd/N` `dev/ino`、`SO_PEERCRED` | 有 |
| bus | child sd-bus FD 號碼與 socket `dev/ino`（parent 經 `/proc/<pid>/fd/<busfd>` 核）、`unique sender`（`sd_bus_get_unique_name`） | **缺** |
| manager | `GetNameOwner(org.freedesktop.systemd1)` unique name（epoch）、`GetConnectionUnixUser==owner.uid` | **缺** |
| unit | `unit`、`objectPath`（GetUnit）、`before`（當前 sealed expected）、Ref 後兩次 typed read、`Refs` 觀察（`org.freedesktop.systemd1.Unit.Refs` `as`，只作當次觀察） | 只有 name-show 讀 |
| calls | acquire `[{RefUnit,unit}]`；release `[{UnrefUnit,unit}]`；`foreignJobs=[]` | 有 |
| cause | `causes=[{sequence,intentSha256}]`，由 root 表規定 | **缺** |

`check`：只做 descriptor／identity 核對、GetUnit 同 path、typed Get 等於當前 sealed expected、GetNameOwner 同 epoch、`Refs` 含 own sender；不呼叫 Ref/Unref，不寫 WAL。

release 的 before properties 取**當前 sealed expected**（不是 acquire 時的 properties），所以已驗的 Start/Stop/Reload 不會被蓋掉（接點 `_drop_reference` `native_transaction.py:1627-1634` 目前把 `ready` 當比較基準，須改）。

## 2. 固定動作表

每列都是單一副作用 primitive，走同一個既有流程：durable INTENT → full before `_Boundary` → 單一 mutation → typed pure prediction → full after `_Boundary` → durable outcome＋checkpoint。表中「參照」欄的 unit 集合全部由 root 從 plan／immutable history 推導，不採用 backend 當下的 discovery。

符號：`G = sorted(active timers in plan.before)`；`N = jcv-podcast-<DEADLINE>.timer`（`INSTALL_UNITS` 中唯一 baseline 為 missing 形狀者，`_unit_spec` `native_transaction.py:1686-1689`）；`U = INSTALL_UNITS`。

### Apply

| # | kind | 每筆參照 | 單一副作用 | before → after（manager 端） | cause |
|---|---|---|---|---|---|
| A-p1 | `guard-acquire` | — | producer flock acquire | — | plan |
| A-p2 | `guard-reference-acquire` ×\|G\| | 依 `G` 排序，每筆一個 unit | 一次 RefUnit（同 owner、新 child） | props 不變；`Refs` 加 own | A-p1 |
| A-p3 | `prepare-backup`、`marker-publish` | — | 既有 | — | 既有 |
| A-n | `closed_actions(plan)` 的 normal 段（`native_adapter.py:72-86`） | 既有 | 既有 | 既有 | 既有 |
| A-n.u | 其中每個 `unit` → `unit-file` | 一個 fragment | 一次 fragment CAS | 對 `N`：manager 仍 NoSuchUnit；`unitProperties[N]` 不變 | plan |
| A-n.r | 緊接 `N` 的 `unit-file` → `unit-reference-acquire` | `N` | 一次 RefUnit（自行 load＋hold；不先 LoadUnit、不 name-show、不第二次 Ref） | missing 形狀 → loaded/inactive/dead | A-n.u(N) |
| A-s1 | `commit-seal`、`marker-release` | — | 既有 | — | 既有 |
| A-s2 | `unit-reference-release` | `N`（若 A-n.r 已 DONE） | 一次 UnrefUnit | `N` 因 enabled＋active 仍 loaded；props 等於當前 sealed expected；`Refs` 去掉 own | A-n.r |
| A-s3 | `guard-reference-release` ×\|G\| | 依 `G` 排序 | 一次 UnrefUnit | props 等於當前 sealed expected（含 resume 後的新 InvocationID） | A-p2 對應筆 |
| A-s4 | `guard-close` | — | 只 close producer flock（不含任何 Unref） | — | A-p1 |

`COMMITTED` 只能由 A-s4 寫入，而且前提是 A-p2、A-n.r 的每筆都有對應且受證的 release outcome（A-s2/A-s3）。`validate_plan` 已強制 `deadline_enabled and deadline_active`（`native_adapter.py:96-97`），所以 A-s2 不會觸發 GC；這是協定前提，不是推論。

### 同 process recovery（apply 中途失敗）

`_recover`（`native_adapter.py:327-342`）→ `recover`（`native_transaction.py:2540-2548`）沿用**同一 backend 實例的原 holder**（`_unit_references[tx]`）。restore 表（下節）中屬 restore-guard／restore-unit 的 acquire 一律**跳過**，改用原 apply holder；release 步仍逐筆單獨執行，cause 指向原 apply acquire。任一原 holder `check` 失敗 → HELD，不改走 fresh 新取得。

### Fresh restore（`NativeSession.restore`，新 process）

進入條件（全部成立才可 R-p2/R-p3，否則 HELD，不送任何 Ref）：

1. `_verified_history(ref)["state"] == "COMMITTED"`（目前 `undo_actions` 也接受 `MUTATING/COMMITTING/NEW`，`native_transaction.py:3016`；**fresh** 新取得只限 COMMITTED。非 COMMITTED 的 fresh restore 若 history 中有 open holder，`_reference_open_history` 非空 → HELD）。
2. `_reference_open_history(ref)` 為空：A-p2、A-n.r 每筆都有 A-s2/A-s3 受證 release，原生 witness 存在且相符（`_load_native_witnesses` `:2031-2063`）。
3. 無 INTENT-only（ambiguous）列；無 restore kind 已開始（`:3017`）。

符號：`C = committed final expected`（`history["expected"]`）；`RG = sorted(active timers in C ∖ {N})`；`RN = {N}` 若 history 有 `N` 的 A-n.u＋A-n.r＋A-s2 且 `N` 在 `C` 中 loaded。RG ∩ RN = ∅。

| # | kind | 每筆參照 | 單一副作用 | before → after | cause（root 由 history 推導） |
|---|---|---|---|---|---|
| R-p1 | `guard-acquire`（restore lease `restore_lease` `:2931-2935`） | — | producer flock | — | restore Permit |
| R-p2 | `restore-guard-reference-acquire` ×\|RG\| | 依 `RG` 排序 | 一次 RefUnit | props 不變；`before` = 當前 sealed expected（=C 對應列） | 該 unit 的 A-p2＋A-s3（證明前次已釋） |
| R-p3 | `restore-unit-reference-acquire` | `N`（若 RN 非空） | 一次 RefUnit（unit 已 loaded，非 missing 分支） | props 不變 | A-n.u、A-n.r、A-s2，以及 activation Start（和 Stop，如果有） |
| R-n1 | `restore-timer quiesce` | 既有 | 既有 | — | 既有 causes |
| R-n2 | `restore-unit install-link` | 既有 | 既有 | — | 既有 |
| R-n3 | `restore-unit-file`（原 `fragment`／`retire` 的 file 部分） | 每個 key | 一次 file CAS 還原原 inode／ABSENT | `N`：仍 loaded、cached FragmentPath 指向 ABSENT（A2） | 該 key 的 apply 原件 |
| R-n4 | `restore-reload` | — | 一次 daemon-reload | `N`：loaded＋cached → not-found stub（仍 held） | 既有 |
| R-s1 | `restore-unit-reference-release` | `N` | 一次 UnrefUnit；Unref 前已在同 connection 安裝 `UnitRemoved` match（sender=manager epoch、path=objectPath、name=N） | 收到精確 `UnitRemoved`，再兩次 GetUnit `NoSuchUnit`；props = baseline missing 形狀 | R-p3（fresh）或 A-n.r（同 process） |
| R-n5 | `restore-timer resume` | 既有 | 既有 | — | 既有 |
| R-s2 | `restore-guard-reference-release` ×\|RG\| | 依 `RG` 排序 | 一次 UnrefUnit | GetUnit 同 path；props = 當前 sealed expected | R-p2（fresh）或 A-p2（同 process） |
| R-s3 | `guard-close` | — | 只 close flock | — | R-p1 |

R-s1 放在 R-n4 之後是 A1 的修正。若 history 沒有 `reload` outcome，表中沒有 R-n4，R-s1 直接接在 R-n3 之後。原 `_restore_native` 的 `_drop_reference`＋`run_unit_load("RetireUnit")` 整包（`native_transaction.py:2740-2745`）刪除；不再 Load/Ref/Unref。

### 分支

- **零 ref**：`G=∅` 時沒有 A-p2/A-s3；`RG=∅` 時沒有 R-p2/R-s2。root 表本身就是空的，不寫空 WAL。
- **new unit 未 activation**（只會出現在 apply 中途 HELD 的同 process recovery；COMMITTED 前提保證已 activation）：`_retire_activation` 依 `InvocationID==""` 回 None（`:2630`），R-s1 的 cause 只有 A-n.u＋A-n.r，不得自造 Start/Stop。
- **inactive unit 正常 GC**：只對 `N` 在 R-s1 預期 GC。對 RG 的 existing unit，release 後若 GetUnit 變 NoSuchUnit → 與預測不符 → after boundary 失敗 → HELD（只保存已證的 own Unref outcome）。不在 G/RG 內的 disabled-inactive unit 可能被 manager 自行 GC，與 O1 R13 同一個問題，在 Capture 層處理，不在 reference 表處理。
- **foreign ref 仍在**：R-s1 後在 timeout 內沒有 `UnitRemoved`，或 GetUnit 仍有 path → outcome 記為「own Unref 已受證、GC 未觀察」，restore 最終比對必然不等於 target → HELD。不重送 Unref，不釋放 foreign ref。

## 3. Root 獨立驗證（A3）

新增 `native_adapter.closed_restore_actions(plan, history, *, same_process)`：純函式，輸入只有已驗 plan 與 `_verified_history` 的 outcomes（kind、unit/lane/key、sequence、intentSha256），輸出 §2 的完整 action 序列（含每筆 `unit` 與 `causes`）。

- apply：`execute` 改用 `('guard-acquire', *G-acquires, 'prepare-backup', 'marker-publish', *normal-with-N-ref, 'commit-seal', 'marker-release', *N-release, *G-releases, 'guard-close')`，並要求 `backend.actions(plan)` 完全相等（現有 `native_adapter.py:346-348` 的模式）。
- `_replay` 每處理一筆 outcome，`read_intent` 後比對 `intent.kind／intent.action`（unit、lane、key、causes）等於 root 序列的下一筆；不等 → `CLOSED_ACTION_SEQUENCE_INVALID`。這一點同時涵蓋 insert／reorder／duplicate／換 unit／換 cause。
- backend 的 `_SPECIAL`、`_RESTORE_KINDS`、`intent`、`predict`、`_reference_open_history`、`undo_actions` 只增上述新 kind，不另設可由 release 選擇的 descriptor。

## 4. 切點矩陣（每筆 ref primitive 都要測）

對每個 A-p2、A-n.r、A-s2、A-s3、R-p2、R-p3、R-s1、R-s2：

| 切點 | 情境 | 期望 |
|---|---|---|
| missing witness | `native-witness-<seq>.json` 不存在 | `NATIVE_WITNESS_MISSING` → HELD；fresh restore 不新取得 |
| tampered | witness bytes 與 outcome proof 不等 | `NATIVE_WITNESS_MISMATCH` → HELD |
| duplicate | 同 unit 第二個 acquire、同 intent 兩個 outcome | `REFERENCE_REUSED`／`WAL_OUTCOME_INVALID` |
| reorder | 任兩筆 ref primitive 互換，或 R-s1 移到 R-n4 前 | root `CLOSED_ACTION_SEQUENCE_INVALID` |
| foreign unit | ref 指向表外 unit | root 拒絕；backend `_reference_payload` 拒絕 |
| foreign ref／job | `Refs` 見非 own sender（只作觀察）、foreignJobs 非空、R-s1 後未 GC | HELD；不釋 foreign |
| expiry | Permit 在 before boundary 後、mutation 前過期 | 不送副作用；INTENT-only → ambiguous HELD，不重送 |
| lost FD | holder child 死亡、control／bus socket inode 變、sender 或 manager epoch 變 | `REFERENCE_ORIGINAL_FD_LOST` → HELD；fresh restore 進入條件 2 不成立 |
| partial | Ref/Unref 已送、回覆或 receipt 遺失 | INTENT-only 或 outcome 無 witness → HELD；不重送、不補取 |
| after drift | after boundary 發現 foreign 變動 | 只保存該 primitive 已證的 own effect；`step` 目前不更新 checkpoint（`native_transaction.py:2498-2500`），fresh restore 由 `_verified_history` 拒絕 → HELD |
| durability | outcome durable、checkpoint 未寫 | `TRANSACTION_CHECKPOINT_INVALID` → HELD；不重送 |
| service Result／LastTrigger／InvocationID | release 前後這些欄變動 | 預測等於當前 sealed expected，否則 HELD |

另加完整正例：apply → COMMITTED（每 holder 已釋）→ 新 process `host_session(..., 'restore')` → R 表全跑 → `RESTORED`；比對原 inode／ABSENT、owner-derived activation target（`derive_restore_target`）、`N` 回 baseline missing 形狀、zero-I/O replay，以及 root 拒絕插入／重排／重複／換 unit／換 cause。原注入點（new unit file CAS 後 foreign runtime write）：A-n.u outcome durable、`rootReplayedHeldPrefix==true`、之後 LoadUnit/RefUnit/UnrefUnit 呼叫數皆 0、foreign bytes/inode exact。

## 5. 能力界線（保留，不擴大宣稱）

- `Refs` 觀察、typed reads、原 sender／bus FD／manager epoch、`UnitRemoved`、兩次 NoSuchUnit，只證明那些時點的觀察和受證的 own 動作。**foreign ref 短暫加入又撤離、而且沒有可監聽 signal 的 ABA，不能被排除**；不得把「未見 signal」寫成「沒有發生」。
- restore-owned ref 是新 leg：它證明「restore 期間由本 leg 持有」，不證明 apply 結束到 restore 開始之間 unit 沒有被 foreign 引用或重新載入；這段由 R-p2/R-p3 的 before boundary（當前 sealed expected 等於 committed C）收斂，差異 → HELD。
- 與 O1 R8 同級：沒有 ref 保護的 object-path Get 可能在 GC race 中造成載入，只能偵測，不能保證。

## 6. 派工順序（一個實作包＋一次定點修正）

1. native_systemd：`_SDBus` 上的 typed getter（同 connection），`_reference_payload` 的 `N` missing 分支（A4），holder witness 補 bus／sender／manager／objectPath／Refs／leg，release 改比當前 sealed expected，`UnitRemoved` match 在 Unref 前安裝。
2. native_transaction：拆 `guard-acquire`／`guard-close` 裡的 Ref/Unref 迴圈；`_unit` 拆成 file-only＋`unit-reference-acquire`；`_restore_native` retire 拆成 file CAS＋R-s1；新 restore leg acquire；`undo_actions` 依 §2 排列（R-s1 在 reload 後）；fresh 進入條件。
3. native_adapter：`closed_restore_actions`＋`_replay` 逐筆比對（A3），execute 的 apply 序列。
4. 測試：§4 矩陣＋完整正例，必須真走 consumer/backend/helper，不做 token 斷言、不自造收據；重跑 canonical22／typed7／consumer26／prototype79／source36 與 pins。
5. root 私有 UUID native：GC 時機（A1）、reload 中間態（A2）、`Refs` 型別、UnitRemoved、單 Ref／單 Unref、cleanup。cloud 結果不代替。

必要的跨 family 接受缺席時明示待驗，不冒簽；staging／formal／D3 各自另外驗收。

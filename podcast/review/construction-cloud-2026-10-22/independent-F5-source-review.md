# 獨立跨 family 窄 source 審查：F5 staging deadline service prep（`3daa37a` → `5e0b93f`）與 root CI workflow

## 判定

| 項目 | 判定 | 一句話理由 |
|---|---|---|
| F5 Spec compliance | **REVISE** | 有三個阻擋的契約衝突：(S1) 固定 v1 parser 拒絕**既有真 template**；(S2) 持有 FD 的 custody 比對包含 ctime，B3 prepare-backup 一定會讓 close 失敗；(S3) 持有期間只要有命名 N 的 job，bus 就永久錯誤，合法的 B3 N activation 之後無法 close。另有兩項 C1–C4 未落實：(S4) prepare 在 Ref 後失敗時，handle 沒有交給 root；(S5) C2 的 descriptor `baselineRef` namespace 沒檢查。 |
| F5 Task quality | **REVISE** | pure 與 custody 測試的覆蓋面大，但 template fixture 沒有 `%`（`test_native_unit_reference.py:342-343`），也沒有任何測試走「持有 → B3 custody link／N job → restore → close」的路徑，所以 S1–S3 都沒被抓到。 |
| CI workflow `3b98303e…` | **CI_WORKFLOW_ACCEPT** | 改動只在 friday-operator job，只用 nonloading 的 `GetUnit` 加 Properties 讀取 runner 自己的 service、self cgroup、root-owned fragment／drop-in 的 read witness；沒有改動其他 job、guest、controller 或 VM。這是 source 層面的接受，**尚未有真 job 實跑**，不能宣稱 loaded 50 已成立。 |

找到的是具體的 source 與契約衝突，不是「缺 native 證據」（那部分維持 pending，不作為否決理由）。S1、S2 各附一個可重跑的 portable 反例（§3）；S3、S4、S5 是可重現的程式路徑追蹤。

## 1. 身分、exact subject 與範圍

- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。本對話稍早由 `get_session` 回報 model 為 `claude-opus-5-5`。root 與 Pi 是 OpenAI。
- 差分：`3daa37a` → `5e0b93f6ca98b266c6a1c33b759ca1b85131a89e`，取自 `origin/claude/p3-r2-c1-absence-uz7ct5`（該分支目前已前進到 `549eba7`，不在本審範圍）。我用 detached worktree 閱讀，**沒有 cherry-pick 作者的實作**。
- production SHA256，在 `5e0b93f` 實算：
  - `native_systemd.py`：`b05ef68c…` → **`168da4e6af40d820c6ad1cb8c37ac21fa3f9c63d59a0953f8197f220a5ac481e`**
  - `native_trust.py`：`262ca60c…` → **`272a6975004a…`**（+6／−2）
  - entry `001ab927…`、adapter `ce844b95…`、capture `5a18ef90…`、transaction `9c4e919e…` 不變。
- 設計依據：root `f82eb2b` 的 `F5-staging-service-prep-work-order.md`、`F5-design-consolidation-C1-C4.md`、Pi `pi-staging-service-reference-design/review.md`（`8cc8d0b2…`），以及我的 `a871f76`。
- workflow：`f82eb2b:.github/workflows/friday-operator-ci.yml`，SHA256 實算為 `3b98303e8c2814bd7878f2827b420fe3b65878d00f73364347b10d84805f6bcc`；與 `9c7621d` 的差異來自 commit `8ba3df1`。
- **我實際做的：**
  - 逐行讀 `native_systemd.py:2595-3753`（F5 全部新增）、`native_trust._validate_ref` 的差分、相關 helper（`_stat_signature`、`_ManagerBus.drain`），以及 B3 custody（`native_transaction.py:590-612`）；
  - 讀測試的結構與 fixture、作者報告與 raw log；
  - 跑兩個只用真 FS 與純函式的 portable probe（§3）。
- **我沒做的：** 沒有跑 matrix、測試套件、systemd manager、VM、CI 或 metadata，也沒有改 source、pins 或 coverage。

## 2. 已確認符合的部分（不重複列細節）

- **`_validate_ref`：** 在 vault 分支中先確認 `path != vault`，再拒絕第一段為 `staging-service-prep` 的路徑（`REF_PREP_NAMESPACE`）。順序在任何讀取之前，涵蓋 releaseRefs（經 `_host_document`）與 `verify_release` 的所有 Ref。candidate 規則沒有被弱化。
- **Ref 前的完整拒絕順序：** `_prep_context` 依序做 root、注入 closure、同 map 的 `_CapturePolicy`、`recheck_capture_policy`、policy 與 metadata identity 三元組。接著 `_prep_host` 處理 owner、持有 FD、inventory、expected 與 idle。sealed child 先送 BEFORE（兩次 NoSuchUnit 加三次 ListJobs 為空），然後才是 INTENT durable → 再 recheck → REF_ATTEMPTED durable → `ref` → child 再做一次 absence → `RefUnit`。這符合設計。
- **同一條 connection、epoch 與 deadline：** Ref、check、Unref 都在同一個 child 的 bus 上。`_prep_release` 在 Unref 前三次 `_deadline_check`，並重驗 epoch、Refs、jobs；`bus.removed.clear()` 之後只接受 cookie 大於 Unref reply 的 UnitRemoved，再做兩次 NoSuchUnit。失敗後：
  - 若 `state['unref']` 為 true，child 結束，parent 記 UNKNOWN_PARTIAL；
  - 若 Unref 次數為 0，記 HELD，連線保留。
- **lost 與 held 的區分：** `_keep_held` 依 `proc.poll()` 分成 LOST、HELD_REQUIRES_OWNER、UNKNOWN_PARTIAL；只有 pre-Ref 的 `_refuse` 才會 reap。
- **C2 先 durable 後採用：** `check`／`close` 先寫 CHECK／CLOSE_INTENT 記錄，之後才把 `ctx['seen']` 換成新的 index。比較基準是上一個已接受狀態，其他 HOST_KEYS 與 stable policy 都要 exact，而且有兩次讀回。
- **sealed discriminator：** `_main` 只有在 `schema == _PREP_PAYLOAD_SCHEMA` 時才進 prep 分支，舊的 timer validator 原樣保留。
- **無新 CLI、無 driver：** 沒有新增 CLI action 或 driver。prep 由 C1 的 REPL 呼叫 library，`StagingDeadlineFixture` 不能被建構、序列化或複製。

## 3. Findings

### S1（阻擋）：固定 v1 parser 在既有真 template 上不可達

- **位置：** `native_systemd.py:2697` `_prep_expected`：
  ```python
  if key not in _PREP_ALLOWED[section] or not value or '%' in value: _fail('PREP_FILES_UNSUPPORTED')
  ```
- **問題：** 這行對**所有**允許的 key 都禁止 `%`。但 tracked 的 `deploy/systemd-user-formal/jcv-podcast@.service`（SHA256 `569195b4…7a4a`）在以下 7 個 directive 中都有 `%`：Description、ExecStartPre、ExecStart、ExecStopPost、StandardOutput、StandardError 的 `%i`，以及 `CPUQuota=100%` 的字面百分號。
- **設計原意：** Pi §3 與 C 收斂只要求拒絕「specifier Environment」與 EnvironmentFile。Exec 與 log 欄只在服務**執行**時才生效，與 Ref 載入無關，也不影響 expected 的 12 欄或 Environment。
- **portable 反例（實跑）：** `scratchpad/probe/f5_template_probe.py`，用 `5e0b93f` 的真 `_prep_expected` 加上 tracked template，結果：
  - `refused: PREP_FILES_UNSUPPORTED`，offending 正是上述 7 個；
  - 對照組：同一份 template 刪掉含 `%` 的行後，`ACCEPT env=6`，即模板 4 項加 2 個 pin。
- **第一個副作用：** 無。在 `_prep_host` 中，於任何 spawn 或 Ref 之前就 `PREP_FILES_UNSUPPORTED`。但結果是這個功能在既有格式上永遠無法達成目的，作者報告 §266 把它當作「真 installed bytes pending」，這個說法不成立。
- **最小修法：** `%` 的禁止只套用在 `Environment`（以及 Environment 相關的 key）。Exec、Description、Standard* 這些在載入時不生效的 key 照字面接受，並讓 `CPUQuota`、`MemoryHigh` 這類值的格式可被列舉。補上以真 tracked template bytes 為正例的測試。

### S2（阻擋）：持有 FD 的 custody 比對含 ctime，B3 prepare-backup 必定讓 check 與 close 永久失敗

- **位置：**
  - `_prep_held_check`（`native_systemd.py:3028-3043`）使用 `_stat_signature`（`:1113-1114`），其中包含 `st_ctime_ns`；
  - 這個 check 由 `_prep_host_check` → `close()` 的 `_recheck(acquire=False)` 呼叫（`:3642`）。
- **觸發路徑：** B3 每次 apply 的 prepare-backup custody 會對每一個要被取代的原 regular file 執行 `os.link(name, vault/number)`（`native_transaction.py:608`）。這包括 pinFile、configPath 與 repo 中的 manifest，正是 prep 所持有的四個檔案中的三個。link 會改變 nlink，因此 ctime 也會改變；restore 之後原 inode、bytes、mtime 都回來了，但 ctime 不會回到原值。
- **portable 反例（實跑，真 FS）：** `scratchpad/probe/f5_ctime_probe.py`，用真的 `_prep_hold`／`_prep_held_check`：
  - link 之前：OK；
  - 執行 custody link 之後：`SYSTEMD_FILES_CHANGED`；
  - 移除 link 後，inode、bytes、mtime 都相同，仍是 `SYSTEMD_FILES_CHANGED`。
- **影響：** 設計（Pi §5／§7、C4「預留正常 restore＋close」）要求原 restore 驗回之後才 close。照這個 source，**任何真實的 B3 apply 之後，close 都只能 Unref=0 並落入 HELD**，最後只剩程序死亡（LOST）這條路。也就是說，close 在預期流程中不可達。
- **第一個副作用：** 無；close 在 Unref 前拒絕，連線仍保留。
- **最小修法：** 持有 FD 的身分比較改為：(dev, ino, mode, uid, gid, size, mtime) 加上同 FD 讀出的 bytes 相同；對同一個 inode 排除 ctime 與 nlink，pathname 解析也照同樣規則。目錄維持原本不比 mtime 的做法。補測試：「持有中 hardlink 再移除 → check 與 close 仍通過」；「bytes 或 inode 換掉 → 拒絕」。

### S3（阻擋）：持有期間只要有命名 N 的 job，callback error 就是 sticky，合法的 B3 N activation 之後無法 close

- **位置：**
  - `_PrepWatch.job`（`native_systemd.py:2772-2775`）：當 `self.strict` 為 false（READY 之後），只要 `unit in (_PREP_SERVICE, _PREP_TIMER)` 就 `_fail`；
  - `_ManagerBus.drain`（`:773-776`）中的 `callback_error` 一旦設定就**永遠不會清除**，之後每次 drain 都會 raise。
- **觸發路徑：** prep 持有期間，正常 B3 apply 會對 N 發 StartUnit job（activation），restore 會發 StopUnit。這兩個 JobNew／JobRemoved 都命名 `_PREP_TIMER`，於是 child 的 bus 永久錯誤。之後 `_prep_verify` → `bus.drain()` 一定 raise，close 的結果是 Unref=0 並進入 HELD。
- **與設計的衝突：** Pi §5 寫明「正常 B3 apply 自己授權的 reload／N activation 依原 Permit、WAL、Boundary 驗證……holder 在交易期間只保 connection、記事件」；consolidation 也要求 restore 之後 close。命名 service 的 job（代表服務被執行）應維持 fail；但命名 N 的 job 是合法的 B3 事件，應該記錄而不是永久封死。作者報告 §274 也預期「原 restore 把 N 移除後 close 能通過」，與現碼不符。
- **第一個副作用：** 無（close 在 Unref 前拒絕）。
- **最小修法：** non-strict 期間對 `_PREP_TIMER` 的 job 與 manager 事件只記入 ledger，不設 callback error；命名 `_PREP_SERVICE` 的 job 維持 sticky fail。close 前另外要求：完整 ListJobs 為空；N 用 nonloading GetUnit 兩次都是 NoSuchUnit（restore 已移除 N）；service 的 Invocation、PID、cgroup 等於 expected。補測試：持有中模擬 N 的 Start／Stop job 加 reload 事件，restore 後 close 成為 RELEASED；service job 則仍 HELD。

### S4（C 收斂未落實）：prepare 在 Ref 後失敗時，root 拿不到 opaque handle

- **位置：** `_acquire` 中 Ref 之後的失敗會呼叫 `_keep_held(...)`，接著 `raise`（`:3576`、`:3592`）；`prepare_staging_deadline_fixture` 直接呼叫 `fixture._acquire()`（`:3714`），例外向外傳出。fixture 只被放進私有的模組全域 `_PREP_HELD`（`:2645`、`:3525`）。
- **與 consolidation 的衝突：** 原文要求：「原公開 prepare 失敗若 Ref 已送，要可由原 opaque 本機 handle／例外附同 handle 診斷並留下真 stage」。現在拋出的例外是一般的 `Refused(code)`，沒有附帶 handle。測試只能透過私有的 `m._PREP_HELD[-1]` 取得（`test_native_unit_reference.py:882`）；root operator 若照 C1 固定語句操作，只會拿到例外，無法對同一個 handle 做 `state`、`prep_id` 或後續診斷。
- **第一個副作用：** 已送出 Ref，狀態保持持有；這不是安全漏洞，但不符合契約，而且 root 會被迫使用私有屬性。
- **最小修法：** 在 Ref 後的失敗例外上附加同一個 handle（例如 `exc.fixture = fixture`，型別仍不可序列化），或讓 prepare 改為回傳狀態為 `HELD_REQUIRES_OWNER`／`UNKNOWN_PARTIAL`／`LOST` 的 fixture。pre-Ref 的拒絕維持現行的 raise 加 reap。補一個不讀 `_PREP_HELD` 的測試。

### S5（C2 欄位缺漏）：index-advance 沒有檢查新 descriptor 的 `baselineRef` namespace

- **位置：** `_prep_policy_holding`（`:3333-3343`）只檢查新 release Ref 本身的路徑、schema、id、scope，沒有檢查 `body['baselineRef']`。
- **與 C2 的衝突：** C2 明文要求「baselineRef 不能在 candidates 或 staging-service-prep」。
- **影響界線：** 正常的 `verify_release` 仍會以 `BASELINE_CANDIDATE_NOT_APPROVED`／`REF_PREP_NAMESPACE` 拒絕這種 release，所以**不是** Permit 的繞過；只是 prep 會把這種 index 推進當作合法並採用。
- **最小修法：** 對 `body['baselineRef']` 呼叫 `trust._validate_ref(…, vault, …)`（這已涵蓋 prep namespace），再加上 `_in_candidates`；失敗就 `PREP_POLICY_DRIFT`。補一個負例測試。

## 4. CI workflow（`3b98303e…`）

**判定：** CI_WORKFLOW_ACCEPT（source 層面）。

- **範圍：** 只在 friday-operator job 的 setup-python 之後新增一個步驟「Native P3 runner loaded budget and source」。其他 job、M1 fast body、`timeout-minutes: 50`、以及九個 portable suite 都不變。
- **只讀的實際讀取：**
  - 以非 root 的 `jcvp3ci` 身分（斷言 uid／gid > 0、名稱相符），透過 system bus 呼叫 `Manager.GetUnit("jcv-p3-ci-runner.service")`。GetUnit 不會載入 unit，失敗就 exit。
  - 以 `get-property` 讀已載入物件的 `RuntimeMaxUSec`、`FragmentPath`、`DropInPaths`、`ActiveState`、`MainPID`、`ControlGroup`，並斷言型別。沒有任何 Load、Ref、Start、Reload 或 Set。
- **斷言內容：**
  - `RuntimeMaxUSec == 50*60*10^6`；
  - `active`，且 `MainPID > 0`；
  - 自身的 cgroup v2 位於該 service 的 ControlGroup 之下（證明 job 確實在這個 runner service 內執行）；
  - fragment 與 drop-in 都是絕對、正規化的 regular file，`O_NOFOLLOW` 開啟，root-owned 且不可被 group／other 寫入，bounded 讀取；fstat、fstat、lstat 三次的 signature 相同。
  - 只輸出 hash 與 metadata。
- **與 trust parser 相容（靜態）：** heredoc 中的 Python 行（例如 `if result.returncode:`）不符合 `_workflow_jobs` 的 `if:`／`continue-on-error:` bypass 規則；步驟有明確的 name；log 中不會出現 required command 的 Run 行，也不會產生多餘的 `Ran N tests`。
- **非阻擋：** 只檢查 fragment 與 drop-in 葉節點的 root custody，沒有逐層檢查 parent 目錄的擁有者。作為 budget witness 足夠，若要升格為 custody 證據，需要再補 parent 檢查。
- **未驗：** 真 job 尚未實跑，所以「loaded 50」與 self-cgroup 斷言都還沒有被觀察；不能把這個 workflow 的存在當成綠燈或已載入。

## 5. 證據分級與未驗項

| 項目 | 層級 |
|---|---|
| S1、S2 | 我在本容器實跑的 portable probe（真 FS 加真函式，無 manager 或 root） |
| S3、S4、S5、§2、§4 | 靜態程式路徑追蹤 |
| 作者 raw logs | 作者實跑。unit_reference 共 46 案，其中 2 個 FAIL `1001 != 0`（NativePrivate 與 StagingServicePrepNative 只能在 root 加 staging 環境執行，照實標註，不算 PASS） |
| 真 staging prep、真 installed template／drop-in bytes、UnitFileState=static、Environment 順序、持有時 reload 保留 own Refs、N GC 與 prep 持有的互動 | **pending native**，不因 pending 否決 source |
| final matrix、same-tree CI、repin | pending |

## 6. 結論

- **F5：REVISE。** 必須修 S1、S2、S3（阻擋可達性）與 S4、S5（C 收斂、C2 欄位），並補對應的 consumer 測試；之後只需對修正差分做窄審。其餘部分已確認符合。
- **CI workflow：CI_WORKFLOW_ACCEPT**，限 source；loaded 50 尚未實證。

本審不授權 Permit、release、VM 操作、staging 或 formal native，也不代表 CI 已完成或可部署。SOURCE28、Capture、Permit、coverage、activation 在本差分中都沒有改動。

# F5：固定 staging deadline service fixture library

Root 採用 Pi ACCEPT_DESIGN `8cc8d0b219cbf78cacfbc51c195379eaf62e286984610bc8913742290f3213f2`，加本工單收斂。這是原受控 staging D1 的一般 fixture 工程，不需本人重批；不預裝 N、不改 Capture／Permit／coverage／SOURCE28／原 approved baseline／FD/inode／activation。請先讀全文設計（下列 root branch 路徑），不要只做一次 Ref 就稱完成。

Owner：同一 Claude Cloud 作者。你不單獨在 codebase；保留所有他人修改。只擁有 native_systemd.py、test_native_unit_reference.py 的新 prep-specific API／schema／sealed branch／tests；必要的 native_trust.py `_validate_ref` prep namespace 拒絕與 test_native_trust.py 對應負例亦明列准許，其餘 F1 四檔不為此包重寫。Root 獨佔 NATIVE-INTEGRATION、NATIVE-SOURCE、runtime/bootstrap pins、CI membership、安裝與 VM／CI／操作。不能新增 executable／driver／wrapper／factory／CLI action／flags，不能放寬舊 timer Ref allowlist、before 或 missing branch。

先交 source/tests checkpoint、具體增量 raw logs／hash／report。不要跑最終22分鐘矩陣，等 F1差分複審、此 F5 source 複審與 root 最終凍結指令後一次跑完。保留446整份矩陣及所有RED。Graph missing native，使用 exact Git/rg fallback。source-only 不授權未來 release／Permit／VM／formal。

## 完整設計與目前已證

Root branch `origin/p3/b3-r2-completion-20261022` 已有 F1 原反例／修正後原件；F5全文接著由root提交，路徑 `podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/pi-staging-service-reference-design/review.md`，SHA如上。可 fetch讀，不 reset/revert 你9c7621d。

Root9c本機 capture47／adapter32／trust42 PASS0skip/sourceStable6，原 symlink/drift 改GAPPED，foreignwriter改REFUSED/BLOCKED，inputwitness/currenttree真綁原件。Pi與獨立Claude正在審exact446→9c；F5不否定這些窄source修正，也不冒全native。舊 private UUID timer→真deadline peer已真payload拒SYSTEMD_LOAD_UNSUPPORTED/manager0，不能走私有Bus繞它。

## 固定 API／身分／零 activation

新 `prepare_staging_deadline_fixture(capture_policy)->StagingDeadlineFixture`；`fixture.check()` 只讀／不續期、不Ref；`fixture.close()` 固定gc=true／最多一次自有Unref。不得接受 caller unit/VM/bus/expected/pins/command/path/callback/deadline override。固定3600秒 monotonic window，任何延長／expired後重開均拒。Receiver 必來自同 installed verified_modules 的真 trust._CapturePolicy，不收 plain dict／錯module同名type／source-tree fallback。原3action CLI與candidate pure getter不呼prep。

只准真 GCP staging `{name:jcv-staging,project:jcv-code-dev-20261005,instanceId:3948745368206475401}`；root uid/euid＋固定fresh link-local metadata/no proxy/Google header/boundedreads＋同 policy＋原bootstrap bundle/recheck，第一次Ref緊前再核。dev／formal／別staging／metadata缺失／caller自稱都Ref=0。固定唯一service `jcv-podcast@friday-cards-deadline.service`；N timer必仍在manager及完整disk/search域absent。不新增private/N檔案。

依完整設計：持有原template/drop-in/pin/config/manifest及parent的O_RDONLY no-follow FDs，完整FS/inventory/byte/mode/owner/dev/ino/source/custody before/after；閉合解析模板及Environment期待值，不能把期待值冒observed。service Before為兩次真GetUnit NoSuchUnit的prep-specific absence證據，不能套_MISSING_TIMER／改canonical12props。所有jobs/refs/manager epoch/PID/cgroup/proc/kernel audit/marker/lease完整如實，原writer/audit不可新增exemption。

Ref後同connection兩次真service typed properties＋完整Environment＋Refs；static/inactive/dead/MainPID字串0/emptyControlGroup/emptyInvocation/success/正確templateFragment與drop-ins，非timer空MainPID。真正loaded Environment兩pin唯一等批准bytes，額外Environment也須閉合比對。Subscribe before Ref，完整jobs/signals/Invocation/PID/cgroup/FS監聽，不能只首尾零jobs冒零短命執行。只Ref一次，不Load/Start/Stop/Enable/Reload/ExecStart。sealed nonzero owner/emptygroups/source memfd4seals/Root SO_PEERCRED、child/parent start/PID、sender/bus FD和managerUID/epoch等按原型加prep新嚴格proof；別錯借timerprojector。

新sealedpayload可在原 `--sealed-reference-child` 內用精確version discriminator分到prep，原無discriminatorpayload仍原validator；舊run_unit_reference不能帶新schema越權。不能加可任選operation的driver。

## Root carrier 已具體定案，避免新 driver

Root 沿既有直連 SSH operator 的長連線 Python 互動 context，手動由工具送固定語句；同context保留holder到驗收完成。不安裝／寫出新supervisor/daemon/dispatcher，不新增python-c命令分派器。只有固定installedentry（當輪名稱由rootartifact/pins選定）可載入，正常inspect/apply/restore仍由另一連線執行原 CLI：

```python
import runpy
entry = runpy.run_path('/opt/jcv-podcast/friday-operator/<root-installed-artifact>/native_entry.py')
modules = entry['verified_modules']()
contracts = modules['native_adapter']._contracts()
policy = modules['native_trust'].load_capture_host_policy(contracts=contracts)
fixture = modules['native_systemd'].prepare_staging_deadline_fixture(policy)
```

Root 做 `checked=fixture.check()`、`closed=fixture.close()` 並只列 public static/hash摘要。不得把完整Environment/Capture/rootprivate records stdout給Cloud。原REPL/SSH斷線／parent death只能LOST/UNKNOWN_PARTIAL，不假仍持有或自動重連。Root絕不在holder物件存活之前／close前關掉context；3600s到期不自動renew/Unref。這是明列rootoperator library接線，不是候選內的loader。

## 初始 policy 與合法 releaseRefs 登錄

Candidate採集的首尾policy raw witness仍原樣嚴格；F5持有期後續正常批准release必會登錄host releaseRefs，這不是替換service的before。請把唯一可允許的host文件變更閉合為 **releaseRefs單次／逐次只追加，舊entry不可刪或重綁，其餘HOST_KEYS/stable policy全byte語義exact**。每個新Ref必SAFE_ID、原3欄、rootcustody／sha/bytes/scope-staging descriptor、不能指候選或prep namespace；讀回真原件與root-owned host完整新witness，將 index-only advance 另durable記錄。這不驗成Permit，也不把新serviceprops／pins／deadline／metadata吸收成expected；正常verify_release仍獨立完整驗plan/CI/baseline/reviews。

未知 raw drift、非root／重綁／刪除／其他policy欄變更均拒。初始raw/witness永久封存；新index witness是明列rootapproval-index scope，非任意fresh adoption。若不能在必要既有trust內純檢驗此scope，先交精確缺項，不偷關policycheck／讓fixture在合法indexupdate後永遠不能close。

## 私有journal／close／故障

Root預裝 `vaultRoot/staging-service-prep/` 0700/sameFS/outsideproduct。限定strictschema、exclusive0600/no-follow/bounded/fullwrite/file+dirfsync/同FD+獨立readback。原設計各phase INTENT/REF_ATTEMPTED/READY/CHECK/CLOSE_INTENT/UNREF_SENT/RELEASED/HELD/LOST及seq/prevhash/原始proof完整durable，這不是B3 WAL或approvedbaseline；不用caller傳JSON重建authority。

所有**正常 release 的 Ref consumer**必拒這個prep namespace，包含release/approvedbaseline/source/CI/review refs，不只外層type。可在native_trust._validate_ref中對vault內第一段 `staging-service-prep` 拒，prep自身用分離私有reader；既有candidate namespace規則不弱化。Root後續以sidecar關聯prep證據不能把它塞normalreviewRef當簽字。

close必在同childconnection內最後完整expected service/Environment/Refs/jobs/source/FD/epoch檢查與drain之後，再驗frozen deadline/epoch/Refs緊前條件才單次Unref；foreignref/state/job/期限漂移 Unref=0並物理保持connection。未送Unref的可回報失敗不finally kill/close冒rollback；已送Unref未知則UNKNOWN_PARTIAL，不再Unref/Ref、不假held。GC必exactservice/epoch/sender/header/path且UnitRemoved序號高於Unrefreply，之後兩次nonloadingNoSuch＋jobs/FS/epoch核；成功才ownchildreap/close。不能借timer UnitRemoved、不能刪template/pins逼GC。

準備/採集/close窗口service idle；正常B3 apply自己授權的reload/Ntimeractivation仍原Permit/WAL/Boundary，holder在中間只維持connection/記raw事件，不把合法變更靜默當最終成功。close expected永遠acquisition綁定，須原restore先真驗回，不接受caller新expected。先restore到prep存在的immutablebaseline，再close回prep前managerAbsent；兩個目標不混。期限不足／parentchilddeath保留真失聯。

## Root staging fixture 範圍（非作者施作）

Root會依原D1先備受控P3測試根／已批准baseline用的舊十timer與template/pins；必要安全測試calendar設遠未來，所有服務不執行。這是獨立fixture準備，逐筆記before／files／timer state並最後只撤自有變更，不當B3新N成果。另三個transaction target timer fixture bytes也按真plan雙審、使用安全未來calendar；不把機械native測試冒正式排程／內容驗收。N在此步仍缺席。既有unit或activewriter衝突則中止該窗口，不停別人的service搶窗。F5不能泛化為十一lane loader：其他lane/pins/audit/metadata缺仍真拒。所有native由rootsource接受/pins/同treeCI後實跑，結束TERMINATED；Cloud不進VM。

## Tests／Done／rollback

保留原PureTests／NativePrivateTests；新增明確 `StagingServicePrepPureTests`、`StagingServicePrepCustodyTests`，與只能staging的 `StagingServicePrepNativeTests` 分開。Root將前兩類加進test_native_ci.py現有unit_reference MEMBERS，Cloud不改CI/workflow/pins，不引Root sudo入CI。

至少完整設計§8正反：fixedGCP/source/custody前Ref拒、service typed/env/refs穩定正例、plain receiver/unknownselectors/錯身份/expired/extra keys/falseabsence/Nexists/shadow/environmentfile/pindrift/alljobs前Ref0；Ref後真observed錯/Foreign/metadataFSrace不READY；原audit ROFD非writer與writableFD/toolargv/productcgroup被捕獲，no exclusions；合法index-only append與其餘drift拒；lastListJobs越deadline Unref0、foreignRefs/epoch/state/env/GCserial/双negative錯均不RELEASED、不重送；parent/child/socket死亡如實LOST；sinkfail/partial/namespace越權/原baseline inodebytes保全。Syntheticbus/typepatch明標，真Git/FD/kernel/child層分別記，不捏native或Root批准。

交source/testSHA、exactdiff與firstsideeffect trace、增量raw/exit/count/skip、小checkpoint/report。Root/Pi/獨立Claude差分接受後root重pin並下最後frozenmatrix一次；再原D1/rootlibrary/CLI／restore真驗。無SRC28/Canonical/Permit/activation變更、無新driver／getter mutation為Done硬界線。Source或native仍真拒時留原件與精確缺項，不包wrapperforceGREEN、不自行停整體已授權工程。

--- Full accepted Pi design, exact8cc8d0b ---
# 固定 staging deadline service reference 準備契約窄審

## 判定：ACCEPT_DESIGN（限本報告收斂的設計；不是現碼或 native 正例 ACCEPT）

可以把它做成**既有六 module closure 內、明列新增 mutation authority 的單一 staging fixture library 功能**。它不需要 approved baseline／release Permit 才能準備 fixture；fixture 也不產生這些 authority。因此沒有不可避免的批准循環，也不必為已授權的一般施工再請本人重批。

必要分離：source review／repin 授予這個封閉 prep 功能；既有 root operator 明確呼叫；候選仍純 getter；人工批准候選、同 subject release 簽字與正常 apply／restore 仍是另一條完整鏈。**不是把 b05e 的 timer helper 放寬成 service helper，也不是給 inspect 偷加 RefUnit。**本報告不授 native apply、開機或正式部署。

以下 lifecycle、service mapping、custody 與測試是接受的必要設計，不能只實作單次 RefUnit 就稱本設計完成。缺 native 前提仍真拒絕，尤其其他十 lane 未 loaded 時不能擴大 prep。

### 證據層級

本 worker 僅 task_read／task_write；沒有執行測試、查 VM、查網路文件或派工。完整讀過包內十二份資料；來源為 exact source，不是 live installed source。關鍵 SHA256：

| packet | SHA256 |
|---|---|
| native_systemd.py | b05ef68c8f9cfe48dbba8aa57443e3faa562d5ecefed0654c55c29e11ef3d9a5 |
| native_collector.py | 2763e6785bdf6b8efa5721f8e1fd5bc414d64a8b70a7b3ced07bdd9f553bd3c2 |
| native_adapter.py | 4c749c6548cacd7d68563aeb3f341a54a9edf0a49464c8eb2546f5ff4b2dc611 |
| native_capture.py | 2492a4f14894e0c133e7b955589a353bb5e3d7c61188fa18a5ec8bb2e7c21912 |
| native_entry.py | cc5ba3c37d6508d425a4ac4263e8da842224d1493df3f7407145105e84d926c9 |
| native_trust.py | 262ca60cd7c28ebd8dafa8e86575d84fa7a870d02e12987c4e11b7ea39a557ef |
| loaded-pin-private-timer-protocol-probe.json | 16b95a356d256b0a037298f76b7813e352a3a81862a7c93ffd9069a0aba1eb8a |

probe 是主責已跑的真 payload validator＋synthetic file rows、無 bus：original private peer 接受；private timer 指真 deadline 為 `SYSTEMD_LOAD_UNSUPPORTED`，managerCalls=0。不是 native manager dependency 正／反例。前審的「現 helper 不可用」維持；這次接受的是新分離 prep 契約，不翻案為舊碼已支援。

## 1. 現碼不能直接重用的精確位置

* `native_entry.verified_modules()` 先驗 root bootstrap、完整 bytes／inode witnesses、SOURCE28／六 native closure，再注入 `_VERIFIED_BUNDLE`、`_BOOTSTRAP_RECHECK`、`_PINNED_NATIVE_MODULES`。新功能必沿此根，不能從 checkout import helper。
* `native_adapter.first_baseline_candidate()` 只載 capture-only policy／target、完整採集及私有 sink；`host_session()` 則先 verify_release，再建立 gate／collector／backend。兩者均不能自動 prep。
* `native_systemd._reference_payload()`、`_validate()`、`_REFERENCE_UNITS`／`_REFERENCE_PRIVATE` 都是 timer 契約；missing 分支還經 `_unit_load_policy()`。**全部原 timer allowlist、before 與分支保持原樣。**
* `_typed_unit_row()` 已有真正 Service typed mapping／Environment 讀取，可共用讀取核心；`_MISSING_TIMER`、`_unit_load_policy()` 的 projected timer、timer activation projector 不適用於 service prep。
* `_reference_verify()` 只要求 own sender 出現一次，並不排除其他 Refs；原 jobs 檢查也只關心指定 unit。`_ReferenceBus` 在持有期會關掉 reference_audit。這些都不足以直接當新 prep 的 foreign-ref／完整 jobs／生命週期協定。
* 原 `_reference_release()` 在 Unref 前會再查 deadline，但完整 properties／Refs check 在前一函式；新契約須把最終驗證放入自己的 close 協定，不能只借名稱當符合。
* 原 `_reference_child` 的 finally 關 bus、acquire 失敗 parent kill/reap，以及 close 失敗後 child 返回，都不能原樣拿來承諾「失敗仍實際持有」。新分支必區分 Ref 前拒絕、Ref 後仍持有、已送 Unref 的未知 partial、程序死亡的失聯。

本包沒有 canonical guard／transaction 全文與 live template 原件；本審不重審整套 B3，也不替 F1R2–R4 四 source 的其他修正簽字。

## 2. 最小 owner／files／API 邊界

**工程 owner：同一位 Cloud 作者另領此窄包；root 唯一安裝／staging operator，root＋Pi 複核差分。**獨立 Anthropic 同 subject release proof 仍缺；root／Pi 同 OpenAI 不是雙 family。

### 作者範圍

1. `scripts/friday-operator/native_systemd.py`：新增 prep-specific library API、純 schema/projector、sealed child 分支、holder 與證據生命週期。
2. `scripts/friday-operator/test_native_unit_reference.py`：保留原 PureTests／NativePrivateTests，新增獨立 `StagingServicePrepPureTests`、`StagingServicePrepCustodyTests`、`StagingServicePrepNativeTests`（提議名稱，尚未存在）。新 native selector 不呼叫原 Start／Stop fixture。
3. root 整合契約文件與 pins：`NATIVE-INTEGRATION.md`、`NATIVE-SOURCE.json`、bootstrap／安裝 artifact／runtime manifest。root 處理，不讓作者碰共用整合檔。

不修改 SOURCE28、collector、canonical Capture／Permit、normal entry actions／flags、原 B3 action table／WAL、activation、coverage。也不搶正在修的 entry／adapter／capture／trust 四 source。若實作發現必須改它們，先交精確新差分與依賴，不擅自擴包。

### 提議 library API（不是現有介面）

```text
native_systemd.prepare_staging_deadline_fixture(capture_policy)
    -> StagingDeadlineFixture   # 不能 JSON reconstruct／serialize 成 authority
fixture.check()                # getter；不能 Ref／Unref／renew deadline
fixture.close()                # 固定 gc=true；唯一一次 own Unref
```

不接受 unit、VM、command、runner、module、before-properties、expected-pins、bus、callback、sink-path 或 timeout/deadline override。固定 source 常數可採有限 3600 秒窗口，root 呼叫時凍結唯一 monotonic deadline；它是提議上限，不是足夠完成人工簽字的保證。不能續期、換 deadline 或 expired 後自動重開。

API 僅在 root 既有安裝／驗收 operator 的 **library 呼叫環境**使用：先以固定 installed entry 的 `verified_modules()` 取得 modules；再用該 map 的 trust 載真 `_CapturePolicy`，明確呼叫已驗 systemd API。systemd 從 injected modules 取同 trust／adapter contracts 與 bootstrap recheck；拒絕未注入 bundle、source-tree fallback、plain dict、錯 module 的同名型別、變造／過期 receiver。重讀同固定 host policy，對 raw witness、stable policy、完整內容及 owner custody 作比較，不把型別名稱當安全證明。

這是新增 prep receiver 使用契約，**不把 `_CapturePolicy` 變成 `_Custodied`／verified release**，不增加寬鬆 boolean。host policy 不必加 key 或重寫 releaseRefs。approval 合法登錄 releaseRefs 後，原 raw policy witness 變更仍須被看見；holder 保留其 acquisition 原件，持有期以同 stable policy＋實際已批准索引更新的 root 證據重驗，不能把未知 raw drift 當允許。不能用這點放鬆正常 candidate 的首尾 raw-policy 檢查。

無新 executable、setup CLI action／flag、`python -c` 分派器、wrapper、factory 或 caller-selected transport。sealed 子程序可在**原 `--sealed-reference-child` 內以新的 exact schema discriminator**分派到新私有分支；舊無 discriminator timer payload 仍走原 validator。新分支也驗 root SO_PEERCRED／parent identity；直接從命令列餵 schema 不是取得 prep authority 的路。內部 child framing 不是新 operator CLI；若交付要多一支可執行 driver 才能持有，則不符合本接受設計。

root 既有 operator 是否已具可保持 library holder 的常駐 Python context，本包沒有其 source；整合時必交 exact 接線。不能以臨時新增一支 supervisor／daemon 補這個缺件，也不能退出呼叫程序後宣稱 holder 仍在。

## 3. 第一個 Ref 前的封閉準備邊界

固定身分：`{instanceId:'3948745368206475401', project:'jcv-code-dev-20261005', name:'jcv-staging'}`；固定 service：`jcv-podcast@friday-cards-deadline.service`；N 為 `jcv-podcast-friday-cards-deadline.timer`。

第一 Ref 前必完成並封存 **prep 自己的 full before boundary**，不是假造 canonical Capture／Phase：

1. 真 root uid/euid、bootstrap 全閉包 custody recheck；同 root-owned policy／vault，nonzero owner passwd／home／uid/gid，無 symlink parents，artifact 符合安裝 pins。
2. 直接取得 fresh metadata（固定 link-local、無 proxy、Google response header、bounded reads），與固定三元組及 policy 一致。只有 caller／policy 自稱 staging、metadata 失敗、formal/dev 身分皆拒絕且 Ref=0。Ref 緊前再驗身分、source／policy witnesses 與 deadline，不拿共享快照作 freshness。
3. 同 owner bus 的 manager unique owner／UID、bus FD identity／sender，完整 ListJobs 原始 typed rows、P3 服務／timer／cgroup／proc／kernel-lock／marker 與所有可能搜尋路徑 inventory。準備窗口要求零 jobs（完整原件，不是 target-only `foreignJobs=[]`），P3 idle、無既有 writer／lease。其他使用者 manager 不被混成這個 owner manager。
4. 目標 service 以**兩次 nonloading GetUnit 的 exact NoSuchUnit**證明 manager 缺席；此時不讀不存在物件的 Properties。前證據用 `managerAbsent` 類型，不造 service twelve-props before、不冒 canonical missing row 或原 C1 N allowance。
5. N 在 manager 及完整 disk 搜尋域仍 absent；無 N fragment／drop-in／alias／wants link／transient／generator shadow。禁止為 prep 新寫 N、private timer 或 service。
6. template、所有 effective drop-in 搜尋層／前綴層、pinFile／config／runtime manifest 的 bytes、owner/mode/dev/ino 與來源批准 pin 一致。known files 與 parent directories 保持 no-follow **O_RDONLY FD**直到 cleanup；fresh pathname inventory 對照原 FD，before／after CAS 均核，不能只反覆 hash pathname。

建議新功能 v1 只接受：fragment 為 policy install dir 的既有 `jcv-podcast@.service`；無 instance override／alias；有效 `DropInPaths` 恰為既有批准 pinFile（與現 reload service 支援形狀相容）。所有搜尋層都要證明沒有更高優先 fragment／額外 drop-in。template／pin bytes 必由受審固定解析規則核對，不能呼叫 caller verifier。含 EnvironmentFile、未模型化 dependency、specifier Environment、reset／override／未知配置就不支援；不猜合併順序。

文件應明列 **TemplateDropIns** 的含義：instance `.d`、template `@.service.d`、`service.d`、dash-prefix drop-in 及各 unitDirs 優先層的完整 inventory／缺席證據；不是發明名叫 TemplateDropIns 的 D-Bus property。真 installed bytes 不在包中，v1 是否能接受它們要留實測／source fixture，不能先寫過關。

## 4. Service 專用十二欄與 after proof

只執行一次 `RefUnit(fixed service)`，用同 connection 持有。禁止 LoadUnit、Start／Stop、Enable／Disable、Reload、ExecStart 執行、任意 unit 方法。Subscribe／matches、GetUnit／Properties.Get／List* 要完整列為讀取／監聽，不偽稱整段「manager mutation=0」。

Ref 後沿 `_typed_unit_row` 真 service mapping（可抽取只讀核心，不能套 timer projector）：

| 欄位 | 新 service prep v1 的驗證 |
|---|---|
| LoadState | 真讀 `loaded` |
| ActiveState／SubState | 真讀 `inactive`／`dead` |
| UnitFileState | 真讀 `static`；不得把 disk 推算值當 loaded 結果 |
| MainPID | Service `u` 真讀，映成字串 `0`，不是 timer 空字串 |
| ControlGroup | 既有 service observer 的 typed mapping；要求空，另核全 cgroup 無執行者 |
| FragmentPath | 真讀為已持 FD／批准的 template path |
| DropInPaths | 真讀 `as`，保留原順序並按既有 shlex encoding；恰等批准 pinFile |
| InvocationID | Unit `ay` 真讀；此首次 prep 要求空，非空即拒絕，不能清掉 |
| Result | Service `s` 真讀 `success`，不從 missing timer 複製 |
| LastTriggerUSec／NextElapseUSecRealtime | service 不適用，依原 observer mapping 為空；不向 Timer interface 讀取 |

Environment 必在同 loaded Service 物件真讀完整 `as`；從批准 template／pin bytes 以封閉規則得到**期待值**，再比真讀值。兩 pin 各唯一且等真 manifest／config SHA；其他 Environment 項目也要驗，duplicate／額外未知／reset 等不能只過兩 pin 就放行。disk pins 絕不填入 observed loadedPins。

after 兩次完整穩定讀（properties、完整 Environment、Refs、所有 jobs、manager epoch、FS／metadata／source custody），subscribe 在 Ref 前安裝，監聽 acquisition／cleanup 期間 activation、manager/file changes。確認 Ref 僅自有 sender 一次、無 foreign sender；記 bus FD/dev/ino、manager owner／UID、child PID/startTicks、四 UID/GID／empty groups、source SHA／seals、control socket peer。不得用 global Ref 數猜自己的那一次。

RefUnit 不啟動 service 是介面預期，**不是本包 native 證明**。零 jobs 的首尾樣本不足以證明沒有短命執行：還要完整 job signals、Invocation／PID／cgroup 前後及無監聽缺口。發現 activation／未知 dependency side effect 就拒絕，保留 Ref 後 partial；不能為了乾淨而 Stop／Reload。

prep 只補這個 service 的合法 reference。其他十 lane 不 loaded／Environment 不符、PROPS12 失敗、source／shared／busy gap，都由原 candidate／Capture 真拒絕；不把 prep 擴成十一 lane loader。

## 5. 私有 schema 與持有期限

新固定 namespace：`vaultRoot/staging-service-prep/`，root 預裝 0700、同 filesystem／outside product scopes。exclusive 0600、bounded strict JSON、full write／fsync／same FD＋pathname readback／dev/ino/nlink custody；不覆寫 partial 或前次證據，不把 manifest／approved baseline 放進來。

提議封閉 schema `friday-native-staging-service-prep/v1`，每階段 exact keys、未知 key/version 拒絕；共同欄位至少為：

```text
schema, prepId, stage, sequence, priorRecordSha256,
identity, owner, bootstrapWitness, closureSha256, policyWitness,
deadlineMonotonic, parentIdentity, childIdentity, sourceMemfd,
controlIdentity, managerEpoch, managerUid, sender, bus, unit, objectPath,
before, expected, observed, inventoryWitness, jobs, events, calls,
refs, status, reason, formal:false, deployAllowed:false
```

`before` 為真 absence＋FS／jobs／audit；`expected` 為純批准配置推導；`observed` 為真 properties／Environment／Refs，三者不能互相填值。尚未 Ref 的 child／bus 欄位可以按**階段 exact schema**為 null，不杜撰身份。acquire INTENT 先 durable，Ref attempt、READY、CHECK、close INTENT、UNREF_SENT、RELEASED／HELD／LOST 各自追加不可變記錄；source／parent 先後確認同一 sequence／prior hash。這不是 B3 WAL，也不能供正常 backend replay。

在 candidate 之前完成 prep after boundary；reference 不放掉，沿同 fixed deadline 保持到 candidate → 原人工批准／真 release 雙簽 → 原 fixed entry apply → 原 restore **完整驗完**。候選採集期間 FS／policy 不得變動，approved baseline 不可改 bytes/inode。sidecar 另外綁已存在 prep 的 Ref/hash、epoch／sender／期限及 capture 前後 check；不加 Capture 第六欄、不用 prep 取代完整採集。可由 root acquisition sidecar 追加關聯記錄，不需改正在施工的 candidate source。

**合法交易變化不能與 setup 零 activation 混稱：**準備／候選／close 窗要求 service idle、無 jobs；正常 B3 apply 自己授權的 reload／N activation 則依原 Permit、WAL、Boundary 驗證，不能因 prep 存在就禁掉原 activation，也不能在 prep 程序中代做。holder 在交易期間只保 connection、記事件與只讀身分／Refs；不把每個合法 reload 當外來成功或靜默丟棄。未知事件原 gate 如實拒絕；交易結束不採用 caller 傳入新 expected。close 的 expected 固定為 acquisition 所綁原 service 配置／Environment／idle properties，必須先由原 restore 真驗回，否則 HELD。若 apply 合法執行該 service 而 Invocation 等未回原值，原 restore／fresh semantic 不能過，就保持真正阻擋，不修 collector 或重建 baseline。

prep 期限與 release Permit 期限分離；後者仍獨立簽發，不能由前者推導。過期不自動 Unref、不重新採樣／批准、不無限延長；未趕上人工審核即 blocked，不能先宣稱 D1 可完成。

## 6. 原 audit：可以不被判 writer，但沒有 exemption

這次原 `native_collector.proc_audit` 已完整提供，可作精確靜態判斷：

* `laneProcess` 只查 argv 項是否含 `/podcast/tools/` 或以 `podcast/tools/` 起頭；sealed argv 應維持 `/usr/bin/python3 -I -B /proc/self/fd/N --sealed-reference-child <SHA>`，不能把 product tool path 塞 argv。
* writer FD 判斷為 `flags & 3` 且 target 在 `repo` 內。known product files／parents 必以 O_RDONLY 持有，故本來不符合 writable-FD 條件；sealed source memfd 即使原 fd 為 RDWR，其 target 是 memfd、不是 repo path，且有完整四 seals／hash 驗證。socket、pipe 也不是 repo writer。不能以改名字隱藏真正 writable repo FD。
* `'jcv-podcast' in cgroup` 本身就列入 proc 結果；`cgroup_audit` 也納入該名稱群組及 observed service ControlGroup。holder 應沿**既有 root operator 原 context**，先實讀 cgroup；如已在這種 product 群組就真 busy。不可新建／搬到隱藏 cgroup、換 collector type 或新增 PID whitelist 來過關。
* `_RealReader._audit` 傳入的是 `_RealReader`，不符合原 collector 的 `type(b) is NativeBackend` 自身跳過條件。root parent、holder、其他程序均不得靠那一條冒假排除。root operator 也不可持有任何 repo writable evidence FD；prep vault 必在 scopes 外。
* 四次 audit 的 PID/startTicks、FD race、全 kernel locks、cgroup 原結果不變。holder 沒有 producer flock／marker，自然不能 claim `excludedOwnLease`。任何觀測 gap／忙碌／穩定性差異仍拒絕。

所以「純讀 holder 不一定是 writer」有 source 依據；「這個 live holder 一定通過四 audit」沒有。必須用真 sealed child、實際 FD flags／readlink／cgroup 與真 candidate consumer 驗，不用 synthetic backend 或清空 proc rows 補證。

## 7. close／GC／死亡：不能複製 timer cleanup

狀態機：`NEW → BEFORE_SEALED → REF_ATTEMPTED → HELD → CLOSE_INTENT → UNREF_SENT → RELEASED`；另有 `REFUSED`（確定未送 Ref）、`HELD_REQUIRES_OWNER`、`LOST/UNKNOWN_PARTIAL`。狀態名稱不能冒稱物理上仍有 ref。

1. 正常 close 先重驗 root/custody／單一 deadline、source FD/seals、parent／child PID/startTicks／credentials、同 socket／bus FD／sender／manager epoch；完整讀回固定 expected properties／Environment、FS、全部 jobs、Refs。foreign ref、changed state、jobs 或未知 race 在 **Unref 前**拒絕，connection 仍留住，不能 finally 自動 close。
2. 檢查與實際 Unref 在同 child／connection 協定內；最後所有同步讀／drain 完成後立即再驗 frozen deadline／epoch／Refs 及 expected stable read，才允許單次 `UnrefUnit(fixed service)`。不信 parent 自述剛剛驗過，不允許 close request 帶另一 deadline 或 expected。
3. 關閉的是此 connection 確認持有的一次引用，不釋放別人的 sender；禁止全域 reload、RetireUnit、第二次 Unref／重 Ref。不能證明不可觀測 foreign ABA 沒發生；證據只主張觀測到的精確引用及有序 GC。
4. 清掉早期 UnitRemoved；要求同 manager epoch sender／manager header path／exact service name/objectPath、**高於該次 Unref reply serial** 的後序 UnitRemoved；其後兩次 nonloading GetUnit exact NoSuchUnit，再核 epoch、jobs／FS。這是 service 的獨立 proof，不能拿 timer 的 UnitRemoved 代替。沒 GC 保持失敗，不刪 template／pins 去逼 GC。
5. 正常成功才 close 自己 bus、reap own child、核 FD 釋放，封 RELEASED。Unref 已送而 timeout／失聯／GC 證據不齊：記 UNREF_SENT＋UNKNOWN_PARTIAL，不再送 Unref，不聲稱仍實體持有或已復原。
6. Ref 後、Unref 前的可回報錯誤要保 child／connection 可供唯讀診斷，不能沿原 acquire exception kill 當 rollback。parent／child 崩潰、EOF／SIGKILL 會使 connection 最終斷開、引用可能自然消失；這不可能保證永久 HELD。獨立 root 只可 nonloading readback 確認現況與 GC 缺證，不能重連冒原 sender／reacquire／補造 RELEASED。

兩種基線須分清：原 approved baseline 是 **prep 存在時**的完整 loaded service Capture，apply／restore 必先在 holder 存在時真驗回它；prep close 後回到 **prep 前**service manager absent 的 fixture 清理目標。後者不是更改／重寫 approved baseline，也不是聲稱 close 後仍符合那份 loaded baseline。

## 8. 正／負驗收與 Done

先增量測試；沒有此新功能 source 不因本設計重跑既有約22分鐘 matrix。

### Pure／custody／consumer（與 native 分開記層級）

* 正例：真 validator＋synthetic service bus 接受固定 absence／批准 template/drop-in，Ref 一次，typed service 十二欄＋完整 Environment／唯一 own Refs 穩定；同 deadline check 不 mutation；close 一次 Unref＋service 後序 GC／雙 negative。使用 service MainPID=0、template FragmentPath，避免 timer 假正例。
* pre-Ref 負例：正式／dev／另一 staging id／缺 metadata／caller 假 staging、非 root／zero owner／plain dict／錯 capture policy／bundle 未驗或換 inode、過期／NaN／bool deadline、任意 unit/path/command/extra key、service 已 loaded／N 已存在、未知 TemplateDropIns／shadow／pin drift／EnvironmentFile、完整 jobs 非空。Ref=0，無 child 或只有未 mutation 並安全 reaped 的 child。
* post-Ref 負例：pins 只在 disk 正確、真 Environment 缺／重複／錯值、service 適用欄錯型／timer 空 MainPID、nonempty Invocation／PID／cgroup、other-lane 缺 loaded pins、metadata/epoch/files/Refs race。不能 seal READY 或批准 baseline；記實際 partial，不清 gap。
* 隔離 consumer：candidate／正常 inspect 不呼 prep；未批准候選、prep policy／holder／sidecar 不能變 verified release／Permit／WAL outcome；apply／restore 原 envelope／baseline／coverage 全 gate 不變。normal apply 的原 manager primitives 不改；getter 計數與 prep Ref/Unref 計數分帳。
* 原 timer regression：原 timer/private peer 正例、private→真 service 原拒絕碼／managerCalls0、既有 `_reference_payload` 欄位與 allowlist 原樣；新 schema 不能從舊 `run_unit_reference` 越權進入。
* 原 audit 真資料案例：RO product FD 不列 writer；同 holder 加任一 writable repo FD／podcast/tools argv／product cgroup 必被原 audit 觀察並使 candidate busy；四 audit 不排除 holder。FD race、PID reuse、kernel lock、dangling marker 原拒絕保留。
* close/failure：foreign ref、job／property／Environment／epoch 漂移、最後 ListJobs 讀越 deadline 均 Unref=0；stale/foreign/wrong service UnitRemoved、雙 GetUnit 非 negative、reply timeout 均不 RELEASED，不重送；lost socket／parent death／child kill 精確記失聯，不能 retry acquire。
* sink：wrong owner／mode／device、symlink／parent swap／collision／partial fsync/readback、namespace Ref 送入正常 release consumer，皆拒絕；approved baseline hash/dev/ino不變。prep namespace 不能充當 source CI/review/provenance 原件。

### 真 staging 分層驗收（source／pins 通過後，由 root 原窗口執行）

1. fresh 身分＋既有 operator exact source/context證據、P4 前後保全；同 artifact；先有確實安全 before，再單一 service Ref 正／拒絕原件。
2. 真 loaded Service properties／Environment／Refs、完整 jobs／signals／Invocation／proc/cgroup／FS custody、N 仍 absent；真 candidate 全量雙 sample／四 audit。這一步不保證 COMPLETE，缺哪個 lane 就保留 genuine gate。
3. 僅當原 candidate 同 subject 人工批准、完整 CI／真雙 family release reviews 到齊，才沿原 fixed entry inspect/apply/restore；真走 N missing → file-only CAS → full after Boundary → 原 N Ref 分支。prep 不能計入 B3 新 N 成果。
4. restore 先回 immutable approved semantic、原 FD/inode 保全；再 service prep close／GC／雙 negative、reap、所有磁碟原件不變。D1 最後由既有 operator 關機並讀到 TERMINATED；stop request／關機不代 cleanup PASS。

**工程 Done：**上述精確 API/schema/source/tests/document、增量正負 consumer、差分 source review／repin完成，無新 driver／CLI authority；root 最後整合一次 frozen matrix／same-tree CI。**native fixture Done：**真 service prep＋真 audit／candidate及close證據齊。**whole B3／D1 Done：**另需正常批准／entry apply／restore與 N 原分支成功，不能由前兩者外推。

## 9. rejection／rollback／政策邊界與缺件

立即退件：放寬原 timer reference allowlist；繞私有 `_LoadBus` 當 operator入口；candidate 偷 Ref；新 wrapper／factory；preinstall N；disk pins 冒 loaded結果；忽略 busy／foreign ref／unknown jobs；改 SOURCE28／Capture／Permit／coverage／activation；把 prep sidecar 當批准；放掉 holder 才批准並假裝 baseline 未漂；close 新增任意 expected／deadline；失敗 finally kill／close 卻記 RELEASED。

回退按階段：

* 未 Ref：root 撤新功能使用／回已驗 artifact與pins，保留私有 refusal／partial 收據；不改產品檔。
* 已 Ref 尚未交易：僅符合 §7 的 own close；失敗留 HELD/LOST 與確切殘留，不剷 foreign lock/FD、不改 template/pins。
* 已進 B3：只走原授權 restore／HELD，不能以 fixture rollback 取代；holder繼續作前提直到原 restore真驗完，然後才清理。
* source rollback／D1關機不得擦除未知 manager partial、重建 approved baseline 或重設交易。若因期限/死亡無法正常 close，保留失敗；原受控 root 收尾可以止損，但不補簽原連線 GC 成功。

本方案**不需新政策裁示**：新增且明列 prep mutation 已在本輪設計許可內；原 B3「每 primitive 完整 Boundary／durable outcome」照常；prep另有自己全 before/after邊界，不能冒 approved Capture來迴避首次取得問題。若實作堅持把 prep 變成 B3 transaction primitive、又要求先有 approved baseline 才能 Ref，才會重新製造循環，那是錯接線，不是要求本人重批一般工程的理由。

若最後只有靠改政策才能取得正例，僅有兩個清楚取捨可交主責審：A 保留 N-missing／全 coverage，接受 native仍 pending、完成 source工程；B 明確改 B3目標為「先獨立預裝 N 再取基線」，承認失去這次 missing→CAS→Ref真主機驗證，才需本人對目標替換裁示。不得把 B 偷塞進本接受的 service-only prep。

**缺什麼：**新增 prep source／tests／exact operator library接線；真 installed template／全部 effective drop-ins／pins及其批准 bytes；fresh staging metadata／完整 idle/jobs與真 sealed holder cgroup/FD；Ref service 是否能穩定 loaded且GC的 native原件；其他十 lane loaded pins／完整 candidate與原 restore可回的 Invocation實證；同 subject Cloud release簽字及 final CI。文件所列 systemd255介面由主責已查，本 worker沒有額外網路驗證，介面存在不等於這個新 service prep 已通過。

### 建議主責驗收命令（新類別實作後；本 worker 未執行）

在非正式、正確非零 owner 的受審 checkout先跑：

```text
python3 -I -B scripts/friday-operator/test_native_unit_reference.py PureTests
python3 -I -B scripts/friday-operator/test_native_unit_reference.py StagingServicePrepPureTests StagingServicePrepCustodyTests
```

再由 root依原排程整合必要 consumer／一次 final matrix：

```text
python3 -I -B scripts/friday-operator/test_native_capture.py
python3 -I -B scripts/friday-operator/test_native_trust.py
python3 -I -B scripts/friday-operator/test_native_adapter.py
python3 -I -B scripts/friday-operator/run-checks.py
```

真 staging selector只用新受審 `StagingServicePrepNativeTests`，且須經上述 installed bootstrap／原 operator接線；不提供繞 bootstrap直接 source-tree root跑 mutation的命令。不跑未限 selector的原 NativePrivateTests（它有 Start/Stop），不在正式機跑測試。root記每案 raw log／exit／source hashes／manager counts／cleanup層級；新 source未完成不重跑正在進行的整包CI。

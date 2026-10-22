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

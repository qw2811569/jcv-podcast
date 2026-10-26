# NP-NATIVE-PARALLEL：P3 單一 job 三組子程序平行

**待 Root 全文讀完、封版與派送；本檔建立不等於已封版／已派／已接受。** 原 Pi／同一 Claude 的方案裁定為 ADOPT_WITH_MODIFICATIONS；此票是新執行方案，不重開舊 ci-preflight 的 source 或命令額度。

## Owner、來源與唯一產品範圍

你是本票 Codex Cloud 作者，不是唯一作業者；不要覆蓋其他 owner 的修改，不得另啟模型／重送 task／跨 repo 或操作 VM、metadata、controller、HOLD、billing、provider、Notion、Drive與通知。

產品 base 固定 `14a933e76e84c4115870e50f22d35fdccfac7fb5`（含已受審 hosted source）。Root 可附唯讀工單到新 seed，產品必須 exact 此 base。只允新增／修改以下 **4 檔**：

1. 新 `.github/workflows/podcast-desktop-preflight-native.yml`。
2. 新 `scripts/ci/podcast-desktop-preflight.py`：Python stdlib supervisor。
3. 新 `scripts/ci/podcast-desktop-preflight.test.py`：具名 focused selftests／static contracts。
4. 原 `.github/workflows/podcast-desktop-preflight.yml`：**只**將完整 `on` 區塊換成 `'on':` 下僅 `workflow_dispatch:`，其餘 bytes exact。退休後必為2472B／SHA256 `7924ac3fcb666b275bceeef3d39bbc963d165063e5f17f6fb3cfa452b1be72f7`；原 hosted source SHA `2cf7b354cf26db509318425f0a5444d597ccc61e25c832e1a0ed21a45e95d1d5`。不刪原檔、不改原 matrix／commands、不重送 hosted trial。

其他 runtime、tests、package、manifest、原 required4／M1／SOURCE28只讀。原7個CI/controller保護SHA見末表，始末必一致。不複製完整工作樹／歷史單集；不新增依賴／第三方action。另允本票具名證據目錄 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-parallel/`，僅commands／pins／完整stdout/stderr／receipts／final，不放產品副本。暫存 selftests 原件可放本票獨立 `/tmp`，但完整輸出須另保本票目錄與原生工具 transcript，final交回真路徑，不只摘要。

## 新票額度與封版

**最多4次dev驗證命令；封版後1次focused selftests/static final；原Pi1次由Root執行。** 作者不得啟真GitHub／VM／付費provider，不跑真三組Node suites或完整CI；原source接受、billing負件與舊票cap／UNKNOWN全保。

final 固定命令：`python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`。selftests須涵蓋本票supervisor與workflow static，不得在其中偷跑真12檔suite／外部服務。dev每次也交完整argv與實際執行清單，不能把驗證藏進「讀檔」繞過4次。每次記UTC／monotonic開始結束、PID、Python／Node實際版本、執行版四檔SHA、原7pins、完整stdout／stderr／真exit。負件逐次保留不覆寫；final前封版，命令之後零產品改版；final失敗即停。Root取完整diff與同task公開Conversation核raw，作者自述不代原件。

## 新 workflow

- 獨立名稱／concurrency prefix；push只限Root具名 `p3/desktop-*`／`review/desktop-*`，paths限tools/tests/package、兩 supplemental workflow及本新helper/selftest；可保pull_request／workflow_dispatch。新檔未在default時以feature push作首次入口，不能假設dispatch可用。
- **一個job**，labels固定 `[self-hosted, jcv-ci-1, jcv-podcast]`，無matrix、needs、跳過／continue-on-error；建議job40min、helper總deadline15min，保原unit50min及清理餘裕。不改原required4的任何內容或controller admission。
- 原 checkout@v4（fetch-depth1、persist-credentials:false）、setup-node@v4（24.13.1）、setup-python@v5（3.12）；`permissions: contents: read`。只一次 `npm ci --ignore-scripts --no-audit --no-fund`。
- 先記source／actual checkout SHA/tree、run/attempt/job與runtime版本；沿既有 `scripts/ci/p3-runner-readback.py` 真核self-hosted身份與50min。另記實際cgroup／可讀的資源facts；原AllowedCPUs6-7／MemoryHigh2G／MemoryMax4G與shared slice是**三組總上限**，不可改資源、借其他lane或抬heap過關。
- 再跑本新focused selftests，通過才呼叫新helper跑三組原suite。helper須真exit非零直傳job；失敗也輸出完整raw。`always()`只能用於保原件／清理，不能把測試失敗改綠。

## Python supervisor 必做契約

1. **閉合入口。** stdlib only；CLI只接受明確repo/output/deadline等本票必要參數，產品執行組別與argv固定如下，不開任意shell／command transport。Node以argv array直接 `subprocess.Popen`、`start_new_session=True` 成為可直接wait的真子程序，不經shell包測試、不eval。
2. **先核隔離再啟動。** 檢查12具名tests及其實際import／fixture使用的共享寫入、鎖、port、cwd。每組獨立work／TMPDIR/TMP/TEMP／output；checkout和deps共用只讀。優先絕對test路徑、各組cwd；若suite依賴repo cwd，必須以實碼證明其寫入全落各組tmp並在raw列明，不能因路徑不同就當可並行。真共享檔／固定port衝突是具名阻點，不改測試、不複製完整樹。原12檔直接文字census未見listen/process.chdir/detached:true，**這不代import closure證明**。
3. **程序與真平行。** 三組全部launch後再監督結果；每組記完整argv、PID／PGID／SID、start ticks、monotonic／UTC開始與wait觀察結束、真exit／signal。執行中至少一次OS snapshot核兩個真Node PID同時活躍、argv及start ticks相符，狀態非zombie；等待wrapper／虛構start不算。只有start/end的相交不夠，wait觀察時間不能冒kernel精確exit。不插sleep到真suite湊重疊。
4. **收齊、保首錯。** stdout/stderr各寫專屬檔避免PIPE滿死鎖；監督loop不因第一組nonzero丟另外兩組。全組exit均記；任一失敗令整體非零。獨立記primary failure／cleanup failures，cleanup不能遮原失敗；primary0但cleanup失敗也非零。缺資料／未知exit不能填PASS。
5. **signal／deadline／reap。** TERM/INT/HUP與總deadline須保原signal／124、精確TERM own PGID，有限寬限後KILL殘留，再逐一wait所有direct Popen。核PID/start ticks／PGID所有權，不用kill0／全域pkill。必要Linux `PR_SET_CHILD_SUBREAPER`只能在明確supervisor生命週期使用；只wait/reap已證自有PGID的adopted descendants，禁止waitpid(-1)吞別組／foreign child。記kill/reap結果與最後own groups無殘留。遇無法證明owner的PID不得殺，必須INCOMPLETE／非零。helper外還保原guest cgroup空／MainPID0／scratch與credentials清場原件，不能互相代證。
6. **完整raw可取回。** 每組stdout/stderr都列bytes／SHA，含空stream；結束前輸出閉合schema的有offset、chunk bytes、base64、總bytes/SHA之原件到GitHub log，另附完整receipt／group結果／cleanup。Root可下載原log逐塊重建逐byte核對，不能只tail／summary或清掉後說缺件。base14a repo未有既有upload-artifact action，**本票採log chunks，不新增第三方action或artifact付費依賴**。
7. **外部影響。** 不讀／傳credentials、不呼叫producer／真provider／抓料／錄音或發布writer；不改HOME等系統env。每個runtime output新建於本job RUNNER_TEMP內，模式0700；不刪任意既有output。source／12tests／protected pins始末核同版，OOM／競爭／timeout照實失敗，不提高上限或縮測。

固定三組，保原 `--test-concurrency=1` 及完整具名檔；不得glob、缺檔skip或filter：

| group | `node --test --test-concurrency=1` 後的固定paths |
|---|---|
| calendar | `podcast/tools/prepare-research-mainline-calendar.test.mjs` `podcast/tools/record-research-mainline-missed.test.mjs` `podcast/tools/lib/prior-debt-context.test.mjs` |
| desktop | `podcast/tools/lib/podcast-source-freeze.test.mjs` `podcast/tools/lib/author-resume-authority.test.mjs` `podcast/tools/ep65-writer-cap.test.mjs` `podcast/tools/ep65-writer-stream.test.mjs` `podcast/tools/ep65-writer-recovery.test.mjs` |
| receipts | `podcast/tools/run-cowork-handoff.test.mjs` `podcast/tools/run-podcast-inbox-job.test.mjs` `podcast/tools/cowork-receipt-freshness.test.mjs` `podcast/tools/lib/cowork-handoff-receipt.test.mjs` |

## Focused selftests／static 的最低真義務

測試透過可測的內部API供給有限synthetic child argv，不將任意argv放產品CLI。不得啟付費model或真12suite。至少：

- 三child受控barrier真重疊、各獨立tmp/output，完整原binary stdout/stderr能閉合chunk roundtrip（含空stream／跨chunk bytes）。這是synthetic證明，不能冒真Node／native驗收。
- 一組exit7而其他兩組0：三結果/raw都收齊、整體非零且primary7保留；early spawn failure也可清已啟own child。
- 總timeout與TERM/INT；child含孫程序、忽略TERM須KILL的case：direct及可收的own descendants真gone/reaped、無busy loop；foreign PGID child不被kill或reap，fixture自己另清。
- cleanup再次失敗／缺exit／缺raw／fake overlap或zombie snapshot均不抬綠；primary失敗身份保留。
- workflow static：single exact P3 job／runtime budgets／commands、不繞過原4；退休hosted exact SHA；保護7pins；產品diff只4allowlist。先compile新Python源，不為compile額外落pyc。

每個assert要有actual/error與原始程序證據，不只列case IDs。不得以synthetic green替真GitHub的billing／native接入／真Node重疊／完整12suite結果。

## Done、真trial與回退

作者只交SOURCE_CANDIDATE：4檔完整diff／封版SHA、4dev內各次raw、唯一final focused selftests/static結果、共享資源census及隔離選擇、有限positive/negative證明與剩餘缺件。未跑真suite／GitHub／VM必須明列，不能簽native／正式接受。Root原Pi1次審、Root接受後才push，先查自然run；**最多一次新native真trial由Root執行**。

原p3-wake掃此repo所有queued/in_progress/pending/waiting runs的合labels jobs，無workflow/job name allowlist，但labels不是授權：Root需核精確本票queued job、原HOLD／月額／pin再由原bootstrap接，不喚無關工作、不改controller。self-hosted也可能在runner0受account阻擋；source可行不代表一定啟動。原run40340522808與三job付款／spending annotation保原，不猜原因是哪一項、不重送hosted、不問本人付款。

真trial只有實runner／checkout、三真Node組的OS重疊、各exit/raw、cleanup及guest後續清場均可核，才簽本版supplemental結果。它不代原required4／M1／C14同樹、全產品normal、手機或formal。回退只撤新native workflow/helper/selftest自有commit；hosted自動觸發退休保留，避免又自動付費失敗。

## 原7 CI/controller始末保護pins

| path | SHA256 |
|---|---|
| `.github/workflows/podcast-ci.yml` | `fec9b0be246b8808be94f8a9ba7f917e09f3fa2f1a9735a205027bf41aa9cda5` |
| `.github/workflows/friday-operator-ci.yml` | `311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94` |
| `scripts/ci/p3-wake.py` | `a7add3d632396e9edfa25eae0f5a1e6288c15201f2afc55a7b3b5f564b681101` |
| `scripts/ci/p3-guest.py` | `6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb` |
| `scripts/ci/jcv-p3-ci-runner.service` | `f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e` |
| `scripts/ci/p3-runner-readback.py` | `ce88ce65fec74cffc2364ae0cc4590bc1b9a7184cc958b3303acb859ee153679` |
| `podcast/tools/friday-ci-contract.test.mjs` | `471df5f447347c482c9593e09490d22e754065640e0cae63bff360b84a274c65` |

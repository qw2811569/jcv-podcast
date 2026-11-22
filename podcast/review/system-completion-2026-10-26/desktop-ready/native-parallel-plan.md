# NP-NATIVE-PARALLEL：同一 P3 runner 內三組 supplemental 真平行

狀態：唯讀設計，尚未建產品、派 Cloud、啟 CI、操作 VM／controller／metadata。Root 決定是否封版派送；新工單不重開原 `ci-preflight` 的已封版 source／測試額度。

## 可行性與必須保留的未知

**source／既有 bootstrap 可行。** 一個 GitHub job 以 `[self-hosted, jcv-ci-1, jcv-podcast]` 進入原 P3 ephemeral runner，再於該 job 的同一 service cgroup 內啟三個 process groups。`setsid` 只隔離 Unix session／process group，不移出 cgroup；三組一起受原 `AllowedCPUs=6-7`、`MemoryHigh=2G`、`MemoryMax=4G`、`jcvextras.slice`、`TasksMax=4096` 與50min runtime限制。這是三組子程序平行，不是新增三個 runner／GitHub job，也不保證可得三倍速度。

實際執行仍 PENDING：GitHub 的 account billing 阻擋是否也會擋 self-hosted job，這次沒有實證；不能只因 labels 改為 self-hosted 就稱會啟動。Root 接受新 source 後以一次原生 trial 驗 queued→實 runner assignment→真 checkout→三組子程序。若仍在 runner0／steps空便拒絕，保同次 annotation，不反覆重送、不改 billing 或要求本人付款；合法 Cloud focused tests 可續做，但 GitHub/native 證據仍缺。

原 hosted 負件保留：source `14a933e76e84c4115870e50f22d35fdccfac7fb5`；run40340522808；jobs121633661476／121633661971／121633662457均 runner0、steps空。annotations 明示 `recent account payments have failed or your spending limit needs to be increased`。這些是啟動前失敗，沒有跑過三組測試，也不能記成測試 RED 或平行完成。原件在 `ci-readback/hosted-trial-*`。

## 既有 wake／guest 是否接新 workflow

真讀安裝中的 `/home/chenkuichen/.local/share/jcv-ci-control/wake.py`：載入 `per-repo-20261017-g1/p3-wake.py`，在原 wake.lock 內呼叫其 `guarded_demand`／`admit`。本次沒有執行 wake.py 或任何 serial／VM 操作。

- `p3-wake.py:18–42`：掃 `qw2811569/jcv-podcast` 的 queued／in_progress／pending／waiting runs與其 latest jobs；只核 queued 和 labels集合：必含 self-hosted／jcv-ci-1／jcv-podcast，其他只容 linux／x64。**無 workflow 名、job 名或 event 名 allowlist**；新 workflow／新 job 不需新增 controller 路由。
- `p3-wake.py:102–138`：保既有 lane HOLD、當前活躍 worker、不替換 busy runner、guest/register/version pins。安裝中 p3-wake SHA `a7add3d632396e9edfa25eae0f5a1e6288c15201f2afc55a7b3b5f564b681101`；guest `6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb`；register `e0b6451b1975b4d754764ff18c161e035a91f5ffe5bf82b30b2c5d36e67b734f`，均與 R2 source相符。
- 外層 wake.py 保額外 lane 的月累計 `<200h` admission門、原 global HOLD／身份／90s boot age，原 guest 保30GiB admission／15GiB低水位門。新工單不放寬任何一項。
- 本次只讀發現 root `wake-stop.json` 與 module自有 `p3-hold.json` 均 absent；這是讀檔時快照，不代試跑當下 admission。
- `p3-guest.py:66–110` 沿原 clean→register→systemctl start單一service；結束依 `:190–208` 做 runner-ended／clean。`clean` 要 MainPID0、cgroup空，才清 scratch／credentials。job內 cleanup與原 root supervisor清場各自驗，不能互相代證。

## 新工單產品範圍與 hosted 退休

Owner：新具名 Codex Cloud 施工單位；Root／原 Claude／原 Pi審核。你不是唯一作業者，不回退其他人的修改、不再派模型／Cloud、不改外部checkout。

產品 write allowlist 只有兩檔：

1. 新 `.github/workflows/podcast-desktop-preflight-native.yml`。
2. 既有 `.github/workflows/podcast-desktop-preflight.yml` **只退休自動觸發**：刪除 `on.push` 與 `on.pull_request`，保 `workflow_dispatch`、原 matrix／commands／hosted route／scope標示。原14a source與billing負件保Git歷史；不刪檔、不把hosted改叫native、不增 fallback自動重試。如此後續source push／PR不會再自動產生同billing失敗。

既有 `.github/workflows/podcast-ci.yml`、`friday-operator-ci.yml`、M1、SOURCE28、runner／controller／metadata、package/tests/runtime manifest都是只讀。工單的新dev/final／Pi額度須由Root在派送前具名，不借原 `ci-preflight` 的剩餘或未知次數；這份設計尚未消耗其 source／測試額度。

## 新 workflow 固定 shape

- 新獨立名稱／concurrency prefix，例如 `podcast-desktop-preflight-native-${{ github.ref }}`；push限 Root具名 `p3/desktop-*`／`review/desktop-*`，paths限 tools/tests/package及兩 supplemental workflow；可保 pull_request／workflow_dispatch。新檔未在default時，以feature push作首次入口，不假設dispatch一定可用。
- **單一 job `parallel-contracts`**，原P3 labels；不加matrix、needs、if跳過或continue-on-error。建議 job40min，三組各15min supervisor deadline，保50min原unit和清理餘裕；不改原required四job的45min。
- 原 checkout@v4（fetch-depth1、persist-credentials:false）、setup-node@v4 24.13.1、setup-python@v5 3.12；只做一次 `npm ci --ignore-scripts --no-audit --no-fund`。
- setup後讀 `scripts/ci/p3-runner-readback.py`，傳原 `P3_RUNNER_ENVIRONMENT=runner.environment`，保自有 native身份／50min讀回；另只讀記self cgroup、AllowedCPUs／MemoryMax等實際可讀欄位。讀不到就記缺件，不冒資源已驗，不修改cgroup或環境owner設定。
- 獨立raw目錄放本job的 `RUNNER_TEMP`，模式0700，名稱含run ID／attempt；不寫canonical／歷史集數／persistent caches。全組共用唯讀checkout及單次deps，每組自己的輸出與臨時目錄。
- 三組保持原12具名檔與完整命令、不filter／skip；後續新helper tests只在相關source accepted後由Root具名追加。

| 組 | 固定 argv（每組單獨完整執行，無eval／動態glob） |
|---|---|
| calendar | `node --test --test-concurrency=1 podcast/tools/prepare-research-mainline-calendar.test.mjs podcast/tools/record-research-mainline-missed.test.mjs podcast/tools/lib/prior-debt-context.test.mjs` |
| desktop | `node --test --test-concurrency=1 podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/lib/author-resume-authority.test.mjs podcast/tools/ep65-writer-cap.test.mjs podcast/tools/ep65-writer-stream.test.mjs podcast/tools/ep65-writer-recovery.test.mjs` |
| receipts | `node --test --test-concurrency=1 podcast/tools/run-cowork-handoff.test.mjs podcast/tools/run-podcast-inbox-job.test.mjs podcast/tools/cowork-receipt-freshness.test.mjs podcast/tools/lib/cowork-handoff-receipt.test.mjs` |

這是3個suite group，不把test imports帶出的cases或footers相加稱unique/native E2E。3組同時保原test-concurrency1；不改斷言、時鐘、環境來強制通過。

## Shell supervisor 必做契約

以下是新source施工義務，尚無實作或驗證：

1. **先準備，後一次放行。** 父shell採無job-control模式，三個固定argv各由 `setsid` 的自有wrapper啟動；存真 `$!`、PID／PGID／SID／`/proc/<pid>/stat` start ticks。wrapper先記ready並等待同一release barrier；Root須真核setsid存在和PGID身份，不把不存在工具當零執行。父親看到三組ready才放行，避免第一組跑完才啟第三組。
2. **wrapper真正等待其Node child。** 每組記Node真PID、完整argv、UTC與monotonic開始，分流完整stdout／stderr；對真Node PID用 `if wait ...; then rc=0; else rc=$?; fi` 保留exit。結束時間由該組在Node完成後立即記錄，再退出原rc。父shell稍後逐一wait的時間只能叫collection time，**不得當test end而造重疊**。
3. **父shell收齊三個結果。** 不能因第一個nonzero受 `set -e` 提前跳出而丟其餘結果。每組真exit／signal／timeout各記，正常suite失敗不取消另外兩組；最後全0且記錄完整才可整體0。任何缺end／unknown rc／解析失敗是INCOMPLETE或非零，不補成PASS。
4. **有界timeout與signal處理。** 父shell用monotonic deadline監督三組；超時精確標124並只處理該自有group。TERM／INT／HUP／EXIT裝trap，先保原primary status，再對已驗PID/start-ticks/PGID的自有groups TERM，有限寬限後對仍存活者KILL，再對所有直屬wrapper PID逐一wait/reap。禁止 `kill 0`、pkill模糊name或殺共享runner。trap不得遞迴、遮原失敗或讓cleanup成功把原failure變0；primary0而cleanup失敗也須非零。
5. **wrapper signal cleanup同樣要reap自己的Node。** parent group signal不能讓wrapper先退出而漏Node終態。wrapper與parent的trap分工需實作並驗證，非直屬孫程序不能靠父shell的wait宣稱reaped；正常完成後檢查三自有PGID無殘留，並保原guest後續cgroup空／MainPID0／credentials及scratch清除原件。因unit kill而中斷時記真缺件，不宣稱內部cleanup完成。
6. **真平行證據。** 除各組獨立start/end，父shell須在執行中取得一次至少兩組真Node PID同時活躍的OS snapshot（PID、PGID、start ticks、argv、monotonic採樣），不能只把等待release的wrapper當測試已跑。若有組過快而無重疊證，就記PARALLEL_NOT_PROVEN；不插sleep到測試延長來湊證據。
7. **完整raw出job再清。** 每組stdout/stderr獨立檔，保bytes與SHA；退出前無論suite成功或失敗都送入GitHub logs。可用閉合schema、帶offset與總SHA的分塊base64輸出原bytes，避免混流與單行過長；Root下載job log後逐塊重建、核SHA，才可稱raw已保。不能只印tail／摘要、或等guest清scratch後才說原件遺失。這樣不新增artifact action／hosted付費依賴。
8. **source／資源同版。** 記source head、actual checkout SHA/tree、run/attempt/job/runner身份、Node/Python版本、12tests與新兩workflow的SHA、父cgroup。三組都繼承原資源上限；OOM、資源競爭或15min超時照實FAIL，不能抬上限／換其他lane／減測試。

有意義的作者驗證至少要含：shell靜態語法與固定argv／protected pins；無付費provider的有限synthetic supervisor案例（3組正常、其中1組非零但其餘仍收齊、TERM/timeout含子程序的kill/reap與primary保留）。這是新supervisor的驗證，需Root在新工單列精確命令上限、原始streams與封版final；不能把舊2dev/1final任意搬來或把一次wrapper內藏無限迴圈。

## Root 接受source後的原 bootstrap／真trial順序

1. 核新兩檔diff：hosted只退自動events、新native只有一job；其他owner source／原7protected CI/controller bytes不變。封版新commit/tree、原Pi實審及Root判決後才push具名feature；這次設計未代為派送。
2. push同時讓新native workflow自然觸發、舊hosted不觸發。先查自動run，勿再dispatch重複一輪；保新run/job IDs、head／checkout及精確labels。
3. 既有wake下一輪自動掃新queued job；若VM停止依原機制開機，保90s boot-age／identity／monthly／HOLD／guest pins；既有原P3 active job自然完成後才接此單一job。**不需要**新增VM／runner／metadata／controller部署，不清HOLD、不直接systemctl代入。
4. 真job內先核native runner，再看三group完整腳印；只有真Node重疊snapshot、獨立end、全raw與wait/reap證都成立才簽本版 supplemental parallel PASS。至少一組nonzero時保其primary，仍交其他兩組結果；GitHub job終態必須failure。
5. Root用GitHub原API/log、完整group receipts與guest清場收據簽範圍；source narrow接受、native supplemental測試接受、原required4／M1／C14同樹／手機／formal各分帳。這次不借改workflow越過原native產品驗收。
6. 若GitHub仍在runner0被account擋、或已有原HOLD／月額／身份漂移阻擋，保具名原件停本trial，續作其他Cloud工程；不用重派同job或問本人付款當排程器。

## 退件與回退

越write scope、刪改原required4/M1／runner、跨owner／共享PID kill、缺組或吞exit、wrapper待機被當平行、父wait晚時間被當test end、raw未保存、cleanup遮primary、未真執行便稱PASS，均退件。

回退限新native workflow的自有commit；hosted自動觸發退休保留，避免回退立刻再觸發已知billing失敗。舊hosted source窄接受、原run40340522808負件及所有其他票 cap／UNKNOWN維持原樣。

# NP-NATIVE-FINALIZER：正常／例外共用唯一有界收尾

**準備稿，Root全文讀／封版後才派；目前未派、未接受。** 先讀原Pi `triad/ci-native-corrective-source-review/report.md`及`ci-native-corrective-root-audit.md`。原Pi已SOURCE REJECT／0trial，不藉外層cgroup改Done。

## Owner／seed／scope／額度

新Cloud owner不是唯一作業者；不回退他人、不另派模型/Cloud；GitHub/VM/controller/metadata/labels/資源/provider/憑證/外部checkout只讀。

Root封未接受corrective tree `07f3ac22da56e59e83d7ceabd0bee71726899410`作本票input，其他runtime沿accepted14a。此tree不因作起點變accepted。先逐byte核Root真seed/manifest的兩源與readonly pins，不讀main dirty補料。

產品**只改** `scripts/ci/podcast-desktop-preflight.py`與`.test.py`。原兩YAML、7CI pins、required4/M1、package/manifest、原固定12Node檔/argv與workspace全只讀。證據僅Root具名新prefix `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-finalizer/`，保完整construction raw；不複製整樹/歷史集數、不造stub或新依賴。

本新票**最多3dev＋封版1次focused final＋原Pi1次由Root執行**。原首票4dev/final、corrective3dev/final、17PASS/RED/UNKNOWN全保，不覆寫或歸零。final固定 `python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`，原17methods與實質斷言全保、全部真跑，不skip/filter/continue-on-error；新增case不能只列ID。final前freeze，之後0產品改版；final RED停。作者0真Node12suite/GitHub/VM/provider trial，Root僅在source接受後決定單次native試行。

每次保完整argv/stdin、PID/UTC/monotonic/runtime、執行版/readonly pins、stdout/stderr原bytes/SHA/footer/exit。負件逐次保，不藏多輪或把驗證稱read。

## 唯一收尾API與資料流（本票具體方案）

在helper內實作一個內部API，例如：

`finalize_owned(runs, baseline_foreign, *, deadline_monotonic, term_grace_seconds) -> {direct_results, adopted_reaps, residual, unknown_adopted, actions, failures, complete}`。

名稱可循慣例；runs保真Popen、PID/start ticks、owned/provenance/streams，不收caller bool當authority。正常/signal/timeout/spawn/I/O最後只走同一finalizer一次，禁第二套exception cleanup。

1. 啟動前保存baseline foreign身份；direct children以真Popen／start_new_session記PID/PGID/SID/start ticks。`discover_owned`可讀一份固定OS table；擴展parent edge前必核**同次table parent PID＋start_ticks匹配saved identity**，provenance記parent identity與child identity。僅ppid整數在歷史owned內不足以收編。未知不收編、不殺、不reap且結果非零。
2. main try只負責launch/monitor並保存第一個primary（group／signal／timeout／exception）。後續I/O、cleanup、raw或receipt錯誤一律secondary，不重寫已有primary。未來要輸出的groups從已啟runs統一產生，不只在正常路徑append。
3. finally呼叫共用finalizer：刷新可證own tree，按PID/start ticks有界TERM→必要KILL，direct Popen逐一wait；對已證own、已被收養且身份仍匹配者逐PID waitpid。只操作自有身份/PGID，不用kill0／模糊pkill／waitpid(-1)。setpgrp／setsid不讓已記own身份逃出管理；foreign及不可確證者不碰。
4. 在同一deadline內反覆wait/reap與OS census，直到全部可證own gone/reaped，或明列失敗。最後必產direct results、adopted waitpid結果、own residual及unknown adopted；waited0、未知exit、殘留或缺census皆INCOMPLETE／非零。每個失敗另記，不跳過其餘runs。無法證明foreign歸屬時不能用「同帳號／新PPID=self」殺它。
5. finalizer返回後，**每個已啟group**收可得stdout/stderr及真結果。單stream讀失敗不放棄其他stream；空stream是原bytes0，缺檔標缺件，不能空groups代完成。逐組raw/proof不足使整體非零；primary非零不被cleanup成功洗綠，primary0但cleanup/proof失敗仍非零。
6. 成功與所有失敗都走同一完整frames出口：六stream原bytes＋receipt自身閉合chunks/offset/長度/SHA/END。可得raw、PID/snapshot/exit、完整finalizer結果、primary/secondary/pins都可由實際job log重建。寫receipt檔失敗不能攔掉log出口；stdout自身失效如實INCOMPLETE/非零，不造成功。保現有frame corruption/roundtrip斷言。

## Dev1先跑真OS主鏈

新增下列兩個具名methods；**dev1先用**：

`python3 -I -B scripts/ci/podcast-desktop-preflight.test.py SupervisorContracts.test_finalizer_real_normal_and_monitor_fault SupervisorContracts.test_parent_edge_identity_pin`

第一method明列有限cases：normal／monitor-fault × setpgrp／setsid。每case同一套真3child barrier，其中一組先產孫程序；必握手等**真discover provenance已記parent/child PID/start ticks**，才准孫程序換PGID/SID。不得手塞owned、mock Popen/wait/kill、用sleep猜已觀察，或把等待wrapper當真重疊。observer可只讀真狀態、控制fixture barrier並注入窄monitor OSError，不得改權限/驗證結果。

- normal：三direct exit0、OS重疊、log重建、own direct/adopted真wait/reap、最後residual/unknown空。
- fault：同樣先有已記provenance孫程序，再注入monitor錯；首primary真保、direct wait與孫程序實際waitpid成功，最後census可核，group raw可得或明列缺件。baseline foreign真仍活、身份不變且fixture自己可wait；fixture只清自己已知程序，不能替supervisor掃殘留後宣稱其完成。

第二method只用有限process-table資料：parent PID相同但saved/current ticks不同必不收child、不授signal/reap；matching ticks正例仍可收、provenance含parent ticks。不得製造真PIDreuse或對fake PID發signal。

dev2/3可跑完整17＋新增；原mkdir/open/monitor/raw/pins/receipt/secondary-cleanup皆穿同finalizer，禁空groups假assert。加group7先失敗、之後raw/receipt再錯的case，確認第一primary7仍在。現有完整launcher-snapshot/native workspace若實際selectedsuite需要，照Root原件核SHA保全，不造空設定或skip。

## Done／退件／回退

交兩產品exact diff/封版SHA、每次raw、第一dev的真OS normal/fault與foreign/identity證、唯一final全部17＋新增實際footer、共用finalizer單一路徑行號、每根因的actual/assert/receipt對證。保原Git fixture與完整frames修復。

Root/Pi接受source前0native trial；接受不證account放行或required4/M1/C14／手機／formal。hosted負件、trial0與舊cap保原，不問本人付款／重複授權。

退件：再寫兩套cleanup、漏direct/adopted/census、缺parent ticks、unknown仍GREEN、foreign被操作、raw缺卻冒完整、吞首錯／移原斷言、超scope或封後改版。回退只不採新兩檔delta，所有舊source／證據／退休hosted與未接受狀態保留。

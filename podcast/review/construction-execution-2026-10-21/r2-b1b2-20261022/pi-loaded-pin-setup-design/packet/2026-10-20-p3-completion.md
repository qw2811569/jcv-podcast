# P3 製作系統施工清單與驗收計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. 本人已指定由主責 Codex 派工、Codex **雲端對話**作為子代理平行施工，主責與 Pi 審核；沿用此方式，不重問執行模式。

> **2026-10-21 補正：本人 2026-10-20 原話逐字保留：**「你跟pi研究下工作順序與測試方式還有完成的定義，給我一份施工清單，你可以用你的雲端對話，開到你覺得合理的數量，你的token還有非常多，當作你的子代理，你這邊當作派工單位，你跟pi負責審核」。先前將此縮寫成「Codex 子對話」，遺漏雲端執行要求；本機 launcher／Pi 執行不補簽為雲端對話。補正與實際 Cloud 派工收據見 [cloud-parallel-dispatch.md](../../../podcast/review/construction-execution-2026-10-21/cloud-parallel-dispatch.md)。

**Goal:** 把既有候選收斂成 EP65 手機雙稿與週五自動出卡兩個可獨立驗收的交付，讓 EP64 錄後待辦有明確續接與停止點。

**Architecture:** 使用同一份來源與證據基線，功能工作可分線，package／manifest／workflow／正式寫入由主責單一整合。EP65、Friday 分成兩個候選版本；每個版本固定最終 Git tree，完成該版完整 CI、測試機與正式驗收，保留各自完成狀態。

**Tech Stack:** Node.js、Python、GitHub Actions、systemd、既有 P3 製作程式、P2 手機 adapter、Notion／Telegram 原入口。

**Spec:** 本次本人指示、repo AGENTS.md、podcast/cowork-workflow.md、podcast/episode-workflow.md、podcast/review/claude-app-skills-pilot-2026-10-16/OWNER-DECISIONS.md；[本輪證據基線](../../../podcast/review/construction-plan-2026-10-20/context.md)。

**日期與範圍：** 2026-10-20，Asia/Taipei。這份交付是施工計畫與審核收據；本輪沒有實作產品、重跑 CI、啟停 VM、部署或寫外部節目頁。已做的是唯讀查證、三個 Codex 子對話研究及 Pi 審核。最新核對時間以 baseline.json 與各收據 queriedAt 為準。

## Global Constraints

- physical repo 是 /home/chenkuichen/app/jcv-podcast。開發 jcv-code-dev、專用 CI jcv-ci-1、測試 jcv-staging、正式 writer jcv-dev 分開驗收；共用環境 revision79 check PASS 不是 VM 現況證明。
- EP65 沿本人已選「雲端製作、手機入口、同一包 A/B、各最多修一次、本人選稿」；本人只需補私人設定、實際選稿與錄音／發布決定。
- 錄前依當集完整 recording gate 與真內容審核；正式卡、recording binding、最終逐字稿及 release gate 留錄後。手機產品要求的稿件 Notion 交付另驗，不把最終發布成品強加成錄音條件。
- P1/P2/P4 checkout 只唯讀。外部修改交原 owner，P3 保留提案與交付收據；外部依賴不藉由修改 P3 gate 迴避。
- EP64 R6 已按本人裁示停止，保留原卡、音稿、Firstory、binding、交易與已錄已發布事實；不得重開舊 namespace／重設輪數／刪鎖來補驗。
- 現有 Claude 簽字只沿用 byte exact 的 source 及依賴。主責與 Pi 是共同審核；如實際同模型，不標成獨立跨模型簽字。需要真跨模型的內容／工程變更依原規則僅審差分。
- 不復活 vllm-sr CPU 試跑；這條實驗已結束，與產品交付分開結案。

## Review Focus

1. 已取消的 job 被當作仍 queued、來源綠燈被套到另一個 tree：A1、C1 必須驗 annotation、run/attempt/checkout tree。
2. PR13 的 EP65 trigger/tests 被 PR19/27 workflow 整份覆蓋，或 manifest 少 runtime imports：C1 驗語意聯集與負向漏檔案例。
3. A/B 重交、標題或 self-review 修改偷增修稿額度；舊 nonce／舊 gate 仍可選稿：A2、D1 驗真普通入口與真人確認。
4. SYNTHETIC operator 綠燈冒成正式部署能力，或 source 50min 冒成 loaded 50min：A1、B1、D2 分別要 native consumer 與原生 unit 讀回。
5. 週四 NOT_DUE 被記為 blocked、重複告警；卡片發布紅燈倒灌錄前：B1、D3 同驗真時間語意與兩條完成線。

## 現況修正與交付邊界

| 工作 | 本輪證據 | 仍缺 |
|---|---|---|
| CI | run39150976289、39157754923 的 annotation 均明示 awaiting a runner for 24h0m0s；runner_id=0、steps=[]，目前 repo runner 清單為0 | 恢復控制器後查 CI VM/native runner，再建立受控新 attempt；舊 cancelled run 已終局 |
| 喚醒控制器 | 在開發機 chenkuichen 的 user systemd；jcv-ci-wake.service 每60秒執行 ~/.local/share/jcv-ci-control/wake.py；先 gcloud describe 再看 GitHub 需求，目前 failed/gcloud rc1 | 本人原主機重新驗證；環境 owner 原生讀回。不能據此宣稱 CI VM 本身故障 |
| EP65 | PR13 既有專機 CI success；未合併的後續 PR23/25 含 writer 容量／續行修正 | 同版整合驗證、P2、私人 Drive/app/OAuth、真 A/B、手機採用與 Notion |
| EP64 | 三組12張及 ZIP 本輪逐 SHA 全同；development 交付 DONE、formal:false | 正式卡收據／合法 adaptation／ASR 升格及同頁 Notion；不重開已停止 R6 |
| Friday | PR19 主程式既有 CI 綠；PR26 是28來源的 SYNTHETIC 工具 CI 封包；PR27 補結算／ops讀回 | 可信 native 入口、最終合版 CI、容量備份、部署、自然時間與到端 |
| bug 總帳 | 73項／9已驗／64未驗；這是問題驗收分布，不是專案完成率 | 人工核對截至10/19 03:18，19份後續來源漂移須重核；不能以文件排程更新當驗收 |

原件：[CI研究與8份原生收據](../../../podcast/review/construction-plan-2026-10-20/ci-report.md)、[流程研究](../../../podcast/review/construction-plan-2026-10-20/episode-flow-report.md)、[整合與總帳研究](../../../podcast/review/construction-plan-2026-10-20/ledger-integration-report.md)。

## 工作順序與派工

主責同時最多三條 Codex 功能／查證線，另由 Pi 審核。每個子對話擁有自己的分支或精確檔案包，不能覆蓋其他線。正式部署窗、共用 manifest/package/workflow 的修改只由主責操作。

~~~text
S0 固定來源、ledger、未驗映射
 ├─ A1 控制器 → CI VM → P3 runner 恢復
 ├─ A2 EP65／P2／私人設定預備 ──────────┐
 ├─ B1 Friday 主程式／ops ─────────────┤ 可平行研究、施工
 ├─ B3 native執行邊界（A1交件後接槽）─┤ 不把測試封包當正式
 └─ B2 EP64 錄後封存／合法續接 ────────┘ 不擋新集內容
                    ↓
C1-M1 EP65最小合版 → 專用CI → D1測試機手機 → D2正式部署
                    ↓
M1 手機產品可用 ／ 10/21當集稿件可錄，各自簽收
                    ↓
C1-M2 Friday合版（B1+B3，保留已上線M1）→ 專用CI → D1/D2
                    ↓
D3 10/23自然排程、真圖卡、21/22通知 → Z0關帳交接
~~~

GCP 尚未恢復時，S0、功能修正、PR 相依整合、負向測試、測試腳本與 private config 問題整理仍可做；VM 原生讀回、完整新 CI、測試機及正式操作停在其實際依賴。不要把等待登入重派成另一輪工程。

**來源採用分兩批：**

- M1 最小來源為 PR25（含13→23→25）與 P2 PR5 的已批准交付；不要求先併 PR15/19/22/26/27。PR25 新差分仍要審與新 CI，不能借 PR13 的舊綠。
- M2 使用 PR27（含19）與 PR26；26、27 為19的 sibling。若 M1 已部署，M2 從其已接受版本接合，保留 EP65 全部功能與測試。
- PR13 與 PR19 主要碰撞在 podcast-ci workflow、vm-runtime-manifest、run-podcast-delivery-job；PR15 還碰 manifest／audience-tone-contract。共用檔案由 C1 主責語意合併，禁止整份挑某支覆蓋。
- EP64 PR15 僅承接受審五檔修補；不把其帶 R6 的整體 base 當可直接部署版本。

規劃中的隔離候選根分別為 /home/chenkuichen/app/jcv-podcast.worktrees/p3-ep65-completion-20261020 與 /home/chenkuichen/app/jcv-podcast.worktrees/p3-friday-completion-20261020；施工時才沿 worktree skill 建立，先證不存在／無 owner，不改目前 dirty 主工作樹。

## S0：固定基線與73項分流

**Owner／檔案：** 主責 Codex；podcast/review/bug-ledger.json、bug-ledger-summary.md，以及本輪 baseline.json、ledger-package-map.json、execution-status.json（施工時新增）。原 ledger 維持唯一編輯源，不重建另一套權威總帳。

**依賴／介面：** 無登入依賴。輸入三線報告與目前 GitHub PR metadata；輸出兩批來源清單、每項 issue 的主責包、狀態與指向原件的證據。

- [ ] 保存本機 HEAD／dirty／untracked、每個來源 PR head/tree/base、原審核和 CI；標清來源是正式、候選還是歷史。
- [ ] 64項未驗每項只設一個主要施工包，可以列相關包；9項已驗保留原證，不無故翻修。
- [ ] 修正 CI queued 等過時敘述時附原 annotation 與新查詢時間；未重驗內容不升為已驗。
- [ ] 主責與 Pi 核 ID 全覆蓋、無重複主 owner、依賴無環；關鍵 source hash 改變只退回受影響格。

**Done：** 73個 ID 完整分流、來源精確、M1/M2範圍固定、外部 owner／真人缺件可單獨等待。**退件：** 把9/73寫成產品完成率、把64項全列為 EP65前置，或以摘要重產當人工已驗。**回退：** 撤本包錯誤狀態投影，原始證據不刪。

## A1：恢復專用CI整條鏈

**Owner／檔案：** CI Codex 線查證；環境 owner 負責開發機 ~/.local/share/jcv-ci-control/wake.py、jcv-ci-wake.service/timer 及 CI VM 的既有受控 status 通道；P3只修改自己的 .github/workflows/podcast-ci.yml、friday-operator-ci.yml、scripts/ci/。P1 控制程式不在 P3 直接修改。

**依賴／介面：** S0；本人在原開發機完成既有 GCP 重新驗證題。輸出 CI native status、runner/job/checkout/cleanup 收據供 C1。

- [ ] 先保留兩 cancelled run 的 jobs／annotation。它們已因24h等不到runner終止；恢復後允許同 source 受控新 attempt，不續等原 run，不反覆送同題。
- [ ] 以明確 account/project/zone 查 jcv-ci-1 身分與狀態；接原自然 wake。只有必要 metadata 可讀後，才查 boot／runner factory／quota／hold／Worker，逐段定位。
- [ ] P3 runner exact labels 必須是 self-hosted、jcv-ci-1、jcv-podcast；OS user jcvp3ci。測試主機不借 runner21，也不混用 p3 label。
- [ ] 環境 owner 由 CI 原生通道讀 systemctl show jcv-p3-ci-runner.service 的 RuntimeMaxUSec、FragmentPath、DropInPaths，確認實際 loaded 50min（3000000000微秒）。若固定 status 沒欄位，交環境 owner 做受審唯讀擴充，不在開發機查同名 unit 代簽。
- [ ] 保存新 boot、GitHub runner 接單、Set up runner、checkout tree、完整 job success 與原生 cleanup；清除 scratch／registration、無殘留 Worker/PID/cgroup，free-space／服務狀態讀回。
- [ ] 每次受控投遞前寫定admission_deadline＝投遞時刻＋10分鐘；兩個60秒controller輪詢無進展即診斷，10分鐘仍無Set up runner就停止再投、封controller/VM/registration/既有Worker狀態交owner。不取消已排job、不停別人Worker；若已有合法工作佔槽，標WAITING_CAPACITY，不宣稱VM故障、不自動延長截止。

最低查證命令（只在正確 host／owner 入口執行；查詢不等於啟動）：

~~~bash
gh run view 39150976289 --repo qw2811569/jcv-podcast --json headSha,status,conclusion,jobs
gh run view 39157754923 --repo qw2811569/jcv-podcast --json headSha,status,conclusion,jobs
gh api repos/qw2811569/jcv-podcast/actions/runners
systemctl --user show jcv-ci-wake.service -p ActiveState -p SubState -p Result -p ExecMainStatus
gcloud compute instances describe jcv-ci-1 --account=joyce.lee@cctech-support.com --project=jcv-code-dev-20261005 --zone=asia-east1-b --format='json(id,name,status,machineType,lastStartTimestamp)'
~~~

**Done：** 分別取得控制器恢復、CI VM、新 P3 runner、當版完整 job 與 cleanup 五段證據。**退件：** 只有控制端登入成功、metadata/source寫50、runner online或一個step綠。**回退／停點：** 原設定或 controller 改動失敗由環境 owner 回退；無登入／VM不可讀就保留 blocked，不改正式機。

## A2：EP65最小產品與私人設定

**Owner／檔案：** EP65 Codex 線負責 podcast/tools/ep65-flow.mjs、ep65-flow-adapter.mjs、ep65-candidate-consumer.mjs、ep65-app-intake.py、ep65-distribution.py、ep65-package-proof.py、相應 .test 檔，以及既有 lib/author-resume-authority、production-lock、run-podcast-delivery-job。P2 owner（Pi工程線）只交其 PR5 已批准 adapter／登入／supervisor；主責整合 package／manifest。

**依賴／介面：** S0；可與 A1/B1 並行。輸入原生凍結包與正式 Skill、可信 P2 actor；輸出 candidate、gate、selection、adoption與draft Notion receipt。本人原題只收 Drive資料夾網址、app/Drive是否連接；OAuth留原主機，不把登入碼交給agent。

- [ ] 先接 PR25 的既有修正，完整保留 PR13/23 來源；收據容量與busy後續行只修其真缺口，不重寫流程。
- [ ] 提前完成 private folder/app連線、候選 Notion DB隔離、host-local OAuth／config／P2 supervisor 預備；init 的 writer/consumer/appIntake 必須首次合法配置，不 null-init後手改。
- [ ] 真 producer 資料到齊才 freeze/proof/Skill/init；A捕正常author原件，B收app真三原文。同包同版，各臂最多一次修稿；改標題、自審與重交共用額度。
- [ ] 兩臂皆跑同一完整 gate。修改 subject/focus、重出卡若影響當版 gate/nonce/selection，必須失效；未通過不能代本人選。
- [ ] 手機本人選定及確認後受控採用；正式 root重跑錄前 gate，原 podcast 程式同步同集 Notion 並全文讀回。
- [ ] 受控回退只在當版 SHA 全符時撤回本次採用；後續本人修改存在就停止，不盲蓋。

~~~bash
node --test podcast/tools/ep65-flow.test.mjs podcast/tools/ep65-candidate-consumer.test.mjs
PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/ep65-flow-integration.test.py
PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/ep65-app-intake.test.py
PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/ep65-distribution.test.py
PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/ep65-package-proof.test.py
~~~

**正／反例：** 同包兩稿當版可採用；stale subject/第二次修稿/假PASS/錯DB/未授權actor/未知workspace修改/超時子孫殘留/缺研究與原始回審均拒絕。**Done：** A2工程收據交齊、最終tree已送C1；M1產品可用還須D1/D2，當集可錄另依下方定義。**停點：** 私人設定／真包缺失只等待該項，不重跑已綠工程。

## B1：Friday主程式、普通入口與通知

**Owner／檔案：** Friday Codex 線負責 podcast/tools/run-friday-cards-job.mjs、lib/friday-cards-*、run-podcast-card-job 的結算與 lib/production-ops-friday-receipts、相關普通入口 tests；PR27 reader差分由該線接回。scripts/friday-operator/ 是 PR26 的測試封包；正式 native adapter 由主責／環境 owner 另列受審檔案包，不能把 nativeAllowed:false 直接改成 true。

**依賴／介面：** S0；可與A1/A2並行。輸入三scope凍結來源、同輪 signed repair/release evidence、可信 native metadata／lease；輸出 cards verified／deadline／notification durable receipt與可回退部署交易。

- [ ] 接 PR27（含19）及 PR26，各保原source與原失敗；46個Friday測試入口及EP65入口不得互相覆蓋。
- [ ] #72沿map列conditional：合法MISSED分支有可達反例時由ordinary runCardJob驗；沒有真合法producer情境就保留#72未驗，不造terminal，也不把該分支當正常三卡交付前置。B1的正常三scope與其他producer出口仍須真普通入口測試。
- [ ] 驗 NOT_DUE/週四/已齊/錯集/舊receipt與真deadline；ignored狀態不累tick、不假通知；三組獨立，缺一組不許 CARDS_VERIFIED。
- [ ] 先驗 PR26 的真 flock／Git／私有檔案交易／rollback。systemctl/node/metadata/shared/proc 為 SYNTHETIC，明列證據層級。
- [ ] 把部署交付介面交B3；B1的runtime/ops可先獨立接受。B3未通，不把工具CI當正式部署能力，也不沿用已拒EP64 R6。
- [ ] 21點缺件預警、22點最終缺件／截止後不開新製作；真Telegram原transport與durable receipt一致，無route/token時顯示實際缺件，不把unknown當已送。

~~~bash
npm run test:friday-cards
python3 -I -B scripts/friday-operator/run-checks.py
node --test podcast/tools/run-podcast-card-job-settlement.test.mjs podcast/tools/lib/production-ops-friday-receipts.test.mjs
~~~

**Done：** source及反例、普通producer可達性、B3所需source/lease/receipt介面、root/Pi及必要真跨模型差分審交齊；B3獨立接受，部署與自然排程留D2/D3。**退件：** synthetic flags改名冒native、週四假告警、API accepted冒本人已讀、sources或scope漂移仍沿舊簽字。**回退：** 撤本次新增／刪除／修改與pins，保持別線dirty及原timer；外來drift轉 HELD_REQUIRES_OWNER。

## B2：EP64錄後待辦與停止線

**Owner／檔案：** 原 binding／ASR owner；PR15 只取 bind-recording.mjs/test、lib/audience-tone-contract.mjs、lib/recording-adaptation-chain.mjs、manifest五檔。卡片沿本輪12張資產receipt；ASR/canonical只採原五處本人聽校候選。

**依賴／介面：** S0；與M1內容無依賴，只有正式單一writer／部署窗互斥。輸入正式卡scope與native adaptation證據；輸出append adaptation、verify、canonical/authority與同頁Notion讀回。

- [ ] 保留12PNG/ZIP開發交件DONE與 formal:false，不把資產備份PR24當產品合併。
- [ ] R6 STOP維持；目前沒有最終正式卡收據則維持ASR_BLOCKED。若要處理舊集正式卡，先由主責核原裁示與可執行新scope，不默默重開舊輪數。
- [ ] 在副本逐scope exact驗；新scope baseline=0可用受審PR15修補，但native job、anchor／來源原件一項不缺，保原binding、audio/text/Firstory。
- [ ] 正式只append合法adaptation及verify，再升格原五處聽校、保870 cues時間碼與同頁Notion全文讀回。
- [ ] EP64較新brief要求卡／逐字稿完成後才寫recording-completed；本輪保留此特定限制，不補歷史flag。一般新集收到本人真已錄完確認，才依通用停止檔contract處理；兩者不互換。

~~~bash
node --test podcast/tools/bind-recording.test.mjs
~~~

正式唯讀 verify 僅由 owner 在正式已安裝受審工具及正確 cwd 執行：

~~~bash
node tools/bind-recording.mjs ep64 --verify
~~~

**Done可分兩種：** 已有合法卡證據時做完整錄後續接；原停止裁示未解時，交保全manifest、確切缺件及owner，封存等待，不反覆派工。**退件：** 開發卡冒formal／重綁歷史／補假的錄完或發布事實。**不影響：** EP65可錄與手機產品交付。

## B3：新增並審核native執行邊界

**Owner／檔案：** 原CI／operator Codex線在A1交件後接本包；新增 scripts/friday-operator/native_adapter.py、native_entry.py、test_native_adapter.py、NATIVE-SOURCE.json。NATIVE-SOURCE.json枚舉native兩個production檔與實際import閉包的bytes/SHA，並釘原SOURCE.json及其28來源；不改PR26已釘選SYNTHETIC source。C1在deploy/vm-runtime-manifest.json釘native來源manifest與runtime閉包，並在.github/workflows/friday-operator-ci.yml的friday-operator job新增test_native_adapter.py membership。tests不冒production source。

**現有介面／真缺口：** source/friday-r18-composed/caller.py 的 Caller(backend, *, collector, journal, lease, release_check, source_subject).execute() 是原型；底層apply(plan, adapter, gates, *, clock=...) 要 GateAdapter.authorize(request)->Permit 與 NativeAdapter.capture/backup/verify_backup/mutate/verify_lane。現有coordinator、adapter、root-owner runner、lease、journal均仍明確拒native；verify_release即使過也deployAllowed:false且anchors固定34975bb。來源逐檔行號見 [native-operator-scope.md](../../../podcast/review/construction-plan-2026-10-20/native-operator-scope.md)。

**輸入／輸出契約：** NativeSession.authorize(request)產生綁same source/tree/plan/CI/同輪真雙簽的Permit；capture_full()回傳完整副作用前Capture與subject；execute()產生受控交易與逐phase barrier證據；restore(transaction_ref)只回復該transaction自身變更。native_entry.py只提供inspect/apply/restore及固定 --plan、--plan-sha256、--release；拒任意runner/module/shell。Permit與Capture使用原受審結構與schema；缺欄位先RED，不另造比較鬆的第二套。

- [ ] 先以真native拒絕條件、錯root/owner/tree、缺／過期簽、lease失效、Capture漏副作用範圍、Git filter/外來index、source漂移、部分失敗寫成RED；不刪原型的拒絕條件來湊GREEN。
- [ ] 實作獨立NativeSession，接原生root-parent→owner子程序與正式checked lease；逐phase比較同一Capture，不把fresh狀態吸收成新baseline。沒有可信Permit時inspect可唯讀，apply/restore不執行。
- [ ] 在私有檔案系統和真Git驗增刪改／ignored父path／flock／外來drift保全；在測試機受控P3根驗原生unit/config／完整Capture與回退，正反例使用相同入口，不對正式機故意製造故障。
- [ ] 新原生邊界交root/Pi與原規則要求的真跨模型差分審；將最終source/plan/CI/雙簽重新綁到新tree，不沿34975bb舊anchors。

~~~bash
python3 -I -B scripts/friday-operator/test_native_adapter.py
python3 -I -B scripts/friday-operator/run-checks.py
~~~

第一個命令是本包**待新增**測試入口，第二個保留原型回歸，兩者不可混成既有已過證據。Done：新檔案、精確Permit/phase/Capture/rollback契約、正負實證及同subject審完成；正式使用另經C1/D1/D2。退件：只加CLI／改旗標、monkeypatch synthetic、跳過phase barrier、沿舊anchors或把純證據parser當允許部署。停止點：新native設計仍被退件就保留明確缺口，不再自動包一層wrapper。

## E0：外部P1／P2交付與真人設定

**Owner／範圍：** P1工具owner處理#19/#20；P2原owner（Pi工程線）處理PR5及#18/#32/#33/#34/#57/#58；本人完成私人Drive/app狀態與原主機OAuth。P3僅保留需求、ACK、exact source/CI/native交接，不直接修改外部checkout。

- [ ] P1沿issue1494取得原owner ACK及精確code/test範圍：auth提前告警與有界capacity續接不得聲稱已接單。真auth/runner可恢復即先繼續CI，不要求#19/#20預警產品全部完工才交M1。
- [ ] P1提供auth expired/permission/timeout與capacity中斷/重啟/unknown先readback的RED→GREEN入口、最多兩次／deadline持久計數、自然timer與原launcher小任務收據。目前僅有bash -n與unit讀回，**尚無可沿用的完整測試入口**，由owner交付，不由P3編造。
- [ ] P2在自己受審PR5 checkout執行既有HTTP/auth/Notion/shutdown/guardian tests，提供當版完整CI與native supervisor/proxy讀回；P3本機wrapper SIGTERM不代P2 installed supervisor驗收。
- [ ] 真人設定只沿原問題一次收齊，不重問已選製作方案、不搬token；有缺項只停對應native/app步驟，C/D工程修正照做。

P2 owner的精確既有入口：

~~~bash
node --test tests/agent-bridge/podcast-flow-review-fixes.test.mjs tests/agent-bridge/podcast-flow-path-spelling.test.mjs tests/agent-bridge/podcast-flow-intake.test.mjs tests/agent-bridge/podcast-flow-notion.test.mjs tests/agent-bridge/podcast-flow-shutdown.test.mjs
node --test tests/agent-bridge/run-guardian-ack.test.mjs
~~~

Done：每個外部依賴有owner ACK、same source／required CI／native證據；真人欄位只記已完成與目的地驗讀，不收秘密。P1未接預警修復可保留待接；P2手機required鏈未通則M1-product-ready不簽。外部副作用由原owner回退，P3不代修。

## C1：每個可交付版本各做一次整合與完整CI

**Owner／檔案：** 主責 Codex，唯一修改 package.json、package-lock.json（僅真依賴變動才改）、.github/workflows/podcast-ci.yml、friday-operator-ci.yml、deploy/vm-runtime-manifest.json、兩批整合分支。功能owner只交差分，不改對方封包。

**依賴／介面：** M1需A2及P2交付；M2需B1並保留已接受M1。完整CI需A1；合版與本地測試不必等登入。輸出 sealed commit/tree、release artifact SHA、suite清單／skip清單及run receipts。

- [ ] 從正確來源與已部署base做有意識合版。package scripts、workflow paths/jobs與runtime imports逐項union，重新生成manifest pins，檢查重複／漏列，不整份覆蓋。
- [ ] 先跑受影響正負與普通入口；故意去掉一個runtime import pin／EP65 trigger／Friday suite應RED，還原才GREEN。
- [ ] 僅對新增／合併差分審；未變source與依賴保原ACCEPT。主責整合檢查後交Pi；角色同模型不冒獨立跨模型。
- [ ] 固定最終 tree後用專用CI完整跑該版本必需jobs。M2含主CI及friday-operator-ci兩workflow；若paths不會觸發，先修workflow，不能引用未跑的job。
- [ ] 保存checkout merge commit/tree與候選樹逐path/mode/type/blob一致證據、所有steps、瀏覽器／Python／admission與cleanup。PR merge ref SHA不同時以明確tree對應，不要求錯誤的SHA字面相同。
- [ ] 失敗只修根因，新增commit後只對受影響部分重審；新最終tree仍須一輪完整CI。過了不因時間經過重跑，不把不同suite計數相加成unique總數。

在候選根執行（不可在正式機）：

~~~bash
npm ci --ignore-scripts --no-audit --no-fund
npm run -s test:ci
python3 -m unittest discover -s podcast/tests -p 'test_*.py'
~~~

以上不代表全部產品案例已覆蓋：A2獨立Python與EP65整合、B1 Friday及operator、D1真browser/native案例均按適用版本納入workflow。瀏覽器依賴沿既有 npm run install:browsers，不在正式機安裝。

**逐版suite → job清單（施工時實接到workflow，不只是本機另跑）：**

| 版本 | workflow／job | 必需suite／來源 |
|---|---|---|
| M1 | podcast-ci.yml／fast | 原core test:ci、admission／Python guards、PR13的Historical phone sandbox upgrade safety與EP65 exporter and importer contracts全step，以及PR25 writer stream/cap/retirement/resume普通入口回歸 |
| M1 | podcast-ci.yml／fast | A2列出的獨立Python入口、原EP65候選review／selection／receive及跨語言flow integration；不得漏PR13的review paths trigger |
| M1 | podcast-ci.yml／fast | 新增明示npm run test:podcast-runtime:isolated與npm run test:browser steps；安裝Chromium後執行。實料條件skip逐名列出，真手機留D1 |
| M2 | podcast-ci.yml／fast | 保留全部M1 steps，另test:friday-cards、test:bug45、runtime-import-closure／settlement／ops普通入口；保deploy/scripts paths trigger |
| M2 | friday-operator-ci.yml／friday-operator | 原python3 -I -B scripts/friday-operator/run-checks.py及待新增test_native_adapter.py，SYNTHETIC與native契約cases分別記證 |
| M1/M2外部 | P2 required CI／原owner | E0明列HTTP/path/intake/Notion/shutdown/guardian及P2當版完整required jobs；P3綠不能替代 |

45／50分鐘不是新增suite必然跑得完的保證；若fast job在實際專機超出workflow或runner預算，由C1依實測將獨立suite拆成具名required job並維持全數必跑，再封新workflow tree。不得縮suite、加skip或把timeout當通過。runner.loaded50仍由A1原生讀回。

**Done：** 最終來源、artifact、完整CI及cleanup可對應；必要suite沒有漏跑／未說明skip。**退件：** 舊分支綠燈、workflow沒有觸發、CI實測tree不符、只有synthetic工具CI、缺suite。**回退：** 丟棄本包候選不改原PR；已上線M1不被M2失敗撤回。

## D1：測試機手機與失敗復原驗收

**Owner／檔案：** 流程 Codex 線與P2 owner，主責操作staging窗口；僅P3自己的release／config／資料與獨立測試DB／目的地。測試案例與收據留本repo review/，不碰P4的htpasswd、playwright-auth或8443設定。

**依賴／介面：** C1該版本CI、測試機fresh身分與協調窗口。輸入同artifact、隔離DB／通知目的地；輸出手機browser、auth、程序／回退與資料保全證據。

- [ ] 沿既有operator開測試機，核同revision／SHA與P4前後健康；只佈署P3自己的路由與設定。
- [ ] 真browser驗登入／Origin／CSRF／閒置過期／跨集／未授權；B臂三原文、段落編修、12卡預覽與本人兩鍵／nonce/重複點擊。
- [ ] 同包兩稿→真gate→本人選→transaction→錄前gate→隔離Notion讀回；正文、標題、順序、集數與SHA均核。
- [ ] 故意timeout、斷連、busy、stale lock、第二修稿、重送／去重、採用中失敗；server子孫自然清理、control活、既有資料原樣，不能只stub成功。
- [ ] 停P3測試服務／撤測試資料副作用並依既有用途關機；收TERMINATED與P4保全讀回。真人尚未操作時留待本人驗，不代按。

**Done：** 同artifact到端與失敗復原全過、測試資源收尾；D1可先驗工程流程，當日真包另屬當集交付。**退件：** 本機preview冒手機、fixture actor冒本人、API成功冒Notion全文、測完VM仍留運行。**回退：** 僅本次P3 release/config；不動P4。

## D2：正式單一部署窗與native驗收

**Owner／檔案：** 主責Codex為唯一正式operator；只套C1該版release、host-local config/pins、適用P3 units。每次交窗先讀協調板，有active writer則等自然收尾，不停service／刪鎖搶窗。

**依賴／介面：** C1、D1與已授權正式scope；fresh容量／備份／rollback可用。輸出installed SHA、完整pins、lane列表、原生unit/config、保護檔與timer前後、正式只讀/到端收據。

- [ ] 先refresh目標VM metadata及共用check。正式free space讀回，不沿10/18快照；EP65沿5GiB門檻、Friday沿4GiB加實際完整backup／交易headroom，不降門檻。
- [ ] 備份含tracked／dirty／untracked、runtime、config、unit/timer、HEAD/index及受保護原件；先實驗可讀與回退範圍，再變更。
- [ ] 同artifact部署／重pin；先verify-only所有該版lane，再做授權內最小原生可用性。原基線10條，含Friday候選才有第11條，從該版lane inventory取，不手抄舊列表。
- [ ] 精確還原每個timer原enabled/active狀態，保留正式state及鎖；讀回service Result、實際ExecStart/版本、config與保護SHA。
- [ ] 機械版本／health通過只簽native-deployed；手機可用、自然排程、當集可錄與發布依各自證據另簽。

verify-only在正式repo根，lane是最後位置參數（沒有 --lane）：

~~~bash
node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only author
~~~

其餘lane由同版inventory逐項代入；不執行省略verify-only的製作入口來測試。

**Done：** same artifact/native pins／適用lane／config／保全／timer／rollback全通。**退件：** file存在或timer active就說上線；備份或容量未過、正式做npm安裝測試、錯host讀回。**回退：** 只撤本次lease／Capture授權的變更，外來drift保留並轉owner。

## D3：當集內容、自然排程與真通知

**Owner／範圍：** 原節目owner交當集真內容，主責驗原生觸發與通知，Pi審資料／原件一致。本人負責最終選稿、真錄完確認及逐次發布授權。

- [ ] EP65（10/21）：當日真包、Skill、真同包A/B、每臂至多一次修稿、當版雙gate、本人選定、採用、正式錄前gate與Notion稿全文讀回。完整卡片另留錄後狀態。
- [ ] EP66（10/23）：三組當版卡各自raw/lineage/QA/1080與240實開、審查與正式收據；22點後不開新製作。正式產品未完成時，只能沿既有本人裁示由開發機交實卡ZIP，清楚標development，不能假冒formal。
- [ ] 10/23 21點與22點自然timer／service觸發要有journal、對應集數與當版payload；缺件按規則告警，已齊或NOT_DUE不得假告警。不得為測告警破壞卡片。
- [ ] Telegram核durable receipt與原transport：channel=telegram/outcome=sent只證傳輸接受；本人手機顯示／已讀另記真人回覆，不互相代稱。
- [ ] 實際發布須本人既有單集授權與公開URL／內容讀回；沒有授權時工程與release-ready可結案，published留未發布。

~~~bash
node podcast/tools/check-recording-ready.mjs ep65 --podcast-dir /home/chenkuichen/app/jcv-podcast/podcast
node podcast/tools/run-friday-cards-job.mjs --check --episode ep66
~~~

上述正式查驗只在正確host、同版已安裝且owner准入時執行；本輪未執行。

**Done：** 每個里程碑只簽其真證據。10/22 22:00可驗工程候選／部署預備，10/23 21/22自然證據另待當天；不能週四提前簽完。**退件：** replay當自然timer、傳送成功當已讀、補造錄完／發布事實。

## Z0：關帳、交接與停止重派

**Owner／檔案：** 主責與Pi；唯一原bug-ledger.json、摘要、execution-status.json及精簡handoff。每個issue沿下方包映射逐項核，不能整包一鍵升已驗。

- [ ] 接收每包same-subject diff／測試exit與counts／CI IDs／native與到端原件；缺哪層就停哪層。
- [ ] 每窄包一輪施工、一輪審查、最多一次定點修正；整合最多兩輪，現行模型／episode cap與R6 STOP優先。仍失敗不自動重派，主責裁切最小交付／修正設計／列外部依賴；保原失敗，不因token很多無上限循環。
- [ ] source及依賴沒改沿原審；只有新變更、失敗或未解疑慮才加測。等待本人設定／日期／外部owner，不重啟已終局模型。
- [ ] 分別關M1、M2、EP64及實驗；交接只留版本、證據路徑、本人裁示出處、缺件、下一動作與owner。
- [ ] 工程收口後不為追「全部綠」加入新功能；新增需求另立範圍。

**Done：** 本次範圍每項完成或有具體owner/依賴/接續條件，已接受交付可使用；未驗不冒已驗。工程是否完成不以本人何時錄音／公開發布決定。

## 測試矩陣與完成定義

| 層級 | 最小證據 | 能簽收的狀態 |
|---|---|---|
| 來源／差分 | 固定head/tree、來源與依賴pins、root/Pi、必要既有Claude差分審 | engineering-reviewed |
| 本機契約／反例 | 真普通入口、修稿／nonce／runtime import／rollback反例；每案exit與適用skip | local-verified |
| 專用CI | 正確VM及P3 runner、Set up、當版checkout tree、全部必要jobs與cleanup | CI-verified |
| 測試機 | same artifact、真browser／手機auth／隔離Notion、失敗復原、關機 | staging-accepted |
| 正式部署 | 同artifact/config/pins、容量備份、適用lane與timer精確還原 | native-deployed |
| 手機產品 | 真登入、A/B編修選定採用、root gate、同集Notion稿全文回讀 | M1-product-ready |
| 當集可錄 | 真當集研究／稿件／固定單元、編輯內容簽核與check-recording-ready READY；手機產品需求另驗 | recording-ready |
| 錄後交付 | 真音訊、binding、校正逐字稿、適用卡片／Notion／contracts／handoff | release-ready |
| 真觸發／通知 | 指定時間自然timer與service、正確payload、transport receipt；本人手機另證 | operation-verified／transport-accepted |
| 發布 | 本人該集授權、公開目的地／內容實讀及記帳 | published |

「全repo本次範圍完工」必須有M1/M2適用工程與運行證據，且承諾本次修復的問題逐項已驗；只有owner/缺件清單代表交接完成，不代表未驗工程已完成。EP64 STOP或外部待接可單獨交接，不能冒全repo已完工。

「工程可用」終點：C1+D1+D2的同版工程鏈、約定產品到端已驗，沒有本scope未解major。自然排程尚未到日期時，標已部署待自然驗收；主持人尚未錄音或決定發布，不把已完成的工程改回施工中。

測試skip逐項白名單：沒有 EP65_FLOW_REAL_EP63_ROOT 的歷史容量案例可以明列未驗；正式headroom仍須native補。node --test過濾造成的排除不冒零skip；必要suite沒跑一律不簽CI完整。本機、synthetic、真browser、staging、formal的cases不能合併成一個總數宣稱到端。

## 73項對施工包與驗收收據

| 原總帳包 | 未驗數 | 本施工單主責／驗收任務 |
|---|---:|---|
| A 錄前與排程 | 7 | A2（#2/#3/#9）、B1（#4–7）；C1/D2/D3分層收據 |
| B EP64錄後 | 11 | B2，STOP與歷史保全優先，不擋M1 |
| C EP65原料／Skill／分發 | 9 | A2、E0私人設定；C1/D1/D3 |
| D EP65採用與恢復 | 15 | A2；C1/D1/D2/D3 |
| E P2手機 | 6 | E0原P2 owner；D1/D2到端 |
| F Friday產品與部署 | 14 | B1（runtime/ops）、B3（native）；C1/D2/D3 |
| G P1預警／續接 | 2 | E0原P1 owner；A1驗當次CI鏈 |
| 已驗保留 | 9 | 不重寫原判定；有新影響才回歸 |

完整ID與分流在 [ledger-package-map.json](../../../podcast/review/construction-plan-2026-10-20/ledger-package-map.json)。S0接受該表後，施工時只更新原ledger；本計畫的映射是基線附件，不是第二份可編輯權威總帳。

每包交件必含：task_id、owner、source commit/tree/artifact SHA、變更精確paths、before/after、測試命令/exit/count/skip、反例、CI run/attempt/job/runner/checkout tree、native/readback層級、保護檔SHA與rollback、未解項/下一步。不是該包適用的層級寫not_applicable及理由，不填假的PASS。

本輪派工原件：[三線報告與基線](../../../podcast/review/construction-plan-2026-10-20/)、[Pi第一輪](../../../podcast/review/construction-plan-2026-10-20/pi-r1.md)、[主責第一輪修正](../../../podcast/review/construction-plan-2026-10-20/root-review-r1.md)。定稿的Pi檔案包審與主責處理收據另保留同目錄。


EXECUTE_NOW — 原 V 唯一 R1 的實際 source/test 執行任務

你已收到 Root 具名派送的原 R1 實作包。現在依本包立即執行：先把六點 source、原兩tests與採證一次靜態寫齊，再跑原 focused 最多一次；第一 RED 保原停。不要停在「派送草稿／等 Root 另 SUBMIT」：本 EXECUTE_NOW 明文與完整原 execution release 已明確覆蓋 sealed 歷史文字。這次是第二個 Cloud container、同一原 R1 的首次實際施工；沒有新增修輪或測試額度。所有首 container 原件保留。

以下內容均為 supplied text，不需要到remote找controller的新檔案。原 release 中的 actual_prompt_bytes/SHA指保原的91,295B base；本EXECUTE_NOW明文就是Root對完整wrapper的執行裁示，不拿base SHA冒wrapper SHA。原五production／兩tests、六點map、金融normal、雙OS actual ports與firstRED原件要求全部有效。

<!-- BEGIN FULL ORIGINAL ROOT EXECUTION RELEASE -->
````````json
{
  "schema": "V-original-R1-root-submit/v1",
  "at": "2026-10-24T15:15:40.768578+00:00",
  "decision": "SUBMIT_RELEASE",
  "approved": true,
  "original_task": "task_e_6adcaa9dfa04832385167215d942d8d6",
  "original_targeted_fix_number": 1,
  "seed": "4ddf9c7805eff2dcf8dee68907658f6b2044ef46",
  "tree": "d586fca55c054db61c0e23c8b819dc100d4788e4",
  "branch": "p3/calendar-vs-r1-20261024",
  "environment_id": "6ad1968ccfd48191988f35f28ba7b8a8",
  "actual_prompt_bytes": 91295,
  "actual_prompt_sha256": "907e4ddb6a1f144357176754d9c3be6b6adb796d633722548641168fb7175422",
  "actual_task_sha256": "aeb389b5b86760305d11050eb57d45cb90406ff289bd7c58ba3b3e6b0c37cdd9",
  "source_input_count": 610,
  "original610_current_candidate_files_verified": true,
  "native87_preserved": true,
  "legacy4_whole_declaration_bodies_exact": true,
  "K2_HEAD_index_Root_main_unchanged": true,
  "shared_context": {
    "status": "PASS",
    "revision": 89,
    "stateSha256": "dc50493fcefb5cdb135e23d77cf469247a585a9386dae23e587cafd559bfb1a6",
    "root": "/home/chenkuichen/.config/jcv-development",
    "verifiedAt": "2026-10-15T17:02:13.931312+00:00"
  },
  "submission_cwd": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024",
  "Cloud_attempts": 1,
  "focused_runs_max": 1,
  "focused_argv": [
    "$ACTUAL_NODE_BIN",
    "--test",
    "--test-concurrency=1",
    "podcast/tools/run-research-mainline-job.test.mjs",
    "podcast/tools/research-mainline-strategy.test.mjs"
  ],
  "owned_production": [
    "podcast/tools/lib/research-mainline-job.mjs",
    "podcast/tools/run-research-mainline-job.mjs",
    "podcast/tools/lib/research-mainline-strategy.mjs",
    "podcast/tools/lib/research-mainline-lineage.mjs",
    "podcast/tools/check-research-mainline-strategy.mjs"
  ],
  "owned_existing_tests": [
    "podcast/tools/run-research-mainline-job.test.mjs",
    "podcast/tools/research-mainline-strategy.test.mjs"
  ],
  "new_evidence_prefix": "podcast/review/system-completion-2026-10-24/C02-S2-VS-V-R1-source",
  "automatic_retry": false,
  "budgets_reset": false,
  "source_accepted": false,
  "controller_product_authorship": false,
  "controller_tests": 0,
  "full_gates_unchanged": true,
  "preflight_protocol_note": "literal complete task includes exact BEGIN/END FULL wrapper; validator adjusted to known framing, no prompt/source changed"
}
````````
<!-- END FULL ORIGINAL ROOT EXECUTION RELEASE -->

<!-- BEGIN EXACT SEALED 91295B BASE PROMPT -->
本票是P3原V唯一targeted-fix R1的派送草稿，需Root另SUBMIT_RELEASE。共用頁只證controller目前revision89/RootR2環境，不能當Cloud執行root。實際作者checkout必核seed4ddf9c7/tree d586，依完整body的五prod/兩tests、原金融normal與逐port雙OS義務一次靜態齊才focused；first RED保原停。本次不重置初審/修輪/整合budget、不採U1 failed prefix或新helper，不改他人。0自行模型/agent/Cloud/Pi/VM/CI/外部API/通知。
<!-- JCV_SHARED_CONTEXT_BEGIN -->
# JCV 共用環境與 AI 協作現況

版本：revision 89；state SHA256：dc50493fcefb5cdb135e23d77cf469247a585a9386dae23e587cafd559bfb1a6。
雲端快照驗證：2026-10-16(Fri) 01:02:13 CST（Asia/Taipei）；這是驗收快照，操作前仍查 live metadata／IAM／IP／配額。

維護來源：`~/.config/jcv-development/state.json`；本頁由 `shared-context.py render` 產生，禁止在各 repo 另抄規格。
共用資料只管環境 facts、repo 路由與協作入口；各 repo 的領域規則仍由該 repo CLAUDE.md／AGENTS.md 管理。最新使用者指令優先；舊計畫與交接不能覆蓋較新的已驗收現況。

## VM 與執行界線

| 職責 | VM / project | 機型與容量 | 狀態／IP | 用途與邊界 |
|---|---|---|---|---|
| 開發 | jcv-code-dev / serious-courage-498515-g0 | e2-custom-12-32768；12 vCPU / 32 GiB / 250 GiB pd-balanced | RUNNING；外部 34.81.197.227／內部 10.42.0.2 | 一般開發／多 agent／build／test／CI；直接操作，不 SSH 自己；新增資料碟 200 GiB pd-standard（/mnt/data，ext4；2026-10-12(Mon) 15:35:06 +0800 線上掛載/寫讀 PASS；未搬資料、未重啟驗收） P3 全部 timer disabled/inactive、無 P3 writer；正式 writer 在 jcv-dev，開發機不得再當 writer。 |
| 測試 | jcv-staging / jcv-code-dev-20261005 | e2-standard-4；4 vCPU / 16 GiB / 150 GiB pd-balanced | TERMINATED；外部 35.206.209.228／內部 10.43.0.2 | 共用整合驗收；P4 r6已收尾；P3手機沙盒本人實測專窗2026-10-18(Sun)至04:00，測完即關機。本輪已關機，P3停服。 |
| 正式 | jcv-dev / jcv-dev-joyce-20260605 | e2-custom-8-16384；8 vCPU / 16 GiB / 100 GiB pd-balanced | RUNNING；外部 34.80.207.76／內部 10.140.0.2 | 正式執行；一般開發、安裝與測試禁止；部署另案授權與驗收。2026-10-15(Thu) runner21 已 stopped/inactive、disabled；GitHub 保留註冊且 offline；正式機不再接 P1 CI。 P3 正式 writer 在 jcv-dev；2026-10-16(Fri) 09:30 recording-preflight 已經 v2 嚴格驗收通過；11:14 第二步啟用後，十條 timer enabled/active，author、cards、mainline-preflight、release 第一次自然觸發已完成。各條實際 Result 與內容限制見 P3 Phase5b 報告；不代表正式製作、Notion 或通知完成。 2026-10-16(Fri) 03:37 Phase6 已部署 PR #6 commit ab3046d39c48f50e95af6d840c95ec980784dbe5；manifest 重 pin 與十 lane verify-only 通過，timer 恢復原狀；B 估值資料包未放，未觸發製作。 2026-10-16(Fri) 19:07 EP64救援已部署 e4c9d2c4e6415bcee0a9abd3536824b01eb60d32，manifest重pin與十lane verify-only通過；正式preview真取料與日期/雙市場gate PASS，十timer恢復enabled/active。author已用窗且無既有受控追加入口，錄前仍BLOCKED；本輪未同步Notion或完成圖卡。以P3 ep64-rescue-report.md為界線，不宣稱可錄。 2026-10-16(Fri) 22:38:52 +0800 EP64圖卡補做已部署 8975c2ec121b624331303b0f1fd7dcd2ec23dd00，manifest重pin與十lane verify-only通過；一次性入口已用、原卡片兩輪互審仍REJECT，CARD_RESCUE_BLOCKED。CASH呈現/公開存證與雙證/其餘系列缺件或QA未過；四張誰先表態僅草稿，staged稿/author state/transaction SHA未改；十timer已恢復enabled/active。未同步Notion、未發布、未寫錄音完成；以P3 ep64-card-rescue-report.md為界。 2026-10-17(Sat)22:10 EP64 R4 reviewed-repair 已部署 PR #10 commit 36824d14ac3b08798c961091844068bcdc162adf；417 manifest pins及十lane verify-only通過，十timer恢復enabled/active，既有四受保護SHA與dirty保留；新systemd units deferred。內容、工程與最終封包均真雙ACCEPT。 2026-10-17(Sat)23:17 EP64 R4原入口已真重繪12+12並實開圖、兩真nonce ACCEPT、producer FROZEN/calls[]，C1/C2及33歷史原件唯讀通過；最後process-rebind因Firstory存證HTML被當未宣告wrapup-r2-receipts第四carousel而CARD-AUD-01拒絕，CARDS_BLOCKED/formal:false。三輪已用滿，未補未審碼或搬存證；十timer恢復enabled/active、四SHA及既有recording-binding原樣。本輪未發IG/Notion/mark-published/recording-completed，不改已錄已發布原件；不宣稱正式圖卡或整集可錄。 2026-10-18(Sun)00:11 EP64 R5 scope修正已部署PR12 commit4b143cef85ee19246948a926a0642793f5d43479；417 manifest pins及十lane verify-only全部ok=true，四受保護SHA/dirty/十timer原狀保全。真Claude R3及Codex R2同版ACCEPT、專用CI39047130189綠。尚未完成本輪正式出卡驗收；沿R4同封包續接待驗，不宣稱formal:true。 2026-10-18(Sun)00:22 EP64 R5正式出卡維護窗：十timer暫停未來觸發（仍enabled），既有cards巡查自然收尾中，未停active service/未刪鎖。原十timer before快照保存在p3-ep64-r5-timer-hold-20261018，原受控entry待idle；結束後精確還原。code部署/417pins/十verify-only既有PASS，尚非formal圖卡完成。 2026-10-18(Sun)00:48 EP64 R5原entry安全返回REVIEW_REQUIRED/formal:false；CARD-AUD-01/process-rebind已通，但另一card-output-applicability分類仍把Firstory存證當新HTML，scope transition preview拒絕，未啟release attestation/未過五gate。73native原件、12+12 signed exact與逐數字/實開圖、C1/C2 FROZEN_ONLY/33歷史SHA通過；兩nonce/FROZEN及四SHA/recording-binding/Firstory保留。十timer已00:43逐條還原enabled/active。三輪已用滿，未補未審碼、不發IG/Notion/發布或錄音標記；以P3 cards-r5-summary/diagnosis/progress及交接2026-10-ep64-cards-r5.md為界，CARDS_BLOCKED。 2026-10-18(Sun) 13:36:14 +0800 EP64 R7真雙工程ACCEPT後維護窗：十timer只停未來觸發，仍enabled/inactive；無active writer，未停service/刪鎖。code仍4b143cef，待fresh package與十verify-only，卡片formal:false。以P3 cards-r7-progress.md為界，結束精確還原。 2026-10-18(Sun) 13:46:43 +0800 EP64 R7 code-only部署05e80e06458efb78c07e17915358c9bf1606d606完成，420 manifest pins及十lane verify-only通過，無損備份/dirty/runtime與六受保護SHA保全；十timer仍enabled/inactive受控維護中。尚未正式出卡，formal:false。以P3 cards-r7-progress.md及code-native-phase-r73.json為界。 2026-10-18(Sun) 13:57:47 +0800 EP64 R7正式原entry d072安全返回：第一組真重繪視覺QA過，但PNG與signed packet SHA不符，EP64_REVIEWED_REPAIR_RENDER_PACKET_MISMATCH；未啟新nonce/未過五gate，formal:false。13:55:45十timer逐條還原enabled/active，六受保護SHA保全；code05e80e0/420pins/十verify-only部署通過仍有效。本輪只保留失敗產物唯讀診斷，不移動Firstory/不發IG/Notion/發布或錄音標記。 2026-10-18(Sun) 15:50:47 +0800 EP64 R7工程R4雙ACCEPT後，已受審追加同packet新plan2ae與descriptor，原73payload/oldplan保全；15:50十timer只停未來觸發，仍enabled/inactive，cards既有巡查自然收尾中，未停service或刪鎖。app仍05e80e0/420pins，formal:false；沿cards-r7-progress受控窗，結束精確還原。 2026-10-18(Sun) 16:38:46 +0800 EP64 R7工程R4真雙ACCEPT後，原2ae entry真重繪12+12 signed exact並逐張實開、真兩nonce ACCEPT及producer FROZEN/五contracts/process-rebind已通；scope-subject因8張prior收據ffmpeg_rgba_pixels對正式file_bytes_fallback方式不符而返回REVIEW_REQUIRED，未啟release attestation/未過五gate，formal:false。16:34十timer已精確還原enabled/active，六protected及原d072保全；未IG/Notion/發布或錄音標記，沿cards-r7-progress診斷，不重啟namespace或重設預算。 2026-10-22(Thu) 01:25 P4 IMAP-R025 v3.4 exact03185295 full rebuild attempted; G-DATA-03 market transfer requires explicit migration in unchanged v33/v34 ingest module. Helper auto-restored b33; approval/drop-in exact restored, effective timeout20min. Existing early release20261020-1510-342031b8 retained, no new full release. 01:35 natural watchdog success/no BUSY, kernel flock files preserved; safe point PASS, deployment NOT accepted; 15:25 check not scheduled. P2 baseline retained. See P4 2026-10-18-v34-deploy.md continuation4. 2026-10-22(Thu) 10:25 P4 IMAP-R026 fresh preflight stopped before deployment: pipeline daily17/20, remaining3; current full estimate17 and one evening full estimate17, account remaining5809. No new tar/approval/drop-in/rebuild/release. Program b33/effective timeout20min/reader20261020-1510 retained; P2 health200. Temporary admin key removed and new SSH denied. 15:25/18:45 checks not scheduled because deployment did not succeed. See R026 continuation report. 2026-10-22(Thu) 10:56 P4 IMAP-R026 continuation2 static install exact9ddea217/PR13 source3b8e259 completed; effective timeout30min. No rebuild/new publisher attempt/new full release; reader20261020-1510 retained and existing stopped status/failures/deadline preserved. Daily17/20 remaining3/account remaining5808 at10:53; tonight full estimate17 and quota failure expected, no rollback for quota/data availability. 11:05 natural watchdog success/exit0/noBUSY, native helper/timers/P2 and flock inodes preserved. Admin key removed/SSH denied/key pair deleted. Codex checks scheduled 2026-10-22(Thu)15:25 and 2026-10-23(Fri)18:45/20:15. Program deployment accepted as static only; full8908=TWSE publish acceptance remains pending. See latest R026 deployment report. 2026-10-23(Fri) 12:00:38 +0800 Brief F本人授權根碟50→100GiB及線上growpart/resize2fs完成；同disk/instance/bootID，root ext4 df103865303040bytes/available約56278396928bytes，pre-resize快照READY保留至少7天（刪除另案）。P1/P2公開health200/首頁原401維持，十P3與兩P4timer enabled/active不變；P3自然觸發仍運行，非內容/製作驗收，既有錄前failed保留。未重啟/刪檔/改timer/部署；詳P1 .tmp/finmind-plan/deploy/prod-disk-resize-report.md。 2026-10-23(Fri) 12:26:33 P4 IMAP-R027 cap40 exact25ab1366/PR20 sourcec0cf221 statically installed; runtime only DAILY_LIMIT20 to40, manifest metadata accepted by continuation4. Pi sameHEAD YES and dedicated CI39898975195 two jobs success. 1352manifest entries native exact, approval append only, Timeout30min/helpers/timers/reader/counter/flock inodes unchanged; rollback9ddea217 verified. 12:35 natural watchdog success/exit0/noBUSY. Prior persisted counter2026-10-22(Thu) calls20/limit20 retained; limit40 readback awaits next natural count, no forced FinMind/rebuild/publish. Short-lived admin metadata removed/newSSH denied/local keypair deleted. 18:45/20:15 schedules retained, briefs amended cap40. Static deploy accepted; full8908 acceptance pending. 2026-10-24(Sat)10:30 P4 IMAP-R028 calendar-on-cap40 exactf470f5cc one full attempted after Pi ACCEPT and dedicatedCI40045796432 two jobs green/556IMAP. New calendar selected2026-10-22(Thu), then G-DATA-05 stopped; no full/8908 publish acceptance. Native program auto-restored25ab1366 and approval exact restored; Timeout30min/limit40/14protected/P2health200/reader/flock retained; counter4to17/40/raw/failed attempt preserved.10:35 natural watchdogsuccess/noBUSY; admin metadata exact restored/newSSH denied/localkeypair deleted. No second rebuild/Telegram/merge. Scope FULL_REJECTED_SAFE_PROGRAM_RESTORED; see P4 calendar deploy report. 2026-10-24(Sat) 17:37:48 +0800 P4 IMAP-R029 calendar plus2249 listing-day exact14e42f49, source9138b82; Pi exact8 ACCEPT; dedicatedCI40080729764 twojobs green. 新full已發布並讀回，資料2026-10-22(Thu)，8908=TWSE，2249首日官方證據鏈通過。 status=PASS_FULL_DEPLOY_AND_NATIVE_READBACK; Timeout30min/limit40/protected/flock/timers/P2 preserved. Fresh naturalwatchdog success/noBUSY; short-lived metadata exact restored/newSSH denied/localkeypair deleted; no second full/Telegram/merge. See R029 report. |
| CI | jcv-ci-1 / jcv-code-dev-20261005 | t2d-standard-8；8 vCPU / 32 GiB / 100 GiB pd-balanced | RUNNING；外部 34.81.250.1／內部 10.44.0.2 | P1–P4 各自 repo 級隔離 ephemeral runner；P5 共用 P1。P2/P3/P4 各 PR 原生綠燈、各自需求冷開機與真平行資源驗收通過；P3 CI-only PR21 已合入 default 並驗自然 push job（2026-10-18(Sun)）；P2/P4 workflow PR 尚未合併。P1 原控制／workflow 與 CPU0–5/24GiB 保留，額外三 lane 共用 CPU6–7/6GiB；沿既有按需 wake／全機 Worker idle30。正式服務與 runner21 未操作。 2026-10-18(Sun) P3 CI unit10→50min持久metadata已受審CAS更新，兩key exact；自然新boot與runner77 Set up job已證；loaded50/新Friday同HEAD完整job未證，不當作正式P3部署。 2026-10-24(Sat) Visual WebKit apply3：固定231套件沿原boot已裝；本輪僅startup-script C3 CAS own successful DONE、11其他key保全。正常新boot後600s缺P2_READY/FENCE_END，R3 exit1，readiness REJECTED，own HOLD仍在，P1–P4 CI仍暫停；wake.lock已隨程序退出釋放。未執行Visual綠紅綠、不merge。詳指定apply3交接。 2026-10-24(Sat) normal boot observation: PASS_READINESS_AND_NATURAL_CI_RECOVERY; same C3/all12 metadata exact; readiness-only parser repair, prior R3 negative preserved; Visual green/red/green and merge remain pending. See ciBootObservation. |

核心三台與專用 CI 皆在台灣 asia-east1-b。執行前先確認目前 physical cwd／repo／host 與目標 VM；在 jcv-code-dev 直接開發，不 SSH 自己。不得因 jcv-dev 名稱含 dev 就在正式主機做一般 build/test。
測試 VM 共用於整合驗收，各 repo 獨立 release／資料／設定；P2 首批服務與 P4 IMAP 封存資料重播已驗收，不能當作所有 repo 已部署。

## 帳號與 project

- Project 管理：Joyce `joyce.lee@cctech-support.com`；共 4 個可見 project。
- 保留帳單管理：`kueichen@dev.cctech-support.com`；帳單 `01C88D-763F59-546A80`。
- 保留帳單已連結：jcv-code-dev-20261005。bold-camera 依本人指示解除計費但 project 保留；Maps 有其他資源，不當成空 project。
- 本輪登入帳號可見 6 個 ACTIVE project、2 台 RUNNING VM；不代表整個組織的所有 project。gcloud 明確指定 --account 與 --project，不依賴 active account。
- 帳號可見／IAM Owner、帳單管理與 VM 操作能力分開驗證；登入與 credentials 留各端，不搬 OAuth／service-account keys／PIN／token／原 queue。
- jcv-code-dev-20261005：joyce.lee@cctech-support.com；計費 啟用；帳單 `billingAccounts/01C88D-763F59-546A80`；native VM 1。
- jcv-dev-joyce-20260605：joyce.lee@cctech-support.com；計費 啟用；帳單 `billingAccounts/01A029-27C58D-AC44BC`；native VM 1。
- serious-courage-498515-g0：joyce.lee@cctech-support.com；計費 啟用；帳單 `billingAccounts/01A25B-1D4AE0-5CEAFA`；native VM 1。
- cctech-support.com:api-project-244678950730：joyce.lee@cctech-support.com；計費 未啟用；帳單 ``；VM 索引 0（未啟用 Compute，不冒充 native list）。
- bold-camera-506109-b3：jessie.chen@dev.cctech-support.com；計費 未啟用；帳單 ``；VM 索引 0（未啟用 Compute，不冒充 native list）。
- proven-verve-511404-g0：kueichen@dev.cctech-support.com；計費 未啟用；帳單 ``；VM 索引 0（未啟用 Compute，不冒充 native list）。

## Repo 工作入口

| ID | 工作樹與中文入口 | 職責 |
|---|---|---|
| P1 | /home/chenkuichen/app/test；/home/chenkuichen/app/持倉看板 | 持倉看板／行情／估值資料引擎 |
| P2 | /home/chenkuichen/app/jcv-agent-bridge；/home/chenkuichen/app/AI協作橋接 | Bridge sessions/tasks/ws/auth/wake/dispatch與共用環境整合 |
| P3 | /home/chenkuichen/app/jcv-podcast；/home/chenkuichen/app/韭菜之聲 | 節目製作、稿件與自身 runtime |
| P4 | /home/chenkuichen/app/jcv-courses；/home/chenkuichen/app/課程與互動教學 | 課程教材／投資互動遊戲 |
| P5 | /home/chenkuichen/app/test-research；/home/chenkuichen/app/test-research | 研究工作區，P1 Git worktree；frozen-inputs 不作研究 canonical |

中文名稱是既有目錄的 symlink，先 realpath；不是第二份程式或資料。P5 是 P1 Git worktree 的研究工作區；P4 frozen-inputs 不是研究 canonical。舊 sm-asrfix 是 retired self-media 的保留工作樹，不拿來取代 P3。

## AI 分工與真實入口

- Codex：共用 launcher、VM、CI／部署與整合主責；Pi：P2 工程與回歸交付；Claude：內容／課程與跨模型工程複審。明確任務可調整 owner，專案分工不是模型能力上限。
- Claude／Codex／Gemini 派工走既有 launch-*.sh，輸出經 redaction；不得直接繞 wrapper。
- Pi 工程走 `bash scripts/launch-pi.sh --local MANIFEST.json BRIEF.md`：批准檔案包、精確 read/write allowlist；目前無 shell／安裝／部署／再派工，由主責實跑驗收。Pi MCP 只有唯讀語意複核。
- Pi worker 使用 --no-context-files；共享現況由 wrapper 注入 brief，不要求它讀 allowlist 外檔案。Codex／Pi 派工若使用同模型，不能當成獨立跨模型簽字；真跨模型複審用 Claude Code。Qwen 已停用。

## 驗收與任務接續

- 已完成：測試 VM 167 tests 與真 systemd 重啟／task 持久化，驗收 PASS；正式 8 vCPU／16 GiB RAM／100 GiB，固定 IP／磁碟保留，Bridge health 200；範圍 PASS_COMPUTE_RESIZE_BRIDGE_HEALTH_CHECKED。
- 尚未證明：測試 VM 外部模型 OAuth／live dispatch、一般 CI 路由與常駐 runner、P1／Blob 整合、所有 repo 部署、正式 P2 cutover、其他正式服務逐一驗收。不得把 file／fixture／單一 health 當成全服務驗收。
- 同一任務可在原對話接續；不同任務／環境另開對話。任務完成留下精簡交接；不把整段歷史重抄。
- 最新環境交接：/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-imap-r029-calendar-listing.md
- 詳細現況圖卡：/home/chenkuichen/app/jcv-agent-bridge/docs/reviews/2026-10-08-gcp-architecture.md
- native 證據：/home/chenkuichen/.config/jcv-development/evidence/p4-imap-r029-20261024-173748-native.json

- P4 IMAP 歷史重播驗收：https://35-206-209-228.sslip.io:8443/industry-map/；驗收 PASS（2026-10-10T20:26:02+00:00），獨立 8443／測試 Basic Auth／測試自簽 TLS；2026-10-08(Thu) raw/cache 重播 full＋早版、FinMind 0 呼叫、timer disabled，部署／切換／回滾與 HTTP bytes 已驗。P2 health 前後 200；正式未操作。交接：/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-imap-v32.md。現行 VM IP 以上方表格為準。

- Staging CI 限定 bootstrap：PASS（2026-10-10(Sat) 15:55:04 CST）；label `jcv-staging-ci-1307-20261009`，HEAD `5887c9ff947f45492b33ba61cfe835f68d309d36`，run 38035202815／job 114164097149／runner 25。ROOT16／full8、新 factory、真 GitHub job／Worker 與 cleanup 已驗；ephemeral runner 已移除，timer disabled／一般路由未啟用，P2 基線不變。正式與舊 runner 21 未操作。交接：/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-staging-ci-1307-round6.md。

- O1 測試機恢復：PASS（2026-10-13(Tue) 05:20:44 +0800）；VM 開機 2026-10-13(Tue) 05:03:17 +0800；現行網址 https://35-206-209-228.sslip.io:8443/industry-map/。新 TLS／Basic Auth／full 與早版 HTTP bytes／raw/cache 完整性通過；P2 health 前後 200、PID／unit 不變；timer disabled。本次未重播、未重跑歷史 CI／browser 矩陣，正式未操作。交接：/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-staging-recovery-o1.md。
- 帳單改綁稽核（native cloudbilling AssignResourceToBillingAccount）：serious-courage-498515-g0 2026-10-12(Mon) 13:01:46 +0800 由 jessie.chen@dev.cctech-support.com 改綁；jcv-dev-joyce-20260605 2026-10-12(Mon) 13:16:00 +0800 由 jessie.chen@dev.cctech-support.com 改綁；該次歷史帳單 `billingAccounts/01C88D-763F59-546A80`。目前綁定以本頁各 project 帳單欄及最新 native 收據為準。

共同維護：誰完成環境變更，誰以 native receipt 執行 refresh，再跑 check；讀者一律用新 revision，不能只改本頁或拿舊派工快取重用。共享資料不含任何秘密。 開發權威 refresh／refresh-ci／升版 render 後，jcv-shared-context-autosync.timer 每分鐘自動同步正式 jcv-dev：只傳非秘密 profile 與 check 必要收據，既有收據異 SHA 即中止不覆寫；完整候選 check 後原子切換，正式 check 的 revision／state SHA 必須相同。失敗不回退開發 refresh，在 /home/chenkuichen/app/test/.tmp/session-coordination.md 留 WARNING 並持續重試；告警解除才可宣稱兩端一致。staging 不自動喚醒或同步；開機操作前由 owner 沿既有 operator 補同一份非秘密封包、核 metadata 與兩端 check／revision／SHA。操作、收據與回退：~/.config/jcv-development/autosync/shared-context-autosync-report.md。

- 專用 CI native 快照：2026-10-24(Sat) 10:06:19 CST；RUNNING；獨立 default-deny 網路、無 SA／ingress。核心三台、project 數及既有服務驗收仍使用頁首快照，未在 CI 刷新時重驗。
- 專用 CI 驗收範圍：{"runnerOnlineProven": true, "witnessRunnerId": 37, "labels": ["self-hosted", "jcv-dev", "jcv-ci-1"], "requiredPrCiWitness": "PASS", "pr": 1368, "head": "a5d7106b3d9629ac109e491046a360c924bd5db3", "run": 38402080125, "attempt": 2, "job": 115341632922, "verifyLocalSuccess": true, "prScopeSuccess": true, "prScopeHost": "GitHub hosted", "wallSeconds": 2109, "memoryObservedPeakBytes": 6976720896, "diskObservedMinFreeBytes": 94819966976, "rootCleanupSuccessorProven": true, "workerAuditChecksPassed": 19, "userTimerNaturalStartProven": true, "userTimerEnabled": true, "idle30NaturalPoweroff": "PASS", "idleSeconds": 1801, "temporaryHoldRemoved": true, "witnessWarmRemoved": true, "monthlyModelWithReserveUsd": 112.11872, "nativeRunningHours": 4.160131944444444, "scopeBoundary": "P1 retained; P2/P3/P4 isolated per-repo ephemeral runners installed, each PR green and sole-repo cold wake proven; real parallel PR jobs measured. P3 CI-only PR21 merged and actual default push verified; P2/P4 workflow PRs remain unmerged; no production service deployment.", "productionTouched": false, "stagingTouched": false, "runner21Removed": false, "runner21FinalStatus": "offline; production service inactive/disabled", "handoff": "/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-ci-dedicated-vm.md", "report": "/home/chenkuichen/app/test/.tmp/ci-dedicated-vm/phase2/resume2/report.md", "additionalFixedMainCanary": {"status": "PASS", "scope": "ISOLATED_FIXED_MAIN_CANARY_FULL_CHAIN", "runId": 38453754647, "jobId": 115491078138, "runnerId": 40, "runnerName": "jcv-ci-1-canary-20261014", "branchSha": "d5eda7b258a2ea129b7314ef38cd55497cb1158c", "checkoutSha": "b9d7f299a0f37e93ee0871b30dc6ac1936fa9365", "wallSeconds": 2088.0, "resources": {"sampleCount": 418, "observedMinFreeBytes": 94578008064, "observedMemoryPeakBytes": 6986969088, "last": {"at": "2026-10-13(Tue) 19:53:13 UTC", "MemoryPeak": "6986969088", "MemoryCurrent": "[not set]", "ActiveState": "failed", "MainPID": "0", "Result": "exit-code", "freeBytes": 94940725248}}, "normalTimerRestored": true, "onlyCanaryLabelsNoJcvDev": true, "notification": "NOT_DELIVERED_NO_CALLABLE_SENDMESSAGE", "handoff": "/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-ci-canary-environment-20261014.md"}, "gitObjectCache": {"status": "PASS", "scope": "P1 same dedicated lane; fixed-source GitHub full chain and separate sealed-origin/main tree proof", "checkoutColdSeconds": 46, "checkoutWarmSeconds": 2, "newPackColdBytes": 1233778136, "newPackWarmBytes": 0, "mirrorAllocatedBytes": 1238863872, "persistentGeneration": "gen-1791981535485849614.git", "helperSha256": "0e8256609604e432cecfd8297e0d66345e2096217884087b4b4df8f75c15b22a", "warmRunId": 38561006012, "warmJobId": 115841821589, "githubSourceSha": "b9d7f299a0f37e93ee0871b30dc6ac1936fa9365", "sealedMainWitnessSha": "9086f7182e1bdde5d7edca6a805b735fc2db9949", "normalTimerRestored": true, "originalWrapperRestored": true, "rollbackNativePass": true, "receipt": "/home/chenkuichen/app/test/.tmp/ci-vm-git-cache/receipt.md", "handoff": "/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-ci-vm-git-cache.md"}, "runner21Stop": {"checkedAt": "2026-10-15(Thu) 22:56:41 +0800", "status": "STOPPED_AT_STEP_4_NO_DEDICATED_RUNNER_ONLINE", "productionStopDone": true, "githubRunner21": [{"id": 21, "name": "jcv-dev-runner", "status": "offline", "busy": true}], "dedicatedOnlineObserved": false, "witnessRerunRequested": false, "receipt": "/home/chenkuichen/app/test/.tmp/runner21-stop/receipt.json", "receiptSha256": "5aa1faeb4b7869a4f541a75a1397e516894bfc769a37bf7dc0965dfba97e63c7", "handoff": "/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-runner21-stop.md", "gcloudExpiryRisk": "dedicated wake unavailable on expired auth; CI fully stops without runner21 fallback", "priorWitnesses": "Other acceptance fields are historical; no current online/full job claim."}, "p4DedicatedLane": {"status": "PASS_NATIVE_PR_TWO_JOBS_WORKFLOW_UNMERGED", "repo": "qw2811569/jcv-courses", "pr": 6, "head": "480fbc9195cb8684644ed546807efbb334c2f929", "run": 39000168500, "event": "pull_request", "jobs": [{"name": "quick-checks", "jobId": 117301222230, "runnerId": 22, "runnerName": "jcv-ci-1-p4", "conclusion": "success"}, {"name": "imap-tests", "jobId": 117305640217, "runnerId": 23, "runnerName": "jcv-ci-1-p4", "conclusion": "success"}], "labels": ["self-hosted", "jcv-ci-1", "p4"], "osUser": "jcvp4ci", "nativeAuditChecksPassed": 18, "rootScratchAndCredentialsCleaned": true, "registrationsRemaining": 0, "p1OriginalControlAndWrapperUnchanged": true, "p1ResumedNativeActive": true, "wakeTimerEnabledActive": true, "globalAndP4HoldRemoved": true, "hostedFallback": "manual workflow_dispatch runner=hosted only", "witnessBoundary": "bounded native PR witness; unchanged P1 cold-start/idle30 mechanism not separately replayed", "claudeSourceReview": "R2 YES, B1-B4 closed; native acceptance performed by Codex", "merged": false, "productionVmOperated": false, "stagingVmOperated": false, "handoff": "/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-p4-ci-dedicated-vm.md", "report": "/home/chenkuichen/app/test/.tmp/p4-ci-selfhosted-20261017/report.md", "coldCycleEstimateMinutes": 37.2, "estimateAssumptions": "observed two-job wall + 4 min boot/admission + existing idle30; not actual billing attribution"}, "priorWitnessBoundary": "Historical CI full-job/cold/parallel witnesses retained. Current normal boot readiness recovery and queued job start are separately recorded in ciBootObservation; no new full-job completion assertion.", "perRepoRunners": {"status": "PASS_NATIVE_PR_COLD_WAKE_AND_CONCURRENCY", "at": "2026-10-17(Sat) 18:09:31 +0800", "cold": {"p3": {"pr": 10, "head": "23b7129b0a52342073eace636d50c9ca29c11448", "run": 39021731558, "attempt": 1, "url": "https://github.com/qw2811569/jcv-podcast/actions/runs/39021731558", "jobs": [{"id": 117364729164, "name": "fast", "runnerId": 22, "runnerName": "jcv-ci-1-p3", "startedAt": "2026-10-17T09:39:46Z", "completedAt": "2026-10-17T09:42:03Z"}]}, "p4": {"pr": 7, "head": "389f7a1c57ffa31037d31ec5cbd0b2fcfc3037a7", "run": 39022263526, "attempt": 1, "url": "https://github.com/qw2811569/jcv-courses/actions/runs/39022263526", "jobs": [{"id": 117366256970, "name": "quick-checks", "runnerId": 24, "runnerName": "jcv-ci-1-p4", "startedAt": "2026-10-17T09:47:07Z", "completedAt": "2026-10-17T09:48:15Z"}, {"id": 117366949553, "name": "imap-tests", "runnerId": 25, "runnerName": "jcv-ci-1-p4", "startedAt": "2026-10-17T09:50:15Z", "completedAt": "2026-10-17T09:53:45Z"}]}, "p2": {"pr": 3, "head": "13aac1ddd63bcd5519a9fe8ac29f9788a0ff436f", "run": 39023613736, "attempt": 1, "url": "https://github.com/qw2811569/jcv-agent-bridge/actions/runs/39023613736", "jobs": [{"id": 117370152597, "name": "fast", "runnerId": 22, "runnerName": "jcv-ci-1-p2", "startedAt": "2026-10-17T10:06:33Z", "completedAt": "2026-10-17T10:08:23Z"}]}}, "coldWakes": {"p3": {"nativeStoppedAt": "2026-10-17(Sat) 17:35:09 +0800", "controllerStartedAt": "2026-10-17(Sat) 09:36:32 UTC", "run": 39021731558, "wakeRun": 39021731558, "wakeRunDisposition": null, "soleRepoDemand": true, "controllerEventFile": "p3-cold-controller-events.jsonl"}, "p4": {"nativeStoppedAt": "2026-10-17(Sat) 17:43:58 +0800", "controllerStartedAt": "2026-10-17(Sat) 09:45:22 UTC", "run": 39022263526, "wakeRun": 39022263526, "wakeRunDisposition": null, "soleRepoDemand": true, "controllerEventFile": "p4-cold-controller-events.jsonl"}, "p2": {"nativeStoppedAt": "2026-10-17(Sat) 17:56:09 +0800", "controllerStartedAt": "2026-10-17(Sat) 09:57:42 UTC", "run": 39023613736, "wakeRun": 39022993630, "wakeRunDisposition": "Initial same-PR cold trigger failed on optional sibling checkout PermissionError; successor fixes fixture discovery and is validated separately, without another VM shutdown.", "soleRepoDemand": true, "controllerEventFile": "p2-cold-controller-events.jsonl"}}, "parallel": {"p3": {"pr": 10, "head": "f5960b80a1182c499c7034d4cdc7aef04086170a", "run": 39023466799, "attempt": 1, "url": "https://github.com/qw2811569/jcv-podcast/actions/runs/39023466799", "jobs": [{"id": 117369723723, "name": "fast", "runnerId": 24, "runnerName": "jcv-ci-1-p3", "startedAt": "2026-10-17T10:04:50Z", "completedAt": "2026-10-17T10:07:15Z"}]}, "p4": {"pr": 7, "head": "389f7a1c57ffa31037d31ec5cbd0b2fcfc3037a7", "run": 39022263526, "attempt": 2, "url": "https://github.com/qw2811569/jcv-courses/actions/runs/39022263526", "jobs": [{"id": 117368629178, "name": "quick-checks", "runnerId": 26, "runnerName": "jcv-ci-1-p4", "startedAt": "2026-10-17T09:59:38Z", "completedAt": "2026-10-17T10:00:58Z"}, {"id": 117369198169, "name": "imap-tests", "runnerId": 27, "runnerName": "jcv-ci-1-p4", "startedAt": "2026-10-17T10:01:37Z", "completedAt": "2026-10-17T10:05:12Z"}]}, "p2": {"pr": 3, "head": "13aac1ddd63bcd5519a9fe8ac29f9788a0ff436f", "run": 39023613736, "attempt": 1, "url": "https://github.com/qw2811569/jcv-agent-bridge/actions/runs/39023613736", "jobs": [{"id": 117370152597, "name": "fast", "runnerId": 22, "runnerName": "jcv-ci-1-p2", "startedAt": "2026-10-17T10:06:33Z", "completedAt": "2026-10-17T10:08:23Z"}]}}, "resources": {"sampleCount": 20, "githubConcurrentRepoPeak": 2, "nativeActiveRunnerPeak": 3, "memoryPeakBytes": {"jcv-p2-ci-runner.service": 1342853120, "jcv-p3-ci-runner.service": 2148188160, "jcv-p4-ci-runner.service": 2149531648, "jcvextras.slice": 5370695680}, "observedHostMinAvailableBytes": 30874914816, "observedMinFreeBytes": 88274948096, "observedSharedCpuPeakCores": 1.890693445942302, "observedHostCpuPeakPercentOf8Cpus": 24.429286039108685, "p1InactiveIdleUnder10SecondsSamplesDuringPeerActivity": 12, "cpuBoundary": "Peak between resource snapshots, not an instantaneous kernel CPU maximum", "memoryBoundary": "Kernel service/slice MemoryPeak, including charged page cache", "idleBoundary": "Observed reset during peer activity; original idle30 retained, no new full idle30 poweroff replay claim", "sampleScope": "All extra-lane samples on this boot, including failed initial P2 run39022993630, its fixed successor, and the later P3 content-owner run. Native three-lane activity is separate from overlap of the selected successful job attempts."}, "p1NativeControlWrapperPinsUnchanged": true, "extraCpuSet": "6-7", "extraMemoryMaxBytes": 6442450944, "workflowPrsMerged": false, "productionServicesTouched": false, "p5SharesP1": true, "p3WorkflowMerged": true, "workflowPrsMergedBoundary": "Not all workflow PRs merged: P3 CI-only PR21 merged and default push verified; P2/P4 remain unchanged/unmerged."}, "p3DefaultWorkflow": {"schema": "p3-default-ci-native-acceptance/v1", "status": "PASS", "at": "2026-10-18(Sun) 12:06:11 +0800", "scope": "P3 CI routing and actual default-branch push job; production writer not operated", "pr": 21, "head": "9ab83d5313225af4e6dd98f82121740d0e072d11", "mergedHead": "5898b04c37b75b44c26a50d24022868fcca367ac", "mergedAt": "2026-10-18(Sun) 12:01:14 +0800", "prRun": 39095128122, "prJob": 117579868248, "prRunner": 55, "defaultRun": 39095642435, "defaultJob": 117581389329, "defaultRunner": 56, "defaultRunnerName": "jcv-ci-1-p3", "defaultStartedAt": "2026-10-18(Sun) 12:03:01 +0800", "defaultCompletedAt": "2026-10-18(Sun) 12:05:13 +0800", "counts": {"node": 825, "python": 171, "admission": 8}, "skip": 0, "nativeFiles": [{"path": ".github/workflows/podcast-ci.yml", "sha256": "ef22d27dd976ad163a1cdb73eaf8ffa336c4298fc1c2b5ee5d801658c6a373ba", "sameAcceptedSource": true, "gitBlobSha": "ac81d4516a51a9767dfe9ee898e2a6e6ebce7b62", "nativeExact": true}, {"path": "scripts/ci/jcv-p3-ci-control.service", "sha256": "c7747c3f103376420bcfb7fe949c2dd3f0d01b19cd38c4d39cabd483ae373f47", "sameAcceptedSource": true, "gitBlobSha": "1a438dc9d0e944cddb120ef07bf6393b4ef29d8e", "nativeExact": true}, {"path": "scripts/ci/jcv-p3-ci-network.service", "sha256": "3048c047f3b73683b13ab2b49af2f2aeed05cd07db1e1217f690e873a5836b1d", "sameAcceptedSource": true, "gitBlobSha": "ae36f84b9e9798eb0002412c67c4d583d2afb43c", "nativeExact": true}, {"path": "scripts/ci/jcv-p3-ci-runner.service", "sha256": "428941460c3500a9e93babd1c3e50f8f42daf6f479a5f537945fde3cd6f65f71", "sameAcceptedSource": true, "gitBlobSha": "cd95f7cdbccaf6c79b5965edc9eeeb6bca726ba5", "nativeExact": true}, {"path": "scripts/ci/jcvextras.slice", "sha256": "f30b1da3ea7966e8fdd48c057af2aa9c5346034137c3a6d79808a9be35148f49", "sameAcceptedSource": true, "gitBlobSha": "ffc49100f3511c7bc1509f518f15ae52773f8c30", "nativeExact": true}, {"path": "scripts/ci/p3-guest.py", "sha256": "6ecf1c62e0d97b78d1e8cf5aa72eddd6c2ce98b34f8fcc06d2ff41cc2837f7fb", "sameAcceptedSource": true, "gitBlobSha": "31bb1af227e75d3604f3b15dd3fca52868e1dcb4", "nativeExact": true}, {"path": "scripts/ci/p3-install.sh", "sha256": "13ecc49013c95cef08551c573e20824f7e53e489cb98d4f3eb699ebc25dd1fa3", "sameAcceptedSource": true, "gitBlobSha": "6850137ac1c6860682caef240d9694bb4f6dabc8", "nativeExact": true}, {"path": "scripts/ci/p3-network.sh", "sha256": "a36cb4181007e8d9785413c4535006543a261632d11a143900a7d3f0780cb610", "sameAcceptedSource": true, "gitBlobSha": "dfd36a864e6ca7da4a48a9b295231ed63547db71", "nativeExact": true}, {"path": "scripts/ci/p3-register.sh", "sha256": "e0b6451b1975b4d754764ff18c161e035a91f5ffe5bf82b30b2c5d36e67b734f", "sameAcceptedSource": true, "gitBlobSha": "9572a9b4bccff025514f28634e1c25739d054c74", "nativeExact": true}, {"path": "scripts/ci/p3-wake.py", "sha256": "a7add3d632396e9edfa25eae0f5a1e6288c15201f2afc55a7b3b5f564b681101", "sameAcceptedSource": true, "gitBlobSha": "ae4badc5c55958121caeaf71705e777c7136e4ab", "nativeExact": true}, {"path": "scripts/ci/test_p3_ci.py", "sha256": "e267db26e303a71eeee999005a2437abd66c4c2332939548f49600460cdef7bb", "sameAcceptedSource": true, "gitBlobSha": "13434bcf6198b58e7fea9eb8613e33638558afe6", "nativeExact": true}], "reviews": {"codex": "ACCEPT final exact CI source/evidence and new base source split", "claudeRuntime": "Original R2 plus runtime delta exact", "claudeFinalEvidence": "ACCEPT subject9d709ccf881767892546cb27f4b55f12634115837557b0dc205fb4d5d72cf1dc; launcher0"}, "boundary": "Original cold/parallel native witnesses retained; no fresh cold wake, full idle30, cloud metadata/IAM/quota or production P3 writer claim", "artifacts": {"bug-ledger-ci-routing-pr-merged.json": "c3e90dcd35e38136773b96b0393ddd8c3e8e0bdc37f2ab8646952a440e83044e", "bug-ledger-ci-routing-default-run.json": "a43f8cfdad0af69d22724f325a0bf1c50287fc325b24510ff597862f3fe84e93", "bug-ledger-ci-routing-default-jobs.json": "2245fe4296cccfb72de7277566c92d94ce4d0437510407dd9369d13b6cf1c644", "bug-ledger-ci-routing-default-job.log": "c82e0da59540fb6a218589fcfeb5b8a013d981b3b6e296e434463a61c9f53d61", "bug-ledger-ci-routing-final-default-ref.json": "3eed5a5fdcef2ef7e47ddfe7905a2c9c1ac9c83a4c86ee8073a676b56244caaf", "bug-ledger-ci-routing-final-tree.json": "3c5f6ab5a53dd12c00ea3e0d953d578eb864b0d071a0fe07e641846dd675591e", "bug-ledger-ci-routing-workflow-blob.json": "13942ca2e152082fb9dbc4a8b156dc0ecdbcb47b4c6ed9bc25b155a9981ceb9a", "bug-ledger-ci-final-claude-report.md": "a58b9f387f7e691be6c646cb435f996a0eb9b7ed8f8a8d52faed1b2f0c2cad5b", "bug-ledger-ci-final-review-subject.json": "9d709ccf881767892546cb27f4b55f12634115837557b0dc205fb4d5d72cf1dc", "bug-ledger-ci-audit-receipt.json": "28ab07880efe5842b8168fff2d10a36ec069eeda50da3ae7c3021ebf11028e20"}}, "p3UnitDeadlineMetadata": {"status": "PASS_METADATA_ONLY", "at": "2026-10-18(Sun) 17:50:17 +0800", "instanceId": "955611109486997079", "keys": ["p3-parallel-bundle", "startup-script"], "unitSha256": "c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47", "runtimeMaxSecSource": 3000, "workflowMinutes": 45, "cleanupReserveMinutes": 5, "beforeMetadataSha256": {"block-project-ssh-keys": "dfe88090c5ed7ac2f32571f0fc822fda4d8cd281fc7138c7cd6db656f6e2d081", "ci-control-update": "70ecfe7e01db7631ba261261f103ba5ae2c9d7291d44aeab29555b371088a19b", "ci-payload": "a2c01bb2671941706b66e3948e494f9365586667aa4dc37547c148a549bee2f7", "ci-payload-sha": "f408d22b46a0b7d9d3e69b07b29da8f182235a9dbc3990c65a8236846bb5661f", "enable-oslogin": "4e523a5ae5b4636c75901b79fafbd3912e41dc7987414e688b09d4b436ff22b3", "p2-parallel-bundle": "caf0234dba2a55ce927d85d5c522e540968633517707ffdc58c935953d2cc700", "p3-parallel-bundle": "46626624d5e2d360c2f5ee5046bd22de128862560b97bba98457ae8440275c62", "p4-ci-bundle": "836c657c2fd761816e7e3278fe489b88931c105e66efee7d200b20d574b8082f", "p4-parallel-bundle": "ee651999b440964f2dd1381b366ab8bf5d2d4698bdc0a56d802b16ca86c6ae9c", "serial-port-enable": "dfe88090c5ed7ac2f32571f0fc822fda4d8cd281fc7138c7cd6db656f6e2d081", "ssh-keys": "622624e9bcc63115d7f59941386fa83ea37c00c839cbf97e0eded9274e6ac3bc", "startup-script": "0fdbc350eb57cae0655b5a05eb03cdcbfb72d1158eebdc704f13749b18f3e7e6"}, "afterMetadataSha256": {"block-project-ssh-keys": "dfe88090c5ed7ac2f32571f0fc822fda4d8cd281fc7138c7cd6db656f6e2d081", "ci-control-update": "70ecfe7e01db7631ba261261f103ba5ae2c9d7291d44aeab29555b371088a19b", "ci-payload": "a2c01bb2671941706b66e3948e494f9365586667aa4dc37547c148a549bee2f7", "ci-payload-sha": "f408d22b46a0b7d9d3e69b07b29da8f182235a9dbc3990c65a8236846bb5661f", "enable-oslogin": "4e523a5ae5b4636c75901b79fafbd3912e41dc7987414e688b09d4b436ff22b3", "p2-parallel-bundle": "caf0234dba2a55ce927d85d5c522e540968633517707ffdc58c935953d2cc700", "p3-parallel-bundle": "82214ed11331f4affae73b03492bf711154192e524799e5819b7c7f4a970d0bd", "p4-ci-bundle": "836c657c2fd761816e7e3278fe489b88931c105e66efee7d200b20d574b8082f", "p4-parallel-bundle": "ee651999b440964f2dd1381b366ab8bf5d2d4698bdc0a56d802b16ca86c6ae9c", "serial-port-enable": "dfe88090c5ed7ac2f32571f0fc822fda4d8cd281fc7138c7cd6db656f6e2d081", "ssh-keys": "622624e9bcc63115d7f59941386fa83ea37c00c839cbf97e0eded9274e6ac3bc", "startup-script": "29f099da2865c569179eb8cf0c1e81d3fab336a8de975b021fe120ee2cb18ee0"}, "allOtherMetadataPreserved": true, "applySource": "reviewed friday-r4-ci-timeout-operator.py", "applyReceiptSha256": "f708c519ab128415bf747bee10873504e85d4e1ee54bbd4b22ae8c5059883c52", "loaded50minProven": false, "newSameHeadFullJobProven": false, "currentNativeStatus": "RUNNING", "nativeLastStartTimestamp": "2026-10-18T02:58:18.016-07:00", "productionServicesTouched": false, "stagingTouched": false, "boundary": "Current proof is the P3 unit/startup metadata CAS and native VM/disk/network identity. Existing PR/cold/parallel/idle30/default-push witnesses are historical; no new full job or loaded RuntimeMaxUSec claim.", "naturalBootAfterMetadataProven": true, "newRunnerSetupProven": true}, "p3FridayCandidate": {"status": "NATIVE_JOB_IN_PROGRESS", "pr": 19, "head": "c9efbb1a2c7cb13e55a559b96c05af82d193e66c", "run": 39117365172, "job": 117645762355, "runnerId": 77, "runnerName": "jcv-ci-1-p3", "setupJob": "success", "jobStatus": "in_progress", "conclusion": null, "boundary": "New runner setup only. Full job/checkout-tree/cleanup/loaded RuntimeMaxUSec still pending. Draft feature repair-chain and production release remain incomplete."}, "visualCanonicalGate": {"status": "READINESS_RECOVERED_VISUAL_PENDING", "at": "2026-10-24(Sat) 00:47:51 UTC", "pr": 1512, "head": "5784c3a2f7f8053a3564dbdc594e0f1c988692ca", "sourceSubject": "20a869cc4c6f49d7460f25f9da8fe8948a065b9977b04ed769ccf57e57131371", "nativeInstallationPreviouslyCompleted": true, "newPackageInstallThisTurn": false, "startupSha256": "546b032d0ab7bcd5e8f5b1781cb1334660b3f44014e926deb23a22b77451ba40", "metadataFingerprint": "vXYNgi_gWhk=", "changedKeys": ["startup-script"], "fenceOperation": "operation-1792802177858-65e8b48f6b9fd-c9b9d8aa-d4a0aed3", "rootBootId": "925f4bb2-6187-4e0b-8a44-9c27acec2ee7", "observedFenceBeginBootId": "d702a504-591d-4f91-979e-8ba492e24c01", "newNativeLastStart": "2026-10-23T17:36:59.000-07:00", "nativeReadinessAccepted": true, "holdPresent": false, "holdSha256": "05f0994a7370bd95bd356d3449ffe506a88054c23e130c5b447a922b50e8a044", "wakeLockFree": true, "ciAdmissionsResumed": true, "visualGreenRedGreenProven": false, "merge": false, "handoff": "/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-24-visual-gate-apply3.md", "boundary": "PASS outer status means current native snapshot only; R3 readiness and task remain REJECTED; historical CI witnesses retained, no new full-job assertion.", "priorApply3ReadinessStatus": "STOP_NATIVE_READINESS_TIMEOUT", "recoveryBootId": "1295c7d8-7358-4e4c-8291-a8d7cba0cda9", "recoveryHandoff": "/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-24-ci-boot-observe.md"}, "ciBootObservation": {"status": "PASS_READINESS_AND_NATURAL_CI_RECOVERY", "normalStartCount": 1, "lastStartTimestamp": "2026-10-23T18:40:55.317-07:00", "bootId": "1295c7d8-7358-4e4c-8291-a8d7cba0cda9", "nonce": "10b9f01e-2bfa-464f-9a8b-0eb20501c8f1", "metadataAll12Exact": true, "metadataFingerprint": "vXYNgi_gWhk=", "holdPresent": false, "holdClearedAt": "2026-10-24(Sat) 02:01:54 UTC", "ciAdmissionsResumed": true, "naturalRecovery": {"at": "2026-10-24(Sat) 02:05:27 UTC", "status": "PASS_NATURAL_QUEUED_JOB_STARTED", "holdClearedAt": "2026-10-24(Sat) 02:01:54 UTC", "holdAbsent": true, "queuedJobCount": 39, "readErrors": 0, "started": [{"lane": "p1", "repo": "qw2811569/portfolio-dashboard", "jobId": 120707246220, "runId": 40039587581, "head": "abcb3d8ad78b05552001156d660f49d26da7f4c7", "status": "completed", "conclusion": "success", "runnerId": 634, "runnerName": "jcv-ci-1", "startedAt": "2026-10-24T02:05:05Z", "url": "https://github.com/qw2811569/portfolio-dashboard/actions/runs/40039587581/job/120707246220"}, {"lane": "p3", "repo": "qw2811569/jcv-podcast", "jobId": 120471084575, "runId": 39970356054, "head": "f121923dbff2d12d067d3d3b47c8538159008307", "status": "in_progress", "conclusion": null, "runnerId": 158, "runnerName": "jcv-ci-1-p3", "startedAt": "2026-10-24T02:05:17Z", "url": "https://github.com/qw2811569/jcv-podcast/actions/runs/39970356054/job/120471084575"}], "controllerEvents": "controller-after-release.jsonl", "manuallyTriggered": false, "boundary": "Queued-to-started on dedicated runner only; no claim of complete job success."}, "priorR3NegativePreserved": true, "priorBootSuccessProven": false, "visualGreenRedGreenProven": false, "merged": false, "handoff": "/home/chenkuichen/app/test/.tmp/codex-handoffs/2026-10-24-ci-boot-observe.md", "boundary": "Current normal boot/readiness and natural job start only; no new complete full-job or Visual green-red-green acceptance; no production/staging operations."}}。
- 專用 CI 收據：/home/chenkuichen/.config/jcv-development/evidence/ci-boot-observe-20261024-canonical-native.json
本次 launcher：physical cwd=/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024；shell hostname=jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal。worker 執行目錄與 write scope 以明確 execution root／manifest 為準；先核對 repo 與 VM metadata，不把共用 facts 當成所在主機身分。
<!-- JCV_SHARED_CONTEXT_END -->


<!-- BEGIN FULL V R1 AUTHOR TASK -->
# V 原作者唯一 R1 完整 task（待 Root 另行 SUBMIT）

只有實際收到Root具名真native task後才依本body施工。這是原初審REJECT後唯一targeted correction，不是第二輪實作／新預算。controller新metadata不需在remote找：下列新work-order、原Pi完整report、Root disposition與兩seed release原文已全文inline；Root candidate-development ruling也按要求全文inline。其他舊authority與source下列各pin已核存在同seed，請在自己的native checkout全文讀。Root84/外部physical checkout只作歷史來源，不可讀寫借用。


````````json
{
  "seed": "4ddf9c7805eff2dcf8dee68907658f6b2044ef46",
  "tree": "d586fca55c054db61c0e23c8b819dc100d4788e4",
  "branch": "p3/calendar-vs-r1-20261024",
  "owned_source_test_input_pins": [
    {
      "path": "podcast/tools/lib/research-mainline-job.mjs",
      "role": "V_R1_WRITABLE_PRODUCTION",
      "bytes": 58923,
      "sha256": "d760f6bf3a231bcbe5268196bf4b9115efc5bf643a407048b8c86610c6159a96",
      "git_blob": "6621820fc0180f04a7e4ab196792cf550ba3ab1b"
    },
    {
      "path": "podcast/tools/run-research-mainline-job.mjs",
      "role": "V_R1_WRITABLE_PRODUCTION",
      "bytes": 8697,
      "sha256": "a10580e7d9c63665d72f38783de52d7432877447e506e92add828120bfdc6c00",
      "git_blob": "9f03015058050e7fcd5da48d8d59f6bfbdca8770"
    },
    {
      "path": "podcast/tools/lib/research-mainline-strategy.mjs",
      "role": "V_R1_WRITABLE_PRODUCTION",
      "bytes": 85384,
      "sha256": "2cec61d85ba8b460bf15009aebefce0ff7586df6c1d641d9c9831c5e14b6bbfd",
      "git_blob": "4e9e241790d5684444af9a2fbb8da748ea9a484d"
    },
    {
      "path": "podcast/tools/lib/research-mainline-lineage.mjs",
      "role": "V_R1_WRITABLE_PRODUCTION",
      "bytes": 6550,
      "sha256": "e7b2f72259b3f90ae501f689b712665ebdb33120bd689277731fd9e7c9817637",
      "git_blob": "bf271a6d5843ec8427892cc0618f7508db09d6e8"
    },
    {
      "path": "podcast/tools/check-research-mainline-strategy.mjs",
      "role": "V_R1_WRITABLE_PRODUCTION",
      "bytes": 24962,
      "sha256": "c89bae7779a69e7e75fa826f3b77641eb9532a2fe58ba1b7e4569a808cca5d2f",
      "git_blob": "01077b614b9c936deb8ff392a8c42acd04a9d687"
    },
    {
      "path": "podcast/tools/run-research-mainline-job.test.mjs",
      "role": "V_R1_WRITABLE_EXISTING_TEST",
      "bytes": 53962,
      "sha256": "05a39e55066221a7072e8c6b95d7741b6ec98e0cbe811faabffea7986251b031",
      "git_blob": "b0713ac21634c7f9b3243741ec9610e52a40e7a4"
    },
    {
      "path": "podcast/tools/research-mainline-strategy.test.mjs",
      "role": "V_R1_WRITABLE_EXISTING_TEST",
      "bytes": 53115,
      "sha256": "cdcbd8fe92d9d7f34cb37c6ce1f7c3cea98c20118321a16631659c7aa730965e",
      "git_blob": "f6a49d8a15c9c8a530aa5aa7c74093aa745a764d"
    }
  ],
  "K2_K3_readonly_inputs": [
    {
      "path": "podcast/tools/lib/calendar-source-binding.mjs",
      "role": "UNACCEPTED readonly source/fixture/current test; final frozen tests follow calendar U2/F owner handoff",
      "bytes": 34204,
      "sha256": "4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f",
      "git_blob": "efc06c5319f3801504dc9dac3f2c911b509af1be"
    },
    {
      "path": "podcast/tools/prepare-research-mainline-calendar.mjs",
      "role": "UNACCEPTED readonly source/fixture/current test; final frozen tests follow calendar U2/F owner handoff",
      "bytes": 21670,
      "sha256": "9119d9e3d16f530a2d0a8abb328bbbab28dd9cc604311e44a50bbd6569281ccd",
      "git_blob": "53236c7ea0fb3506f4e37d109c66c5b0601d60bf"
    },
    {
      "path": "podcast/tools/testlib/calendar-source-binding-fixture.mjs",
      "role": "UNACCEPTED readonly source/fixture/current test; final frozen tests follow calendar U2/F owner handoff",
      "bytes": 6268,
      "sha256": "797f1cec507d7f33182ab678a3cab9ea9d514a6e4e0be56b9a65e00126cce335",
      "git_blob": "678a014cff3364b987d13ff90334c51a044dd4df"
    },
    {
      "path": "podcast/tools/lib/calendar-source-binding.test.mjs",
      "role": "UNACCEPTED readonly source/fixture/current test; final frozen tests follow calendar U2/F owner handoff",
      "bytes": 28041,
      "sha256": "7560f0ae63703a7eebf7939e23c7db4fec74cfa9227373f6151e72b499907312",
      "git_blob": "bd2855ca7106b0f7552aca25dc753cf69a0d9bca"
    },
    {
      "path": "podcast/tools/prepare-research-mainline-calendar.test.mjs",
      "role": "UNACCEPTED readonly source/fixture/current test; final frozen tests follow calendar U2/F owner handoff",
      "bytes": 11223,
      "sha256": "43fbb13a7b0312101420920ed9259a5eb1240d13dea4d454ba2edb6309923ff1",
      "git_blob": "4f221b4d07e122fbe1c1fba2903bad83d28f0c79"
    },
    {
      "path": "podcast/tools/calendar-source-binding.integration.test.mjs",
      "role": "UNACCEPTED readonly source/fixture/current test; final frozen tests follow calendar U2/F owner handoff",
      "bytes": 1064,
      "sha256": "bf6b4b6981786dd82dd29c4db5fd085340dac02a021f30c58ad384c5ce7c3218",
      "git_blob": "9463e0384dee84ed991431224ccd9f64846ec886"
    },
    {
      "path": "podcast/tools/calendar-source-binding-fence.integration.test.mjs",
      "role": "UNACCEPTED readonly source/fixture/current test; final frozen tests follow calendar U2/F owner handoff",
      "bytes": 19979,
      "sha256": "b94aaded40e2ce1c8fc1691e34ff5ce245e73e3e13c82b7d8bc542202001f7bb",
      "git_blob": "e2af44f893afd604559648bd33b8d5ea70eb05af"
    },
    {
      "path": "podcast/ep58/下週族群風向/twse-holiday-schedule.json",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 3774,
      "sha256": "7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117",
      "git_blob": "b0dfb83161104ad5869cc4e494d4abd5b4200a09"
    },
    {
      "path": "podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-authority-url-native.body",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 113085,
      "sha256": "07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f",
      "git_blob": "31755b09dfed55e7474e317d90762f960a4b9a4f"
    },
    {
      "path": "podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-native-extraction-reused.txt",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 363,
      "sha256": "7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7",
      "git_blob": "24957a1448c5eef8eed4e6e08b04aa95e372f9ed"
    },
    {
      "path": "podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-url-native.body",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 703,
      "sha256": "5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220",
      "git_blob": "58b7d99fd24dd37ce7649348505a7819452f5c4f"
    },
    {
      "path": "podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-text.html",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 470,
      "sha256": "9132ff20a8aa5690bd748931976f2612af83ee70ad91dc912e255fed16971aa1",
      "git_blob": "0ac591a3fb2736499bea671332bf21ec7e4d3d6b"
    },
    {
      "path": "podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/root-direct-official-source-readback.json",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 1903,
      "sha256": "89f6fc2b3ed66b7d772dcb7f039f893d6aa491cb873ec3a8f540c96860a7f119",
      "git_blob": "246347847710f5cad165ffababc713ae207823a4"
    },
    {
      "path": "podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 183535,
      "sha256": "ba24b401d0591669040e485e3c986014c23f9796ed424315264678d26d0a159e",
      "git_blob": "df5a2901f00af62511e5345611a66b07e44a42cf"
    },
    {
      "path": "podcast/review/system-completion-2026-10-24/C02-S2-forward-profile-clarification/clarification.md",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 12174,
      "sha256": "c3fcc131d2e70ebf5d754e657e0a56e4d68931559ae11fb16795bbc3ff5211bf",
      "git_blob": "556f1a405f5d8ae754f0843f7ec6cf270cdbe8f9"
    },
    {
      "path": "podcast/data/strategy-evaluation/research-mainline-shadow-policy-v1.json",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 1285,
      "sha256": "43f188b3947675874fe4c286285675228f42fa2b7d345efe8eebd2e0530b5307",
      "git_blob": "73ee9f55cbd5631c1a0db607f60370c5c7cfd769"
    },
    {
      "path": "podcast/data/strategy-evaluation/research-mainline-shadow-policy-v2.json",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 2091,
      "sha256": "d19777d657edf76452ca4d3b86215a7951ad2d5b826743d245b61d6315cfa171",
      "git_blob": "e9502e5a3e96d0aee3f4fa80f7925523dec9c230"
    },
    {
      "path": "podcast/data/strategy-evaluation/research-mainline-shadow-policy-v3.json",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 2156,
      "sha256": "17d2f226b121c23360c6b818adecb4ba28f778eb118d407f9d4256f37264db84",
      "git_blob": "bf63944f48bd20df72fc5738780ad47b594de0ab"
    },
    {
      "path": "podcast/data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 1404,
      "sha256": "d5e4054f31723d0c8c2f78f03a6535b8f1e2343b3143fed72b4f1605cc95e3d1",
      "git_blob": "197e81484daa17d6b4fa294ceb836de7ab6efdab"
    },
    {
      "path": "podcast/data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json",
      "role": "K2 fixture literal official/receipt/profile/policy dependency",
      "bytes": 1336,
      "sha256": "dcbc7c5460c25a2e77485a6deae3170e369c4b8f9aaa0ee73b8d2ad502aeadb1",
      "git_blob": "6139fb54a0cf9007ad27228fcf1bede3deb362bd"
    },
    {
      "path": "podcast/tools/lib/run-child.mjs",
      "role": "ACCEPT_NARROW_PENDING_EXACT_INTEGRATION readonly input",
      "bytes": 7368,
      "sha256": "a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000",
      "git_blob": "0512daffe7309f46d5d0166e19d0f0b85ab06880"
    },
    {
      "path": "podcast/tools/lib/run-child.test.mjs",
      "role": "ACCEPT_NARROW_PENDING_EXACT_INTEGRATION readonly input",
      "bytes": 24006,
      "sha256": "d792f7c1062c66f66fd0dce4ad674931d21b342852262df40fefca4e9ca3a38a",
      "git_blob": "d5cfd5491d56b28c98f592774cb285bcf2d18a84"
    }
  ],
  "legacy_accepted84_declaration_and_body_boundary": [
    {
      "path": "podcast/tools/lib/research-mainline-strategy.mjs",
      "export": "parseResearchMainlineTradingCalendar",
      "declaration_line": 240,
      "closing_line": 285,
      "declaration_raw": "export function parseResearchMainlineTradingCalendar(raw) {",
      "function_byte_range_half_open": [
        9240,
        11399
      ],
      "function_bytes": 2159,
      "function_sha256": "1fc67978a0e9ffa63e3f5dc9a0e42f6df969f6dca87722c7ed29e36c10e3ae4f",
      "body_byte_range_half_open": [
        9299,
        11397
      ],
      "body_bytes": 2098,
      "body_sha256": "bd2287db1b657fd843ada2f19f4eddd431997926adf18e0acc7180cc0bd625fd",
      "accepted_file_bytes": 84746,
      "accepted_file_sha256": "2f91d01ea58dbdb77db9765c15570ba8c7b42dde5c8ddea4e1082611a169e2c6",
      "accepted_git_blob": "8afb06afa0358a1fb0c242c585b271dce11a299a",
      "working_equal_accepted": true,
      "candidate_function_byte_range_half_open": [
        9333,
        11492
      ],
      "candidate_function_lines": [
        241,
        286
      ],
      "candidate_body_byte_range_half_open": [
        9392,
        11490
      ],
      "candidate_function_and_body_exact_accepted84": true,
      "candidate_function_lines_are_inclusive": true
    },
    {
      "path": "podcast/tools/lib/research-mainline-lineage.mjs",
      "export": "loadResearchMainlinePolicyLineage",
      "declaration_line": 57,
      "closing_line": 95,
      "declaration_raw": "export function loadResearchMainlinePolicyLineage({ podcastDir, activeRef }) {",
      "function_byte_range_half_open": [
        2384,
        4681
      ],
      "function_bytes": 2297,
      "function_sha256": "dbd09845073abee20845fa0e5b587a53ec31bebda62e22aca24bc888e5255fff",
      "body_byte_range_half_open": [
        2462,
        4679
      ],
      "body_bytes": 2217,
      "body_sha256": "cf6a7c41a2873138c2d8d88f5cee772063e88725eb28f80f4dda6b6ec54245d2",
      "accepted_file_bytes": 6550,
      "accepted_file_sha256": "e7b2f72259b3f90ae501f689b712665ebdb33120bd689277731fd9e7c9817637",
      "accepted_git_blob": "bf271a6d5843ec8427892cc0618f7508db09d6e8",
      "working_equal_accepted": true,
      "candidate_function_byte_range_half_open": [
        2384,
        4681
      ],
      "candidate_function_lines": [
        57,
        95
      ],
      "candidate_body_byte_range_half_open": [
        2462,
        4679
      ],
      "candidate_function_and_body_exact_accepted84": true,
      "candidate_function_lines_are_inclusive": true
    },
    {
      "path": "podcast/tools/lib/research-mainline-lineage.mjs",
      "export": "expectedResearchMainlinePolicyEntry",
      "declaration_line": 98,
      "closing_line": 106,
      "declaration_raw": "export function expectedResearchMainlinePolicyEntry(lineage, { episode, selection_date: selectionDate }) {",
      "function_byte_range_half_open": [
        4794,
        5229
      ],
      "function_bytes": 435,
      "function_sha256": "8ecdbaf44c4824a3dadc3d0d11539d8bc92142290aa72419a39a8e9e27e8ca6d",
      "body_byte_range_half_open": [
        4900,
        5227
      ],
      "body_bytes": 327,
      "body_sha256": "fd61de01df4b358975260997fd7882ac5f91dc76d471b0f052f8f9b5a955fe54",
      "accepted_file_bytes": 6550,
      "accepted_file_sha256": "e7b2f72259b3f90ae501f689b712665ebdb33120bd689277731fd9e7c9817637",
      "accepted_git_blob": "bf271a6d5843ec8427892cc0618f7508db09d6e8",
      "working_equal_accepted": true,
      "candidate_function_byte_range_half_open": [
        4794,
        5229
      ],
      "candidate_function_lines": [
        98,
        106
      ],
      "candidate_body_byte_range_half_open": [
        4900,
        5227
      ],
      "candidate_function_and_body_exact_accepted84": true,
      "candidate_function_lines_are_inclusive": true
    },
    {
      "path": "podcast/tools/lib/research-mainline-lineage.mjs",
      "export": "assertResearchMainlinePolicyRefIsEffective",
      "declaration_line": 108,
      "closing_line": 114,
      "declaration_raw": "export function assertResearchMainlinePolicyRefIsEffective(lineage, { episode, selection_date: selectionDate, policyRef, label }) {",
      "function_byte_range_half_open": [
        5230,
        5673
      ],
      "function_bytes": 443,
      "function_sha256": "1e78bde4886576df36ced8bac88dc55694046fcca11f84dfcb3b220d298509b9",
      "body_byte_range_half_open": [
        5361,
        5671
      ],
      "body_bytes": 310,
      "body_sha256": "a623ce5630a5937f1cddea86785907c7e5fa9ce9020839054018734d766cb104",
      "accepted_file_bytes": 6550,
      "accepted_file_sha256": "e7b2f72259b3f90ae501f689b712665ebdb33120bd689277731fd9e7c9817637",
      "accepted_git_blob": "bf271a6d5843ec8427892cc0618f7508db09d6e8",
      "working_equal_accepted": true,
      "candidate_function_byte_range_half_open": [
        5230,
        5673
      ],
      "candidate_function_lines": [
        108,
        114
      ],
      "candidate_body_byte_range_half_open": [
        5361,
        5671
      ],
      "candidate_function_and_body_exact_accepted84": true,
      "candidate_function_lines_are_inclusive": true
    }
  ],
  "focused_argv": [
    "$ACTUAL_NODE_BIN",
    "--test",
    "--test-concurrency=1",
    "podcast/tools/run-research-mainline-job.test.mjs",
    "podcast/tools/research-mainline-strategy.test.mjs"
  ],
  "new_evidence_prefix": "podcast/review/system-completion-2026-10-24/C02-S2-VS-V-R1-source/",
  "all_other_seed_paths_readonly": true
}
````````

## 已在此seed的原義務檔（依path全文讀，SHA均已核同bytes）

| path | bytes | SHA256 |
|---|---:|---|
| podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/root-ruling.md | 3497 | a52d164fe120129189a3aad8a9dbc2ebb7e4978a9b612da1df98d11c662f72e0 |
| podcast/review/system-completion-2026-10-24/C02-S2-V-work-order/work-order.md | 9240 | b890984ba9422e8a6bc6c99aee06c9f93797ca0c437b2a525f9c21b0ac3cc1e0 |
| podcast/review/system-completion-2026-10-24/C02-S2-V-work-order/prompt-draft.md | 1759 | 9254c9454ed8f23419570fc2f9d9bbe663d7dc0b209928ac75a6157257d217db |
| podcast/review/system-completion-2026-10-24/C02-S2-V-work-order/references.json | 6982 | 712d09f2158751e68181c8bac75b9799b7a7d9366a6d82f0e3f589633b3cf6c9 |
| podcast/review/system-completion-2026-10-24/C02-S2-V-preflight/primer.md | 18131 | 8b176555613178147ab65e8feec26e92a4c3c822208e22b9b5a9583433e3e32f |
| podcast/review/system-completion-2026-10-24/C02-S2-V-preflight/normal-fixture-construction-route.md | 18834 | b788a26c0b5cd8b54da5e369e6c446a7bcf8b211abe8ff43b9720abcbf93b5ca |
| podcast/review/system-completion-2026-10-24/C02-S2-V-prehistory-local-proof/manifest.json | 9345 | b974c18c278287e92cc67d298343a17cbfb9dc099c770568d648a18a6bd11eb3 |
| podcast/review/system-completion-2026-10-24/C02-S2-S-cli-transport-proposal/root-choice-clarification.md | 3998 | d30ca50f236e36fa165e2573cb3a7b67fa56bb26c7d9ba4c50e7ad4fc44e5c34 |
| podcast/review/system-completion-2026-10-24/C02-S2-companion-wire-review/report.md | 3869 | 31d241c4c3ca9cabc997bd5ca2b501cf650dece24385ebac7919f801fbf6fec6 |
| podcast/review/system-completion-2026-10-24/C02-S2-pi-design-v2/report.md | 26415 | 9b78eecb19d1250517a0206b7db8c0ae55d61945cb622eb9280e8dcd7cf23cdf |
| podcast/review/system-completion-2026-10-24/C02-S2-pi-design-v2/fence-review.json | 66021 | b9fa1d2454d303b8ac2d534925adab2f143aa3d32e0b04d76ce1c065e56769a0 |
| podcast/review/system-completion-2026-10-24/C02-S2-root-dispatch/controller/continuation-boundary.md | 27413 | 62d9b9dad04e42e93ed38b4f48396a49eb408f206e3406b151eedb3a6c1fc89d |
| podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/common-input-pins.json | 46181 | a7d93be2285364412e3703ee14af8c7b4a3c8fff8dc317e112c6aa9142760ca8 |
| podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/candidate-input-amendment.json | 3630 | dfb5a93a495968298796f479c0d334c6d43e965111d53ede61c97df5dfad8ce8 |
| podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/command-amendment.json | 4575 | 31938907571d4f08e40f7f7e0b5761dc11a8745c0a423095261edfdc83877893 |
| podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/legacy-body-pins.json | 4441 | 6a52a90ea06c815346966e2ff832b8b889e3a5dd5fb07c1b34adabd493a5b011 |
| podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/author-delivery.md | 3232 | b6392b694fe85a7a971216ea9f7661fbc624b4cac745250ab6a9a9b5d33d4f6f |
| podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/V-final-prompt.md | 3295 | 4c1e04c47f9f4fc168cebd233f00ab2b5be78b15b91031f301f1eb3c0bfc1982 |

原prehistory manifest49件已逐件Git bytes/SHA驗相符，仍只LOCAL_SYNTHETIC前置；不要執行其舊harness。common accepted_scope_pins的84ee before僅歷史，本body core input pins才是4dd當前起點；原candidate-input-amendment的兩K2tests凍結28041/19979，U1 failedprefix不採。

<!-- BEGIN INLINE work-order.md (this supplied body) -->
# 原 V 唯一 R1：六點 source/proof targeted correction

狀態 DRAFT_READY_FOR_ROOT_REVIEW_NOT_SUBMITTED。只準備 metadata；沒有 Cloud、產品套用、測試或 refs 操作。Root 已採唯一 V 初審 REJECT findings；初審用1次，原 targeted fix 尚未用，這是它的唯一 R1，不新增修輪。原五production／兩existing tests、金融門、正常終點、F31–F33全部義務及第一次RED停點保原。

## 固定起點與權威覆蓋

候選 seed 4ddf9c7805eff2dcf8dee68907658f6b2044ef46，tree d586fca55c054db61c0e23c8b819dc100d4788e4，branch p3/calendar-vs-r1-20261024；兩份 Root release/readback 已 exact 核實，並以 Git object 讀核。這是未接受候選：含原四票87 native delta（14prod/2tests/71證據），不含U1 failed prefix091a或captured c836 helper。K2 helper仍34204/4d644e…唯讀UNACCEPTED；K3既有窄採child/test唯讀，不冒全K接受。Root84沒有這份候選API整合，不能從Root84重建或拿local physical候選冒remote seed。

原 work-order.md、references、primer、normal-fixture-construction-route、prehistory、Root choice／companion／boundary與原金融Done全文適用。舊「等K2接受才能source開發／DRAFT未seed」只由 Root candidate development ruling及本次實際seed覆蓋；K2未接受不能再作免交原normal的理由。source最終接受、43rows/90groups、原92、fullK2/C14/CI、fullS2/native/formal仍held。此稿本身不是 Root SUBMIT_RELEASE；只在實際收到具名真task後施工。

你不是唯一作者，保他人與dirty/untracked。只改下列五prod及原兩tests，其他source/helper/fixture/P/Q/舊證與別票全readonly；不新module、共享recorder、gate平台、WT/branch、另一harness或小suite。
| 原owner path | seed bytes | SHA256 |
|---|---:|---|
| podcast/tools/lib/research-mainline-job.mjs | 58923 | d760f6bf3a231bcbe5268196bf4b9115efc5bf643a407048b8c86610c6159a96 |
| podcast/tools/run-research-mainline-job.mjs | 8697 | a10580e7d9c63665d72f38783de52d7432877447e506e92add828120bfdc6c00 |
| podcast/tools/lib/research-mainline-strategy.mjs | 85384 | 2cec61d85ba8b460bf15009aebefce0ff7586df6c1d641d9c9831c5e14b6bbfd |
| podcast/tools/lib/research-mainline-lineage.mjs | 6550 | e7b2f72259b3f90ae501f689b712665ebdb33120bd689277731fd9e7c9817637 |
| podcast/tools/check-research-mainline-strategy.mjs | 24962 | c89bae7779a69e7e75fa826f3b77641eb9532a2fe58ba1b7e4569a808cca5d2f |
| podcast/tools/run-research-mainline-job.test.mjs | 53962 | 05a39e55066221a7072e8c6b95d7741b6ec98e0cbe811faabffea7986251b031 |
| podcast/tools/research-mainline-strategy.test.mjs | 53115 | cdcbd8fe92d9d7f34cb37c6ce1f7c3cea98c20118321a16631659c7aa730965e |

## 六點精確 hunk map（行號以此seed為準）

| 原Pi點 | 自有source hunk | 必須閉合的行為／拒絕線 |
|---|---|---|
| V-R1-01 入口／own context | CLI17–24、31–73、75–122；job inspect128–279、readState554–565、run617–637 | 先由原operation選E，再判new profile／任一owned residue／v4 job/issuance與own required branch。flags按實際出現判all-or-none，JSON null不能冒未提供；descriptor及binding_ref closed full triple，物件欄序不影響同值比較；ABS/physical root、E/date/purpose/profile/G mismatch用frozen typed critical拒絕。public job/check/inputs/revision/scheduled/resume、ALREADY及journal shortcuts在回傳或effect前遵守同branch。新job保存own immutable context；跨process重讀真K私有handle；已consumed/issued以自己的binding_ref/G核，不強逼等於ambient新PIN。必要missing/partial不得legacy fallback。 |
| V-R1-02 F31所有effects | job640–652、661–811、854–897，尤其671/678/712/724/736/749–766/782/803/811/855/879/894/897 | 八stage與各兩attempt逐phase列實際mkdir/prompt/attempt資料、reservation、INTERRUPTED/resume、done/outputSHA、no-attempt adoption、proposal pair/revision、mutual prefix、state/runs/history/stop。child先寫attempt材料；每await返回後下一persist/adopt重新fresh，最後同步leaf才採canonical。reservation前source拒絕0spend；合法reserve後漂移保已耗budget，不refund/rebuy。onSpawn同步PID/state只在同一次start leaf，不能nested leaf，其他寫入無此例外。 |
| V-R1-03 typed不洗business | job所有generic catches：inspect137/160/175/185/217/225/253、decision364/385/398/408、runner775、inventory854、assembly931、commit999–1009與stop811 | 原typed source error先原物件上拋，先於restore/unlink/journal business分類及caller stop。K3 CHILD_START_CLEANUP_INCOMPLETE保原error/cause/log_fd_closed/group_gone；正常drain保原identity。ordinary checker failure仍保原CAS rollback；finally僅清實際取得的own locks，source invalid後不得以rollback洗回canonical。不改K2/K3分類或假造cleanup成功。 |
| V-R1-04 真獨立v4 | strategy1006–1195（尤其1029–1032與1180–1185）、lineage117–125、job build512–551/assembly920–932、checker186–260 | 同時修loader回null與policy-v3尾端硬拒v4兩處。v4由當次K私有handle的own G/B、annual projection、effective policy lineage、range推導；獨立dispatch，不剝成v3、不造legacy calendar WeakSet brand。只兼容原effective policy-v3，不創policy-v4、不放寬v1–v3或原金融尺。assembly不自比issuance.calendar_source；checker真核E/date/purpose、有效fullrefs、所需range union及bound≤cutoff≤decision≤issued/原authority時間門。 |
| V-R1-05 closed7各pair | V原契約涵蓋的實際payload寫入／checker／promotion點（對照F31與F33 commit953–1013） | 每target自己的sidecar：contract,artifact_ref,binding_ref,episode,date,purpose,generations；完整raw triples與suffix，root=physical repo/podcast；date/purpose來B，generations只view_generation。checker前pin同一exact payload+sidecar raw；await在leaf外，lastfresh重讀原pair與own fullsource才同步promote。final僅artifact_ref.path改canonical，payload bytes/hash及其他來源欄不變。partial/missing/foreign/drift一律fail closed，不能共用latest或legacy fallback，不能稱兩rename原子；沿原transactions/ownlocks recovery。 |
| V-R1-06 module setup＋原tests | CLI module18/default24/75–76；原run job.test22–39及其public main fixture、原strategy.test | 延後真正需要時才解析default workspace，或沿原明確dependency injection/設定；不得空root fallback、skip/改弱assert/新loader。補真closed JSON（含null/extra/missing nested triple）、normal與雙OS採證在原兩tests，不能只修import交件。 |

四個legacy whole declaration及body逐byte保原：parseResearchMainlineTradingCalendar、loadResearchMainlinePolicyLineage、expectedResearchMainlinePolicyEntry、assertResearchMainlinePolicyRefIsEffective；實際candidate範圍／SHA見input pins。共用legacy policy/date validators及module初始化不加K read/PIN/leaf/gate，避免K fresh→V底層→K fresh遞迴；新增gate只higher job/CLI/checker或獨立v4 dispatch。各legacy分支既有assert/closed keys/replay保持。

## 原Done：真normal與雙OS均必做

正常資料沿原已封LOCAL_SYNTHETIC seq1–8 fixture/recipe，在自有隔離root重建或ordinary copy，不動原49件前歷史。真K producer→public main/job→synthetic own-party memos/proposal/mutual→ep68 10/30 sequence9 STOCK v4→index及journal COMMITTED→原完整checker。entry11/02、exit11/06、applied_exceptions=[]但G雙issuer inventory非空且五refs真全，lookback/實際range union⊆B.range⊆G.scope；正常check/inputs/revision/scheduled/resume也真到原ports。bound≤cutoff≤decision≤issued及原authority recorded_at<issued、date-only/微秒/receipt門都保；futureclock只public dependency injection，不mock全域Date或改MISSED真now。prehistory8不抵seq9，CASH/MISSED/AUTHORITY_REQUIRED不代STOCK。

原max2/CASH exclusive、finite prior returns、reversal/momentum/quiet、fundamental同比、window內catalyst、≥2 candidates/peer/deepdive、chip risk_only/VETO、UNIVERSE/required roles、各party own簽同一decision SHA、sequence及所有原金融gate保原work-order；不重抄case表、不造真人／金融核准或外部報價。

A/B必為兩個獨立OS process。A持own B/G在leaf外barrier，B只改A已bound own ref，A恢復typed拒絕，下一實際write/spawn counter=0且barrier前後目標bytes/SHA/inode exact；保此前合法effects。逐八stage/兩attempt、reserve、await adoption/state、revision/resume、真runChild spawn+同步onSpawn、F33入口列normal/negative actual port receipt；保存PIDs/start/argv、barriers、before/after、actual error/cause、callbacks及ownlock cleanup。不用K3單元proof、countingRunner、summary census、import失敗後「0effects」取代V整合。這些proof由原兩owned tests在同一次focused內觸發；不另開harness、proof命令或小suite，不叫真Claude/Codex外部模型。

## 唯一run與原件交付

先一次靜態寫齊六點source、全部原normal/正反tests與採證，才封final execution-before並跑唯一focused。不得先跑syntax/import/probe、先只修setup跑一回、另跑normal harness或試錯。dependency preflight只純讀native package/lock/已裝repo-local manifests及runtime path/version，不借其他checkout、install/upgrade、preload/shim。真缺依賴交exact缺項及0run；不以候選接受未到免normal。

````````json
["$ACTUAL_NODE_BIN", "--test", "--test-concurrency=1", "podcast/tools/run-research-mainline-job.test.mjs", "podcast/tools/research-mainline-strategy.test.mjs"]
````````

只將第一個ACTUAL_NODE替換實際Node絕對execPath，其餘arguments exact。記真Node version，不冒Node24；完整stdout/stderr/exit/footer、不加filter。第一次RED保真raw/partial receipts/missing即停，跑後source/test一byte不得改或重跑；通過也不擴suite。Root/controller的同版focused／整合另由Root原額度裁定，作者無自行rerun/派Pi權。

R1唯一新evidence prefix為 podcast/review/system-completion-2026-10-24/C02-S2-VS-V-R1-source/；這只覆蓋舊author-delivery的V初票evidence prefix，所有原證唯讀。保baseline與final execution-before分開，七owned執行版完整副本及before/executed/after/delivered同bytes；K2/K3/legacy/PQ inputs也真pins。交逐port原call/error/cause/callback/UTC/hrtime/PID及normal cleanup前真request、七K artifacts、payload/companion pairs、fullrefs、signatures、index/journal/checker，全部小檔透過native完整diff可取；source後改版、post-call假before、合成ns／raw行號／未跑PASS／空invocations不能補證。只有跑後raw行號映射與manifest屬metadata可做。

native staging只精確git add自有七檔及新R1 evidence；無add-A／整review／secret／大型媒體，不改其他owner／歷史任何bytes。失敗不採R1 delta即止，保舊native及負件，不rollback他人。Root最後原Pi／source接受和整合另裁；目前全部held。0自派Cloud/Pi/Claude/agent/外部API/VM/CI/部署/訊息。

<!-- END INLINE work-order.md -->

<!-- BEGIN INLINE V-report.md —唯一已完成初審，全文 -->
原件 podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/controller/pi-initial-packets/V-report.md；7087 B／SHA256 891d79ba786680ea9a077f4c9535f402dbc436c0222bc265a864586231978ef1。
**裁定：REJECT（source有實質缺陷，原Done亦INCOMPLETE）；首次focused RED是import/setup失敗，不是產品guard實測RED。**

本次僅依提供原文判讀，未使用工具。這是V初票的唯一獨立初審，不消耗或授予定點修正／執行。

## 一、保留的窄進展

- 四個transport flags已加入；writer禁`--now`及scheduled原時段判斷未被刪除。
- writer有真K2 read／refresh接線，非只相信CLI JSON；亦有E/date/purpose比對。
- `startGuard`確實由job傳到launcher再傳`runChild`；commit新增settlement lock外、source leaf內的同步effect結構。
- issuance保留原payload並新增v4及三key `calendar_source`；legacy四個frozen底層body未見本票修改。
- runner／assemble兩處已有typed source先上拋的局部處理。

上述均不等於逐port閉合、正常STOCK成功或V source接受。

## 二、實質source缺陷與一次bounded correction map

### 1. `run-research-mainline-job.mjs`：入口及bound routing

`calendarSourceContext:62–73`讀optional PIN後，無flags直接`return null`；**即使已有合法PIN也能退回legacy**。public job同樣接受null。check／inputs未呼叫此context；scheduled及job的提前返回，也可能先於own-source核驗。

修正範圍：

- 原operation先選E，再辨owned residue／v4 job／issuance及required branch；flags缺漏不得降級。
- public job、check、inputs、resume、ALREADY及journal shortcuts均須遵守同一原branch義務。
- consumed／issued以自己保存的immutable binding_ref讀K，不強迫等於ambient PIN。
- 新job須持久保存其own context；目前僅`ctx.calendarSourceHandle`記憶體欄位不足以支援跨process resume。
- 四flags按**是否出現**驗完整性；目前Boolean判法會把JSON `null`等當未提供。
- binding_ref須closed full triple；不要用`JSON.stringify`比較物件key順序。root須符合ABS／physical規則；context不符應critical typed拒絕，不能只拋普通Error。

### 2. `research-mainline-job.mjs`：F31尚大量未接

`mkdir:640`、journal rename:671、runs/state:677–678、brief寫入、reservation及await後state仍在最後leaf外。一次初始refresh不能覆蓋後續effects。

沿原八stage／兩attempt逐項補：

- prompt／attempt材料、reservation、resume／INTERRUPTED、done/outputSHA、no-attempt adoption、revision、mutual prefix、stop/history等實際write ports。
- child輸出先到attempt材料；目前brief仍直接指定canonical輸出，不能只在返回後驗hash便算fresh adoption。
- 每await返回後，下一persist／adopt重新fresh。
- reservation前真source拒絕須0 spend；合法reservation後才發現漂移則保留既耗budget，不refund/rebuy。
- `onSpawn`同步bookkeeping留在同一次start leaf，不再nested leaf；其他write不能借用這個例外。

### 3. `commitIssuance:953–1013`：typed拒絕被洗成business結果

catch缺typed先上拋，會執行restore／unlink／journal分類，再讓caller `stop()`寫business state。**即使source拒絕發生於第一個commit write前，也可能被轉成rollback結果。**

在任何business rollback前保留原typed source error；相關generic catches亦須逐一核對。K3 cleanup-incomplete保原error、cause及cleanup真值；正常drain保原error identity。ordinary checker failure仍保原CAS rollback；finally只清自己取得的lock。

### 4. strategy／lineage／checker：v4目前存在兩個硬阻點

不只loader漏v4：

1. `loadResearchMainlineCalendarForIssuance`對v4回null，完整validator必拒缺calendar。
2. validator尾端仍要求v3 policy只能配issuance-v3；**即使補calendar，合法v4＋effective policy-v3仍被拒。**

在既有owner檔內完成獨立v4 dispatch：

- 從K私有handle的own G/B、annual projection、policy lineage及range推導；不可冒legacy calendar brand或把v4剝成v3。
- 保四個frozen底層body及legacy validators／module初始化不加K gate，避免遞迴。
- v4只兼容原effective policy-v3及原金融尺，不創policy-v4或放寬v1–v3。
- assembly目前傳`calendarSource: issuance.calendar_source`是自比，不是來源驗證；改用當次已驗handle所得descriptor。
- checker亦須核E/date/purpose、effective full refs、所需range union與時間關係，而非只read一個binding後比較三key。
- 明確核`bound≤cutoff≤decision≤issued`及既有authority時間門。

### 5. companion：本票變更尚未實作共同契約

提供的全部hunks沒有payload／sidecar pair採證或promotion接線。對本票契約涵蓋的實際payload targets，補closed7、完整suffix、raw triples及每target獨立pair。

checker前固定同pair兩份raw pins；await在leaf外；最後fresh重讀exact pair及own fullsource再同步promotion。final只改artifact_ref.path語義值；partial不得消費，也不宣稱兩rename原子。

### 6. import setup及既有tests

`WORKSPACE_ROOT`在module初始化即解析，使public main的隔離dependency injection尚未生效就失敗。可在本票CLI檔延後到真正需要default時解析，或依既有明確設定接好測試環境；**不得用空root fallback、skip或改弱assert**。新增transport test也尚未執行，且其內容未證明JSON closed rejection。

## 三、原Done缺的真證據

### 正常鏈

以可用frozen K2 fixture及合法LOCAL_SYNTHETIC seq1–8前歷史，真跑：

**K producer → public main/job → synthetic own-party memos／proposal／mutual → ep68 sequence9 STOCK v4 → index／journal COMMITTED → 原完整checker。**

須保存entry11/02、exit11/06、exceptions空但G inventory非空、full refs、簽字、時間／range及金融gates的實件。另證正常check／inputs／revision／scheduled與resume；不能再以K2未接受概括免除此候選證明。

### A/B兩個獨立OS process

按原F31–F33 actual port map交normal及negative：

- A持own B/G，在leaf外barrier；
- B改已bound own ref；
- A恢復後typed拒絕，**下一個實際write／spawn counter為0**；
- 保存PID/start、barrier、前後bytes/SHA/inode、actual error/cause、callback及lock cleanup。

覆蓋原stage／attempt、await adoption、revision／resume、真`runChild` spawn/onSpawn及F33入口；K3既有proof不能代V caller整合。summary census、無child PID或import失敗後的「0 mutation」均不能抵此證據。

## 四、收件與執行邊界

原Node22結果只收 **21 PASS＋1 job-file setup FAIL**；不得稱job normal已covered，也不得冒Node24。原source-before是seed，不是final execution-before，不能回填。

全部source與tests靜態修齊後，僅由Root在原修輪／整合budget內具名release既定focused及必要原proof；封真final-before、executed、after、delivered同版，保存完整runtime/raw。第一次RED仍停，不自動補碼重跑。

修正只限V五prod／兩existing tests；不改K2/K3、金融尺、其他owner或原assert。**V未接受；原92、43rows/90groups、fullK2/C14/CI、fullS2/native/formal全部held。**
<!-- END INLINE V-report.md —唯一已完成初審，全文 -->

<!-- BEGIN INLINE V-root-disposition.json —採REJECT／原R1尚未用 -->
原件 podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/controller/pi-initial-packets/V-root-disposition.json；1242 B／SHA256 34049a103c0889ee7dea66491bdb55cbfcf4461163a039668a87c45d000dacfa。
{
  "schema": "Root-V-initial-review-disposition/v1",
  "threadId": "05a23126-0698-47a3-a147-e0cd01493812",
  "decision": "ADOPT_REJECT_FINDINGS_PREPARE_ORIGINAL_SINGLE_V_R1",
  "completed_initial_reviews": 1,
  "original_targeted_fix_used": false,
  "source_accepted": false,
  "final_gate_unchanged": true,
  "no_new_Claude": true,
  "Root_product_authorship": false,
  "reviewer_tools": 0,
  "required_hunks": [
    "bound/own-source routing and durable own context across all entry/resume shortcuts",
    "F31 all actual writes/reservations/stages plus attempt-material-to-canonical adoption",
    "typed source and K3 cleanup errors before business rollback/write",
    "independent v4 own G/B normalized calendar and original policy-v3 compatibility plus true checker",
    "closed7 per-target companion/checker-pair/promote for original owned payload effects",
    "module import workspace setup without fallback/skip"
  ],
  "required_proofs": [
    "normal K producer through seq9 STOCK v4 full original checker",
    "original F31/F32/F33 actual effect groups positive plus two independent OS nextEffect0",
    "same final-before/executed/after/delivered bytes and truthful runtime"
  ],
  "source_run_Cloud_seed_RELEASED": false
}
<!-- END INLINE V-root-disposition.json —採REJECT／原R1尚未用 -->

<!-- BEGIN INLINE Root candidate-development ruling —全文 -->
原件 podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/root-ruling.md；3497 B／SHA256 a52d164fe120129189a3aad8a9dbc2ebb7e4978a9b612da1df98d11c662f72e0。
# 候選開發與最終接受分開（Root Ruling／待實際seed放行）

Ruling: V/S可在明列未接受的K2 frozen input上進行各自source/test開發；K2、全S2、43rows/90minimumgroups、原92、最終source接受／合版CI／native/formal仍held。原因是尚缺的U1 assertion/receipt是接受證明門，不是consumer能否編譯的依賴；先開發互斥source能縮短等待，沒有把前置標PASS。若錯誤成本是候選不能採用/需本票原有定點修正，不重置任何票或兩輪整合額度。

此Ruling只覆蓋原V/S工單「K2/K3真工程接受後才可source施工」的開發時序，其他scope/guard/normal金融正例/Done/停止點全保。單有本文不是SEED_RELEASE或SUBMIT_RELEASE；需Root逐件看最終prompt/pins與actualseed、gitshow及remote後才各一真Cloud。0新本機WT/完整copy、0新Claude，沿原owner／launcher。

## seed必含真實候選與共同closure

RootR2 accepted84ee本身沒有K2 helper，run-child還是舊版，不能拿84ee作已含新API的seed。候選seed須精確回收：
- K2 helper34204B/SHA4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f及其prepare-calendar、fixture、現存test/官方/政策完整依賴；K2為UNACCEPTED_CANDIDATE。
- K3 helper7368B/SHAa129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000、test24006B/SHAd792f7c1062c66f66fd0dce4ad674931d21b342852262df40fefca4e9ca3a38a；為ACCEPT_NARROW待exact整合，非全K接受。
- V/S common transport依root-choice-clarification及原05a companion wire定稿；舊V references a3209f不可當本次helperpin。
- K2的exports/signatures、typed code/critical/cause、private handle/data shape、同步leaf／鎖序、producer/request/B/G/PIN/raw full triples全frozen。V/S不可修改helper或fixture替consumer過關。

K2呼叫V底層API，必保legacy行為與下列body。不能在其內或共用policy/date validator加入K2 gate／read／PIN／leaf，不能module初始化執行gate，否則K2 fresh→V底層→K2 fresh會遞迴：
- strategy:240–285 `parseResearchMainlineTradingCalendar(raw)`
- lineage:57–95 `loadResearchMainlinePolicyLineage({podcastDir,activeRef})`
- lineage:98–114 `expectedResearchMainlinePolicyEntry`及`assertResearchMainlinePolicyRefIsEffective`
實際source邊界與before SHA在seed按原export/body封，不靠這份歷史行號。可在V inspect/job phases/catch/commit/CLI/checker及獨立v4 dispatch加gate；legacy v3/raw parser不偽造brand、不降v4為v3。最終共同closure仍須同版驗。

## owner與正常資料依賴

V 5prod/2tests，S-A/B/C 12prod/10tests，17prod與12tests各unique；原scope不相撞。各一次實作／一次獨立審／最多一輪定點修正不變，0自行換owner/新增framework。

V正常終點仍真K producer→10/30 ep68 seq9 STOCK→v4/index/COMMITTED→完整checker；prehistory8只是合法前置，不當正例。S-B register/release需V同subject issuance/own B/G；S-C正常全鏈需A/B真port及下列fixedwriter。這些列最終資料整合依賴，不製造互等source循環。run-slot readonly下游未接profile時保整合pending，不能省context跑mutating legacy。

S-C fixed writer以本目錄另份候選契約交原05a語意裁定後才可source派。所有作者保自己的真runtime/raw/首次RED，局部selected或fake-node不冒全S2/native。Root最後按exact source依序整合、43actualeffects/所有normal/負例＋同版fullK2＋C14/CI，不相加author footers。

<!-- END INLINE Root candidate-development ruling —全文 -->

<!-- BEGIN INLINE candidate-seed-release.json —非SUBMIT -->
原件 podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/controller/candidate-seed-release.json；1813 B／SHA256 7060dc94517bcb81c03fa5775e22d711bdf84fd39369dcb31693e54e6e6b28ef。
{
  "schema": "VS-original-R1-unaccepted-candidate-seed-release/v1",
  "at": "2026-10-24T14:52:30.359309+00:00",
  "decision": "CANDIDATE_SEED_RELEASE_NOT_SOURCE_ACCEPTANCE",
  "parent_seed": "8f2a63807e4db6923177219adc2076829678c5a0",
  "seed": "4ddf9c7805eff2dcf8dee68907658f6b2044ef46",
  "seed_tree": "d586fca55c054db61c0e23c8b819dc100d4788e4",
  "branch": "p3/calendar-vs-r1-20261024",
  "native_files": 87,
  "product_or_test_paths": 16,
  "author_evidence_files": 71,
  "source_origin": "exact original four native Cloud blobs; no controller product edits",
  "shared_context": {
    "status": "PASS",
    "revision": 89,
    "stateSha256": "dc50493fcefb5cdb135e23d77cf469247a585a9386dae23e587cafd559bfb1a6",
    "root": "/home/chenkuichen/.config/jcv-development",
    "verifiedAt": "2026-10-15T17:02:13.931312+00:00"
  },
  "push_exit": 0,
  "push_stdout_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "push_stderr_sha256": "dceab8745dbbc764e02e264458fc8bc9bba288edbb4e8396de106f171f93907c",
  "current_K2_HEAD_preserved": "8f2a63807e4db6923177219adc2076829678c5a0",
  "current_K2_index_preserved": "d586fca55c054db61c0e23c8b819dc100d4788e4",
  "Root_HEAD_preserved": "84ee22d780edcc1f1f0a15dc93d5d7c6d4645458",
  "main_HEAD_preserved": "61be6aef29358dc57aba4f2d418f32c22cb59350",
  "K2_helper": "34204/4d644e0a unchanged unaccepted input",
  "U1_extra_failed_candidate_not_applied": true,
  "captured_c836_not_applied": true,
  "V_initial_review": "REJECT findings adopted; original R1 unused",
  "S_C_initial_review": "pending unique call",
  "S_A_B_initial_review": "not yet called",
  "new_Cloud_tasks": 0,
  "Root_SUBMIT_RELEASE_per_ticket_required": true,
  "budgets_not_reset": true,
  "source_accepted": false,
  "full_gates_held": true,
  "controller_tests": 0
}
<!-- END INLINE candidate-seed-release.json —非SUBMIT -->

<!-- BEGIN INLINE seed-remote-readback.json —Root已採原生讀回 -->
原件 podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/controller/seed-remote-readback.json；315 B／SHA256 7c4b3e282cd1c44588fbef8bf98ba6dc52073e2868d49571a38e9a3ba2fd3abf。
{
  "at": "2026-10-24T14:52:33.660020+00:00",
  "seed": "4ddf9c7805eff2dcf8dee68907658f6b2044ef46",
  "tree": "d586fca55c054db61c0e23c8b819dc100d4788e4",
  "remote": [
    "4ddf9c7805eff2dcf8dee68907658f6b2044ef46",
    "refs/heads/p3/calendar-vs-r1-20261024"
  ],
  "exact": true,
  "HEAD_index_unchanged": true
}
<!-- END INLINE seed-remote-readback.json —Root已採原生讀回 -->

<!-- END FULL V R1 AUTHOR TASK -->

<!-- END EXACT SEALED 91295B BASE PROMPT -->

END EXECUTION AUTHORITY — 現在開始原 V R1 施工

當前 EXECUTE_NOW 明文及完整 release 原文是作者動作的權威；sealed base裡等待批准的字樣只保歷史。立即依原五production／兩tests完成六點，不再回覆等待另一份SUBMIT_RELEASE。第二container不增加R1或focused額度；第一RED、跑後不改版／不重跑／不自派container的界線保原。K2/K3/其他owner與原證唯讀，source接受及原全部final gates仍由Root/原Pi裁定。

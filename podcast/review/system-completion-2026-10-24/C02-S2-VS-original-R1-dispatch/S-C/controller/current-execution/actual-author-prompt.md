ROOT CURRENT EXECUTION RELEASE — S-C 原唯一 R1

你收到的是 Root 正式派送的 source/test 執行指令。Root 已放行你現在立即實作 S-C 原唯一 R1，交真正產品與測試修改及原定證據；不要再只準備工單、metadata、pins 或回覆 READY。

本 current grant 取代下方 sealed 歷史內文所有 DRAFT／NOT_SUBMITTED／等待 Root SUBMIT_RELEASE／只做 metadata／0產品修改等「作者尚未獲執行權」的製備階段文字；它們不是本次作者的停工理由。只覆蓋執行時序與身分，不改 source 接受狀態、scope、Done、金融／日期／guard／normal／原件／停止點或額度；0自行派新模型/agent/Cloud/Pi、0外送/VM/CI/正式writer 等禁令仍有效。

從唯一 seed4ddf9c7805eff2dcf8dee68907658f6b2044ef46/tree d586fca55c054db61c0e23c8b819dc100d4788e4、branch p3/calendar-vs-r1-20261024 開始。只改 sealed 工單列的原2source/3existing tests，共5檔，以及原 C02-S2-VS-S-C-source/R1/ 小證據；K2old4d64/K3a129、四legacy body、其他owner全部唯讀，不採U1 failedprefix/c836。你不是唯一作業者，不回滾別人。

這是原唯一 targeted-fix R1，不重開實作或初審、不重置 budget。原初票與唯一Pi初審已用；R1全部五組實質修正、每原 phase/target/catch/resume 的 normal 與兩OS採證全部靜態齊後，才按 sealed 中原 exact argv 跑 focused 至多一次。第一個新 RED（含 syntax/setup）保完整raw/partial/missing即停；跑後不改source/test/expected/fixture、不probe、不重跑、不擴suite。metadata空交付/READY無diff不授自動重試；實際run與額度有疑問停交Root判真receipt，不能自判未用後再派。

依 sealed 全部五修點與原Done施工，不能只修兩語法或只交拒絕。缺真readonly API/資料則交精確producer→consumer/path/契約與未驗範圍，不造stub/wrapper/fake-node或降legacy；跨票pending不免frozenfixture可做的真Nodewriter正例。保final-before/executed/after/delivered同bytes、原117/17/100 raw與所有原assert；依原launcher交真native source/test delta及證據。K2/原92/43rows90groups/fullK2/C14/CI/fullS2/native/formal仍held。

===== BEGIN HISTORICAL SEALED S-C AUTHOR BODY; ORIGINAL 109141 BYTES; SHA256 8d84f7567a8513b5707f0e302985767996b8a7880585d801b7017d924a9c626b; CURRENT EXECUTION GRANT ABOVE CONTROLS WAITING TEXT =====
本票為P3原S-C唯一targeted-fix R1 metadata派送草稿，需Root另SUBMIT_RELEASE；目前0source/tests/Cloud/Pi/models/seed/submit。只在真具名native task內核seed4ddf9c7/tree d586，原2source/3tests與五修點全部靜態齊後才原一次focused，firstRED保原停，跑後不改source。原初審REJECT與117/17/100 raw全保、不重置budget、不採U1 failed新prefix/c836；K2old4d64/K3a129 readonly。共用頁revision89只證controller環境，不是Cloud actor證明。無自行模型/agent/Cloud/Pi/VM/CI/外送。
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


# S-C 原唯一R1 task body；待Root SUBMIT_RELEASE

這是metadata草稿，不是現在派送。唯一Pi初審REJECT已採全部五修點，原117/17/100/0 raw與額度不重置；只有Root真具名放行、原owner/launcher收到本票native task才做原唯一R1。先讀本票work-order、完整C report/disposition，再核seed/readback、原C範圍/固定writer/Rootruling。舊NOT_SEED、待K接受才source開發、review pending等時間句只由本次候選seed/R1裁示取代；其餘scope/guard/normal/金融/日期/原assert/budget不變。

作者必需而not-in-seed新四件（candidate release、remote exact readback、C report、Root disposition）全文inline；原C split工單、Rootruling、fixed-writer全文亦附。其他原權威相對path真在seed。controller完整input-pins/reading-map/18gate/envelope/root partition/sourcepacket僅作Root provenance，非作者必讀、未稱全文inline、不是外部依賴。本body保C全部finding和原Done；他票只readonly資料整合依賴，不借外部checkout。

seed=4ddf9c7805eff2dcf8dee68907658f6b2044ef46；tree=d586fca55c054db61c0e23c8b819dc100d4788e4；branch=p3/calendar-vs-r1-20261024。controller逐539原inputs＋87native exact，overlap16/unique610，並非syntax/testPASS。下方compact pins保原值；全部C真anchor行完整列，其餘18finding不增本票source權。

===== BEGIN EXACT UTF-8: THIS TICKET WORK ORDER | bytes=19369 | SHA256=0d17224d6d3ade0dba84d9ddec478825fee15c0e8f0f10c686b4ccff55fbeeea =====
# S-C 原唯一 targeted-fix R1 工單

DRAFT_READY_FOR_ROOT_REVIEW_NOT_SUBMITTED。只封 metadata，不授本機 source／tests／Cloud／Pi／model／seed／submit。作者只有在 Root 逐字核 prompt、pins、實際 seed 後另給本票 SUBMIT_RELEASE，並收到原 owner／launcher 的具名 native task，才執行下列原一次修正。你不是唯一作業者，不回退他人，不碰外部 checkout。

Root 已採唯一 Pi 初審 REJECT（thread 05a23126-0698-47a3-a147-e0cd01493812）。原真 Node v22.22.2 focused 保持 117 tests／17 PASS／100 FAIL／0 skip、exit1；兩個新增 bound writer tests 都 FAIL。Node ordinary main 內 for-await 是產品 SyntaxError；Bash 真 raw 是 line153 unexpected token ')'，第二 preclose heredoc 是靜態缺陷，不改稱 raw Python SyntaxError。17 OTHER_ASSERTION 未全部歸因，不能用 syntax 統一抹除。原 source-before 是 seed，不能回填為最後執行版 pre-run pin。

## 唯一輸入、owner 與額度

起點只用 branch `p3/calendar-vs-r1-20261024`，commit `4ddf9c7805eff2dcf8dee68907658f6b2044ef46`，tree `d586fca55c054db61c0e23c8b819dc100d4788e4`。parent `8f2a63807e4db6923177219adc2076829678c5a0`。87 native files＝16 source/test＋71 原證，仍全屬未接受候選；Root release/readback 原件全文附在 task，舊 receipt 的 S-C pending 已由最新 REJECT disposition 取代。不能拿 Root84 或其他 checkout 當已有新 API 的 seed。

只改以下 2 source、3 existing tests：

| owner path | seed bytes | SHA256 |
|---|---:|---|
| podcast/tools/post-close-trigger.sh | 56253 | c5c30bd14eee0a965bbd3015007352126b530b378ab9ea12f8a917a52a230da9 |
| podcast/tools/check-post-close-witness.mjs | 19907 | 922c6359882ec9de8c68e00e61d993c907635bbfec112498f56cd95b28078399 |
| podcast/tools/post-close-trigger.test.mjs | 110046 | 151c7554c99f4911136adf3a8208f7bccf91991fb05bec5b3daa7baf7e4cfdea |
| podcast/tools/post-close-producer-lock.test.mjs | 7956 | 19928e17ba1c62b398f7575fdb069864ea1ed6da63e1a380eb70f5b9abc756bb |
| podcast/tools/check-post-close-witness.test.mjs | 7589 | fd1a1e3f0d67b7fa08789271747ed0d685be8a469ad960f1f7f0dfcdd91a0e62 |

證據新小檔只在原具名前綴的子目錄 `podcast/review/system-completion-2026-10-24/C02-S2-VS-S-C-source/R1/`；該目錄以外的原 focused／README／effects／executed 原件全部唯讀，不覆原件。沒有第三 source／writer／shared helper／新 test path／suite／standalone harness／新 framework。原 assertions、金融尺、日期窗、accepted C14 literal closure 與 lock/retry no-write 義務保留；補 proof cases 只在原三 tests 內。必要 fixture 只能真 frozen readonly dependencies 的 byte-exact copy，不以 fake helper、fake-node 或替代 callee 滿足正常證明。

K2 `calendar-source-binding.mjs`34204B／4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f 為 UNACCEPTED_FROZEN_READONLY；prepare-calendar、fixture、兩個既准 test overlay、政策／官方原件全 readonly。K3 run-child7368B／a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000、test24006B／d792f7c1062c66f66fd0dce4ad674931d21b342852262df40fefca4e9ca3a38a 為 ACCEPT_NARROW 待 exact 整合，不是全 K 接受。不含 U1 failed 新 prefix／c836，不替換 helper 或重用失敗候選 API。

V 四個 legacy whole declaration/body 仍逐 byte frozen：parseResearchMainlineTradingCalendar、loadResearchMainlinePolicyLineage、expectedResearchMainlinePolicyEntry、assertResearchMainlinePolicyRefIsEffective。不得在這些 body、共用 policy/date validators 或 module 初始化加 K read/PIN/leaf/gate；否則 K2 fresh→V底層→K2 會遞迴。本票不改任何 V/A/B/M/T/R/X source 或 tests。

原一次實作、一次獨立初審、至多一輪 targeted fix／原整合額度不重置。這是原 S-C 唯一 R1，原初票與獨立初審已用；目前 R1 尚未使用。不能把五組缺陷拆成多輪、只修語法跑一次再補其他 source，也不能買新 probe／harness／大 suite 重試。

## 五組必須同次靜態補齊的 hunks

### 1. 合法 stdin 與兩個 heredoc 邊界

`check-post-close-witness.mjs:368–397`：完整 stdin UTF-8 raw 的讀取在合法 async 入口完成，保 await、error/exit；所有 await/checker 先完成才進同步 K leaf，leaf 內不等 stdin、child、provider、barrier。

`post-close-trigger.sh:90–169、280–330`：新 write_witness／write_preclose_receipt 必須完整移出原 Python heredoc 和 legacy 函式，兩段 delimiter 分別配對。legacy Python atomic writer 原行為只留給真合法 legacy branch。bound branch Python 只能序列化原 payload 到 stdout→既有真 Node callee stdin，不自行 mkdir/write/replace canonical；Node 不可用或 writer 非零不能回 Python fallback。不要只改第一個 PY。

### 2. 真 checked payload＋sidecar pair，最後 leaf 仍是同一 pair

`publishOne:133–158`、其 mode validator 與既有 writer 內部完成，沒有新模組／任意 target API：

- checker 前固定 payload raw 與 stage companion raw **各自** bytes/SHA/full-ref；raw JSON 先拒 top-level／nested duplicate keys，再檢 closed shape。companion closed7＝contract/artifact_ref/binding_ref/episode/date/purpose/generations；兩 ref closed3＝path/bytes/sha256；generations closed1＝view_generation。核 contract、payload triple、own immutable B triple、E、B.selection_date、operation purpose/range 及 G，不能只 Object.keys／解析後 schema。
- stage checker 驗這兩份 exact raw 與 mode 原語意。最後同步 leaf 重新讀 **同兩份** checked raw，逐 raw pin／triple 比對，再核 own B 與全 source refs／operation 條件，才做實際 publication。不能只讀 payload 或只檢一對當下自洽新 pair。
- final companion 從已驗 companion 內容只轉 artifact_ref.path 為固定 final target，其他欄位／nested 值不換、不以 fresh 資料重生 companion 掩蓋 stage drift；payload raw 不解析重排。不要求不可能的 path 不變，必須證明只有這個 path 語義差異。
- 每 target canonical payload **及 sidecar** 都在 leaf 真 readback 核 raw／triple／pair。兩 rename 不是原子 transaction；較早合法 target 成功與後 target 拒絕分記。
- stage／promotion／partial／crash／resume／cleanup 每 actual port 都列 effects。partial 不可被 reader 消費；source 拒絕不 blind restore、不重造 canonical／PIN，不抹較早合法 writes。resume 要重驗自己的 checked pair／immutable B，不能吃 ambient 最新 pair。既有 canonical bytes/SHA/inode 或 missing 態與 cleanup 前原件均採證。

### 3. 原 closed15／writer closed8／preclose closed11 的 stage 語意

`validateWriterPayload:87–111` 不是只加 keys：沿原 shell 每 phase／exit／alert caller 建完整 mode-specific 判定，不改業務出口、不統一 exit0、不把所有 fail 當 REVIEW_REQUIRED／optional。

post-close closed15 固定：schema_version/run_id/started_at/updated_at/status/phase/exit_code/episode/node_path/node_version/recording_lane_exit_code/release_lane_exit_code/strategy_evaluation_exit_code/message/log_path；episode 保 `auto`，不加第16個 source 欄位。writer closed8 保 RUNNING、READY、RECORDING_DATA_READY_RELEASE_BLOCKED、BLOCKED、PENDING_OFFICIAL_DATA、DEFERRED、SKIPPED、REVIEW_REQUIRED。run_id 僅原 YYYYMMDDTHHMMSSZ-PID segment；timestamps 必須真可解析且沿原先後／時區語意。各 lane exit／status／phase／alert 與原 actual callsites 一致，不把 release best-effort 失敗倒灌 recording。

需逐列原 calls：block_run:234–265 的一般 BLOCKED／exit3 REVIEW_REQUIRED／僅已知官方 availability 的 PENDING；defer_run:268–275；既有晚啟／retry caller:548–575；週末 SKIPPED:608；preclose:730–749；RUNNING preflight:1015；recording dry/producer:1027–1039；release/evaluation:1043–1068；所有 early runtime/date-window、catch/resume 也列，不能用一個 READY helper 抵。這些是新 seed 行號，不限制作者只修列出的行；本包實際同函式 closure 全部仍須閉合。

preclose closed11 固定：schema_version/episode/run_id/ran_on/checked_at/status/collect_disposition/collect_exit_code/check_exit_code/artifact_path/post_close_witness_written。保 schema、same E、原 ran_on／checked_at 時序，**不強制 ran_on == B.selection_date**。created/skipped-existing 與 collect exit 原語意（skipped→null）、check exit 與 PRECLOSE_READY/BLOCKED 相符；artifact_path 仍為 `${episode}/editorial-intake.preclose.json`，post_close_witness_written:false。companion.artifact_ref 指 preclose receipt，不能改成 intake payload。

原 public `validatePostCloseWitnessValue`／current reader 仍只接受兩種 ready status，日期／recording 與原 stderr/assert 不退；terminal writer 合法不等於 ready reader 應接受。固定 paths：post-close run/latest，加 alert1 才 alert path；preclose **只** `.tmp/post-close/preclose-latest.json`，不碰 post-close latest；每個 actual payload path own `.calendar-source.json`。

### 4. CLI、all-entry type、operation 先選 E、bound --check

`parseCli:321–365`、`writeBoundPostCloseWitness:160–175`、`validateCurrentPostCloseWitness:305–318` 及必要同檔 reader helpers：

- 新 flags unknown／repeat／missing/type 拒絕；alert 是字面 `0|1`，不以 Number coercion 接受空白／1.0 等。exported writer 同樣自驗 mode／alert／raw／完整 context，不只信 CLI。raw UTF-8、object shape、duplicate keys、nested closed3/7/1 都拒；不給 JSON 第二 authority。
- 共用四 flags 不變：--podcast-root、--calendar-source-episode、--selection-date、--calendar-source-json。root 是 physical ABS repo/podcast；須拒相對／root 不符／跨 root、symlink 等原 containment 不合法輸入，不把 path.resolve 默默升為合法。descriptor closed3(profile/binding_ref/view_generation)，binding_ref 完整 triple，profile exact。
- **原 registry／lane／operation selectors 先選 E**，再 exact 比 context E、own B、date、purpose、required range。不能用傳入 context 選 episode 集、不能以 witness episode:auto 或全域 latest/PIN 改來源。purpose 必過真 operation gate，不能只檢 K 兩個 enum；B.selection_date 沿原用途，日期金融門不動。沒有已封 operation/readonly port 契約時回 exact path/function/required input 給 Root，不捏 wrapper/stub。
- bound `--check` 唯讀驗 actual payload＋own companion＋自己的 immutable B／全部 refs；成功與失敗都 0 writes。缺 context／有 owned residue／partial 必拒，不能轉 legacy、補 companion、寫新 B/PIN 或以 ambient PIN 換來源。只有真正無 owned bound evidence 且未選新 branch 才保原 legacy。
- `--write-witness post-close|preclose --alert 0|1` 與原 --check 互斥，writer 不接受任意 target/payload-file flags。原 --check/--episode/--podcast-dir public signature／stdout/stderr 保留。legacy `POST_CLOSE_WITNESS_BLOCKED <原message>` 的原 message 位置不能插 name/code，原 stderr assertions 保原；bound 的 typed name/code/critical/cause 依已封機械收據另保真，不改舊 assert 迎合新訊息。

### 5. shell 所有 callers／真 children／typed 直接上拋

`BOUND_WITNESS_WRITER:62–66` 不能只看額外 argv；有 own bound residue 漏 flags 不能進 Python legacy。但 routing／B read／K import／resolver／writer 仍須在原 RAW_FIRST consumed 分類之後，並只在本次真正需 publication 的 branch 解析；不能為判 required 提前易失敗 module import 或 baseline。

`run_or_block:334–343` 及所有直接 child／writer caller 全補：source-critical 的 name/code/critical/cause 依 sealed transport 保真並直接上拋原 child exit/stderr，**不得再進 block_run／DEFERRED／BUSY／optional／fallback**，不得另一份 witness 掩蓋拒絕。bound writer 任一非零（含127）直接停，不只 block_run/defer_run 兩處。普通 legacy 業務 exit 的既有行為仍按原契約。

原 collector／slot／release/reveal 等實際 child ports 傳同版四 flags、closed3 descriptor/B/G/root/E/date/purpose；每 process 自取 K private handle，不跨 process 傳品牌或 clone Error。只有真已封 downstream port 可用；其他 owner source 不改、原 child argv 的業務 selectors 不改。不可漏 context 呼 legacy 來成功，亦不可用安全拒絕充 normal。

保 RAW_FIRST delivered／handoff-retry／consumed-drift 原分類：delivered 只真 check 已 consumed brief/current；handoff-retry 只在 brief/staged 均缺才補 handoff；consumed-drift 停且舊 witness bytes／missing 保全。baseline 故障／K import 故障不能在分類前改 brief/staged/witness 或重 prepare/recollect；collector0/model0 原證保。原 producer **OS lock** ownership、BUSY 不重入/不刪外鎖、失敗釋鎖及 C14 literal closure／retry no-write 原 asserts 保，PID／JSON 不是 ownership。

## 原三 tests 內的同次證據，不另開 probe

先完整靜態改齊五組 source、所有既有正反義務／採證，再封 final bytes；不得先 syntax-only／product import／probe／小篩選跑一輪。三 tests 允原 scope 內增補實際 cases／readonly literal fixture closure，沒有新 test path／suite／standalone harness／shared recorder；原 assertions 不刪不弱化不 skip，fixtures 不 fake K/Node/金融原件。

正常分兩層記，不能互相抵：

- 本包 frozen fixture 可做的真 shell→真 Node fixed writer→原 current reader。全 RUNNING、ready2、BLOCKED/PENDING/DEFERRED/SKIPPED/REVIEW_REQUIRED、各原 phase/alert、run/latest/alert/preclose fixed targets、late catch/retry/resume、stage/promote/partial/readback 都有同 caller 原件；terminal 預期被 ready-only reader 拒，不把它改為成功。正常 preclose 僅 own target，post-close latest 之前後 bytes/SHA/inode/missing 保證。不用 fake-node 冒真 callee，也不把呼叫前即 drift 的 rejection 當正常證明。
- A/B/V 實件的完整正常資料整合仍需同版：A 真 collector/checker/promote pair；B 真 mutating slot/scanner/reveal/release ports（new seed runSlotShellGuarded:1217 尚 BOUND_CHILD_PORT_REQUIRED）；V 合法同 subject issuance/own B/G/v4 reader。這些是 integration pending，不能越 owner 修 port、弱化 gate、把輸入 fallback 來解，也不能因 pending 省掉上列已可做的真 writer 正例。缺件交 exact producer→consumer/API/path，未跑明列 NOT_RUN，不能填 PASS。

每原 actual phase/target/catch/resume／stage promotion port 的 drift：A 真 OS process 在 **leaf 外** barrier，B 另一真 OS process 改 A 所綁 own ref；A 之後下一個 **實際** publication／callback counter=0。每案保存 A/B PID/argv/start、barrier ready/release 與發生順序、ref 原/改後 raw SHA、真 typed error/cause、actual callback counter、canonical payload+sidecar 前後 bytes/SHA/inode 或 missing、stage/partial/cleanup 所得原件；較早合法 writes 和注入後0新增分列。不能用呼叫前先改檔、mock單process、只 assert throws、假 PID/receipt 或 metadata 回填替雙OS interleaving。等待不進 leaf；若 readonly API 真缺可驗 barrier/port，只回 Root exact缺契約，不私自改 K 或作替代 API。

另必保 consumed delivered/retry 注入 baseline/import 故障下 brief/staged/witness 不變與 collector0/model0；真 producer contention/BUSY及失敗釋鎖不退。所有採證由原三 tests 的同一 focused 產生；不能跑完後另買 harness／廣測採缺證。

## 原唯一 focused 與 truthfulness

Root command-amendment **只移 controller-only --import loader**，其餘 test path／concurrency／cases／firstRED規則保。未收到本票 SUBMIT_RELEASE 不執行；收到後 final source/tests/proof 靜態全齊才跑唯一：

```text
$ACTUAL_NODE_BIN --test --test-concurrency=1 podcast/tools/post-close-trigger.test.mjs podcast/tools/post-close-producer-lock.test.mjs podcast/tools/check-post-close-witness.test.mjs
```

只替換第一個 executable 為本 native 環境實際 Node 絕對路徑，記 execPath/version。原作者 v22.22.2 不是 Node24；有既存可用 Node24 可依原 runtime 選擇並記真原件，不安裝/升級、不改 runtime gate、不假版本。Cloud dependency preflight 只讀本 checkout package/lock、實際 repo-local node_modules manifests/path/version、runtime path/version；不 product import/probe、新 shim/loader、借 controller／其他 checkout、搬 credentials。缺實際依賴則 exact missing dependency＋source候選＋0 focused，不能 mock 冒綠。

原 R1 本票 focused 至多一次；第一個新 RED 保完整 stdout/stderr/footer/partial/missing 即停，**執行後不再改任何 source/test/expected/fixture**、不重跑、不擴 suite、不額外 syntax probe。保17 OTHER_ASSERTION 未歸因者的真失敗block，改後實際結果如實記，不能用原 syntax 解釋剩失敗或硬寫全綠。成功也不擴測。

R1 evidence 只本票具名子目錄：README.md（完整/未完與精確依賴）、execution.json＋focused.stdout/focused.stderr（原空 stderr 也留）、source-baseline.json（新 seed，與執行版前 pin分帳）、source-before.json（**final 封版、真正執行前**）、source-after.json、executed/（5 owned 完整執行版）、effects-census.json＋receipts/（全部 actual ports）、normal/（cleanup前真原件）、delivery-manifest.json（排除自身逐實檔 bytes/SHA）。保 readonly K2/K3/4legacy/PQ共同inputs pins；source-before／executed／after／native交付 bytes 同版，不能 post-call偽造 before 或只hash替跑後改版背書。記實際作者/test/child PIDs、argv/cwd、UTC/ns開始結束、exit/timeout/cleanup，作者/controller分開。原證維持原件，新增R1證不能覆舊117/17/100。

只有 Root 真放本票 native task 後，作者精確 git add 自有5paths與新 R1 小證據（被ignore者才exact add -f）；不 add-A／整review／secret／模型思考／大媒體，不自行改 refs/seed/新 WT/全copy。source/task輸出由既有 launcher交付，0自行模型/agent/Cloud/Pi/VM/CI/正式writer/外送。

Done 要五組實質缺陷全補，原每 phase/target/catch/resume 正反證真、same-version final pins、C14/legacy/OS lock無退，並交 exact pending。只修兩種 syntax、只closed keys、只安全拒絕、只 transport fake-node、兩個舊 pre-call drift 測過，都不符合 Done。source候選仍交 Root／原review接受，不能自稱已accepted。

Reject：越兩source三tests／改readonly API、guard前後挪錯、final sidecar重生、只payload readback、漏terminal/alert/partial、operation由context選E、residue降legacy、typed變businesswrite、消弱舊stderr/assert、RAW_FIRST或OSlock退化、假Node/callback/PIDs、source跑後改版、缺finalbefore、追加focused/probe或budget。rollback僅不採本票 own hunks，不回退別人、不刪原件、不同步live。

K2／原92／43 rows／90 minimumgroups／same-version fullK2／C14／CI／fullS2／native／formal 全仍 held。seed release 是候選輸入，不是 source接受或本票 SUBMIT_RELEASE。

===== END EXACT UTF-8: THIS TICKET WORK ORDER =====

===== BEGIN EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/controller/candidate-seed-release.json | bytes=1813 | SHA256=7060dc94517bcb81c03fa5775e22d711bdf84fd39369dcb31693e54e6e6b28ef =====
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

===== END EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/controller/candidate-seed-release.json =====

===== BEGIN EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/controller/seed-remote-readback.json | bytes=315 | SHA256=7c4b3e282cd1c44588fbef8bf98ba6dc52073e2868d49571a38e9a3ba2fd3abf =====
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

===== END EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/controller/seed-remote-readback.json =====

===== BEGIN EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/controller/pi-initial-packets/S-C-report.md | bytes=7129 | SHA256=0c6711937e3e16e56f7b4c6486ed10bb109e81545846d96cd0150be0dfe895d0 =====
**裁定：REJECT；存在真產品syntax RED及實質source缺陷，原Done亦INCOMPLETE。**

本次只依訊息原文審查，未使用工具；不授權修碼、重跑或新增修輪。

## 一、真raw的接受界線

- Node22真focused：117 tests／17 PASS／100 FAIL／0 skip。
- `main()`非async卻含`for await`，是**產品Node SyntaxError**，也使原reader CLI失效；不是fixture setup錯。
- shell真raw是line153的Bash `unexpected token ')'`，collector尚未到達。不能稱Python SyntaxError；第二個preclose heredoc錯位目前只有靜態依據。
- 兩個新增bound writer tests均FAIL，未證正常writer或REF_DRIFT guard。
- 17項OTHER_ASSERTION不能全歸因syntax；未提供的失敗block仍未完成歸因。
- 原source-before是seed；after／executed同交付不能補最終執行前pin。

## 二、保留的窄source進展

已加入既有Node檔內的固定writer分支，沒有第三writer模組；post-close closed15／writer closed8含REVIEW_REQUIRED、preclose closed11已列入。payload保stdin raw，targets及完整suffix基本符合設計，每target各呼叫一次K leaf。

原ready reader的兩status validator未被放寬；preclose沒有把ran_on硬等於B.selection_date。這些是source進展，尚無正常執行接受。

## 三、原owner內一次bounded correction map

### 1．先修兩種語法，但不能到此結案

**`check-post-close-witness.mjs:368–393`**

使stdin讀取位於合法async入口，完整讀完及validation後才入leaf；保正確await／錯誤退出，不能改成葉內等待。

**`post-close-trigger.sh:90–169、280–330`**

兩個新shell函式都必須移出原Python heredoc及legacy函式之外；正確配對delimiter，保留原Python atomic publication行為只供合法legacy branch。不能只改第一個`PY`便宣稱preclose也完成。

### 2．`publishOne:133–158`：checked pair尚未成立

目前只驗companion頂層keys；沒有驗nested closed keys、contract、payload triple、B triple、E/date/purpose/generation。final leaf也**沒有重讀stage companion**，而是重新生成另一份。

須在既有Node檔完成：

- checker前固定payload及sidecar兩份raw pins，驗完整closed7語義與同pair關係。
- leaf內重讀**兩份exact checked raw**，再核own B/fullsource及operation條件。
- final companion由已驗內容只改artifact_ref.path；不能用fresh資料重新生成來掩蓋stage companion漂移。
- canonical payload及sidecar均真readback核raw／triple；目前只readback payload。
- stage、promotion、partial、crash/resume及cleanup各自採證。既有partial不得被reader消費，也不能因source拒絕blind restore／重建canonical。
- 不宣稱兩rename原子；較早合法target成功與後一target拒絕分開記錄。

### 3．`validateWriterPayload:87–111`：closed keys不等於stage語義

post-close只完整限制兩種ready的phase／overall exit，其他writer狀態仍缺原caller語義；時間只是非空字串，lane exits亦未對照各原出口。

preclose缺checked_at／ran_on原時序及status與collect/check結果的一致性，例如錯誤check exit仍可搭PRECLOSE_READY。

依**原phase／exit／alert callsites**補mode-specific驗證，不創新門檻、不統一exit0。保preclose skipped→null、intake artifact_path及post_close_witness_written:false；ready reader仍維持原日期／recording限制。

### 4．CLI／operation／bound reader

**`parseCli`、`writeBoundPostCloseWitness`、`validateCurrentPostCloseWitness`**

- 新flags目前可重複覆寫；補重複、缺值、type及ABS physical root檢查。`Number(value)`不能把非字面`0|1`的輸入當合法alert。
- exported writer本身亦須拒未知mode／非法alert，不能只仰賴CLI。
- 原operation依registry／lane選E後再比context；不得以context選集。purpose須過實際operation gate，不只是重述K允許的兩個enum；range沿原需求核驗。
- `--check`目前忽略新context flags，仍只讀legacy payload。bound check須唯讀核payload＋own companion＋immutable B/fullrefs；缺context／partial必拒，不能補檔或用ambient PIN換來源。
- 保原public reader及legacy CLI輸出契約。現在在`POST_CLOSE_WITNESS_BLOCKED`與原message間插入name/code，**會破壞本包仍保留的原stderr assertions**；不能改assert迎合。bound機械錯誤收據另按既定契約保真。

### 5．shell routing／children／typed失敗

`BOUND_WITNESS_WRITER`目前只看額外argv，已有bound residue但漏flags仍可進Python legacy。

在原RAW_FIRST分類之後、真正需要publication時完成required routing；所有bound writer caller都須保原child exit/stderr並直接停止，不能只修`block_run`／`defer_run`兩處。

另外：

- `run_or_block:334–343`仍把所有child非零交`block_run`；typed source拒絕不能先再寫BLOCKED witness。
- 真collector／slot／release等原child ports須傳已封context；不改A/B source，不自造它們的替代port。
- consumed delivered／handoff-retry仍先分類，不能為取得B/context提前resolver、K import故障或writer。
- 原producer OS lock所有權、BUSY不搶不刪、C14 literal closure及retry no-write原assert全部保留。PID／JSON不能替代ownership。
- 新增頂層K依賴是否影響legacy／consumed故障隔離，須用原測試與caller證據確認，不能只憑「分類位置未改」宣告不退。

## 四、必需的normal與A/B雙process證據

**正常：** 真shell→真Node writer→原current reader；展開原RUNNING、兩ready、BLOCKED、PENDING、DEFERRED、SKIPPED、REVIEW_REQUIRED及各實際phase／alert／retry／catch／resume。每run/latest/alert/preclose target交payload、companion、B/G/full refs及publication/readback原件；preclose不得動post-close latest。terminal writer合法，不表示ready reader應接受terminal。

A/B/V實件是全鏈資料依賴，可精確列pending；但不能用此免除已有frozen fixture可做的真writer正常證明。fake-node只算transport。

**負例：** 每原actual target／phase／crash-resume port，A真process在leaf外barrier，B另一真process改bound own ref；A下一實際publication counter=0。保存PID/start、barrier、actual typed error/cause、callback及canonical bytes/SHA/inode或missing態。既有新增測試是**呼叫writer前就漂移**，即使修到PASS，也不能代這組interleaving證明。

另交consumed delivered/retry在baseline/import故障下的brief／staged／witness不變及collector0/model0；producer contention及失敗釋鎖保原測試。

## 五、後續邊界

上述全部靜態修齊後，才由Root在原一次定點修正／整合budget內具名release既定focused及原proof；保首次RED，第一個新RED仍停，不追加probe洗綠。

只改S-C兩source／三existing tests及具名evidence；不改helper、其他owner、金融尺或原assert。缺失before／actual／normal／雙process證據不能metadata回填。

**S-C未接受；K2、原92、43rows/90groups、same-version fullK2/C14/CI及fullS2/native/formal全部held。**

===== END EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/controller/pi-initial-packets/S-C-report.md =====

===== BEGIN EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/controller/pi-initial-packets/S-C-root-disposition.json | bytes=1310 | SHA256=a8a0cdf880199e5ed492cb73f23bf04af5aef8d4495787787a9d02b5ff8de24d =====
{
  "schema": "Root-SC-initial-review-disposition/v1",
  "decision": "ADOPT_REJECT_FINDINGS_PREPARE_ORIGINAL_SINGLE_SC_R1",
  "threadId": "05a23126-0698-47a3-a147-e0cd01493812",
  "completed_initial_reviews": 1,
  "original_targeted_fix_used": false,
  "source_accepted": false,
  "raw_preserved": {
    "tests": 117,
    "pass": 17,
    "fail": 100,
    "skipped": 0
  },
  "syntax_errors": "Node ordinary main for-await; Bash line153 unexpected ')'; not a proven Python SyntaxError",
  "required_correction_groups": [
    "legal async stdin plus both shell heredoc boundaries",
    "real checked raw payload and companion plus last leaf reread of same pair and readback/partial protection",
    "original phase/exit/alert/preclose semantics rather than only closed keys",
    "closed duplicate-safe all-entry CLI/ABS operation routing and bound read of own pair",
    "bound residue, child context and typed failures without fallback preserving RAW_FIRST producer ownership"
  ],
  "required_proofs": [
    "all original fixed target phases normal and two OS next actual mutation0",
    "consumed delivered/retry fault isolation and unchanged canonical bytes",
    "same final before/executed/after/delivered with truthful raw runtime"
  ],
  "new_Cloud_run_release": false,
  "full_gates_unchanged": true
}

===== END EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/controller/pi-initial-packets/S-C-root-disposition.json =====

===== BEGIN EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-S-split-work-orders/S-C-prompt.md | bytes=4703 | SHA256=e34ad72a807c36833d73928dcd9316bcbbcb2e1cc2cb354be362cbda5ea092e0 =====
共同條件：DRAFT／NOT DISPATCHED。先全文讀 ../C02-S2-S-preflight/primer.md 對應段落、原 C02-S2-pi-design-v2/report.md 與 fence-review.json、C02-S2-root-dispatch/controller/continuation-boundary.md。只施工分包，不重新設計。待K2/K3真工程接受、Root封共同API/typed errors/完整B triple/G/root/E/date/purpose/range/cutoff與實際CLI契約，再Root具名release；未定flags不可捏造。沒有第二source品牌/JSON authority/Python verifier/platform/策略，不改原P/Q/年度policy/日期門檻。你不是單獨在repo，勿回退他人。source/read/write/shell/provider都走原入口，無Cloud/Pi/Claude/其他agent/VM/CI或正式writer自開權；Root後續另授真Cloud，這份文件本身不派送。

S-C owner：兩source＝post-close-trigger.sh、check-post-close-witness.mjs；三test＝post-close-trigger.test.mjs、post-close-producer-lock.test.mjs、check-post-close-witness.test.mjs，前綴podcast/tools/。只另寫Root具名evidence；A/B、K helper/closure、其他source/test/helper/schema整檔readonly。不得新增writer模組/path/framework，bound Node writer port必在既有check-post-close-witness.mjs內完成，保closed reader/schema/date/status/recording退出契約。

F42-E01最低1group不是單一write：shell :85–134現Python對run_path、latest_path、alert=true的alert_path各os.replace；:243–270 preclose-latest也是owned publication，保post_close_witness_written:false。RUNNING(:957)、READY、RECORDING_DATA_READY_RELEASE_BLOCKED、BLOCKED、DEFERRED(:1003/1010等)及每retry/resume/catch caller逐列真target/companion/syscall與來源，不用一個READY helper抵其他phase。
新bound branch在原producer outer ownership下，將驗明fixed witness payload/target及companion送至上述既有Nodecallee。每個actual JSON publication/final write/crash續接須K私有handle fullrefs最後fresh同步critical section，pair及readback按原fixed paths，不接受任意路徑generic writer。不能shell check解鎖後再Pythonreplace，也不持leaf等shell/Node/provider。witness永不供policy/source authority；現check-post-close-witness CLI只--check，不稱已有writer或杜撰旗標。Root契約封定後才連callee argv/root/E/date/B/G/profile/triples；失敗typedcritical上拋，不吞成一般retry或optional。

從accepted C14精確shell起（pins.json），RAW_FIRST :717–778 必先分類再baseline解析/collector/witness：delivered只真check consumed brief/current；handoff-retry只brief與staged皆缺才補handoff；consumed-drift停且既有witness bytes／missing狀態保。baseline resolver仍晚於分類；不得為B/G提前易失敗imports/resolver/write_witness，不重prepare/recollect已consumed原件。run_or_block_retry/block_retry不寫latest，critical來源故障不能落block_run新寫witness；允原diagnostic失敗log，不能canonical改叫diagnostic。accepted producer OS lock/BUSY不重入不清外鎖，C14literal import closure與retry no-write原assert保。

跨包：F04/F05真draft/promotion屬A，F07–09/43屬B；shell只傳已封context到真children，不在C自寫promoter/scanner或改其source。C正常整鏈需要A/B真port及V合法data時列data整合前置，source施工在K2/K3真accepted後可與A/B/V互斥進行，不以互等source造循環。readonly port契約未就緒則交精確dependency，不mock companion/金融原件冒normal。

正例：真post-close shell→真bound Node固定writer→原current reader，preclose/first-delivery/每terminal target和alert實際都抵publication/readback；同producer ownership＆schema/recording出口全保。負例各target/phase/crash/resume/catch用兩OS process A在leaf外barrier，B改bound own ref，A下一actual publication0；已有三witness與preclose target SHA/bytes/inode或missing狀態自barrier不變，typederror+writecounter+PIDs原件。consumed delivered/retry inject baseline/import故障也保brief/staged/witness bytes且無collector/model/upstream額外呼叫；正常first-delivery各原出口不退。lock contention只保BUSY，不force/清鎖；較早合法write不抹掉。
按pins.json三testfocused_argv，保所有原assert；現fake-node只證shell傳輸，不能替代真Nodewriter/兩OS source負例。作者與controller實際runtime/start/end/ns/argv/PID/exit/stdout/stderr/fullfooter分列，第一次RED保、不自動補產品/擴scope/改expected/重跑。交兩source三testnative全diff及sealed pins、每fixedtarget/phase effects census、normal真JSON/ref triples與所有負件。Done僅F42全部actualeffects＆C14/legacy不退，非全S/fullS2。rollback只不採own hunks、不回退他人或刪原件。

===== END EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-S-split-work-orders/S-C-prompt.md =====

===== BEGIN EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/root-ruling.md | bytes=3497 | SHA256=a52d164fe120129189a3aad8a9dbc2ebb7e4978a9b612da1df98d11c662f72e0 =====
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


===== END EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/root-ruling.md =====

===== BEGIN EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/S-C-fixed-writer-proposal.md | bytes=5380 | SHA256=9ad435595738e037b62f633de3ed4405e523c16148de6dd60eee9c4afc769516 =====
# S-C fixed Node writer：唯一候選傳輸契約

狀態：ROOT_PROPOSAL_FOR_SEMANTIC_REVIEW，尚非API/source接受。只在既有check-post-close-witness.mjs內新增writer分支，仍由post-close-trigger.sh的原producer OS lock／原控制流呼叫，不新增writer模組、服務或泛用任意target。

## 命令與payload

新branch命令選：
```text
node podcast/tools/check-post-close-witness.mjs
  --write-witness post-close|preclose
  --alert 0|1
  --podcast-root ABS
  --calendar-source-episode epN
  --selection-date DATE
  --calendar-source-json JSON
```
payload只從stdin讀一份完整UTF8 JSON raw bytes。shell的原Python片段只序列化原payload到stdout並接Node stdin，不再對canonical mkdir/write/replace；完整stdin先讀完/await完成後才入leaf。禁止payload file任意path、target參數、shell動態程式或JSON當authority。新增flags重複、unknown、缺值/type錯拒；--write-witness與原--check互斥。preclose只允alert0；post-close按原alert0/1分支，不新推斷誰需告警。

原--check／--episode／--podcast-dir與public reader契約保留唯讀；bound check另接既定四source flags核真pair，成功/失敗均不補檔/companion/PIN。未選新branch且真無owned bound evidence才保legacy；新branch或owned residue缺flag/partial不得降級。

## 固定targets與原schema

Node以physical ABS作podcast root，由原registry/operation解析E再exact比context E/own B，date只B.selection_date，不拿stdin的episode:auto當另一E或改原日期門。
- post-close固定targets：`.tmp/post-close/runs/<run_id>.json`、`.tmp/post-close/latest.json`；alert1另`.tmp/post-close/alerts/<run_id>.json`。run_id只原shell `YYYYMMDDTHHMMSSZ-PID`合法segment，不接受slash/dot/escape。
- preclose只有`.tmp/post-close/preclose-latest.json`，絕不寫post-close latest；保post_close_witness_written:false。
- post-close原closed15 keys＝schema_version、run_id、started_at、updated_at、status、phase、exit_code、episode、node_path、node_version、recording_lane_exit_code、release_lane_exit_code、strategy_evaluation_exit_code、message、log_path。schema/episode:auto/exit值均保；writer狀態closed8＝RUNNING、READY、RECORDING_DATA_READY_RELEASE_BLOCKED、BLOCKED、PENDING_OFFICIAL_DATA、DEFERRED、SKIPPED、REVIEW_REQUIRED（原block_run exit3），按原各phase/exit/alert實際呼叫，不統一要求exit0。全部早期weekend/runtime/date-window及late catch/retry也列actualeffects，不只happy-path。
- preclose原closed11 keys、schema、same E/ran_on/check時序、collect_disposition及skipped→null都保。writer不替payload補成功或改status。
同一raw可寫多fixedtarget，artifact bytes/SHA按原stdin，不能解析後重排hash；每target own sidecar為actualPayloadPath+'.calendar-source.json'。不在payload內新增source authority。

## stage／fresh／promotion

各target draft pair在自有stage形成；closed7 companion依已定稿wire。在既有Node檔內按mode真檢stage raw pair：post-close採上述closed15/writer closed8及各原phase/exit/alert語意；preclose採closed11及原status/時序/skipped→null，ran_on不強制等B.selection_date。preclose payload.artifact_path仍指intake，companion.artifact_ref則指實際receipt target。原validatePostCloseWitnessValue與current reader繼續只接受兩種ready狀態/原日期退出，不放寬也不拿ready-only reader拒合法RUNNING/terminal。checker/await在最終leaf外；最後fresh重讀checked pair、own B與全部refs，才同步做該fixedtarget既有promotion與readback。各actualphase/target/terminal/catch/resume與每promotion全列effects；不同pair不共用latest companion，不假稱兩rename原子，partial/resume沿原owntransaction/lock，sourceinvalid不得洗回canonical。

原producer OS ownership由shell控制流持有，不把可偽造PID/JSON當lock或新增重入搶鎖；Node每process自己取得真K private handle，不接跨processbrand。RAW_FIRST／consumed delivered/retry必先分類；不得為context/Nodewriter提前讀B、跑resolver或新寫witness，原no-write/collector0/model0保。

## 回傳與失敗

writer成功stdout只輸出機械結果與實際target/pair full refs，不成新authority；原stdin/args/actualruntime/clock/PID與結果保raw。typed source error保原name/code/critical/cause到stderr機械收據並以非零退出；不得重包成普通BUSY/optional。其他schema/IO錯同樣非零且保真cause。
shell對bound writer任何非零直接上拋停止，保完整stderr及child exit；不進block_run/write_witness/||true再寫另一份canonical，不能吞127。原legacy branch既定行為不由此改寫。無Node可用的新bound branch也只能停，不能Python fallback寫canonical。
此契約不聲稱stderr證明human actor、來源lease或兩rename原子；只是既有兩檔間的fixed publication API。

## 有限Done

真shell→真Node writer→原reader正常post-close各target/alert及preclose；每phase/target的雙OS source-drift在下一actual mutation前0write、canonical SHA/bytes/inode/missing態保；RAW_FIRST兩種consumed no-write／C14 literal closure／producer lock原測試不退。可先寫source，正常全鏈資料依A/B/V實件整合，不以fake-node／拒絕或fixture-only冒已驗。0額外金融策略或登入平台。


===== END EXACT UTF-8: podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/S-C-fixed-writer-proposal.md =====

===== BEGIN COMPACT JSON: EXACT SEED INPUT VALUES / READONLY PROVENANCE =====
{"schema":"SC-R1-author-exact-input-subset/v1","columns":["path","bytes","sha256","git_blob"],"owned5":[["podcast/tools/post-close-trigger.sh",56253,"c5c30bd14eee0a965bbd3015007352126b530b378ab9ea12f8a917a52a230da9","75b2d14a68377db581d6397c02f396383d26fef0"],["podcast/tools/check-post-close-witness.mjs",19907,"922c6359882ec9de8c68e00e61d993c907635bbfec112498f56cd95b28078399","5f74bb51f1131286acec555ceeb5d958c7f06bd5"],["podcast/tools/post-close-trigger.test.mjs",110046,"151c7554c99f4911136adf3a8208f7bccf91991fb05bec5b3daa7baf7e4cfdea","56a09e473f68ef8b5f6c6a857f5ebb1e0e8141aa"],["podcast/tools/post-close-producer-lock.test.mjs",7956,"19928e17ba1c62b398f7575fdb069864ea1ed6da63e1a380eb70f5b9abc756bb","c2dd9872ba4838d48cf4d068b510ef3bfb5cdc20"],["podcast/tools/check-post-close-witness.test.mjs",7589,"fd1a1e3f0d67b7fa08789271747ed0d685be8a469ad960f1f7f0dfcdd91a0e62","6f0f8695405c9fb6c551bf6a46a8d53bd37454a9"]],"K2_K3_readonly22":[["podcast/tools/lib/calendar-source-binding.mjs",34204,"4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f","efc06c5319f3801504dc9dac3f2c911b509af1be"],["podcast/tools/prepare-research-mainline-calendar.mjs",21670,"9119d9e3d16f530a2d0a8abb328bbbab28dd9cc604311e44a50bbd6569281ccd","53236c7ea0fb3506f4e37d109c66c5b0601d60bf"],["podcast/tools/testlib/calendar-source-binding-fixture.mjs",6268,"797f1cec507d7f33182ab678a3cab9ea9d514a6e4e0be56b9a65e00126cce335","678a014cff3364b987d13ff90334c51a044dd4df"],["podcast/tools/lib/calendar-source-binding.test.mjs",28041,"7560f0ae63703a7eebf7939e23c7db4fec74cfa9227373f6151e72b499907312","bd2855ca7106b0f7552aca25dc753cf69a0d9bca"],["podcast/tools/prepare-research-mainline-calendar.test.mjs",11223,"43fbb13a7b0312101420920ed9259a5eb1240d13dea4d454ba2edb6309923ff1","4f221b4d07e122fbe1c1fba2903bad83d28f0c79"],["podcast/tools/calendar-source-binding.integration.test.mjs",1064,"bf6b4b6981786dd82dd29c4db5fd085340dac02a021f30c58ad384c5ce7c3218","9463e0384dee84ed991431224ccd9f64846ec886"],["podcast/tools/calendar-source-binding-fence.integration.test.mjs",19979,"b94aaded40e2ce1c8fc1691e34ff5ce245e73e3e13c82b7d8bc542202001f7bb","e2af44f893afd604559648bd33b8d5ea70eb05af"],["podcast/ep58/下週族群風向/twse-holiday-schedule.json",3774,"7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117","b0dfb83161104ad5869cc4e494d4abd5b4200a09"],["podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-authority-url-native.body",113085,"07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f","31755b09dfed55e7474e317d90762f960a4b9a4f"],["podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-native-extraction-reused.txt",363,"7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7","24957a1448c5eef8eed4e6e08b04aa95e372f9ed"],["podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-url-native.body",703,"5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220","58b7d99fd24dd37ce7649348505a7819452f5c4f"],["podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-text.html",470,"9132ff20a8aa5690bd748931976f2612af83ee70ad91dc912e255fed16971aa1","0ac591a3fb2736499bea671332bf21ec7e4d3d6b"],["podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/root-direct-official-source-readback.json",1903,"89f6fc2b3ed66b7d772dcb7f039f893d6aa491cb873ec3a8f540c96860a7f119","246347847710f5cad165ffababc713ae207823a4"],["podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json",183535,"ba24b401d0591669040e485e3c986014c23f9796ed424315264678d26d0a159e","df5a2901f00af62511e5345611a66b07e44a42cf"],["podcast/review/system-completion-2026-10-24/C02-S2-forward-profile-clarification/clarification.md",12174,"c3fcc131d2e70ebf5d754e657e0a56e4d68931559ae11fb16795bbc3ff5211bf","556f1a405f5d8ae754f0843f7ec6cf270cdbe8f9"],["podcast/data/strategy-evaluation/research-mainline-shadow-policy-v1.json",1285,"43f188b3947675874fe4c286285675228f42fa2b7d345efe8eebd2e0530b5307","73ee9f55cbd5631c1a0db607f60370c5c7cfd769"],["podcast/data/strategy-evaluation/research-mainline-shadow-policy-v2.json",2091,"d19777d657edf76452ca4d3b86215a7951ad2d5b826743d245b61d6315cfa171","e9502e5a3e96d0aee3f4fa80f7925523dec9c230"],["podcast/data/strategy-evaluation/research-mainline-shadow-policy-v3.json",2156,"17d2f226b121c23360c6b818adecb4ba28f778eb118d407f9d4256f37264db84","bf63944f48bd20df72fc5738780ad47b594de0ab"],["podcast/data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json",1404,"d5e4054f31723d0c8c2f78f03a6535b8f1e2343b3143fed72b4f1605cc95e3d1","197e81484daa17d6b4fa294ceb836de7ab6efdab"],["podcast/data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json",1336,"dcbc7c5460c25a2e77485a6deae3170e369c4b8f9aaa0ee73b8d2ad502aeadb1","6139fb54a0cf9007ad27228fcf1bede3deb362bd"],["podcast/tools/lib/run-child.mjs",7368,"a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000","0512daffe7309f46d5d0166e19d0f0b85ab06880"],["podcast/tools/lib/run-child.test.mjs",24006,"d792f7c1062c66f66fd0dce4ad674931d21b342852262df40fefca4e9ca3a38a","d5cfd5491d56b28c98f592774cb285bcf2d18a84"]],"other_VS_owner_readonly_paths":["podcast/tools/lib/research-mainline-job.mjs","podcast/tools/run-research-mainline-job.mjs","podcast/tools/lib/research-mainline-strategy.mjs","podcast/tools/lib/research-mainline-lineage.mjs","podcast/tools/check-research-mainline-strategy.mjs","podcast/tools/run-research-mainline-job.test.mjs","podcast/tools/research-mainline-strategy.test.mjs","podcast/tools/collect-market-pack.mjs","podcast/tools/check-market-pack.mjs","podcast/tools/collect-editorial-intake.mjs","podcast/tools/lib/editorial-intake.mjs","podcast/tools/check-editorial-intake.mjs","podcast/tools/promote-draft.mjs","podcast/tools/recording-market-pack.test.mjs","podcast/tools/collect-editorial-intake.test.mjs","podcast/tools/lib/editorial-intake.test.mjs","podcast/tools/check-editorial-intake.test.mjs","podcast/tools/run-slot.mjs","podcast/tools/scan_biaotai.py","podcast/tools/prepare-reveal-inputs.mjs","podcast/tools/run-podcast-release-job.mjs","podcast/tools/run-slot.test.mjs","podcast/tools/prepare-reveal-inputs.test.mjs","podcast/tools/run-podcast-release-job.test.mjs"],"packages":[["package.json",12991,"9f7ff5a03fd453c083835fb7004fa00652a4ad12d214bccf106730f8ad1c787f","b5b24f6285e64766d08b46b518624702ff26d3ae"],["package-lock.json",4729,"690bd58a3f87c6e47a46582a1510de69822719c0ce1ccd5f5d09df7bf6ba9373","2a6e73c363499d1cde4a85e7df848385d8b3cd0f"]],"legacy_four_columns":["path","export","function_sha256","body_sha256","candidate_function_byte_range_half_open","candidate_body_byte_range_half_open"],"legacy_four":[["podcast/tools/lib/research-mainline-strategy.mjs","parseResearchMainlineTradingCalendar","1fc67978a0e9ffa63e3f5dc9a0e42f6df969f6dca87722c7ed29e36c10e3ae4f","bd2287db1b657fd843ada2f19f4eddd431997926adf18e0acc7180cc0bd625fd",[9333,11492],[9392,11490]],["podcast/tools/lib/research-mainline-lineage.mjs","loadResearchMainlinePolicyLineage","dbd09845073abee20845fa0e5b587a53ec31bebda62e22aca24bc888e5255fff","cf6a7c41a2873138c2d8d88f5cee772063e88725eb28f80f4dda6b6ec54245d2",[2384,4681],[2462,4679]],["podcast/tools/lib/research-mainline-lineage.mjs","expectedResearchMainlinePolicyEntry","8ecdbaf44c4824a3dadc3d0d11539d8bc92142290aa72419a39a8e9e27e8ca6d","fd61de01df4b358975260997fd7882ac5f91dc76d471b0f052f8f9b5a955fe54",[4794,5229],[4900,5227]],["podcast/tools/lib/research-mainline-lineage.mjs","assertResearchMainlinePolicyRefIsEffective","1e78bde4886576df36ced8bac88dc55694046fcca11f84dfcb3b220d298509b9","a623ce5630a5937f1cddea86785907c7e5fa9ce9020839054018734d766cb104",[5230,5673],[5361,5671]]],"read_full_existing_seed_authority":["podcast/review/system-completion-2026-10-24/C02-S2-S-split-work-orders/S-C-prompt.md","podcast/review/system-completion-2026-10-24/C02-S2-S-split-work-orders/dispatch-plan.md","podcast/review/system-completion-2026-10-24/C02-S2-S-split-work-orders/pins.json","podcast/review/system-completion-2026-10-24/C02-S2-S-preflight/primer.md","podcast/review/system-completion-2026-10-24/C02-S2-S-preflight/inventory.json","podcast/review/system-completion-2026-10-24/C02-S2-S-cli-transport-proposal/root-choice-clarification.md","podcast/review/system-completion-2026-10-24/C02-S2-companion-wire-review/report.md","podcast/review/system-completion-2026-10-24/C02-S2-companion-wire-review/root-design-decision.json","podcast/review/system-completion-2026-10-24/C02-S2-pi-design-v2/report.md","podcast/review/system-completion-2026-10-24/C02-S2-pi-design-v2/fence-review.json","podcast/review/system-completion-2026-10-24/C02-S2-root-dispatch/controller/continuation-boundary.md","podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/root-ruling.md","podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/S-C-fixed-writer-proposal.md","podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/semantic-report.md","podcast/review/system-completion-2026-10-24/C02-S2-candidate-development-release/root-design-decision.json","podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/common-input-pins.json","podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/candidate-input-amendment.json","podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/command-amendment.json","podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/legacy-body-pins.json","podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/author-delivery.md","podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/S-C-author-prompt.md"],"controller_provenance_not_author_required":[{"path":"podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/controller/initial-static-gate.json","bytes":57795,"sha256":"e4248d94ef751d4f28e3817f80471719d0e39f800a67cbf9cc12d201fcc884c8","required":false,"full_inline":false},{"path":"podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/controller/initial-static-closeout.md","bytes":5599,"sha256":"55c5636e005514499ecbabd91baf66bc2380d54e4e53d36e13629ccd605c9f59","required":false,"full_inline":false},{"path":"podcast/review/system-completion-2026-10-24/C02-S2-VS-candidate-dispatch/controller/pi-initial-packets/S-C-envelope.json","bytes":14638,"sha256":"3f7dc7a00408d445484074b8a9f163631578b1905dbc89e3f25035747fefa1e0","required":false,"full_inline":false},{"path":"podcast/review/system-completion-2026-10-24/C02-S2-root-dispatch/root-finite-partition.json","bytes":8301,"sha256":"d875adcc01a6900551cab4d76d48fad430a1fbf7b9c18275ad4d4ceb82c0cfb5","required":false,"full_inline":false}],"focused_argv":["$ACTUAL_NODE_BIN","--test","--test-concurrency=1","podcast/tools/post-close-trigger.test.mjs","podcast/tools/post-close-producer-lock.test.mjs","podcast/tools/check-post-close-witness.test.mjs"],"R1_evidence_prefix":"podcast/review/system-completion-2026-10-24/C02-S2-VS-S-C-source/R1/","budget":{"initial_implementation_used":true,"unique_initial_Pi_completed":1,"initial_Pi_verdict":"REJECT","original_targeted_fix_used":false,"original_targeted_fix_max":1,"first_new_RED_stop":true,"budgets_reset":false,"Root_SUBMIT_RELEASE_required":true}}
===== END COMPACT JSON =====

===== BEGIN COMPACT JSON: ALL ORIGINAL C FINDING SOURCE ANCHORS =====
{"schema":"SC-R1-original-C-anchor-readback/v1","seed":"4ddf9c7805eff2dcf8dee68907658f6b2044ef46","all_original_finding_ids_readonly_provenance":["V-FIRST-RED","V-F31-PORTS","V-TYPED-NO-ROLLBACK","V-BOUND-FALLBACK","V-V4-READER","A-FIRST-RED","A-CHECKED-PAIR","A-RESIDUE-INTAKE","B-FIRST-RED","B-NO-MUTATING-PORT","B-SCANNER","B-CONTEXT-TRANSPORT","B-TYPED-FALLBACK","C-FIRST-NODE-SYNTAX","C-SHELL-HEREDOC","C-PAIR","C-READER-RESIDUE-CHILDREN","ALL-EVIDENCE"],"C_findings":[{"finding":"C-FIRST-NODE-SYNTAX","owner":"S-C","classification":"DYNAMIC_PRODUCT_SYNTAX_RED","path":"podcast/tools/check-post-close-witness.mjs","literal":"function main() {","lines":[{"line":368,"raw_line_with_LF":"function main() {\n","sha256":"dcda4323d9cfb52b5202bee29219fb95d7c5c9b0cafe72af05fcdd4ad13ada56","expected_sha256":"dcda4323d9cfb52b5202bee29219fb95d7c5c9b0cafe72af05fcdd4ad13ada56","exact":true}],"writable_by_SC":true},{"finding":"C-FIRST-NODE-SYNTAX","owner":"S-C","classification":"DYNAMIC_PRODUCT_SYNTAX_RED","path":"podcast/tools/check-post-close-witness.mjs","literal":"for await (const chunk of process.stdin)","lines":[{"line":373,"raw_line_with_LF":"      for await (const chunk of process.stdin) chunks.push(chunk)\n","sha256":"2fa5994f4f238828e96a771ec3d1e07a96bc354968cd09d386ccc2a9b16636e5","expected_sha256":"2fa5994f4f238828e96a771ec3d1e07a96bc354968cd09d386ccc2a9b16636e5","exact":true}],"writable_by_SC":true},{"finding":"C-SHELL-HEREDOC","owner":"S-C","classification":"DYNAMIC_BASH_SYNTAX_RED_AND_STATIC_SECOND_HEREDOC_DEFECT","path":"podcast/tools/post-close-trigger.sh","literal":"write_witness() {","lines":[{"line":132,"raw_line_with_LF":"write_witness() {\n","sha256":"ce4bc2990738c3335f2490cb5b427f4f35fdba7267ba33b046fc2e985b9bc60f","expected_sha256":"ce4bc2990738c3335f2490cb5b427f4f35fdba7267ba33b046fc2e985b9bc60f","exact":true}],"writable_by_SC":true},{"finding":"C-SHELL-HEREDOC","owner":"S-C","classification":"DYNAMIC_BASH_SYNTAX_RED_AND_STATIC_SECOND_HEREDOC_DEFECT","path":"podcast/tools/post-close-trigger.sh","literal":"write_preclose_receipt() {","lines":[{"line":306,"raw_line_with_LF":"write_preclose_receipt() {\n","sha256":"29ecbd833974821ba72cc49307cde9bae63e57572383b118b6ed86ef1170f2ab","expected_sha256":"29ecbd833974821ba72cc49307cde9bae63e57572383b118b6ed86ef1170f2ab","exact":true}],"writable_by_SC":true},{"finding":"C-PAIR","owner":"S-C","classification":"STATIC_PRODUCT_DEFECT","path":"podcast/tools/check-post-close-witness.mjs","literal":"const checkedComp = JSON.parse(fs.readFileSync(stageCompFile))","lines":[{"line":144,"raw_line_with_LF":"  const checkedComp = JSON.parse(fs.readFileSync(stageCompFile))\n","sha256":"7a727dec33141bed87cadf593710b0227572430f6339188bd2b38d3cf4df56ab","expected_sha256":"7a727dec33141bed87cadf593710b0227572430f6339188bd2b38d3cf4df56ab","exact":true}],"writable_by_SC":true},{"finding":"C-PAIR","owner":"S-C","classification":"STATIC_PRODUCT_DEFECT","path":"podcast/tools/check-post-close-witness.mjs","literal":"exactKeys(checkedComp,","lines":[{"line":145,"raw_line_with_LF":"  exactKeys(checkedComp, ['contract','artifact_ref','binding_ref','episode','date','purpose','generations'], 'companion')\n","sha256":"0e3ba34d28b56119a8e53689def250e3a40db6f6b3c4722c83a3e933428ca372","expected_sha256":"0e3ba34d28b56119a8e53689def250e3a40db6f6b3c4722c83a3e933428ca372","exact":true}],"writable_by_SC":true},{"finding":"C-PAIR","owner":"S-C","classification":"STATIC_PRODUCT_DEFECT","path":"podcast/tools/check-post-close-witness.mjs","literal":"atomicReplace(sidecar,","lines":[{"line":152,"raw_line_with_LF":"    atomicReplace(sidecar, Buffer.from(`${JSON.stringify(companion(fresh, finalRef, episode), null, 2)}\\n`))\n","sha256":"782f74ebdc997fefe3b976c49901c89b523a5f996234a8bd1a5da0d2343ef428","expected_sha256":"782f74ebdc997fefe3b976c49901c89b523a5f996234a8bd1a5da0d2343ef428","exact":true}],"writable_by_SC":true},{"finding":"C-READER-RESIDUE-CHILDREN","owner":"S-C","classification":"STATIC_INCOMPLETE","path":"podcast/tools/check-post-close-witness.mjs","literal":"const result = validateCurrentPostCloseWitness(options)","lines":[{"line":382,"raw_line_with_LF":"    const result = validateCurrentPostCloseWitness(options)\n","sha256":"d52b0cd3f94278ad3737b9019ac9fc8eb1bf2fb2d3a0bf6e74aaec51379e6122","expected_sha256":"d52b0cd3f94278ad3737b9019ac9fc8eb1bf2fb2d3a0bf6e74aaec51379e6122","exact":true}],"writable_by_SC":true},{"finding":"C-READER-RESIDUE-CHILDREN","owner":"S-C","classification":"STATIC_INCOMPLETE","path":"podcast/tools/post-close-trigger.sh","literal":"CALENDAR_CONTEXT_ARGS=(\"${@:2}\")","lines":[{"line":62,"raw_line_with_LF":"CALENDAR_CONTEXT_ARGS=(\"${@:2}\")\n","sha256":"37813b3c156567608bc341d4ac455a807fc5a7f6515cb71b88c3572124a59a18","expected_sha256":"37813b3c156567608bc341d4ac455a807fc5a7f6515cb71b88c3572124a59a18","exact":true}],"writable_by_SC":true}],"C_raw_lines_exact":true,"ALL_EVIDENCE":"original final pre-run pins missing; do not backfill; R1 finalbefore/executed/after/delivered exact","other_owner_source_authorization":false}
===== END COMPACT JSON =====

Only original S-C two source/three existing tests plus named R1 small evidence after Root SUBMIT_RELEASE. All five correction groups and original normal/two-OS proofs required. First new RED: preserve raw and stop; no post-run source change or retry. K2/92/43rows90groups/fullK2/C14/CI/fullS2/native/formal remain held.

===== END HISTORICAL SEALED S-C AUTHOR BODY =====
現在依開頭 current Root execution release 立即做原 S-C R1 的 source/test 實作與原證據，不再只交 metadata、不等待內文舊DRAFT放行。全部原scope/Done/五檔/readonly/firstRED停/不得自派及原額度保持；第一個新RED後保原停，不修改或重跑。

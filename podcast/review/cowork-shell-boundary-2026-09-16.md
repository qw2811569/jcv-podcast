# Cowork shell 邊界修復｜2026-09-16

## 本輪實作與不變條件

使用者直接確認 EP55 錄完，停止改稿；不回補可錄PASS、不偽造音檔binding或發布狀態。新增 ep55/cowork/recording-completed.json 保存原話、Code觀測時間與 audio_binding_verified=false；inspectCoworkHandoff 在研究／寫稿檢查前驗證此聲明，回 RECORDED_PROTECTED。既有錄前 delivery consumer 已讀同一狀態並拒絕啟動模型及採用。此保護不等於音檔已收到，也不改錄後 lane。

INVARIANT：錄完聲明存在時，錄前consumer不得再自動採用／改稿；沒有Cowork實際交件證據，不宣稱no-shell接線完成。
DISCOVERY：run-cowork-handoff.mjs 的 recording-binding 檢查之前沒有「已錄、未上傳」狀態；run-podcast-delivery-job.mjs 僅接 SELF_REVIEWED_DRAFT。
SURFACES：status、既有十分鐘 delivery consumer、同集交接；圖卡保持獨立。
BOUNDARY_MATRIX：合法本人聲明→RECORDED_PROTECTED；錯集／錯日期／未來時間／空原話／破JSON／symlink→RECORDING_STATE_BLOCKED；無聲明→原流程。
MUTATION_EVIDENCE：本輪未實跑還原修正前版本的 mutation；不能將預期舊版行為當成已跑證據。已實跑修正版的合法／錯誤聲明測試，以及真 EP55 status；交叉覆核仍待 Cowork。

## 能力探針：已準備，等 Cowork 執行

指令在 review/capability-probe-2026-09-16/README.md。只授權測試payload，不授權正式稿、鎖或來源。先建立v1、用expectedMtimeMs更新v2，再拿舊mtime寫stale並驗拒絕；Code獨立讀回。未有上行證據之前不部署正式降級consumer。

## 下一步最小接線規格（待上行證據，未啟用）

1. 沿用十分鐘 production tick，不新增排程。Code在核對active日期、未錄音、來源有效後提供本次寫作交接receipt。receipt列run ID、集號、原料清單SHA與狀態；Cowork必須重新stage並對hash，不能用對話中的舊副本。
2. Cowork可寫「專屬收件區」，不能寫canonical/staged/review/lock。capability宣告也只送收件區，包含run ID、session識別、觀測時間、實測工具結果；它是提示而非放行權限。Code不信任任意shell=unavailable字串就啟動writer。
3. Cowork上傳研究→Code驗收及writing prepare→回傳當版writing receipt→Cowork整稿與內容自審。研究與寫稿各有completed manifest，最後上傳；Code先快照整組、驗所有bytes/SHA與run ID，缺半組或來源改動拒絕。不把commit單檔CAS當多檔原子提交。
4. Cowork負責answers／lessons／blocking_findings，雲端hash綁自己最終稿；Code驗同一bytes並執行gate，不代填Cowork自審。signing_env是稽核描述，不是身份驗證；接收工具receipt和實際交件來源必須保存。本人明授Codex代筆時另記真正作者，不能一概禁止Codex自審自己的稿。
5. Code僅在驗收／採用／回填階段取得正式writer guard，不全程長持鎖等Cowork思考。Cowork只寫每run專屬inbox，版本用不可覆寫ID隔離；已有正常Cowork guard就WAIT，不能以年齡搶鎖。失敗保留收件與具體錯誤，重跑同版不重新抓raw、不重复付費研究。
6. Code在來源有效且研究已交時自動跑writing prepare，解掉目前consumer只等SELF_REVIEWED_DRAFT的缺口；任何prepare/check仍用真實registry/日期/受保護路徑，並非跨環境純函數。錄完聲明出現即終止錄前接線。
7. 驗收：VM不可用下真實Cowork交研究與稿→Code自動接收及全部既有gate→同版重跑NOOP；另測舊run、hash不符、半組、來源變動、雙writer、錯集、錄完後交件、程序中斷。未跑這條真路徑前只報工程測試，不稱自然排程恢復。

本輪不搬GCP、不改原生排程、不改已綁workflow造成當集brief漂移。GCP遷移需要另驗檔案投影、權限與runner環境，不是no-shell降級的前置。

## 本輪實際驗收與交 Cowork 反證

Claude Code 經正式 wrapper --local 啟動，實際exit1：`Your organization has disabled Claude subscription access for Claude Code · Use an Anthropic API key instead, or ask your admin to enable access`。未執行修復，未假稱互審完成，未改用付費API。故下列兩項由Code實作，待Cowork獨立覆核：

- delivery runner 先解析Codex決策；REJECT且有具體issues就保存review_issues與真正退稿原因，不再先找proposal而掩蓋成SUPPORT_MISSING。malformed／未知決策拒絕；ACCEPT仍須完整proposal與原subject驗證。
- EP55起收尾regex接受本人「下禮拜五／三見」，原星期形式保留相容；錯誤下一集星期仍拒絕，EP54以前維持原行為。不是修改已錄稿，也不把其他正式可錄缺件變綠。

實跑 `node --test tools/run-cowork-handoff.test.mjs tools/run-podcast-delivery-job.test.mjs tools/check-ep-deliverables.test.mjs`：tests86/pass86/fail0/skipped0，exit0。
另在 self-media 根目錄實跑 `npm run test:podcast-runtime`：tests284/pass284/fail0/skipped0，exit0，duration_ms=12838.734083。兩組有重疊，不將 86 與 284 相加宣稱獨立測試總數。
真實EP55 status：`RECORDED_PROTECTED`；直接呼叫runDeliveryJob並注入會throw的model/Notion runner，回相同狀態、沒有呼叫模型或Notion。這是本機入口證據，不是下一次launchd自然排程證據。
本輪自己的 writer guard 已正常釋放，原始輸出：`COWORK_SESSION_GUARD_RELEASED ep55`；`COWORK_HANDOFF_RECONCILED ep55 trigger=guard-release revalidation_required=false drift=0 state=OBSERVED_NO_LOCAL_DRIFT`。

SHA256 / bytes：
|檔案|bytes|SHA256|
|---|---:|---|
|tools/run-cowork-handoff.mjs|20044|8417202555a90e8892aabd7b28f259a73d295e94190ea6022ec43e5a4717c3c8|
|tools/run-cowork-handoff.test.mjs|31989|acbc9ae62c1d2790179100ca430408ce0c7a792dfea88fac5b25230473772b22|
|tools/run-podcast-delivery-job.mjs|23306|c0f5485a63b02d18f38e3cc2e1e15b40ed13d3272db096d3a0cb2326814bcefd|
|tools/run-podcast-delivery-job.test.mjs|13383|2747b3ac0f1a557ed780618f3abd7194f0b72ffb21f62b52f44c0f939dce56e9|
|tools/check-ep-deliverables.mjs|26695|b588f6f4d1466d1c8cf7a6102922a9aae42b60740a02ec23b13e1e26d2693a54|
|tools/check-ep-deliverables.test.mjs|23406|5674cb3f187e7ad46858f525b02aecbee32040ce6917753d036407765652bd53|

已錄稿維持19372 bytes/SHA13ef742398413928bb2b70f6f22074ddafe44fbd8b1174abd7dcc657fffbfe22；標題維持1023 bytes/SHA7405e3b8d828a42b5f3066be07e73f4776e761f24274206b1d0a48aebbea5a82。未回補正式可錄或Artifact成功；歷史缺件留痕，音檔未綁定。

Cowork覆核重點：新增錄完聲明是否有越權/誤擋；REJECT是否保留原issues且不能被用來放行；收尾wrong-day負例是否仍紅；對no-shell規格提出最強反例。僅在review/capability-probe-2026-09-16/寫測試payload，其餘覆核先回對話。正式降級接線仍待真實上行/CAS與版本接收證據。

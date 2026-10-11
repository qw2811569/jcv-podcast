# R065 implementation — independent Claude Code review, READ ONLY

你是本任務指定的獨立 Claude Code 複審者。工作樹 /home/chenkuichen/app/jcv-podcast，cwd podcast；所在開發 VM jcv-code-dev。先驗共用環境。禁止修改任何檔案、Notion、發布、部署、git commit、刪鎖或對外通知；只讀 review log 與 source、可跑本地測試。這是 code diff review，不是挑股票研究，不查外部行情。

使用者授權 R065，權威 decisions/owner-rulings.jsonl 最後一筆，EP64／2026-10-16(Fri) 起：②完整現行候選（含同 bucket overflow）依 abs(close/MA20-1)*100 升冪2席；③合格池優先 adjusted_return_pct<=0 且 excess_pct_points<=0，組內 MA20 距離升冪、不足從其他候選同排序補滿；④合格池同距離排序2席。每格固定2席，沒有新增成交額底線。原 public_eligibility／冷卻／正式判定門檻／①研究主線／卡面不改。舊排序改背景對照與結算；R063 Q3 confirmation shadow 照常。EP62 不重選、不改凍結資料。

請先讀 review/biaotai-r065-2026-10-11/candidate-files.json 與 candidate.sha256，核對每個候選原件；只審這22個檔及其必要 consumers，不審工作樹既有其他 dirty。完整 tracked + untracked diff 在同目錄 candidate.diff。資料政策 q34-r7 + Q2 seat r2（entry policy 仍 r1，資格沒有改）已分別 pin。A3/A2 Q1 governance freeze 保持原件，新的 q234_policy_sha256 在 selection snapshot 綁排序政策，因此 selection-validation／strategy cohort／cards／forecast／release 透過原 preflight replay 接受新版本。

重點查：
1. Scanner default episode routing and early explicit old/new mismatch block; missing MA20 values last; stable old-order tie; Q3 priority and fallback; preserve whole eligible pools/cooldown.
2. Two public seats required at final preflight, HARD_BLOCK continues and UNKNOWN fails; immutable first-pass + old-prefix union raw/evaluations exact-keyset replay; legacy comparison independently resolves gates. Does current canonical A3 EP64 work? EP64 A3/A2 integration test was added and passes in preflight-a3.log.
3. Both snapshot builders (Python/JS), second-pass materializer, capability and strategy consumers maintain exact SHA closure. Older explicit scanner policies remain accepted before EP64, capability old R6 gate unchanged.
4. Old comparison issuer uses actual clock before next-week first official session; same public profile snapshots, no public writes, no auto promotion. Source refs avoid mutable full-registry hash so next week registry/status change does not break settlement. Source verifier checks real first-pass immutable raw. Settlement collects complete union, verifies official raw and corporate actions, uses Q2 excess<=0, Q3 ±2pp, Q4 adjusted return 5/10 inclusive band; no changing formal thresholds. Idempotent freeze/settle and append-only ledger, raw preservation manifest.
5. prepare-friday-release default freezer synchronously invokes tool child (ESM graph has top-level await; do not require this module); run-slot EP66+ compute-verdicts invokes settle-due. Check practical release/settle wiring, not just unit functions.
6. R063 q3-confirmation-shadow v1 policy bytes retained; r7 is accepted after64 but pool keeps legacy original rank for its A/B/C experiment.

Evidence in same review directory:
- ranking-red.log, policy-red.log, shadow-red.log: tests written first, failed before implementation.
- runtime-tests.log: original 1403/1403; runtime-final.log: augmented 1445/1445. A final exact-candidate runtime re-run is running to include last additional A3 integration test.
- python-final.log: 212/212; preflight-a3.log 35/35 (canonical A3/Q1 pin integration included); capability-tests.log 45/45; compatibility-final.log 38/38; shadow-tests.log 5/5.
- ep62-capability.log PASS; protected-before.json 280 EP62/history/ledger original hashes, all verified unchanged.
- ep62-readonly-demo.json: selection 2026-10-09(Fri), actual baseline 2026-10-08(Thu); Q2 only 6672 騰輝電子-KY (pool has just one candidate, no overflow); Q3 4979 華星光 + 6488 環球晶; Q4 4763 材料*-KY + 4915 致伸. Ranking counterfactual only; new-stock preflight not executed. With frozen pool<2, R065 would block formal deliverable, not invent a second candidate.
- runtime-manifest-impact.json: existing manifest entries changed + newly required files; deploy manifest itself deliberately not changed; owner Claude will repin.

本 repo episode-registry.json 目前僅登記至 EP62；本任務不提前產 EP64 內容或改 registry，EP64 正常開集時建立 registry entry 後 default scanner 用 r7。這不是正式部署驗收。

回覆繁體中文，第一行必為 ACCEPT 或 REJECT。REJECT 列 blocker 的 file:line、實際錯誤路徑與最低修法；ACCEPT 說明覆蓋的 consumer、驗證與剩下 Claude 要處理的 pin／正常開集事項。不要只重述測試綠燈，必須独立讀原件與 diff。請在結尾回報 candidate.sha256 檔自身 SHA。



## 修正版獨立複審（必讀）
上一輪真 Claude 結論與證據是 claude-review-r2.stdout.md（REJECT），目前候選已重凍；請獨立重審並回 ACCEPT 或 REJECT。主要修改：
- Blocker2：JS legacy Q34 改採 Python 寫出的 original_rank（全精度 producer 排序），不再按四捨五入的 ranking_score 重排；rank 必須正整數、唯一，代號 tie 改 code-point；有 rounding-tie parity 測試。
- Blocker3：issue/settle strict API 與所有來源驗證仍 fail closed；CLI 背景 wrapper 把失敗寫 immutable MISSED_ISSUANCE／INADMISSIBLE disposition 及 append-only dispositions index，不假造席次或結算。prepareFridayRelease 的原 selection-validation freezer gate 保留，背景子程序失敗另記 errors receipt，不能把它變成 ReleaseBlocked。run-slot 的背景 settle-due 逐集保存 disposition；即便工具子程序 exit非0，也獨立記 errors receipt 並繼續所有既有正式 gates。有真正 runSlotShell EP66 fake child exit2 的驗證，正式 check-scoring-population 仍 PASS、verdicts canonical（測試 fixture，非 live驗收）。
- Blocker1 裁示釐清：**本次使用者 brief 原文明確是『每格每週固定 2 檔、不留空』『資格(public_eligibility)…一律不變』『不放寬任何既有 gate』。** 這是本次最新本人授權，不是主責自行增加的新需求。第二輪歷史研究 brief 的『池不足時照現行規則』不是本次工程的最新指示，不能覆蓋上面原文。不可為湊足兩檔擴大資格；候選不足2時應誠實 BLOCK、不出不符合規則的卡，這是最新要求的可執行處理。EP62唯讀示範已明示②完整池只有1檔，若新規則套用會BLOCK；真正EP62凍結卡維持不變。請按最新明確任務契約審查，勿要求主責偷改成不足時照舊少發，亦勿替本人取消固定2席。
- Additional：歷史 parity test 基準從會漂移的 git HEAD 改固定本次開工 commit 874fa11784214e2ec4779f7eac9a8825da0105fd；formal-provenance 的 archived scanner_source_path 改 repo relative，避免跨主機bytes不同。archive SHA與真原件沒有改。
- frozen source archive hash核對即可，不用把7000+行重複scanner全文重讀；第一輪已對21檔做真覆核，請聚焦本次delta及consumer影響，但仍需核對22個候選檔全SHA。

測試：review-fixes-red.log是真先測試失敗；review-fixes-green.log 47/47；background-runtime.log 是 EP66真子程序exit2非阻斷測試 1/1。完整 npm run -s test:podcast-runtime 正在重跑，讀 runtime-r4.log 最終結果；Python全套讀 python-r4.log。EP62現有gate核對 ep62-capability-r4.log 真 PASS，ep62-readonly-demo-r4.json 獨立重算。
受保護280檔不得改；data policy／Q1 freeze／EP62所有歷史仍不改。沒有Notion／publish／deploy／commit。manifest需Claude後續重新pin，非本次修改。
EP62既有card blocker ep60/published-calls issued_at 空值仍不補造，本次 parity證明原版與new同一結果；不要叫全gate PASS。
結論第一行 ACCEPT或REJECT，最後回候選manifest SHA。

本輪 candidate.sha256 檔本身 SHA：f2070509b59e1810bee70c56595845d5dbdbecb8afb97d4d7c8c1931f7d9e76f。

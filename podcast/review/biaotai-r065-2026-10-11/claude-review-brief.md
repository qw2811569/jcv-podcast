# R065 implementation — independent Claude Code review, READ ONLY

你是本任務指定的獨立 Claude Code 複審者。工作樹 /home/chenkuichen/app/jcv-podcast，cwd podcast；所在開發 VM jcv-code-dev。先驗共用環境。禁止修改任何檔案、Notion、發布、部署、git commit、刪鎖或對外通知；只讀 review log 與 source、可跑本地測試。這是 code diff review，不是挑股票研究，不查外部行情。

使用者授權 R065，權威 decisions/owner-rulings.jsonl 最後一筆，EP64／2026-10-16(Fri) 起：②完整現行候選（含同 bucket overflow）依 abs(close/MA20-1)*100 升冪2席；③合格池優先 adjusted_return_pct<=0 且 excess_pct_points<=0，組內 MA20 距離升冪、不足從其他候選同排序補滿；④合格池同距離排序2席。每格固定2席，沒有新增成交額底線。原 public_eligibility／冷卻／正式判定門檻／①研究主線／卡面不改。舊排序改背景對照與結算；R063 Q3 confirmation shadow 照常。EP62 不重選、不改凍結資料。

請先讀 review/biaotai-r065-2026-10-11/candidate-files.json 與 candidate.sha256，核對每個候選原件；只審這17個檔及其必要 consumers，不審工作樹既有其他 dirty。完整 tracked + untracked diff 在同目錄 candidate.diff。資料政策 q34-r7 + Q2 seat r2（entry policy 仍 r1，資格沒有改）已分別 pin。A3/A2 Q1 governance freeze 保持原件，新的 q234_policy_sha256 在 selection snapshot 綁排序政策，因此 selection-validation／strategy cohort／cards／forecast／release 透過原 preflight replay 接受新版本。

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

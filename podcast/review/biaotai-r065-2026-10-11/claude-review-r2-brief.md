# R065 implementation — independent Claude Code review, READ ONLY

你是本任務指定的獨立 Claude Code 複審者。工作樹 /home/chenkuichen/app/jcv-podcast，cwd podcast；所在開發 VM jcv-code-dev。先驗共用環境。禁止修改任何檔案、Notion、發布、部署、git commit、刪鎖或對外通知；只讀 review log 與 source、可跑本地測試。這是 code diff review，不是挑股票研究，不查外部行情。

使用者授權 R065，權威 decisions/owner-rulings.jsonl 最後一筆，EP64／2026-10-16(Fri) 起：②完整現行候選（含同 bucket overflow）依 abs(close/MA20-1)*100 升冪2席；③合格池優先 adjusted_return_pct<=0 且 excess_pct_points<=0，組內 MA20 距離升冪、不足從其他候選同排序補滿；④合格池同距離排序2席。每格固定2席，沒有新增成交額底線。原 public_eligibility／冷卻／正式判定門檻／①研究主線／卡面不改。舊排序改背景對照與結算；R063 Q3 confirmation shadow 照常。EP62 不重選、不改凍結資料。

請先讀 review/biaotai-r065-2026-10-11/candidate-files.json 與 candidate.sha256，核對每個候選原件；只審這21個檔及其必要 consumers，不審工作樹既有其他 dirty。完整 tracked + untracked diff 在同目錄 candidate.diff。資料政策 q34-r7 + Q2 seat r2（entry policy 仍 r1，資格沒有改）已分別 pin。A3/A2 Q1 governance freeze 保持原件，新的 q234_policy_sha256 在 selection snapshot 綁排序政策，因此 selection-validation／strategy cohort／cards／forecast／release 透過原 preflight replay 接受新版本。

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


## 第二候選：修復 frozen scanner-source contract
第一次唯讀 review 因主責找到歷史 source pin 回歸而中止，沒有 ACCEPT／REJECT 結論。本次 candidate-files／candidate.diff／candidate.sha256 已全部重凍。
- 新增 data/scanner-sources/scan_biaotai-pre-r065.py，逐 byte 等於 git HEAD 的本次修改前原件，SHA 7eb53d3ebf1730d990b233fb951db3d5e319a3e1fe07dcd1e8b074cbdae67305，archived source 僅作 frozen old issuer 身分核對，不執行、不改歷史。archive diff 可直接核對 SHA 與 git show 原件，毋須將整份重複 source 再讀一遍。
- lib/biaotai-formal-provenance.mjs 對 <=EP62 的 R6 card binding 使用上述 exact archived source authority；其他 source SHA 不接受，archive 缺失/篡改不接受，EP64+ 不可借 archive 過關。R7 仍 exact pin current scanner。傳統 EP50 transition 及其他資格 gate 保留。這是新版本的歷史 producer source 契約，請細審是否會誤開 gate。
- scanner-history-red.log 曾證明 R065 直接換 scanner 會卡住 EP62；scanner-history-r2.log 驗原件與比對 baseline；formal-provenance 兩個新 mutation tests 驗非法 ledger hash、archive drift 與 EP64 借舊 SHA 都拒絕。
- EP62 真實 card disclosure 的後段存在本來就有的 blocker：podcast/ep60/published-calls.json issued_at 不是 YYYY-MM-DD：(空值)。scanner-history test 動態載入 git HEAD 的原版 formal-provenance + archived 原 scanner，再與新 verifier 對 EP62 的完整結果比對，證明兩者同樣被這個既有 hybrid gate 擋下；不是新增回歸。本任務沒有補造 EP60 日期、重寫 EP62、放寬 gate。ep62-capability.log 是真 PASS；ep62-card-disclosure-final.log 是上述既有 FAIL，請不要把它稱為 EP62 全 gate PASS。
- 第一新排序候選 runtime-exact-candidate.log 已 1446/1446；第二候選加 formal source tests 正在全跑，讀 runtime-r3.log 最終結果。runtime-r2.log 曾用修改前的 EP62 原始 gate 測試直接期待 PASS，被既有 blocker 擋下；該測試已改為真 original-vs-new parity 比對並在 scanner-history-r2.log 通過。
- 新增來源 archive 需納入 runtime manifest；目前 manifest itself 未改。
請 review 而非修檔，若發現 blocker 明確 REJECT；主責會修完後再送 exact diff。

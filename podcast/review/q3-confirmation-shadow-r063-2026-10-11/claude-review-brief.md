# R063 ③遞補 shadow：獨立工程複審

Codex 主寫，依 R063「Claude 審」請你獨立讀原件。只審查並輸出 stdout，禁止修改檔案、派工、Notion、發布、git commit、刪鎖或改 live。你不是唯一操作者，勿碰其他工作。先核 AI_CONTEXT/check/cwd/host。工作根為 /home/chenkuichen/app/jcv-podcast/podcast。

請讀 decisions/owner-rulings.jsonl 的 R063（可能已有追加裁示，按 id 找）、data/strategy-evaluation/README.md、data/biaotai-review/2026-10-10/synthesis.md。

精準 scope：
- data/strategy-evaluation/q3-confirmation-shadow-policy-v1.json
- tools/q3-confirmation-shadow.mjs
- tools/q3-confirmation-shadow.test.mjs
- ep62/biaotai-scan.json 的 metadata、quadrant_34_raw_rankings.flow_out、provisional_rankings.q3、same_quadrant_cooldown、4979/2449/8210/6488 evidence
- ep60/biaotai-scan.json 相同股票的前週 metrics.excess_pct_points
- ep62/selection-finalization.json、selection-preflight.json、forecast-contracts.json、published-calls.json
- tools/compute-verdicts.mjs 的 evaluateProfile、largeHitUpgrade；tools/collect-reveal-scan.mjs 的 collectRevealScan/validateRevealScanContract；tools/selection-validation.mjs 的交易日驗證
- 本 review 目錄 targeted-tests.log 與 runtime-tests.log（可能仍在跑，讀最後結果；可自行精準 node --test，但不得跑 canonical producer）

要驗：三臂 A/B/C 保留符合條件的 live 席次、再按原池排序遞補；全池不足用最高排名條件失敗者補滿、不留空；缺值不合格；eligibility/cooldown 不重算。前週是上一週五而不是 scan.history.previous_week_end。EP62 選股週 Fri 10/09 休市、價格基準 Thu 10/08；觀察窗 Mon 10/12 開始。issue 必須在實際開獎窗前、scan/policy SHA 綁定、exclusive immutable 檔與 append-only JSONL index；已存在只驗不覆寫；公開 metadata 可以前進但 roster/window 不能。settle 未到期 NOT_DUE、不碰網路／ledger；到期用既有官方 producer 的獨立 exact 聯集母體，額外原件 raw replay；四臂必須同窗同正式 Q3 profile/±2pp 平手帶、效用 +1/-1/0、最大單檔失準 pp。report 只完整配對週≥8、8–12 review，不自動升級／不重寫原 cohort。只接獨立工具、不改 release lane。

测试 rawVerifier 是 programmatic fixture seam、CLI 無任何 skip-raw 旗標；測試用假官方 contract 做 arithmetic，production 必須真的 raw replay，另有缺 raw 必須拒絕的負例。檢查這個界線是否清楚合理。

請具體列 findings（附檔名/位置），分 blocking defect / nonblocking suggestion；回覆最末行 SHADOW_REVIEW_VERDICT: ACCEPT 或 REJECT。簽字僅覆蓋此版本本機 shadow 工具實作，不能當成 8 週績效審核、發布／排程／正式驗收。EP62 真 issue 會在複審完成後執行；現在沒有績效結果。

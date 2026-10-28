# R065 候選池不足兩檔修正：獨立 Claude Code 複審，READ ONLY

cwd /home/chenkuichen/app/jcv-podcast/podcast，開發VM jcv-code-dev。先核對共用環境check。本任務只做工程複審，禁止修改檔案、Notion、發布、部署、commit、刪鎖、通知或派工。可以讀原件及diff，跑本地Node/Python測試；stdout由主責保存。不查外部行情。

最新本人明確修正（覆蓋上一輪R065 brief/review中錯誤的固定兩席解释）：
- 合格池≥2發滿2檔，新排序前2；③先 adjusted_return_pct<=0 且 excess_pct_points<=0 優先組，再從其他合格者補滿。
- 合格池<2照R065前現行：有幾檔發幾檔；零檔沿用空格與原文案。不得因不足兩檔BLOCK整張卡、從池外補股、放寬資格或冷卻。
- 舊排序背景對照同樣允許0–1檔。UNKNOWN／source原件／SHA／資格／冷卻及其他原gate仍須保留。

請獨立讀review/biaotai-r065-pool-fix-2026-10-11/candidate-files.json、candidate.sha256、candidate.diff；核對全部10檔当前SHA，僅審本次delta及必要consumer。before/是本輪開工原件，避免git diff混進其他既有dirty。前一輪原件與驗收留review/biaotai-r065-2026-10-11/；該輪要求「池不足BLOCK」已由本人本次明確撤銷，不得引用舊brief覆蓋新規格。舊handoff/delivery已加新修正指向與歷史驗收界線。

獨立检查：
1. preflight builder／verify replay取消人为min2，但resolveSelectedPrefix仍遍歷到2個PASS或池耗尽；HARD_BLOCK排除、不從池外補，UNKNOWN仍fail。0/1與>=2、forgery／union exact replay與Q1不變。
2. Python scanner qualified-pool原排序／cooldown／第二輪load_selection_preflight_receipt：不得因少發提早停止或放寬來源。scan docstring只修規格說明。
3. biaotai-legacy-comparison projection不再要求新舊各2席，嚴格sourceVerifier與finalization／roster／profiles保留，0/1 issuance及settlement只計實際席次、不造空股、不多算分母。
4. 既有renderer不改；新回歸確認Q2零檔仍有既有quad label/h3且無q-stock，一檔只一檔，四頁正常。
5. EP62凍結資料唯讀demo：q2池1為6672騰輝，capacity_gate PASS。新q3q4僅排名示範，未作新候選正式preflight，不當作正式release acceptance。EP62既有preflight原件replay PASS、scan capability PASS。所有EP62/history/ledger及deploy manifest保護281檔應無漂移。

證據：tests-red.log是真先測失敗（3個Node案例），python-red.log是demo缺capacity_gate；tests-green.log Node57/57，python-full.log Python214/214，runtime.log为完整npm run -s test:podcast-runtime（可能尚在跑，請查末尾）。ep62-readonly-demo.json、ep62-capability.log、ep62-preflight-replay.log、protected-readback.json。負面資料gate仍有UNKNOWN／forged roster／SHA drift／source drift的回歸。

額外依playbook跑全域run-negative-fixtures.mjs結果未全綠：negative-fixtures.log。既有card-qa baseline回綠失敗，在alignment-source-drift的setup以exit2中止；錯誤detail見negative-failure-detail.log。這些工具未在本次delta修改，不能假報全域PASS，也不為本次範圍改其gate。請獨立判斷是否與本次delta有因果，不將基線問題當作新gate通過。

補充：既有EP62已發布card-data不能直接進draft-only renderer；本次未改draft/freeze。尝试只在記憶體投影成draft仍被既有Q1「R063 漏發卡缺研究結論」擋下，沒有保存新卡；不得宣稱EP62全release gates PASS。已有新合成0/1 renderer回归可驗本次空格規格。

graph jcv-podcast-temp-review generation 2026-10-07，coverage宣告podcast/tools excluded，主責已讀source fallback；請直接讀原件不依圖譜缺項作absence判定。

runtime-manifest-impact.json列本輪既有entry需重pin：scan_biaotai.py、preflight-new-call.mjs；原R065未納manifest的新comparison/demo亦被本輪修改。manifest不改，由既有owner後續pin；本次僅開發交付，不是部署或EP64真稿卡驗收。

回覆繁體中文，第一行必為 ACCEPT 或 REJECT。REJECT列file:line實際錯誤路徑與最小修法；ACCEPT說明實讀consumer與驗證，剩餘基線／pin界線。最後回candidate.sha256檔自身SHA。勿只重述主責結論；必須獨立核對原件與本次delta。

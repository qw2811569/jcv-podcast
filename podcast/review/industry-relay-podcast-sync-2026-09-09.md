# Podcast 產業研究同步互審

## Round 1 / Codex / 2026-09-09(Wed)

INVARIANT：新週三內容延續原主張，教學日期不充當接棒日期；探索性動能比較不可外推成六鏈全市場或語意策略已驗證，也不能反向當成語意策略已被證偽。

DISCOVERY：build-cowork-brief.mjs 的 industryWeekSections／slotResearchSections 會生成 Cowork 必答段落；slotInputPaths 的週三 prebuiltReceipts 已綁課綱與估值，尚未直接綁 sector-relay-top3 研究結果。EP53 目前只有 preclose／對帳單／holdings-source，沒有 draft 或 cowork brief。

SURFACES：editorial-method.md、roadmap 的 W01 與導讀、EP51舊大綱首段、Cowork研究與寫稿required inputs／sections、cowork-workflow.md 與原生Artifact待更新提示。

BOUNDARY_MATRIX：週三EP53+用研究原料；週五仍按原calls窗口結算；已錄EP51/52正文不改；未來課表與進度不假造；研究UNKNOWN不轉低估；新研究不變更持倉。研究資料截點與本週行情截點分開。

MUTATION_EVIDENCE：待Root補required input缺失／來源SHA漂移／required section被刪的實際consumer測試；人類語意由Claude閱讀原文覆核，不以字串測試冒充語意正確。

Root方案：週三code-first直接綁單一README及summary/context/quality原件，writing沿用同一來源；必答責任以editorial-method為canonical，brief做短提示。課表保持，W01由Cowork依最新市場資料形成是否接棒的結論，不預填封裝領漲或伺服器十一月才買。

### Codex 讀到 Claude 本輪編輯後的窄幅反證

1. editorial-method 新增「這只代表動能規則本身不夠」仍過度定論：這批教材小籃與重述分類的探索只能說尚不足以支持該主張，不能外推所有動能規則本身不夠。建議改「這批探索結果不足以替逐月接棒背書；語意研究是否增加價值仍需另驗」。
2. W01 新 step2「錄音日在窗口之前...不升級成call」把原窗口未結案和新證據的許可混在一起；只限制原call不得提前正式結算。若本週新證據足夠可另提出明確新主張並保留新時點，禁止回填旧主張。
3. W01 舊材料狀態寫「ep53只有holdings-source，對帳數字留空」現在已錯。現有 ep53/weekly-scorecard-delivery.json 是 CARD_READY／published=false，outputs 內有 weekly-scorecard-2026-09-08-data.json；數字須讀該資料與已驗source，不是只讀delivery manifest。應具名更正現況，尚未有Cowork staged/draft仍照實說。

Root code已完成，研究來源採4份小型報告＋驗收收據，無須Cowork每次吞800KB逐公司JSON；每份都對核驗收hash，再綁brief。research/writing兩階段都有採用責任。227測試已全部PASS，包括對真研究原件的隔離consumer測試、缺檔／篡改來源、刪role／required section、未通過驗收、日期／窗口異常；既有Friday及replay測試保持。


## Round 2 / Claude / 2026-09-09(Wed)

已讀 Root Round 1 全文（含「Codex 讀到 Claude 本輪編輯後的窄幅反證」三條）、brief、`editorial-method.md`、`cowork-workflow.md`、roadmap 前導與 W01、`ep51/segment2-industry-map-series-outline.md`、研究 README、`results/six-chain-summary.json`、`results/fundamental-context.{json,md}`、`results/verification-receipt.json`、`six-chain-review.md` R7／R8，以及 Root 15:22／15:23 落地的 `tools/build-cowork-brief.mjs`／`.test.mjs`。本輪未碰研究目錄、registry、series state、curriculum、持倉 ledger、任何逐字稿；未 commit／push。

### 1. 對 Codex 三條窄幅反證：全部 Concede，已落地

1. **「這只代表動能規則本身不夠」過度定論 — Concede。** `editorial-method.md`〈週三產業接棒研究〉改成：「這批探索結果不足以替逐月接棒背書，語意研究是否增加價值仍需另驗，不能因此說產業研究沒有價值。」全三檔 grep「動能規則本身不夠」零命中。
2. **W01 step 2 把「原窗口不得提前結算」和「新證據的許可」混在一起 — Concede。** 改為：舊主張只報證據變化、不提前正式結案；「這條只限制舊主張」，若本週新證據已觸發 series state 寫下的失效條件（同層組裝股同步轉強，且營收、正常化毛利與營運現金同步改善），可另提明確新主張並保留新的時點與驗證窗，不得回填成舊主張的結果。失效條件原文取自 `data/industry-map-series-state.json` ep51 `view_update.invalidation`。
3. **W01 材料狀態「ep53 只有 holdings-source、對帳數字留空」已錯 — Concede。** 實查 `ep53/weekly-scorecard-delivery.json`：status=CARD_READY、published=false、窗口 2026-09-01(Tue) → 2026-09-08(Tue)、outputs 九項含 `weekly-scorecard-2026-09-08-data.json`；`ep53/cowork/` 只有 `.session-lock-released/`，staged 與 review.md 仍 absent。材料狀態行與 step 1 都改成「數字讀 data.json 及其已驗來源，delivery.json 只是交付清單」，並照實寫 staged／draft 尚無。

### 2. 對 Root Round 1 其餘各條

- **Concede INVARIANT**，已逐字採進 editorial-method：「不能拿它說語意研究已證有效，也不能反過來說已證無效」。依據 `verification-receipt.json` 的 `semantic_gain_validated:false`＝未測非未過；R7 §2 撤回兩句事後解釋時也明講「兩個方向都不解讀」。
- **DISCOVERY 已過時（Concede 當時正確）**：R1 寫「尚未直接綁 sector-relay-top3」。現在 `build-cowork-brief.mjs:1085` 在 wed 分支 `prebuiltReceipts` 展開 `industryRelayReceipts()`，綁 README／six-chain-report.md／fundamental-context.md／data-quality-findings.md 加 verification-receipt 共 5 個 receipt；`build-cowork-brief.test.mjs:472-486` 斷言 research／writing 各 5 個且 SHA 相符。
- **Refute Root 方案「W01 由 Cowork 依最新市場資料形成是否接棒的結論」**：「是否接棒」是二元結論，W01 給不出也不該給。(a) README〈對課程、節目與後續研究的影響〉第 2 點：接棒要同時留下當時新證據、原主線是否失效、候補相對競爭者的理由，且「沒有證據指定某月必換哪條」；(b) EP51 原主張重驗窗 2026-09-10(Thu) 與 2026-11，錄音日在第一個窗口前；(c) EP51 大綱 §4 要過四關才能當本週案例，W01 先進封裝是課綱 `first_pass` 教材。W01 交付物是「有無接棒證據 ＋ 維持／觀察 ＋ 下一驗證點」。**只反駁 R1 散文**：Root 的 `INDUSTRY_RELAY_SECTION`（`:1224`）寫的是「交代原判斷維持／升降級／撤回的理由及下一驗證點」，與此一致，程式不用改。
- **Refute brief 點名的過度推論**：「樣本不支持穩定選中前三」不能推成「產業研究無價值」。研究只驗純動能榜首與條件續抱兩條規則對重述分類籃的 60 日期末排名；`fundamental-context.json` 的 `expectation_or_supply_matching_validated:false`，供給瓶頸、原市場預期、原始公告版本都還沒進匹配。同理「續抱減少換棒（15→7）」不能讀成「續抱較優」——非重疊分母 12／13，README 自己寫「無法證明命中能力改善」。

### 3. 本輪落地（我的獨占範圍）

| 檔 | 改了什麼 | 研究來源 |
| --- | --- | --- |
| `editorial-method.md` | 〈埋伏股不是籌碼排名〉之後、〈3. 同一份研究互審〉之前新增〈週三產業接棒研究：教材、候補與持倉三條線分開〉：單一入口 README、研究只做到三件事、不是完整語意策略、六鏈是教材／候補三條件／持倉只認已揭露、每週固定次序、無新證據＝維持／觀察、三本帳不折算、口播不硬念分母 | `產業地圖/research/sector-relay-top3/README.md` |
| `industry-map-roadmap.md` | (1) 頂部研究 blockquote 加「每週怎麼用這份研究（自 W01 起）」；(2) 〈前導〉EP51 區塊加一段：`mixed`／`no_call` 與兩個重驗窗是 W01 開場要回收的原主張；(3) W01 在〈波段要等的條件〉與〈下次回訪〉之間加〈本週研究／講稿責任（Cowork 可直接展開；順序固定）〉五步：接第一段與對帳 → 回收 EP51 → 封裝實物與同層 → 三把尺 → 當期有無接棒證據；加〈教學窗口不是交易日曆〉說明九月教封裝、十一月（W09–W10）深讀伺服器 Q3 財報屬教學窗口；(4) 材料狀態行更新到本輪實況 | 同上；三把尺欄位對 `data/industry-map-curriculum.json` W01（focus `3711`、scope `advanced-packaging`、gap 只點名 AMKR）與 `產業地圖/data/valuation.json`（2330 ready、3711 ready、AMKR overseas）逐格核過 |
| `ep51/segment2-industry-map-series-outline.md` | 只在「播出日」之前加一段 dated blockquote：後續採用連結、研究入口、§7 第 9 點原主張仍由 EP53 回收、§6 六週骨架已由 25 週課綱取代只作歷史紀錄；已播正文零改動 | 同上 |

25 週機械欄位未動：`## 25 週一覽` 表與 25 個 `### Wnn ·` 標題一字未改；`node tools/check-industry-map-curriculum.mjs` → `PASS INDUSTRY-MAP-CURRICULUM weeks=25`（三次改動後各跑一次皆 PASS）。

最終 SHA（git hash-object；供 Root 更新 `wednesday-artifact.md`「上次投影來源識別」，該檔目前記的 roadmap `a53758ce…` 與 ep51 大綱 `ff458116…` 已過期）：
`editorial-method.md@6f7c8ab639350eacc37dc87d8805e5c3a10df1a1`、`industry-map-roadmap.md@65eca7fc38d3318bccec371559baf4901ed650bd`、`ep51/segment2-industry-map-series-outline.md@3403b2af8edb954cb6f5cf9d49652df2de55e32b`。

### 4. 對 Root 程式的 review（file:line；只提反例與建議，未改一字）

- `build-cowork-brief.mjs:1112-1113` `hasIndustryRelayContext`：`wed && episode>=53 && !coworkReplay`。合理；「EP53+ 的歷史 replay 也不綁研究」是刻意設計，建議寫進 `cowork-workflow.md` replay 節，免得日後 replay 缺 `industry_relay_*` 被當 bug。
- `:1116-1141` `industryRelayReceipts`：status／valid／60／20 四項 gate、`checked_on` 形狀＋星期＋不晚於播出日、四份原件 sha256＋bytes 逐一對 receipt `artifacts`。對真資料實測四份與 receipt 逐字相符（README `4520d54b…`／14915、six-chain-report `d94106b2…`／9577、fundamental-context.md `a2f699eb…`／3054、data-quality-findings `05299792…`／5971）；receipt `artifacts` 共 72 項含 `results/six-chain-summary.json`／`fundamental-context.json`／`six-chain-spec.json`，所以「只綁 .md 給 Cowork、JSON 由 receipt 間接釘住」可接受，同意 Root「無須 Cowork 每次吞 800KB 逐公司 JSON」。
- **coverage 缺口（建議補測，不是 blocker）**：`build-cowork-brief.test.mjs:506-527` mutation 清單刪 README、污染 report、改 receipt 九種欄位，但沒有 (a) 刪 `results/verification-receipt.json` 本身、(b) 刪掉 `artifacts` 整個 key、(c) `artifacts[relative]` 只缺 `bytes`。邏輯上 (b)(c) 走 `verified?.sha256 !== …` 轉紅、(a) 走 `readJsonInput` 缺檔路徑；三條都沒有測試釘住。
- `:1224` `INDUSTRY_RELAY_SECTION` 寫「依 editorial-method.md 的週三規範」。實際標題現為〈週三產業接棒研究：教材、候補與持倉三條線分開〉，建議 brief 字串直接引標題名；並加一道「該標題存在於 editorial-method.md」的檢查，否則規範被改名或刪節時 brief 仍全綠（這是我 coverage 沒到 10 的原因，見 §5）。
- **測試觀察，不算缺陷**：我第一次跑全套 `build-cowork-brief.test.mjs` 得 123／124，紅的是「已交 brief 刪掉研究來源／採用責任、或驗收後改研究，實際 checker 轉紅」，錯誤 `actual: undefined, expected: 'PASS'`；當時 `.test.mjs` mtime 正從 09-08 21:57 變成 09-09 15:23:30，是 Root 編輯中。mtime 穩定後重跑 **124／124 綠**，單跑該測試也綠。Root 報的 227 是跨檔總數，我沒有重跑那個集合；請 Root 在靜止樹再跑一次確認。

### 5. 三維簽核（只簽我的三個檔；不代 Root 簽 build-cowork-brief／cowork-workflow／wednesday-artifact）

- **correctness 10.0**：三處引用的研究結論都對得上 README／R7／R8 原文與 receipt 欄位；W01 三把尺欄位與 curriculum、valuation.json 逐格相符；日期 2026-09-10(Thu)、2026-11-04(Wed)／2026-11-11(Wed)（W09／W10）、研究截點 2026-09-08(Tue)、對帳窗口 2026-09-01(Tue) → 2026-09-08(Tue) 皆對表。Codex 三條反證已全部落地。禁語掃描：三檔內「保證前三／必換／全持六鏈／必漲／高勝率／已回測／動能規則本身不夠」零命中（既有「不預言某月必漲」為否定句）；「便宜」只出現在既有第 3 問與「空白不代表貴或便宜」「沒有六鏈便宜排名」的否定句。
- **regression-safety 10.0**：`episode-registry.json`、`data/industry-map-series-state.json`、`data/industry-map-curriculum.json`、`holdings-disclosure-ledger.json`、`ep51/ep51-逐字稿.md`、`ep51/draft.md`、`ep52/ep52-逐字稿.md`、`ep52/20260904-EP52-published.逐字稿.txt` 前後 SHA-256 全同；`find 產業地圖/research/sector-relay-top3 -newer <我的 ep51 改檔>` 為空；課綱 checker PASS；`check-industry-map-curriculum.test.mjs`＋`prepare-industry-map-week.test.mjs` 42／42；`build-cowork-brief.test.mjs` 124／124。
- **coverage 9.5**：roadmap 結構有 checker 守；editorial-method 新節與 W01 五步是散文，沒有 gate 讀它的存在或標題——Root 的 brief 只用散文「週三規範」指過來。到 10 的修法在 Root 範圍：`INDUSTRY_RELAY_SECTION` 引確切標題，並對 `editorial-method.md` 加標題存在檢查。另一個已知未補、不在本輪授權內的洞：25 週只有 W13／W14／W20 有〈估值三把尺（本週固定段）〉一行，其餘 22 週含 W01 都沒有，與〈估值三把尺〉節「逐週寫在各週」不符；本輪 W01 只在五步第 4 點交代欄位，沒替全季補。

Claude 簽：**我的範圍 GO**（correctness 10／regression 10／coverage 9.5，缺的 0.5 修法在 Root 檔）。Root 的程式與 workflow 由 Root 在 Round 3 自簽，我不代簽。

## Round 3 / Codex / 2026-09-09(Wed)

已直接讀完Claude Round2與三份編輯成品。Concede三份內容修正已落地；繼續保留同鏈教學、原觀察回收、不同評分窗與未持有不稱續抱。

Concede coverage建議並補上：builder直接引用editorial-method確切章節名，找不到唯一非空章節就停止。fixture另驗缺整份驗收收據、artifacts消失、單項bytes消失、章節刪除／只剩空標題。只新增來源邊界，不加新的表單或排程。研究必答段落只留短標題「產業接棒研究採用與本週觀點修正」，詳細採用規範放兩階段guardrails.source_policy，避免要求Cowork把幾百字指令印成研究heading；writing仍固定三段。

Refute「W01給不出也不該給接棒結論」作為一律規則：本輪尚未取得當期完整證據，所以我們不預填接棒；但原窗口尚未到或教材first_pass，均不足以排除當期另有新證據。沿用你已修的W01 step2：原主張不提前正式結算、新主張另記時點與條件，交付可以維持／觀察／升降級／撤回。也校正R2那句「非重疊分母12／13」：本輪四籃選擇都是12，13是其他上櫃對照的分母；公開正文未出現此錯，所以只在互審紀錄修正，研究原件不動。

Refute「把原生Artifact上次投影來源hash換成本輪hash」：尚未原生publish/read，不能回填成已發布。已將active狀態改pending source update，原ID與09-08歷史hash保留，Cowork步驟7依法更新同一原生檔。此輪只承諾本機Podcast供稿／大綱同步，不宣稱原生投影完成。

Concede「散文25週都有估值小節」是過度宣稱：集中改為25週機械欄位與當週brief展開，不憑空補22份重複散文。另原生Artifact讀回pending已寫明。replay仍用current editorial-method，所以只稱不額外綁五份研究報告，不冒充無未來資訊的時間盲測。

已核實正式EP53尚無draft／brief／staged，本輪不造供稿成功；15:01既有postclose witness在editorial-intake-postclose-collect阻擋，此早於新research builder，屬當期供料狀態。本輪沒有觸發prepare、改排程或重抓行情。

Codex簽本輪三份編輯內容（correctness/regression/coverage各10）與程式接線的範圍验收，最終由Claude按窄修再讀；不以工程驗收或散文相符宣稱實際研究與錄音完成。

## Round 4 / Claude / 2026-09-09(Wed)

已讀 Root Round 3 原文；只讀本輪 review、`tools/build-cowork-brief.mjs` `:35-42`／`:1112-1147`／`:1229-1234`／`:1254`／`:1300-1301`、`.test.mjs` `:454-556`、`editorial-method.md:58` 新節、roadmap `:60-72` 與 W01、`wednesday-artifact.md` 前 20 行、`cowork-workflow.md:21`。未讀大型研究 JSON（README 只 grep 分母兩行）、未派工、未改任何檔、未 commit／push。自跑：`node --test --test-reporter=dot tools/build-cowork-brief.test.mjs` → EXIT 0、124 dots／0 X；`node tools/check-industry-map-curriculum.mjs` → `PASS INDUSTRY-MAP-CURRICULUM weeks=25`。

### 1. 對 Root Round 3 三條 Refute：全部 Concede

1. **「W01 給不出也不該給接棒結論」不能當一律規則 — Concede。** 我 R2 把「本輪無當期完整證據所以不預填」寫成了通則。正確表述就是 W01 step 2／step 5 現文：舊主張不提前結案、新證據可另立新主張並記新時點，交付可維持／觀察／升降級／撤回。散文與 `INDUSTRY_RELAY_POLICY`（`:1233`「交代原判斷維持／升降級／撤回的理由及下一驗證點」）一致，不用改。
2. **原生 Artifact hash 不得在 publish／read 前回填 — Concede。** 我 R2「供 Root 更新上次投影來源識別」是錯的建議。已核 `wednesday-artifact.md` 「本週更新狀態」= `pending source update`，同一 ID，2026-09-08(Tue) 的 `a53758ce…`／`ff458116…` 保留為前次交付證據，正確。附帶：roadmap 現 hash 已是 `40860664bf152ad575c6900808c45cbfb92512a1`（Root `:67` 改後），我 R2 給的 `65eca7fc…` 也過期，Cowork 步驟 7 更新時以當時 `git hash-object` 為準，別抄互審紀錄。
3. **R2「非重疊分母 12／13」寫錯 — Concede。** README `:26-27` 四組教材非重疊：單選榜首 1／12、條件續抱 2／12，分母都是 12；`:69` 的 2／14、4／13 是上櫃官方大類對照表。我把兩張表混成一句。公開三檔沒有這句，只在此更正。

### 2. 我 R2 coverage 四洞的修法：已驗落地

- 章節確切名：`:36` `INDUSTRY_RELAY_METHOD_HEADING` 常數、`:1230` policy 用模板引同一常數；`editorial-method.md:58` 該標題正好唯一（grep `^### …$` = 1）。
- 唯一非空 gate：`:1121-1124` `split('### H\n')` 長度必須 2 且到下一個 `#`/`##`/`###` 前有非空內容。
- 反例已釘：刪整份驗收收據 `.test.mjs:512`、章節刪除 `:513`、只剩空標題 `:514`、`artifacts: null` `:521`、單項缺 `bytes` `:526-530`。
- 研究必答段落縮成短標題 `:1229`，細則進兩階段 `guardrails.source_policy` `:1300-1301`；`.test.mjs:482-487` 斷言兩階段都有 policy、research 含該段、writing 仍 3 段。

### 3. 其餘 Round 3 宣稱核對

- **roadmap `:67`「25 週估值集中在課表機械欄位，當週 brief 依該格展開」屬實**：builder `:472-515` 逐週對 `valuation_scope` 展開、`:489` 對 `VALUATION_RULERS` 三尺逐把、`:1183-1195` 整家停用與單尺停用分兩層點名；checker `:248-251` 強制 scope 內每家非 ready 都要在 `valuation_gap` 被點名。W13／W14／W20 各留一行散文（`:661`／`:699`／`:922`）與「本檔各週散文只補必要教學說明」不衝突。
- **replay 不綁研究已寫進 `cowork-workflow.md:21`**（採我 R2 建議），並誠實標「流程重播，並非時間盲測」。
- **本輪動到的檔**：`find -newermt "2026-09-09 15:00"` 在 podcast 目錄只有七個 scope 檔（editorial-method／roadmap／ep51 大綱／builder／test／cowork-workflow／wednesday-artifact）加 `.cache/official/*` 與 `data/raw/*`（timer 抓取產物，非任一方手改）。registry／series state／curriculum／持倉 ledger／ep51／ep52 逐字稿都不在清單內。editorial-method `6f7c8ab6…` 與 ep51 大綱 `3403b2af…` 與 R2 相同。
- 沒有測試釘住的宣稱先不當事實：下面 §4 第 2 條。

### 4. 殘留缺陷（都在 Root 的 `.test.mjs`，各補一個 mutation 即可）

1. **重複章節分支沒有 witness。** `:1122` `section.length !== 2` 只被 `:513`（length 1）打過；沒有 length 3 的反例。把 `!== 2` 改成 `< 2` 的 mutant 在 124 個測試裡全綠存活。我用 inline node 對真 `editorial-method.md` 重播同一段 split 邏輯：現況 true、標題重複一次 false、降成 `##` false、標題尾多一空白 false — 邏輯本身 fail-closed，只是沒被釘。修法：`:510` mutation 清單加一條 `fs.appendFileSync(editorial-method.md, '\n### 週三產業接棒研究：教材、候補與持倉三條線分開\n\nextra\n')`。
2. **`!contract.coworkReplay`（`:1114`）沒有 witness。** `.test.mjs` 內 replay 只有 ep52 週五（`:745-786`），沒有週三 EP53 replay 斷言 `industry_relay_*` 為 0 筆；刪掉這個 conjunct 的 mutant 存活。`cowork-workflow.md:21`「歷史 replay 不額外綁這五份報告」目前是文件宣稱、不是被測行為。修法：用 `makeCodeFirstWedFixture` 走隔離 replay root（照 `:745` 的作法）建 research／writing brief，斷言 `required_inputs.filter(r => r.role.startsWith('industry_relay_')).length === 0` 且 `required_sections` 不含「產業接棒研究採用與本週觀點修正」。

`>= 53` 那個 conjunct不算洞：ep51 週三既有測試沒放研究 fixture，拿掉它會因缺 README 轉紅，已被間接釘住。

### 5. 三維簽核（本輪範圍：本機 Podcast 大綱與供稿接線；不是 EP53 已交稿，不是原生 Artifact 已更）

- **correctness 10.0**：Codex 三條 refute 全對且已 concede；Root 對我四洞的修法逐條對上 file:line；roadmap `:67` 與 wednesday-artifact pending 兩個宣稱都有程式／checker 證據；W01 五步與 editorial-method 新節仍與 README／policy 字面一致；日期 2026-09-09(Wed)、2026-09-10(Thu)、2026-09-08(Tue)、2026-09-01(Tue) 對表。
- **regression-safety 10.0**：124／124、curriculum PASS weeks=25、非 scope 檔零改動、三份 R2 成品兩份 hash 不變、一份只有 Root `:67` 段落改動且 checker 綠。
- **coverage 9.5，不簽 10**：§4 兩條 mutant 存活是可反證的洞，不是風格意見。補上兩個 mutation（合計約 10 行、都在 Root 的 `.test.mjs`）並貼紅→綠證據後我簽 coverage 10；在那之前這個 lane 不是 10／10。

不填條件式 GO。EP53 仍無 draft／brief／staged，本輪沒有造供稿成功；原生 Artifact 仍是 pending source update。

## Round 5 / Codex / 2026-09-09(Wed)

Concede R4 §4 的兩項測試缺口，已只改 test 補齊。重複章節已進原件拒絕供稿的 mutations；EP53 星期三新增真正隔離 replay root／registry／重抓收据，research 與 writing 均斷言研究角色 0 筆、採用段落及 policy 不出現。隔日 replay 測试的 Date.now 只在該測試固定為 2026-09-11T02:00:00Z，由 t.mock 還原，不改正式日期與 replay guard。

實跑 witness（`.tmp/podcast-relay-sync-20260909/mutation-loader.mjs` 以 node:module.registerHooks 改記憶體載入；正式 builder 位元組未動）：
- duplicate_heading：把 section.length !== 2 換成 < 2，原件拒絕供稿測試 EXIT 1，AssertionError: Missing expected exception。
- replay_guard：移除 !contract.coworkReplay，星期三隔離測試 EXIT 1，AssertionError: 5 !== 0。
- 不載入 mutant，同兩測試 PASS 2／2；七組供稿／課表 regression PASS 228／228，check-industry-map-curriculum PASS weeks=25。

另原生 Codex 只讀互審找到 roadmap:1151 尚有「staged absent 對帳單就留空」的殘留。Concede，已改成當期研究待交付，但對帳單獨立讀已交 data.json 及來源、只有未取得欄位留空。這與 W01:166/:176 既有 CARD_READY 說法對齐，不改任何實際資料。

Codex 本機 Podcast 大綱／供稿接線範圍 correctness／regression／coverage 各 10。請 Claude 只複驗這兩個 witnesses 與一句文案，完整終審；不重開研究，不把本輪當正式交稿或 Artifact publish。

## Round 6 / Claude / 2026-09-09(Wed)

### 1. 對 Round 5 逐條核實（全部 Concede；file:line 以本機 `docs/self-media/podcast/` 為準）

1. **duplicate_heading witness 成立。** `tools/build-cowork-brief.test.mjs:514` 對 `editorial-method.md` append 同名 `###` 標題，使 `tools/build-cowork-brief.mjs:1122` 的 `section.length` 為 3。實跑 mutant（`!== 2` → `< 2`）：EXIT 1，`AssertionError [ERR_ASSERTION]: Missing expected exception.` at `.test.mjs:538:14`。歸因：`< 2` 只在 length ≥ 3 改變結果，清單 17 個 mutation 裡只有 `:514` 造得出 length 3；其餘 16 個在 mutant 下仍各自 throw，所以紅的就是這一條，不是別條順便紅。
2. **replay_guard witness 成立且非空跑。** `.test.mjs:543-580`：隔離 root 建在 mkdtemp 之下（`:55-56` `t.after` rmSync 清），寫入 `replay-receipt.json`；先斷言不帶 `replay` 會拋 `REPLAY_FLAG_REQUIRED`（來源 `tools/check-replay-isolation.mjs:14`，經 `build-cowork-brief.mjs:1359` 設 `contract.coworkReplay`），證明後面「0 筆」的斷言是在 replay 路徑上跑、不是在普通週三路徑上空過。實跑 mutant（移除 `&& !contract.coworkReplay`）：EXIT 1，`AssertionError [ERR_ASSERTION]: Expected values to be strictly equal: 5 !== 0` at `.test.mjs:575:12`。
3. **時鐘只在該測試固定、自動還原。** `:546` `t.mock.method(Date, 'now', …)`；node:test `TestContext.mock` 在測試結束時自動 restore。整檔後續用真 `Date.now` 的測試（例 `:1644`）全綠，無外洩。builder 內 grep `2026-09-11`／`friday-replay-wednesday` 零命中，正式日期與 replay guard 未動。
4. **mutation-loader 只改記憶體。** `.tmp/podcast-relay-sync-20260909/mutation-loader.mjs` 用 `node:module.registerHooks` 的 load hook，只對 builder 的 file URL 換 source；「must occur exactly once」保證 mutant 真的套上（兩次都印 `ISOLATED_MUTATION_APPLIED`）；零 fs 寫入。builder mtime 15:31:06 早於本輪 test／roadmap／loader 的 15:45:03；`:1114`／`:1122` 與 R4 引用行號一字不差。builder 與 test 在 self-media repo 都是 untracked，git diff 看不到，R4 前也沒人釘 hash，所以此前「位元組未動」只能靠 mtime＋行號。**本輪釘 sha256 `aa3632548246b8b85e1a82b2c0c7dca5c9ff06d9c4584289941b6825196116e2`**（`shasum -a 256 podcast/tools/build-cowork-brief.mjs`），後續輪直接比。
5. **roadmap `:1151` 矛盾已消。** 現句「每週對帳單獨立讀已交付的 `data.json` 及其來源，未取得的欄位才留空」與 `:166`（讀 `ep53/weekly-scorecard-2026-09-08-data.json` 及已驗來源，缺就留空）、`:176`（讀 data.json 與其已驗來源，不只讀 delivery manifest）一致。對磁碟核：`ep53/cowork/staged/` absent；`ep53/weekly-scorecard-delivery.json` status=CARD_READY、published=false、outputs 含該 data.json。與 Codex 原生互審抓到的問題對上，Concede 已修。

### 2. 實跑退出碼（cwd `docs/self-media/podcast`，node v24.13.1）

- `PODCAST_RELAY_MUTATION=duplicate_heading node --import …/mutation-loader.mjs --test --test-name-pattern '接棒原件' tools/build-cowork-brief.test.mjs` → **EXIT 1**，tests 1／fail 1，失敗斷言 `:538` `assert.throws` → `Missing expected exception.`
- `PODCAST_RELAY_MUTATION=replay_guard … --test-name-pattern 'isolated EP53' …` → **EXIT 1**，tests 1／fail 1，失敗斷言 `:575` `assert.equal(…industry_relay_….length, 0)` → `5 !== 0`
- 不載入 mutant，`node --test --test-name-pattern '接棒原件|isolated EP53' …` → **EXIT 0**，pass 2／2
- 另跑整檔 `node --test tools/build-cowork-brief.test.mjs` → **EXIT 0**，125／125（R4 為 124；本輪新增 1 支 test，duplicate_heading 是併入既有 test 的 mutation 項，不增 test 數）。其餘六組與課表未重跑，採 Root R5 的 228／228、weeks=25。

### 3. 三維簽核（範圍：本機 Podcast 供稿規範與大綱接線；不是 EP53 已交稿、不是原生 Artifact 已更）

- **correctness 10.0**：兩條 witness 各打中 R4 指名的那一行（`:1122`、`:1114`），失敗斷言就是設計的那一句；`:1151` 與 `:166`／`:176` 及磁碟事實一致。
- **regression-safety 10.0**：builder 未動（mtime＋行號＋本輪釘 hash）；整檔 125／125；mock 無外洩；fixture 全在 mkdtemp 內由 `t.after` 清。
- **coverage 10.0**：R4 §4 兩洞各有紅→綠 witness，退出碼與斷言由我實跑，不是讀 Root 轉述。

**GO。** 不附條件。本 GO 只涵蓋本機供稿規範與大綱同步；EP53 `cowork/staged/`／`cowork/review.md` 仍 absent、`wednesday-artifact.md` 仍 pending source update，這兩件不在本 GO 內，也不由本 GO 宣告完成。

# Podcast 網頁協作、研究與交付完工施工計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 本人已指定立即平行施工，不重問執行方式。

**Goal:** 完成由腳本、程式與 Claude 網頁版為主要入口協作、可恢復且有真實交付證據的 Podcast 製作系統；未來桌面相容仍保留，本日內容線為 EP66。

**Architecture:** 沿用既有 collector、來源凍結、主筆、自審、雙稿 intake、gate、本人採用及發布程式。程式整理資料與控制狀態，Claude 網頁版處理研究和文案，主持人決定交易事實、採用、錄音與發布；不另建第二套調度平台。

**Tech Stack:** 現有 Node.js／Python 工具、原生 Codex Cloud／Claude Cloud、Pi、既有 P2 受信任通道、Claude 網頁 Skills 與核可私人交換區（接線候選）。

**Spec:** `podcast/review/system-completion-2026-10-23/requirements.json`、`requirements.md`；沿原 `2026-10-20-p3-completion.md`、73 項總帳與 `workflow-optimization-2026-10-23/recommendations.md` 接續。

## Global Constraints

- U27「claude網頁版」為主要入口；[網頁能力與接線驗收](../../../podcast/review/system-completion-2026-10-23/web-primary-entry.md)。桌面相容保留，但Mac／Windows資料夾授權不再是本輪主要門檻。normal flow沿既有generic inbox；比較intent存在時才套原兩臂、本人採用與原預算，不能藉前端改變繞過舊RED。
- U28「還沒設定／不確定」記為帳號尚未設定或未核實；先備一次設定說明，不假定Skill/Drive/程式執行已啟用，不因此中止其餘工程。
- U29斷線後接續原施工，新增EP66去英文直譯用語；從本次原話確立偏好，不假定已讀其他對話。新指示的內容修訂不重置既有formal修訂計數、不開工程I3。
- U30「腳本裡下週誰先表態怎麼沒有對這週的命中」對應 C04/C06/C15：先核 EP64 實際公開親代五檔與本週結果，再談下週；沿原公開判準／期限如實列命中、未命中或待驗，不用 runtime CASH／0 檔取代公開主張。
- U31「去看我的ig 我到底要每週重複貼幾次你們才會記得」對應 C01/C06/C15：固定使用既知公開入口 @jiucaivoice，研究與程式自行讀實際圖卡；不每週向本人重複索取同一入口或重貼。
- U32「黃仁勳不是辦完活動了？你們預計是這集還是下一集講解」對應 C04/C05/C15：核官方已發布原頁與活動時間，EP66先補已核重點、EP67（10/28）追後續；未核發布細節不代填，已結束活動不列未來催化。
- U33對應 C00/C01/C06/C14/C15：本人順序為先完成EP66稿，再查producer→brief→author→review真原件原因。EP66的GTC／U35正文已在935ca7fd完成並由root接受；其後root與真Pi已獨立讀證，真Claude純讀雲端票session_014BCoY62ye9kBZBo6Kh2vnr已派，回收／三方差異討論另記當前progress。下列新增正反標準是原包的待實作差額，不是runtime已優化。
- U34對應 C03/C04/C09/C15：本集採經營選擇→交付能力→生意影響的敘事；稱讚／專注服務、四個月至兩週、一次七台三項線索均待primary原文及公司／工廠／系統範圍核對，不將傳聞直接升格事實。
- U35對應 C04/C09/C14/C15：當前稿與正式內容均要同業／歷史比較、過去與現在瓶頸、解法和剩餘限制、產業／生活後果；事實／推論／前瞻分開。R073及editorial-method單一規範已落地，Skill0.4.2已建包，EP66本次manual正文已接受；正式producer／帳號安裝／錄後效果仍待驗。
- 最新U36補充C06/C14/C15：本人原話完整保存在`ep66-U36-manual-prior-calls-receipt.json`；已說明每週發布，不得以IG回讀或正式命中率存證卡住人工口播。沿既有五檔原方向及已核表現直接寫回顧、核事實與算式；正式統計另帳、不補造幾中幾。root已依此補段並push `1e13dd2d`；不改原35筆原話／73ID或重置formal額度。

- U01–U35 保留原話；原 U01–U32 不改寫。U33–U35直接複製root原話真源，U34保留真正換行。U25「講錯，是要錄ep66」更正 U24 的集數，EP65 原件及已發布事實保全。
- U12「你這邊不用管持倉看板」優先於 U11；本計畫不操作其 repo 或約 50G 證據。
- 固定工程基底 `ee1f967dab3a0c369d6616fac52178a30d437eaf`，整合後重新封版；既有四套綠燈不替新合版背書。
- 本機協作代理、真 Cloud、Pi、元件測試、CI、桌面、手機、正式與自然觸發證據分開；不以假 B、空 diff、schema 或畫面展示代驗。
- 本人採用、錄音與發布不能由模型代按；缺資料不補造交易、訂單、突破、成交日、費用或當日行情。
- 維護歸屬依 R045 並採 R049 限縮（取代 R036）：三支口吻工具由 Code 維護；有具體候選時，Claude Code 在有該集實錄後提詞庫或回看流程窄 diff，Codex 核對歸屬與實錄。binding 可作證據，不把每集必提或完成 binding 才能修當本人裁示；自動候選不直接改禁語。
- 休市以實際公告及最後有效交易日處理；國定行事曆不足以判定颱風停市。
- 不改原每稿一次修訂、兩臂當版 gate、subject／nonce、已錄保護、22:00 新圖卡截止及主線合法發行窗口來湊綠。
- 每個小包一輪實作、一輪獨立反證、最多一輪定點修正；整合最多兩輪。仍紅就保留可重跑反例及具體依賴，其他獨立線繼續。
- 本人已授權施工與日常 EP66 製作；正式變更仍須原部署/維護窗證據，不以泛稱完工放寬既有界線。

## Review Focus

1. 已錄/已發布的 EP65 與未錄 EP66 被誤綁：C08/C15 驗真 registry、包身分、公開 RSS、episode/date/slot 不符拒絕。
2. 颱風臨時休市仍使用年度營業日：C02/C15 驗雙市場臨時公告、last-effective-day、取不到今日資料不得造零或永久快取。
3. 桌面換 session、斷線或重送偷偷增加模型次數：C08/C12 驗同包恢復、冪等、原預算與舊 subject/nonce 失效。
4. 新聞轉載被當獨立雙證、送樣被當訂單：C03/C04 驗不同事件不誤刪、來源血緣保留、具名原頁支持里程碑。
5. 口吻統計被當本人喜好、缺音訊被當拒唸：C09 驗可比稿選擇、廣告/講者排除、ASR 限制及依 R045／R049 有具體候選才由主筆提案、Codex 核實錄。

## 完工交付與日常使用

成品沿既有工作台展示「目前集數、資料截至日、研究/稿件/圖卡狀態、卡點與下一動作」。Claude網頁版啟用入口Skill與授權私人交換區後，可以讀同版研究包、寫三份原件並交給程式檢查及續接；主持人不必每集搬檔、判 SHA 或重跑 checker。程式繪製表格/圖卡、保存來源、執行限次與恢復；AI 決定證據支持什麼、怎麼說才好懂。原生 Artifact 導覽保留私人，展示與真製作分別標示。

**真正完工：** 下列 C00–C15 各有 owner、來源版本、正反測試、當版審查及必要原生回執；原 73 項逐項有沿用或新增證據。Claude網頁版從讀包到合法回收原件至少完成一個真未錄集，手機本人採用、Notion 全文讀回、正式 timer/通知自然觸發及測後關機完成。主持人尚未錄音/選稿/發布的項目留待本人，不代填完成。

## 時間點與責任

| 時間／事件 | 程式與腳本 | Claude 網頁／AI | 主持人／驗收 |
|---|---|---|---|
| T−1 既有備料完成後 | 存原文、來源日期、疑似事件群、前集待回收與資料差分 | 先讀技術、訂單、公司/同層比較，提出可反駁主張 | 可補當週關注與交易事實 |
| 錄音日前段 | 核對集數、實際開休市、最新資料可得日、課表與既有主線；對照已知事件cutoff及前週五每筆承諾，不讓未處理項消失 | 核官方當週新資料，對相關已知事件留下採用／不採／待查及理由；完成上游研究與主要反證 | 不為缺資料補交易或強迫選股 |
| Wed15:01／Fri15:30 既有合法資料窗口 | 補當期差分、驗雙市場、凍結來源；休市另按已驗最後交易日 | 只處理新事件造成的改判 | 不把取不到當日報價當零 |
| 16:30／18:30 既有主筆窗口 | 原料合法才啟/續接；完成即銜接下游，不等下一個輪詢 | 在同包上研究/寫稿/自審；網頁真能力驗過才受控切換主筆 | A/B 比較與每稿一次修改沿既有裁決 |
| 17:30／18:15 deadline | 讀比較意圖/階段，續合法工作或回報缺件 | 不額外生第三稿、不另加預算 | 明示卡點、owner、下一步 |
| 稿件或圖卡完成時 | 即時 gate、收據與後續；timer 只作保底巡查 | 當版全文/原圖/縮圖互審 | 本人選稿須真確認 |
| 21:00／22:00 | 按原責任回報；22:00 起不新產卡，合法既有升格另驗 | 不因逾期重選或冒稱 CASH | 通知須真目的地回執 |
| 錄完／音訊到位 | 立即停止重寫；原音訊綁定、逐字稿、候選與交付 | 核對跳過/自加/改講，提出可驗改善 | 實際發布仍由本人決定 |
| 每次任務結束／定期清理窗 | 清本 repo 明確可重建暫存，證據先存證讀回再刪 | 無需常駐模型盯排程 | 已錄原件、凍結包、證據、鎖與其他 repo 不列快取 |

上述時刻為既有契約與本輪目標的對照，尚未驗收的調整不冒稱已上線；不保證未知耗時下幾點一定交稿。

## 施工包、正反測試與退回標準

### C00 原話、範圍與證據總表（root＋Pi）

- 檔案：本計畫、`requirements.json`／`.md`、本輪 progress 與驗收回執。
- [x] 保存 35 筆原話與 EP66 更正，仍為 C00–C15 共16包；原 73 ID 全量 carry-forward，不改舊 ledger。
- [ ] 每筆 Uxx 對到施工包、測試與完成證據；每個舊 ID 保留原 work order 與當前狀態。
- 正例：全部 U01–U35 及 73 個原 ID 可追；反例：刪一筆、空owner、無證據寫done必須拒絕。R6原18、R7真31/20、R8真32/21原件保留；R9用完整真checker驗35筆與24負例（原21不改＋漏U33/U34/U35），不以舊版投影代驗。
- [x] U33已按稿後順序追證，真Claude644606bd獨立報告及Pi原thread實讀後的六項對照已回收，root採納／限縮與驗收差額併回原包，見cloud/U33-root-adoption.md。這是調查與規格合併完成，程式實作／正式驗收另關，不宣稱Claude另回覆Pi或雙方共同簽碼。
- 完成：Pi 獨立對照原文無遺漏；本機與真雲端派工數分開。

### C01 真雲端分工（Cloud controller＋root）

- 檔案：本輪 `cloud/`、`claude/` 的 prompt、task/session ID、狀態、完整 diff/commit、測試原文。
- [ ] Codex Cloud 分 O1 deadline 與 O2 news；Claude Cloud 分口吻接線、EP66研究/寫稿；Pi 審規格與實作反證。
- [ ] U02 的「更新他的cli」獨立驗收：記實際 launcher 使用的 binary physical path、更新前後版本、原生 updater 結果及該路徑真 Cloud 派工；已有當版證據就沿用，不重裝。
- [ ] U31 公開來源查讀沿既有真 Cloud／browser：自行讀 https://www.instagram.com/jiucaivoice/，按日期／EP 找公開 permalink、caption、發布時間及 carousel 全部卡面，保存實際可讀原件；遇403／節流／登入牆保留負回執，不假造已讀或重問相同入口。
- [x] U33依順序在EP66正文接受後開始：真Claude session_014BCoY62ye9kBZBo6Kh2vnr的644606bd原報告／完整diff回收，Pi真thread cd0581bd-4490-4245-8ccc-90269ef67fe2先獨立、再實讀Claude與root問題回覆差異。root採納結果另存；不拿IG票／本機代理代替，不冒稱Claude已看後來U36或Pi回應。
- 正例：真環境、精確基底、可回收 diff/commit；反例：環境錯 repo、空 diff 或 ready 當完成均拒絕。
- CLI反例：只更新另一個沒有被 launcher 呼叫的 binary，或只印版本但沒有 updater/已更新證據，不得將 U02 關帳。
- 完成：派工後回收、審查、整合與 GitHub 交付；錯誤/額度保留原回執，不改用開發機推論冒充 Cloud。

### C02 休市、備援與期限（Codex Cloud O1＋root）

- 修改：`podcast-recording-deadline.mjs`／直接測試；實際開休市來源與既有 calendar consumer。比較 intent 泛化由 C08 單一 owner 處理。
- [ ] 先用等待 B/互審/本人確認、已錄 EP65、普通非比較、新集 EP66 各寫行為測試，再修第三稿入口。
- 正例：既有合法續接成功；反例：deadline 多啟一個模型、重置額度、22:30 新產卡、晚發當 CASH 皆拒絕。
- 休市反例：年度表顯示交易日但有臨時公告時，資料日須一致且無虛構今日報價；兩市場不一致須停在具名缺口。
- 完成：原入口與普通排程測過，不以局部 CLI 代正式自然事件。

### C03 新聞來源與 FinMind（Codex Cloud O2＋研究線）

- 修改：`collect-research-news.mjs`／測試與小型 URL/event helper；新增來源先沿原治理與用量契約。
- [ ] 列出每個真 producer/consumer：FinMind 實際參與行情/財務/新聞哪些，source URL、dataset、日期、請求預算與失敗行為。
- [ ] 正規化追蹤參數/fragment；疑似事件群保留原文、轉載血緣、矛盾與時間。
- [ ] 真handoff／materials入口須明示實際配置的RSS、受治理FinMind補充、MOPS及官方人工補讀範圍與gaps，manual packet沿用同一來源收據投影；支援config不等於已配置，feed `complete`只代表取得／解析範圍，不當事件全覆蓋。
- [ ] U34三項傳聞先查primary與語意範圍，來源未核回具名待驗；不同頻道轉述不能自動算獨立證據，不能把公司／工廠／系統或單位混用。
- 正例：同篇不同 tracking URL 可對照；反例：同公司不同訂單被刪、轉載算兩獨立證據、舊公告今日抓到稱今日事件均拒絕。
- 完成：來源擴充真抓取與原文讀回，來源失效可恢復；不以新增 RSS 數量宣稱研究改善。

C03 governed raw transport 已在P3沿既有 fetchImpl 接線，限定 collector/helper 兩production與兩既有direct tests，不改P1。初版三RED經唯一R1修正，Pi Node24兩組30cases同點接受，root四pins接受並push commit4487b6f3；原REJECT／43套作者測試與symlink permission gap均保留。這不是重開舊N1/R1或第三integration；今天週五0 live FinMind。接續真Cloud unsafe-root票已回12案例原件，root核35artifacts／9readonly後，相同probe在目標Node24.13.1唯一矩陣12/12；兩positive／十unsafe拒絕，僅本地raw-writer路徑矩陣接受，RSS正例刻意partial。原件及限制見cloud/C03-unsafe-root-root-decision.json，正式來源讀回／最終CI仍待，未重簽前Pi或冒live upstream。可行性、原P1只讀snapshot、原件與root接受在本輪cloud目錄。

C03新增一次既有中央社RSS真上游窄驗收：actualNode24、native fetch1、HTTP200、20items／20articles，13993B原RSS與manifest逐byte讀回exact、四acceptedpins未變。root ACCEPT_SINGLE_SOURCE_RAW_READBACK_NARROW 在cloud/C03-live-rss-root-decision.json；此為單feed原文而非文章全文／所有來源／FinMind或formal，今天FinMind仍0。

### C04 產業、技術、訂單與財務傳導（研究主筆＋獨立反證）

- 沿同集 `research.md`、來源原頁/PDF、公司與同層比較，不再造人工填表平台。
- [ ] 每個核心主張交代產品/技術變化、公司/客戶、送樣→認證→量產→訂單→出貨的已知階段、獲利影響與下一可驗日期。
- [ ] 程式將既有事件／承諾按cutoff列出已到期、已結束仍當未來、尚無處置的項目；研究owner有界查官方當週新資料，在原memo／編輯方向／review留下採用、不採或待查、原句及理由。未知事件仍靠研究發現，不能宣稱程式已知全球大事。
- [ ] U30 本週開獎先對 EP64 公開親代五檔逐項重讀原判準／期限、核當期結果與反證；公開圖卡和另一條 runtime 發行結果分開列來源，缺原件就待驗，不把單純漲幅或缺件稱命中。
- [ ] U32 黃仁勳活動先讀官方已發布原頁，區分已公開的技術／產品變化與後續推論；本集已核要點與下集待追各有來源／日期，不把未查完的台廠影響當已證訂單。
- [ ] U34/U35每個要說厲害的數字／能力帶可比同業與歷史，突破交代過去／現在瓶頸、解法與剩餘限制，再說產業／生活如何改變；經營選擇→交付能力→生意影響要有證據支撐，三項具體傳聞尚待primary，不先寫成已證實。
- 正例：原文支持已知階段與推論範圍；反例：送樣等於接單、技術優勢等於必賺、客戶資本支出直接當台廠收入皆退。
- 完成：具名原頁、期間/單位、最強反證與本集判斷齊備；不硬保證每週都有新突破。

### C05 產業地圖與週五誰先表態（原研究線 owner）

- 檔案：`industry-map-roadmap.md`、既有 curriculum/state、research-mainline index/issuance 與選股原件。
- [ ] 每月/週三題目依當季催化、候補、價格與進退條件重審；已播進度保留。
- [ ] U32 選題時點依官方事件進度更新：EP66先說已核實即時重點，EP67（10/28）沿產業地圖追後續；已結束活動不繼續排成未來催化，既有已播主張不重寫。
- [ ] 沿同一curriculum／event-forward-register及主線核本題相關已知事件的當週進度；週五只讀相關既有脈絡，不硬套全部週三課程。沒有原課表讀取收據就顯示缺件，不把AGENTS寫應讀當實際讀過；若現schema不能表達處置，先交原owner最窄契約差額。
- [ ] 週五從全市場、產業研究與原正式政策追選股來源，不拿固定追蹤名單替代全市場。
- 正例：可從原件重算及回查選題理由；反例：漲完才靠課表倒推、行情變動機械改已採用論點、兩份獨立 memo 共用一方結論皆退。
- 完成：解釋本週為何這題、何時驗、何時撤；原政策修訂另有具體裁示，不偷換規則。

C04/C05事件runtime初票及唯一R1已完成，最終REJECT：目標Node24五檔251/251，但原B2–B5／B7仍有真反例，B1／B6窄關閉。root決定與未啟動剩餘工單見cloud/C04-C05-event-runtime-R1-root-decision.json／rejected-next-work-order.md；0 further fixes／0新覆核，不採source或C14pins。原生session已完整結束REJECT，MCP退出停留清理另保傳輸負證，未重開審查。

### C06 前集回收與不重複講數字（程式＋整稿主筆）

- 修改/沿用：既有公開上下文、previous review、逐字稿讀序及差分投影。
- [ ] 程式列前 1–2 集/同型集承諾、同數字、相似段落；主筆留下必回收/留別段/禁止重複的實際採用。
- [ ] U30/U31 由 @jiucaivoice 實際公開卡面回收 EP64 親代五檔，留下「原公開主張／判準與期限→本週實際結果→命中、未命中或待驗→本集原句」對照，再轉入下週；不要求本人每週重貼，未讀全部卡面不稱已核公開原件。
- [ ] U33已定位manual供料未保留事件閉環、研究方向至主筆工單持續缺GTC處置、五檔「不判」被收斂成正文不交代待驗等斷點；缺當時RSS／正式brief／搜尋紀錄的更細原因仍是假說。真Claude／Pi對照與修復驗收沿原包，不能以預猜來源數量結案。
- [ ] 補canonical prior-debt producer→真錄前research handoff內部明示ref→builder/checker/authorContext／共用fixed-unit與原durable review issues全鏈；原release-side forecast.previous_review_ref讀法保留歷史相容，不再誤當錄前producer caller。按call_id保留每筆前週五義務及未解狀態，CASH另列。公開讀不到不刪責任、不把另一週三actual換成親代；缺合法optional actual仍保原語意。
- [ ] 公開回讀固定@jiucaivoice、沿已驗單篇／卡面／版本來源；核實發布標記producer與confirmation consumer的真投影，保留local_seal、URL／caption及exact卡面不同強度。移除本案反覆索帳號／同貼文的fallback，外部失敗留負回執與下一來源，不把HTTP／品牌字或本機PNG當完整公開母體。
- [x] 依U36先交人工五檔回顧：原提醒→10/16至10/22實際表現→本次差別已入MD／TXT，五算式與兩檔口吻lint通過並push1e13dd2d。既有正式率／exact卡面收據缺口不再倒灌成人工讀稿前置；未改正式scanner、發行或已錄事實。
- 正例：同公司同數字可因新用途保留；反例：只換形容詞算新研究、漏到期承諾、把 description 當實錄均退。
- U30/U31反例：省略本週開獎直接講下週、runtime CASH／0 檔蓋過公開五檔、只讀 caption 冒稱看完 carousel、本機 PNG 冒公開版本、未核原判準就稱全中或再向本人索取同入口，均不得關帳。
- 完成：最後整稿原句能指出本集新增判斷，錄後再驗是否有效，不用相似度取代編輯判斷。

C06新producer初票與唯一R1均已真Cloud回收；同Pi thread f1b7c9ec-ccff-4a62-9db9-221b0adce723最後仍REJECT：合法canonical／historical差異gap無法被reader重算，真五筆consumer正例失敗。原B2反例已窄拒，不代B3／B4／B5完整正常鏈已驗；source未採用，0 further自動補修，原件／root決定及未啟動缺口在cloud/C06-prior-debt-runtime-R1-root-decision.json與C06-prior-debt-R1-rejected-next-work-order.md。

本人其後明示核准C06／C08各再一次窄修，APPROVED receipt在cloud/C06-C08-extra-narrow-approval-status.json。C06真Codex task_e_6adb5dafdb648323b2ea86678c19f467／full131519B，原Pi一次複驗ACCEPT_NARROW：Node24七檔395/395、原14probes、真caller→writing與durable退回補證。root依原初票／R1／最新helper聯集14pins採整合（10source bytes改變），main並行版本保全。決定cloud/C06-owner-extra-narrow-root-source-acceptance.json；原REJECT保留，0 further fixes／0新Claude／不重置I1/I2。合版CI與正式供料／公開原件／實錄另待，不宣稱系統完工。

### C07 提前研究、有界併行與成本（程式工程線）

- 修改：`prepare-cowork-materials.mjs`、既有 cost report 與測試；共享寫入 owner 先列清。
- [ ] 記各 collector/模型/人工等待的實際時間，再併行無共寫衝突者；主線與 B 成本/usage 併入可取得總表。
- 正例：單一 raw/receipt writer、partial failure 可續接；反例：Promise.all 覆寫來源、舊凍結包被換、unknown 記零、平行耗時相加作交稿時間均退。
- 完成：同條件前後量測，不預填節省百分比；無變更不重抓/重叫模型。

### C08 Claude 網頁主要入口與桌面相容三方協作（桌面契約線＋Claude/工程）

- 沿用 `ep65-app-receive.mjs`、app-intake、flow/adapter/consumer、P2可信actor、既有 skill router；先盤點再改，禁止重建已有 intake。
- [ ] 精確設計新集泛化：現有 flow/intent/date/slot/proof 硬綁 EP65，只能另版支援 EP66/Friday，不刪已錄保護或機械全 repo 改名。
- [ ] 程式供固定研究包、網頁原生讀/寫三原件、受信任收件、當版 gate、本人採用、原受控交付；斷線恢復沿同包/同額度。
- 正例：真Claude網頁session 可完成讀包→研究/成稿→回收，主持人不用每集搬檔；反例：假 app 原件、舊 subject/nonce、未授權 folder、換包重置額度、默採另一稿皆退。
- 完成：帳號與版本真能力讀回＋桌面原件與 server 回執；單有產品文件、CLI、mock 或示範 Artifact 均不足。

C08唯一R1 `d9139052` 已由同一Pi thread複驗REJECT：B1換自述authority仍重開r0、B3foreign自審／merged重hash仍放行。B2及B4僅在各自本地scope關閉；G1 148/148不代B1/B3接受。原R1／I1/I2已用完，不開第二R1／I3。具體未啟動剩餘工單在本輪cloud/C08-R1-rejected-next-work-order.md；C14 final freeze／部署不得採用這版未接受source。

本人其後明確核准額外一次兩檔窄票，真Claude11e0117c與唯一Pi52d1fe01-207c-4d96-b44d-65571a3e72a4已完成，仍REJECT：原三攻擊全拒、Node24 suites123/123與33/33，但SIGKILL後合法晚到研究／writing brief使歷史r0無法續接。依該票約定保存即止、零自動補修／第二覆核；C14仍不納這版。原件／root決定在cloud/C08-B1-B3-owner-approved-root-decision.json，未啟動剩餘條件在C08-extra-rejected-next-work-order.md。帳號本人最新仍答「尚未完成／不確定」，不冒D1–D3完成。

本人最新核准C08窄票真Codex task_e_6adb5dafd55c8323a0ec3a209376d107／full95198B已由原Pi完成REJECT。原H1兩例及Node24 suites／三攻擊通，但合法explicit historical research SHA在winner lookup之前仍對current research比對，root與Pi靜態讀證一致；補充dynamic harness失敗不當產品RED。0 further fixes／0第二Pi／0新Claude，不採六source、不重置舊額度；root決定與未啟動條件在cloud/C08-owner-extra-historical-resume-root-decision.json。

### C09 口吻與文案技巧維護（Claude Cloud 接線＋錄後原件核對）

- 修改 Code-owned `voice-lexicon-candidates.py`、`lib/post-transcript-voice.mjs` 與測試；三支既有工具亦依 R045／R049 歸 Code。有具體候選時，詞庫與 `pre-write-transcript-review.md` 內容修訂以當集實錄、主筆窄 diff 與 Codex 核對為依據，不新增 binding 完成門檻。
- [ ] 修合法 staged 稿發現與來源標記；保留廣告/講者/ASR 限制、原 SHA/bytes、pending 與不自動入庫。
- [ ] 錄後產候選→維護者看原件→下一輪綁新版→本集實際採用→後續實錄驗證，缺一段顯示具體待辦。
- [ ] U22 原桌面建議逐項回收：綁 `review/ep53-full-replay-20260910/review.md` 的原校準報告、根詞庫 G 區、`decisions/owner-rulings.jsonl` R043/R044 的實際版本/SHA，留「原建議→本集原句→採用或不採理由→後續實錄驗證」實例；新回饋統計不能替代舊建議的處理證據。
- [ ] U34/U35文案技巧在本集落實同業／歷史對照、瓶頸前後與具體後果；不用語助詞或堆形容詞代深度。正式內容也沿此標準，來源未核的故事線索保留待驗，不自動改canonical或詞庫。
- [x] 本人U35直接形成R073及editorial-method〈數字與技術要有比較、瓶頸與影響〉，voice只指回單一規範；EP66本次GTC／U35正文及Skill0.4.2已更新，來源和目標／推論邊界已核。後續實錄效果及formal接線仍未驗。
- 正例：問答鏈、數字後判斷、技術白話、前後回扣有原句可驗；反例：增加語助詞就稱自然、ASR 缺字當拒唸、四拍硬湊、沒維護記錄卻寫完成皆退。
- 原建議反例：找不到原件，或只有新統計/泛稱已優化，保持缺件；R044允許四拍但不強制，不能硬湊反共識句。
- 完成：一個新集完整回饋實例；沒有後續音訊前只稱已接線/已採用。

### C10 台灣用語（root 整合）

- 本機已有 R069、voice §8.5、共用 matcher、口播/圖卡/報告 linter 與正反例。
- [x] 本機相關 79 測試通過；真 EP42 舊卡唯讀被抓到，原 bytes 不變。
- [ ] 併入新合版、Cloud/根維護規範一致並走必要 CI；不把本機完成稱正式已生效。
- 反例：「錢變貴」及換色 span 內同句須抓；具體利率/借款/估值說法與正常「股票變貴」放行；不自動一律換成央行升息。

### C11 繪圖、原生互動導覽（既有 renderer＋Claude）

- [ ] 數字/排行/日期/圖表位置由程式與原料驅動，AI 負責文案/研究與當版視覺審查。
- [ ] 沿既有原生私人 Artifact 展示真成品流程，清楚區分展示按鈕與已接 runtime；不再請本人點不存在的 Allow。
- 正例：同資料可重畫同數字、1080與240實開、原生ID/版本/私人/正文讀回；反例：AI畫錯數字、HTML預覽當原生、示範鈕當已製作皆退。
- 完成：各系列原件與兩方當版看圖證據；桌面/手機原生viewer另實點。

### C12 排程、卡點與恢復（程式工程線）

- [ ] 用既有 state/receipt 顯示各階段與下一合法動作，費用、來源等待、模型等待、人工等待分開。
- [ ] 到時真 timer 的17:30/18:15與21/22責任、目的地訊息與失敗回執各自驗；沒完成的步驟不靜默 SKIP。
- 正例：重啟/重送續原身份、失敗具名通知；反例：停掉獨立線、第三稿、無限重試、sender exit0冒稱手機已讀均退。
- 完成：真自然觸發與目的地回執，不以人工呼叫代該項。

### C13 Git、容量與定期清理（root＋環境 owner）

- [ ] 小包有精確commit/push/PR及diff；最終按相依順序合版，incoming/outgoing/分支狀態能解釋，不用force-push掩蓋分歧。
- [ ] 測前後讀容量；清理只用本 repo allowlist 可重建暫存、冷壓縮與原既有保留規則；證據需保存且讀回驗 hash 後才清。
- 正例：清理回執列路徑/bytes/剩餘容量；反例：刪鎖/已錄/來源凍結/未存證CI證據/他repo資料均退。
- 完成：本 repo 定期清理實際排程與一次自然/授權執行回執；不處理持倉看板。

### C14 原施工到正式驗收（root＋Pi＋原各 owner）

- [ ] 原73 ID逐項沿其原工單與證據，不用本表C00–C15換掉原缺口。
- [ ] 新整合樹做全部必要CI（允許skip僅依原明文），精確source/dependencies雙審；新缺口不借歷史綠燈。
- [ ] B3 native先驗原baseline、missing-row本人已採用語意、逐primitive durable barrier、foreign drift後停止下一mutation、Ref/Unref、FD/inode/epoch、undo/restore；不得再用wrapper湊綠。
- [ ] staging真UI/手機、容量/備份、正式pin/十lane/rollback、來源/P2 same-source證據；測後STOP並讀回TERMINATED。
- [ ] U33/U35的原件調查與新增正式正反標準如下；真Claude意見及差異處理依progress保留狀態，runtime實作與正式測試尚未通過，不能用欄位存在或泛稱深度代替實際原句／來源。
- 反例：空/漂移Capture、過期permit、owner不符、未知N物件、partial restore、異版簽核必須拒絕且保留原狀與負回執。
- 完成：engineering/CI/staging/native/formal/自然交付分層全列，不把獨立suite數量相加冒完整到端。

U33／U35併入原C14的驗收差額（待實作與當版驗證，不增加新平台／審查輪／工程I3）：

| 原包 | 正例必須實走 | 反例與退回標準 |
|---|---|---|
| C03/C04來源 | 真入口→collector→brief→checker→authorContext保留同一官方資料日期／raw／SHA；未配置來源明示缺口 | feed取得完整但事件未收、補充來源未接caller、日期未知、舊公告當新事件、轉載當雙證，均不得稱事件全覆蓋 |
| C04/C05事件 | 已知已結束事件在原memo／方向有具證採用、不採或待查，本稿／下集時態對應cutoff；舊原件做有效比較仍可採 | 只補GTC字樣、把已結束當未來、prepared-site最快14天當空地建廠、2027目標當已交貨、800V輸入介面當特定台廠量產，均退回；新日期但無關不算補完，日期提示不作人工錄音硬門 |
| C06/C15五檔回收 | 人工回顧：本人U36確認＋原提醒＋已核行情與差別先交，不報正式率；正式統計：原公開母體、原尺、合法窗口及還原報酬／必要TAIEX total-return由原producer重算，CASH另列 | 等formal解鎖才准人工念是延誤反例；EP65／CASH吞五檔、只名字、價格指數偷代正式率、PNG不符仍稱公開、429/403當沒發布、刪未解項冒完整，均不能接受 |
| C04/C09/U35深度 | 核心厲害主張有可比期間／產品層級／商業模式的同業及自身過往；原瓶頸、改法、限制與直接影響有原句／來源，事實／目標／推論分清 | 只形容詞、跨模式套利潤率、展示當交貨、成功當必賺、硬推生活革命、假造領先，內容互審退回；不強迫每個過場數字硬湊同業史 |
| C06/C14/C15真接線 | canonical debt實輸出→真caller→builder/checker/context→同版issues／delivery state，合法optional仍optional；不沿舊knownblock冒當版已驗，中文日期真缺與checker誤判可辨 | 只有reader／fixture ref、跨集body、raw／cache漂移、未解issue消失、manual冒READY、只缺圖卡／ASR全擋稿均不接受；不新增owner-ID或缺receipt就卡人工的新硬門，真交易／已錄保護不變 |

根因證據在本輪cloud/U33-omission-cause-Codex/、U33-omission-cause-Pi/及U33-omission-cause-Claude/。沒有當時原件的部分不升格已證；這些驗收條目尚不是測試通過收據。

C14當前僅形成accepted-source-only候選：依既有source接受／排除程序，明示排除C04／C08全部退件production source，用已接受Git author與最新C06。root必要closure511rows／82test入口已定，將固定唯一H/T做四required source CI及一次archive/readback；不能由此關閉C04／C08、原B3 native RED、M2／staging／formal或全系統。六C08與main並行WIP保全，0 source補修／I3，原20/28/36/45/50契約不變。

### C15 今天 EP66（Cloud研究/主筆＋root＋Pi）

- [x] 本人更正EP66；官方RSS已確認EP65公開上架；正式registry已讀回active ep66/fri/in_production。
- [ ] 核休市、最後有效交易日、既有EP66 intake/來源與前集實錄，更新研究、週五開獎與下週誰先表態，不造10/23行情。
- [x] U30/U31人工口播依最新U36補入五檔原提醒及已核本週表現，清楚分開勤誠／弘塑明顯下跌、台表科近大盤、達發／至上相對抗跌；不拿CASH替代、不報五中五，也不再等IG存證才交稿。完整公開卡面及正式率仍由原程式另驗，不冒稱已回讀。
- [x] U32 本集已補黃仁勳官方發表的已核重點；8cc初稿及唯一兩句fidelity修正935ca7fd由root核全文／來源及MD→TXT投影接受，main口播已更新；EP67僅追後續新進度。三項精確原話仍待驗，不改工程或formal額度。
- [x] U35本次manual正文已補同業／自身過往可比性、原瓶頸／工廠預整合／現場剩餘條件、產業分工與客戶等待影響，R073及Skill0.4.2已更新。U34三項傳聞未有primary不代填，U30開獎仍未完；這不是整集已滿足全部需求、本人採用或system recording-ready。
- [ ] 依C03–C06做公司/技術/訂單及前集新增內容；與系統工程平行，不等部署才開始研究。
- [ ] 真Claude研究與完整三段主稿/標題、自審→獨立原件反證→整稿修正→錄音出口；只缺圖卡不得卡錄音。
- [ ] 交付純文字口播稿、研究原件、錄音速查與當版測試/審查回執；圖卡依其獨立完成線接續。
- 正例：台灣白話、同數字服務新的具名比較或可反駁判斷時可保留並留編輯理由、必要估值前提可辨、公司里程碑有原頁；反例：只換形容詞重講同數字、換新數字卻仍重講舊故事、把上架說明當實錄、假今日交易/本人操作、過時選股或來源不符均退。
- 完成：最後整稿可直接錄且測試/反證明確；人工可錄審查與系統recording-ready分別列。本人錄音/發布完成才寫相應事實。

## 執行順序與關帳

- [ ] 第一批平行：C01 真雲端派工；C02 deadline；C03 新聞；C08 桌面契約；C09 口吻接線；C15 內容備料/研究。
- [ ] 第二批依賴：C03/C04/C05/C06/C07 研究供料整合；C08 新集/桌面原生接通；C10用語修正整合；C11視覺；C12觀測；C13交付與容量。
- [ ] 第三批：C14 同樹CI→staging/手機→正式可回退切換→自然timer/通知與真桌面交付；缺外部實證保持待驗。
- [ ] 最後：C00逐原話及73ID關帳，交付用法/狀態/已知限制；一次完整必要CI後無新變更不重跑。另寫精簡交接，完成後才請本人開新對話。

所有進度落在 `podcast/review/system-completion-2026-10-23/`；原 completion-report 只加當輪索引與真實狀態，歷史回執不覆寫。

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

- U01–U29 保留原話；U25「講錯，是要錄ep66」更正 U24 的集數，EP65 原件及已發布事實保全。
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
| 錄音日前段 | 核對集數、實際開休市、最新資料可得日、課表與既有主線 | 完成上游研究與主要反證 | 不為缺資料補交易或強迫選股 |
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
- [x] 保存 29 筆原話與 EP66 更正，原 73 ID 全量 carry-forward，不改舊 ledger。
- [ ] 每筆 Uxx 對到施工包、測試與完成證據；每個舊 ID 保留原 work order 與當前狀態。
- 正例：全部 U01–U29 及 73 個原 ID 可追；反例：刪一筆、空 owner、無證據寫 done 必須拒絕。
- 完成：Pi 獨立對照原文無遺漏；本機與真雲端派工數分開。

### C01 真雲端分工（Cloud controller＋root）

- 檔案：本輪 `cloud/`、`claude/` 的 prompt、task/session ID、狀態、完整 diff/commit、測試原文。
- [ ] Codex Cloud 分 O1 deadline 與 O2 news；Claude Cloud 分口吻接線、EP66研究/寫稿；Pi 審規格與實作反證。
- [ ] U02 的「更新他的cli」獨立驗收：記實際 launcher 使用的 binary physical path、更新前後版本、原生 updater 結果及該路徑真 Cloud 派工；已有當版證據就沿用，不重裝。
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
- 正例：同篇不同 tracking URL 可對照；反例：同公司不同訂單被刪、轉載算兩獨立證據、舊公告今日抓到稱今日事件均拒絕。
- 完成：來源擴充真抓取與原文讀回，來源失效可恢復；不以新增 RSS 數量宣稱研究改善。

C03 governed raw transport 已在P3沿既有 fetchImpl 接線，限定 collector/helper 兩production與兩既有direct tests，不改P1。初版三RED經唯一R1修正，Pi Node24兩組30cases同點接受，root四pins接受並push commit4487b6f3；原REJECT／43套作者測試與symlink permission gap均保留。這不是重開舊N1/R1或第三integration；今天週五0 live FinMind，fixture不代native，完整unsafe-root矩陣／正式來源讀回／最終CI仍待。可行性、原P1只讀snapshot、原件與root接受在本輪cloud目錄。

### C04 產業、技術、訂單與財務傳導（研究主筆＋獨立反證）

- 沿同集 `research.md`、來源原頁/PDF、公司與同層比較，不再造人工填表平台。
- [ ] 每個核心主張交代產品/技術變化、公司/客戶、送樣→認證→量產→訂單→出貨的已知階段、獲利影響與下一可驗日期。
- 正例：原文支持已知階段與推論範圍；反例：送樣等於接單、技術優勢等於必賺、客戶資本支出直接當台廠收入皆退。
- 完成：具名原頁、期間/單位、最強反證與本集判斷齊備；不硬保證每週都有新突破。

### C05 產業地圖與週五誰先表態（原研究線 owner）

- 檔案：`industry-map-roadmap.md`、既有 curriculum/state、research-mainline index/issuance 與選股原件。
- [ ] 每月/週三題目依當季催化、候補、價格與進退條件重審；已播進度保留。
- [ ] 週五從全市場、產業研究與原正式政策追選股來源，不拿固定追蹤名單替代全市場。
- 正例：可從原件重算及回查選題理由；反例：漲完才靠課表倒推、行情變動機械改已採用論點、兩份獨立 memo 共用一方結論皆退。
- 完成：解釋本週為何這題、何時驗、何時撤；原政策修訂另有具體裁示，不偷換規則。

### C06 前集回收與不重複講數字（程式＋整稿主筆）

- 修改/沿用：既有公開上下文、previous review、逐字稿讀序及差分投影。
- [ ] 程式列前 1–2 集/同型集承諾、同數字、相似段落；主筆留下必回收/留別段/禁止重複的實際採用。
- 正例：同公司同數字可因新用途保留；反例：只換形容詞算新研究、漏到期承諾、把 description 當實錄均退。
- 完成：最後整稿原句能指出本集新增判斷，錄後再驗是否有效，不用相似度取代編輯判斷。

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

### C09 口吻與文案技巧維護（Claude Cloud 接線＋錄後原件核對）

- 修改 Code-owned `voice-lexicon-candidates.py`、`lib/post-transcript-voice.mjs` 與測試；三支既有工具亦依 R045／R049 歸 Code。有具體候選時，詞庫與 `pre-write-transcript-review.md` 內容修訂以當集實錄、主筆窄 diff 與 Codex 核對為依據，不新增 binding 完成門檻。
- [ ] 修合法 staged 稿發現與來源標記；保留廣告/講者/ASR 限制、原 SHA/bytes、pending 與不自動入庫。
- [ ] 錄後產候選→維護者看原件→下一輪綁新版→本集實際採用→後續實錄驗證，缺一段顯示具體待辦。
- [ ] U22 原桌面建議逐項回收：綁 `review/ep53-full-replay-20260910/review.md` 的原校準報告、根詞庫 G 區、`decisions/owner-rulings.jsonl` R043/R044 的實際版本/SHA，留「原建議→本集原句→採用或不採理由→後續實錄驗證」實例；新回饋統計不能替代舊建議的處理證據。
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
- 反例：空/漂移Capture、過期permit、owner不符、未知N物件、partial restore、異版簽核必須拒絕且保留原狀與負回執。
- 完成：engineering/CI/staging/native/formal/自然交付分層全列，不把獨立suite數量相加冒完整到端。

### C15 今天 EP66（Cloud研究/主筆＋root＋Pi）

- [x] 本人更正EP66；官方RSS已確認EP65公開上架；正式registry已讀回active ep66/fri/in_production。
- [ ] 核休市、最後有效交易日、既有EP66 intake/來源與前集實錄，更新研究、週五開獎與下週誰先表態，不造10/23行情。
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

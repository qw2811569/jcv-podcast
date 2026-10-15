# 完整施工列表、根因查證與三方爭議處理

## 範圍與效力

這是把已簽 `../construction-readiness-2026-10-10/` 提案拆成30項施工單的補充，不改封存包、不新增競爭authority。R4封存包subject為 `5c2446e232dd3c7496317b197d97602ad968c0aab111b4df2bae0aee1e2aa55a`，其當時PASS不代本細項簽字。本細項拆單與爭議程序的同版簽收狀態，以本目錄 `SIGNOFF.md` 所列subject、三方原件及核驗結果為準；缺件或不同SHA即未共同簽收。D0仍須確認實際檔包、承接者及重大細化變更。

本輪只寫列表，不授權runtime修改、staging／正式部署、Notion、交易或憑證操作。

效力：本表只細化封存提案；若與R4的PROPOSAL／START-HERE不一致，以封存包及本人最新有效裁示為準，不以本表另設准入或放寬安全契約。新對話入口見 `SIGNOFF.md`，須同時讀封存包與本表、核驗兩份簽收，不只貼舊入口。

證據標籤：**查**＝已有current source或歷史原件支持的缺口，不等於已證明所有事故都由它造成；**驗**＝因果、現行接線或風險仍須重現。出處索引沿用原包CURRENT-GAPS S01–S09、REQUIREMENTS F01–F26、HISTORY及33份source基準。未取得完整歷史如實保留，不要求本人重述可取得資料。

## 共同根因工作法：每單都必做

1. 接上需求family／有效裁示／原抱怨來源，寫清期望與現行結果。
2. 固定episode/cohort、input與版本、環境、時間線；歷史原件只能唯讀或隔離副本。
3. 找出producer→consumer第一次偏離點；用MCP追結構並查coverage，stale／missing補讀current。無MCP工具者只用供給證據、不假稱查過。
4. 寫可重現的紅測試。只能證明碼缺口時，標明事故因果仍未證；不能猜根因。
5. 提最小修法：改哪些檔、唯一writer、資料／schema相容、下游影響、負例與回滾。症狀止血與長期根治分開。
6. 修綠、回歸、非施工方反證、同版驗收。源或稿改動使相關舊PASS失效，不能沿用。
7. 留結果／失敗／人工介入帳。fixture完成不等於staging接線，更不等於自然服務完成。

## B0：先把根因和施工基準釐清（R01前置）

| 單號／需求 | 根因或查證問題 | 修復辦法 | 完成證據 |
|---|---|---|---|
| A01 規範與裁示效力（F03/F08/F12） | 查：current／legacy混雜、R045/R049等後續裁示與舊Cowork責任敘述衝突（S01/S02/S07/S09）；R059未ready判讀與resolver須對帳 | B0只建效力／衝突索引與隔離fixture；D0前釐清重大scope含S02/R059；舊入口redirect與新brief修正於有界後續單實作，不中途改快照 | D0有重大衝突處置／停點；後續證舊條款不再指揮新集、episode例外不外溢；A21消費本單對帳結果 |
| A02 需求到程式閉合（全部family） | 查：裁示已綁brief，但原SPEC仍漏R051等；驗：每項真正被哪個consumer執行 | 展開26family、60record及詞庫細目，追到程式／測試／自然結果；未接線設明確工單，不再只寫「已讀」 | 每項有source、producer、consumer、狀態與負例；重大要求無孤兒 |
| A03 可重建開發基準（F18） | 查：大量dirty source，HEAD／current／候選release不能視為同版 | 逐檔確認必要patch的owner／授權／複審；核准patch＋base commit形成隔離baseline | 從該baseline重建得到同SHA；他人未核改動未混入，未清除原dirty tree |
| A04 事故重播與因果定位（F19） | 驗：遲錄、EP61舊截點、EP62退稿等各自第一個偏離點，不能用同一句「失憶」概括 | D0先列事故清冊、可取原件、重現狀態及影響；後續建唯讀歷史replay／隔離fixtures，完整時序、反事實與負例；來源缺就列未驗 | D0不要求所有事故先修完；後續逐案留可重現失敗或不可重現限制、因果支持範圍、最小修法與承接回歸單 |

## B1：觀測、本人操作與工程承接（R01/R06）

| 單號／需求 | 根因或查證問題 | 修復辦法 | 完成證據 |
|---|---|---|---|
| A05 真狀態投影（F20） | 查：DEMO缺版本、時效、截止、承接與STALE（S08） | 從既有回執只讀投影，稿／卡／實錄／Notion／通知分線；完整gate與遠端已交分開 | health200／舊成功收據／timer active不能點亮可錄；讀失敗顯UNKNOWN/STALE |
| A06 Telegram與通知一致性（F22） | 查：preflight等被預設成圖卡（S05）；驗：跨程序lost-update／重試 | 正確分類、event signature、各channel独立重試及atomic/CAS或sole-writer設計 | 同時兩lane不丟事件、不重複誤報；HTTP成功與手機實收分驗 |
| A07 本人非CLI真回覆（F13/F22） | 查：DEMO兩欄不是安全intake；驗：現有端是否支持可信雙向回覆 | 沿Telegram／Notion能力補最小有界adapter，綁principal/ep/version/cutoff/CAS、必要交易欄位；不在前端核准 | 錯人／錯集／stale／重放拒絕，無回覆不當無交易；本人不用VSCode救火 |
| A08 固定時鐘（F01/F03） | 查：原方案曾漏R051，producer tick不能充當準時監督 | 独立16:20／16:30／17:00觀測，不隨來源晚到平移；分如期／已延後就緒／MISSED | 16:25才ready不算如期；17:00未ready保留miss，不降雙審 |
| A09 真ACK和值班升級（F03） | 驗：transport送達後是否真的有人接工程告警 | 具名primary/backup、session/job ACK、next check與升級；配置時限先演練批准，不編5/15/30既定值 | 無ACK持續UNACKNOWLEDGED並實際升級；本人不接工程殘鎖／斷線處理 |

## B2：訂閱、能力與成本（R02）

| 單號／需求 | 根因或查證問題 | 修復辦法 | 完成證據 |
|---|---|---|---|
| A10 訂閱路由與能力查實（F04/F17） | 查：曾把SDK／Mac入口限制誤當Linux無能力；驗：effective route、credits與費用證據 | P2 owner維護既有launcher；P3每次spawn驗policy時效／身份／版本，unknown零spawn；不加API/fallback，不搬臨時adapter當正式 | API override、過期proof、quota耗盡均安全停；native能力實驗與帳單證據分開 |

## B3：錄後、實錄authority、公開交付（R03/R06）

| 單號／需求 | 根因或查證問題 | 修復辦法 | 完成證據 |
|---|---|---|---|
| A11 已播／已發事實（F23） | 查：本人抱怨反覆告知已發，R056已指定RSS；驗：現行各consumer是否遵守 | RSS exact item證已播／系列covered；圖卡/IG以各自可驗來源，receipt缺不抹公開事實 | 已播不等實錄才covered；RSS不能代證IG；不追改已錄／已發布 |
| A12 週四六音檔薄runner（F02） | 查：新常駐錄後lane尚未落地（S06） | exact RSS item→immutable下載／hash→離線ASR job→builder，明確重試／資源／attempt帳 | 週四及週六各自然觸發一次；下載錯集、壞檔、重啟不重複採用 |
| A13 builder與首六件交易（F18） | 查：現builder直接root，缺有界job輸出；首採用須防覆寫 | job-manifest/output-dir隔離候選；六件exclusive transaction與journal；已有authority零覆寫 | 部分失敗／crash/orphan重播安全；candidate receipt不冒root receipt；原件SHA保留 |
| A14 選定身份與所有consumer（F02/F12） | 查：selectedBy只驗非空，Python回看固定檔名（S03） | 非產出run真審查選定；core/consumer guard、job proof、同版有界projection，brief/voice/reading/回看同源 | 自選／偽review／sidecar缺／path-SHA drift拒絕；各consumer讀同選定bytes |
| A15 逐字稿校錯與公開線（F14/F16） | 驗：ASR錯字校對／公開授權／Notion同步在哪一步中斷 | Claude＋Codex校文字錯字留版本；研究選定、文字校對、人工聽校、公開授權分證據，不偷刪公開交付 | 機器不升human_reviewed；合法授權可續交Notion，研究ready不代公開完成 |
| A16 語料與口吻學習保護（F12/F16） | 查：固定metadata判斷不足以證source；R049禁止擴成每集必修詞庫 | 歷史public inventory/pin保護廣告及AI稿；有具體候選才窄diff，核歸屬／實錄 | 廣告／缺件／drift正確EXCLUDED或GAP，正常排除不週週誤報；不造本人詞彙 |
| A17 Notion可續接交付（F14） | 驗：同版讀回、重試、並行writer與remote drift是否閉合 | 各自原入口、同頁sole writer；exact fetch→窄改→讀回；確定性補件不再叫模型 | sync中斷可續接；稿變／遠端變使舊交付失效；本人可開唯一當版稿 |

## B4：準時研究、內容與lane隔離（R04/R05）

| 單號／需求 | 根因或查證問題 | 修復辦法 | 完成證據 |
|---|---|---|---|
| A18 T−1與Cowork建議（F21） | 查：R053/R055已定；驗：雲端建議→前一天吸收是否真接線 | Cowork週四六讀原稿寫約定建議頁；主筆/Code週二四取用，独立preparation不污染當日authority | 真建議有採用／不採用理由及下集版本；和ASR週四六兩鏈分驗 |
| A19 前兩集真回看（F05/F12） | 查：R046要兩集，現有latest-before單集路徑不足 | 綁前兩集合法實錄與比較結果；缺一集明列缺口；只按當時已發布可得source | 缺集／新ASR／來源漂移不悄換；不假稱比對過兩集 |
| A20 ready-driven主筆與時間實驗（F01） | 查：16:30/18:30起跑窗與16:20就緒衝突（S04）；驗：每段真耗時 | T−1前移可獨立工序，必要資料ready即跑；量測queue/差分/整稿/全審/gate/讀回 | 從真ready_at計時、50分鐘只是預算；週三晚到只3–5分鐘情境如實記延期/失敗 |
| A21 週三當日截點／Friday原窗（F08/F10） | 查：opt-in舊文與R059/cohort衝突（S02）；未ready判讀仍待對帳 | EP/cohort明確；已ready週三必用當日pack/榜，法人截點另說；Friday不偷套Wed規則 | late-start/preclose/holiday/source drift重播；資料已到不能仍昨日，EP61已錄不倒改 |
| A22 研究深度與估值（F06/F07） | 查：歷史退稿指出數字流水帳／單公司推族群；驗：當版材料與推論首次偏離 | 官方原件＋同層/上下游/替代/反例；同期間前瞻估值、取捨與改判點，缺料縮主張 | 全稿語義反證，不靠格式PASS；不EPS×4、不造機率或無根族群外推 |
| A23 固定集型／課綱／Friday開獎（F05/F09/F10） | 查：歷史漏固定單元；驗：registry/parent pair/研究回執每個接點 | 三段、週三課綱、週五事件/主線/四週開獎按scope綁正確上集與窗口 | 錯slot、同型集錯挑、研究漏發、假review與pair撕裂能擋；CASH不是流程漏發 |
| A24 全稿雙審／口吻／一次例外（F11/F12/F24） | 查：R050/R062 scope不同、AI口吻抱怨；驗：實際review輸入是否同版全文 | 結構改動整章整稿重審；最新G細目與R044允許非必須；例外綁授權/ep/bytes單列 | 不自簽代雙簽、不湊四拍、不放免責口播；EP62例外不變往後全域gate |
| A25 鎖、資源、watchdog隔離（F01/F15/F18） | 查：cards/delivery共parent lock；驗：事故阻塞與lost-update因果 | lane/resource分層sole writer、單ASR、監督不取producer鎖；group退出後才釋鎖 | 慢卡／ASR不拖稿；殘鎖/未知PID不搶鎖；併發crash與重啟回歸 |
| A26 VM圖卡／正式觀點／shorts（F15/F26） | 查：R060/R061已定；驗：現行各出口是否全驗同subject | P3出卡；EP62起episode-verdict綁稿/榜SHA且雙審；shorts依實錄時間，不因改文亂移 | data只草稿；稿/榜變verdict失效，末次await後重验；完整交付清單／真看圖／時間線驗收 |
| A27 週三原生地圖（F09/F25） | 查：R057/R058選雲端＋可pending；驗：現行trigger/projection真接線 | 精簡Notion投影→同private URL更新，intent/unknown/readback；失配通知人工修，不私加全重試服務 | 真ID/版本/正文/來源SHA對帳，無重複Artifact；pending不擋錄音 |

## B5/B6：release、上線與自然驗收（R07/R08）

| 單號／需求 | 根因或查證問題 | 修復辦法 | 完成證據 |
|---|---|---|---|
| A28 可切換release（F18） | 查：候選不等release、臨時runtime不等常駐（S06） | 複審既有候選，reproducible release/config、staging、sole writer、pin、backup及相容回滾；S/C另授權 | source/manifest drift能擋；新guard缺證不降legacy；不搬憑證/queue，不在正式開發 |
| A29 兩週自然驗收（F19） | 查：舊repo/test/timer成功未證今日成品；新功能自然證據尚無 | 四次週三五錄前＋週四六各至少一次自然錄後，真交付與手機／公開線分別核對 | 原deadline與miss保留；聊天催動／手動補跑不當自然成功，失敗修復後追加驗證不洗帳 |
| A30 交接與持續監督（F03/F19） | 驗：工程承接／事故／版本是否跨session丟失 | 每批root-cause、diff、raw tests、同版peer、值班ACK、rollback與next action短收據；source變動做影響分類 | 新對話能重建和接續、不重問已定；影響只停相關批；無成品不能用測試數關單 |

## 完成層級、相依與派工

- 每單完成證據按適用性拆記：D＝隔離fixture／同版複審，S＝有另案授權的staging真接線，N＝正式切換後自然成品／手機或公開讀回；不適用須列理由，不能用D代S/N。表內自然觸發、手機實收及公開交付等要求保留，但不作D0／release建置前置。
- A01–A04先達B0盤點及衝突處置層級→D0，不要求全部事故根治或runtime改寫先完成。B1 A05–A09完成所需D層後，B2 A10、B3 A11–A17及B4 A18–A27可分包並行，不重疊writer；B4不等A10全部live證明，純dev照做，但任何live模型必須先有A10有效policy。
- 資料／資源相依：A14的合法選定consumer介面→A16/A19；A25的單ASR與鎖／資源契約→A12/A13整合。相依未完成可用隔離假介面做D層，但不能報真接線完成。
- A28可先製作候選；release/staging放行須相關A05–A27達適用D層及同版複審，S再按授權實測，不反過來等N。C正式切換另案授權且滿足封存提案§4/§6全部准入；切換後由A29收各單適用N證據，避免「自然完成才release」循環。A30每批起持續記帳，不等A29才交接。
- 角色提案：Codex唯一整合／版本／測試與跨repo協調；Pi承接有界P3檔包；Claude內容／語義與跨模型複審。實際session、principal、檔包與primary/backup須D0真ACK，這張表不是已派工。
- Pi CLI可實跑，但bounded Pi worker無shell時主責跑測試。施工者不可獨自驗收自己；Pi/Codex同模型側，不用二比一冒充獨立多數。
- 改內容gate、authority、成本策略、共享writer或部署，遵守PROPOSAL §5：必有非施工Claude語義複審及實測；若Claude施工，則Codex語義反證、Pi獨立測試。一般機械檢查不代替該要求。
- 純fixture/dev不因外部登入未知全停；需要外部write/live模型/部署的批次分別守授權和policy。

## 三方遇到爭議怎麼解決

### 決定原則

**本人有效裁示決定目標，實際證據決定事實。程式現況不是需求裁判；舊規範也不能推翻新裁示。** 不以模型名氣、多數票或10/10分數裁決。保護來源、真實交易、已錄發布事實、成本及授權邊界，不能為準時或過測試補造／放寬。

### 一個爭議一張紀錄

欄位：D-ID、影響施工單／family、爭議種類、具名爭議雙方及原主張、非爭議方紀錄協調者、source/日期/scope、input與subject SHA、最小反證、A/B修法、結果／剩餘未知、peer、決定、受影響批／下一步。不另造規範authority，不以摘要取代原件。工程整合主責以D0真ACK為準；爭議紀錄協調者與工程整合主責分開，前者不能是該D-ID爭議方或受審patch作者，不能替reviewer代簽。

| 爭議種類 | 解法與誰接 | 何時找本人 |
|---|---|---|
| 需求／舊新規範 | Claude查原話、Codex查scope/supersedes、Pi追consumer；按最新有效裁示落地，過時敘述向前修正 | 原話真正衝突且作用域無法判定、或缺新的業務選擇；已定R050/R051/R054不重問 |
| 程式／事故根因 | Codex或有權CLI固定同輸入重播；非施工方用反例推翻假說，查第一偏離點，不拿trace或mtime alone作因果 | 不找本人替工程選根因；可取原件團隊自己找，缺失如實列 |
| 設計取捨／效能 | 提最小A/B，比較正確性、版本安全、wall clock、維護／成本／回滾；同fixture再到有授權staging。選能達目標的最小修法 | 改deadline、交付範圍、新費用或公開承諾才問；達不到17:00的業務處置未裁示 |
| 內容／推論／口吻 | Claude提原材料與全文；Codex找反例／重算／族群層級；Pi核對裁示、出處與同版。縮無據主張／補研究後再全文審 | 私人交易真值、本人方向選擇；工程／普通措辭不丟回本人逐句救火 |
| authority／身份／成本安全 | 先停受影響lane，核對證據與入口；改安全契約須新subject複審，不借既有PASS | 新授權／登入／費用設定由本人或環境owner決定；未知狀態不先spawn |
| patch／review分歧 | 施工者修或提出具體反證；reviewer重驗同SHA。重大或P2未解不合併；小改動不重跑不相依全鏈 | 不靠本人裁程式碼；無法閉合升整合者，保留爭議／停受影響批 |
| 跨repo／部署邊界 | 正確repo owner接依賴單，各自allowlist／release；P3不直接改P1/P2，也不推正式切換 | 超出已有staging／正式授權才請本人批准 |

### 固定閉合步驟

1. Pi／發現者開D-ID，固定两方主張與證據；重大、P2或安全疑慮停止受影響寫入，小分歧記帳並擋受爭議變更合併；完全不相依開發可繼續。
2. Claude与Codex先各自反證，不互抄結論；由具名非爭議方整理需求／程式／測試差異，Pi若為爭議方不得兼任。不具備非爭議方時保留未閉合，不自己裁自己；同模型二票不能壓異模型。
3. 以原話scope或可重現測試消除分歧；設計題實驗A/B，不能測的標未知並給安全停點。
4. 修訂最小patch／契約，涉及重大／P2／安全或目標變更三方重看同subject；不沿用舊SHA的接受。
5. 結果只分：有證據已閉合、待測、需外部授權／本人新選擇。D0配置並記錄每批review回合／時間預算與具名非爭議方升級承接者，未配置不開始該批。到預算仍未解，停受影響批、在批次報告列未閉合及下一步；無承接者也維持停點，不因工程分歧要求本人裁碼、不無限迴圈或重置quota。
6. 決定留原件、反證、採納／反駁理由、同版peer、測試和回滾。工程整合主責負責執行已閉合決定，不得行政覆寫未解重大反證或以自己就是升級承接者為由宣稱閉合。

## 監督與完成：讓本人看結果，不盯工程

每批報：本次修哪個根因／需求、現在可錄否、實際時間／版本、誰承接、交付與測試／peer出處、未完成／風險、下一步。工程告警由具名primary/backup接，不將token／殘鎖／缺method丟給本人。

每單狀態是「待查→根因證成或限縮→修復中→隔離測試→同版複審→真整合→自然驗收」，依該單適用層級，不讓文檔／測試PASS充當服務完成。開工／完工日與ACK分鐘尚須基準和演練估工，不在本表捏造。正式改動可回退code/config，已選實錄／已錄發布事實不倒改；回滾不相容則停lane而非拆guard。

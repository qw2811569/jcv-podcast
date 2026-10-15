# 主持人不用救火：P3 理解、施工與監督提案

## 1. 本提案承諾什麼

目標不是重造萬能agent或繼續疊規範，而是讓已經固定的節目需求在正確時間、正確版本、正確責任人手上完成。三方共同簽收只證明本施工方案與已查範圍可接受，**不是所有私人對話都已取得、程式已完成、帳單為零或正式可切換**。

既有八輪工程SPEC SHA `cf856843…abb2`原件保持不動，本提案補需求覆蓋、施工准入與監督，不放寬其§12版本／authority／成本契約。衝突不悄悄改旧SPEC：這份新提案優先定義施工治理與下述時間驗證目標，技術安全契約仍引用舊SPEC。任何再改安全契約須新版本同SHA互審。

## 2. 「全面理解」的可驗收定義

scope＝P3週三／五製作、週四／六錄後、跨集研究與回看、口吻／內容、Notion／圖卡／短影音／Artifact、成本／環境／異常承接。不限本次UI，但不包含無關P1/P4產品；共有依賴僅按明確consumer介面。

不是背完所有聊天。必須對`REQUIREMENTS.md`每一類知道：本人／現行權威出處、日期與效力、實際producer→consumer、當前有／沒有／未驗、修哪張工單、正常和反例怎麼驗。每份硬規範按scope逐條建索引，不只一句「讀過」；例如詞庫G區31項按最新裁示分類current/superseded/編輯補充。索引只留pointer，不建立另一份交易／選股／實錄authority。

歷史來源分direct_user、逐字保存的recorded_decision、assistant_summary、delegated_brief。後兩者是線索不是本人原話。已取得的本機會話和canonical文件都列scope；claude.ai／手機未取得歷史不能稱讀過。重大衝突有原話就採最新有效作用域，仍不明僅問該一項；不重問固定單元、週四六、Notion或既定口吻。

## 3. 時間目標不能偷換

最新有效裁示不是R048初稿，而是`podcast/decisions/owner-rulings.jsonl` R051（逐字證據在10/1 feedback原件〈本人第二則回覆〉）：**「最晚五點，你們現在就可以一直模擬，然後看出稿速度」**。沿15:30資料／16:30前開錄目標；16:20仍未達雙方當版接受、完整gate及Notion讀回就按既定裁示延後，**17:00為上限**。不再問幾點交稿或要不要雙審；舊SPEC90分鐘proposal不能取代R051，17:00仍不能錄的業務處置未裁示，才需本人決定。

研發驗16:30目標、16:20預警／延後分支與17:00上限；來源15:50到也不能自動平移這三個時點。T−1做獨立研究／草案；錄音日必要差分ready即跑，不空等現在16:30/18:30 author窗口。R050錄音日Codex仍審全稿，不能拿T−1签字替代。週三R059 air-date資料與Friday原窗口必守，不能用昨日或未揭露資料換速度；R059 recorded判讀與當版resolver對未ready資料的處置須B0對帳，不擅降現行gate。

**待實測工程預算只有50分鐘，不是60**：若資料15:30真ready，差分10、整稿12、既定review鏈最多24（每次8）、完整gate＋同步讀回4，最遲16:20完成；16:20–16:30是本人開錄準備，不是工程餘量。16:25才完整ready記DELAYED_READY，不算如期准入，即使仍在60分鐘內。這不是性能證明，也不是本輪更改timeout；上限45分鐘／service120分鐘不等於能準時。

每個錄音日從**該集必要資料真ready_at**計wall clock，同時保留固定16:20/16:30/17:00；不得重標較早ready_at。週三R059 pack/榜曾到16:15–16:17才ready，到16:20只剩3–5分鐘，必列B0時序量測與B4實驗，不假設15:30已全齊。可用時間不足就走已定延後，不偷換來源或以未審差異通過；至17:00仍不足則MISSED待業務取捨。staging以真來源與同等併發量測critical path／queue／review回合／重工，公開最慢實測及失敗；四次自然樣本不宣稱統計P95。若預算不成立先處理T−1與critical path，仍不可行則具體呈報，不減雙審、加API或私改期限。16:20/17:00觀測由獨立時鐘準時觸發，不能等600秒producer tick才知道。

## 4. 四個放行層級

| 層級 | 完成定義 | 可以做／不能做 |
|---|---|---|
| P 計畫簽收 | 三方讀同版需求矩陣／提案／新對話入口，未解重大與P2設計缺口為0，範圍／限制公開 | 可交新對話；不等於執行ACK或正式授權 |
| D0 開發准入 | 當下context PASS；source/hash/dirty diff盤點；重大要求無未處置authority衝突；唯一整合者和每batch承接者真ACK；隔離worktree與允許檔包、測試／回滾就緒 | 只開發／isolated fixture，不調正式timer／state，不因未知外部登入阻所有純開發 |
| S staging准入 | 指定release/config、隔離資料與writer、測試主機另案授權、模型policy有效才live模型；移轉／負例／實測時間通過 | 可真整合驗，不能拿P2現有167 tests當P3已部署 |
| C 正式切換／N自然完成 | C另有本人授權、目標live身份、native登入／費用讀回、可用owner-input及值班ACK、release pin/backup/rollback；N達R08四次錄前及週四六各一次自然鏈 | C首波常駐／錄後來源≠全套改善；N不達或有人工救火不能關完整營運工單 |

外部未知標BLOCKED的具體層級，不拿「deadline未選」掩蓋程式缺口，也不把授權未知當已批准。

## 5. 誰做、誰監督

新對話**建議**Codex擔任唯一整合主責，Pi承接P3明確檔案包實作，Claude內容／操作與異模型複審；Codex另負責來源／版本反證及P2／環境責任。這是派工提案，尚未收到新session承接，不寫成已上班。

每batch開工先存：整合者principal/session、施工者、非施工reviewer、test runner、值班入口／backup、input與file-list SHA、read/write allowlist、開始時間及ACK。Pi CLI與有界Pi worker不同：本輪Pi CLI有shell且已實測離線UI／hash；有界worker只按批准包寫檔、無shell／部署／再派工。Codex整合者實跑測試或指派有權CLI，不能叫受限worker假報跑過，也不因worker限制斷言Pi產品不能做。

Pi/Codex是同模型側；不同session可做機械反證，但不冒稱獨立跨模型。改內容gate、authority、成本策略、共享writer或部署，必有非施工Claude語義複審和實測；若Claude是施工者則Codex語義反證、Pi獨立測試。主筆不能代簽自己review，ASR產出者不能選定自己實錄。

## 6. 施作順序（沿用R01–R08，不另建競爭流水線）

| 批次 | 範圍與責任提案 | 准入／完成與回滾 |
|---|---|---|
| B0 理解與入口閉合 | Codex整合，Claude原話／內容，Pi規範→consumer矩陣；包含R01前置 | 衝突只留一個current authority，錯鏈／已取代條款不再注入；補查重大未取歷史；D0未過不動runtime。只整理索引／測試包不改消費中快照 |
| B1 R01觀測＋輸入／通知契約 | Pi P3，Codex實測，Claude操作反證 | R054 Telegram推播是已定，不再問選channel；只讀ops projection，手機實收另驗；本人非技術使用者，CLI不得當唯一本人回覆端。既有Telegram／Notion auth能力實查，owner-input驗principal/ep/version/cutoff/CAS，通知與ACK分開；DEMO不接真資料。移除投影不改authority |
| B2 R02成本＋依賴 | Codex主責P2另派其repo worker；Pi P3policy consumer，Claude複審 | unknown/過期/API override/credits無證零spawn，effective route實驗；回滾停派工不回API。P3不改外部launcher；Linux原生Artifact已證能力，但臨時`.tmp`adapter不直接搬正式 |
| B3 R03錄後＋R06續接 | Pi P3，Claude非產出內容review，Codex來源反證／測試 | RSS exact item→immutable下載/ASR→bounded builder→首次六件transaction→非產出選定→新consumer guard；Notion公開另線。重啟／orphan／identity／drift／廣告corpus保護負例；停timer保留所有已選bytes／journal |
| B4 R04提前＋R05隔離 | Pi P3兩個不重疊包；Claude研究差分，Codexwriter/lock，主責實測 | 可於B1後並行，不能和B3同檔競爭。納R053/R055 Cowork純雲端週四六原稿事後建議→T−1主筆/Code吸收；不是ASR週四六排程，兩鏈都做。T−1獨立、R046回看兩集、ready-driven、R050全稿／R051時限、R059/Friday一致；單ASR、慢卡不拖稿、watchdog不取producer鎖。關prewrite保留作品；回舊鎖時先停競爭lane |
| B5 R07 release／cutover | Codex環境主責另案，Pi交P3 release，Claude內容／營運複核 | 先複審既有formal-vm-runtime候選，不直接合併。真staging、雙host sole writer、source inventory、pin、backup／rollback；未授權不正式切換 |
| B6 R08自然驗收 | Codex值班整合，Pi回執重驗，Claude內容全稿／實錄反證 | 四次週三／五錄前＋至少週四／六各一次自然錄後；R04/R05/R06全部完成才算全套。任何缺件／遲交如實列fail，後續補跑不抹掉原miss |

首波B2/B3/B5只能宣稱常駐／錄後線；**不能先把B4排除，再稱滿足準時錄音**。完成全部B4、B3/R06、C與B6才可宣稱整套達標。具體elapsed估工在B0讀完當版diff／測試成本後提出，現在不編開工／完工日。

## 7. 每batch施工規則

一個batch＝一個邏輯改動／獨立worktree或明確分支；共享source／canonical／Notion／state只有一個writer。B0先比較HEAD、當版dirty source與候選release：必要未提交改動逐檔確認owner、授權和peer review後形成可重建baseline（base commit＋核准patch／file SHA），未核者隔離、不順手帶入。不能假設clean HEAD就含本輪查到的current能力，亦不能把整棵dirty tree當正式release。先圈consumer與允許檔案、保護已錄／已發布／選定實錄原件；存source與subject hash，再做紅測試→修綠→回歸→peer反證→主責驗回執→封存批次→下一批。機械diff小也要新SHA，重大變更不能沿用舊PASS。不全面重format、批量搬規範、掃鎖刪除或提交別人dirty變更。

測試分三種明記：fixture證明契約、staging真worker證明接線、自然timer證明無聊天推動。`npm run test:podcast-runtime`是現有回歸入口（主責先查package當版）；新測試名未存在就標待新增，不能引用虛構PASS。歷史episode只做唯讀replay或隔離副本；測試不能寫registry/current brief/root authority或外部Notion。

遇timeout／配額／model缺席停止該lane，保留journal與同一attempt budget，先確定group退出再釋鎖。不能「重開session」重置額度、輸入日期、deadline。補件可確定性續接就不重新研究／叫模型；改來源或內容才回到受影響review。

## 8. 監督不是讓本人盯工程

監督讀**既有回執的projection**，不是另一authority：ep/lane、observed_at、release/config/input/subject SHA、stage、last_success、due_at、retry_at、attempts、人員principal、next action、等待誰、風險／介入記帳。讀不動或過期顯STALE/UNKNOWN，health200／timer active不等於可錄。

每batch輸出一頁短報告：交付什麼、相對本人需求修哪個缺口、同版peer與raw tests出處、未驗及停點、是否動外部資料、下一步。不用10/10或幾百tests取代成品內容。每次來源重新綁定、回滾／人工補救都是append記帳，舊失敗保留。

值班ACK需真收件principal/job/time與accept/reject/next check，不是transport accepted或模型名稱。沒有ACK就仍UNACKNOWLEDGED，按實測配置升級backup；輪詢時鐘獨立且不用卡片／ASR鎖。ACK時限與提醒間距在B1用演練設定，正式之前必須有批准配置和真primary/backup入口；不在文件假設AI永遠在線。

按R051時鐘分別記16:30目標達否與17:00上限達否；16:20未ready走已批准延後／具名Telegram告知，不再請本人重選。**source未到也保留原時點與未能可錄事實**，同時分責任原因，不推責本人。17:00仍不能錄記MISSED並問尚未裁示的業務取捨，不先降低雙審或補假PASS。本人只處理真交易、公開承諾／方向裁決及授權／費用設定；工程斷線、credentials入口檢查、缺method或殘鎖由工程主責接。

## 9. 停工與回滾

source/context drift、未知writer、authority／receipt不符、credential／cost policy未驗而要spawn、會覆寫原件、試圖讀下一期來源、重大需求沒consumer、真review未取得：停止受影響batch；其他完全不相依純開發可繼續。未知主機／PID零搶鎖；不靠mtime判安全。不削弱硬gate換綠。

回滾順序：停新派工→保留journal／候選與已選authority→確認process group結束、唯一writer→換回已驗release/config→唯讀重驗。已commit資料不倒改；新job consumer guard/pinned cutover缺證不可降legacy，code回滾版本若無法安全讀新資料就停該lane修，不拆stamp。所有正式回滾需既有runbook與授權界線，沒有可用前版時拒切換。

## 10. 介面共同審的是什麼

原生HTML V1/source SHA `74509480…0fd5`只是看得到／可玩情境的DEMO。三方要簽的是本節**操作模型與正式接線驗收**，不是說prototype已有auth／runtime／所有安全欄位，亦不是三人都點過原生頁。

首頁先給「可錄稿已交／審稿中／本人待答／工程待修」，另列STALE/UNKNOWN；顯集號、as-of、輸入／稿件版本、截止、誰承接及下一步。`RECORDING_READY` gate與`RECORDABLE_DELIVERED`遠端交付分開，Notion未讀回不能假稱已交。可錄、已錄、已發布各有來源；五條線互不蓋燈。交易回覆綁真identity/ep/version/cutoff/CAS，不在前端核准，缺回覆不等於無交易；只有完整review/gate與當版交付才能升狀態。

最小正式v1沿R054 Telegram推播與Notion唯一稿、只讀projection和有界非CLI input adapter；**不默認新造web app、不把Artifact表單或勾選當owner-input授權**。Telegram已定「送出」不代表雙向auth回覆已實作，B1必證本人真可操作；若需新增最小reply adapter，其actor mapping、token入口、callback/auth與審計另有界設計。HTML保持DEMO警語／禁真資料；不得內嵌token、直接寫Notion/ledger/registry或連正式job。樣稿連結僅示範，正式頁必指向唯一當版實際可讀稿；不能再交打不開的local path假稱已交。

另有「本人特例授权已交稿（非雙簽／完整gate）」獨立狀態，現有R062只限EP62一次，必綁原授權與exact bytes，不顯示RECORDING_READY、不延用未來集、不抹舊退稿。公開圖卡／IG等已發布事實優先以可驗公開來源／program readback自查，不因缺本機receipt反覆問是否上架，不能以RSS代證IG每張卡。

公開逐字稿不是被刪掉的需求：人工聽校非機器可代簽，但本人要Claude＋Codex修錯字與Notion交付仍在R03/R06清單。研究選定、文字校對、人工聽校、公開授權分別記證據；已有效授權則依現有program同步，不用「未人工聽校」一律阻整條Notion線。缺公開授權只待該線，不阻下集合法研究。

## 11. 新對話怎麼開工

讀`START-HERE.md`與本包同版證據，先做B0/D0，不從「現在開始做Podcast」製作口令起手。D0通過且新對話明示開發授權後自動接B1；每批按上述監督流程推進，不反覆問是否繼續。P2/環境另派正確repo owner，必需外部授權／登入／business時刻才最少問本人，不拖純開發。

現在這一輪**只交提案**。正式切換、交易／公開寫入、關費用／登入及schema/rebind不因本提案簽收而自動授權。「無懈可擊」以無未解設計blocker＋可回退＋錯誤會停＋真自然證據替代，不能保證市場內容永遠正確、服務永無故障或所有未知歷史已讀。

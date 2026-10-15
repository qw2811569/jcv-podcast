# 真歷史查核、裁示閉合與三方取捨

## 查閱界線與分類

Claude R1查本機Pi P3兩份user對話、Claude P3一份、Codex相關三份及P3 owner-rulings；Codex R1另查相關archive及大會話head/tail，沒有整份输出GB歷史。具體session suffix、line/byte、timestamp見不可改寫的`r1-claude-review.md`／`r1-codex-review.md`。跨claude.ai、手機、Cowork／ChatGPT完整歷史未取得，353個Codex子session／P1大檔也未逐份掃，不稱全歷史已讀。

direct_user＝原會話human message；recorded_decision＝原話／選項／後續判讀有區分的owner-rulings與原件；assistant_summary／delegated_brief只作線索。子worker的user role或launcher注入正文不是本人原話。R1稱某source為direct仍按原件有界復核，不以模型自述代驗。

## 已查抱怨與對应（引文取最小片段，完整pointer在R1）

| R1 ID | 真證據／限制 | 本包處置 |
|---|---|---|
| C01/C02 | 「九點十一分了…怎麼每一集越做越久」；R051「最晚五點」 | F01，修author現窗＋R051時序／真量測；撤回只讀R048卻說待時刻裁示 |
| C03 | 「說好四跟六會排程…也沒實現」 | F02＋F21分別ASR與Cowork事後建議，兩鏈不能合成一條假完成 |
| C04 | 「我要給你們幾次，才會記得」 | 每新session有效ruling graph/需求→consumer索引；不能反覆重問已定R050/R051/R054 |
| C05/C06 | 「程式碼寫了一堆結果被一堆規範卡住」；「怎麼還是只報告不作業」 | 先authority衝突閉合／行為測試；不到自然證據不能關單，不新增一堆hard gate換報告分數 |
| C07 | 本輪「其他repo都可以就你這裡不行」 | F04，先能力/模式/host實查；已有Linuxnative成功，不再誤推產品不能 |
| C08 | 「同產業族群與前瞻性這些都要考慮進去」／「到底那一頁有什麼價值」 | F06/F07語義review；EP62單公司推族群是reviewer finding，不偽裝本人原話 |
| C09/C10 | TWSE/TPEx規則canonical有，本輪未取得對應本人口頭原話；R017週三定調／族群榜漏講抱怨 | F05/F08/F26，不把delegated鐵律稱原話，不因原話未取就刪有效要求 |
| C11 | R046「是要看上一集與上上一集」 | F12/F21；回看consumer不能只--latest-before一集；缺其中一集列真gap，不造聽校 |
| C12 | 「而不是每週三要重撈或者失憶」／維持下週四象限預測 | F09/F10，課表前瞻＋週五原窗口不被錄後圖卡／材料完整度取代 |
| C13 | 本人歷史明示交易（具名細節不在本包重抄） | F13，原ledger/signoff exact來源；不能推測無新交易或擴增授權 |
| C14/C15 | R050雙審／R053Claude主筆Code互審；R062只EP62自審一次 | F11/F24，常態與episode限定例外分狀態與source，例外不改全域gate |
| C16/C17 | R052共同Notion；本人要雙模型修逐字稿錯字及Notion交付；研究/公開分線為工程設計非本人原話 | F14/F16；不把研究ready當所有交付完成，也不以機器非human-reviewed永久刪掉公開文字校對／同步需求 |
| C18 | 「很ai的口吻，不要我每次都要檢查」／EP52兩份圖卡 | F12/F15，最新口吻裁示、真看圖、shorts時間線；不以style零error证明自然好聽 |
| C19/C20 | 「不想要額外花api的錢」／「到現在還沒有配套措施」 | F17/F18，訂閱fail closed／holiday與無人值守測試，不假保證quota無限 |
| C21 | 「我提了五次我已經發圖卡」 | F23，公開證據與program readback優先，不以receipt缺件抹掉已公開事實 |
| C22 | 「不需要再用vscode呼叫你們三個」／「我對程式碼一竅不通」 | F20/F22，Telegram既定推播＋可用非CLI回覆端；不能把工程CLI當本人唯一入口 |

## 本輪確認有效裁示與closure

權威pointer：`podcast/decisions/owner-rulings.jsonl`，其中owner_words_verbatim=false且無source_type為選項，有source_type為推定／更正，operationalized是記錄者解讀，不混成原話。僅靠status不足判效力，要讀supersedes與scope；本包`RULING-COVERAGE.json`逐列索引現存60筆並map到family，未把該索引當新的authority或已施工PASS。

- R039/R040：誰接收誰記原話，不改舊行或回填superseded_by；更正append與來源分級。R042 owner_rulings已由build-cowork-brief約1335綁定，workflow約198已要求先讀。不是「檔案沒有交」，仍要驗被消費的版本／scope與行為是否落實。
- R043/R044：AI品味範例不是本人詞彙，四拍是允許不是硬需求，不增加湊反轉／虛造證據的gate。
- R045/R049/R046：Claude有具體候選才提詞庫窄diff，Codex核歸屬／實錄，Code維護工具；R049不要求每集必提、不把binding完成加為新前提；看前兩集。F12/F21，R01子條款／consumer閉合。
- R050/R051：錄音日Codex全稿、維持既定review順序；16:20未ready延後／16:30目標／17:00上限，不能再說期限待選或降雙審求快。F01/F11。
- R052：Notion共同維護、各自入口不抄憑證，同頁sole writer，P3集頁仍走既有program。F14。
- R053/R055：Cowork週四六純雲端事後口吻品味建議，T−1採用；舊雲端主筆／手機推播不重啟。F21。外部schedule當前狀態仍待readback，不把ruling當已部署。
- R054：Telegram推播已定，HTTP200且ok:true、各channel重試、手機實收另驗。F22。回覆auth不是同一能力，需adapter實查。
- R056：RSS exact item證已播，不等逐字稿才series covered。F23；prior實錄供研究／回看仍需合法來源，covered不等研究驗收／曾人工聽校。
- R057/R058：週三地圖精簡Notion投影／原生同址更新；本人選甲容pending和人工修，不私加保證自动回最新版或後台全重試。F25。
- R059：EP≥62週三已就緒air-date市場不得仍昨天；Friday／已錄EP61排除；原話／recorded未ready判讀與當版resolver差異在B0列conflict，不藉新提案偷降gate。F08。
- R060/R061：P3 VM圖卡／正式族群榜必有episode觀點，EP62起verdict綁採用稿，data只是草稿。F26。
- R062：EP62一次自審/staged交Notion，非雙簽採用／完整recording-ready，不追填；其他集仍R050。F24。

## 對R1兩方的取捨，不替他們改原件

採納Claude指出漏R051/R046/R053/R054、非技術端、ASR公開交付不可偷刪、DEMO UI缺正式字段。Codex對current/legacy、voice filename與authority差異、通知lost-update、批次ownership／cursor也採納。

不採Claude「Pi沒shell只能唯讀」的全稱：共用facts與實際CLI分清Pi CLI／bounded worker，本輪CLI已真跑offline tests/hash。也不採把缺來源原話等同canonical需求不存在，或把公開/研究分線一律判為取消Notion；保留本人交付並分清文字校對/human review/授權。

不採Codex未批准的5/15/30分鐘ACK時限；其測試名已註明擬新增，不誤稱他偽造既有命令。Artifact直接作authenticated intake是本包排除的設計風險，不是Codex R1提出的方案（他只提投影receipt）。角色提名未ACK，stage與正式授權不假稱完成。

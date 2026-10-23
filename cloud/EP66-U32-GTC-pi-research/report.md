# EP66 U32｜GTC Berlin 獨立研究／編輯判斷

## 結論先講

**這集 EP66（10/23）就講，不整包延到下集。** 活動已結束，本週最有用的新增不是多念 GPU 規格，而是 NVIDIA 10/21 發布 DSX POD：把運算、配線、機架電源與液冷，提早在工廠整合測試，再送到準備好的場地。這直接補強本集「從零件走向整櫃、整廠交付」的研究理由。

**但 DSX POD 公告沒有指明 800V。** 不能寫「柏林證實 800V 已量產」，也不能把 Vera Rubin 模組化 AI 工廠等同八月的既有機房 hybrid power rack。兩條線能在「交付整合」相接，產品、場地條件與時程仍須分開。建議改論據、維持台達電／光寶研究名單，不據此升成買進名單。

對 owner U32 的直接回答可用：「這集先把柏林已公布、跟電源和整櫃交付直接有關的內容講清楚。下週三只追新增進度；電信和機器人留作後續產業研究，不硬塞進這集，也不保證下一集一定換題。」這是編輯建議，不是另一份整集稿。

## 研究身分、時間與邊界

- 本報為本次新對話中的 Pi 獨立研究判斷，不是 C08 程式 review，不開 I3、不代表 root／Claude 已採用或跨模型簽字。先讀既有兩方研究，再獨立核讀官方本文；不是宣稱對前輪結論盲讀。
- physical cwd：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`；P3；host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。共用環境 check PASS、revision 84；未做環境操作。
- 本輪僅獨立讀 **2 個官方頁**：下列 D、T；皆 HTTP 200，2026-10-23 **09:03:21–09:03:22 UTC（17:03:21–17:03:22 台灣）**。精確毫秒、URL、HTTP 日期、回應 bytes／SHA 見 `web-read-receipt.json`。
- 讀的是官方新聞稿全文，**沒有聽／看 keynote 影音**，沒有 ASR、FinMind、模型呼叫、IG 或新平台查詢。
- 保存 `*-official-visible-text.md` 為 HTMLParser 抽出的官方可見文字，含正文與 forward-looking 警語；它們是**原文文字衍生件，不是原始 HTML**。回應 body SHA 僅證明本次讀取指紋，完整 HTML 未保存，不宣稱 source-freeze／可逐 byte 重建回應。正文核讀 anchors 見下表。
- 根任務已核的 keynote 時間、rolling blog 結束狀態及八月／OCP 舊來源，本輪明標承接，不冒充本輪再次查證。舊 research memo、editorial-direction、同集 sources.json、MD／TXT 已讀；方法依 `podcast/editorial-method.md`、`podcast/voice-profile-奎叔.md §8.5`、`docs/ai-memory/claude-p3/ig-account-self-lookup.md`。
- fresh thread：本次新對話；runtime 未提供可核 thread UUID，故不編造，也未另派模型開 thread。交付接續只需讀本報與 receipt；root 可在既有交接補本輪實際 session ID。

## 本次可寫的精確事實／推論／未知表

「官方宣布／官方稱」是資訊歸屬，不等於第三方驗收。D、T 均發布於 **2026-10-21，GTC Berlin**；文內已完成事件未必發生在發稿當天。

| 項目與核讀 anchor | 已驗事實及事件日 | 可作的推論 | 未知／不能升格 | 可用白話 | 後續驗證 |
|---|---|---|---|---|---|
| D：`dsx-official-visible-text.md:56–66` | 10/21 宣布 DSX POD，為完整 Vera Rubin AI 工廠的 reference design；模組容器在交付前整合驗證 | 平台方把整體交付速度視為產品價值，研究不能只看單顆 PSU | 未列 800V、特定電源 BOM、現有機房相容性、量產驗收或產品售價 | 「先在工廠把整套設備接好、測好，再運去現場。」 | partner 的具體配置、電壓介面、責任分工與客戶驗收 |
| D：`:61–62,66` | 官方說運算、網路、配線、機架電源、液冷等整合工作移到製造場地；現場準備另行進行 | 跨系統整合、測試與售後可能成為差異來源；零件收入未必等比例增加 | 不等於單一電源廠包辦整座工廠；也不證明整合商利潤已提高 | 「競爭不只是哪顆電源效率高，還要看整套能不能如期交付。」 | 誰做總整合、誰承保固；良率、庫存、應收與利潤 |
| D：`:59–61` | NVIDIA 稱 **prepared site** 部署可由六個月縮到 **as little as 14 days**；場地電力、冷卻、網路等須先備妥 | 工廠預整合可能縮短現場工程 | 不是從零建機房14天；不是每案保證；無獨立實績分布 | 「場地先準備好，官方說現場部署最快兩週；不是兩週從空地蓋好機房。」 | 計時起終點、場地前置工期及首案實際投產日 |
| D：`:60,69,73` | 官方與夥伴合作，目標 **early 2027 worldwide delivery** | 可以形成 2027 年初交付追蹤窗 | 不是2026已出貨／已收款；不是每個夥伴各自承諾同日交貨 | 「目標明年初交付，現在先看誰能把時程做出來。」 | 公司確認的訂單、交期、驗收及收入認列 |
| D：`:68–69` | 正文生態系明列 Delta、Wistron 等，完整名單見下 | 台達與整廠交付題目有直接具名連結；緯創亦不能被漏掉 | 未揭各家角色、金額、份額、排他性；不能稱台達／緯創接獲某額訂單 | 「台達電和緯創都有被官方點名參與，但名單不是訂單金額。」 | partner 自己的公告／IR，核產品、客戶及商業階段 |
| D：`:69` 全名單 | 本份 DSX POD 正文沒有 LITEON | 只能說這份公告沒有列名，不能賦予負面商業意義 | 不知道是否參與次級供應、其他方案或後續案；不證明被排除／無單 | 「這份名單沒列光寶，不能因此說它沒生意。」 | 光寶自有平台、客戶資格、出貨及收入證據 |
| T：`airan-official-visible-text.md:79` | 官方稱 T-Mobile 已在 Bellevue 商用網路完成 AI-RAN 通話；實際通話日未列 | 從實驗室往真實網路前進的具體里程碑 | 一次商網通話不等於全網規模部署、普遍獲利或台廠量產訂單 | 「已在商用網路打通電話，距離大規模鋪設還有一段。」 | 站點數、覆蓋、採購、實際商用服務及經濟性 |
| T：`:80–83` | BT 規劃2027年 Birmingham live trial；DT 已做 Bonn／Oulu lab validation、計畫2027 field trial；Elisa 已做 OTA field trial，公告指向2027部署／商用服務；Orange 測試中 | 各電信商處在不同關卡，可用作後續產業地圖的證據分層案例 | 不能合寫「歐洲電信全面商用」，也無法統一歸成2026出貨 | 「有人還在實驗室，有人進現場，不能全算成商轉。」 | 分別查各業者 trial→deployment 的官方里程碑 |
| T：`:84,94–95` | 發表 ARC MGX 2U／4U 配置；Dell、QCT、Supermicro **will offer** ARC-ready servers | 電信邊緣運算帶出另一條伺服器供應研究線 | 未給交貨數量、收入、已出貨日；不能把這份名單當電源廠訂單 | 「供應商和配置公布了，實際交多少還沒說。」 | server availability、客戶部署與採購；不因公布就升級股票 |

**D 正文完整夥伴名單（不只標題六家）**：Anduril、Armada、Bull、Crusoe、DayOne、Dell Technologies、Delta、Eaton、Foxconn (Ingrasys)、GIGABYTE、HPE、Lenovo、Pegatron、Quanta Cloud Technology (QCT)、Schneider Electric、Vertiv、Wistron。

### 官方 URL 與承接來源的日期界線

- **D（本輪全文）**：https://nvidianews.nvidia.com/news/nvidia-introduces-dsx-pod-ai-factories-to-accelerate-europes-infrastructure-deployment
- **T（本輪全文）**：https://nvidianews.nvidia.com/news/nvidia-nokia-and-leading-telecom-operators-turn-networks-into-distributed-intelligence-platforms
- **keynote／活動（root 已核，本輪未開）**：https://www.nvidia.com/en-eu/gtc/keynote.md/ 。事件日 keynote 2026-10-21 11:00–13:00 CEST；展會10/21–22、workshop10/20。頁面精確發布日及 root 讀取 timestamp 未附於本任務，不填假時間。
- **活動結束（root 已核，本輪未開）**：https://blogs.nvidia.com/gtc-berlin-2026-news/ 。root 提供10/22「wrapped up」更新；整頁初始發稿日、root 精確讀取時間未提供。可據已核交接回答「活動已結束」，不聲稱自己核看所有演講。
- **八月 roadmap（沿舊 sources.json，不是柏林新消息）**：https://blogs.nvidia.com/blog/800-vdc-power-architecture-ai-factory/ ，發布2026-08-11；2026H2 hybrid power rack、2027 row power center 為規劃時程，本輪未重讀。
- **台達 OCP（沿舊 sources.json）**：https://www.delta-americas.com/en-US/news/delta-highlights-collaboration-with-nvidia-in-advancing-energy-efficient-800-vdc-power-and-cooling-solutions-for-ai-data-centers-at-ocp-global-summit-2026 ，發布2026-10-15；技術場10/12、生態系活動10/14依舊研究區分，非柏林活動。660kW及後級DC/DC是展示規格，不是交付實績。
- **光寶元件資格（沿舊 sources.json）**：https://investor.wolfspeed.com/news/news-details/2026/Wolfspeed-and-LITEON-Partner-to-Support-Hyperscale-AI-Data-Center-Deployments-with-800-VDC-Power-Solutions/default.aspx ，發布2026-08-06，資格完成的精確事件日未知。不能說光寶只有元件、沒有整機能力；證據只證明這一項 qualification。

## 正向支持、最強反證與同層比較

**正向支持**：D 正文明確把 rack-level power 和 liquid cooling 納入工廠整合，也具名 Delta。這比只靠八月的電壓路線圖，更直接支持「本週值得研究整體交付能力」。供應鏈問題可從「電送不送得進去」再往前推到「誰負責把運算、電、冷卻一起驗收」。

**最強反證**：新事件可能強化整合需求，卻**沒有證明價值由整合商流入台達／光寶的800V營收**。DSX POD 是不同層級的 reference design，沒有揭露800V；多家競爭、整合責任與成本也可能使營收增加而利潤不增。工廠預整合還可能把議價權留給總整合商，並不能只憑 POD 整體市場空間推電源廠收入。這些是待驗反向機制，不是已發生的負面財報事實。

| 比較層次 | 台達電 | 光寶 | 本次判斷 |
|---|---|---|---|
| 本週新增平台連結 | D 正文具名生態系夥伴 | 本份 D 未列名 | 台達新增「具名平台合作」證據，但不等於勝出訂單；不對光寶作排除推論 |
| 已有800V證據 | OCP 整合展示，配置較完整 | Wolfspeed 對其 sidecar／rack PSU 的 SiC qualification | 比的是可核公開里程碑，不是全部產品能力，更不是用功率大小決勝 |
| 下一關同尺 | 客戶資格／驗收、出貨、產品收入、成本及現金回收 | 同左 | 客戶、平台、認列期間須對齊；不要求每家公司必然公開細項，未揭露就標未知 |
| 研究與投資順位 | 可維持解說主角，理由新增平台具名合作 | 維持必要同層比較與反證 | **維持研究名單，兩家不憑本事件排投資高下**；沒有同期間財務、價格期待與估值比較，不足以證成勝過現金 |

需修正的論據是「本週只多了OCP展示」以及「800V直接推成整廠收入」；不需因名單有無就刪掉光寶。舊 memo 的2026Q4–2027Q1近期交付是假說，不因D公布就算驗證；D的early2027也不能自動覆蓋光寶的不同產品線。

失效／未升級分開：10/29、10/30若只有願景，是這次沒有新增商業證據，不是沒訂單；若公司明言相關產品延後、客戶未驗收或利潤受壓，就具體修正近期增量論點。原研究承諾的季度檢驗窗照留，不重設歷史承諾來迴避驗證。大盤漲跌不替代任一條公司證據。

## EP66（10/23）與 EP67（10/28）的分配

### EP66：本週先答 owner，取代舊段重述，不再加一堂課

建議在第二段既有「為什麼這週講電源」的位置，**約2.5–3.5分鐘、三個自然段**：

1. **20–30秒**：活動已結束；本集先取電源／整體交付相關公告。舊八月roadmap縮成一句背景，不再拿它當本週突破。
2. **70–100秒**：D的新事實：工廠預整合、prepared site及最快兩週的限制、early2027是目標；這為何讓「交付」比「只看規格」更重要。800V沒有在D中揭露，口播把兩條證據的連接說成研究判斷，不說成NVIDIA已驗證。
3. **60–80秒**：台達具名、光寶未列不等於被排除；沿原有整合展示／元件qualification差異，留下兩家同尺的下一關。10/29台達、10/30光寶法說仍是往後查證，不預寫答案。

篇幅是編輯估計，不是 gate 上限。用這幾段**替代**目前冗長的「八月→OCP→三次重述展示非營收」，不在原段上堆加。理想電流算例至多一句背景、不再重算；夥伴全名單、ARC縮寫、機器人產品名都留研究包。本集不要承諾「下週三公布兩場法說結果」。

**U30另留真正篇幅**：EP64「下週誰先表態」五檔逐筆回收，不能被GTC擠成只有CASH或族群平均。本輪不重抓IG、不認定卡面已公開，不把先前memo的暫算當正式開獎。待另一張真Claude純讀票交回公開母體與核對結果，root／主筆再逐檔對原主張、原窗口、結果及是否改判；公開證據仍缺就如實標明缺哪一層，不推定五檔已公開。**親代是EP64，不是EP65**；EP65已錄／發布不改。本人10/21後無新交易照留，不重開交易確認。

### EP67：只承諾研究入口，不硬排題目

**第一優先檢查**：截至10/28寫稿截點，DSX POD具名夥伴有沒有新增自己的交付配置、分工、客戶驗收／交期或商業條件。最具體問題是「誰交電源、誰交冷卻、誰負責整廠驗收，是否已跨過reference design？」這是下一步查證清單，**不是聲稱已有待發布公告**。

- 有實質新增：用約60–90秒交代相對EP66哪一關改變，再依原月度產業地圖主線安排；不能只重新念14天、2027和660kW。
- 沒有新增：一句「商業交付證據尚未新增，研究判斷維持」，回到既定產業地圖；不強迫再做GTC主題。
- **電信是有證據的候補研究，不自動指定為EP67整集題目**：T可供研究「商網通話、場域測試、實驗室驗證、量產供貨」四者差別。要升主題還須補營運商／server partner原件、需求與經濟性、具名同層比較，以及相對既定課題的採用理由。本輪未完成，不能代排新課。
- robotics僅作待研究方向；本輪未讀其專屬公告，沒有足夠原件交主筆展開，更不能以產品發布推台股受惠名單。
- 10/29台達、10/30光寶法說都在EP67之後。EP67只能列將問什麼；結果留給**會後**有真實原件、又值得改判的節目。若是10/30節目，是否趕得上當天下午的光寶資料，要看實際截點，不先保證兩場一起回顧。

## 給 root／真 Claude 主筆的一次窄補交接

只需拿走四項：①本週即交代柏林活動及DSX新增；②800V與DSX不可畫等號；③台達具名但非訂單，光寶未列不等於出局；④EP67有新增才延伸，兩場法說結果在它之後。採用與否由原主責／真Claude在既有內容流程決定，不在這份研究票另建簽核。

本輪只寫本目錄；沒有修改EP66、EP65、歷史、code、evidence目錄、Git、role、guard、預算或registry。報告與收據 SHA／bytes 另見本目錄 `delivery.json`（不對該檔自我雜湊）。未完事項只有：root接回U30公開母體純讀票、主筆採用並通讀受影響章節；後續研究按上述條件進行，不再回這張已交付研究票擴張工程。

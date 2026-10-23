# U33 稿後遺漏調查｜獨立 Pi

## 結論

**可採用：把「已知該回收的責任」交給現有程式比對、把「為何重要及如何說」留給編輯；不要再用包完整、CASH、四問完成或 lint 綠燈代表內容完整。** 本案可定位五項 material 斷點，不能證成「只有兩個 RSS」是唯一根因，也不能證成正式 runner 把週三實錄誤當週五親代。

本輪是調查與改善提案，**不是實作、C08 R1 複驗、EP66 重寫、正式驗收或 Claude 簽字**。只寫本目錄，無網路／FinMind／ASR／模型／新 agent／VM／Notion／安裝／CI／Git 寫操作。未讀另一真 Claude 本輪 U33 調查。runtime 未提供本對話 threadId；不借用工單裡其他 Pi thread。等待 root 帶回 Claude 結果後於同 thread 比對。

### 身分與證據讀法

- physical cwd：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`；host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`；P3；HEAD `6c350ddb185153c313fa5bfd311a895189ecdf83`。shared-context check `PASS`，revision 84，state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`。共用頁現況優先於入口歷史 VM 用途，未操作任何 VM。
- 以下 `E/`＝`podcast/review/ep66-recording-2026-10-23/`，`S/`＝`podcast/review/system-completion-2026-10-23/`，`T/`＝`podcast/tools/`。所有具名引用可由 `source-receipts.json` 查 exact path、bytes、SHA256、讀取時間；JSON 引用以 pointer／array path 條件定位，不複製 80 份原料。
- 舊稿固定取 Git `92401742b1d5d83d8e74c8238ddb2988935ffa56:E/ep66/broadcast-script.md`，不是拿現稿倒推舊稿。當前正文 SHA `d3ab6503929234193c50a59be87dedbb021ad4164adf5bd9131267045fe98387`；當前來源 SHA `e11db2bf41dd9bc95108c301704aeb20a660c30e6bdaf8148cd1bbd528f98d6c`。
- graph 已核 `jcv-podcast-temp-review` generation `2026-10-07T03:37:38Z`，五個指定 code path 均 `excluded/not_tracked`，`podcast/tools` excluded subtree。故本輪採 source／定點 rg，未重建 index；空圖不能證不存在。
- U33 原話依 `S/requirements-U33-U35-new-owner-instructions.json:/rows/0/quote`；原施工依 `docs/superpowers/plans/2026-10-23-podcast-desktop-completion.md` C03–C06/C14/C15 與 U30–35。U35 R073／Skill0.4.2 是內容規範改善，**不是本調查的根因修復**。

## 一、真鏈路：哪些確實接了，哪些本次沒走

| 節點 | 真 source／input 與 consumer | 本次證據與界線 |
|---|---|---|
| 正常新聞 producer | `T/run-cowork-handoff.mjs:235–256` 研究 prepare → `prepare-cowork-materials.mjs:264–316`，財務／市場歷史／MOPS 文件／新聞；後者以 `collectResearchNews` 收 RSS，`supplementalNews` 才帶額外來源 | 有真 caller，不是只讀規則推定。handoff 的 argv 沒有 supplemental config；materials CLI 支援 config/path SHA（366–383），不能由「支援」推定正常排程已配置或當次呼叫 |
| 新聞資料邊界 | `T/collect-research-news.mjs:21–25,477–621`；helper `lib/research-news-sources.mjs:24–40,94–176` | RSS 原件只取當次 feed 可見條目；日期未知隔離、未來／取得後／超過14日排除；股票代號只作 related tags，**沒有以不在追蹤股刪 RSS 條目**。完整本文不是 producer 工作。supplemental 是受治理 TaiwanStockNews、按股票／日期 pin 或有界取得，非官方全球重大事件日曆 |
| 正常 brief／author | `build-cowork-brief.mjs:1105–1165` 綁新聞 raw、日期、補充來源重算；`1568–1625` 分 wed/fri；`1462–1519` 分親代實錄；`run-podcast-author-job.mjs:306,382–392` 真提示傳公開回讀及週五義務 | 正常流程有來源 binding／dispositions 與明確週五規則，不能說完全沒設計；也沒有證據表明本次 manual 實際跑過這條正式鏈 |
| **本次 manual producer → packet** | `S/ep66-source-readback-probe.py:12–74` 明列 queue 與 refs 遞迴；r2 probe 明列市場/raw補件；`E/packet/source-manifest.json:/files,/gaps` | 80 檔是 `ep66-manual-cloud-author-input/v1`；methods 每筆 scope 明寫 `manual author context; not formal frozen brief`。`files` 未列 `research-news.json`、兩 phase brief／source-freeze、roadmap／curriculum／series-state、publication-confirmations。這證明**留存包未帶**，不證明正式機器沒有那些檔；20 gaps 另存，不是80份已含全依賴 |
| 研究 → 編輯方向 | `E/research-codex.md` 八 URL、`research-claude.md` §2/§5、`sources/source-receipt.json:/network_limitation,/web_sources`；`editorial-direction.md` | Codex 截至10/23約12:55+08；Claude receipt 12:55–13:05+08，只搜尋摘錄、無 primary 本機實開。兩 memo 有研究與反例，未形成 GTC 回收；方向選800V既有機房／OCP／下週法說。不能把「SHA80/80」理解成已做當週重大事件覆蓋 |
| 方向 → 主筆 → 自審 | `S/claude/ep66-author-work-order.md:3–17`；`ep66-author-R1-work-order.md` 必修2；`E/ep66/candidate-review.md:121–127` 歷史四問 | 方向及工單主動限縮為800V題；五檔缺公開證據不判，R1更明寫「不補念」。初稿／舊稿沒有五檔、GTC。這是實際內容指令鏈，不是假想正式 caller |
| recording／release consumer | `T/check-cowork-staged.mjs:148–198,324–350` → Friday固定單元／當版自審；`check-recording-ready.mjs:218–225` → `lib/recording-ready-check.mjs`；`run-podcast-delivery-job.mjs:805–887` gate 後才唯一錄音版／Notion | 本次 candidate-review:115–119 與 acceptance 明載未跑／未通過 formal；因此沒有「已被正式 READY 放行」的證據。release 的圖卡／published proof／正式結算另驗，不倒灌成可讀 manual 稿的所有前置 |

### 課表是否有讀到、必須接事件嗎？

`industry-map-roadmap.md:9–18,39–45` 是 provisional 月／週三研究與供料，並非全球事件保證；`build-cowork-brief.mjs:1568–1625` 只有 wed 分支呼叫 `resolveIndustryInputs`，fri 綁 calls／reveal／verdicts。`run-cowork-handoff.mjs:242–247` 的 industry-map-week 也是 wed。本次80包只有方法，不含課表三原件；主筆工單不列那三份為獨立必讀。**未取得本次實際讀課表收據；不可聲稱已讀，也不能只因AGENTS叫讀規範就說讀過。** 現有 reader 解決「當週合法採用／三把尺／資料日」，不等於「當週重大活動與主題已核對」。是否該納入 GTC 是編輯判斷；與選定 AI 電源題高度相關這一點，在 U32 後的已核補稿得到具體支持，但當初為何沒查、是否被題目限制壓掉，沒有查詢紀錄，仍只能是假說。

## 二、最多五項 material 原因（強度與反例分開）

### M1｜包的完整性取代不了研究 coverage；manual 投影沒有保留新聞／事件供料閉環

**已證斷點：** producer收集本來就是有界原料；manual queue 專注行情、前集、主線、MOPS與raw依賴，80 manifest 未帶正常 research-news／當週事件處理紀錄。Claude 原 memo 首行強調80/80一致，真正能保證的是資料未變，不能保證重要事件已被找出。新聞 `complete` 在 collector:614–621 明確只指 feed／補充取得完成，不是新聞全面性。

**不能證：** 缺少當時 RSS raw／coverage receipt，無法判 GTC 是 feed根本沒報、滾動feed已擠掉、日期被隔離、抓取失敗、或到研究者才漏選。14日窗包含10/21，故不能直接說時窗太短；related_stock_ids也不是RSS篩選器。當前 C03 code 還含本輪新增能力，不能倒填成92401742當次已執行。

**material 性：** 重大事件進不了明確輸入／待查責任，主筆與 reviewer 只能在已交接資料中檢查真假。**反例：** 兩個RSS若都有事件、研究者確有primary與回收，仍可能完整；加十個RSS但相同漏選／未交接，依然會漏。

### M2｜研究／編輯收斂沒有留下「已知事件採不採」的可追責結果

**已證：** `research-codex.md` 的來源是8/11路線、10/15 OCP、8/6元件驗證等；編輯方向和主筆工單繼續此線，舊稿:49–65 以「為何這週」回答OCP＋下週法說，未提已結束柏林活動；研究與初版四問也未提出GTC缺口。這可定位為研究→方向→主筆→review持續漏回收，不只是 formatter 遺字。

**假說：** 主題過早鎖定／不自行換題的責任邊界，可能讓即時研究只朝已選切角補證；但沒有真search logs／閱讀歷程證明因果，不指控作者明知後刪除。也沒有已驗證的原週三課表 GTC 事件 row 可用來證明「到期義務已被違反」。

**反例：** 不應每個大會都強迫入正文；若官方只有重述、與當集判斷無關，可具名不採。必須核的是其與本題的關係、理由與證據，而非 keyword 出現。U35同業／歷史比較是敘事品質軸，不會自動解決「未發現事件」。

### M3｜五檔已在研究交接，但「不得誤判」被收斂成「不進正文」，CASH回收於是成為可見替身

**已證因果鏈：** packet保有五calls／contracts；`research-claude.md` §5 甚至暫列五檔中獎（但錯用價格指數，不能採其判決）；`prior-debt.md` 已逐檔分開CASH與五檔，正確拒絕未證公開即宣判。接著 `editorial-direction.md` 回顧第1點只要求可核CASH、五筆不判；主筆工單沿用，R1必修2明寫「五未公開calls不補念」。舊稿:35–49遂只有現金／組裝比較、鴻海／穩懋／2550及Q1零檔，五檔完全未點名。

這不是五檔原料完全沒收，也不是人忘記公司名字；**具名欠帳被保留在內部、但交付責任沒有以未解狀態留在正文交付完成線上**。避免錯判本來正確，錯在可讀候選與U30完整回收的差額容易被「開獎段存在」掩蓋。後續根據補稿 acceptance 仍不能說U30已完。

**親代語意已核：** `parent_published_calls` 是上一週五EP64；`parent_friday_transcript` 是該週五實錄，optional缺件不換別集；`prior_actual_transcript` 是播出前最近已發布實錄，通常週三，只校口條。author:382 明說三者界線。本次實際EP66正式brief未留存，**沒有證據證成正式resolver錯綁EP65**；不能把「最近週三」說成已證根因。

**反例：** 為了不漏就把五檔全補「中」，會把公開母體、還原報酬和窗口缺件藏起來，是更嚴重錯誤。正確做法是五項責任持續可見、缺哪種證據逐項可定位；可讀manual內容仍可先交，但不能叫完整U30或正式可錄。

### M4｜公開回讀與欠帳是不同權威；consumer存在不代表manual取得公開母體，production debt producer仍缺

**已證：** `public-release-context.py:111–139` 本地逐圖SHA驗證；154–285讀publication-confirmations、處理新舊／撤回，最多取3篇；287–367真抓RSS/profile/已知URL、只讀caption，不下載carousel。profile讀成也不等於已列最新單篇。`run-podcast-author-job.mjs:81–87,776–814` 有真capture/cache consumer，306送模型；本次manual packet無該當輪readback／confirmations。不能由正常caller存在冒本次跑過。

`S/cloud/EP66-U30-prior-call-audit/audit.md` 已核 frozen 五筆的 published_at=null、URLs/versions空、FROZEN註記；這是缺可驗公開版本，**不是未發布證明**。本機卡SHA不等formal assets也不等於已宣告publicassets：沒有同版公開proof，就不能硬指母體。`scan_biaotai.py:3260–3350` 真 consumer 另有 exact ledger／經核圖卡proof，必須維持分層，不把caption或檔名當等價。

`S/cloud/C05-C06-R1-root-source-acceptance.json:/remaining_dependencies` 明留 `PRODUCER_NOT_CONNECTED`；`build-cowork-brief.mjs:1001–1008` reader只在 `forecast.previous_review_ref` 已宣告時綁manual prior-debt。**已有reader，不是canonical production producer已接**。R1關閉三個反例及synthetic完整brief，不是本案正式來源／公開五檔／欠帳到端完成。

**外部因素有實證但非全部根因：** Cloud IG於10/23 09:00:48Z CONNECT403、0 IG bytes；本機已有429背景與Chrome0 DOM／OpenCLI未連線。均不能推論沒發布。相關401不代表VM掛掉，亦不授權本輪登入、操作VM或再向本人索帳號／貼連結。已知入口固定 `@jiucaivoice`。author:306尚有「精確請本人給貼文連結」舊fallback，與本案U31不符；這是未來應收斂的consumer提示，不是證明本輪真的再問過。

### M5｜四問／schema／provenance／lint各驗不同事；manual未走正式gate，且名字／marker也只能驗形式

**已證：** `editorial-method.md:180–187` 明講機械只驗形狀、SHA、anchor、blocking findings，不認證有深度；`candidate-review.md:121–127` 原四問對當時範圍自答，不是事件完整性獨立審核。`check-cowork-staged` 研究主要驗heading、寫稿才接fixed units與self-review。Friday helper:80–120讀五calls、非空身分；174–178只逐名在第二段出現，event marker還要求20字，**未驗逐檔原尺／結果／語意深度或全球事件重要性**。

本輪唯一小offline probe：`probe.mjs`、原 `probe.stdout/stderr/exit`（exit0）。對Git舊稿、真五calls與真Friday helper，以明標synthetic空榜／空事件隔離：原稿確報五檔漏開獎；第二段只加五個名字，該項issue就消失，其他issue仍在。**這不是全gate PASS，更不是runtime／formal測試**；它直接反證「姓名都有了就等於完成逐筆開獎」。

正式 recording consumer會再驗日期、持倉、來源、producer checker mapping、當版delivery evidence等；本案明載沒通過，故不是把漏稿經正式READY交付的已證事故。只改更嚴keyword或新欄位非空，無法補足M1–M4。

## 三、最小改善範圍：合回原包，不另建課表／平台／提醒層

以下是**提案，不宣稱已有runtime**。實作前由原owner核最窄diff／原schema相容範圍；不借本調查新增工程I3，不增加r0→r1或integration預算。不變guard、source/freeze權威、subject/nonce、角色、模型限次、人真交易與已錄保護。

| 原包／現有落點 | 具體最小改動與程式／AI分界 | 採用理由；不採用的替代案 |
|---|---|---|
| C03 `prepare-cowork-materials → collectResearchNews → researchNewsReceipts` | 讓**真入口**沿既有config治理明示實際來源／查詢窗／取得時刻／gaps，packet投影保留同一來源收據而非另抄抓取器。`complete`只呈現transport；RSS／TaiwanStockNews／MOPS／官方人工補讀各自列範圍。未配置 supplemental 要顯示未配置，不冒0筆=無事件 | 可機械重算source鏈及範圍；不採RSS擴數、強開週五FinMind、用new keyword補重要性。原正式來源抓取權限另驗，本輪不開 |
| C04/C05 既有來源／event-forward-register／研究memo／編輯方向 | 在原事件研究與選題責任裡，先把**已綁定已知事件與到期承諾**和本週cutoff對照；由程式列到期／已結束仍當未來／尚無處置的項目，AI定點核官方並在原review說採用／不採／待驗、原句與理由。課表仍同一curriculum，週五只取相關既有脈絡，不把週三所有教學項硬變週五必講 | 程式不能從不存在的事件row發現全世界大事。對來源外未知事件仍由研究owner做有界當週研究；沒權限就具名待查。拒絕自動排行新聞重要度／每會必講／覆寫已播排程。若現event schema不能表達此狀態，先於原C04/C05交窄契約差額，不假裝現成runtime有這欄 |
| C06 `forecast.previous_review_ref → previous_review_context`、calls／contracts／publication proof | 補**canonical production producer與真caller**，從已核原前集來源投影未完責任到同一brief/dispositions/review；五檔按call_id保留，CASH另帳。公開待驗不能刪成零義務；producer與reader需以相同exact source、episode、日期、evidence kind驗證，不把manual memo自稱正式actual | 解已知 `PRODUCER_NOT_CONNECTED`，不另建debt ledger/service；不偷改scan的public authority或修原發行。IG固定帳號及已存合法來源入口，移除要求本人重貼的consumer fallback；外部失敗保留raw負回執而非再問同題 |
| C04/C06/C15 既有brief/dispositions／authorContext／四問／review_issues | 同包把義務集合與實際研究／正文處置對照：每個前集call、到期事件有原來源、處置和本稿anchor或不採理由；程式只驗集合不靜默消失、當版anchor及未解issue有傳到state。獨立編輯核原尺／期間／內容深度／重要性，不以名字或欄值代簽。四問不增第五張表；把缺項入原 `blocking_findings`／review issues | 最小複用既有review/state契約。若要機械解析處置，須原schema小擴充與caller測試，而非只新helper／prompt。不得把所有缺actual都升成新硬blocker，不改原optional／錄前錄後界線 |
| C14/C15 既有staged checker、recording gate／delivery state | 用相同機械檢查供manual快稿的唯讀診斷，報「內容可讀／U30未完／formal BLOCKED」並列原差額；正式delivery仍走原gate與原版簽核。已知必需輸入／重大未解內容issue阻擋正式完整交付，不把只缺卡、ASR回看或傳聞精確引句當所有manual正文的阻擋 | 可先讀稿而不冒完成。拒絕另開通知timer、容錯放寬公母體、先送正式可錄後補驗、重置模型預算 |

### 正反驗收（納入原C14矩陣；本輪未執行）

1. **來源與coverage（C03/C04）**：正例用有合法發布日／取得日／raw的當週官方事件，真producer→brief builder→checker→authorContext同SHA可見；研究不採則真review有原文理由。反例：feed取得完整但沒有該事件、日期未知、轉載雙證、舊公告當今日、supplemental未接caller，必須顯示相應限制，不能稱事件全覆蓋。保留「只有兩RSS但研究完整」與「多RSS仍漏」反例。
2. **事件時態（C04/C05）**：正例已結束GTC在原事件脈絡有採用或具證據不採，不強迫改投資排序；EP67後續仍是未來追蹤。反例：把10/21–22當下週活動、只加GTC字樣卻無新交付內容、把prepared site最快14天當任意現場兩週／early2027目標當已交貨、800V輸入介面等同八月產品量產，內容互審須退。精確引句／公司範圍不明仍待驗。
3. **五檔與親代（C06/C15）**：正例同一真EP64公開母體proof＋原profiles＋合法窗口／還原報酬／TAIEX total-return，由原producer重算五row，brief與review逐項讀回，正文有本週結果及判斷；CASH另列。反例：EP65 actual取代EP64、CASH1/STOCK0吞五檔、價格指數代報酬指數、PNG SHA不符硬宣publicmother、429/403當未發布、只名字／只下週觀察，都不得結案。
4. **真 glue（C06/C14）**：正例不是手填fixture ref：canonical debt producer實輸出→forecast caller宣告→真builder/checker/context→當版self-review/delivery issues/state，exact source一路可讀；合法缺actual維持原optional並有明顯gap。反例：只有reader／helper、outer正確inner錯集、body/cache漂移、raw錯SHA、刪一個call或未解issue後看似完整，都拒絕或保持具名待驗。不重開已關三R1反例票，只沿用其證據再驗必要新差額。
5. **交付及人權限（C14/C15）**：正例同版內容審核與原recording gate、合法release窗各留證據；不缺原料時manual可先讀。反例：內容可讀冒READY、只有卡未齊卡住稿、因缺ASR假造實錄、補本人交易、改window／attempt／nonce拿新模型額度、重寫已錄EP65，一律不准。

## 四、完成線、回退與精確外部缺口

### 現在可接受／不可接受

- 可接受：本調查定位的歷史斷點及上述最小提案，供root與Claude討論合回原16包；唯一probe只是名字檢查反例。GTC／U35補稿已由root依935ca7接受manual內容，依 `E/ep66-U35-root-content-acceptance.json:/decision,/content_review`，不是本Pi重簽內容。
- 不可接受：U33已優化完工、C03多來源已正式可用、C05/C06整包Done、U30五檔完成、EP66 system recording-ready／正式切換。當前 `owner_adopted/recorded/published/system_recording_ready/formal` 均非本輪可代填。
- 正式完成必須：原owner採用具體差額→在原包預算內實作與當版獨立反證→真producer/caller/inputs鏈正反通過→既有CI／staging／手機／正式pin、必要來源權限、合法窗口與rollback證據→一個真未錄集走原author/review/recording/release消費及自然交付讀回。各層分列，synthetic或單一suite不代正式；本人採用／交易／錄音／發布仍本人決定。

### 外部／留存缺口（不能靠本輪offline補齊）

1. **U30公開母體**：@jiucaivoice EP64當時單篇permalink、caption、發布時間、完整carousel與exact同版ledger/assets proof仍未得；Cloud transport需合法可讀環境／既存已驗入口，由原owner補，不問本人帳號或重貼。公開來源失敗不能認未發布，來源權限不由本Pi擴張。
2. **U30數據與正式窗口**：Q2/Q3加權報酬指數、逐檔還原報酬原raw／合法reveal，以及EP64→EP66當次definition／正式結算仍缺；10/23休市與穩懋舊窗矛盾由原calendar／settlement authority處理，不改歷史issuance來湊綠。
3. **C05/C06真來源閉包**：EP64九refs之MARKET exact bytes未回收，歷史metadata證 `exists=true,1741145 bytes,SHA 0ddf1a36f600b2cd6857cc8f3fe86912e4bc5089f868b0b36988194e94f877c6`，`ENTRYPOINT_NOT_RETAINED`，不是原件不存在；strategy closure亦不得stub。canonical prior-debt producer未接是工程glue缺口，不是外部網路可替代。
4. **歷史診斷限制**：當次EP66正式brief/source-freeze、RSS raw/coverage、研究search及讀課表原始收據未在本次80包取得；因此「GTC到底在哪次抓取／篩選被漏」不能進一步精確歸責。需要當時原件才能升格假說，不能新抓今日RSS還原歷史。
5. **U34原話／來源層級**：專屬稱讚、四個月、一次七台exact原話仍未核；官方prepared site六個月→最快14天、early2027目標與800V輸入界面按root既有委派回執保留。`sources.json`引的 `cloud/EP66-U32-GTC-pi-research/` 可見文字在本worktree定點路徑未得，這裡使用已留sources／native及root acceptance，未假裝本Pi讀到raw或重新上網核。原初研究時網路受限亦不等於事件不存在。
6. **實錄／正式交付**：EP65 actual、formal未完來源／發行、必要真runtime與通知讀回照原帳保留；DRAFT、RSS description、Notion文字不升actual。缺ASR回看可提示而繼續內容，不能全面新增阻擋；正式原有必需依賴仍不放寬。

### 回退

本輪無產品修改，無需runtime回退。root若不採用，只保留本目錄及不採理由即可。日後實作需以原包最窄source/test差異與before/after pins供root回退，回到原合法producer/consumer；不reset共享Git、不刪raw／manifest／舊review／public負回執／source-freeze／marker／guard／usage history，不回寫已錄或已發布事實。來源外界仍不可用時回到「manual可讀、具名未完、formal不宣稱」而非CASH假完成。

### 待與Claude討論（不代簽）

請root帶回真Claude對同一組inputs的差異：是否找到當時GTC已出現在某份raw卻被篩掉的原件？是否有本次讀課表／public capture的收據？是否認同「不判五檔」與「五檔義務消失」必須分開？若有更強證據，以exact path/line/SHA修正本報假說強度；若只是建議加RSS／規則／欄位，先要求真caller與反例，再決定採用。未取得差異前，本報只代表獨立Pi意見。

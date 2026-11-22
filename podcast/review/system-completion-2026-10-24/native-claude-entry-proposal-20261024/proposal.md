**不用另建手機登入站，只登入原Claude。**

手機可使用原生 Claude／Cowork 對話讀稿、提問及回覆修改。正式採用在施工期暫沿本人原有的主控確認通道；日常完工目標是在Claude內真本人確認，仍缺可由server獨立核對的本人回執。P3程式負責供料、收原件、檢查及採用；這是接線提案，尚未建立排程或接通整個閉環。

狀態：`PROPOSED_NOT_SOURCE_NOT_SCHEDULED_NOT_DISPATCHED`。本票只寫本文與 pins；0產品/source/tests/refs/Cloud/Pi/VM/外部寫入。使用者對「原生排程＋手機互動、同時一writer」或「嚴格原聊天室手動＋提醒」的選擇仍待回覆，不代選、不建立新 Claude session。

## 已完成的設定與官方能力

本人原三步設定，以及原對話私人 Drive 的 echo 往返 **16 checks 已完成**；不要求重新安裝、登入、連接或重做 probe。echo479B／readback365B及Drive原生metadata是已驗窄證；同帳號／原對話的獨立機器identity仍按實際可見欄位分層，不把ACL當Claude登入者證明，也不把缺欄位當設定失敗。

Root本輪實讀後提供的官方摘要：Cowork雲端排程可在電腦離線時執行，但**每次run各是獨立session**；不保證下一次回到原聊天室。[排程官方說明](https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork) 原生Cowork可在web／mobile開啟同一次session及其files，所以可接著那次run互動；不是宣稱所有舊聊天自動變成Cowork。[跨裝置官方說明](https://support.claude.com/en/articles/15520349-use-claude-cowork-on-web-desktop-and-mobile) Drive connector支援讀檔及save/upload生成原件；本帳號的基本往返另已有上述probe，仍不等於真集數收件接通。[Google Workspace官方說明](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors)

本子票沿用Root摘要，未另登入、browser操作或創建排程；不增添官方未提供的push通知、指定舊thread續跑或手機背景常駐承諾。

提案流程；虛線是尚待接線，圖中沒有宣稱已完成閉環：

```mermaid
flowchart LR
  P["P3 真當集來源包"] -. "私人Drive交接" .-> C["原Claude/Cowork 看稿與改稿"]
  H["本人手機"] <--> C
  C -. "raw3回收" .-> S["隔離候選與原lineage"]
  H --> U["施工期暫行：主控對話本人指名採用"]
  U -. "核本人真指令及同版" .-> A["既有採用／完整錄前gate"]
  S -. "同lineage接線" .-> A
  A --> N["既有Notion writer同頁讀回"]
```


## 兩種入口，沿同一份來源及額度

| 選擇 | 主持人的日常使用 | 接線責任與限制 |
|---|---|---|
| 原生排程＋手機互動 | 看該次Cowork run，直接討論稿件與修改；無需每集搬檔、算SHA或跑checker | 排程先讀本次合法packet／缺件狀態；尚未有單一writer接線前只讀回報，不自啟寫稿。採此路線後，每次run仍帶同集原packet、方法、固定lineage及剩餘額度；不能假設繼承原聊天全部上下文 |
| 嚴格同聊天室手動＋提醒 | 在已完成三步的原製稿對話繼續說「現在開始做Podcast」或回覆修改 | 主筆手動留原thread；排程只能另run檢查／回報，不能宣稱回到舊thread或向舊thread自動送訊。提醒管道／時段另待選定，本票不外送 |

同一集只准一個內容writer。原生主筆若被選用，既有本地Claude CLI不能同時產第二份稿；角色選擇須在原入口／producer調度先落實，不能只靠交件後cap拒絕來避免重複模型呼叫。原生聊天討論不直接改canonical，正式新稿仍受原r0＋唯一exact-parent r1限制；換session、packet、request、output root均不重買。

若採排程新run，原D1/D2「同原web對話」不能假稱已滿足；新session的identity／上下文交接屬本提案，須依本人所選入口受審接回真packet、方法與固定lineage。嚴格原聊天室手動路線保留原驗收。

## 真producer→consumer可復用什麼

| 階段 | 現有契約／真入口 | 本提案如何使用 |
|---|---|---|
| 上游供料 | `run-cowork-handoff.mjs` 的research/check/writing prepare；真author guard內的`freezeResearchSources` | 來源由原registry選合法當集，保同版brief、method snapshots、研究及required inputs。需要「供料／凍結後交native且不續啟本地寫稿」的受控接縫；不私造freeze |
| 唯讀就緒 | `inspectWebNormalSource` | 真`SOURCE_READY`才交包。缺研究／freeze／錄後保護／日期不符原樣停，不改now、registry或重開EP65/EP66 |
| 固定authority及packet | `provisionWebNormalAuthority`是獨立controller受控入口；`exportWebNormalPacket`＋`readWebNormalPacket` | 原A由真physical repo/podcast推得，缺合法binding仍WAITING；export須明示enabled，僅repo外隔離副本。manifest列的全部原件逐件bytes/SHA驗回，不裁掉來源或假設可解ZIP |
| 私人Drive運輸 | 已成功probe的現有upload／metadata／raw-download能力 | 原private exchange下按真packet分目錄；controller保存真Drive IDs→packet paths mapping。Claude讀完整source／method，回原件定位及source-read收據；controller獨立下載核bytes。Drive不是另一個authority或自動queue |
| 原生稿件回收 | `RAW3_FILES`＋`stageWebNormalRaw3` | 恰`broadcast-script.md`、`title-and-description.md`、`candidate-review.md`三原始UTF8檔。自審散文、四問anchor、lessons、時間與findings由Claude真填；程式只補既有完整性及merge/envelope，不代簽 |
| 候選／lineage | `stageWebNormalRaw3`→`readNormalLineage` | 成功只`CANDIDATE_STAGED_FOR_REVIEW`；exact重送`NOOP_SAME_INTENT`。固定subject=episode＋air_date＋slot＋normal-author，保reservation/context/raw3/derived/journal；新session不另counter |
| 採用／交付 | generic `cowork-inbox/1`、既有writer guard／transaction／checker、delivery／recording-ready／Notion程式 | 只能復用它們的受控採用機制；尚需把同一web lineage／cap／receipt接入，不能直接複製raw3進舊inbox繞過。本人採用取捨保留；Notion仍由podcast程式寫同一頁並全文讀回 |

上述名稱是**已存在的API／檔名**，不是新的排程CLI、服務或可信actor。原生Claude不用拿P3 filesystem／guard token，也不搬credential。

## 最小仍缺接線

1. **先定入口與單一writer。** `web-primary-entry.md`已指向web，但現repo skill／`cowork-workflow.md`仍寫本地Claude CLI主筆、雲端排程只讀。後續須依本人選擇一致接入原入口、保原模型／guard分工；本票不改規範或source。新run是否能用到所需skill／工具，取真metadata與packet方法版本驗回，不要求重做三步。
2. **供料及Drive交接。** 上游owner交合法`SOURCE_READY`與真授權binding；controller沿既有工具發布完整packet及回收raw3／原生source-read證據。當前沒有「Drive存檔即自動進P3」的runtime接線，也不假設Claude雲端排程會替P3主機供料、喚醒VM或執行本機CLI。缺件僅回明確狀態，不無限poll或新買稿。
3. **Native證據到lineage。** 原工具trace能取多少記多少；同帳號／原thread不能獨立核時保本人attestation及未知界線。現`classifyNativeEvidence`沒有D1–D3 verifier，不能塞boolean稱PASS。原件齊可由root作一次具名窄接受；要由機器gate消費仍缺受審schema／identity verifier及其原consumer接線，非新增登入站。
4. **同lineage進採用，先封住舊queue旁路。** `productionTick:42–46`明示inbox transport未啟用、預設`DISABLED`；helper也沒有被正常tick/inbox/author import。既有`runInboxJob`會驗exact active/date/brief/prior-adopted，拿guard、留transaction、postcheck，但**尚不驗web固定lineage**。`planCanonicalCutover:1080–1105`明列`canonical_consumer_enabled:false`及`WAITING_CANONICAL_LINEAGE_BINDING`。所以不能把啟舊inbox當新路線完成；最小接縫必逐位元承接同authority／subject／reservation／context／receipt及原r0/r1，再走原採用、互審、完整錄前gate與Notion。

這四項是現有入口間的缺件清單，不是新平台或產品實作票；本票不發明尚不存在的flags、endpoint、schedule command、trusted actor或自動手機確認。

## 本人採用沿哪個通道

手機在Claude看稿／改稿可以只用原Claude；**施工期暫行採用保留你現有的主控確認通道，日常完工不要求每集回Codex一次**。Drive檔寫「I approve」、Claude轉述「本人已同意」、session URL或模型生成的actor，都不是程式可核的本人確認。

| 已讀來源 | 真正驗的內容 | 目前能否直接承接Claude內本人確認 |
|---|---|---|
| `ep65-flow-adapter:2,8–25`／`ep65-flow:818–843` | trustedBridge來源約定為既有P2 SSO/Origin/CSRF server；外部帶入trustedActor，再驗same actor、單用未過期nonce、exact candidate/revision/package/content/gate | 沒有Claude native confirm到此信任來源的證據；不能手設`EP65_FLOW_TRUSTED_BRIDGE`或拿request.actor自證 |
| `ep65-flow:723–765`／`ep65-candidate-consumer:96–125` | 先要`OWNER_SELECTED_NOT_SYNCED`及selectionSha，才驗host/maintenance reference、plan/current gates、guard與交易 | operator的`adopt-selection`仍需既有真selection；maintenance reference不是本人確認替身。固定EP65／已錄保護不供新集改號沿用 |
| normal `run-podcast-delivery-job:177–187,814–822` | 完整before/after proposal、同版來源、review簽收與drift；再作機械canonical採用 | 這些函式沒有驗Claude原生human actor；雙審簽字也不代本人採用 |

**施工期暫行人工作法（不是完工終點）：** 本人在Claude討論並決定版本，最後經現在已授權的主控對話親自指名當集／該版本要採用，root核真指令與同版來源，再在原授權、原互審及採用gate內執行。這是暫行的本人指令通道，無需另建手機網站登入；web候選到canonical仍缺上一節第4項，不能寫成整個閉環已通。不得由模型替本人發這條指令。

若要求**連正式確認都只在Claude內完成**，最小待解是：原生工具是否真能給server獨立驗回的human確認與所選版本關係，以及原採用consumer如何核它。目前官方能力摘要與已讀source均不足證實；不發明原生OAuth/HITL metadata或「user clicked approve」欄位。未解前留候選或沿上述本人原通道，保留本人採用，不降低gate。


## 一個真未錄集的有限驗收終點

先核合法normal subject及同日原來源；不借已錄EP65／EP66。現有`current-normal-source-inspect.json`是01:46Z歷史讀回：auto ep64／SKIPPED、authority WAITING，不是今天新的live觀察；本票未執行helper或重查registry。

第一個終點是**真原生往返到可review候選**：producer給SOURCE_READY → packet全件readback → 原生Claude實讀同包與方法 → 手機可讀該run並互動 → 真raw3與自審經Drive回收 → 原helper／lineage驗回 → 同raw/exact-parent重送NOOP。保packet／transport／output mapping、原生可見identity、source-read定位、全部原件、reservation與lineage。只到候選，不標canonical／可錄。

有限負例必保：錯集／錯包／source漂移、外來或改過raw3、錯parent／重送衝突、換session買r2、partial/crash、已錄marker；拒絕後不採用、不重設額度、不刪鎖或壞原件。原生互動及模型耗時／成本只有實際receipt才記，缺欄仍unknown。

第二個終點待第4項接線受審後，才由**本人作真採用取捨**，沿原程式完成同版互審、canonical採用、完整`check-recording-ready`、同一Notion頁全文與順序讀回；錄音及公開發布仍是本人真動作。手機回一句話本身不冒P2舊confirm nonce／trusted actor，也不自動升成adoption收據。

## P2手機站如何記帳

原P2路線的supervisor/proxy/SSO/Origin/CSRF/installed same-source與手機證據仍**原scope pending**，原收據不覆寫。這份是另一個原生入口proposal：若本人採原生路線，P2自建手機站驗收不再被當成所有Podcast操作的必需前置；本提案也不代P2關帳或把C08/native／全案標PASS。前提是原生路線本身的單一writer、來源、回收、lineage與採用證據真正完成。

依據：[web-primary-entry](../../system-completion-2026-10-23/web-primary-entry.md)、[C08下一真集工單](../C08-native-web-20261024/remaining-native-web-work-order.md)、[已完成Drive smoke](../C08-native-web-20261024/drive-probe-smoke-decision.json)、[P2 fresh snapshot](../P2-owner-status-refresh-20261024/status-summary.json)。精確source／skill／queue範圍及SHA見[pins.json](pins.json)。

codebase-memory先查project/coverage：現索引為main、generation 2026-10-07，非本R2；tools／skill excluded或missing／changed。故所有產品結論採本R2 accepted `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458` 的直接source fallback；不以圖譜未找到宣稱不存在。共用環境revision89／check PASS；本票未操作環境。


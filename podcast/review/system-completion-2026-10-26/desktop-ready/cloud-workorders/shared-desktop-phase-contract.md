# Desktop phase bootstrap 契約 v1（待Root/Pi/Claude裁定）

起因是真caller缺口：全新集沒有research-pack，原research prepare只建brief/materials；原paid research runner才做研究。現writing-only web inspect回WAITING_RESEARCH，所以A基礎持久grant與「已有研究」路徑不能代全新集接通。本文是新的具名Bootstrap接縫，不改已派A/shared原文、歷史結果或舊票額度。

## 同一owner/run、兩個phase

一個request／writer_ref／authority／subject／provider_ref不變：

`PREPARING→phase0研究來源packet→SOURCE_FROZEN→GRANTED→STARTED(research)→研究回包驗收→STARTED(writing準備)→phase1寫稿packet→同run續稿→writing raw3原r0/r1→COMPLETED`。

研究階段不建立writing raw3 reservation、不consume r0/r1、不釋global owner、不啟第二provider；phase1不再呼叫startNativeWriter。OS worker mutex只短持各機械效果、持久global owner仍保整段，不能長持production tick lock。controller死／unknown仍BUSY，no PID/age回收。

phase0必從原research brief、全部可消費required materials、原method snapshots與合法freeze生成，不先要求research-pack存在；phase1必由同owner真研究回包經原checker接受後，原writing prepare產新writing brief並綁完整同研究bytes。不能從已有study fixture開始冒新集正例，不能local paid fallback或手組fake研究。

## Phase packet與closed refs

保A的request/writer_ref/provider_ref原closed形狀，normalSubject與固定A不變。新增phase packet schema `podcast-native-phase-packet/v1`；manifest恰`{schema,phase,owner_ref,core,parent_phase_receipt_ref}`，phase為research/writing，owner_ref即A writer_ref，parent在research恰null，writing必為本owner研究接受receipt的file_ref。packet_id仍完整manifest/core的content digest，別用phase/session/request新開額度。

core恰`{episode,air_date,slot_type,mode,observed_at,research_brief,writing_brief,source_freeze,method_manifest,method_inputs,sources,research_stage}`。身份/時間沿A；research時writing_brief=null、research_stage=[]，不允假research；writing時兩者均由原producer真回值，research_stage依原researchStageFiles真集合。其餘全部是原來源role＋file_ref（path/bytes/sha256），來源集合由原brief/material/method manifest推導、全件readback，不能人工裁減或裸hash自證已讀。future保真as-of/observed_at，不假稱播出日已收盤。

`phase_ref`恰`{schema:'podcast-native-phase-ref/v1',owner_id,request_sha256,phase,packet_ref,parent_phase_receipt_ref}`；packet_ref沿A closed形狀，parent語義同上。`research_return`恰`{schema:'podcast-native-research-return/v1',phase_ref,provider_ref,files}`；files為由原researchStageFiles決定的exact object，每value是非空UTF8原bytes（API可Buffer；落盤保全）。不接受actor、approved、checker、now、fake receipt或未知欄。研究receipt closed `{schema:'podcast-native-research-accepted/v1',writer_ref,phase_ref,provider_ref,files,checker_ref,observed_at}`；files是實際原件file_refs，checker_ref為真原checker結果receipt。此receipt是研究機械驗回，不是本人採用或canonical簽核。

## 精確新public API

新`podcast/tools/lib/podcast-native-phases.mjs`：

1. `prepareNativePhasePacket({podcastDir,writerRef,phase,outputRoot})` async。research只接受A PREPARING owner：原research prepare/build/checkBrief→freeze/methods→完整phase0 export/read，回`{status:'NATIVE_RESEARCH_PACKET_READY',writer_ref,phase_ref,packet_ref,observed_at,air_date}`，落SOURCE_FROZEN。此時沒有research-pack合法。writing只接受同STARTED/provider及已接受研究receipt：原checkStaged研究＋writing prepare/checkBrief→完整phase1 export/read；回NATIVE_WRITING_PACKET_READY＋同ref欄，持久owner仍STARTED，不新grant/start。
2. `readNativePhasePacket({podcastDir,writerRef,phaseRef,stagingRoot})` sync純讀。驗原owner/request、phase chain、來源全bytes、parent receipt與packet identity，回NATIVE_PHASE_PACKET_READ＋verified manifest。它不執行producer、grant或auto修來源。
3. `stageNativeResearchReturn({podcastDir,writerRef,researchReturn,outputRoot})` async。必同STARTED研究phase／provider run；下載原bytes先O_EXCL保隔離raw，原checkStagedContent/checkFridayEventDocuments等先preflight，再原per-E guard短持，以原transaction marker保每target before/after、atomic stage及原checkCoworkStaged研究postcheck，成功原receipt讀回才移自己marker／釋guard，global owner不釋。回`{status:'NATIVE_RESEARCH_ACCEPTED',writer_ref,phase_ref,research_receipt_ref,observed_at}`。future只容這個內部研究staging準備效果，不是inbox／canonical／Notion採用。
4. `readNativePhaseState({podcastDir,writerRef})` sync：純讀A event＋phase events，回NATIVE_PHASE_STATE_READ及目前phase/phase refs/research receipt；partial/foreign不猜進度，保原件typed拒。

同research_return exact重送為NATIVE_RESEARCH_NOOP、零再採用；accepted研究原bytes/receipt不可替換；同owner不同研究回包在接受後回NATIVE_RESEARCH_CONFLICT。拒收前的原raw/checker負件保留，不自開付費重試；修正只能同已授provider run／原owner，不能新request重買。

## A helper所需的具名後續hunks

Bootstrap在A已停止、Root核其REJECT原件後才取得helper/handoff/author/web ownership；A只是未接受starting input，沒有任何foundation已簽採用。全部A delta與新phase一起相對accepted84覆核；保legacy v1行為／歷史原件。對新phase路徑：

- grant/start可核phase0研究packet；start既有packet_ref是研究grant原件，永久保存`grant_packet_ref`。同owner的phase1只能由已接受研究receipt導出，不是任意packet rebind。
- STARTED後加write-once phase events RESEARCH_ACCEPTED／WRITING_PACKET_BOUND；每個event釘same owner/provider與前event ref。不改request hash/ref、不新grant、不中途COMPLETED或cancel。
- readNativeWriter新phase路徑的packet_ref回當前phase1 writing ref，同時給grant_packet_ref/phase_refs；A原STARTED事件仍釘phase0。writer/consumer handle認同被證明的chain，不能讓隨便另一packet通過。
- complete必先有writing phase及原writing lineage receipt，只對phase1寫稿raw3消耗原r0/r1；phase0研究receipt不能complete或假裝raw3。writer handle不授新provider run，consumer歷史驗回沿原COMPLETED semantics。
- 新event版本明列驗證，A舊v1記錄不重寫遷移；validation不reader→handle→reader遞迴、不靠callback假權限。

## normal/future與證據界線

normal保原真當日所有gate。future只允合法active future E、真observed_at/air_date分列、原可用inputs/closure真驗；可做phase0來源準備、上述研究staging、phase1來源準備、隔離raw3候選與lineage。future禁inbox採用／canonical／Notion／正式通知／recording final。原producer若仍缺資料/金融/產業圖門，回精確WAITING，不改now/registry/已錄事實、不改錯誤boolean放行。

Source fixture必從無research-pack走真public phase0，再由一個明標provider fixture進程實讀全部packet、寫原研究回包，原checker/guard採用後才phase1；不能把預先存在study或mock checker true當達成。這只簽fixture工程可達性；Root真provider/consumer往返與週三normal另取原件。A foundation、Bootstrap、B consumer分帳，B須等Bootstrap exact接受後才派。

研究來源／回包必綁同provider run_id；phase1把已接受研究files SHA與parent receipt納入packet。研究失敗／逾時保RESEARCH_FAILED事件、原owner及primary錯誤，禁止local paid fallback／新run或默默回收；研究staging效果只限原研究產物與本owner receipts。request.episode明確為原registry的正整數episode number，web/packet core沿原`ep<N>`字串，不混型；air_date／slot_type都來自同active selector。

每次packet／phase轉態fresh核原active registry、mode及已錄／transaction，不把request合法當lease。writer effect限STARTED且正確phase／operation，consumer effect須完成own lineage與原normal時窗。sync leaf在同一真正fd mutex內check→effect，private handle深複製／凍結refs；終局先durable讀回才釋active，own歷史NOOP不得靠ambient active變動重買。

low-level驗packet／record／phase snapshot不得反向呼public reader導致reader→handle→reader循環；可新增本兩helper內具名純驗證器，消費同一已驗raw／私有snapshot。phase0完整files集合與phase1依原producer的payload角色收集到隔離包；readback驗所有member及原source refs，不只驗manifest或自選子集。packet identity須在同intent重送／crash恢復維持，created/observed時間用原write-once phase intent，不因每次new Date產新packet／額度。

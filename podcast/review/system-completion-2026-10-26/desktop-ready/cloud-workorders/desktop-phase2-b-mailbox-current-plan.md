# Phase II → B → 原 Desktop mailbox：今日核心正常路徑

2026-10-27；**Root／Pi 待裁、NOT_DISPATCHED**。本次僅讀具名檔案／Git objects並寫本工單；0產品修改、0產品／測試執行、0模型／Cloud／provider操作。開工 shared-context revision106／`c1084829fb8354b95c56c5bff6a531c17d082c0a4800d5c1bfaf5593b84c6612` PASS，physical P3／jcv-code-dev 已核。不是正式機施工。

## 交付範圍與不能洗掉的帳

今天核心終點：**真新集無 research-pack → 原 producer 完整 P0 → grant／STARTED → 同一原生 CSE 研究回件 → 真研究採用／P1 → 同工作 raw3 → 原固定 lineage → COMPLETED → B 驗回 future candidate**。真正播出日再由原時窗／錄前／採用／Notion／通知門決定交付；不能改時間把今日 future 綠當週三 normal。原完整 CI、手機／通知／自然排程、正式部署與73項未完承諾另帳，不能用本工單取消；EP66口播／19原圖19縮圖／HTML／ZIP／Notion原交付保全。

看板 snapshot 更新14:51+08的 K/Raw欄位已落後當前具名帳。較新 `work-plan.md` 08:53Z記：K唯一dev＋final各101 PASS，但 W writeOnce 同bytes換inode仍被 Pi SOURCE REJECT；JSON/Web窄採不替 W簽收。P0獨立tester `task_e_6ae05f0b20c883238167a08460d22750` 是 SOURCE_ONLY／0suite，不是P0產品。Raw候選 `2b812276b8ad916945f14744af9cc4e39fdf77d9` 的14綠只是IO checkpoint，durable／跨端可信接件仍未採。K/P0/Raw各原cap、UNKNOWN與RED永久保；本工單不接W ownership、不重跑舊票、不復活unused。

## 1. 真實來源與兩種 packet identity

主要實碼錨點＝Git `253d09f412787dada6f40c2c589a89b42096596b`；以下行號均此版，除另註候選。Git graph generation2026-10-07T03:37:38Z對 `podcast/tools` excluded，已核 coverage，故本件用精確 blob／read fallback，沒有reindex／整樹複製。

| 真 caller／責任 | 精確 source／blob／行 |
|---|---|
| P0不先要研究包；Phase I ABI／begin／handle／完整copy／parent=null | `cloud-workorders/desktop-p0-contract-source-root-release.md` 優先於舊shared phase草案；`p0-next-checkpoint-interface.md`；P0 plan／cases原封 |
| writing inspector要真研究／writing brief／原freeze／全部inputs | `lib/podcast-web-session.mjs` blob `0e0e9351746daf5c0d3c5a502b15d0c46f13a4c3`:250–323 |
| 原packet全件集合、唯一ID、export／reader | 同檔:485–549；K候選同入口約552–616，未接受W不得提前拿來製稿 |
| 真research／writing prepare子命令 | `run-cowork-handoff.mjs` blob `42f498a1fb2d14949ade30b50bcef6d17153550a`:196–264、267–330 |
| 真研究files集合＝Wed1／Fri3，paid author原研究→prepare→writing | `run-podcast-author-job.mjs` blob `943c354a89da3e0d6a14d070c26bd8fa45219927`:70–73、1063–1130、1148–1177；只讀作規格，不啟local author |
| 共用preflight／磁碟postcheck | `check-cowork-staged.mjs` blob `ddc1a059f19ecda9553c71169ef46867d153a857`:327–361、364–443 |
| 原research transaction／guard／writing prepare | `run-podcast-inbox-job.mjs` blob `8675ee550c3d44bd424f2bc7440865b5d68391bb`:369–535 |
| 原staged→canonical support及稿件 | `run-podcast-delivery-job.mjs` blob `a63c443bac9f3d5a39de87b2968ad66a3bf3a14c`:144–187、807–857；`lib/delivery-proposal-files.mjs` blob `4310845df45b69f5e8680043a5338ed0c04269c8` |
| 真tick尚未接native／inbox預設disabled | `run-podcast-production-tick.mjs` blob `e6ad7731d93523068e36897e2f0faf86e5d29e01`:45–78、100–125 |

### 唯一建議：P0保原wrapper；P1直接沿原web packet，不再包第二個writing manifest

1. **P0 ID** 仍是 Phase I 原五欄research manifest的 canonical SHA；`packet_ref.manifest_ref` 綁 pretty JSON＋LF的實際bytes。research phase_ref.parent明確null。`grant_packet_ref` 永久保這份P0，不把P0餵進 `readWebNormalPacket`，不把P0改名成web schema。
2. 原研究接受receipt釘 **同writer、原P0 phase_ref、provider_ref、exact研究files及真checker receipt**。receipt本身是實際write-once file_ref，不是另造的packet／grant ID。
3. P1準備成功時只呼原 `exportWebNormalPacket({enabled:true,podcastDir,outputRoot,...原合法mode})`；立即對它的真 `packet_id` 呼 `readWebNormalPacket({stagingRoot,episode,packetId})`。P1 `packet_ref={packet_id:export回值,manifest_ref:真web manifest file_ref}`，後續transport／raw3／lineage／completion均引用**這一個ID與同一組原bytes**。
4. writing `phase_ref` 沿原六欄，phase=writing、packet_ref＝上項原web ref、parent_phase_receipt_ref＝上項研究接受receipt。parent鏈存在W的write-once `WRITING_PACKET_BOUND`事件／native lineage binding；**不把parent偷偷塞入legacy web core／manifest後沿用舊ID**，不另外hash「writing wrapper」並冒原web ID。
5. P1 public reader按phase dispatch：research走已凍Q；writing先讀W持久phase event／parent原研究receipt，再呼原web reader驗全件，最後比研究file_ref與web `core.research_stage`、writing brief `staged_research_pack`、原research brief／freeze／methods全部關係。輸出原manifest，不重編來源，不從caller refs推新owner。
6. 三種hash分欄：P0/P1語意packet ID、manifest實際bytes SHA、transport manifest_id＝transport manifest原bytes SHA。mailbox event_id亦只標事件，不得成為新packet／subject／r0r1鍵。source refs仍P3-relative；remote IDs／本端隔離root另列，不能為了跨host改寫內層manifest路徑／SHA。

這是對舊 `shared-desktop-phase-contract.md`「writing也重包phase manifest」的**具名待裁修訂**；不倒改已凍Phase I／Q／歷史bytes。Root先封Phase II selector及allowlist版本，不能讓產品作者改凍測試或同時跑舊closed exports永鎖新API。

## 2. 單條正常鏈與精確接縫

以下新API是待Root／Pi封定的Phase II/B新增能力，**不是宣稱現在存在**。保Phase I已接受API，所有public options拒未知欄／now／actor／checker／callbacks／authority override。

### A. 研究回件採用，仍同owner／STARTED

- P新增 async `stageNativeResearchReturn({podcastDir,writerRef,researchReturn,outputRoot})`。`researchReturn` 沿shared closed `{schema,phase_ref,provider_ref,files}`，files依原 `researchStageFiles` exact集合：Wed research-pack一件，Fri另兩事件檔；buffer／UTF8原bytes先隔離write-once，禁止模型直接寫P3。
- W核同STARTED、P0 grant、same provider correlation、fresh原active／source／recording／intent，先持久operation intent；全部已知own raw可重核，partial/crash UNKNOWN不按absence重播。
- **不能直接呼 `runInboxJob` 採future研究。**原:227–229先因非當日15–23回SKIPPED。最小接縫是在原Inbox檔抽一個具名**內部** `adoptNativeResearchTransaction({podcastDir,writerRef,researchReturn,outputRoot,permit})`：P在同checked W permit內呼叫；它自己由W核狀態／固定role、推導exact paths／before／brief，不收targets、checker、prepare、sourceEffect或fake批准。原legacy public inbox時窗完全不動。
- 這個內部路徑重用原 `processEnvelope/adopt` 的同一transaction body：brief與prior現值→`checkStagedContent(phase:'research')`／Fri真event inspector→guard→before/after副本→原`inbox-transaction.json` O_EXCL→每leaf fresh檢查後exact stage→`checkCoworkStaged`真postcheck及原bypass限own request_id＋guard token→全件readback。只有完整own after-state才可移marker／釋own guard；錯誤精確rollback僅還自己before/after，foreign保marker/guard，cleanup次錯不蓋primary。
- native研究接縫**不自動呼原runWritingPrepare**；採用研究receipt與W `RESEARCH_ACCEPTED`先durable讀回，再由下一個P prepare操作接續。legacy research inbox仍保原自動writing prepare／原3次上限。這避免一個future採用API暗中觸第二authority／prepare重試。新operation id／receipt path由W原intent推導，不能caller隨機換ID。
- 成功回原shared `{status:'NATIVE_RESEARCH_ACCEPTED',writer_ref,phase_ref,research_receipt_ref,observed_at}`；exact重送 `NATIVE_RESEARCH_NOOP`（零stage/producer），異bytes `NATIVE_RESEARCH_CONFLICT`。未接受research負件保原，不買新run。

### B. 原writing prepare → P1，零第二grant/start

- P擴既有 async `prepareNativePhasePacket({podcastDir,writerRef,phase:'writing',outputRoot})`，只在同STARTED＋完整RESEARCH_ACCEPTED後執行。
- 由checked W操作intent／per-E guard接**原** `buildCoworkHandoffPlan(phase:'writing')`／`executeCoworkHandoffPlan`所列步驟：先真research checker；Fri原promotion（本輪Wed不加Fri資料blocker）；原script-vs-delivery advisory仍advisory；原builder/checkBrief→source freeze／method snapshots同bytes驗回。既有合法檔exact NOOP，異bytes保留拒收，不以new timestamp覆寫。子命令若會寫已受保檔，必沿Phase I的固定role機械adapter，不把permit或任意路徑傳給無驗證child。
- 釋短per-E guard後按§1原export/read生成P1；W新增checked `bindNativeWritingPacket({podcastDir,writerRef,phaseRef,permit})` 由自己安全讀全包與parent，不信caller布林。持久`WRITING_PACKET_BOUND`後current packet_ref＝P1，grant_packet_ref仍P0；provider_ref不變，state仍STARTED。
- P sync `readNativePhaseState({podcastDir,writerRef})`／`readNativePhasePacket({...})`顯式phase與parent/current/grant refs。新record條件shape／schema由Root先封；不改K v3 PREPARING/CANCELLED九欄、不塞null破舊59，不重寫v3/v4原紀錄。

### C. 原raw3 → lineage → COMPLETED → 原consumer

- 原 `stageWebNormalRaw3`新增native `writerRef`（及內部checked permit；public不收來源handle），只接受同STARTED／P1／原provider；future政策走已接受Web模式，不改真日期。每個context/reservation/blob/journal/derived leaf同fd fresh check，原 `normalSubject`、固定A、r0／唯一exact-parent r1不變，r2拒。原raw3是 `broadcast-script.md`、`title-and-description.md`、`candidate-review.md`，不是把兩份稿＋自述當raw3。
- context／reservation／receipt共同涵蓋closed native binding：`{schema:'podcast-native-lineage-binding/v1',writer_ref,packet_ref,grant_packet_ref,phase_ref,provider_ref}`。schema明升新版；legacy v2 bytes／reader／cap不遷移，已有無binding revision保已用額度並WAITING，不能另起native counter。
- **唯一validator，不能W→public reader→handle→W循環。**本合併owner增一個精確private檔 `lib/podcast-native-lineage-validation.mjs`：只從原web context/raw3/reservation/receipt validator抽出純 `validateNormalLineageSnapshot({identity,subject,subjectBytes,reservationSnapshots,contextSnapshots,blobSnapshots,revisionSnapshots,journalBytes})`，連同原deterministic derived／merge helper，不重新發明第二驗證器。IO仍W/Web各自固定root安全讀成同次不可變bytes，純module不import W/P/Inbox、無fs／clock／callback。原Inbox `mergeReviewMarkdown`若為依賴則從此pure helper re-export保持舊API；不得產生cycle。**這是唯一必要的新private module owner需求，Root/Pi須在source dispatch前裁定**；不能只口頭說去循環而留W→web→Inbox→W。
- W新增 async `completeNativeWriter({podcastDir,writerRef,completion})`，completion沿shared closed schema／sameprovider／P1／revision／raw3/context digest／真lineage receipt。W自己從固定A讀完整snapshot走上述同validator；只有own writing完成receipt可COMPLETED，P0研究receipt不能complete。終局及讀回先durable才釋active；exact歷史NOOP不借ambient active，也不再START／買稿。若需internal fresh-leaf出口，Root先封固定operation enum與same-permit生命期；不授泛用sourceEffect callback。
- Inbox新增 async `consumeNativeAuthorCandidate({podcastDir,writerRef,packetRef,stagingRoot})`。COMPLETED歷史驗回原snapshot＋completion receipt；future回 `FUTURE_CANDIDATE_VERIFIED`、canonical/inbox/Notion/通知全0。真normal時窗重驗原active／brief/prior／recording後，**只將原derived envelope exact bytes**接原inbox transaction。REQUEST_ID沿原 `^\d{8}T\d{6}Z-[a-z0-9]{6,32}$`：在首次reservation前產合法原requestId；已有不合法歷史ID保WAITING，不重編已封envelope湊regex。
- 原Inbox採用後才原delivery；`adoptDelivery`原support proposal／canonical before-after/guard/postcheck、同版錄前check／原Notion全文讀回與通知原件保。模型ACCEPT／READY不能充本人採用；候選COMPLETED也不等於draft.md可錄。
- `runLockedTick`的native policy hunk接mailbox一次有界step→已驗native candidate consumer→原cards/delivery。原inbox預設DISABLED保；不能全域翻布林。等待Desktop的時間釋production lock／OS worker mutex，durable owner仍占；UNKNOWN要阻下游，不能safe catch成普通WORKER_ERROR繼續consumer或先落業務狀態。

## 3. Drive mailbox／codec：不把VM API當遠端容器登入

### 已有真證據與真缺口

- `native-desktop-reply-fc9a6405e9b0/{08-root-native-route-binding,09-installed-cli-route,10-native-tool-binding-shapes}.json`：原CSE `cse_018F8YnQM393vnvF5npzqFeN` HTTP200、nonce prompt119／publicfinal154／5真tool；installed Claude `-p --cloud <existing-cse> --output-format json`形狀已核。不開新session，不重三步／Drive16，不要求本人repost。它是原Desktop對話連到的remote Claude Code容器，**不是取得Mac本機UI操控**；actual native runID仍null。
- 原生Drive exact已見：metadata `{fileId,excludeContentSnippets}`；download `{fileId}`回 `{content:base64,id,mimeType,title}`（273B→364B）；create `{contentMimeType,parentId,textContent,title}`回Google Doc；read `{fileId}`回fileContent。這是actual shape，**不是完整descriptor或大檔／raw upload已通過**。
- VM Apps原四API固定 `inspect_transport / send_files / receive_files / reconcile_send`；原raw32MiB/member、256MiB總／256members、512MiB frame限制不降。完整52 durable＋IO尚待接受；不能拿14綠或273B雙端probe充大包接線。跨端sender trust由mailbox本端pin，不把sender config/home/auth搬過來或重寫mapping.config_ref。
- **現實新增依賴只有一類：原native tool結果與remote Python檔案間的完整機械bytes橋接及回傳實路。**現工具把base64回模型，32MiB文字不能直接灌context再請模型抄進Bash。codec只能處理真落本機檔，不能自造OAuth／猜connector endpoint。Root須沿原session/tool schema核可支持的結果存檔／附件／有界讀取路徑；若不存在，保 `NATIVE_PACKET_IO_UNBOUND`，不能聲稱核心完成或請本人重設已完成設定。

### 最小接線方案（Root先封exact native adapter，再發source）

1. **以immutable control/reply鏈取代尚未核實的可改雙slot。**沿原exchange `1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2`，不改ACL。Root本端固定mailbox binding釘exchange／原CSE／controller版本／對端非秘密config pin／allowed roots；由既有同CSE control prompt只送小的真file IDs＋writer/packet/event refs，不送大base64。控制鏈與reply建立真ID後永久保；無需假定native有update/CAS API。與舊 `native-mailbox-flow.md`雙slot草案分版，不倒改舊文。
2. 一個control closed `podcast-native-mailbox-event/v1` 恰 `{schema,mailbox_id,sequence,previous_ref,event_id,kind,writer_ref,phase_ref,provider_ref,payload_ref}`；event_id是其餘closed欄位canonical SHA，previous/payload為真 `{file_id,bytes,sha256}`，首previous=null。kind限 `P0_OFFER,READY,START_ACK,RESEARCH_RETURN,P1_OFFER,RAW3_RETURN,COMPLETE_ACK,FAILED`；每方向序列各自連結，event不授source authority。sameCSE／nonce/eventID必由Root已知原生公開事件另外綁，provider_ref.run_id只opaque application correlation。
3. P0完整產出→send原件／全readback→P0_OFFER；Desktop機械驗全包才READY；Root fresh核grant＋READY，持久STARTED後才START_ACK；收到ACK前禁止研究。P1不第二grant/start，原run只續同phase鏈。控制器啟動前持久dispatch intent、每CSE一個active子程序，完整原生final／exit收齊才可發下一phase；timeout／失連／回覆未知不重送prompt，先只讀原session/events／known IDs對帳。不能按idle／age猜舊工作已停。
4. VM→Desktop優先原raw transport whole files；**每件都傳內層manifest原件和它列出的全部members**。native raw materialization若確有受支持流式接口，codec按原fileId全bytes；若只能原生Google Doc文字，Root可選已知Doc envelope作有界slice替代：每slice≤384KiB原bytes、base64＋小header，exact ordered offset/length/sliceSHA＋wholeSHA／fileID集合，重組到remote Python後驗全件。必先證真工具最大輸出／截斷行為及全slice到檔，不宣稱384KiB已實用；不得因全包大就裁required inputs。
5. Desktop→VM亦不能假設VM Codex auth可用於remote容器。原create_file文字工具只可建立closed control或已封codec envelope；研究／raw3原UTF8 bytes先immutable snapshot，再機械base64有界分片Doc；Doc外層BOM/CRLF按明定codec解析，**innerbytes不正規化、全件SHA/尾LF獨立核**。native若另有已核raw upload可改用raw，但先封actual schema，不能猜。Root App metadata/fetch沿真回ID讀完整Doc／raw還原到隔離根，原checker只吃驗過innerbytes。
6. 每個mutation前本端durable intent；create/upload/insert每個原operation單次，UNKNOWN不absence補傳／換名重買。原Files finalize僅官方已知retry同fileID最多8次、其餘斷線/未知立即停；credential／signedURL僅RAM。本端完成NOOP0auth／AppServer／HTTP；fresh remote only reconcile known IDs，無search猜ID。receive先驗全部mapping與remote bytes再bounded install，partial保UNKNOWN不自裝第二遍。

mailbox public async **`pollNativeMailbox({podcastDir,mailboxConfig})`** 每次最多消費一個已登記known control/reply，不長poll、不等模型；固定P/W/B dispatch，零caller callback／now。本端config closed欄位提案 `{schema,exchange_id,native_session_id,local_transport_config_ref,trusted_peer_ref,journal_root,inbound_root,outbound_root,protected_roots}`；refs均非秘密bytes/SHA，原登入只由本端loader取得。Root-controlled bridge把已驗sameCSE回件的真ID寫本端inbound指標；pointer本身不替source簽名。

codec只stdlib、無provider／auth／LLM，提案CLI固定 `decode-packet / encode-return / decode-return`，輸入Root釘的manifest/mapping/control SHA、已物化檔根、預建隔離out、receipt根。它必自己推導全member與完整offset／hash，拒duplicates／alias／short read／追加garbage／missing／foreign／超容量，不能讓模型手抄SHA／mapping／base64。**未封native物化與上傳adapter之前，Source票只能交codec，不准填stub當實接。**

## 4. 有界派工：縮短等待，不增加並寫owner

| 單位 | 唯一產品owner／files | 依賴／邊界 |
|---|---|---|
| R：Phase II＋B同一Source owner | `lib/podcast-native-writer.mjs`、`lib/podcast-native-phases.mjs`、`lib/podcast-native-research-packet.mjs`（只已裁phase dispatch語意）、新增`lib/podcast-native-lineage-validation.mjs`、`lib/podcast-web-session.mjs`、`run-podcast-inbox-job.mjs`、`run-podcast-delivery-job.mjs`、`run-podcast-production-tick.mjs`；`run-cowork-handoff.mjs`僅固定mechanics接線hunk | **K實際接受＋P0產品/獨立tests接受且owner停後**Root串行轉W/P/Web/Inbox。合PhaseII/B避免同檔接連兩票、互欠API或並寫。原checkers/guard/author/policy唯讀；發現必改先交Root具名hunk，不能默擴。 |
| M：mailbox／codec Source owner | 新`lib/podcast-native-mailbox.mjs`、新`podcast-native-mailbox-codec.py`及各自README | R ABI／native adapter／peer trust凍後可與R並行；不寫W/P/Web/Inbox/tick／Apps SDK。tick唯一接線hunk仍R owner。 |
| C：原Raw durable owner | 原兩SDK/README owner不變 | 原52獨立framework先接受／凍版後按原票修；M只用accepted四API，不跨owner補SDK，舊原cap不洗。 |
| T：獨立test owner | 新`lib/podcast-native-phase2.contract.test.mjs`、`native-author-consumer.test.mjs`、`lib/podcast-native-mailbox.contract.test.mjs`、`podcast-native-mailbox-codec.test.py`＋必要具名testlib；原exports assertion演進僅Root另封最小hunk | Root凍ABI／expected／runtime before；T不得改產品，Source作者不得改凍tests。先正常再故障；依真API觸發，不以檔名regex/mock checker／硬寫status救綠。完整writeallow／closure需另封，本文不暗授所有testlib。 |
| Root／原Pi／原Claude | metadata／receipts、具名三方source審、真sameCSE接通／GitHub／CI | 不啟新Claude對話；Claude一次單工製稿，製稿外只原唯一對話關鍵短審。原native工具binding與實路由Root取證，不給產品作者OAuth／正式write權。 |

### 建議今天剩餘5h排程（從Root採本計畫T0算；不是保證）

- T0–30min：Root／Pi一次封P1 identity／internal transaction／pure validator／schema/allowlists；K inode既有修補與P0測試/產品原帳繼續，M/T可source-only準備。Root並行完成原生大包到檔與回傳adapter的具名能力證據，避免最後才發現transport只通273B。
- T0+30–120min：T獨立正常鏈framework與M並行；R只在K/P0真接受停owner後開始。C durable沿原票。先full fixture從無研究包到COMPLETED／future candidate，不等週三真normal，也不造未來行情。
- +120–210min：R/M按凍完整suite有限dev→封source→唯一final；Root/Pi看全source＋原正常raw。若第一輪根因是接口／fixture，修具名接口／工單再裁，不能再派同票碰運氣。Root缺native streaming adapter仍可驗source，runtime保持held。
- +210–270min：只在上述Source接受後，同原CSE真完整packet一次研究／writing往返；全member bytes與正常checker/lineage證據閉合，真future consumer零正式副作用。native拒／研究gate紅保owner／負件，不local fallback、不換run。
- +270–300min：同一最終tree完整required4／GitHub原native讀回由CI owner接；未在時限內完成就如實交可用core與具名held，不削弱required門。明日真日期／時窗、本人採用、手機／通知／自然排程及正式部署各待自己的原件。

## 5. 最少但完整的接受案例

**正常P1（必先PASS）**：真新Wed fixture已證起始無research-pack／brief／freeze／raw3／reservation→原producer/P0 public reader逐member→grant/start→獨立permission provider進程只讀完整包、原P3 canary真ERR_ACCESS_DENIED→交研究→原pre/postchecker＋transaction完整採用→原writing prepare→P1原export/read ID逐件一致→同run raw3 r0→完整lineage→complete→future consumer。驗P0 grant永保、P1 parent真receipt、0新owner/新grant/start/第二provider、0canonical/Notion/正式通知。

**正常B（必先PASS）**：真normal fixture同上且原日期/時窗合法，原derived envelope不重編接inbox，原delivery proposal／before-after／guard/readback、錄前完整gate與通知fixture回件；平台／本人門不由fake布林代證。fixture now只在test隔離環境，public新API不加override。

**正常M（必先PASS）**：兩個真OS caller／真stdio及localhost HTTP durable provider store，P0/P1完整manifest＋全members→immutable mapping→receiver exact bytes→原codec全回件→R真API。包含現有1752560B sector-board來源量級及至少一個真32MiB member的全raw roundtrip（與原52 reuse證據分欄）；fixture不冒native。native另必完整實際P0/P1全包，不把273B/tinyfixture算通。進程PID/startticks/argv/UTC、whole PUT/download/remote/fetch/source/receive bytes、teardown前caseproof與cleanup全保。

**反例／恢復（逐效果）**：wrong owner/provider/phase/parent／P0冒P1；packet ID與manifest混換；source/ancestor同bytes換inode及foreign drift後下一效果delta0；錯研究checker、postcheck fail/partial rollback／crash marker；STARTED取消拒且owner留；兩OS同時reply/adopt只一勝；接受後不同研究／raw重送衝突；exact own研究/P1/COMPLETED NOOP；r1 exact-parent成功/r2拒、新CSE/Doc/config不能重買；source/member/mapping/slot/config任一缺損UNKNOWN0新mutation；native輸出截斷/只preview/過大frame/缺slice／innerSHA漂移；AppServer／HTTP／CLI child timeout有界reap、cleanup次錯保primary；模型READY不能繞STARTED或原normal採用門。合法normal必有成功路，不能只有上述拒絕案例。

## 6. Freeze、命令額度、Done與退件

- 本plan不授任何新執行。Root／Pi採scope後才封每票新ledger；**建議**T框架4dev＋baseline-final1，R/M各最多4dev＋final1、原Pi1。原K/P0/Raw每票原cap獨立不歸零。Source-only construction0suite；所有compile/import/probe也算suite輪，不可暗跑。模型/provider真一次工作的額度由Root另封，不能借工程dev偷付費或自發新task。
- dev/final同一完整owned closure／同相同案例，只proof位置不同；包含已接受K101/原P0完整selectors／原web/source-freeze FULL／handoff／checker／Inbox／delivery／tick回歸，以及新PhaseII/M cases；Root列唯一機器可讀selector manifest，不能只跑新增focused再final首次跑舊閉包。原52是C完整consumer契約，不用14替代。每新增exports只演進Root指定assertion hunk，原accepted版本另保。
- freeze exact source/tests/Root expected／literal＋computed＋spawn/file資源閉包／Node/Python/flock/SDK物理版本、785歷史deps及新runtime依賴。P0/registry/method/brief資料實際推導，不把static imports叫runtime完整；不複製歷史ep樹。
- 固定capture v2.1/controller SHA及全case-index；完整argv/PID/UTC/source SHA／stdout/stderr到自然footer／exit／ownchild wait/pipeclose／完整可逆regular-only archives。用已封環境清掉test subprocess代理override但保own proxy負例；不動parent HOME/CODEX_HOME／本端auth。final前source freeze，final RED收footer後停；final後0改版0重跑。不先殺第一RED冒unknown。
- **Source Done**＝全正常鏈真PASS、所有requiredIDs全PASS／0HARNESS/skip/filter、full regression、caps/前後pins/raw/cleanup／Root＋原Pi接受；**runtime core Done**另須原CSE完整實際P0→研究→P1→raw3→same lineage/COMPLETED→future驗回證據。四required同tree／GitHub／真normal／手機／通知／formal各自關帳，不能以READY或Source Done代證。
- 退件：雙packet ID冒同件、同schema偷增欄／倒改history、未STARTED製稿、local paid fallback、checker/actor/boolean自簽、借native run_id假attestation、物化橋接尚缺卻稱大包可達、工具輸出只摘要／model轉抄、原transaction旁開shadow journal、UNKNOWN自重送、錯誤被safe catch吞、跨owner改碼／少fullclosure／缺原件。Root自家metadata或parser錯可恢復原件，不重置source額度。
- rollback＝不採候選／停後續dispatch；保原authority／global intent／worker.lock inode／request/events/records／research／lineage／r0r1／partial/UNKNOWN／Drive真檔／原CSE原對話／已錄已發事實。只對原transaction own before-after且現值可證時精確還原，不刪鎖、不清遠端、不用新request買新窗口。正式寫／排程啟用仍另依原本人範圍具名Root驗收。

**此刻下一步只有Root裁三個精確接口與接管順序，並先物化K inode新projection；本作者到此停，不啟Source／測試／模型或外端。**

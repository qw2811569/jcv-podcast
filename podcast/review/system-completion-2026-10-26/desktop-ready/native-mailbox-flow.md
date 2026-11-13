# Desktop→Drive→formal：known mailbox 正常流程

2026-10-27，只讀設計；0產品／測試／Cloud／模型／環境操作。**mailbox caller 仍缺，C 不等於接通。**新介面須另封單。Phase I 僅 P0／STARTED checkpoint；Phase II、B、C 與真原生能力未驗收前，不啟正式 native writer。

依據：`desktop-entry-plan.md`、`cloud-workorders/{shared-desktop-contract,shared-desktop-phase-contract,desktop-native-foundation,desktop-b,desktop-apps-transport}.md`。沿新 foundation 的 permit／closed operation；Phase II 另封 exact API。Git84 `productionTick` 先 inbox 後 consumers，但 `runLockedTick` 未接 mailbox、inbox 預設 DISABLED。graph tools excluded，改直接讀原件／Git84。

## 現在真正缺什麼

1. C 只有 `inspect_transport`／`send_files`／`receive_files`／`reconcile_send`。send 的 mapping 在送出端本機；receive 需要完整 mapping bytes。沒有「告知 formal 我新建了哪些 Doc」或「Desktop 取待辦／回報 ready」的 public caller。
2. mapping.config_ref.public 須與本次 config 語義相符。formal 路徑／登入入口不能移植成 Desktop config；不可改 mapping.config_ref 冒 C receive 成功。
3. C 的 Google Doc 正文是 base64 envelope，並非可直接當全文研究材料的 Markdown。需要機械 decoder／return serializer；不能要求模型或本人逐件算 SHA、拼 base64／mapping。
4. 已登入 Desktop 不等於我們已取得它的原生讀寫、同 run 續行或排程控制能力。沒有證據的 search、nativeTask、callback URL 都不能補成 API。

## 唯一建議：原私人 folder＋固定兩向 slot

沿原 exchange `1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2`，不改 ACL／登入。一次初始化預建 **control（formal 單寫）／reply（Desktop 單寫）**，核真 ID／MIME／parents／全文，存 formal 配置及既有 Desktop 指示的固定入口。ID 取真工具回值，本文未建。本人不用每集搬 ID；原三步／echo16 不重做。

slot 只載有界事件及 immutable payload／mapping Doc IDs。程式生成 closed 事件：mailbox_id、sequence、previous_ref、event_id、writer_ref、phase_ref、kind、payload_ref，兩向各自序列。mapping 原 UTF8 另存／分片／全量還原。配置固定雙 slot、對端 transport pin、自己的 journal／roots；新 slot/request/session 不另開 ownership／r0r1。

單寫不等於 Drive CAS。durable intent→一次 mutation→完整 readback，exact 重送 NOOP。回應不明／半 frame／foreign edit／斷序皆 UNKNOWN，保 owner／journal，只讀 known IDs 對帳、不搜索／新建繞過。title／folder 寫權／模型 actor 不授 source authority。

## 一條 producer→consumer 正常鏈

1. **formal 原 tick 選真 subject。**原 registry／政策／日期／已錄 gate 後，`requestNativeWriter` 保唯一 owner；同 request 續原件。`prepareNativePhasePacket(phase:'research')`＋Phase I freeze／同 reader 產完整 P0→`grantNativeWriter`；零 local paid fallback。C `send_files` 送全 bytes、完整 readback 後，control 發 OFFER 真 mapping／packet refs。未 STARTED，Desktop 只讀／準備，不研究起稿。
2. **Desktop 讀 OFFER、回 READY。**同一 native 工作從固定 control 取 mapping，程式解碼／逐件驗 bytes/SHA，保全讀回集合，reply 回同 writer／phase／packet／provider_ref。IDs／SHA 自動生成。`{kind:'claude-native',run_id}` 只識別同 run；無獨立原生 metadata 就記 DECLARED，不升 identity_attested／human。
3. **formal 才 START。**短 tick fetch 已知 reply／payload IDs，核 READY、grant、fresh source→`startNativeWriter`，durable STARTED 讀回後發 START_ACK。Desktop 讀回同 owner／run ACK 才研究。controller exit／遺失 ACK 續原 journal，不另啟 run／按年齡回收。這是等待握手，沒有遠端 Desktop start API。外等釋 mutex，保 durable owner。
4. **研究自動回 IDs。**同 run 產原 UTF8 files；serializer 凍結 bytes、建 manifest/envelopes，真原生 Drive 工具送原 folder／全量核回。reply 的 RESEARCH_RETURN 指向 immutable mapping 全真 IDs；formal 自取，不 search／搬檔。核 phase_ref／provider_ref／全 bytes，Phase II `stageNativeResearchReturn` 走原 checker／guard／transaction；研究不 consume writing r0r1／釋 owner。
5. **同 owner／run 寫稿。**Phase II 原 prepare 產 phase1，釘研究 receipt；packet identity 同原 `exportWebNormalPacket`／reader／lineage。C 送全 packet，control 發 WRITING_OFFER；原 run 續寫，零第二 grant/start。raw3 同樣送 envelope／mapping，reply 發 RAW3_RETURN。formal 全收，B `stageWebNormalRaw3(...writerRef)`→`readNormalLineage`→`completeNativeWriter`；r0／唯一 exact-parent r1 仍原 authority／subject，換 Doc／phase／request 不重買。
6. **B 接原 consumer。**`consumeNativeAuthorCandidate` 驗歷史 completion／lineage；future 只候選，真當日原時窗重核才走原 inbox／delivery。本人採用、錄前 checker、原 Notion 全文讀回、通知各留原件。READY／RETURN／模型「同意」不充本人採用。

## 最小 source 接縫與串行 owner

以下是待發派的具名新增需求，不擴舊票額度：

- **Mailbox owner（上游已停後）**：新 `podcast/tools/lib/podcast-native-mailbox.mjs`／`.test.mjs`，closed config/event、known-ID journal／握手。新 `pollNativeMailbox({podcastDir,mailboxConfig})` 有界續一步；固定 A/P/B dispatch，不收 callback／now／caller authority。缺真資料具名 WAITING。
- **C owner**：既有 Apps source 接受且停止後，新增有界 known-slot read／publish 入口與對應測試；沿已核 `get_file_metadata`、完整 Doc URL `fetch`、`create_file`→`update_file`→`batch_update_document(insertText)`、完整 raw readback，不猜其他參數。另明封 **remote mapping 接收** hunk：固定 sender config pin 與本端寫 roots 分開驗；全 manifest／ID／parents／slice／whole 重核後才落本端。原 `receive_files` 語義保留，不能現場改 mapping 洗身分。這是實缺 API，未實作前第2／4／5步不能宣稱完成。
- **Desktop codec／接線 owner**：新純機械 `podcast/tools/podcast-native-mailbox-codec.py`／`.test.py`，packet decode、return 原 bytes snapshot、envelope／manifest／mapping／控制事件序列化；不接 writer authority、不自開模型。只有實查 Desktop 原生執行工具與 Drive schema 後才封工具 binding；不能假設它能執行 formal 的 Codex stdio。codec 本身不證原生可呼叫。
- **B 原 owner**：只在 Phase I→Phase II 接受後，串行接 `run-podcast-production-tick.mjs`／test 的 native 政策 hunk與原 inbox consumer；mailbox step 在長 cards/delivery 迴圈之前、只短持鎖。禁止單翻 DISABLED／canonical boolean。A/P helper 不由 mailbox/C 跨 owner 補寫；Phase I 本身仍拒研究採用／writing／complete。

source permit／固定 authority 與 Drive metadata 分帳；slot 可讀寫只證運輸能力。每 source effect 仍原 helper fresh 核 owner／source／registry，不藉 mailbox 製 grant／human／新預算。

## 真外部依賴與收件標準

必核 **實際 Desktop**：固定 Doc 全文／機械解碼全 packet／原 UTF8 files／真 Drive 回傳／ACK 後續同 run。只有讀取 connector、無 codec／寫入／同 run 續行就停具名缺口；不靠本人搬 ID／SHA 或新平台。原生 UI／排程／自然 run 待真 readback，本文未設 schedule。

Done：無 research-pack→固定 slot／P0 全 bytes→READY/START_ACK→同 run research／phase1／raw3→原 consumer，保 IDs／manifest／全 raw／UTC／owner／r0r1、UNKNOWN/crash 續接、零第二 writer。fixture／Drive／Desktop／human／週三 normal／手機分帳；同一最終 tree 跑原四 required，不借局部綠。

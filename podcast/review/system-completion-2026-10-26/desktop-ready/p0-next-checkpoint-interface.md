# K→P0 下一交接

僅提案。K接受／作者停後，Root轉移W給R。K封四入口、v3兩態，R不得直接增狀態／exports。**Root/Pi先封R的ABI／disk schema及獨立suite新版**，保K收據／正常history，不由產品作者改tests；仍同global intent/journal，無第二authority。

Owner：`podcast/tools/lib/podcast-native-writer.mjs`（W）與`podcast-native-phases.mjs`（P）；handoff/freeze串行交棒。

待封API：

- P async `prepareNativePhasePacket({podcastDir,writerRef,phase:'research',outputRoot})`
- P sync `readNativePhasePacket({podcastDir,writerRef,phaseRef,stagingRoot})`
- W async `grantNativeWriter({podcastDir,writerRef,packetRef})`
- W async `startNativeWriter({podcastDir,writerRef,packetRef,providerRef})`

PREPARING→完整P0→SOURCE_FROZEN→GRANTED→STARTED。prepare/read/grant/start共用純`validateNativeResearchPacket`、同已驗snapshot及fresh registry/source；不W→P→W循環。permit只互斥；PREPARING僅受限準備，GRANTED僅start。取消沿新明示prestart邊界，STARTED絕不cancel；歷史NOOP保原。

舊負件（`bootstrap-normal-corrective-audit.md:16,29`）：①Node22真ERR_ACCESS_DENIED：returnDir未預建即列allow-fs-write；parent先建隔離目錄再spawn。②v2 manifest無parent，reader卻比undefined/null，source必拒；獨立驗phaseRef.parent=null。第二點舊執行未抵達，不能冒實跑RED。

驗收從無research-pack的raw/brief producer→K child request→P0全來源copy/SHA/public reader→grant→STARTED及stable NOOP；child只讀packet／driver、只寫returnDir，真拒讀P3。保原件。不採研究、不writing/complete。

後續仍阻正式：原研究checker/guard/transaction→同owner/run寫稿；phase1沿原exportWebNormalPacket/readWebNormalPacket ID，current＝lineage/completion ref，grant ref永保P0；再B／Desktop/mailbox／同樹CI/native。P0綠不代全鏈。依shared-desktop-phase-contract／舊audit，未發source票。

本輪僅供文靜讀，**0工具／執行／寫入／派工**。

## 裁定：ADOPT_WITH_MODIFICATIONS，尚不封exact ABI

採單一PhaseII＋B owner、W四domain、P薄Q純、共享T與pure L、P0 grant永久保留、P1沿原web真ID、v5 append-only及STARTED內r0／r1。方向可行，不需另建平台。

但以下接縫須先補封，才能供獨立tests／產品施工。

## 1. opaque handle可以成立，但closed method名稱還不是完整ABI

`openNativeDomainMechanics({domainHandle})`配WeakMap可避免caller自選callback／target；**安全性來自method實作，不是WeakMap本身**。

目前缺各method精確參數、回件、合法順序及可重入規則。尤其`rollback/commit/releaseGuard/reserveRevision/appendJournal`不能只憑handle仍live便任意呼叫。

須封最小operation狀態機：

- 每method核同PID／permit／generation／operation及當前步驟；
- 效果method只收固定role名，bytes／paths／revision由held snapshot推導；
- 跨`await`後重新驗證；每leaf的check與effect由同一私有primitive完成；
- 重複、跳步、交錯呼叫不能重寫、重reserve或提前清marker；
- 取出的method即使被保存，handle失效後也拒絕。

不必新增public API，但這些是測試expected不可缺的ABI條件。

## 2. 研究guard不可在W接受commit前留下未保護窗口

目前寫成：T成功→釋per-E guard→W驗after-state→研究receipt／event／record。

**W mutex不約束legacy Inbox writer**。釋guard後，legacy可合法改staged研究；僅在W讀回時核一次，不足以保證接受commit時仍是該after-state。

建議最小修訂：**native heldGuard跨到W研究receipt／event／record完成及最終驗回後，才退own marker／釋guard／退休global intent**；或供等價、可證無gap的既有鎖協定。legacy仍保原writing-prepare heldGuard生命期，不倒改其政策。

同時封清transaction-result何時可寫`COMMITTED`：它不能單獨證明marker已清或W已接受；完整own after-state才可做recovery-only收尾，零重新採用。

## 3. 原catch確實不能原樣搬進native

供示原碼有三個明確風險：

- `adopt:488–491`：任意錯誤觸發rollback並轉business verdict；
- `rollback:471–475`：吞錯後繼續寫marker／stage；
- `runWritingPrepare:532–533`：任意錯誤轉127，finally釋guard。

native adapter必須在**任何rollback、stage/status寫入、guard release之前**辨識並原樣上拋SourceCritical／UNKNOWN；foreign或identity未知時不得繼續效果。cleanup失敗另記，不遮primary。

before-intent唯讀preflight可回可修正的研究拒收；**不得把一般內容不合格泛化為ownership critical**。JSON目前把所有新錯一律`critical:true`，須區分業務拒收與真正source critical，或明訂兩者不同控制流程，不能靠字串判斷。

## 4. P1原ID方案採，但原export效果仍須真正接mechanics

供示`exportWebNormalPacket()`直接做`stagingDir/writeOnce`。W外層持handle或只包`exportPacket()`入口，**不會自動令其每leaf受W fresh核驗**。

須明封：native writing export進入哪個固定內部adapter，以及如何讓原export的同一body使用受控leaf primitive；legacy public形狀／manifest bytes不變。不能新增caller可供mechanics的公開選項，也不能在W複製第二套export。

## 5. v5 shapes可採，還缺三項狀態語意

- `readNativePhaseState`固定12欄對v3／v4缺失refs如何表示，須明訂；可由新P投影顯式null，**不能改W舊9／14欄讀回**。
- COMPLETED raw NOOP須限定**completion釘住的exact revision／parent／request／raw bytes**，不能泛指任何歷史r0／r1。
- `requestId`與`outputRoot`不可成為新namespace：首次操作後釘住，改值不能另reserve／重產。exact NOOP保原observed_at、原refs，零producer／journal追加。

研究receipt8欄、transaction10欄及v5 16／17／15欄方向可採；仍須逐operation封required-null／非null與previous鏈一致性。

## 6. 有限內部stack／pure L方案採附條件

`W→T/Web→openMechanics`的function-only回邊可以成立，不必假稱完全無module cycle；但mechanics不得再呼domain／public reader／T/Web入口形成遞迴。

L抽**同一驗證body**、無IO／clock／W/P/Inbox依賴的方向正確。須保原legacy驗證語意與deterministic derived bytes，不能為抽檔削弱驗證或另造第二oracle。

legacy DI只封在legacy closure可行；native入口不得取得該adapter、registration或可替換checker。

## 7. same-provider聲明須分清

`stageNativeWritingRaw3`沒有provider輸入，只能從held history綁原correlation；**不能因此證明raw3真由該provider產生**。真來源由已驗mailbox／same-CSE事件鏈提供，研究／raw3交接須核同writer、P1及已登記回件原bytes。

目前native大包機械橋接未成立，保`NATIVE_PACKET_IO_UNBOUND`；HTTP400負件如實保留，不以codec stub或模型抄base64填洞。

**下一步可先修訂並凍上述接口／expected，準備source-only tests；K／P0接受且owner停後才轉產品ownership。W15／P5及Web新增一export可作新版allowlist方向，但本次不是exact ABI最終接受，也沒有新增launch授權。**
## 裁定

- **SOURCE：REJECT；產品採用0。**
- **新集NORMAL：REJECT。**
- **串行checkpoint方案：ADOPT_WITH_MODIFICATIONS。** 僅採方案，不授本次施工，也不重置舊額度。

已讀所供writer／phases／tests／driver全文、差分及final raw；strict parser原函式全文未供，其可重用性目前依Root具名blob／audit，不冒獨立全文覆核。0工具／執行／寫入／派工。

## 本版具體結論

**P0物化有進步，但公共鏈仍斷。**  
現在確有來源copy與SHA讀回，不能再沿用「只有manifest」的舊指控。然而自產v2 manifest沒有parent欄，public reader卻比較其`undefined`與phaseRef的`null`，因此必拒。writer另有較弱validator，prepare成功不能代public reader、grant/start使用同一驗證規則。

**final RED原因與後續缺口分帳。**

- dev04：manifest **FileSystemRead**拒絕。
- final：`provider-proof.json` **FileSystemWrite**拒絕；parent未預建returnDir，與所供Node22.22.2官方source核對結論一致。
- final走到driver寫檔，表示本次P3拒讀檢查及member讀取已走過；但child只核長度，沒算SHA，沒有持久成功proof。
- normal test根本未呼public reader／grant／start，更未研究採用、writing、raw3／lineage／complete。

所以補returnDir只能修harness，不能預告正常全鏈會綠。**228／227／1、exit1、0skip**及4dev＋final用畢保原。

fresh gate、closed JSON／同bytes、immutable handle、同鎖effect、terminal先清active及研究盲restore等問題也仍在。writer fixture改清`provisioned.root`是局部改善；busy test仍等holder結束，沒有真並行BUSY證明。

## 串行方案：三項修改／封定

### 1. 封①的真正可用面，並切斷未接受入口

同意將任意`effect` callback改為**closed operation/input＋內建同步核心**；permit只證持鎖，不授writer權。nested mutator必驗同root／generation／有效期，過期或偽permit零效果；不能用async函式回傳Promise前的空窗冒同步leaf。

①只接受request→P0→**同一public reader**→grant→STARTED，以及prestart cancel／history／crash。研究採用、phase1、complete／consumer寫入必須不可達或先typed拒絕、零效果；不能把舊exports留作旁門。亦不可順帶採用日期route切換，讓正式author只回`NATIVE_AUTHOR_SELECTED`而無可用製稿路徑。

短鎖可跨有限內部機械await，但每次續行重讀fresh snapshot；等待外部provider前釋短鎖，持久owner仍STARTED。

### 2. 單一P0 reader與版本邊界先封，不替prototype自動migration

沿writer v2抽無反向依賴的純validator合理；public reader與freeze／grant／start共用，避免writer→phases→writer循環。驗完整expected members、所有refs／mode／own frozen packet、copy及原source freshness；v2 parent獨立要求phaseRef恰null，不拿不存在欄位比較。

**未部署、未接受的native v1 API可明示換新schema。** 不必為壞prototype做自動migration；舊partial／未知狀態保原件並fail UNKNOWN，禁止刪除、改namespace或當空狀態重買。accepted84的web/context/lineage/authority與r0/r1既有原件及行為仍須保留。

strict JSON可將指定Friday private演算法**具名衍生為小native utility**，標來源blob，優先不改Friday產品；不是現成generic export。新utility仍須核escaped duplicate、UTF8/BOM、nested型別及同Buffer hash/parse。

### 3. checkpoint交棒以真正正常原件，不以suite數接力

①至少交：隔離output、parent預建returnDir、child逐件SHA及P3拒讀、public reader→grant→STARTED、stable NOOP、真兩OS持鎖BUSY零effect、prestart取消歷史與持久邊界中斷。每案proof在teardown前保全；STARTED不能為測試取消或假complete。

①實際窄接受並凍結API後，②才接原checker／guard／transaction及原writing packet identity，走**r0→NOOP→r1→r2拒→選r1 complete**；③再接B。共用檔串行、CI／Apps無共用hunk才平行。各層接受不加總成全鏈接受。

**舊RED、UNKNOWN、caps全保；新票額度須另封。本次native／部署／真Claude／整鏈接受均為0。**
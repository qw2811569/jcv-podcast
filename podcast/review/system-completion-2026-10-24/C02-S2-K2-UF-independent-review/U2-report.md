**獨立裁定：REJECT_U2_RED_AND_INCOMPLETE；另有一項靜態helper guard阻點，非本輪實測產品RED。**

### 有限修正map
1. **API-triples**：annual_view是parser正規化投影，不等於raw annual array。改以同次owned原bytes經原parser取得投影比較；G/B、effective_ref須完整相等，逐P/Q核完整triple及內容、BASE兩authority欄null。直接assert `refresh(requiredRange:null).data.range.requested===B.required_calendar_range`，不能以後續explicit leaf range替代。

2. **API-deepfreeze／API-refresh-leaf-data**：實際取得read、refresh、leaf三個handle，各遞迴freeze、nested mutation及原件不變assert；三handle兩兩不同，leaf callback1。不可只在receipt寫三入口。

3. **PQ十個missing/drift**：補sameintent `prepare(write:false)`；各入口獨立採真post-injection／pre-API pins、args、error及callback。**REG-first-inactive**亦須真check與write兩入口、各零寫。

4. **AUX-receipt-census**：刪除非法`B.retrieval_ref`；只改receipt census，再同步request、import.retrieval_ref、兩D.retrieval.ref及後續DAG，才驗RECEIPT_INVALID。**AUX-audit-record**同理同步request/import.extraction_ref及兩D.extraction.ref，再重簽adoption→G→B→PIN/intent。原LINKAGE不是EXTRACTION證據。**PATH-import**也須同步adoption.import_ref；不能靠較早PATH攔截掩蓋其餘DAG不合法。

### AUX-raw-text：test-only不能閉合
本次receipt仍舊，故先RECEIPT_INVALID。若完整更新receipt metadata、audit及所有links，保留「TPEx raw content改、text不改」原mutation，`fresh`先進descriptor/sourceDescriptor，必先撞raw→text的EXTRACTION_INVALID，尚未到後面的admission。**指定SOURCE_ADMISSION靜態不可達，不能改expected迎合。**

供Root另處理的最小helper hunk：抽取／復用純五input admission斷言，在fresh既有aux-link驗證後、descriptor循環前核完整ref及ADMITTED bytes/SHA；保原annual parse位置與後續關係檢查。**不授U2修改helper或自行執行。**

### 37案採證／schema
`capture/emit/delta`須依shared schema交完整37列，FAIL先保存actual再傳播；不可硬寫PASS、零delta成功或補造計時。每入口真before/after及零寫比較；補baseline、mutation、reseal refs、args、cause_chain、identity與callback，不能用空陣列冒完成。

Root可補封版source／TAP行號、既有runtime及真已存值的mapping；四FAIL只有raw錯誤可映射，缺失receipt、before、variant、actual args／時序不能追填。現schema容許空invocations/null raw_location等只支援未完成記錄，不代表PASS合格。

全部靜態修齊且helper阻點由Root另行處置後，才可在具名授權下original selected唯一一次；executed=delivered，保首次原件。不重置修輪、不縮92／43，其他接受仍held。


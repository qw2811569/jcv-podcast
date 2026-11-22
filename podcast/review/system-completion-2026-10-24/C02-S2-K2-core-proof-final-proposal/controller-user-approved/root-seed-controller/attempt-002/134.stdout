**獨立裁定：REJECT_F_INCOMPLETE_ORIGINAL_CONTRACT；39項真PASS保留，不判為產品動態RED。**

### 有限修正map
1. **PART-delete-PIN**：保optional readPin及sameintent check，補`prepare(write:true)`；三入口各捕真post-unlink before／after，assert PIN仍missing及canonical零寫，不共用一份跨多call快照。

2. **TYPED-root**：補齊prepare／read／refresh／leaf／readPin五入口。先有正常baseline及真private handle，再用確實不存在的owned path；其餘參數合法，leaf callback0。現在兩份API後pins不能當before。

3. **BUSY-then-drift-retry**：先健康source＋foreign lock→BUSY，核lock bytes/inode不變、callback0；**之後**才改TPEx raw、保原pin，由fixture owner移除自己的lock，再refresh／leaf→REF_DRIFT、callback0。保既有retry進展，但舊順序不等於原contract。

4. **runRecorded／recordCase**：改為逐entry採證：注入後、API前取before；API後、cleanup前取after。分開注入delta、API canonical delta與cleanup；TIME5補實際bound/asof、±1µs／等瞬時及非目標前置assert。既有REF四入口、PIN兩模式、EFFECT identity等斷言保留，不另縮case。

5. **R5三案**：predicate內捕獲並保存實際error。parent保LOCK_INVALID／cause EEXIST及foreign file不變；metadata保存**wrapped LOCK_INVALID**，cause與EIO sentinel嚴格同物件，不能存sentinel代替；missing保存BOUND_ARTIFACT_MISSING／cause ENOENT。保callback0、own lock清除及零寫。所有finally不得硬寫PASS；失敗先存actual再傳播。

### aggregate／shared schema
39列須接上真逐call invocations、baseline/input/artifact refs、mutation／reseal、args、cause_chain、callback、時序及零delta比較；不能只用空aggregate指稱個案檔。file/source行1改真定位，clock按實際fixed_legal標示。只在fence內修現有local recorder，不要求fixture／新export／框架。

**Root可補**：從封版source、原TAP及已存個案原值補ID／行號／raw映射；用派送與執行封版另列正確e18c seed/tree，更正不得覆舊metadata，也不以combined tree冒單票執行版。

**一定需新run採**：漏掉的入口與BUSY步序、未存的逐entry before、actual args／起訖ns、三R5實際error，以及未捕獲的baseline／mutation refs。現有post-injection assertion可保其窄證明，但不能重建成歷史快照；不可由expected填actual。

全部靜態改齊後，僅在Root具名授權下original selected一次，source=executed=delivered；保首次39PASS原件，不自授執行、不動unit/helper/fixture、不重置修輪。U1及K2/S2／92／43／C14／CI／nativeformal仍held。


本輪僅文靜讀，**0工具／執行／寫入／派工**。

## 裁定：ADOPT_MODS；尚非PREDEV_READY_CONDITIONAL

24個handler確有具體操作，未見以missing API shim偽造能力；獨立namespace admission、真method delegation、guard原inode移至外部retention等方向成立。但以下缺口阻止封版，不能只待上游接受便launch。

### 1. Child終場協定退回「有RESULT即可過」

檔案：`podcast/tools/testlib/native-phase2-contract-fixture.mjs` → `Child.finish()`。

目前未核：

- 實際exit0／signal=null；
- stdout／stderr正常end及stream error；
- 唯一RESULT；
- 唯一、最後且狀態相符的footer。

因此RESULT後異常退出、重複RESULT或缺footer仍可能PASS。permission worker更直接`process.exit()`，沒有同等終場協定。

須補完整協定；timeout／未reap／stdio不完整維持HARNESS／INCOMPLETE／UNKNOWN，不冒產品RED。

### 2. observer仍是已指出有缺陷的舊讀回／效果模型

檔案：`podcast/tools/testlib/native-phase2-contract-worker.mjs`。

- `recordRead()`仍自建`readCursor=0`，未核kernel offset、寫後generation或chunk前後mtime／ctime；可錯拼完整`PRODUCT-READBACK`。
- pathname write沒有可靠的每次write-call事件；相同bytes重寫可被`lastWriteSha`去重，令零效果斷言漏記。
- append／truncate／cp及部分FileHandle替代IO未全面觀察或明報OBSERVER_GAP。
- `mutations()`仍把非create／truncate的O_RDWR open當mutation，可能false RED。
- fsync／datasync仍共用必達名稱，未封等價契約。

這些直接影響critical-stop、crash、await-drift與cleanup-only因果判斷，不能沿用「derived reviewed observer」標籤略過。

### 3. 缺boundary被錯歸產品RED；golden失敗分類亦不正確

檔案：`podcast/tools/lib/podcast-native-phase2.contract.test.mjs`。

`barrier()`在合法操作完成卻無觀察點時直接丟`ProductViolation`；這可能只是合法IO／hook觀察缺口，應HARNESS／OBSERVER_GAP，不能冒產品不足。

最外層catch亦未使用`GOLDEN_IDS`：golden普通assertion失敗會落`EXPECTED_RED`。獨立golden不成立須阻止框架admission，不能納產品負件。

### 4. 尚未測到native B正常consumer接縫

同檔：

- `P2-NORMAL-DUE-CONSUMER`只跑legacy鏈，再呼原Inbox／delivery gates；
- future案也只呼原兩個gates；
- 三檔中沒有真`consumeNativeAuthorCandidate`呼叫。

因此目前不能證明「COMPLETED native candidate→B→原derived envelope／Inbox」；B完全拒絕正常candidate或錯採future candidate，這些測試仍可能通過。

須另封B exact ABI，於同一真native完成鏈測normal採用、future零canonical效果及原時間／self-review門；不可用legacy成功替代。

### 5. mechanics攻擊拒收oracle偏弱

同檔 → `assertionsFromAttacks()`。

目前只驗有error及`/^NATIVE_WRITER_/`，未要求真instanceof、critical或各攻擊應有的HANDLE／STEP code。無關錯誤也可使攻擊案PASS。

reentry僅核重複呼叫的同步boundary，**不足以排除該重複呼叫await後的效果**；原第一條正常鏈完成不能補此證明。須保留各invocation的真因果證據，不能把同步零效果升格全程零效果。

### 6. guard正例只比bytes hash，未核同physical identity

同檔 → `P2-GUARD-W-ACCEPT`。

跨T完成至W receipt／event／record的正例只比`owner.sha256`及guard／marker類型，未比較已蒐集的dev／ino及marker身份。samebytes換inode仍可能通過此正例。

須比較原held guard／owner／marker身份連續性；foreign-swap負例亦補明核foreign inode／bytes保留，而非僅靠觀察到零mutation推定。

## 已採方向與邊界

ABI的固定cursor／in-flight、guard跨W完整接受、critical先於rollback／release、P1原export body、v5 append-only及completion exact tuple方向採。**同body實際抽取與每leaf安全性仍待產品Source核，spy不能單獨證明。**

目前維持**三檔Source待修、0執行**。4dev＋final1仍僅提案；K／P0接受停owner、Root新版完整selectors／closure／期限／capture及具名GO全部後置。原退休額度不返，本答覆不授launch或產品接管。
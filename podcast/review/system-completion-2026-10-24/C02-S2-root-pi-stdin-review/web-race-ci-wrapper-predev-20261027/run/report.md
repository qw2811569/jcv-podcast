本輪僅文靜讀，**0工具／執行／寫入／派工**。

## 共同帳目

原K唯一final **EXECUTION_UNKNOWN／124，不接受、不交棒P0**。74案PASS不能補整suite失敗；第二child原因仍UNKNOWN，不把context publication race當既成事實。舊票與退休額度不重開。

## A．Web race診斷：ADOPT_MODS，尚不Source GO

限定：
`podcast/tools/lib/podcast-web-session.test.mjs` 的該一case。

新版保留兩真SUT呼叫、共同GO、原winner／loser／r0 assertions；child拒收不會被轉成功，完整error保存也有實質改善。但還有三處阻點：

### A1．`coldTree()`本身可阻塞／讀錯namespace

`lstat→open`之間若regular換成FIFO，open沒有`O_NONBLOCK`，可卡住**cleanup之前**；directory遞迴也依pathname重開，未持祖先descriptor。檔案讀後只比size／mtime，未核named inode、nlink、ctime及完整generation。

須安全拒讀並保exclusion／INCOMPLETE，不能讓診斷取證再次成為無界阻塞點。取證亦需bytes／member／depth與總期限，不能只靠外層900s終止。

### A2．缺失proc與讀取失敗沒有完整分帳

cleanup最後只有「同startticks仍存在」才判殘留。`identity()`因EACCES／其他非absence錯誤回傳時，可能沒有startticks而被當已消失；census讀不到個別proc亦須保unknown。

**ENOENT／ESRCH才是absence；不可讀／身份不確定不是gone。**

### A3．未清場仍會離開case，原after hooks可能刪現場

目前UNKNOWN時destroy pipes／unref後throw，但沒有阻止既有fixture／scratch teardown。須明封未reap／identity unknown時的保留機制及後續launch停止；不能一面記「no cleanup claim」，一面讓原after hook移除未解決現場。

完成以上後，Root可另裁**一次targeted diagnostic**。其PASS僅證該case；其他tests被filter／skip不得計K接受。診斷RED／UNKNOWN即停，不自動進full final。

### optional barrier問題

先讓child1自然到READY再啟child2，**可作另具名的reservation-only競爭測試**，不是prewarm。但它排除了兩者context publication重疊，**不能替換原同時啟動coverage來宣稱舊失敗已修**。原原因UNKNOWN與較窄目的須分帳；本輪不採fallback。

## B．CI wrapper：ADOPT_MODS，尚非PREDEV_READY

三檔為全新scope；重用v2.1／H1不自動授新組合接受。以下為具體Source阻點。

### B1．UNKNOWN後仍可啟動下一group

`scripts/ci/desktop-ci-capture-adapter.py`

設`footer.execution_unknown=True`後仍繼續`for group`。timeout、ownership incomplete後必停止後續suite launch，僅保全／安全收尾；不能靠最終非零補回此契約。

### B2．outer adapter timeout只殺leader，未完成其後代清場

`podcast/tools/test-desktop-ci-contracts.mjs` → `executeAdapter()`。

`detached:true`，但signal用`child.kill()`；hard deadline則destroy pipes，沒有outer層後代ownership／reap／residual證據。若adapter被殺於H1 finalization前，capture或已setsid後代可留下。

須封adapter自身的受審監督／handoff；**內層H1不能證自己被殺後仍完成清場**。selftest只見wrapper exit也不得據此刪capsule／fixture。

### B3．frame decoder可接受只有「綠footer」的偽完整輸出

`decodeFrames()`允許零payload，再給`complete:true`及非空`groups`即通過；未核group closed shape、必需payload全集、receipt／archive hashes與footer一致。

須按固定catalog核每group必備frames及receipt關聯；缺整組payload、偽group、只有summary必拒。現frame selftest也只測尾LF與offset，未實作宣告的duplicate／reorder／missing footer／changed bytes完整反例。

### B4．safe reader仍缺完整祖先身份連續性

Python `snapshot()`／`safe_export()`只保最後parent fd及`readlink`字串，沒有持有並重驗完整ancestor chain。pathname相同不等原祖先inode；directory enumeration亦未核完整前後generation。

須補同fd／named／ancestor身份與真替換測試；目前unsafe靜態symlink／FIFO／hardlink不足以證race安全。

### B5．failure出口尚非全程封存

Node setup／Git／runtime錯誤只輸出stderr拒收JSON，沒有完整failure frames；`executeAdapter()` finally的fsync／close／receipt寫入也可能遮primary並跳過後續保存。

須保primary及逐項secondary，安全可得raw先封；無法完成footer時明INCOMPLETE，不以單行拒收冒完整proof交付。

### B6．封件與自測仍需補正

- plan ISR pin `e9d01d…`與供示immutable body pin `1257b5…`不同，Root須選定真版本，不可混稱exact reuse。
- actual checkout只有before核對，缺承諾的after drift核對。
- selftest golden失敗目前可歸EXPECTED_RED；須HARNESS阻止admission。
- selftest timeout未建立全域停launch，且fixture建置失敗前未完整登記資源。
- `CW-T-METADATA-ONLY`尚未具體測未列metadata／selector／expected變更；不能用Source delta一項代全部。

**兩scope均維持0執行。** B的新4dev＋final1仍是提案，須修版Source、完整private closure、真Python3.12／Node24及Root具名GO；不授CI／H2，不返舊helper退休額度。
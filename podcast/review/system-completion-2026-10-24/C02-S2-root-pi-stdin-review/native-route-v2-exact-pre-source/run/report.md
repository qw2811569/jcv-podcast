本輪僅文靜讀，**0工具／執行／寫入／派工**；未重算SHA或讀外部原件。

## 裁定：ADOPT_MODS

v2已實質落實前五mods：六API效果owner、主要closed artifacts、same-verified-bytes執行、USTAR分項限額／尾端規則、Doc UTF16／mirror／Unicode及closed安全error，方向承認。

但以下**exact接縫仍須補封，才能凍結完整獨立T oracle**；不要求新平台或泛型IO API。

### 1．W mutex不等於M已核permit

`withNativeWriterMutex(async permit => …)`至多提供鎖生命週期；**M不能自行核W private WeakMap，也不能把拿到callback參數當writer／phase admission已成立**。

須由W獨立owner封最小同步、readonly assertion接縫，例如：

`assertNativeWriterReadPermit({podcastDir,writerRef,permit})`

明定成功返回、真typed錯誤，以及核live handle、當前mutex generation／PID／root、writer身份與適用phase狀態；不收callback、不寫journal、不授任意效果。它不屬M本票owner，未封前不得mock成成功。

另須明定原mutex是否**await callback至settled才失效／解鎖**。每次外部await前退出W callback，完成後重新進入；同批若另有await，前後如何fresh admission須固定，不能只寫「fresh permit」。

### 2．immutable receipt與query兩階段完成衝突

目前同intent固定matching receipt，但query先有`SUBMITTED`、後又須`COMMITTED`；不能覆寫原receipt，也不能讓既有SUBMITTED永久擋住合法terminal收斂。

須封：
- ACK／terminal各自固定immutable檔名、prior refs；
- `reconcile-known(query)`如何只讀收斂；
- 成功後哪個receipt成為cursor權威；
- UNKNOWN原件如何永久保留而不阻止**已明授的known-ID readonly reconcile**。

同樣補local seal／bind／build／decode的operation、target及payload分支；現`attempt_target`只列external operations，與「所有local writes均有同schema intent」未閉合。

### 3．`bind`的attachments返回存在循環

`bind`發生於manifest upload之前，卻返回`attachments_ref`；完整attachment集合此時尚缺manifest UUID。

須選定固定語意：此時明確null／獨立非完整descriptor，或預先固定artifact ref但不得聲稱檔案已存在／closure已完整；manifest upload完成後由哪個固定step產最終attachments也須封。**不能第二次bind用NOOP返回新增內容。**

### 4．固定backend尚缺可測的wire→projection契約

六th API方向可行，但仍缺：
- 原CSE metadata／ingress／events的固定method、endpoint path模板、request及ACK投影；
- events起訖界線、pagination cursor、終場／idle判定；
- ingress `message.content`的確切型別與推導內容；
- 真Doc raw body／paragraph／element／textRun欄位至目前normalized schema的映射及允許忽略的格式欄位全集。

這不是要求保存raw provider body。須讓獨立T能構造**真wire profile**，而不是自行猜一個符合normalized schema的fixture。

### 5．正常producer→consumer還欠固定return投影

目前bridge寫：

`researchReturn={schema,phase_ref,provider_ref,files}`

但未在本packet封其schema值、`files`角色／型別及proposal到原P輸入的精確映射；writing的`raw3`亦須明定從哪些verified file refs安全讀成原API所需值。引用的B addendum本輪未供全文，不能據ref宣稱已核。

只需封固定資料轉換及原API回件驗收，不新增writer／callback；不得把「proposal verified」直接當W採用或B接受。

## 邊界

正式own fullDoc／same-CSE metadata進展按**Root實核證據**分帳承認，不再列為「不存在／必須新登入」；容量、部署版本與真製稿仍未證。

上述不阻私有T先寫已封部分；**未封部分不得用stub／假成功補成完整golden**。K仍UNKNOWN未接受，P0拒件保留；兩套4dev＋final1仍0、僅提案，本裁定不授執行、CI或native製稿。
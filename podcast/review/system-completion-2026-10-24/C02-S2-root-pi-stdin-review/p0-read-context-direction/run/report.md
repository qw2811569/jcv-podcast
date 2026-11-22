本輪 **0工具／執行／寫入／派工**。

## ADOPT_MODS——允許具名私有Source-only平行施工

方向可採：module-local facade、首次讀取前接context、同交易held snapshots、真checker core in-process，均對準原P1；不是用前後guard或簡化validator替代。A／B／C分工可維持，但須補以下三項硬約束。

### 1．區分「離開ambient作用域」與「退休交易context」

`leaveNativeReadContext(token)` **只能恢復ambient選擇，不能關FD或解除觀察**。

- W context須跨begin、第二次build、check／expected rebuild、packet與SOURCE_FROZEN完整接受、原intent退休及guard收尾。
- token須綁定原context／PID／進入世代，嚴格配對、LIFO；不能錯序leave或切換到另一交易。
- release僅在交易終結／失敗收尾執行；原primary保留，未完成後態不作磁碟清理。
- 固定同步作用域不得留下繼承context的非同步工作；不能以ALS存在便推定沒有逸出。

**Owner：A；B/C只負責固定entry的配對。**

### 2．FD lease不得破壞原held FD或冒充offset語義

目前「private read lease」仍需封清：

- callee的close只退休lease，不關context原FD；失效lease不可因數字FD重用復活。
- `readSync`的explicit position／`null` position及連續讀取，須保原有語義；不能每次從零讀，也不能讓callee移動context讀回使用的offset。
- `fstat`／FD read／readFile必須綁同一原snapshot及generation；不支援的options在實際IO前typed fail。
- branded native錯誤須原物件穿越所有既有catch；不得被 `catch { return false }`、缺料判斷或checker結果陣列吞掉。發生critical後，該context不得繼續提供成功讀件或接受結果。

**Owner：A實作；B/C逐catch閉合。**

### 3．容量限制不能直接宣稱等於既有packet合法域

32MiB／256MiB等packet限制，**不自證整個builder/checker讀取closure**亦適用；尤其1024files、256directories、depth32，還包含policy、schema、祖先與診斷讀件。

須明定：
- 各計數包含哪些資源、重複讀同inode如何計量；
- discovery、code-relative runtime資料及packet來源是否共用額度；
- 這是待核的context安全上限，不能當成已證不縮小正常合法輸入域。

超限維持typed capacity、不得截斷或fallback；若與既定合法輸入衝突，具名回Root裁定，不能改業務或oracle。

**Owner：A；Root核合法域。**

## 其餘方向不另加架構

- 市場兩checker抽出**同一原core**供native呼叫、legacy CLI保原契約：可採。
- IMAP維持實fs、原heldScope與四cap：可採，不強迫換facade。
- 未列callee真可達即具名停該hunk，不以其他模組已有facade冒全closure。
- W/P inventory與cleanup候選尚未全文覆核，本裁定不預簽。

候選仍為 **UNADOPTED／READY_UNTESTED**；不授SourceReady、projection/seal或執行。產品4dev＋final1仍全0，凍結T及舊負件／退休帳不變。
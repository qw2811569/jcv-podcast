本輪僅供文靜讀，**0工具／執行／寫入／派工**。

## 裁定

- **窄修方向：ADOPT_WITH_MODIFICATIONS。**
- **兩test source目前不接受作baseline／after驗收；先修框架，再由Root具名封版。**
- W `5c7f…`原SOURCE REJECT不變；未有新baseline實跑事實。

## 一、確定框架缺陷：REQUEST／RECORD可能因測試污染而假綠

位置：  
`podcast/tools/lib/podcast-native-writer-inode.acceptance.test.mjs` → `replaceSameBytes()`。

它把原檔保存在**相同journal目錄**的`.inode-original-*`：

- REQUEST：backup進owner目錄，違反`loadHistory()`的closed inventory：僅`request.json/events/records`。
- RECORD：backup進records目錄，違反固定sequence filenames。

因此未修W也可能因**額外backup檔**回`NATIVE_WRITER_OWNERSHIP_UNKNOWN`，通過`typed()`，並因同一污染令下一request拒絕。這不能證明產品辨識了inode替換。

**必要修正：**保留原inode到journal驗證namespace之外的fixture私有保存目錄，兩次rename及相關目錄fsync如實記錄；替換前後確認被測目錄除目標leaf外沒有新增項目。foreign leaf仍保原件、不清除。

另外`swapped()`雖蒐集`foreignRead`，卻未要求它存在便將成功結果判RED。**baseline重現本P1**須明核真正`WRITER_RESERVED`及產品實際讀到foreign inode；否則只能記其他失敗／未達，不可冒已重現adoption。

## 二、有界性缺陷：`controlByte()`的30秒不是有效deadline

位置：  
`podcast/tools/testlib/native-writer-inode-worker.mjs` → `controlByte()`。

`readSync(0,...)`若在blocking pipe等待，外層時間迴圈無法檢查期限。尤其READY後或SWAP_WINDOW等控制訊號缺失時，不能稱worker自行有界。

可由受審非阻塞控制機制處理，或明列由parent監督真kill/wait；**後者不是產品timeout PASS**。實際timeout／stdio不完整／未reap須維持INCOMPLETE／UNKNOWN帳，不能僅轉`EXPECTED_RED`後續跑。

## 三、same-fd正例有價值，但證據尚不足

`sameFdWitness()`確實要求原O_EXCL descriptor上的產品回傳bytes，沒有拿cold observer讀冒產品read；方向成立。但目前：

- 未斷言file／dir fsync與readback／close的完整順序。
- identity只比較inode、size、regular、nlink，未核read前後mtime／ctime等穩定性。
- `readReturned()`可拼接不同時間的chunks，不能單靠完整coverage宣稱同generation。

須補相應observer實際事件與斷言；不支援的合法IO仍列HARNESS／OBSERVER_GAP，不能算產品RED。observer見到stat也不等產品有比較它，最終仍須W source核查。

## 四、可窄GO條件

修正上述框架後，Root另封：

1. exact expected JSON／source refs／limits；本packet未供該expected完整內容，不能先簽其語意。
2. 完整787-path closure及原六selectors、107 tests／74 required IDs、四goldens；不把動態import既有test module造成的額外registration誤算成固定全集。
3. baseline須原W只讀，goldens PASS、0HARNESS；三swap逐案記清boundary及實際拒絕／adoption原因。
4. 新框架唯一final後停寫停跑；任何框架修訂交Root，不動舊59／9／FULL救綠。

## 五、W窄修方案

採**O_RDWR原O_EXCL fd保留至同fd完整readback、file＋dir fsync及最後identity核驗完成**的方向。注意寫後fd offset通常在EOF，讀回須正確定位，不能讀空或另開pathname充數。

成功snapshot必須來自該原fd的bytes與identity；最後核named leaf及祖先仍匹配。拒收保foreign／partial原件，primary不被close錯誤遮蔽；不得新增repair、rollback清場或放寬journal inventory。

原unused3不返；新test最多2dev＋final1、新產品最多4dev＋final1均保Root帳。**本答覆不授launch，也不提前接受產品或交棒P0。**
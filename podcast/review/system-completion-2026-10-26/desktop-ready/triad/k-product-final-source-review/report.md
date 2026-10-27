本輪僅供文靜讀，**0工具／執行／寫入／派工**。覆核帳採Root更正：predev1＋本次final1＝2，不重設產品額度。

## 裁定：W SOURCE REJECT；JSON／Web窄採

**不能將三檔整組接受並作accepted K交棒。** 101PASS成立，但供碼仍有一個具體physical readback缺口。

### P1：`writeOnce`可採入建檔後被替換的同bytes新inode

位置：`podcast/tools/lib/podcast-native-writer.mjs` → `writeOnce()`。

實際順序：

1. O_EXCL建檔，保存`created` identity；
2. 寫入、file fsync，核`written`與當時pathname；
3. **關閉原寫入fd**；
4. directory fsync；
5. `ctx.scope.read(dir,name)`重新open；
6. 只比`snapshot.raw.equals(body)`，**未將新snapshot identity與`created/written`比較**。

具體反例：在第3步後、第5步前，把該檔換成**相同bytes、nlink=1的新regular inode**。`scope.read()`內部只核此次重新open的前後一致，因此可成功；bytes比較亦成功，函式回傳並採用foreign replacement snapshot。

這不是泛稱pathname TOCTOU：缺的比較確切是：

**本次O_EXCL所建inode ≠ readback採用inode，但程式沒有拒絕。**

global intent也經此函式建立，因此缺口不限一般record。descriptor祖先錨定及NOFOLLOW不能補leaf被替換的身分連續性；同bytes亦不能代own inode。

此為靜態反例，**本輪未執行攻擊**。修復方向應保留原建檔fd完成同fd readback，並核pathname仍指向該inode；不能只補bytes比較或拿observer冷讀代證。

## 其餘source判斷

- **JSON `3d4f…`：ACCEPT_NARROW SOURCE。** grammar先由JSON.parse驗、同文字decoded-key duplicate檢查、BOM／fatal UTF8／nonfinite處理成立。
- **Web `24ce…`三hunks：ACCEPT_NARROW SOURCE。** 限accepted84上的供示delta：祖先descriptor安全讀、binding單Buffer及Git期限。Linux／nlink=1／unsupported fail-closed邊界保留，不重簽未供全文的其他consumer。
- W的own primitive snapshots、closed反射檢查、derived chain、terminal先驗後清及flock SIGKILL修復均成立；不復活已修舊finding。它們不抵銷上述新P1。

## proof與正常範圍

依Root核件，接受 **LOCAL Node24同版dev1＋final1，各101/101、68逐ID及FULL33全PASS** 的實跑事實；785pins／archive還原屬Root核定，本人沒有重算或解包。

正常跨process reservation→read→cancel→歷史NOOP已實達；但目前只能稱**已測案例通過**，不能稱K physical/durable契約全部接受。68仍非唯一oracle。

## 下一交棒

- 原產品final後仍停寫停跑，剩3dev不發還。
- **暫不以accepted K植入P0 baseline或轉交W。**
- P0獨立test-source-only及CI receiver方案原窄採可保，不執行未接受K。
- 此P1交Root具名處置、新版本／獨立負例與額度裁定；本答覆不授修碼或重跑。

不涉及舊manager票重開，也不升格P0／grant／STARTED／Desktop／native／正式。
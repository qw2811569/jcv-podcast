## 1．候選可作輸入，但U2/F現稿不能原樣派

**未接受不等於不可測。** Root可明示凍結「未接受候選」的source／fixture／實際exports，供37／39獨立驗證；不必先冒稱K2接受。

但目前有一項具體依賴：**所附fixture沒有receipt export；`record/save`是unit內私有函式。** 現稿要求兩票共用U1已封receipt exports，F無法照此直接實作，不能自行猜一個。

Root須先明確選定：
- 另有授權補共享receipt出口；或
- 修訂尚未派出的工單，封同一receipt schema，允許兩票在各自test內採證，仍共用原factory／reseal，不另造框架。

不可變界線：helper／fixture唯讀、原U1 blocks exact、兩票改檔互斥、37／39原mutation與guard不變；U1仍INCOMPLETE，92不縮、不用其他ID或footer抵原16。這不是授權U1R2或新執行。

## 2．哪些可補證，哪些不能補成歷史完成

**Root可真補：**
- 由封存執行版與原TAP建立16項精確source／subtest／raw／既有receipt映射；區分「原碼assert且PASS」與「實際捕獲的值」。
- 依原P/Q bytes補P2／BASE完整ref census；如實標為Root補充，不冒原truth.json已有。
- 按實際八exports及`reseal`讀取的state欄位，補完整介面／副作用／receipt契約文件。
- 用獨立public-API proof實測尚缺的TIME、default range、annual／policy-B一致性、各handle freeze及leaf新handle等，保存新run的真before／after與錯誤。

**不能因此宣稱原unit已恢復缺失assert。** 若U1 Done要求這些assert留在原可執行測試中，仍須另有授權修改test；外部proof只能補行為證據，不能替原碼補行。

**不可補造：** C／API／RANGE未捕獲的歷史全bank before、逐case UTC/ns/PID、actual error/name/cause及完整mutation前置。不能把API後pins改名before，也不能從expected guard推寫成實際捕獲。C的七件真before／after assertion只能保其窄證明。

因此52PASS、原16真PASS與正常原件均是進展，仍非完整U1 Done；沒有根據要求改helper。

## 3．允許逐bytes精確proof view，不必先修save才能隔離這次run

就提供的程式，evidence與repo均由`import.meta.url`相對推導；保留目錄布局搬入獨立view，固定suffix自然落在view內。**這是合法隔離，不是patch、skip或降assert。**

條件：
- 凍結完整required source／tests／inputs與相對布局；不得只copy五官方input卻漏P/Q、receipts或transitive依賴。
- 實檔獨立copy，不以hardlink／symlink連回可被覆寫的歷史輸出；新view的固定輸出prefix不得已有需保留原件。
- 核所有讀寫路徑不逃回原候選；每檔執行前後SHA一致。原命令既有dependency import須如實列明，不新增重定向preload或wrapper。
- 保存view實際cwd、Node24、argv、時序、raw與新輸出位置；不倒稱原Node22 run已修好。新before只屬本次view。
- 原native回收件保持immutable；缺依賴／路徑逃逸須停止，不用stub救通。

此方式解決**本次覆檔隔離**，不修復原test日後在原位置執行仍固定覆寫的特性，也不自授額外run。

fullK/S2、43rows及native/formal仍未接受。

**BLOCK_U2_F_AS_WRITTEN_ALLOW_ISOLATED_PROOF_VIEW_U1_STILL_INCOMPLETE**


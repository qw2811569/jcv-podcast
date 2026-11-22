**裁定：REJECT_S_C_R1_RED_AND_INCOMPLETE。** 原唯一R1已用；不授新Cloud、補修、重跑或apply。

真Node22結果為 **16 tests／15 PASS／1 FAIL**。新增regexp使`post-close-trigger.test.mjs`整檔無法載入；不能稱原117項已恢復，也不能把舊17項OTHER_ASSERTION統一歸因或抹除。

## 五組source／proof複驗

### 1．stdin／heredoc：**source局部閉合，shell證明未閉合**
Node入口已改async並await，兩個新shell函式已移出原Python heredoc，原兩種syntax缺陷的source有修正。

但新test regexp自身SyntaxError，shell整檔測試未執行。literal檢查即使可載入，也不能代真shell→Node publication證明。

### 2．checked pair：**重大改善，仍OPEN**
`publishOne`已固定兩份checked raw、驗nested closed keys，leaf重讀同pair；final只改artifact_ref.path，並readback兩份canonical，這些進展可保留。

仍缺：
- partial／crash／resume對自己的pair及immutable B的處理與證據。
- 各target／phase的實際promotion、cleanup及雙process漂移收據。
- bound reader驗pair後又用`readJsonObject`重讀payload，未保證最後返回的是已驗raw。
- ref仍以`JSON.stringify`比較，會把合法key重排當不同語義。

四個窄PASS沒有注入checker後pair替換，不能證完整interleaving契約。

### 3．stage語義：**OPEN，且有明確caller不相容**
current shell preclose設定：

`PRECLOSE_COLLECT_DISPOSITION="ran"`

但writer只接受`created|skipped-existing`，序列化亦原樣送出。**正常真正跑collector的preclose會被拒**；目前沒有preclose正例抵此缺陷。

另READY仍可帶`recording_lane_exit_code=-1`寫成功，而原reader只接受0／3；新增READY測試正是沿用此payload，沒有成功經ready reader。其他lane／phase／alert組合及preclose時序仍未完整對照原caller。兩purpose enum仍不是實際operation purpose/range gate。

### 4．CLI／bound check：**部分修正，required routing仍OPEN**
重複flags、字面alert、exported mode/alert、writer physical root及registry先選E均有改善；legacy錯誤message位置亦恢復。

但：
- reader只以latest sidecar辨bound evidence；B／其他owned residue或sidecar遺失仍可能走legacy。
- 缺context／pair錯誤仍多用非critical `PostCloseWitnessError`，不是完整typed source拒絕。
- `parseClosedJson`以出現U+FFFD判無效UTF-8，會錯拒合法編碼的該字元，不能等同嚴格UTF-8解碼。
- bound check正常成功、缺件零寫及own-source拒絕尚無完整收據。

### 5．shell callers／RAW_FIRST／typed：**OPEN**
current 29–85仍只按額外argv決定bound writer；owned residue漏flags可進Python legacy。

兩writer的Node非零直接exit有改善，但其他caller仍未閉合：
- collectors、run-slot、reveal、evaluation等真children沒有傳context。
- 多個直接child非零仍進`block_run`或best-effort後再寫witness。
- `run_or_block`新增grep只是部分log字串分類，不能抵完整sealed typed傳遞。
- RAW_FIRST的witness check也未傳context；已有bound companion時會因缺flags失敗，不能證delivered／handoff-retry正常分類。
- consumed baseline/import故障隔離、collector0/model0、完整C14不退未驗。

## 窄PASS與最終界線

四個OK只收：直接Node writer的兩target publication、**呼叫前**drift拒絕、duplicate／alert拒絕，以及final companion部分欄位與legacy錯誤prefix。最後一案用ep999先被registry拒絕，**不是bound ready reader正常成功**。

同五檔final-before／executed／after／native一致，且before早於run，版本缺口有改善；不能補normal census或actual receipts。

真shell正常全phase／alert／preclose、partial/resume、A/B獨立PID/barrier/nextPublication0均未閉合。A/B/V外owner整合可保持具名pending，不能免除frozen fixture可做的本票正常證明。

**S-C source不接受；保原RED停票。K2、原92、43rows/90、same-version fullK2/C14/CI及S2/native/formal全部held。**
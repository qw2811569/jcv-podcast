**裁定：ADOPT_MODS。**七個必要owner範圍與正常線方向成立；補入下列私有交接定義後，足以封本次normal-operation契約，**不代表Source接受、施工授權或完整callee閉包已證**。本輪0工具／執行／寫入／派工。

### 1. P→nested W：明分兩種custody

在`podcast-native-phases.mjs`抽同一packet-read內部body，固定接受已驗args、P scope及opaque operation custody；public三API不新增欄位。

- **mutex內：**P兩個正常call site直接進內部body；nested W沿原真permit、同L，不再呼無permit的public入口。
- **standalone：**P最早mint唯一operation／L，建立私有read-operation token；W具名readonly內部入口驗token的登記identity、PID、generation、active及root，借同L建立自己的FileScope，仍完整驗writerRef／authority／history。
- token只能共享readonly operation，**不能通過`checkPermit`、取得寫入權或冒mutex持有**。P最後關子scope、撤銷token並退休L。禁止以scope物件形狀或裸ledger作憑證。

跨module接線須明列為具名internal ABI，不算新增public caller選項；其註冊／借用／撤銷不能由caller JSON完成。沿用同步body，不另造ambient fallback。

### 2. retired intent：證據留W，不交quota裁權

最小方案是不把「退休例外」傳入ledger。

W原private preparation record保存原snapshot、FD及unlink後完整retired ns；只有固定退休讀回closure可用它，逐次核原custody、nlink0、absence與whole bytes。一般來源仍由原scope強制regular／nlink1。

ledger只接**已commit physical identity與實際allocation length**計high-water，不自行要求nlink1，也不接受`retired:true`。如此不需新增可流通退休authority；錯FD／錯generation由W在charge前拒絕，原baseline不刷新。

### 3. schema：延後初始化成立，補cache邊界

`prepare-industry-map.mjs`移除top-level explicit schema讀取／解析／compile；`dateLabel`不觸發schema初始化。

同檔共用schema-bytes驗證／compile body：
- legacy wrapper依原規則取得bytes；
- native只能吃IMAP同L有限讀、核固定pin的Buffer，缺bytes立即拒，無fallback。
- native每operation仍須完成該schema custody／charge／pin；不能以先前legacy或其他operation的validator cache跳過。可重用編譯結果，但不得混用規則或可變Ajv errors狀態。

一般Node loader不納新框架。

### 4. 另兩pure-bytes接縫

`podcast-web-session.mjs`兩階段原規則抽取及metadata順序成立；DTO不得替代固定root／staging檢查。

`episode-contract.mjs`共用原registry／types驗證成立；**UTF8解碼與SHA須保持原`readJson`語意**，不要順手改成另一種raw-byte摘要而漂移既有receipts。labels只呈現、不開檔。

以上補約不新增P1或額度。98>80停票不可重開；Root另裁後續command治理，本文件不給新80。仍須完整Source／closure接受後才到原dev1；凍T及dev4＋final1全0保留。
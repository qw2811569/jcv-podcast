本輪僅文靜讀，**0工具／執行／寫入／派工**。

## 一、K單檔窄修：ACCEPT_NARROW_CONDITIONAL_ON_ROOT_EXACT_FULL_FINAL

限定檔案：

`podcast/tools/lib/podcast-native-writer.mjs`  
42438B／SHA256 `d3ceced12fdf811aa880d56aa2babdd80e621e9efe880625aff753b2b129bad2`

供示diff已閉合原P1：

- 原O_EXCL fd改O_RDWR，保留至驗回完成；
- file＋parent-dir fsync均在原fd仍開啟時完成；
- explicit position 0完整讀回，另核EOF；
- 原created dev／ino連續，written→after→named比較完整`FILE_IDENTITY`；
- snapshot取原fd回傳bytes／stat，不再關fd後重開pathname採入foreign inode；
- 失敗直接UNKNOWN，沒有新增repair／rollback或清foreign路徑。

三個供示after swap結果與Source一致：真typed UNKNOWN、`acceptedForeign:false`、無foreign read。未見本次diff的新具體阻斷P1。

**cleanup限制明列：**原`closeFd`／`FileScope.close`在有primary時仍抑制secondary，沒有新增獨立cleanup audit。這不遮換primary，也不是本次inode修復新增的缺陷；**不阻此次窄修接受，但不簽「secondary另帳已完成」或一般cleanup契約接受。**

### 生效條件

Root須核唯一final：

- exact同W及完整凍結792pins；
- 同六selectors、107／107、74 IDs、四goldens；
- 0HARNESS／NOT_REACHED／skip／UNKNOWN；
- 完整stdio、archive、原件、reap及final seal。

目前final仍pending，**不得先記整K已接受或交棒P0**。dev107PASS及3270archive屬Root實核，本人未重算。final後停寫停跑，unused3退休；原W5c7f拒收／101final負帳保留。

## 二、native adapter方案：ADOPT_MODS；非exact ABI封版／Source GO

承認最新technical正例已從273B推進至**原CSE真32MiB入站**及**actual create input→完整Doc→inner UTF8**核回。NFD在create前被模型改寫的負件保留；改以實際create input作新生成primary，語意成立，無須模型自算hash。

仍須最小補封：

### 1. 五API不是全pure，須清楚劃分效果owner

`sealNativeDelivery`寫archive／journal，其他API返回`*_ref`也涉及落盤；不能總稱五個pure API。

須封每API的sync／async、exact statuses／errors、寫入位置與NOOP／UNKNOWN狀態機。Root external mutation intent由誰安全落盤／互斥亦須明定；**不能留下Root自行用pathname寫journal的未審接縫。**

### 2. ref輸入尚不是完整closed ABI

須補`uploadResultsRef`、`ingressReceiptRef`、create input／result、Doc metadata／全文response、proposal及receipt的exact schemas與關聯規則：

- UUID／DocID取真服務回件的固定欄位；
- delivery／manifest／attachment全集一致；
- research與writing r0／r1的request、revision、parent一致；
- parsed receipt只供資料核對，不自授attestation。

`delivery_descriptor`目前亦未明封原`request_ref`如何綁入最後packet manifest，須補推導／驗回規則。

### 3. verifier不可hash後再以pathname重開執行

bootstrap須安全讀取已釘verifier，**執行同一已核bytes／保持受驗descriptor的等價方案**；不能hash檔後再`python <pathname>`，留下替換窗。

archive解壓亦須持續計量，分清file bytes總量與tar header／padding總量；封USTAR end blocks、允許padding及拒尾garbage規則。全部驗完才解包／publish，partial UNKNOWN不重買。

### 4. Doc全文判準須落到真descriptor與結構schema

保留「whole text＝actual create input＋恰一已證structural LF」，不得`trim`／`rstrip`。須封實際`get_document`參數、tabs/body mirror位置、revision及range型別；鏡像若同時存在須核相等，不能任選一份忽略差異。

正例要含**actual create input本身含NFD、CRLF、inner BOM、尾LF及非BMP字符**；另保模型改寫早期fixture的負件。technical三短字串不代真研究/raw3容量。

### 5. 安全error保存政策收窄

「safe public error code/message/body」仍太泛。採本機closed分類／數字碼及必要安全欄位；未分類provider body、exception字串、URL不得因稱public便入journal。primary／Doc業務內容與credential／秘密body分流，redaction失敗維持UNKNOWN。

以上可作**獨立Source-only測試工單的修訂方向**；不是施工或執行授權。既有headless全文reader、formal same-CSE caller、真P0/P1 archive／內容容量及B exact入口仍各自待驗，**不要求新OAuth／重設／新session，也不宣稱normal、手機或formal已完成。**
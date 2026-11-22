## 分票裁定

| 票 | SOURCE | 正常checkpoint |
|---|---|---|
| **K** | **REJECT** | **REJECT** |
| **Raw** | **REJECT** | **REJECT**；5PASS僅保synthetic局部事實 |

**兩票採碼皆0，不能互補。** 已讀所供完整產品／tests與原件；Root還原、SHA核驗不冒本人獨立執行。0工具／執行／寫入／派工。

### K真正阻斷

- JSON parser的fatal decoder先吞BOM，後驗失效，與final RED吻合；另`\s`接受非JSON空白，`__proto__`賦值破壞own-key語義。不能只補BOM。
- `request.json`先於intent落盤；另一request_id可避過無intent的partial。需要同namespace的global intent先於reservation效果。
- CANCELLED retry先清active，後驗cancel intent；壞intent可能已造成效果才拒。
- active只驗單record/event，沒有完整history鏈；subject／authority／path／transition綁定不足。`existsSync`漏dangling blocker。
- named lock與held fd身份、祖先／regular讀驗及跨process crash proof未閉。

final **37／36／1RED**保原；stdout缺259B、五archive無payload，不稱full raw。真4dev＋final已用。

### Raw真正阻斷

產品與fake共同使用錯schema：**頂層token、metadata `file_id`、pending/processing／缺status也成功、inventory字串搜尋**。所以5PASS不能證真協定正常。

另有獨立P1：config語義pin缺、忽略exclusive失敗、snapshot重開未驗便外傳、NOOP未驗原snapshot、reconcile不讀已知遠端、receive journal未核root、dirfd退回pathname、constructor leak／cleanup遮primary，以及HTTP正文可能洩密。四archive皆caseproof0。

保真3dev＋final1；剩餘dev不授封後改跑。

## Independent Conformance方案：ADOPT_WITH_MODIFICATIONS

採測試作者／產品作者分權、K與Raw並行、Raw兩checkpoint串行。必要封定三項：

### 1. 先凍契約與golden來源，不讓reference client成第三套產品

**K最小API**維持四入口及`NativeWriterError`，另純JSON parser；不新增P0。凍結request/ref/error/state、global intent及terminal順序，不能照候選放寬request_id。accepted84 resume／Friday機制只證可衍生的持久／解析規則，**不等於已有native K正常實作**。

**Raw最小API**保原四public操作；IO checkpoint若需測private wire，只封具名窄adapter，不新增通用provider平台。每個expected欄位附**來源檔SHA＋定位**：

- nested auth取shape-only原件，秘密slot全synthetic；
- inventory／fileParams取真installed descriptor；
- `fileId`取真tool schema；
- retry/success/PDF取官方Files source，標明哪些是source-derived、不是canary實跑；
- metadata／完整b64取273B安全golden。

schema的`file_uri`字串宣告與描述／真object行為有矛盾，須以**已驗provided-file object及對應descriptor metadata**具名封清，不能只用一般JSON-schema型別拒絕真合法路徑。

reference client限測試；fake必拒錯參數，raw必來自實際PUT store。不可import候選validator來決定expected。

### 2. 分清golden PASS、before RED與框架錯

每測試票的**1 harness dev＋1 baseline final**應跑同一完整owned closure：

1. golden/reference fixture正例先PASS；
2. 固定候選SHA的conformance測項預期暴露產品缺口；
3. load／syntax／缺檔／fixture失敗另列HARNESS_ERROR，不能算產品RED。

測試框架不是必須先讓壞候選基本正例全綠；但必須能證明**合法輸入可被正確golden路徑處理**。baseline每項須列實際斷點，不能一個auth早拒便宣稱所有durable故障皆已測到。

K故障注入限測試側具名持久邊界barrier，不加產品clock／checker／任意effect callback。允許壞候選未抵達後段時記 **NOT_REACHED**；修復票須逐步跑到全部必需正常／故障斷言。

### 3. Root先修capture／交件，再交產品作者

- seed即封精確raw exclude、顯式stage allowlist與outbound diff大小檢查；**exclude不能擋已tracked檔**，須另核cached清單。不刪舊595份原件來湊小包。
- controller要求各必需case產物存在、非空inventory、archive payload實際可還原；只收到archive metadata或caseproof0即缺件。
- 每輪同一完整suite／fixture／JSON closure；產品SHA可隨dev變，凍結tests／expected不變。final前後產品pins相同，完整收至footer／exit；timeout另記INCOMPLETE。
- test bug停票交Root具名修訂並換版本；修訂後的接受證據不得沿用舊test SHA冒同版。產品作者不能自行改fixture救綠。

## 更快而不降門的順序

**Raw先只修一條273B golden wire鏈**，連同constructor失敗清場；不用先跑大檔與全部crash矩陣找基本欄位錯。wire接受為工程checkpoint後，durable suite必須沿**同一IO實作**接上大檔、UNKNOWN／reconcile／NOOP／receive，兩段整合全綠才可採runtime。

K先交跨程序 **A reserve退出→B read／cancel→C新owner→A歷史NOOP不動C**，再以同factory展開durable crash；不再先堆只有parent的綠例。

「兩個同方案corrective後重評」可作Root停損規則，**不是本人新hardcap，也不是自動獲授第二票**。舊票停線／caps／UNKNOWN全保。nonce回件只影響真Desktop通道，不阻上述獨立工程，也不需再向本人詢問parser或封包失敗。
## 裁定

- **K新三檔：尚不SOURCE接受；可進獨立test-v3 baseline。**
- **產品suite有條件GO**：先完成下列封版／期限修正，仍同票最多4dev＋final1，不預支PASS。
- Desktop路線與兩項環境恢復：**ADOPT_WITH_MODIFICATIONS**。

本輪僅供文靜讀，0工具／執行／寫入／派工。

### 一、K source：主要舊P1確有修復，尚有兩個先處理點

已見global intent先行、完整role-derived鏈、terminal先驗後清、descriptor祖先走訪、FIFO非阻塞open、binding單Buffer及JSON grammar／duplicate修復。**未見足以直接斷言正常鏈必敗的新確定反例**，但不等於已驗正確。

1. **7000ms不能直接當整次authority操作硬界限。**  
   `resolveFixedAuthorityRoot`含兩次最多5000ms的Git查詢；`inContext`又直接呼叫一次、經`resolveLineageAuthority`再呼叫一次。須分清：
   - 單Git child期限；
   - 整次helper期限；
   - 測試worker／controller期限。  
   不得讓外層7000ms先殺掉，再把未抵達目標的timeout當產品讀界線RED。封實際呼叫預算與具名timeout案例，不要求放寬成無界。

2. **W的flock仍用預設timeout killSignal。**  
   `withNativeWriterMutex`的`spawnSync`只有timeout5000，未如Git指定SIGKILL；不能稱同樣具有拒TERM有界性。採既定有界策略並保原錯誤／cleanup語意，或明列尚未保證，不能漏帳。

另保兩項驗收限制：
- v3須能觀察`/proc/self/fd/...`實際mkdir／unlink／dir-fsync；不能沿v2 pathname辨識缺口製造NOT_REACHED。
- `readRegularIn`新增Linux限定及nlink=1是共用reader行為變更，須由11caller／17site回歸證明合法資料不被錯拒；不稱已跨平台。

**baseline必對原before跑；產品新三檔不混入golden。** 新9項與FULL suites本輪未供source，不能先簽其框架；凍結前須獨立審清語意、closure與期限。附件舊工單仍寫「兩產品／59」等，Root須用具名addendum明確覆蓋成三產品／68＋FULL，避免雙重規格。

### 二、原Desktop對話：下一工序可沿既有路線

回件可保為**原對話接件能力的窄證據**；Doc正文不是raw UTF-8證據，環境ID也不是獨立nativeRun。

下一步最小順序：

**Root封session packet原bytes／manifest → 原對話接件並回報逐件bytes／SHA → 驗same-session binding → 已接受reader／grant／STARTED門成立後才授真正製稿 → 收真稿件與lineage。**

不新增Claude writer／對話，不因執行端是Cloud要求本人重做Desktop或Mac安裝。現在仍不能稱可製稿；K／P0／mailbox／真稿件接受各門照保。

### 三、Raw Cloud環境恢復：採納，carry原dev1

可用固定測試子程序env移除六proxy及`CODEX_CLOUD_TASKS_BASE_URL`，但須：
- 只作用於該測試launch，不改live HOME／設定；
- own proxy負例仍真執行；
- 新manifest/controller版本、fixedenv及原dev1 carry明列；
- **剩3dev＋final1**，續單不重買額度，三frozen helpers不變。

### 四、Node24漏resource恢復：准一次具名final-only

條件是同candidate產品與tests零改動，先封computed-resource完整closure及缺件來源／SHA，再跑同完整suite；**不是把舊final洗成無效**。

舊LOCAL63／1、Cloud64PASS與新增恢復final各自保留。若再缺資源、改source或需重跑，停交Root／Pi重裁，不自動續。

**14:06Z是工程目標，不是驗收捷徑；目前不宣稱已可用，native／requiredCI原門不變。**
# Root封定 Raw durable 六項契約與下一 Source-only

原IO task/3dev+final1及14PASS原件永久保留，unused1退休。2b812候選未獲Source接受；本窄scope不是重跑IO舊票。Root採獨立38+原14方案，以下解掉計畫的六個pending，送原Pi實質裁定後才dispatch。

1. safe provider error 新增可選 closed `provider_error`：恰有 channel、operation、category、numeric_code、retryable。channel=`http|jsonrpc|tool|transport`；operation=`files_create|files_put|files_finalize|initialize|inventory|upload|metadata|fetch|rpc`；category=`unauthorized|forbidden|rate_limited|unavailable|timeout|protocol|remote_error`。只由本機受審映射給值，numeric_code只接受HTTP100..599或JSON-RPC signed32整數，其他null；retryable由已知status/category推導，不能沿provider raw值。原public.message只可用產品常數，不保留不可信body/message/data/content/URL/account/exception repr及其secret-derived hashes。原錯誤碼FILES_CREATE_FAILED/FILES_FINALIZE_FAILED保，JSONRPC/tool provider錯為APP_PROVIDER_ERROR；本身protocol/timeout retain typed primary。只保可行動分類，不丟成同一APP_TOOL_ERROR。remote UNKNOWN絕不自動retry，原官方finalize retry流程另保。
2. stdin write/flush與read/parse/notifications共用從RPC開始的monotonic deadline；bounded queue/thread若用必完整關閉reap，不能只對read設限。AppServer精確繼承parent原有CODEX_HOME（如有），不允許caller config換家、不搬憑證。正常時間上限與MAX容量不下修；小deadline僅test-private故障場景。
3. 已完成NOOP驗當初durable immutable snapshots + manifest-bound mapping + 完整verified receipts；不再依mutable source當snapshot。complete local NOOP 0auth/AppServer/HTTP；只說本地完成證據，fresh remote由真reconcile metadata+fetch證。任何缺損或foreign identity都UNKNOWN，不能rebuild/reupload。
4. receive互斥、before-effect durable intent、先驗全部remote，再受控install/fsync file+parent+receipt。partial install無complete receipt→UNKNOWN/HOLD保原件，0自動重裝/清鎖；complete receipt且exact output才NOOP。無新公共repair入口。
5. reconcile只沿實有durable receipt的known fileIDs做真metadata+full fetch bytes/SHA，0search/猜ID/create/PUT/upload。可在完整verified knownID原件足夠時只補local mapping commit；未知/foreign/drift保UNKNOWN，0重播。
6. 真CLI保原source與argparse/__main__，test-owned runpy worker只one-shot trace綁兩個facts seam後即移除；OS kernel argv與effective CLI argv分欄如實。跨host trusted sender/mailbox binding另有owner與契約，本checkpoint不放寬mapping.config_ref或偽稱跨host已接。

## 工單與邊界

下一Cloud只新增三個test/helper source，0產品import/compile/probe/test；Root將完整三source回收/獨立靜讀，再封LOCAL完整57+新closure與原Node capture v2.1。測試owner新有界scope最多4dev+1baselinefinal（原plan的1dev只是建議，非本人硬上限）；原exact52全跑，goldens4PASS/IO14全部PASS/0HARNESS，baseline產品RED如實。所有source/資料唯讀，沒有產品修復救框架。Source-only雲端作者不得開模型、重送或先執行。整份新框架接受凍版後，獨立產品owner才有新scope4dev+final1；兩檔SDK/README ownership，原Unused不返還，原Pi full source與正常證據必審。Source-only並行不代表baseline或產品已接受。

32MiB真payload與全raw保，deterministic高壓縮明標；不聲稱512MiB/256MiB最大包已驗。outgoing暫封32MiB整包（Root metadata傳輸預算，非產品限制），單stage全raw≤1.6GB；測試前free≥4.3GB、產品前≥9.1GB、每stage前≥2.7GB。超限保證據停metadata回收，不截短或殺首RED；沒有新的suite額度。現Root29GB以上free可行，仍每stage真量。

Done還要52逐ID/allPASS產品模式、同源前後pins、全OS/RPC/HTTP/stdio/footer、regular-only可逆archive、Source原Pi；CI/native/正式/Desktop/手機/自然觸發保持各門，不以本票綠代證。

## 原Pi追加裁定全部採納

原Pi report `triad/raw-io-source-and-durable-plan-review/report.md`：Source仍REJECT；IO成果窄採。Root逐項採：原碼是FILES_FINALIZE_UNKNOWN保UNKNOWN，不沿早稿FAILED誤名；numeric_code拒Python bool。RPC從serialize起且cleanup buffered flush亦受界。NOOP全manifest原bytes/config/snapshots/step receipts/mapping互相綁。receive另測不同manifest重疊同output；exact既存採用亦安全讀驗fsync。CLI必same hashed buffer dispatch，實測hash後換檔；one-shot trace bootstrap尚未接受，需獨立原Pi供碼審。SDK全域namespace信任由Root固定不可變config/pin提供，測caller換journal不能沿原授權；不宣稱單靠SDK現在已全域阻止。exclusive同bytes換inode與file/dir fsync失敗必測。保38 ID但追加具名subcases在cases JSON；不能只測其中一個就說全casePASS。

完整suite900s；ordinary case30s/32MiB normal180s；產品cleanup grace5s/外層harness安全清場5s分帳，實際unbounded child若依capture成UNKNOWN就停後續launch。完整raw每stage1.6GB；outgoing32MiB整包、5stage測試/5stage產品上限，gzip單stage4MB/base64 5.6MB僅傳輸預算，非原件刪減權。舊plan16MB/2stage/1dev建議已由此與同步cases metadata明確取代，原歷史全文保Pi packet。Source-only0執行不因此扣/洗既有IO或下階段cap。

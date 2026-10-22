Root 已完整讀602e09b的C1設計與C2C3報告。C1尚未採用，請先依以下Root設計初審收斂，Root正送Pi；C2/C3我們會獨立同點重跑。請立即移除@unittest.expectedFailure，讓已知C1測試保留真正RED，不把OPEN包成portable exit0；待C1實作才改綠。所有舊負例與原件留。

# Root 對 602e09b 的 C1 設計初審：REVISE／送 Pi

新設計只限既有 sealed prep library 的 close；不是新 CLI／driver。C2/C3 source 另核，不以設計審替其簽字。以下是工程範圍決定，不向使用者再請一次已授權施工的批准。

Root 接受：把完整 expected／Environment／jobs 讀取移到最終 host fence 前，並以有限被動監測涵蓋後段；不接受僅把最後 epoch／Refs 查詢提前、然後擴大成不可觀測殘餘。原契約仍是已觀測 foreignRefs／epoch／property／host drift 在 Unref 前拒絕，不用事後 GC 失敗取代前置拒絕。

要先閉合的設計細節：

1. **保留真正末端 epoch／Refs／deadline／drain**。若仍有同步讀取位於 parent fence 後，須以封閉、具 custody 的被動證據覆蓋其間 host 漂移；不要只搬移第6次jobs，或把 known source precondition 改名 residual。可以提出從原Root hold派生的純資料FD/watch證據，公開prepare不增加caller override。parent-only watch在送unref後才讀，無法在child Unref前攔截後段；watch精確生命週期、parent/child誰讀哪個buffer、最後檢查與唯一mutation的順序必須明確。

2. **coverage與別名**。設計只watch parent directories，須證明透過另一個hardlink／既有可寫FD修改原inode也會被偵測；必要時直接watch同custodied file inode。bootstrap／完整artifact closure是可由其他root流程改寫的host檔案，不能宣稱不屬持續可寫狀態而排除。既有 `_BOOTSTRAP_PROVENANCE`、policy與held FD可派生固定集合；範圍外不得由caller選。沒有 watch 的 missing unit search layer也須有固定可驗的新增/換inode偵測或明列拒絕。

3. **嚴格 close 期間凍結已接受 index**。合法 releaseRefs advance 可在holding／close最初recheck先驗證、durable再採用。進入最終close fence後若又改host policy，可直接拒；不需要為close中的並發index修改增加特例。若仍提案容許，必須依精確檔名／event/witness辨識，不可把 `/etc/jcv-podcast` 全目錄事件一概交給policy-only檢查，漏掉同目錄bootstrap變動。

4. **fail closed與保全**。overflow/unknownwd/FDswap/read error/alias/stale epoch拒；不清sticky service執行錯誤。合法B3 hardlink只在holding，strict close始於原restore完成後，不能對外推廣ctime忽略。parent/child death、timeout、已送Unref未知等保持真LOST/UNKNOWN_PARTIAL，不自動續期、重送或finally假cleanup。所有已接收事件含拒絕路徑完整durable；watch有界、唯讀、無writer exemption，結束FD不洩漏。

驗收是原C1第6次及所有末端讀取注入持續FS/metadata/bootstrap/policy漂移、Refs/epoch/property信號、別名寫入、parent swap／missing layer變化、overflow、合法holding→restore→close、原GC後序cookie、proc audit ROFD與所有失敗路徑。新測試不得用 expectedFailure／skip 讓已知RED變exit0；保留真失敗直到修通。

請 Pi 對此封閉設計與作者97行提案給具體 ACCEPT_DESIGN 或 REVISE，不要求把全外部世界原子化；同時說明最小足夠的資料watch/FD範圍與最後順序。設計通過才讓作者實作C1；Root不採用僅移動讀取、不監測的較弱備案。

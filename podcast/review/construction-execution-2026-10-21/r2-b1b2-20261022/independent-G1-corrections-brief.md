請窄複審 Root G1 修正 `855d1f26316c1fa4e17d9bd1b0835e8ba7cdaa60..c3122b689fc8ed0db7766fdd4aeac475cfdcf4eb`，只限 native_trust.py 的 _ci_checkout_witness/_verify_ci 與G1tests；當版完整source可讀 origin/p3/b3-r2-completion-20261022 @ 3f65d179eea1c353e946f128c7d41c9e6c47a62d。你原0dff的N1，Pi判成G1-B1/B2阻擋，Root已用原consumer真重現「完全沒新witness仍收／矛盾bytes+sha仍收」，已修而非只留建議。

請先讀 root 同目錄 G1-correction-report.md、G1-Pi-counterexamples-before.json/after.json、G1-final-root-receipt.json及其獨立50案raw、pi-G1-F6-source/review.md，再追完整producer→原始log→consumer。

現在嚴格消費唯一正確step的header/六欄全部rows/seal，context/run/attempt/source/actualmergehead/parents/tree與API/projections全部相符，重算entries/bytes/canonical row-order digest及bounds。原生check_run_id以真API check_run_url對映，和workflow job_id分別驗，正例故意兩數字不同。GH step-prefix及本輪從歷史119032228052原生API log觀察到的timestamp/BOM/Run group/postcleanup格式都測。缺件/重複/截斷/換序但seal不符/跨step或job/錯ID映射/bool-as-int/錯raw/projection/source row bytes/sha均拒。四workflow原tests/timeouts/checkout/M1exact prefix維持。

請獨立給 G1_SOURCE_ACCEPT 或 REVISE，不依你舊接受或Root測試斷言直接簽；可做小portable counterexample。不跑長matrix、不動VM/CI/metadata/部署/source/pins。新中途49案log曾被50案重用，已明列不可接受且保留原收據，見G1-intermediate-receipt-correction.json；只核final-root獨立raw。F6保持你/Pi/Root已接受兩檔source，本輪不重審。

另交你讀一個 F5-C1 設計審：作者 branch最新602e09b的 F5-C1-close-fence-design.md 97行；Root設計初審是REVISE（Root同目錄F5-C1-root-design-review.md稍後推送；內容會在下一則附上）。C2/C3已另修，但C1未實作，Root已真重現第6次jobs改config仍Unref1。請給最小充分封閉設計的獨立判斷，保留末端epoch/Refs/deadline/drain與受控host監測、不接受把明列前置改名residual；不要求原子化全世界、不加caller selectors/driver/CLI，不改SOURCE28/canonical/Permit/Boundary。Pi設計同步審。C1只審設計，不簽F5 source/NativeSession。

交付僅 podcast/review/construction-cloud-2026-10-22/independent-G1-corrections-review.md 與 -seal.json；C1設計可另寫 independent-F5-C1-design-review.md。分列exactSHA、實讀/實跑、pending，commit/push原review分支，不cherry-pick implementation、不回退他人。Source-only接受均非operator-release/CI/loaded50/native/staging/formal。

--- ROOT C1 DESIGN REVIEW ---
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

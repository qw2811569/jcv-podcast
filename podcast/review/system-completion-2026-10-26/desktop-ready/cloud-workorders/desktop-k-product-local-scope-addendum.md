# K product LOCAL：三檔／68 cases＋原完整回歸

Root於2026-10-27覆蓋舊prep工單的「兩產品／59」欄位；舊工單其餘邊界、舊負件與上限保留。依原Pi `triad/k-authority-read-boundary-plan/report.md` 及 `triad/k-source-predev-and-route-review/report.md`，這是0launch時明定的同票擴權，非新額度。

產品owner恰三檔：`podcast/tools/lib/podcast-native-writer.mjs`、`podcast-native-json.mjs`、`podcast-web-session.mjs`。最後一檔只准readRegularIn、resolveLineageAuthority的binding單次Buffer讀取、gitRead期限與必要private安全read primitive；不新public API／schema／authority override，不跨consumer改碼。W的flock沿timeout5000ms明封SIGKILL／maxBuffer65536B，保primary及cleanup原語意。

完整同版固定selectors：writer.contract、json.contract、新writer.acceptance、原podcast-web-session.test、原podcast-source-freeze.test，不filter、不只跑新增案例。原59expected bytes維持；9項supplement另封Root metadata，cases總68，但FULL suites的TAP數另帳，不能相加冒native涵蓋。先獨立tester在原79ed/33f2/web84跑golden／before RED，Root/Pi審凍SHA；產品作者不能改任何test/helper/expected/golden來求綠。

產品capture仍最多4dev＋final1，source寫作目前0launch，新的完整manifest／dependency_ref／source closure封好且Root GO後才執行；所有load／compile／probe照計，同一suite自然跑到footer。final封後不再改版或執行。新的tester-v3 baseline額度另明具名，原v2測試與早期Cloud拒收額度全保留。

三層期限分帳：單Git child5000ms／SIGKILL／65536B；resolveFixedAuthorityRoot兩Git，inContext直接與lineage最多合四Git，另flock5000ms。單public worker父監督30000ms、FS helper/boundary30000ms；KA-GIT-BOUND第一個Git故障外等7000ms。READY7000ms在任何public/Git之前。固定語意batch owned4步120000ms、frames7步210000ms，非caller任意timeout；整suite controller900s。原59凍observer的7s不作整個產品硬上界聲稱，真observer/closure缺口交Root處理，不能削弱安全IO。

此票只writer reservation/read/cancel與共用reader安全窄修。K→P0、grant／STARTED、研究／寫稿、B／mailbox、Desktop、native staging／formal仍另有原門；68 PASS不能單獨代全部接受。readRegularIn11caller／17site須由原完整回歸及source逐項核。未接受source不採到main／R2／K2。

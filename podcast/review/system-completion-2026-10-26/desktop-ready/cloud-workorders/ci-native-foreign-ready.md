# CI foreign process post-exec readiness：只修fixture起跑時序

本人原同scope有界窄修持續授權；Root具名新窄修方案，需原Pi審後才發Cloud。不是舊票重送：identity票0dev/final1確實RED，19 methods/4 subcase failures，完整footer，所有pins封版不變，永久保留。舊握手票dev1RED/final0及其他各票cap亦不變。

## 已核根因／輸入

input=accepted84祖先＋原四CI產品；exact helper 26096B/SHA d70b741da527f6e882210bff66aa44945645be03fe0af273dd816d0fec8c7b64、兩YAML及七protected pins不動。test目前33337B/SHA05498e1108248660cd01572cf4cca1b3e4fd00ee35cbc2e168cca91baaa7f097；所有18其他method byte/body保持。這些是未接受候選，不是Root已採用。

原full final stderr6734B/SHAaef495e10492f95f3bc23b3d69338510ec644fc8d406aceda58ceadfa192b194：19 methods、4 subcase FAIL、exit1。Root還原40個regular raw745839B，逐manifest SHA驗；四case original discover→指定grandchild/provenance→escape ack/proc→normal/fault→adopted exact waitpid與cleanup齊，frame真重建receipt+6streams。唯一差異是foreign_before緊接Popen尚未child ready，四個argv皆空；after正確argv，pid/ticks/ppid/pgid/sid都同、仍活且無收到supervisor signal。不能刪argv invariant或把現RED改綠。

## Owner／最小改動

產品owner只 `scripts/ci/podcast-desktop-preflight.test.py` 的 `test_finalizer_real_normal_and_monitor_fault`。不改helper/YAML/其他18methods及既有assert、不加filter/skip/放寬條件。你不是唯一作者，不覆別人，不啟模型/Cloud/再派工。

只為fixture foreign process加入真post-exec ready handshake：
1. foreign Python child啟動後，以自有fixture路徑atomic發布ready JSON，含自身pid/start_ticks（以及可核pgid/sid），然後繼續活到測試結束。main保存exact spawn argv。
2. 從Popen成功起立即在try/finally保護內，readiness的等待／讀回／assert與supervisor全受保護；最多3秒單調deadline，沒有ready/child死亡→真FAIL，bounded清回自己foreign child，不執行supervisor、不把None/空argv當baseline。禁止用sleep猜ready或inject proc/table。
3. child ready後parent從真/proc獨立取相同PID/ticks、ppid=parent、pgid/sid=foreignpid、非Z/X、真cmdline用NUL參數邊界split成argv list，非空且逐項等保存的exact spawn argv list，才記foreign_before與啟supervisor。不得模糊substring或只比join字串。ready只是barrier，不代proc身分。
4. 保原六個穩定欄位相等、foreign.poll None、after非Z/X、零foreign signal。state R/S可變規則保持。原三direct/grandchild original discover/edge-before-escape、兩模式ACK、normal/fault及所有cleanup/receipt/frame assertions不變。
5. observer保ready ack、verified before/after、exact argv與事件順序；將ready原件和原case raw在fixture teardown前存到controller proof root。若handshake失敗，保失敗raw與own cleanup，不能revert test藏執行版。

## 明確執行上限／full capture

**0 dev、1 final、原Pi1**。不跑node/Python compile、filtered test或額外validation；第一個且唯一suite就是19method全檔。靜態read/diff/metadata可做，不執行產品。在完整語義修改及diff自查後freeze source，執行一次：

`python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/ci-foreign-ready-capture-once.py`

此Rootmetadata controller封exact `python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`，O_EXCL final intent／helper與七pins／fullstdout+stderr/footer+exit／before-after SHA／完整raw reversible archive。即使出RED亦等整個suite到終場（900s bounded），不能首RED停止；final後不改product／重跑／revert。raw精確排除`/podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/ci-native-foreign-ready/raw/`，小summary/intent/archive/manifest入完整native diff；不將大raw整批git add。

Done=19method全PASS、4真case ready/escape/raw/cleanup可核、Root/Pi source窄接受；仍native trial0／產品整鏈未驗。若finalRED保執行版/fullraw/final且停該票，不編成功、不重設舊額度。Root另提H1 accepted84+exact4CI products一次feature smoke、H2最終整合單DraftPR觸發required4+native，總native計畫2/每版1，必Pi覆核後Root執行；這不由作者觸發、不改資源／VM／billing。

Root release：原Pi triad/ci-native-identity-source-review/report.md已真SOURCE REJECT、readiness方案ADOPT_WITH_MODIFICATIONS、H1/H2有條件同意；本工單已封NUL argv逐項比對、spawn即finally保護、失敗也保ready/proc/error與bounded own cleanup（proof保存次錯不可跳過cleanup／蓋primary）。Root依本人持續有界窄修授權新具名scope0dev+final1+Pi1；舊票finalRED/全部上限不動。input-selection.json所選4產品仍未接受，只有Rootmetadata controller另封，main/R2/K2未採碼。

# R：原唯一 R1 source/test 作者工單

這是原 R 首票被 Pi REJECT 後的唯一 targeted fix；首次實作與初審均已用，這次原 R1 實作與一次原 Pi 複驗尚未啟動。收到 Root 具名放行的實際 Cloud task，現在修改下列原 allowlist、完成全部六項修正並真採證；不再停等歷史 DRAFT／K2接受／Root另RELEASE。本文的本機製備不等於已提交。

你不是唯一作者，保其他 owner 與原證據，不 revert 他人。此票一次 Cloud 實作，不買第二容器或額外修正輪；開發最多3個驗證命令，封版 final 恰一次，之後一次原 Pi R1 複驗。final RED／partial／missing 即保原停止，source/test 跑後不再改或重跑。所有初票負件與缺件保留。

## 唯一 source／原 tests

production 只有：

- `podcast/tools/prepare-friday-release.mjs`
- `podcast/tools/freeze-published-calls.mjs`
- `podcast/tools/selection-validation.mjs`
- `podcast/tools/run-podcast-card-job.mjs`

原 selected tests 及 final 順序：

- `podcast/tools/prepare-friday-release.test.mjs`
- `podcast/tools/freeze-published-calls.test.mjs`
- `podcast/tools/selection-validation.test.mjs`
- `podcast/tools/run-podcast-card-job.test.mjs`

其餘 source／tests／fixture／lock／runtime manifest／dependencies／K2／K3／四 legacy 函式都 readonly；不加產品模組、test path、harness、probe、stage wrapper、新 schema／brand／lock 或 callee 票。原四 flags、closed3 full triple、closed7 companion、每 process 真 K private handle、outer ownlock→最後同步 source leaf 全保。descriptor／companion 只運輸配對，不是 authority。

## 本次 exact source 與歷史時序覆蓋

唯一 native branch `p3/s2-original-r1-author-inputs-20261025`，seed `d3406a716b22b4da42b5c589d7a9ade867fff59b`，tree `222a05bccc19c3a2a1bf0dc99f863ffbd7cd8268`，parent `a1939fd6ce3ba949a69ca1c80a33830b8a69025e`。repository `github.com/qw2811569/jcv-podcast.git`。此 seed 只在 a193 加三份完整 readonly authority，20個原 M/T/R/X native source/test bytes 不變；本票八個 actual inputs 是原 R 初票 native bytes，source 仍未接受。

Root／K2 physical overlay、HEAD/index 和 accepted84 只為歷史／保護觀測，不是此 remote source；不切 refs，不要求它們等 seed。先核 native checkout／Git inputs／實際 Node，再改八個 owned files。K2 固定34204B/4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f；K3a129、prepare-calendar／fixture／官方／P/Q與四 legacy declaration/body 全保。不得改 helper、採 c836 或 U1 failed prefix，也不得在 legacy validator 加 K gate。

原完整工單與裁示隨 task 全文提供；其中首次派送、舊5af source、歷史 accepted84 before、DRAFT／等K接受／舊C04 import／第一個 development RED就停等時序，由本次 exact seed、現在式 author grant、共同未用 R1 裁示及本票 API 裁示覆蓋。原 scope、Done、normal／金融／真clock／已錄發布保護與所有接受門不變，不把未接受 dependency 當作不能開發或可略正例的理由。

## 唯一 R1 六項 source 修正 map

以下位置以本次 seed 的 R 原 native source 為定位；完整初 Pi report 與 Root API 裁示是本票權威，不只修 parser／測試。

1. **F38 release 真 child 與逐群 writes。** `prepare-friday-release.mjs` 的 `defaultFreezeRunner`、`defaultIssuanceFreezer`、`retireRevisionFreezeOutputs`、`prepareFridayRelease` 是實際修正區。消除 `sourceEffect(()=>freezeRunner(...))` 包 `spawnSync` 與 child 等待的長 leaf。依本票 API 裁示，在同一 owned module 保原無 context 同步 public API，給 source-bound 路徑獨立 guarded async branch／具名 async export，CLI 真 await；真同步 start＋同步 PID bookkeeping 同次 fresh leaf，child completion await 在外，child 按 closed4 自己取得 fresh handle。不能整個舊同步 runner 塞 leaf、先 start 後檢查、stub／預計 PID 或微任務後記帳。retire unlink、promotion/disposition、pre-freeze receipt、child 回來後 FROZEN receipt、comparison child 與 failure background append 按實際 effects 分開 fresh；callee 已自守本地 atomic，caller 不重包成 nested leaf。

2. **F20/F21 card writes、真 spawn 與同步記帳。** `run-podcast-card-job.mjs:1350起` 的 `persistState`／owner accounting 以及 `exec`／`startGuard`／同步 `onSpawn` 整體修正。owner accounting 的 atomic、continuation marker、prompt append、initial/stage/budget/attempt/history/pending/post-response/unknown/failure 各 actual write 皆守；不能只 guard state 最後一筆。K3 startGuard 已持 start leaf，onSpawn→persist→persistState 不再次取 leaf；真 start 與同步 PID/reservation 記帳同次完成，await／completion／classification／finally 在外。保原 C06 attribution、cap、budget、resume、active child 真狀態；已真 spawn 不能記 spawn0 或另買 counter。

3. **F22 真 promotion 與本人採用。** `run-podcast-card-job.mjs:2180起` await import 後的 archive、`promoteFridayCompanionCandidate`、candidate canonical adoption、human/receipt readback 全部到真同步 leaf，helper readonly。兩原群各自覆蓋，不能以後續 persistState 代 canonical 已守；本人採用與既有 actor／授權來源不移除、不捏 owner同意。

4. **四入口 required/public routing。** release／selection 的無 handle API、card public wrapper／CLI、freeze CLI，以及 partial／resume／existing／check 早返都封。先用原 operation selector 解實際 E，context 不選集；有 own immutable B/G／PIN／bound residue，或任何 partial context／選新 profile，必進 required validation，不 fallback mutating legacy。只有真無 bound evidence 才保原零 flags legacy。root／raw duplicate keys／repeat／type／unknown／closed shape 不依 key order；每入口用自己 operation 的 immutable B 核 E/date/purpose/actual demand union，不能只信外傳真 handle。card 外層 owner/seal/lease 在來源核驗前的寫入亦按實際 boundary 整理。

5. **F39/F40/F41 exact payload 與 companion pair。** `freeze-published-calls.mjs` browser awaits 後 snapshot atomic、direct selection freeze、freeze caller selection freeze、`selection-validation.mjs` JSON／MD report 的每個 actual target 都有自己 closed7 sidecar／full triple、same checked exact bytes pair、最後 source＋原 pair 重讀、canonical readback、partial/orphan/resume 與 cleanup 原件。既定 suffix actual payload path + `.calendar-source.json`；artifact_ref.path 用該 payload 的 podcast-root-relative path，bytes/hash 用 raw bytes；draft→final 只 canonical path 改值，其餘來源欄與 payload bytes/hash保。每 target 自己 pair，不共用 latest/run/alert sidecar。保持 source locks／原 transaction／ownlocks 與真 clock、published_at/consumed、SOURCE/M1/Permit／金融 gates；preview/check 仍 readonly，不能當 freeze 成功，source invalid 不 rollback canonical 洗回。

6. **所有 catches／typed 及真 proof 閉合。** issuance `ReleaseBlocked` wrapping、freeze/selection CLI只印 message、card `INPUT_BLOCKED`／failed-state persist／new Error 與 finally cleanup 各路徑檢查。先辨識 source-critical 和 `CHILD_START_CLEANUP_INCOMPLETE`，原 error object/code/critical/cause 上拋，下一 actual mutation/start 停止，不寫 business FREEZE_FAILED／background receipt／failed state 或重購抹掉。ownlock cleanup 另帳，不掩原 critical cause。原 tests 中補真 public caller normal／所有14 groups兩OS、晚phase／await／catch／resume、legacy同步 return／CLI 和原 assertions；不只 regex／partial parser或 fixture 綠化。

## 原14 groups、normal 與依賴缺件

F20-E01/E02/E03/E04、F21-E01、F22-E01/E02、F38-E01/E02/E03、F39-E01、F40-E01/E02、F41-E01是原最低分類，逐 actual phase/iteration/await/return/catch/finalcleanup 展開，不是14 cases或 coverage。每群 same final source 先真 normal public caller 到真 effect，再用兩獨立 OS A/B：A 固定 own B/G、leaf外 barrier；B 漂移已 bound ref；A 下一真 write/start delta0。保原合法先前 effects/budget，targets bytes/SHA/inode/missing、actual typed error/cause、PID/argv/UTC/ns/runtime、counter/barrier 和 own cleanup 分別採證。

M/S/V合法 reviewed artifacts／原 financial/clock/日期／normal鏈仍真缺，不造 accepted卡／STOCK／owner交易或金融核准，不用 CASH/MISSED/WAITING、安全拒絕抵正常；也不以 pending 免原 frozen fixture 已可做的正例。V/S/M/T/R/X foreign source與其失敗 tests只 readonly；不在此票修別票。初票八 native blobs 證版本；226/62與browser歸因只 public-final selfreport，沒有 raw/before/executed/after／normal／twoOS，不能倒填原件或由缺件推沒跑。R1用新真時間與本次原件。

## 開發3次與唯一 final、採證

按完整共同 R1 裁示：最多3個 author development 驗證命令，只本票四原 testpaths（可選既有case）或 owned Node --check。不能新增 probe/harness/testpath、用 shell loop 包更多組，或把純 syntax 當功能證明。每版 source pins/executed、actual argv/PID/cwd/絕對 Node/version/UTC/ns/exit/fullstdout/stderr及第一失敗先保；dev RED可在原 allowlist內修。freeze final source-before/executed 後原四 paths／順序／concurrency1／無filter focused 恰一次；總max4 commands，finalRED/partial/missing即停，跑後0edit/rerun，PASS也不擴suite。

Cloud final argv只有：native實際絕對 Node、`--test`、`--test-concurrency=1`、上述四原 testpaths；僅移除舊 controller-only `--import .../C04-C05-R4/dependencies.mjs` 兩 argv。0新loader／borrow controller node_modules／降 Node24 最終門。真Node22就記22。Browser前置只依共同 R1 全文窄例外：先核本checkout installed Playwright/lock/CLI/browsers.json，再真缺時使用其 pinned CLI、native Node、owned temporary cache固定 chromium一次；失敗/OS庫缺保原，不擴install/來源/版本/VM權限。

產品改動前建立唯一 raw evidence 前綴 `podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/R/author-evidence/`，只原件與metadata/docs，無新產品或可執行harness。每 dev/final 版本八 owned及actual import closure、before/executed/after、argv/PID/runtime/UTC/ns/exit、完整raw/TAP/FAIL/footer、兩OS/counters/barriers、typed/cause/cleanup、normal payload/B/G/companion/checker/index/journal/rawrefs 在cleanup前存，manifest列 raw bytes/SHA，全部可隨 native diff 回收；缺件逐項如實，不寫空陣列／假 before／合成ns補真證。不要只交 source 或 author摘要。

## 有限接受與交付

交原四prod／四tests完整native diff、每版真採證與缺件；source接受由 Root 與原 Pi R1複驗裁定。一次Cloud實作、一次原R1複驗，不再自修／重送／新增review。原 normal／雙OS／43rows90groups／92／fullK2／C14／同整合樹四required CI／native/formal、Root/controller Node24/C04必要驗證全部 held，不由focused綠抵Done。rollback只不採own hunks，保原raw／refs／locks／額度／已錄發布事實與他人工作。

# C14 十二個 unique source：獨立新工程覆核

## 結論：REJECT

只判本 candidate 十二檔，**不採入 source、不簽 full CI／formal**。原 plan thread `f689ba75-f693-47c3-b2ff-f1aa9e46657c` 是全案計畫覆核，非「原 C14 工程覆核」；本報告不沿用其 ACCEPT_PLAN。Root accepted `622f12` 目前僅含 C08，不能當成本十二檔已接受。

- 唯一 candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-closure-r3-20261024`
- base：`9c1f29800005529832313c7e56298110eedaba7b`
- seal：`d573be80b0df267aaf170db74f1075dbd0e7daed`
- 首次完整 byte pin 與最後 fresh source/ref pin：見 `read-receipts.json`、`fresh-pins.json`。

## R1 — A 項仍有阻擋：六份 duplicated helper 把雙市場資料全濾掉

位置（相對 candidate）：

| 檔案 | current receipt pack／canonical pack filter 行 |
|---|---|
| `podcast/tools/friday-card-scope.test.mjs` | 81／87 |
| `podcast/tools/friday-legacy-usage-accounting.test.mjs` | 51／57 |
| `podcast/tools/friday-recovery-busy.test.mjs` | 47／53 |
| `podcast/tools/friday-recovery-launcher.test.mjs` | 47／53 |
| `podcast/tools/friday-recovery-render.test.mjs` | 47／53 |
| `podcast/tools/lib/friday-runtime-resources.test.mjs` | 47／53 |

靜態、可逐行追溯的反例（沒有執行 candidate）：

1. 六個 helper 均從 `researchFridayFixture(t)` 開始。未變動的 `testlib/research-card-integration-fixture.mjs:378–395`，`seedMainline()` 寫入 `ep60/market-pack.json` 的兩筆 rows：TWSE／TPEX，date 都是 `2026-10-02`，`breadth.scope=ordinary_share`。
2. 六個 helper 的 walk／`replaceAll('2026-10-02','2026-10-23')` 先把兩筆 date 改成10/23。
3. 上表 canonical filter 再保留 `row.date <= '2026-10-22'`，因此兩筆全部刪掉，得到 **`as_of:2026-10-22, rows:[]`**。current receipt pack 也採相同先替換、再截止過濾的方式，沒有補10/22的雙市場資料。
4. 後續 rebind 重新計算 SHA／bytes；它只使空資料的 receipts 自洽，不能證明普通股資料仍存在。對應的10個舊 setup 現已通過，也不能推翻這個 source 反例。

這違反本輪 A 明列「保留雙市場 ordinary-share rows／raw」，不是要求在休市 delta 製造行情：**`market_delta.rows=[]`、`new_sessions=[]` 應保持；不能把 current／canonical market pack 也清空。**

兩份 shared fixture 的第二張 Cloud diff 已補10/22 TWSE／TPEX rows 與 ordinary-share breadth，並保留 breadth50、scan metadata、CLOSED observation／finalization／seals；但補丁沒有覆蓋上表六個副本。因此不能只憑 shared 三 seam 的負測通過就簽整個十二檔。

**有界修正／驗證要求：**讓六個副本保留合法10/22雙市場 rows／raw 與其 receipts，不造10/23行情、不放寬原正負斷言；為這六路徑加入或提供實際生成輸入的非空 TWSE／TPEX ordinary-share 檢查。修正後另交新 seal／原始證據即可；本 reviewer 未改 source、未代跑測試。

## A–C 的其他核對結果

### Provenance：通過 byte 層核對，不等於語意全過

- 十二檔 disk bytes／length 均吻合 source-pins12、sealed Git blob；base bytes／hash 也吻合。
- 全量讀取、逐 hunk 記憶體套用兩張 Cloud 原始 diff 至各自 task `source_head`，累積十二檔與 candidate exact；native-author 原件也與 diff 內 bytes exact。
- task1 `task_e_6adbfedb80188323b25d39a15d5f4b54`：304992 bytes，SHA `ffd5611312b4c4ae6a6c03fbcf92cf7033daea0468e3f45ff5d70a8f021c5bc9`。
- task2 `task_e_6adc059b92708323aa805c2d402e060d`：293095 bytes，SHA `464bc3c903d92e74107e5222a1ea7e48db943ee7cafb09512155545676a39644`。
- Cloud2 自封 source pins 只有5檔，漏的兩個 retry／trigger test pin 是 controller 補件；未冒稱 native-author 自封齊全。Cloud1 browser missing、Cloud2 Node24.15／browser403／36 fails、原種子30 fails均保留，不用 controller 綠覆寫。

### A：shared closure／原10 setup 部分成立，整項因 R1 不成立

- shared future／generation 的 airday10/23、market as-of10/22、空 delta、exact `requiredClosureRecheck('2026-10-23')` 語意成立；未改年度 calendar／真實節目狀態。
- 已讀兩版 `closure-negative-harness.mjs`、`closure-negative.json`／stdout、future／generation／scope JSON rows：有效 closure PASS；重封 SHA 的假當日行情、stale preclose、缺 exact recheck、receipt SHA drift 均 BLOCKED。
- 原種子30案與本次原生 stdout 按完整案名對照：29案 pass，剩1案是下節 async RED；其中原10 duplicated-setup 案全 pass。此為既有 raw 的唯讀對照，不是 reviewer 重跑。
- 原有測試本體／正負 assertions 未因本十二檔 diff 被刪；fixture 生成資料仍須另過 R1。

### B：F1 imports 與 F2 real-helper 分開核對；本範圍未見阻擋

- isolated ESM copy lists 補入 literal imports：`closure-witness.mjs` → `research-mainline-strategy.mjs`；已沿直接 import chain 檢視，未將 F1 綠當 F2 證明。
- `post-close-trigger.sh` baseline resolution 移至 EP53+ consumed-source classification 後，仍在 T−1／preclose early exit 前；retry code1／4仍先處理，`block_retry` 不寫 witness 的原保全路徑保留；同-air-date／weekly consumed-source guard 未被移除。
- 原始 `f2-real-helper-harness.mjs`、`controller-verify/f2-real-helper/receipt.json` 及每列原始 stdout／stderr／log／pin：Wed／Fri × brief／staged × existing／missing／blocked，共12組 seed RED→candidate GREEN。
- seed：實際注入 faulty baseline helper、helper probe exit1、witness 被改動、child exit2；candidate：helper未被呼叫，existing／missing／blocked witness bytes或 absence保全，forbidden producer/model/upstream calls全0。candidate 的4／9等預期拒絕 exit 不被誤寫成產品成功。
- retry／trigger 原新測試及 baseline 同期負例維持；沒有借 baseline 位移跳過 retry／weekly。

### C：workflow／M1 窄範圍成立，並非 CI 簽字

- 同一 `python3 podcast/tools/build-desktop-writer-skill.test.py` 只由 fast 移至既有 required `friday-cards`，在 browser install 後、Friday contracts 前；沒有另開 optional job、`if`／continue-on-error 或吞錯。
- 依未變動 `native_trust.py` 的 job body 邊界（包含第一個 newline）與 `rstrip()+'\n'` 正規化，fast SHA 確認為 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`。Reviewer 初版 regex 漏 newline／job scope 的錯誤 hash 已更正，非 source 失敗。
- 四 required commands／jobs、SOURCE28／native36、原 API／job45／loaded50 不因本 diff 改寫；protected controller pins吻合。與 base 的非 review 檔變更集合正好這十二檔。
- 沒有用本地 suite footer或章節完整替代同樹CI的 API／job／checkout／loaded evidence。

## D：真 full native exit1／RED；單次 isolation pass 不覆蓋原紅

- 直接讀唯一原 full Friday stdout：Node24.13.1、原 `--test-concurrency=1`／原50檔載入；目前已見原生 footer **806 tests／805 pass／1 fail／0 cancelled／0 skipped／0 todo**。
- 失敗原案：`SYNTHETIC carousel original visible financial text REJECT repairs new capture and five gates`。原 `CAROUSEL_ORIGINAL` 是REJECT pair；repair 的 `prepare-friday-release` 在 `freeze-published-calls` rendered-text async guard失敗，`CAROUSEL_REPAIR` 為 `REVIEW_REQUIRED`／`friday-release-prepare_blocked`，不能寫成已正式修復。
- `waitForForecastRoleReady()` 要求所有 frames 的 fontsLoaded、所有pending為0、mutation idle，以及 stablePolls≥2；錯誤僅列 snapshot，未列 fontsLoaded／frame集合／stablePolls。單一 `msSinceMutation=1329.3999999761581`、pending0不是 all-frame 收斂證明。
- 2000ms guard 未改；不稱 flake、不歸咎 ASR、不藉拉長 timeout 過關。資源觀察與 async readonly trace 已讀，但不足以作根因歸因。
- wrapper 原1800s過短；01:51:46Z adjustment記錄僅 SIGSTOP Python3378161，Node3378163／Chrome沒有 signal，原45min絕對上界02:11:40Z。停止態／執行中 `kernelExitCode` 欄位不是最後 exit。
- 最後讀到的新增 `native-node-completion-before-wrapper-resume.json`：02:01:31Z、原Node3378163／startTicks102295143、state Z、kernel raw256→exit1，先封stdout 99436 bytes／SHA `ccd51fb4add0fa33fe380e7063f203fb8481d698441a39ec0cbb172743ea4008`，才由controller SIGCONT wrapper。`friday.json` 同樣exit1、相同bytes／SHA；與實讀stdout吻合，非把停止態exit欄位當終局。
- 單次隔離在覆核期間自然完成（02:01:36Z→02:06:25Z），非本 reviewer發起或等待：同seal／Node24.13.1／Chrome151.0.7922.34，只選原案，原600000ms test／2000ms guard／120ms idle不變。已讀原stdout的ORIGINAL REJECT→REPAIR CARDS_VERIFIED、各原gate及1 test／1 pass／exit0；原bytes／SHA與result相符，source pins after一致。這只證明這次單案通過，**不能把原完整run的1 fail改為0，也不足以命名flake或歸因ASR**。
- wrapper歷史需保留界線：使用者要求保存原 `TimeoutExpired`；新controller `REPORT.md` 卻稱wrapper正常回收、沒有TimeoutExpired。核定的raw stderr目前0 bytes，僅能證明本次收件沒有traceback，不能證明使用者所指原exception不存在；未在本批准證據包找到可核對的原exception raw，不替其消除或改寫歷史。原exception若存在仍須另封，不能被這次正常回收覆蓋。
- 本 reviewer沒有 resume／signal／等候／重跑；controller的後續行為與reviewer唯讀行為分開。本報告保留原full native RED，不由單次isolation綠翻帳。

## 實讀範圍與界線

- 語意核對：十二檔變更 hunks及必要前後文、workflow policy parser、fixture seed／import chain、retry／weekly控制流；兩張完整 diff／REPORT／原 commands／pins；F1／F2 harness與原rows；closure負例harness與原rows；30舊case對照、Friday失敗鏈／footer、watchdog／async trace。
- `read-receipts.json` 的全量證據 inventory 表示 bytes讀取及hash，不表示每份長log每一行都完成語意審查；`evidence-manifest.json` 另列語意選讀與最後觀察，避免把 inventory冒充逐行審完。
- 本輪只有標準庫唯讀分析／Git show、rev-parse、diff等查核；沒有 import candidate、執行 suite、啟CI／model／agent／install／VM、動正式／Notion，亦未寫 source／原證據。
- 唯一寫入位置為本報告所在 `C14-CI-pi-review/`。REJECT的source原因是R1，不是要求等full Friday變綠才評這十二檔；D的完整真RED與單案pass分列，不能混簽產品、Desktop／native／formal。

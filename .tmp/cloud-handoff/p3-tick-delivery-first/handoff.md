# P3 交接：production tick 先跑當集交付，前集欠卡巡查移到 delivery 收手後

- push 的 branch：`claude/production-tick-debt-order-c74scv`
- base：`origin/migration/podcast-standalone-20261007` @ `1fdc753`
- 施工 commit：`9f3e547 Run current-episode delivery before the prior-episode card debt audit`
- 施工 commit 的 staged tree（`git write-tree`，commit 前）：`3f06249561375c5c35b915e42ddf0037831bcc9b`
- 本交接檔在最後一個 commit，只動 `.tmp/cloud-handoff/p3-tick-delivery-first/`；開 PR 前請拿掉。

## Done

1. `productionTick()` 新增可注入的 `onDeliverySettled`：delivery lane 收手（含 WAITING／互審重試迴圈結束）時叫一次，丟錯被吞，不改寫任何 lane 結果。
2. 新增 `reportPriorCardDebts()`：把原 CLI 的「巡查＋逐集通知」包成可注入函式；`inspectPriorCardDebts` 拋錯（registry 壞、active 集號無效）只記一行 `{lane:'cards-debt', status:'DEBT_AUDIT_FAILED'}`，不往外丟。
3. 新增 `runLockedTick()`：把原 CLI 持鎖後的主體（episodeHint、onResult 通知、`tickExitCode`）搬進來並可注入 `tick／auditDebts／notify／log／mainline`。順序改為：
   - 先 `productionTick()`（inbox → mainline → cards ‖ delivery，原樣）；
   - delivery lane 收手時起跑巡查，可與仍在跑的當集圖卡 lane 重疊；
   - inbox 擋下（沒有 delivery）或 tick 崩潰時，在 `finally` 補跑巡查；
   - `runLockedTick` 等巡查跑完才回傳，所以巡查仍在 production lock 內（withProductionLock 在 fn 回傳後就 unlink）；
   - 出口碼只看 `tickExitCode(result, reported)`，巡查結果與失敗都不進出口碼（與原本相同：原本欠卡也不進出口碼；唯一差別是原本 `inspectPriorCardDebts` 拋錯會讓整輪 tick exit 3 且當集 lane 根本不跑，現在當集照跑、出口碼照當集）。
4. CLI 主體縮成 `withProductionLock(... runLockedTick ...)`，撞鎖／殘鎖路徑未動。
5. 順手修一個既有 log 標籤 bug：`{ lane: 'cards-debt-notify', ...notified }` 與 `{ lane: \`${lane}-notify\`, ...notified }` 會被通知紀錄自帶的 `lane`（cards／delivery）蓋掉，實際印出的是 `lane:"cards"`；改成先展開再設 lane（與檔內 ops-notify 既有寫法一致）。只影響 stdout JSON 行的 `lane` 欄位值，不影響通知送出、state、出口碼。若主責覺得超出範圍可單獨拿掉，測試 17 的最後一個斷言會跟著要改。

## Changed files

- `podcast/tools/run-podcast-production-tick.mjs`
- `podcast/tools/run-podcast-production-tick.test.mjs`（新增 4 支測試，第 14–17 支）

未動：`run-podcast-card-job.mjs`、`run-podcast-delivery-job.mjs`、`lib/production-lock.mjs`、`lib/production-notify.mjs`、通知文案、timer、`deploy/**`、`deploy/vm-runtime-manifest.json`（主責合併時需重封，因為 tick 檔 hash 變了）。

## 新增測試

| # | 名稱 | 證明 |
|---|---|---|
| 14 | 當集 delivery 先於前集欠卡巡查；巡查等 delivery 收手後才起跑，可與長跑圖卡重疊，鎖在巡完後才放 | 走真 `productionTick`；呼叫順序必須是 `cards, delivery(WRITING_REQUIRED), delivery(DELIVERED), audit`；巡查起跑時圖卡 lane 仍未結束；`runLockedTick` 回傳前巡查已跑完 |
| 15 | 巡查拋錯或巡查函式本身崩潰時，當集結果與出口碼不變 | `inspect` 拋錯、`auditDebts` 本身拋錯兩種，出口碼與當集 lane log 行都等於巡查正常時（4）；tick 崩潰時仍補跑巡查 |
| 16 | inbox 擋下兩條 lane 時仍巡前集欠卡 | inbox 擋下路徑沒有 delivery，也在收尾跑巡查；出口碼照舊 3 |
| 17 | 巡查移到 delivery 之後，前集欠卡通知照舊實際送出並記 state | 真 `reportPriorCardDebts`＋真 `notifyLaneResult`（fixture transport、`secondaries: []`、tmp podcastDir）：送出 1 則含「下週族群表態 0/4 張」，`state.json` 的 `cards:ep62.outcome === 'sent'`，log 有 `cards-debt` 與 `cards-debt-notify` |

## 驗收指令與實際輸出

### 1. 本檔測試

```
$ node --test podcast/tools/run-podcast-production-tick.test.mjs
# tests 17
# pass 17
# fail 0
# cancelled 0
```
（base 上是 13/13；新增 4 支。）

### 2. Mutation（每條：改了什麼 → 哪支紅 → 還原後綠）

每條都只改 `run-podcast-production-tick.mjs` 一處，跑完整個測試檔後 `cp` 還原，最後 `diff` 確認與施工版相同並重跑 17/17。

| ID | 改了什麼 | 結果（exit／紅的測試） |
|---|---|---|
| M1 | 在 `runLockedTick` 的 `try { result = await tick(...) }` 前插入 `await startAudit()`（＝還原成舊順序：先巡查再 productionTick） | exit 1；`not ok 14`（順序變成 audit 在前） |
| M2 | 拿掉 `productionTick` 裡 delivery promise 的 `.finally(() => { try { onDeliverySettled() } catch {} })`（巡查退成整輪 tick 結束後才跑） | exit 1；`not ok 14`（巡查起跑時圖卡 lane 已結束：`cardsPendingAtAudit` 為 false） |
| M3 | 拿掉 `startAudit` 的 `.catch(... DEBT_AUDIT_FAILED ...)`（巡查崩潰外溢） | exit 1；`not ok 15`（`error: 'chromium died'` 往外丟） |
| M4 | `auditDebts({ podcastDir, notify, log })` 改成 `auditDebts({ podcastDir, log })`（巡查不用注入的通知入口） | exit 1；`not ok 17` |
| M5 | `finally { await startAudit() }` 改成 `finally { startAudit() }`（不等巡查就放鎖） | exit 1；`not ok 17`（回傳時通知尚未送出／state 未寫） |
| 還原 | `diff orig.mjs run-podcast-production-tick.mjs` 無差異 | exit 0；`# pass 17 # fail 0 # cancelled 0` |

另：施工版測試檔對 base 版 `.mjs` 必紅（`reportPriorCardDebts`／`runLockedTick` 不存在，import 失敗）。

（第一版測試 14 讓巡查負責放行圖卡，M1／M2 會變成「卡死→被 runner 取消 4 支」；已改成圖卡 200ms 後備自行結束，mutation 都以斷言失敗呈現，不靠取消。）

### 3. repo 既有 podcast runtime 測試

```
$ npm run -s test:podcast-runtime
# tests 1668
# pass 1629
# fail 39
```
同指令在乾淨 `origin/migration/podcast-standalone-20261007`（git worktree，共用同一份 node_modules）：
```
# pass 1625
# fail 39
```
兩邊 `not ok` 清單 `diff` 完全相同（`SAME_FAILURES`），pass 差 4＝本次新增的 4 支。失敗全屬環境限制，與本檔無關，最短錯誤行：

- `forecast-contract-qualifiers.test.mjs`（19）、`render-friday-carousel-draft.test.mjs`（13）、`ep62-reselection.test.mjs`：`browserType.launch: Executable doesn't exist at /opt/pw-browsers/chromium_headless_shell-1234/...`（repo 的 playwright 版本要的 headless shell 不在雲端預裝；依環境規則不跑 `playwright install`）
- `lib/biaotai-seat-policy.test.mjs`（2）、`lib/biaotai-scanner-history.test.mjs`（1）：`ENOENT ... podcast/ep62/biaotai-scan.json`（雲端 clone 沒有此 runtime 檔）
- `run-podcast-author-job.test.mjs`（1，本機 Claude launcher）：`PODCAST_WORKSPACE_ROOT_UNSET`
- `biaotai-legacy-comparison.test.mjs`、`run-research-mainline-job.test.mjs`：檔層級 `test failed`，在乾淨 origin 同樣失敗（未逐支追因）

→ 這 39 支是「未跑通／環境限制」，**不能算通過**；能說的只有「本次修改沒有新增失敗」。

### 4. 其他

```
$ npm run -s test:ci          # tests 612 pass 612 fail 0
$ npm run -s check:node-runtime-callsites
PASS production Node child callsites use process.execPath (/home/user/jcv-podcast/podcast/tools)
```
未跑：真機 launchd/systemd tick、真 `run-podcast-card-job --check` 對真 EP55+ 資料的實測耗時、真通知通道（雲端沒有憑證、沒有 runtime 資料）。

## 對派工單「想聽的反駁」的回答

1. **巡查放後面會不會讓 rollover 欠卡提醒延後幾十分鐘？**
   如果單純放在 `productionTick()` 之後：會，而且可能是好幾小時——`productionTick` 要等 `Promise.all([cards, delivery])`，當集圖卡 lane 跑模型輪時整輪 tick 可以跑數小時。所以我沒有放在 tick 之後，而是**在 delivery lane 收手的當下起跑**，與仍在跑的當集圖卡重疊（測試 14 釘住）。結果：
   - 一般情況（delivery 回 NOT_DUE／DELIVERED／卡關）延遲只有 delivery 一次呼叫的時間，提醒不會被長跑圖卡拖住；
   - 唯一會延後的是 delivery 正在 WAITING 迴圈（主筆在寫、互審重試）期間——這正是派工單要的「只在當集 lane 無事可做時才巡」：此時延後前集欠卡提醒、換當集稿件即時接手，我認為可接受（前集已播出，欠卡是補件，不是當集錄前阻斷）。
2. **與 productionTick 平行有沒有共寫競態？**
   - 通知 `data/production-notify/state.json`：同 process 內 `notifyLaneResult` 以 `state\0key` 序列化，且 `sendPrimary` 在 transport 之後「重讀→只改自己 key→寫回」之間沒有 await；巡查 key 是 `cards:ep<前集>`，當集是 `cards:ep<active>`／`delivery:...`，不同 key、不會互蓋。`log.jsonl` 是 appendFileSync。**跨 process** 則沒有保護（檔內既有註解也承認），所以巡查**必須留在 production lock 內**——我刻意不把巡查搬出鎖外（M5 釘住「巡完才放鎖」）。
   - `data/card-jobs/*`：`--check` 路徑只讀前集的 `data/card-jobs/<prior>/latest.json`；當集圖卡 lane 只寫 `data/card-jobs/<active>/`，目錄不重疊。
   - 不是競態但要注意：`runCardJob` 的週五 copy-amendment 路徑（如 EP62）用 `spawnSync` 跑 5 個 gate（含 check-card-qa 開 Chromium），會**卡住整個 event loop**。這是不能把巡查與 delivery 從頭平行的真正原因：平行只是名義上，delivery 的 await 一樣要等 spawnSync 回來。所以只能「delivery 收手後」才起跑；與當集圖卡重疊時，圖卡 lane 的 JS 反應（例如 onResult 通知）也可能被延後幾分鐘（子程序本身照跑）。

## 我反駁派工單的地方

1. **「巡查放後面或平行」兩個選項都不夠**：放 tick 後面會被長跑圖卡拖幾小時；從頭平行則因 `spawnSync` 卡 event loop 而實質仍擋 delivery。採用第三案：delivery 收手當下起跑（見上）。
2. **這個修改不解決「tick 一直占著鎖、人工 `--repair` exit 75」**：巡查仍在鎖內、每輪仍約 10 分鐘，只是換到 delivery 之後。若要解決，下一步應該是**節流**（例如前集欠卡巡查每小時最多一次，或前集 card-jobs／產物 digest 未變就沿用上次結果），而不是把巡查搬出鎖（會引入 state.json 跨 process lost update）。節流需要新增 runtime state 檔，我判斷超出本單「CLI 主體順序」的範圍，沒做。
3. **巡查失敗現在只有 log 行，沒有通知**：原本 `inspectPriorCardDebts` 拋錯會讓整輪 tick exit 3（shell 發通用警示，但代價是當集也不跑）。現在當集照跑、出口碼照當集，巡查崩潰只印 `DEBT_AUDIT_FAILED`——依派工單要求「不得影響 exit code 語意」，但代表 registry 壞掉這類情況若當集 lane 也剛好綠，shell 不會警示。（registry 壞通常當集 lane 也會壞，所以實務風險低；若要補，可以用 `notifyLaneResult({ lane: 'ops' ... })` 送一則，需要主責決定是否動通知文案。）

## Risks

- 巡查與當集圖卡 lane 重疊時共用 CPU／Chromium；當集圖卡的 check-card-qa 與前集的 check-card-qa 可能同時開瀏覽器。未在真機量測。
- `spawnSync` 期間當集圖卡 lane 的 onResult 通知可能晚幾分鐘送出（通知內容與 dedupe 不變）。
- stdout JSON 的 `cards-debt-notify`／`<lane>-notify` 行 `lane` 欄位值改了（原本實際印成 `cards`／`delivery`）；若 VM 上有 log parser 依賴原本被蓋掉的值，要一起看（repo 內 grep `cards-debt`／`-notify'` 沒有找到消費者）。同樣「lane 被蓋掉」的寫法也存在於 `run-research-mainline-preflight.mjs:17`、`prepare-research-mainline-calendar.mjs:130,141`，不在本單範圍，未改。
- `deploy/vm-runtime-manifest.json` 未重封；不重封的話 runtime manifest 檢查應會紅。

## Next best step

1. 主責拿掉最後的交接 commit、開 PR、重封 runtime manifest、跨模型複審。
2. 真機觀察一輪：確認 stdout 中 `delivery` 行先於 `cards-debt` 行、tick 總耗時與鎖占用。
3. 另案做巡查節流（見反駁 2），才能真正解決 `--repair` 搶不到鎖。

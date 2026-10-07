# EP60 漏項防線：Claude 反證與 Code 修復（2026-09-27 Sun）

本檔是程式接線與隔離測試的收據，**不是** EP60 自然排程或圖卡已完成收據。Claude 唯讀覆核原文在 workspace `.tmp/podcast-ep60-omission-audit/claude-review.md`；其隔離 replay 找到三個缺口，Code 逐項核對後修以下接線。

| Claude 反證 | 本輪處理 | 可驗範圍 |
| --- | --- | --- |
| 前集 RSS 上架時整份 registry SHA 改變，使研究 memo stage 假漂移；重跑停在未驗輸出，預檢卻仍說「尚未發行」 | writer 保護本集選股身分投影；本集 active／日期變動仍擋。state 保留 last_status、last_stage、next_action；preflight 遇人工停點具名告警 | 隔離 fixture 以真 EP52 來源重播前集 `published` 翻轉、以及本集身分漂移負例；通知分類測試 |
| 漏發只能週六 00:05 後登記，release 卻只在週五跑，因此卡片的 finalization 永遠缺件 | release 在週六 00:00–02:00 只對同集已經完整 checker 驗證的 issuance／terminal 補跑；`--check` 與正式跑同規則 | 注入已驗 terminal 的隔離 release 兩階段呼叫測試；未登記、錯集、未知 terminal、02:00 後負例。**未聲稱自然排程已產卡** |
| 互審全文計簽名，Codex 引用 Claude 簽名原句會誤判為兩次；真正的反駁則沒有修訂輪 | 簽名按各模型實際 append 段落驗證，Codex 引句不當作第二次 Claude 簽；保留防代簽、同 SHA、防改前文。拒簽仍會具名告警，**未偷偷加自動改提案輪** | 隔離 fixture 引句正例、防代簽／改前文負例 |

執行：`node --test tools/run-research-mainline-job.test.mjs tools/lib/research-mainline-preflight.test.mjs tools/run-podcast-release-job.test.mjs` → 45/45 pass。`npm run test:podcast-runtime -- --test-reporter=dot` → 832/832 pass；新三支測試已列進 runtime suite。測試的模型是 fixture runner，沒有真實 Claude/Codex 付費呼叫。

仍需自然驗證：EP59 週三與 EP60 週五實際排程、研究主線真模型簽核、release／卡片 finalization、口播與卡面語意一致性。現行 `node tools/check-strategy-issuance-registration.mjs` 只讀檢查仍 FAIL：`issuance cache 與 episode registry/finalizations independent discovery 不一致`，差異是 cache 引用較早整份 registry SHA、現行 RSS 狀態已變；`registerCanonicalIssuances` 的 release 流程會重新 discovery／註冊，但本輪**未改動** dirty 的 canonical cache，也未冒稱現在 gate 已綠。週五若 release 實跑後仍 FAIL，需按當輪具體錯誤處理，不以測試通過掩蓋。

排程機制不依賴另裝 plist：已安裝的 `com.jiucai.podcast.release` 每 300 秒呼叫同一路徑的 `podcast-release-trigger.sh`，本輪修改的是該路徑所執行的判斷程式。仍須在自然週五以當集 receipt 驗證產物。

## 同日追加：Claude 唯讀複查後的依賴與日期防線

Claude 原文在 workspace `.tmp/podcast-friday-coverage/claude-review.md`；這輪沒有把 `.tmp` 檔冒稱長期收據。它查到 2026-09-27(Sun) 05:00 的自然 `mainline-preflight.err.log`：研究主線 writer 只為共用 `runChild`，載入正在改的圖卡 job，圖卡一時語法錯誤就讓選股 writer 在 import 階段死掉。Code 把 `runChild`／process-group 等待搬到 `tools/lib/run-child.mjs`；選股 writer 只載入該小模組，圖卡 job 保留原 export 供既有呼叫者使用。這只解除**已發生的跨模組連坐**，不是自然選股成功的證明。

Claude 另指出 EP60 2026-10-02(Fri) 發行時，下一週 2026-10-09(Fri) 休市；研究政策 v3 的正確預測窗是 2026-10-05(Mon) 開盤至 2026-10-08(Thu) 收盤，共四個交易日。原卡片 gate 只比對 card-data 與契約彼此相同，可能「一起寫錯卻過關」。`prepare-friday-release.mjs` 現在於新草稿升格之前，從本集正式 TWSE 日曆 bytes 與生效政策**獨立重算**，逐項核對卡資料、每筆契約、封面可見日期及休市註記；若研究主線已發行，再核對 issuance 的進出場日期。`run-podcast-card-job.mjs` 的 EP60+ 來源快照也納入該日曆 exact bytes，審核後換檔會使來源簽章失效。

驗證：`git diff --check` exit 0；`node --test tools/prepare-friday-release.test.mjs tools/run-research-mainline-job.test.mjs tools/run-podcast-card-job.test.mjs tools/research-mainline-v3-last-trading-day.test.mjs` → 186/186 pass。日期負例把出場改為 10/09 或只改封面、日曆 SHA 皆會擋。測試仍是 fixture／純函式，**沒有 EP60 真實 issuance、自然排程、模型雙簽或三組圖卡完成證據**。目前 `com.jiucai.podcast.mainline-preflight` 已安裝（`launchctl print` 可見），但 last exit code 4，不能寫成成功。整條新管線與 v3 政策仍在未提交工作樹；任何清理／還原前須先做具名檔案盤點與 reviewed commit，不能直接清掉。

### 載入階段崩潰不再只剩「待發行」

`podcast-mainline-preflight-trigger.sh` 現在於選股 writer 前做模組載入 smoke；若失敗，**不呼叫該 writer**，改由不載入 writer 的 `notify-research-mainline-startup.mjs` 在同集週四 19:00 後或週五 16:30 後通知 `WRITER_STARTUP_FAILED`。原 preflight 仍照跑，故官方日曆及其他欠件不被掩蓋；通知以另一個狀態簽名，不與普通 `ISSUANCE_REQUIRED` 去重為同一則。通知所需的 terminal 常數已從研究策略 import graph 分離。測試證據：`podcast-card-trigger.test.mjs` 的 shell 順序、啟動失敗負例、台北時段邊界，以及 `podcast-friday-drill.test.mjs` 的不同狀態分類均通過；目前週日直接呼叫通知 CLI 回 `not_due`、零通知。這只證明警報接線與隔離測試，不等於下一個週四／週五的本機通知已送達。

擴大回歸：`npm run test:podcast-runtime -- --test-reporter=dot` → 907/907 pass；`git diff --check` → exit 0。已安裝的 `com.jiucai.podcast.mainline-preflight` plist 指向此 trigger，含每 600 秒 tick；這仍只證明接線與測試，未證明 EP60 自然排程、正式雙簽與三組圖卡已完成。

## 同日再修：真 launchd tick 揭露 smoke 誤觸主程式

上節「載入階段崩潰」的原接線**有錯，不得沿用其完成宣稱**。Claude 獨立反證全文在 workspace `.tmp/podcast-ep60-final-audit/claude-review.md`：原 smoke 用 `node -e 'await import(process.argv[1])' <writer 路徑>`，令 writer 的 CLI guard 誤以為自己被直接執行，未帶 `--scheduled` 因而 exit 2；12:30、12:40 自然 tick 均在 `mainline-preflight.err.log` 留下 `MAINLINE_WRITER_STARTUP_FAILED rc=2`，真正 writer 完全沒被叫到。907 項測試的假 Node 漏測了此層。Code 改用 `MAINLINE_WRITER_MODULE` 環境變數傳 smoke 模組路徑，不將路徑置於 `argv[1]`。`podcast-card-trigger.test.mjs` 新增真 Node 程序外測試，於 macOS `/var` realpath 差異下也檢查 argv；原版先紅、修後 8/8 綠。12:50 自然 tick 的 `mainline-preflight.out.log` 已重新出現 writer 的 `{"mode":"write","episode":"ep58","status":"NOT_DUE"}`，err.log mtime 仍停 12:40，這是本機排程修復的真實證據，**不是 EP60 發行證據**。

Claude 又找到兩處：啟動失敗與普通 preflight 共用 `mainline:ep60` 去重 key，會每 tick 互相洗掉；已讓啟動警報走 `mainline-startup:ep60`，兩 tick 測試先紅後綠。另 `card-format-system.md` §4.1 要求封面週期行 `M/D – M/D`，新 release gate 卻只接受 ISO 日期；已在不改官方日曆重算規則下接受兩種格式、仍擋 `10/5 – 10/9` 錯誤出場日，並把格式選項加進 EP60+ 卡片主筆提示。日期正反例先紅後綠。

當版回歸：`npm run test:podcast-runtime -- --test-reporter=dot` → **909/909 pass**；`git diff --check`、相關 JS `node --check` 與 trigger `bash -n` 均 exit 0。這些驗收不代表 10/02(五) 自然完成；尚須該集正式事前 STOCK／CASH、release 與週五三組卡各自的收據。整條線與 v3 規則仍在混雜未提交工作樹，不能用 broad `git add`／清理誤帶其他工作。

### Claude 再複查後補強的接線證據

Claude 在同一份獨立 review 的補記指出：先前「兩 tick 去重」測試直接指定 lane，沒有咬住真正的 `notify-research-mainline-startup.mjs` CLI 接線；把 CLI 改回錯 lane 時測試仍綠。Code 將 `main({ podcastDir, now, transport })` 做成可注入的真入口，測試以週五 16:31 同集呼叫真入口與 preflight 兩次；補測前因 CLI 忽略注入而紅，補後第一 tick 各送一則、第二 tick 都去重。這不改正式 CLI 的預設參數或通知受眾。

日期 gate 也不再用 `includes(start/end)`：原版「正確兩端後又多印 10/09」竟會過。現在解析並核對整條週期行，ISO 日期可帶星期，`M/D – M/D` 可補零；多印日期、把休市 10/09 當結束都 BLOCK。新正反例先紅後綠。**13:00 的下一次自然 mainline tick** 再次寫出 writer 的 `{"mode":"write","episode":"ep58","status":"NOT_DUE"}`；`mainline-preflight.err.log` mtime 仍是 12:40:58，沒有新的 `STARTUP_FAILED`。這證實最終 trigger 在週日可正常喚起 writer，但仍不證明 EP60 週五決策會成功。

## 13:10 現況再核對：卡完成不等於選股完成

讀取正式 EP58 卡片回執，`node tools/run-podcast-card-job.mjs --check` 回 `ALREADY_VERIFIED`，三組各 4/4 張，但同一結果明載 `process_settlement=MISSED_ISSUANCE`。將**該真實輸出**送入 `classifyLaneResult('cards', ...)`，通知結果是 `CARDS_VERIFIED_MAINLINE_MISSED`／`kind=missed`，標題為「EP58 圖卡已驗收／研究漏發」，不會把 Q1 空格說成主動 CASH。這條語意隔離目前成立；EP60 仍須用當集真實 issuance 證明選股完成。

唯讀 `node tools/check-strategy-issuance-registration.mjs` 原先因前集 RSS 上架後 registry SHA 改變而 FAIL；獨立 discovery 與 cache 均只有 EP46 一筆，差異只在 `discovery.episode_registry.sha256`（cache `9ac64240…`，當版 `137a204c…`）。使用既有 `registerCanonicalIssuances(process.cwd())` 的交易式入口刷新登記後，同一 gate 回 `PASS strategy issuance registration as_of=2026-09-25(Fri) legacy_registered=1 settled=1 a3_a2_cohorts=4`。本輪只改動兩份 cache（`issuance-cache.json`、`a3-a2-issuance-cache.json`）；index、source corrections、ledger、歷史 finalization 未改。這是目前登記一致性的收據，不保證下次 registry 變動後仍免刷新；正式 release 仍會在 `check-ma20-coverage` 後走同一註冊入口。

13:10 的自然 launchd tick 再度寫出 writer `NOT_DUE`，隨後讀到 EP58 `TERMINAL_VERIFIED/MISSED_ISSUANCE`，通知為已送過的 `deduped`；err log mtime 仍是 12:40:58。這證明排程入口在**週日**可運作，不能替代 2026-10-02(Fri) 的真實事前雙簽與發行驗收。

## 週四提前預警：前集結案不得蓋掉下集缺號

隔離重播真實狀態：目前 registry active 仍是 EP58，最後一筆週五研究主線為 2026-09-25(Fri) 的已驗結算。把時間唯讀注入為 2026-10-01(Thu) 19:01（台北），原 `inspectResearchMainlinePreflight` 先走「前集已結案」快速路徑，回 `TERMINAL_VERIFIED/ep58`，使明日 2026-10-02(Fri) 尚未建 exact 集號的警報被蓋掉。這不是 EP58 結算錯，而是預警排序錯。

在 `tools/lib/research-mainline-preflight.mjs` 將「週四 19:00 後、明日應為下一個週五但 registry 仍非明日 exact 集」判斷移到前集 terminal 快速路徑之前。回傳 `INPUT_BLOCKED`，附 `target_date=2026-10-02` 與具體 `ensure-production-episode` 查核處置；不自行改 registry、建空目錄或猜集號。`tools/lib/production-notify.mjs` 保留該 `next_action`，且用目標日期顯示「週五研究主線卡關（集號未就緒）」，不讓通知標題誤寫成 EP58 本集研究出問題。

負例先紅：新增 EP58 已結算但週四仍未建 EP60 的測試，舊程式回 `TERMINAL_VERIFIED`；加標題斷言後舊通知缺 `target_date`。初版修後 `node --test tools/lib/research-mainline-preflight.test.mjs tools/podcast-friday-drill.test.mjs` → 33/33 pass，但 Claude 又發現下述跨午夜與複驗缺口。用目前真實 registry、只注入上述時間重算，結果 `INPUT_BLOCKED`，內文明列 `2026-10-02(Fri)`、`registry active=ep58`，通知標題不再借 EP58。這是預警模擬，不是假稱目前已到週四或 EP60 已建集。

### Claude 不予 LGTM 的兩條反證與回收

Claude 唯讀／隔離 replay 原文：workspace `.tmp/podcast-ep60-thursday-alert-review/claude-review.md`。它指出前版警報只活到週四 23:59，週五 00:00–16:29 又退回 EP58 終局、重送舊漏發通知；也指出週四晚若才補登 EP58 的 MISSED，完整 preflight 會先報明日缺號，使「已寫入」被誤判成「複驗未過」。這兩點接受，不用「19/19 測試已過」否認真缺口。

- 預警窗延伸至週五 16:30 前；週五 16:30 到點分支也附 `target_date`。缺號與「已建但未 active」分開說明。週四／週五未解決時的通知 signature 保持一致，不在午夜重送前集 MISSED。測試使用真正的 `notifyLaneResult` 加假 transport，週四首次 `notified`、週五凌晨與 16:29 均 `deduped`，總共只送一則。16:30 到點另是期限警報，不冒用 EP58 標題。
- `reconcileResearchMainlineDeadline` 在 MISSED 寫入後及 EEXIST 競態重驗時，先以 `lookahead:false` 核對**前集的正式終局**；成功後再跑預設前瞻警報。若明日仍缺號，回 `INPUT_BLOCKED` 但同時保留 `auto_recorded:true`、`prior_settlement_verified:true` 與當次 `settlement_ref`，不再說「寫入失敗」。新測試讓真 preflight 與 reconcile 串接，舊版先紅、新版綠。

Claude 同時指出週四預警會早於四週回顧／前集 checker 報錯，屬先擋先報；停播目前無結構化宣告，仍須本人正式裁決，不因缺集自動假定停播。Mac 通知中心是否真的顯示／本人是否讀到，尚無真機讀回證據。**此段只證明程式邏輯與隔離通知序列，仍非 EP60 自然排程完成證據。**

最後驗收：`node --test tools/lib/research-mainline-preflight.test.mjs tools/run-podcast-production-tick.test.mjs tools/podcast-friday-drill.test.mjs` → 46/46 pass；`npm run test:podcast-runtime -- --test-reporter=dot` → 910/910 pass、exit 0；四份異動 JS `node --check` 與 `git diff --check` 均 exit 0。用**當版真 registry、只注入時間**檢查：週日仍為 `TERMINAL_VERIFIED/ep58`，週四 19:01、週五 00:00、16:29、16:30 全部是 `INPUT_BLOCKED`，通知標題均指向 `2026-10-02` 而非舊 EP58。週四至週五 16:29 的同一缺號狀態在隔離通知序列只送一次；這仍非真 macOS 通知讀取證據。

## Claude 獨立反證後：把可合法改寫的狀態和真正來源變動分開

Claude 唯讀報告：workspace `.tmp/podcast-ep60-next-card-audit/claude-review.md`，附實際模組的隔離 probe。它確認三組角色、缺組告警與研究漏發／圖卡完成分帳有效，但重播出四條「其他排程改寫整份來源」的缺口。這不是 EP60 已自然完成的證據。Code 依反例修正：

| 反例 | 這輪修復 | 仍應擋住的變化 |
| --- | --- | --- |
| EP60 製作中，EP59 的 RSS 上架狀態翻轉，燒掉圖卡輪次、research brief 與逾期補驗皆判漂移 | 圖卡來源投影把本集與前一週三單純的 published 狀態正規化；已綁 brief 的 consumer 只在**重建 exact bytes／SHA／長度**吻合原收據時接受此翻轉。`check-cowork-brief` 和 `--verify-reviewed` 均走同一例外 | EP59／EP60 日期、其他欄位、集型、來源 SHA 真變動仍 BLOCK |
| EP60 新 cohort 或政策更新，令已驗 EP59 週三圖卡變成假欠件 | EP59 起週三 index 投影只取截至當集的 entries，未來政策 ref 不入週三卡片簽章；既有 cohort 仍入簽章 | 改 EP58 等當集以前 entry 仍判 `INPUT_CHANGED_REVIEW_REQUIRED` |
| EP60 已發行後一週才結算，反向撤銷原預測卡；逾期補驗把 outcome settlement 誤當漏發授權 | EP60 起已登記且 exact SHA 相符的 issuance 才使當集後來的 settlement 不入原預測來源；index 投影同樣不綁本集後來的 settlement_ref。結算與 issuance 並存時，補驗仍核對 issuance exact SHA，不走 MISSED terminal 分支 | 無 issuance 的 MISSED 卡仍綁結算；index 假稱發行但原檔不存在／SHA 不符仍 BLOCK；發行 bytes 變動撤銷原卡簽章 |
| writer 於 23:00 停在 `SPAWN_WINDOW_CLOSED` 或新狀態 `SOURCE_INVENTORY_FAILED`，預警只重複「尚未發行」並被去重 | writer state 改成只有明確可自動續跑的狀態不告警；其他具名停點預設回 `WRITER_ATTENTION_REQUIRED`，保留 stage 與 next_action | `MODEL_STAGE_FAILED` 等可自動再試不誤報人工停點；無狀態不製造警報 |

關鍵反證測試已加入 `check-cowork-brief.test.mjs`、`card-registry-source.test.mjs`、`run-podcast-card-job.test.mjs`、`research-mainline-preflight.test.mjs`，並把 registry-source 測試接入 `test:podcast-runtime`。已驗結果：`node --test tools/check-cowork-brief.test.mjs tools/lib/card-registry-source.test.mjs tools/lib/research-mainline-preflight.test.mjs tools/run-podcast-card-job.test.mjs` → **145/145 pass**；`npm run test:podcast-runtime -- --test-reporter=dot` → **916/916 pass，exit 0**；`git diff --check`、四支改動 JS 的 `node --check` 均 exit 0。

進度邊界：本輪只修接線與隔離 fixture，沒有寫 EP60 registry、brief、issuance、圖卡或 Notion，也沒有跑到 2026-10-02(Fri) 的自然排程。EP59 的 2026-09-30(Wed) 真圖卡驗收以及 EP60 正式決策、三組卡雙審、通知送達仍須按各自收據驗證。這批變更目前在混雜未提交工作樹；提交時只能精確盤點具名檔案，不可 `git add -A` 混入其他任務。

## 14:19 本機排程消費查驗（不是 EP60 完成）

`launchctl print gui/$(id -u)/com.jiucai.podcast.cards` 指向現行 `tools/podcast-card-trigger.sh`，每 600 秒執行；查詢時 `runs=694`、`last exit code=4`。`cards.out.log` 最後更新於 2026-09-27(Sun) 14:14:45（台北），晚於本輪修改的 `run-podcast-card-job.mjs` 14:08:05，故修後已有一次真 launchd tick 消費同一路徑。該 tick 仍報 EP58 三組圖卡各 4/4、`ALREADY_VERIFIED`，但 `process_settlement=MISSED_ISSUANCE`；舊 EP55／EP56／EP57 欠卡分別是 `REPAIR_REQUIRED`／`REVIEW_REQUIRED`／`INPUT_BLOCKED`，不能把圖已存在或 EP58 的卡驗收擴稱全部歷史集完成。exit 4 是阻塞狀態回報，非可錄或研究發行成功。

選股排程的實際啟動方式 `MAINLINE_WRITER_MODULE=... node --input-type=module -e 'await import(process.env.MAINLINE_WRITER_MODULE)'` 在現行工作樹 exit 0；`run-podcast-production-tick.mjs` 同樣 import exit 0。`node --check` 對當版圖卡 job／mainline writer 均 exit 0。歷史 `mainline-preflight.err.log` 留有語法錯誤與 smoke 誤觸 CLI 的舊紀錄，但該檔最後修改時間為 12:40:58；現行 source 在 14:03–14:08 改版後未有新的 stderr。這僅證明現在載入可行與週日巡檢進行中，**不證明** 10/01 預警、10/02 週五真模型選股、發行、三組圖卡或通知本人已讀。

14:21:06 的下一輪自然 `mainline-preflight.out.log` 再次出現 `mode=write/ep58/NOT_DUE` 與 `TERMINAL_VERIFIED/MISSED_ISSUANCE`；沒有把週日假當發行日。正式 index 的第 1–4 週 review 已登記 `research-mainline-review-0001-0004-2026-09-26.json`（SHA `defb1895ee6bd2fdbd50bf06b03669116226ad0eb1105577cb5f8e43f57ffb78`），所以下個正式週次不是因「前四週回顧未簽」預先卡住。磁碟目前可用 7.3 GiB，高於 author/card 共用的 5 GiB 最低門檻，但餘裕不大；曾有 `ENOSPC` 歷史錯誤，下一輪仍要看實際磁碟快照，不能把今天的空間當永久保證。

14:24:46 再觀察同一個已確認 live 的 `com.jiucai.podcast.cards`：`runs` 由 694 增至 695，`cards.out.log` 更新，stderr 仍停在 2026-09-26(Sat) 14:32:46；last exit 4 保持原有具名欠件，並無這一輪新崩潰。容量盤點只讀：workspace `.tmp` 約 3.6 GiB，內含工作樹、決策研究與課程素材；沒有在未確認引用／程序的情況下整批刪除。這是又一次週日自然巡檢，不代替週三／週五正式交付驗收。

## 14:27 週二接班預演（唯讀，不預建 EP59／EP60）

當版 `episode-registry.json` 的 active 仍是 `ep58`，EP58 已標 `published`。已載入的 `com.jiucai.podcast.postclose` 指向當版 `tools/post-close-trigger.sh`，含週二 18:30、20:30 與週四 18:30 的排程，`launchctl` 顯示該 job 已註冊、`runs=6`、`last exit code=0`；這只能證明目前 job 存在及歷史成功，不能證明下一輪已跑。該 trigger 在 producer lock 內呼叫 `ensure-production-episode.mjs --write`，再收 T-1 原料。

唯讀預演 `node tools/ensure-production-episode.mjs --today 2026-09-29 --check` 實際回 `WOULD_INITIALIZE`，目標 `ep59`、`air_date=2026-09-30`、`previous_published_episode=ep58`。同時直接拿現有 EP58 registry 預演 `--today 2026-10-01 --check` 回 `EPISODE_INITIALIZATION_BLOCKED 非緊接的正常時段：預期 2026-09-30，目標 2026-10-02`；這是缺 EP59 時拒絕跳集的正確行為，不拿來宣稱 EP60 會失敗。下一個必看的真實收據是週二 18:30/20:30 是否自然建立 EP59 並保存 T-1 來源；到週四才可在已建立 EP59 的當版 registry 上驗 EP60 接班。

## 14:30 三條正式排程的競態查驗

當版 launchd 讀回：`author` 週三／週五 16:30、18:30，另每 600 秒補跑；`mainline-preflight` 週五 16:30、18:30，另每 600 秒補跑；`cards` 每 600 秒補跑。三條均已載入，查詢時 author `runs=705/last exit=0`、mainline `runs=153/last exit=4`、cards `runs=695/last exit=4`。mainline 的 4 與卡片的 4 都對應當前 EP58 `MISSED_ISSUANCE` 的具名阻塞，不能說是 EP60 漏發已修好。

三條在 16:30 並行而非前後依序。當版圖卡 worker 對 `friday_carousel` 要求 `biaotai-scan.json` 與 `selection-finalization.json`，缺正式 finalization 會回 `waiting_inputs`，不先開圖卡模型；mainline writer 只在當地週五 16:30 後取得本集 `READY` 才叫模型。作者成功自審後立即交 delivery，卡片的十分鐘 tick 仍可獨立補跑。因此此處未發現「圖卡先跑就把空白當完成」的競態；真正尚未驗的是 10/02 當天模型與來源是否能在截止前產出正式 issuance，接著三組卡是否全部雙審通過。查詢時磁碟可用 7.2 GiB，仍高於 5 GiB 門檻，餘裕持續下降，未刪任何混合用途工作樹。

## 14:32 下週族群表態負例再驗

直接對當版程式重跑三個定點測試，各自 exit 0、1/1 pass：`播出日後只對帳當版雙簽三組卡：少下週族群表態不綠`、`通知不能在交付清單缺失時把 CARDS_VERIFIED 當完成`、`固定下週族群表態：卡③、卡④ q-stock、frozen formal calls exact 相等才綠`。第二條同時驗「worker 與 inventory 一起漏掉 `friday_carousel`」仍由播出日期的固定契約判 blocked；第三條驗卡面個股不能離開正式 frozen calls。這些是防漏的負例證據，不代替 EP60 當天真卡的視覺雙審與交付收據。曾啟動一條較廣的 `--test-name-pattern` 測試，因外層沒有保留其 session ID，未取得最終 exit code，**不將其計入通過數**。

## 版本控制邊界（不以大包提交掩蓋風險）

在 `docs/self-media` 這個 git repo 盤點，`podcast/tools` 目前有 **133 個 untracked、118 個 modified**，包含已安裝排程會執行的 `run-podcast-production-tick.mjs`、`run-research-mainline-job.mjs` 等未追蹤入口；本輪的 `card-registry-source.mjs`、`research-mainline-preflight.mjs` 與測試也未追蹤。這些檔案**現在在本機且被 launchd 消費**，但不能聲稱已被 git 保存、可在另一台機器重建。`run-podcast-card-job.mjs` 的當前 diff 超過千行，混有先前工作；不執行 `git add -A`、不把整個混合 worktree 當成本輪小修提交。下一輪如要提交，須先按來源分組盤點依賴、使用者其他改動及每組測試，再做精確 staging；本輪不冒充已 push。

## 排程主機電源查驗

唯讀 `pmset -g custom`：AC power 的 `sleep=0`、`displaysleep=0`、`autorestart=1`、`womp=1`；本機設定不會因閒置系統睡眠而跳過週二／週五 launchd。`pmset -g log` 以明確進入 Sleep／Wake 的事件過濾，沒有取得近期系統睡眠事件。這只排除目前的閒置睡眠設定，不保證斷電後使用者 session、launchd 或外部資料源必定恢復。下一輪仍以當天的 process/receipt 驗證交付。

## 演練證據的邊界

當版只有 `tools/podcast-friday-drill.test.mjs`，沒有同名可執行的真排程演練程式。該測試檔開頭明載 Claude／Codex 模型、Notion client、通知 transport、handoff inspector、錄前 gate 為替身；它實跑 production tick、delivery 狀態與部分真正 checker 的負例，但**不**執行 EP60 正式研究發行，也不生成並雙審當集三組真圖卡。因此即使此 drill 綠燈，也不能替代 10/02 自然排程與當版 HTML/JPG 的目視驗收。本輪沒有為了湊「端到端完成」而預建 EP60 或改寫來源。

## EP60 圖卡主筆指令的互斥句修復

發現 `run-podcast-card-job.mjs` 同一份 EP60 工作指令先概括寫「用既有 renderer」，後面卻正確禁止直接執行硬編 EP58／舊政策的 `shot.mjs`。這會把週五主筆引向錯版型程式，再花一輪修。僅對 EP60+ 週五將前句改為「沿用既有版型與共用渲染元件；週五族群風向須用讀本集正式 policy_ref 與官方日曆的新 renderer」，保留後面的 v3 日曆與正式 issuance 細則；其他集型不變。`run-podcast-card-job.test.mjs` 的 EP60 自然時序測試新增正反斷言：新句必須出現、矛盾舊句不得出現。當版 `node --test tools/run-podcast-card-job.test.mjs` → **110/110 pass，exit 0**；兩支 `node --check` 與定點 `git diff --check` exit 0。這是製作指令的一致性修復，不宣稱 EP60 已畫出或驗收。

## 互審順序修正：先獨立看卡，再讀主筆結論

同一 `run-podcast-card-job.mjs` 的 Codex reviewer brief 原先要求先讀 Claude 的審核原文，才看 PNG/JPG 與來源，會讓「獨立反證」被主筆結論錨定。現在先逐張看圖並核對事實，先在本輪 `codex-review-<attempt>.md` 寫暫定結論與具名反證，再讀 Claude 原文逐點修正或反駁並留痕；仍是一輪 Codex 審核，沒有加模型呼叫。EP60 自然時序測試新增工作指令順序斷言；當版 `node --test tools/run-podcast-card-job.test.mjs` 再跑 **110/110 pass，exit 0**，兩支 `node --check` 與定點 `git diff --check` 均 exit 0。此測試驗提示詞確實出現，不冒稱已觀察到模型在未來真的照順序讀檔；當集審核 log 與原文仍須複驗。

## 事件卡來源漏洞：抓取失敗的官方頁不得算交叉證據

回看 EP58 `claude-review-2.md` 的具名缺口後，核對當版 `tools/lib/weekly-taiwan-watch.mjs`：candidate 的 evidence group 只檢 `source.kind === 'official'` 與 host 不同，若官方頁 `retrieval_status=fetch_failed`，即使回來的是 captcha，仍可被該 claim 引用；`coverage=partial` 的 review 預覽可能因此把第三件事件畫進草稿。先新增負例，以官方 `official-a` 回 HTTP 403/captcha、raw SHA 為 null、仍被 `event-a` 引用；原版實跑 exit 1，原因 `Missing expected exception`。修後只要 evidence group 引用任何 `fetch_failed` source 就明確拒絕；partial feed **仍允許保留未引用的失敗來源**，供誠實記錄缺件，不把整包隱藏。`retrieval_status` 的 enum 原已由 schema 擋住，沒有重複加第二道手工 enum。

驗收：`node --test tools/lib/weekly-taiwan-watch.test.mjs tools/check-weekly-taiwan-watch.test.mjs` → **79/79 pass、exit 0**；`node --check` 與定點 `git diff --check` exit 0。真 EP58 `node tools/check-weekly-taiwan-watch.mjs ep58 --slot fri --stage review` 仍 exit 0，列兩組八張；當版 `node tools/run-podcast-card-job.mjs --check` 仍是 EP58 三組各四張、`ALREADY_VERIFIED`，並誠實分列 `MISSED_ISSUANCE`。這只是禁止未來用失敗來源湊事件，不代表 EP60 事件內容或三組卡已定稿。

## 事件來源負例接入例行回歸

檢查 `docs/self-media/package.json` 的 `test:podcast-runtime` 後，發現原本未列入 `tools/lib/weekly-taiwan-watch.test.mjs` 和 `tools/check-weekly-taiwan-watch.test.mjs`；前述 79 個來源／事件測試若只手動跑，下一輪例行回歸可能漏掉。已把這兩支加入既有 runtime 測試清單，不改其他 script。從 self-media repo 根目錄執行 `npm run test:podcast-runtime -- --test-reporter=dot`，當版實際結果：**995 tests、995 pass、0 fail、exit 0、duration 28306.870833 ms**。此數字是自動測試結果，不是 EP59／EP60 自然排程、稿件或圖卡驗收。

14:50 再從目前載入的 `com.jiucai.podcast.cards` 及其輸出觀察：launchd `runs=697`、`last exit code=4`，`cards.out.log` 最新寫入 14:44:48，stderr 仍停在前一日 14:32:46。當版 `node tools/run-podcast-card-job.mjs --check` 明列 EP58 週五三組固定卡，其中 `friday_carousel` 標籤為「下週族群表態」、4/4 張；外層 `ALREADY_VERIFIED` 仍與 `process_settlement=MISSED_ISSUANCE` 分開。這證明現行自然 tick 讀到具名必交卡與未發行狀態，**不能**證明 2026-10-02(Fri) 的 EP60 已交付。

14:51 查獨立 `com.jiucai.podcast.mainline-preflight` 真 launchd handle：`runs=156`、`last exit code=4`，stdout 最新 14:51:09，當輪主線 writer 明回 `NOT_DUE/ep58`（週日不叫模型），preflight 明回 `TERMINAL_VERIFIED/MISSED_ISSUANCE`，通知為同 key 已送後去重；stderr 停在本日 12:40:58，沒有這輪新增啟動崩潰。EP58 的事故根因是當時缺正式研究發行 writer；當版已有 writer 接進獨立排程，但只在週日驗到正確待命。下一個可證明修復真正有效的不是再跑測試，而是 10/02(Fri) 16:30 起當集 memo、提案、雙方簽名、正式 issuance 的自然收據。

續等同一個已確認 live 的 launchd handle，15:01:09 自然 tick 使 `runs=156→157`；stdout 新增本輪 `write/ep58/NOT_DUE`、`TERMINAL_VERIFIED/MISSED_ISSUANCE`、通知 `deduped`，stderr 最後時間仍為 12:40:58。這是自然排程持續消費當版入口的新增證據；exit 4 仍是歷史漏發的具名終局，不是週五交付成功。

## 速度歸因：不把 RLCD 當成寫稿捷徑

`node tools/report-podcast-production-cost.mjs ep58` 的當版收據顯示：EP58 作者 lane `NO_RECEIPT`，不能量化其耗時；錄前互審三次模型呼叫共 678,505 ms；圖卡四次模型呼叫共 2,503,670 ms，其中 Codex 兩次卡面複審 864,921＋749,257＝1,614,178 ms。這些是模型時間總和，**不是錄音 critical path**，也不能拿來推算換模型後能省多少。

查當版 `run-podcast-author-job.mjs`，研究階段已先給已驗 brief 的逐筆語意視圖，按主題選讀原件；寫稿階段優先讀已驗 `research-pack.md`。EP58 研究包 25,902 bytes，原 brief 93,294 bytes；不能再聲稱「主筆每次都被迫重讀所有 PDF」。2026-09-13 的「熟化研究包」規格仍是草案，若另開模型先做熟化，可能只是新增串行工作，未有同條件耗時證據前不把它接進 EP59／EP60 主流程。

EP60+ 卡面複審已改用比產製單短的 `reviewerContext`：只驗當版圖面主張、關鍵反證、正式發行與日曆，不再把產製者的全量工作單交給複審；`run-podcast-card-job.test.mjs` 已有正反斷言保護。這是現有的一輪流程瘦身，不減來源、視覺、雙模型簽認與正式發行 gate。RLCD 類有限選項決策訓練不能取代這些內容審查；下一個可驗證的提速證據是 EP60 真實圖卡的實際輪數、耗時與退件原因，而非先增加新分類器或 gate。

## v3 交易日規則納入例行回歸

盤點 `test:podcast-runtime` 發現，`research-mainline-v3-last-trading-day.test.mjs` 的 6 個用例（週五休市改用週內最後交易日、v1/v2 歷史相容、issuance／settlement／開獎時計）先前只可單獨執行，沒有列入例行回歸。現在僅在 self-media `package.json` 的既有 `test:podcast-runtime` 清單加入此檔，不新增流程或放寬斷言。先單獨執行 `node --test tools/research-mainline-v3-last-trading-day.test.mjs` → 6/6 pass；再於 self-media 根執行 `npm run test:podcast-runtime -- --test-reporter=dot` → **1001/1001 pass、exit 0、duration 26848.578041 ms**；`git diff --check -- package.json` exit 0。這能防規則在後續改碼時退化，**不能**證明 EP60 已有正式發行或當版四張圖卡。

## 15:40 週五四頁圖卡共用呈現模組與容量反證

Claude Code 依具名 brief 寫出 `tools/lib/friday-carousel-presentation.mjs` 與測試、留下 `.tmp/ep60-friday-carousel/claude-handoff.md`。Codex 獨立檢視後，確認它只把**本集將輸出的 card-data**呈現成四頁草稿 HTML；不選股、不讀／重算官方交易日曆、不寫 canonical，不冒稱已完成 EP60 的 card-data、projection、caption、PNG。它會針對日期窗、Q1 正式空手與流程漏發、逐檔開獎、矩陣和四象限作基本矛盾檢查，下游 `prepare-friday-release` 與 `check-card-qa` 仍負責獨立重算。

Codex 以合成的 5–8 檔資料和實際瀏覽器量測，原版卡③ 7 檔時 footer 越界 49px、8 檔時表格越界 104px；卡② 8 檔混合時計加公開更正時 footer 越界 98px。已只在 7／8 檔條件下收緊卡②③表格列距，不動字級、1080px 四頁頁序或單股欄位。重跑同一容量 probe：卡③ 5／6／7／8 檔全 `OK`；卡② 5／6／7／8 檔 × 單一時計／混合時計加更正句全 `OK`；另實際查看 8 檔兩張 1080px PNG，文字及 footer 可讀、無裁切。合成資料不能代表任意長公司名或任意長更正句；自然 EP60 還須依當版內容重新做視覺 QA。

`run-podcast-card-job.mjs` 的 EP60+ 工作指令已明點名 `renderFridayCarouselHtml`，並明說模組只負責呈現，不代替 policy_ref、日曆、card-data／projection／PNG 或獨立驗收；避免下一輪再從硬編 EP58 日期的 `shot.mjs` 複製起步。新增密集列距測試並列入 `test:podcast-runtime`。當版獨立驗證：`node --test tools/lib/friday-carousel-presentation.test.mjs` **10/10 pass**；`node --test --test-name-pattern='EP60 自然時序' tools/run-podcast-card-job.test.mjs` **3/3 pass**；`node --test tools/lib/*.test.mjs` **459/459 pass**；`npm run test:podcast-runtime -- --test-reporter=dot` **1011/1011 pass、exit 0、duration 26986.414583 ms**。這是現行路徑的模板與交接驗收，不是 EP60 實卡或排程發行成功。

本輪新增兩個 lib 檔仍為 untracked；`run-podcast-card-job.mjs`、其測試和 self-media `package.json` 原本已有多方修改，不以 `git add -A` 包裹提交。下次自然執行須核對 producer 真正用模組，且來源與當集視覺雙審、三組圖卡、通知仍分別留收據。

## 15:46 卡面規範舊句與實卡衝突已對齊

`card-format-system.md §4.1` 的早期封面 footer 還寫「看籌碼方向」，但同節較晚的 2026-08-30 榜單來源 v3 明定 Q1 由研究主線選、籌碼只能降低信心或否決；EP58 已發行 HTML 的右欄也實際寫「四象限看位置，不是買進排序」。若新主筆只讀早期 LOCK 句，就會把新選股邏輯倒退成舊文案。已定點把 footer 條文改為 v3 實卡兩欄，top bar 補明完整 ISO＋程式算星期是 EP58 已採版型，不改其他 CSS 規則。`friday-carousel-presentation.test.mjs` 加了舊句不得回來的斷言：當版 **11/11 pass**；`git diff --check` 與兩支 `node --check` exit 0。這是規範與既有成品一致性修復，不變造 EP58 已發行內容。

## 16:17 週五四頁圖卡草稿渲染接線與獨立反證

Claude Code 寫出 `tools/render-friday-carousel-draft.mjs` 與合成資料測試；Codex 接手最終整合。EP60+ 週五圖卡 producer prompt 現在明確要求先產當集 `card-data.json`、`draft-roster-projection.json`、`render-options.json`，從 podcast 根執行 `node tools/render-friday-carousel-draft.mjs --episode ep<N>`，不再要每集重寫 HTML／PNG 截圖腳本。工具輸出四張 1080 PNG、同源 240 縮圖與 `render-qa.json`；收據只標 `DRAFT_VISUAL_QA_PASS`，明列選股事實、雙模型實看、正式升格、發布均未證明。`run-podcast-card-job.test.mjs` 已斷言 EP60 brief 真正含 CLI 命令與此邊界。

Codex 反證出初版多檔逐一 rename 中途失敗可能留下半套新卡，且失敗現場會被下次成功重跑遞迴刪除。已補舊檔備份及捕捉到的 rename 失敗回復、以唯一資料夾保留每次失敗現場，並拒絕 `generated_from` 的 `..`／絕對路徑；合成負例涵蓋第二檔寫入失敗後舊 bytes、暫存檔、來源路徑。多檔寫入不是 OS 原子交易：**若程序被強制終止，仍可能留下未完成草稿；receipt 最後寫，下一輪須重跑，不能把半套草稿當完成。** 這一點修正 Claude 初版 handoff 的過強宣稱。

本輪只跑相關回歸：`node --test --test-reporter=dot tools/lib/friday-carousel-presentation.test.mjs tools/render-friday-carousel-draft.test.mjs tools/run-podcast-card-job.test.mjs` → **exit 0**（實際四張 PNG、休市週、8 檔密度、失敗注入皆在）；`node --check` 兩支主程式、`git diff --check`、package 腳本讀回均 **exit 0**。新渲染測試只加入開發期 `test:podcast-runtime`，不是每十分鐘巡檢都跑。尚未有 EP60 當集 card-data、正式研究發行或真圖；EP59／EP60 的自然排程仍需各自驗收，不能用合成測試冒充交付。

16:20 依 core 回歸入口另跑 `npm run test:podcast-runtime -- --test-reporter=dot`：**1043/1043 pass、exit 0、duration 45379.549417 ms**。這是一次開發期回歸，不加入定時製作的每十分鐘 hot path。

## 16:30 Claude 唯讀複查揭露測試假綠，已補兩個負例

Claude 的唯讀報告 `.tmp/ep60-friday-carousel/final-readonly-review.md` 抓到渲染程式留有 mutation 測試殘碼 `if (false)`，導致「PNG 色數下限」實際未啟用。前述 1043/1043 是在這條 gate 關閉時的結果，不能當作它有被驗證。Codex 新增「僅兩色但主色各占一半」的瀏覽器負例，原版實跑 **exit 1**（只被四張 bytes 重複擋住，沒有色數錯誤）；把條件恢復為 `stat.colors < floor.minColors` 後，同一負例 **1/1 pass、exit 0**。不將 mutation 測試中途停止的 M15–M35 宣稱已跑。

同份複查指出重跑時若程序在多檔 rename 中途被強制終止，舊 `render-qa.json` 的 PASS 仍可能留著並指向混版圖。現在備份所有舊檔後、更新第一個輸出前先撤下舊收據；正常成功時最後寫新收據，捕捉到的寫入失敗則還原舊卡與舊收據。新增「更新圖檔前收據已撤下、第二檔故障後復原」負例，實跑 **1/1 pass**。仍非 OS 跨多檔原子交易；強制終止時可能留下混版草稿，但不應留下舊 PASS，必須重跑後核對收據所列每檔 SHA 才能採認。

修後一次完整開發期回歸：`npm run test:podcast-runtime -- --test-reporter=dot` → **1045 tests、1045 pass、0 fail、exit 0、duration 50597.159459 ms**。自然 EP60 正式發行、實際圖面與通知仍未驗收，不能用測試數取代。

## 通知端缺播出日不得報完成

在當版 `tools/lib/production-notify.mjs` 找到通知獨立重推固定卡組的條件只在 `air_date` 是字串時執行；若 worker 回 `CARDS_VERIFIED` 且自己宣告的 `expected_roles`、`sets` 同時漏掉週五 `friday_carousel`，又少了 `air_date`，通知端原會回 `kind=done`。新增這個合成負例，修前實跑 **exit 1**（`'done' !== 'blocked'`）；修後缺日期列「圖卡播出日缺失」並判 blocked，不多叫模型或重跑出圖。原 rollover 測試的舊集假回執原本沒有播出日、且週五只列週三卡，已改成四集各自合法日期與固定角色，使測試真正在驗「已完整交付的舊集不製造欠卡」。`node --test --test-reporter=dot tools/run-podcast-card-job.test.mjs tools/run-podcast-production-tick.test.mjs` **exit 0**。正常 runner 已帶 `air_date`；這是通知邊界的防漏修補，不宣稱當集交付。

## 16:54 Claude 定點複查後的缺口收斂

Claude 唯讀報告 `.tmp/ep60-friday-carousel/fix-review.md` 對色數與缺日期通知接受，但反證三個未收完的邊界：回滾自身失敗仍可恢復舊 PASS、240px 縮圖晚於 PASS 收據才複製、另兩支舊測試用無日期假回執。Codex 沒用多一輪整稿模型，而是逐一做定點故障注入和相關測試。

- `promoteDraftFiles` 新增「前向第三個 rename 失敗、回滾第二張圖也失敗」負例：原版實跑 exit 1（收到原錯誤而不是「還原不完整」）；修後回滾也走可注入的 rename，且有任何還原失敗就不恢復舊 PASS，保留 `.bak`，**三個定點回滾測試 3/3 pass**。這仍不是多檔 OS 原子交易；故障時必須看到缺 PASS 並人工處理保留的備份。
- 240px 縮圖改為每次獨立的 `rendered-<時間>-<隨機碼>` 審核目錄，在卡面提升前複製、重讀 SHA；PASS 收據最後才寫入該目錄路徑。實際 EP998／EP1000 合成渲染與重跑測試讀回 1080、240 和 SHA，並驗舊收據的舊縮圖重跑後不變。若提升失敗，未引用的本輪縮圖可能留在 review 目錄，但不會有指向它的 PASS。
- `podcast-friday-drill.test.mjs` 和 `research-mainline-preflight.test.mjs` 的合法假回執補上真日期與固定角色，不放寬通知規則。runner 回執新增 `slot_type`／`exception`，通知按集型而非只按播出星期推固定卡；有登記例外的週五集改週四播仍要求三組，沒有例外裁決則判 blocked。四支定點測試 exit 0。

從 self-media 根執行一次開發期總回歸 `npm run test:podcast-runtime -- --test-reporter=dot`：**1047 tests、1047 pass、0 fail、exit 0、duration 50073.909875 ms**；三支當版主程式 `node --check` 與 tracked 定點 `git diff --check` 也 exit 0。這不是自然 EP59／EP60 成品驗收：`node tools/ensure-production-episode.mjs --today 2026-09-30 --check` 仍回 `WOULD_INITIALIZE ep59`。自然週三／週五仍要驗實際研究主線、每組卡、獨立審核、通知和交付收據。

## 通知端最後一層：角色存在不等於卡面有四張

再檢 `production-notify.mjs` 發現另一個假完成路徑：`CARDS_VERIFIED` 的 `expected_roles` 與 `sets` 就算都列出週五三組，`friday_carousel` 標 `PRESENT_UNVERIFIED` 卻只有 `images:0`，通知仍回 `kind=done`。新增「角色齊全但 0/4，或把 required_images 偽降為 0 且缺正式來源」負例；修前定點測試 **exit 1，`'done' !== 'blocked'`**。修後通知依固定角色獨立核對週三各 1 張、週五各 4 張、實際 `images` 與 `required_images`，並對 EP58+ 週五族群表態檢查 `input_missing`；舊集的非強制輸入不倒追判紅。資訊不齊回 `SETS_INCOMPLETE`，具名列 `下週族群表態 0/4 張或必要來源不齊`，不會因此叫模型或重畫。

`podcast-friday-drill`、`research-mainline-preflight` 和 rollover 的合法假回執一併補上真實張數；四支直接受影響測試 `run-podcast-card-job.test.mjs`、`run-podcast-production-tick.test.mjs`、`podcast-friday-drill.test.mjs`、`lib/research-mainline-preflight.test.mjs` 同跑 **exit 0**。正式 EP58 的唯讀 `node tools/run-podcast-card-job.mjs --check` 當版仍顯示週五三組各 4/4、`ALREADY_VERIFIED`，另列 `process_settlement=MISSED_ISSUANCE`；卡片完成與研究漏發不合併。這輪未再重跑全部 1047 項開發期總回歸，因改動只在通知分類及其直接四支測試；自然 EP59／EP60 仍待各自實際收據。

## 16:55 定時入口與通知接線實查

唯讀沿著已安裝的 `com.jiucai.podcast.cards` 檢查：launchd `runs=710`、`run interval=600 seconds`、`last exit code=4`，實際呼叫 `podcast-card-trigger.sh` → `run-podcast-production-tick.mjs`。tick 的 `onResult` 對每個 card 結果呼叫 `notifyLaneResult`，後者使用本輪加強的 `classifyLaneResult('cards')`；同一 tick 在 active 集換號後還以 `inspectPriorCardDebts` 對舊集跑 `runCardJob(check:true)` 並用相同分類決定是否繼續列欠卡。不是只有函式測試、排程沒接到。

`cards.out.log` 於 2026-09-27 16:55:00 CST 仍有自然 tick 紀錄：EP58 的 `friday_carousel`、`weekly_taiwan_watch`、`weekly_event_review` 各 4/4；通知狀態為 `CARDS_VERIFIED_MAINLINE_MISSED`、`outcome=sent` 後 `deduped`，而主線單獨回 `MISSED_ISSUANCE`。舊集 ep55／ep56／ep57 分別維持 `REPAIR_REQUIRED`／`REVIEW_REQUIRED`／`INPUT_BLOCKED` 的具名欠件通知。exit 4 代表卡關已具名通知，不是本週正式研究發行成功。這只證明 9/27 的入口與通知實際運轉；EP59、EP60 下週自然流程仍要看各自的圖卡張數、研究發行、模型審核及通知收據。

為免「程式有接線」仍漏掉通知行為，在已列入 `test:podcast-runtime` 的 `run-podcast-production-tick.test.mjs` 新增一個跨 `productionTick` → `onResult` → `notifyLaneResult` → 實際通知狀態檔的負例：worker 假稱 EP60 `CARDS_VERIFIED`，三個角色也齊，但「下週族群表態」只有 0/4 張；驗收必須送出含 `下週族群表態 0/4 張` 的缺件訊息，並在狀態檔留下 `SETS_INCOMPLETE`／`blocked`／`sent`，不由測試偷換 worker 原回執。定點執行 `node --test --test-name-pattern='定時 tick 遇到假完成' tools/run-podcast-production-tick.test.mjs` → **1/1 pass、exit 0**；整支 `node --test tools/run-podcast-production-tick.test.mjs` → **13/13 pass、exit 0**。測試只用合成 worker 與替身通知 transport；它驗排程程式內的通知接線，不冒稱已發生未來 EP60 的真實 0/4 情境。

# EP63 IMAP packet 接線交付（2026-10-13(Tue)）

狀態：本地候選，待 Claude 審查。未 commit／push／部署；未啟用 timer、建立 EP63 registry entry、freeze 真集、寫 Notion、發 Telegram 或叫付費模型。R2 已依 P4 回覆與 Claude 時序補齊，詳見本檔 R2 段；不宣稱 2026-10-14(Wed) packet 或錄音已驗收。

## 合入方式與審查

核對主線 `migration/podcast-standalone-20261007`／HEAD `a274255d85e6e7d5d4ee4488ae550cf34548108d`，審過 `f75af97d5f1f2704dc8c66cf0b687fc43aec3792` 的 consumer、純 planner、reader 安全 gate 與既有 Claude v4 原件；原分支 70 Node tests 通過。採 `git cherry-pick --no-commit f75af97` 套入，最後還原此次 staged paths 到未提交狀態，HEAD 不變。52 個匯入檔完整列在 `imported-files.json`；本次接線 exact diff 在 `wiring.patch`（原 consumer 檔以 f75 為 base，原主線檔以 a274 為 base，新檔以空檔為 base），來源清單與 SHA 在 `wiring-change-manifest.json`；歷史 reader 安裝／撤銷證據隨原 commit 保留，沒有重跑 installer 或改正式機。

共用環境 revision 13 check PASS；live metadata 為 `jcv-code-dev`／`serious-courage-498515-g0`／`asia-east1-b`。見 `shared-context-check.json`、`host-metadata.json`。結構圖 coverage 顯示 podcast/tools excluded，因此實際接線與 producer/consumer trace 以 current source 為準。

9 個原有 tracked dirty 檔前後 SHA 相同，見 `baseline-dirty-hashes.json`、`dirty-preservation.json`；原 AGENTS.md／CLAUDE.md／README.md、shared-research、產業地圖 generated 與每週對帳單均保留。原有 untracked 稿件與資料未納入交付／提交。

## 接線與改動檔

- `run-cowork-handoff.mjs`：EP63 起、registry slot=wed 且 air_date 實際星期為 Wednesday 的 research prepare，在 shared research 後／brief 前插入 `prepare-industry-map.mjs --episode <EP> --mode freeze --expected-date <registry.air_date>`。舊集、Friday、writing、resume-recording、replay 不新叫真 reader。resume 只沿用已有 freeze／延後版；replay 用隔離 fixture。
- `prepare-industry-map.mjs`：沿用 f75 的 schema、SHA、日期、publisher status 同 release 與 coverage gate；IMAP helpers 只在啟用範圍內延後載入，保持舊集／Friday 精簡 consumer 不需要 packet schema／Ajv；共用鎖 helper、freeze 的已錄／已發布保護，receipt 記 requiredScenarios／requiredDirections。`industry-map-import-plan.mjs` 原件 SHA 未改，packet bytes／格式／分數不改。
- 新 `lib/industry-map-binding.mjs`：核 freeze-new 合格收據、schema、20方向同收盤日、registry air_date、packet SHA／release／judgment／rubric、所採情境；research/writing 綁同 edition。writer 用 importer 的 `data/industry-map/.import-lock` 先寫 `industry-map-consumed.json`，再開 frozen bytes 正式消費；readonly check 不建立 consumed。鎖不搶占、不刪他人的鎖。
- `build-cowork-brief.mjs`：`canonicalInputPaths()` 加 `industry_map_packet`／`industry_map_freeze_receipt`，兩 phase 同 SHA；payload 明列只用 IMAP 機械分、不解析 HTML、不讀 latest、保留 editorial recheck。沒有合格包時 packet 為 consumable:false，綁延後收據。
- `check-cowork-brief.mjs`、`check-cowork-staged.mjs`、`cowork-brief.schema.json`、重新產生的 `vendor/cowork-brief-validator.mjs`：重驗 binding；staged 開稿前再次檢查。packet／receipt／marker／phase edition／source-freeze input_refs 漂移或既有 brief 缺 frozen／marker 都拒絕，不重建放行。
- `run-podcast-author-job.mjs`：source-freeze 增加 IMAP `input_refs`，同 packet／freeze receipt SHA；重用既有收據也驗 refs。
- `run-podcast-delivery-job.mjs`：既有 input_sha256 保留 brief required inputs 的 packet／receipt SHA，額外綁 consumed marker SHA。
- `package.json` 加入 consumer／planner／binding tests；新增隔離 `testlib/industry-map-packet-fixture.mjs`，擴充 builder／handoff tests。`docs/imap/README.md` 替換舊 19:30 時序，詳列限制。

## 週三時序與延後行為

IMAP-R015 的 P4 早版時刻是 15:10／15:40／16:10／16:40（Asia/Taipei），不是 README 舊 19:30。這次採用**當日 raw-first 原料通過後，首次 research prepare 的取件點**：shared research → reader 刷新 latest 並 pin release → freeze／明報延後 → brief。當時已有合格當日 critical-early 即可在 17:15 錄音前凍結，不必等晚版。

P3 現有 post-close 時格是 15:01／16:00／17:00／17:30，author 為 16:30／18:30。17:15 recording-refresh timer 時刻未改；EP53+ 的現行路徑明確回 `SKIPPED_RAW_FIRST_OWNER`，所以它本身不產生一次新 IMAP refresh。沒有把 timer active／本地程式接上宣稱成明日真實執行。

freeze exit 2：runner 留下當集 immutable `industry-map-deferred.json`，印 `IMAP_RANKING_DEFERRED`，研究與主筆繼續；不從 mutable latest cache 補缺、不用週二或舊包冒充當日。第一次 brief write 把 ready 或 deferred edition 寫入 consumed marker，兩 phase 固定同版。既有 frozen 損毀／缺 marker 等完整性問題仍 BLOCK，不能把修復需求降級成缺包。

**時序驗收限制**：若首次 prepare 早於 P4 可用早版而已交出延後 brief，或 16:30 已開始消費，就不能在 16:40／17:15 無聲換版。此版本不等到 17:15 才研究、不另建有界重試、不改既有 timer。若要求一定等足最後 16:40 早版再選最新 SHA，P3 必須另定 producer／author 的執行時序與明確 revision；此點待 Claude／P3 部署前決定，不能用覆寫消費標記解決。

## 驗證

- RED：`red-handoff.tap` 的「freeze 在 shared 後／brief 前」斷言先失敗，再有 `green-handoff.tap`。builder／marker 的初次退件原件在 `red-binding.tap`，最終雙 phase 實測在 `wiring-tests.tap`。
- 最終 wiring 4 tests PASS：真 builder／brief checker／staged checker、雙 phase 同 SHA、packet／marker／source-freeze refs 漂移拒絕、deferred edition 不補晚包、既有 brief 缺 frozen 拒絕、exit 2 繼續主筆、舊集／Friday／replay／resume 不叫真 reader。deliveryInputs 也核對 packet／receipt／marker SHA。
- consumer + 新 binding 35 tests PASS（`consumer-binding.tap`），含共鎖、publisher status 競態、schema／日期／SHA／收據／coverage 與錄後保護；加原 planner 共 85 tests。全部隔離 fixture／fake reader，test runner 不連正式機。
- Python 全套：`cd podcast && python3 -m unittest discover -s tests`，214 PASS（`python-tests.log`／`.exit`）。
- reader gate fixture：9 PASS（`reader-gate-tests.log`）。portable validator／Node callsites／git diff --check PASS。
- 第一輪全套 `runtime-tests.log` 有 30 個退件：大多來自執行中 schema 重產的舊 validator SHA，另兩個揭露舊集精簡 consumer 不該載入 IMAP schema／Ajv。已改 lazy load；manual delivery OS lock 反例 `portable-consumer-tests.tap` 與真 read-only R066 consumer 反例 `portable-r066-test.tap` 均 PASS。第二輪舊來源未作最終驗收，原件保留在 `runtime-attempt2.log`。最後一輪固定來源後才啟動。
- 全套 runtime 最後一版：`npm run -s test:podcast-runtime`，**1673 tests／1673 PASS／0 fail／0 skipped**，exit 0，耗時 874748 ms（約 14 分 35 秒）；見 `runtime-final.log`／`.exit`。相較原 1584，增加 89（原 consumer／planner 70、新 binding 15、整合 4）。完整最終來源 pin 前後一致。

## Runtime pin 清單

`runtime-files-for-pin.json` 列 13 個 new/changed runtime path 的實際 SHA／bytes。新 runtime 為：

1. `podcast/tools/prepare-industry-map.mjs`
2. `podcast/tools/lib/industry-map-import-plan.mjs`
3. `podcast/tools/lib/industry-map-binding.mjs`
4. `podcast/tools/schema/packet-v1.schema.json`

其餘是 package、builder、兩個 checker、brief schema／portable validator、handoff、author、delivery。測試 helper／test 檔不是正式 runtime。正式 `deploy/vm-runtime-manifest.json` 尚未更新；授權部署時需由此次精確清單更新並重驗，不拿本地清單冒充正式 pin 已完成。

## 2026-10-13(Tue) 真 reader 唯讀實測

一次實際 prefetch：`node podcast/tools/prepare-industry-map.mjs --episode ep00-imap-dryrun --mode prefetch --expected-date 2026-10-13`。不 freeze 真集。實測在 consumer 原件套入後進行，該次 consumer／schema SHA 以收據及摘要為準；後續共鎖／錄後保護／binding 接線沒有改 status gate。原件：`live-prefetch.json`、`live-prefetch.stderr`；摘要：`live-reader-summary.json`。

| 項目 | 當下結果 |
|---|---|
| latest releaseId | `20261012-2240-0dfecb78` |
| latest 市場日 | `2026-10-12(Mon)` |
| publisher | `normal / OK / 0 failures`，scope=`full`，activeReleaseId 同 latest |
| packet SHA | `33ea5eaf9b6fa12c659e4b563deaa2c60e91987be6677501e1cc20c323b30324` |
| 收件 gate | SHA／schema／20方向 coverage／情境檢查 PASS；日期不是 `2026-10-13(Tue)`，所以 exit 2／`stale-trade-date`／不更新 cache |
| 早版歷史 manifest | reader 唯讀另取 `20261012-1540-bb3a2a8f`，scope=`critical-early`，市場日 `2026-10-12(Mon)` |

consumer 不檢查 scope 必須 full，所以 early 本身不會被拒收；隔離測試證明 **同 release 的 normal／OK／0 failures** + 其餘 gate 完整時，critical-early 可以接受。真實早版發布當時的 status.json 已被晚版取代，本次無法用 current status 替它背書；不宣稱做過「live early import PASS」。publisher 的 earlyConfirmed 只是晚版狀態回報，不是收件當時早版 status 的證據。

## 待 P4／P3 回答（沒有代發訊息）

1. P4：2026-10-14(Wed) 合格 critical-early 成為 active/latest 時，`status`／`reasonCode`／`consecutiveFailures`／`activeReleaseId` 的確切值是否為 normal／OK／0／同 release？請給當版公開 status／release receipt；若 reasonCode／狀態另有值，現行 consumer 會回 status-unknown，須先確認允收契約。
2. P4：critical-early 的 20方向 repriced、packet schema、judgment／rubric 與採用情境是否照現有契約全過？本次沒有改 packet 格式或分數，也未把 earlyConfirmed 當成當時 gate 證明。
3. 若 P4 確認早版另有合法 status，需改 `prepare-industry-map.mjs` 的 `remoteCandidate()`／`normalizedStatus` 判斷及其 status tests；純 planner 仍只接已正規化的 ok。本次依 brief 留待確認，未放寬。
4. P3：是否接受首次 research prepare 取包、缺包即固定延後的時序？若必須等 16:40 版再於 17:15 刷新，需在正式接線前明定 producer／author 時序及受控 revision。既有 raw-first owner／consumed freeze 的限制不能跳過。

交付停在待 Claude 審。本地 gate 與唯讀舊日 release 收件不等於當日可錄、通知送達或正式切換。

## R2：16:45 重試界線與 earlyMismatch（2026-10-13(Tue)）

本段取代 R1 的「首次缺包即延後」時序及 P4／P3 待答項 1、3、4。P4 回覆原件為 `p4-answers-20261013.md`，Claude 指定缺包可重試期限為 air_date 的 16:45（Asia/Taipei）。R1 歷史測試／唯讀快照保留，不能當作 R2 的測試數字。

### 現行時序

| tick／情境（台北） | R2 實際效果 |
|---|---|
| air_date 15:01，無合格當日包 | consumer 回 `IMAP_NOT_YET`／retryable:true／exit 75；不建立 IMAP directory、lock、cache、收據、deferred、consumed 或 research brief。handoff 停在 IMAP 步驟，下個 tick 再查。 |
| 16:00，15:40 合格早版已可讀 | normal／同 release／同 marketTradeDate 加 schema、SHA、20方向及週 pin 通過即 freeze；研究 producers、shared research 與 brief 接續，不等 full。 |
| 16:30 author，仍無 research brief | 現有 author consumer 回 `WAITING_SOURCE`，model_calls=0，不耗主筆輪次；等待 post-close 交出合法 brief。author 並不是 research producer，不新增它的取件責任。 |
| 16:45 起（含 16:50 測試），仍無合格包 | exit 2，由 handoff 寫 immutable `industry-map-deferred.json`，繼續研究與主筆，IMAP 排名不供消費。 |
| 17:00 post-close，之前只有 NOT_YET | 重跑 handoff；此時有合格包就 freeze，仍無包才 deferred，避免 15:01 就鎖死延後版。 |
| 17:00／後續 tick，16:00 已 freeze／brief | 不換版；既有 raw-first consumed 保護與 consumed marker 繼續適用。 |
| 已 deferred，晚包到達（即使尚未寫 consumed） | 不再呼叫 reader、不建立 frozen packet；deferred 本身列入 terminal edition 保護。兩 phase 沿同延後版，不能補晚包。 |

IMAP 步驟改排在 research writers **之前**，以滿足缺包回 NOT_YET 時零寫入的 gate；拿到合格包後仍沿 R1 schema／SHA／coverage／immutable freeze 與雙 phase binding。這是明列的順序變更：不再採 R1 的 shared research → reader。post-close 已產生的 raw-first 原料／witness 與既有 log 屬上游證據，不由 IMAP 回退；NOT_YET 的零寫入範圍是 IMAP consumer／research handoff。shell 對 exit 75 視為等待，不寫交接失敗收據、不發故障通知，原 witness 保留供 16:00／17:00 既有 handoff-retry 接續。不改 timer 時刻，也不宣稱明日已實跑。若 16:30 author 因尚無 brief 回 WAITING_SOURCE，而 17:00 才 freeze／交 brief，下一個既有 author 時格是 18:30；本版未新增 17:00 主筆 tick，因此不能保證 17:15 已有可錄稿。

P4 早版判準與 R1 相同：`normal`、`statusReleaseId==releaseId`、目標市場日；完整 `status` 的 normal／OK／0 failures／同 active release 保留，不要求 scope full。唯一週設定在 `podcast/tools/lib/industry-map-policy.json`；handoff 的每次 freeze 固定傳 `--expected-judgment-sha`／`--expected-rubric-sha`（本週依 P4 回覆為 `52f78cfe…c4c9c`／`a8dedafa…78e633`），下週只換此檔並重驗。16:45 cutoff 同放此處。

### earlyMismatch 閉環

`check-recording-ready.mjs` 已接 `lib/industry-map-recording.mjs`，只對啟用範圍內、有 frozen packet 的集數查 reader。deferred／舊集／週五不叫 reader。讀 `status`、`release <frozenId>`，並在 status 提供 fullReleaseId 時讀該 full manifest；以現行公開 `earlyComparison.earlyReleaseId` 精確匹配凍結版，`earlyComparison.state==earlyMismatch` 或同 comparison 的 `earlyMismatch:true` 才能判定受影響。不將其他版 mismatch 或 bare current flag 指派給本集。

- 錄前：回 `IMAP_EARLY_MISMATCH`，明確擋受影響的 IMAP 排名主張，要求新 revision 核對／移除主張與重審。保守做法是當版錄音 gate BLOCK；不自動改稿／重算排名。去敏否定證據以 `cowork/industry-map-invalidated.json` 鎖定該 releaseId／packet SHA，後續綠燈不能清除此已觀測結果。
- 已 recorded／published，或已有 recording-binding／recording-completed：只在 `ep<N>/recording-corrections.md` append 一列，保留原有文字，依 releaseId＋packet SHA 去重，要求新 revision 更正／下集回收。不新增錄前 invalidation 收據，不覆寫 frozen、brief、marker、錄音 binding 或 registry。這是下一次 gate 檢查的處置，不宣稱已建立新的錄後監看 timer。
- reader 不可讀、JSON／schema／release 身分無法驗證，或 mismatch 缺被否定 ID：`IMAP_MISMATCH_CHECK_BLOCKED`，不偽造 mismatch 或更正。

欄位已用既有 reader **本輪唯讀**再確認，見 `r2-public-field-readback.json`：status／full release 都提供 `earlyComparison.{state,earlyReleaseId,fullReleaseId}`；所見交易日為 `2026-10-12(Mon)`、state earlyConfirmed，**僅證明公開欄位，不是 live mismatch 或 EP63 可錄驗收**。仍待 P4 確認／提供的是：跨日 status 覆蓋後，如何從 frozen earlyId 查回之前從未被 P3 觀測過的 full comparison／incident。現有 reader 沒有 list/history 查詢；本版保留已觀測否定，但不能宣稱完整歷史追溯。沒有改 P4 程式或公開欄位。

### R2 驗證與 pin

定點時序／binding／recording mismatch／handoff／post-close 共 **199 tests PASS**（`r2-targeted-final.log`）；Python **214 PASS**（`r2-python.log`／`.exit`），Node callsites PASS（`r2-callsites.log`）。全套 runtime 精確數字見下方 R2 最終驗證收據。所有時序／mismatch 測試用隔離 fixture／假 reader；sender 的兩個 test 檔已加入 `test:podcast-runtime`，本次未改 sender／broker／client 程式。

`runtime-files-for-pin.json` 已升 R2，`r2-runtime-source-pins.sha256` 為對應 SHA／path：共 20 runtime paths，包括 R1 的 13 檔，以及 policy、recording mismatch helper、recording gate、post-close shell 與 sender 三檔。正式 `deploy/vm-runtime-manifest.json` 仍未修改；待 Claude 審與另案部署時才更新正式 manifest，不拿候選 pin 當正式接線完成。

停在 `LOCAL_CANDIDATE_PENDING_CLAUDE`。未 commit／push、啟用 timer、建 EP63 entry、freeze 真集、送 Telegram 或變更正式機；正式機只經既有 reader 讀取公開欄位。

額外跑 `run-negative-fixtures.mjs` 有退件，未列全綠：舊 #41–44／#25 card QA fixture 的還原基準已紅，且 #24 的 `.tmp-fixtures/...` 被現行 source-alignment canonical basename gate（`^ep[1-9]\d*$`）拒絕，runner 在 setup exit 2 中止（`r2-negative.log`／`.exit`）。相關 checker／fixture 原件未在 R2 修改；本次新 gate 的錯版 ID、reader 失敗、無 ID mismatch、凍結 bytes 保留、錄後 append／去重與零寫入反例由 R2 隔離測試實際驗證。R1 原有 9 個 dirty 檔 SHA 仍全同；不為補綠改相鄰圖卡／舊集 gate。

### R2 最終驗證收據

- `npm run -s test:podcast-runtime`：**1773 tests／1773 PASS／0 fail／0 skipped，exit 0**，843374 ms（約 14 分 03 秒），原件 `r2-runtime.log`／`.exit`。
- Python discover：**214 PASS，exit 0**，原件 `r2-python.log`／`.exit`。定點 199 PASS、reader gate 9 PASS、Node callsites／bash syntax／git diff --check PASS。
- 20 runtime pin 全部 readback 同 SHA；測試啟動前固定的 tools／test source snapshot 無漂移。sender 三檔及 R1 原有 9 個 dirty 檔 SHA 全同；index 為空、HEAD／registry 不變、未建 EP63 目錄。
- 最終機器收據：`r2-verification-receipt.json`；本輪改動檔／SHA：`r2-change-manifest.json`。舊 negative-fixture runner 的退件另列，不列全過，也未用改舊集／圖卡 gate 補綠。

R2 工作完成，候選停在待 Claude 審；審查直接讀本 repo 的 current files、R2 manifest／pin 與測試原件。此交付不代表部署、明日可錄或通知已送達。

# C02 S2 v2 — readonly 設計覆核

## 結論

**ADOPT_WITH_MODIFICATIONS；不可照原 v2 封包直接 dispatch，更不是 source acceptance。**

| 項目 | 裁定 | 必改重點 |
|---|---|---|
| 1. forward bundle-v3／precision／真取得時間 | **ADOPT_WITH_MODIFICATIONS** | 舊 v2/S1 不動；TPEx date-only 可表達；TWSE 分鐘資料不能冒充秒精度 instant；保留真 10/24 receipt。 |
| 2. source profile／issuance-v4／既有 v3 policy authority | **ADOPT_WITH_MODIFICATIONS** | 增加封閉 compatibility 與 availability/purpose gate；不是 policy-v4，也不能倒灌 10/16。 |
| 3. 原 41 檔已覆真 writer/spawn 的完整性主張 | **REJECT** | 漏 `promote-draft.mjs` 真 rename、獨立 financial collector 寫入入口；F16 owner 錯置。建議替換兩個不必改的 helper，仍以 41 個既有 production paths 為上限。 |
| 4. 43-row fence 設計 | **ADOPT_WITH_MODIFICATIONS** | 逐實際 mutation/start，不是包住 async 函式；補 run-slot async 新分支、author 自有 spawn、F35 真缺鎖、F26 每個 send/save/final append。 |

**目前產品測試執行數：0。43 列全部是 proof obligations，不是已測 coverage。** 本輪只讀 source、原件和 Git blobs，執行報告用 Python identity/metadata checks；沒有跑完整 suite、產品 probe、模型、其他 agent、Cloud、CI、網路、VM 或 provider。

Root 下一步應另封「設計修改採納／fresh dispatch」包，不改寫現有 sealed v2。不得把本報告作為新增 source 修改授權。

## 固定 subject、pins 與證據層次

- Physical root：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024`。
- 開工／固定設計 subject HEAD：`971691f800e2b5c4cb8dc481cc950674c3032e4b`。共用環境入口 revision **88 PASS**；非由舊快照推測環境。
- v2 入口：`C02-S2-work-order/review-package-v2.json`，10765B，SHA256 `c6260e50739e9b45f325ee4c03ae11f416f5579df545861808cb86e358e608b7`。
- package references／own_input_pins 原件逐一 bytes/SHA exact。41 個 e498 source pins 都對過 **e498 Git blob**；當前這 41 檔只有 `post-close-trigger.sh` 不等於 e498，正是已採 C14 內容，不是未知 drift。
- 歷史 23 pins 對 `9c1f29800005529832313c7e56298110eedaba7b` blobs **23/23 exact**。其中當前 18/23 相同；其餘為 S1/C04 已演進的 `closure-witness.mjs`、`market-closure.mjs`、`closure-witness.test.mjs`、`prepare-cowork-materials.mjs`、`build-cowork-brief.mjs`。不能把歷史 pin 強當 current seal 或 rollback 依據。
- C04 R4 reviewed source10 當前全 exact，其中九個實變全保留；第十個 `check-cowork-brief.test.mjs` 原本未變。舊 C04 `109fe` REJECT 不復活。
- C14 `root-decision.json` 為 `ADOPT_C14_R5_COMPLETE_TWELVE_SOURCE_DELTA_NARROW`；`adoption-commit.json` 指向當前 971691f，tree 亦 exact。**12 個 current post pins 全 exact**。不是只採兩個 shared files。
- C14 production intersection 僅 `post-close-trigger.sh`；連 existing tests 的 intersection 是它與 `post-close-trigger.test.mjs`。封包內採用前的 `C14_source_adopted:false`、`WAIT_ROOT_C14...` 與 old e498 intersection readback 留作歷史，不再作阻塞。未提供的 native final timestamp 不推定。
- 33 existing direct tests 都真存在。validation union 實為 **38 existing + 5 proposed = 43 files**、無重複；五個尚不存在的檔名有明列 proposed，不是已跑 argv。`promote-draft.test.mjs` 不存在，不補造 invocation。
- `truthful-metadata-boundary.execution.json` 原 stdout/stderr bytes/SHA exact；原 exit=1 是已封存的表示能力負例，**沒有在本輪重跑**。它不是新 v3 已通過的證據。
- codebase-memory index 是另一 checkout 的 2026-10-07 generation，`podcast/tools` excluded。本輪依 source fallback，不拿 graph absence 證無 caller，也不 reindex。

逐項 pins、raw metadata、歷史/current 差異見 `reference-verification.json`；原件不搬大份、不重貼 refs dump。`read-receipts.jsonl` 的 byte/JSON 檢核紀錄，不等於每份文件已做其領域完整覆核。

**封存時外部 HEAD 已推進至 `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`**（portable pixel decoder／C11 採用紀錄）。封存 HEAD assertion 真正攔下，未把它假報成 unchanged。該 commit 的 production 差額為 `check-card-source-alignment.mjs/.test.mjs` 與新增 `lib/png-rgba-decoder.mjs/.test.mjs`；本輪有界 original/source pins 仍 exact、tracked worktree 沒有未提交 source delta。本設計仍針對 971 subject，未跨案重審這四檔，也不自動接受其 transitive dependency。外部差額／兩端 pins 見 `external-head-drift.json`；future dispatch 必由 Root 核當時 accepted base 和新 dependency intersection。

## 1. Forward source contract：可採，但不得補造精度

### 1.1 最小閉合方式

新增 closed `closure-bundle/v3` 及分開的 append/read/refresh/consume API、private provenance/brand。只接受本 ticket 明列 issuer/type/URL/notice-id、全日休市、日期/range、raw/text/annual refs 和 raw→text 關係；撤回、半日、矛盾、未知市場／日期／authority 一律拒絕。不得把 v3 資料裁欄成 v2、借 v2 WeakMap brand，或放寬舊 `readClosureBundle`／`consumeVerifiedClosure`。

新 profile 的 publication 最窄可兩市場都用：

`published: { date: "2026-10-22", at: null, precision: "date" }`

TPEx raw `.data.date` 只有 `115年10月22日`。`at:null` 是「沒有時間精度」，不是午夜。TWSE detail 原 JSON `date:"202610222010"` 真支持到**分鐘**，且指向同 PDF；不支持新增秒精度。若要保留 20:10，須另閉合 `minute` precision（或有真正更精確原件），並將 detail JSON／原 metadata receipt 納入 pinned、fresh-read evidence。原 v2 設計把它寫作 `20:10:00` instant 的表達不可直接採。

建議本票先採保守 date-only，避免為秒精度擴一套 metadata 機制；這不抹去 audit 裡的分鐘原件，也不聲稱 issuer 沒有更細資料。若只用 PDF 的日期／text，不能把未綁定 detail JSON 的分鐘借來作 authority。

### 1.2 真 retrieved 時間

已存在的 `root-direct-official-source-readback.json` 明確記：

| 原件 | 真 freshRetrievedAt | bytes／SHA256 |
|---|---|---|
| TWSE PDF | `2026-10-24T01:55:00.844667+00:00` | 113085／`07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f` |
| TPEx detail | `2026-10-24T01:54:05.494118+00:00` | 703／`5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220` |

兩個 direct HTTP200／與舊 audit byte exact 已有**本地原件證據**，不得再寫成 TPEx 官方來源缺失；本輪沒有重新連線。舊 10/23 fetched_at 是另一取得事件，不可拿同 bytes 的理由改填到新的 10/24 receipt。

v3 保存原 timestamp string／receipt pin；若作精度正規化，比較不能把 availability 提前。原件有六位小數，不能默默經 `toISOString()` 截成更早的取得時刻又稱 exact。可重用舊 PDF.js text 是因 fresh PDF bytes exact，必保留「舊 extraction 重用」來源，不冒稱今日 fresh extraction。

新 contract 必把「已知閉市事實」與「當時已取得、可用於該決策」分開。不能用 `published.date` 的當日午夜推 availability。availability 至少受實際 retrieval receipt／採用流程時間限制。

### 1.3 應有正負例

- 正：真 TPEx date-only＋真 TWSE 日期＋真 10/24 retrieval，在 new-profile recording/known-facts context 完整 append→read→B→正常 consumer，raw/text/annual 五 refs 每次 fresh。
- 負：同 payload 送 old v2/S1 仍維持原嚴格拒絕；錯 issuer、錯 raw/text、date 與原件不合、偽造 at、錯 precision、缺 ref、clone/薄物件、wrong root/path/G 皆拒。
- original late-source metadata 負例保留；不可把 old API 改到接受它，或把 strict TypeError／fixture setup fail 算產品 RED。

## 2. Policy lineage／issuance-v4：相容門，不是新裁示

### 2.1 可以成立的 authority 論證

`research-mainline-strategy.mjs:24-41` 的 v3 calendar 仍為 TWSE／CALENDAR／原 annual URL，且經濟規則已明列：

- `FIRST_TWSE_TRADING_DAY_OF_WEEK_AFTER_SELECTION`
- `LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE`
- `USE_LAST_TRADING_DAY_CLOSE`
- `ALLOW_FRIDAY_OPEN_TO_CLOSE`

所以「真 TWSE 全日閉市資訊補齊交易日事實」可以不改既有 v3 經濟尺。TPEx 只作本 closed source profile 的雙市場原件核對，不能把 policy 的 market 擴成 TPEx 或改股票資格。**不是任一 extra source 都可自稱 compatible。**

可採的 closed compatibility 表必同時釘住：原 effective v3 policy、其原 amendment/owner authority chain 與 effective range、精確原 v3 calendar_contract、annual 原 bytes/source、approved forward profile/version、明列真 TWSE exception facts、該發行自己的 B／range／purpose／availability。policy v2、unknown version、wrong effective policy、改 source URL／market／entry/exit rule、錯 authority ref，一律不走此分支。

`issuance/v4` 只新增工程表示能力及 `calendar_source`，不是 `policy/v4`；不得新增 owner 簽名、改原 amendment、回填 effective date，或靠任意自製 JSON「批准」。Root 對受審程式 profile 的工程採用也不是本人金融裁示。

### 2.2 缺的 gate 要在設計寫清楚

B 現有 episode/date/registry/range/annual/exceptions/previous binding 不夠單獨證明 legal finance。至少要有可重建、互相核對的：

1. purpose：recording/known-facts 與 FORWARD_ISSUANCE 分開。
2. 每個原件真 availability／receipt pin，正常流程產生的 binding/adoption 時間、決策 source cutoff；不能只驗日期形狀。
3. 發行引用的 exact active policy/authority lineage，與上述 closed compatibility 對照。
4. 正常 job/issuance 的真選股日／發行日／deadline、sequence、stock call/decision/mutual review 原 gates；新 calendar view 不跳過任何一關。
5. 明確 profile 啟用及 branch 規則。已 bound target 缺參數／B／companion 必拒，不因省略 flag 靜默走 legacy。B/G self hash 是身分，不是 authority。

這些可放 B 的閉合欄位與既有正常 job context／原 receipt refs，不必發明獨立 amendment 或簽核平台。對已 consumed/issued/frozen 的資料，用自己的 immutable B、policy 和 pins；不得用 ambient 新 B 重新批准。

### 2.3 正負例和 10/30 的界線

- **不合法**：10/16 selection 的 STOCK 新發行，用 10/23 才取得、或今日 10/24 再取得的 raw 補成「當時已知」。即使 known-facts view 現在算得出 10/22 exit，也不能轉成合法當年該時發行。
- **可以設計隔離 future fixture**：10/30 正常 STOCK job，所有 required source/採用先於真模擬決策 cutoff，沿原 v3 authority/sequence/deadline，走 producer→B→正常 job→issuance-v4→checker/consumer→freeze。必維持 isolation、fixture-clock 清楚標示，不變 registry／不偷跑正式 future job、不補 owner 簽名。
- 若攜 10/23 G，只能在有明確用途／required source range 的回看 context 中合法帶入，不能硬塞不相關 G、任造未來閉市或說它改變 10/30 那週的交易日。一般開市週正例與「閉市 exception 真影響 window」的 resolver 例分別記錄；不能互相冒充。
- 正常 STOCK 全鏈還須原本的 stock/candidate universe、決策與互審、價格/return、來源角色與 authority gates 全過；用現成受控 fixtures 做非 native 證明，不能憑兩個日曆 helper 綠宣告發行接受。
- wrong episode/date/purpose、G=null 的 annual-only 偽 forward、source-cutoff 早於 retrieval、policy/ref 不合、unknown profile、missing B、clone/wrong physical root、晚到 unbound docs 都要 normal caller 拒絕且下一 protected effect=0。

原 legacy PIN02 pure resolver 的 10/23 結果不強迫改綠；known-facts read-only view 與 legal forward issuance 分開列測。

## 3. 最小 hunk／真正 caller trace

`proposed-scope.json` 對每個具名 path 給 current 971 pin、location index 和最小 hunk，**不是 41 檔必須全改，更不是現在可寫**。

### 3.1 換兩個 path，數量仍可維持 41

| 動作 | path | 理由／真邊界 |
|---|---|---|
| 增加 | `podcast/tools/promote-draft.mjs` | post-close:440 真呼叫它；內部 checker `execFileSync` 後，:44 直接 `renameSync(draft, final)`。原 F05 只列 shell/checker，沒有 actual writer。 |
| 增加 | `podcast/tools/collect-candidate-financials.mjs` | 獨立可寫 CLI／export，含 own-root raw/manifest writes。bound canonical target 不得繞 F13 正常 port；只做前門/root guard，不改 financial math／generic raw format。 |
| 改唯讀 | `podcast/tools/lib/recording-market-pack.mjs` | 唯一 production caller 為 `collect-market-pack.mjs:714`；helper:66-71 全同步直寫。caller 在 leaf 中呼叫便可，沒有 await gap。 |
| 改唯讀 | `podcast/tools/lib/podcast-author-context.mjs` | 沒有它所稱的正常輸出 CLI。純 `authorContext:260` 回 object，:281-289 的 `contract` 本來就保留 full brief；真 write 在 author job:905-925。B/G 放經 checker 驗過的 brief.source_policy，再由 parent guarded atomic 寫出。 |

新增 production 仍限原設計的 `lib/calendar-source-binding.mjs`；不另開通用 authority/locking framework。新 `lib/podcast-author-context.test.mjs` 可刪計畫，正常 author integration 已能驗 source-policy/B/G projection；保留 `lib/run-child.test.mjs` 與三個 binding suites。增加**真存在**的 financial collector test 到 union；真 promote CLI 可由 binding integration 測，不宣稱不存在的 promote-draft test。

promote 新分支要能以顯式 fixture root 跑**原 CLI**；目前 root 固定在 import.meta.url 所在 repo，不能靠複製 source／假 CLI 繞過。舊分支 API 保留。先在 leaf 外執行 checker，保存 exact checked draft/sidecar pins；回 leaf 內重驗這份 checked bytes、B 和全 refs，才 rename／配對 receipt。只加 shell precheck 不成立。

### 3.2 F13 不是包一個 async 函式

真鏈為 `run-cowork-handoff` → `prepare-cowork-materials` → :300 financial、:319 history、:325 documents、:333 news；這些 await 的 producer **內部已寫檔**。在外層 await 前讀一次、或 await 後僅 guard 最終 return，均漏掉 writer。

最小可閉合方案：以本次 attempt 所有、受控的**最小 pinned input view/output root** 跑這些原 producer；所有 canonical material/receipt port 在 await 完後，各自於 source leaf 內驗 B/G、原 inputs/consumed freeze、candidate refs，再發布。不要複製 source 樹／整個 repo，不複製憑證；stage 不自稱 authority，不把 wrong-root brand 搬成合法 brand。主 root 的私有 provenance 始終由正常 caller 持有，promote 原 relative target 的 exact bytes/receipts。

目前 production imports 的有界 source 查找，只找到 `prepare-cowork-materials` 呼叫這些四組 producer；history 沒有可寫 CLI，docs/news standalone CLI 明確 exit2。故可保持其三個 source 原件；**financial collector 另有可寫前門**，必加 guard。若實作無法維持 stage 的最小 input provenance／正常 root 注入，Root 必另具名擴 allowlist 到真正 writer，不能聲稱 wrapper 已覆蓋。這是封包修正採用條件，不是已實證可略過的測試。

### 3.3 Actual starts：有兩種 runner，不只 lib/run-child

- author `run-podcast-author-job.mjs:184` 的 **`runAuthorChild` 自己在 :191 `spawn`**。只改 `lib/run-child.mjs` 完全覆不到它。
- card/delivery 的 default runner、mainline `launcherModelRunner` 走 `lib/run-child.mjs`；mainline 必把 guard 一路帶到 actual spawn，不能只加在 `await modelRunner` 前。
- `run-slot.mjs:1021` 是 `spawnSync`。forward 分支新增具名 `runSlotShellGuarded`／`mainGuarded`，正常 CLI 顯式 await；舊 `runSlotShell`/main sync exports 不偷偷改 Promise。共用原 pure planning/state rules，但不能把 Promise 當舊 sync `exec` 的 state 回傳值，或只改 scanner 一行而漏掉上游 sync scheduler。
- F43 保留 `runRelease` 的舊 sync 預設與 runner API；另有具名 `runReleaseGuarded`／new-profile CLI await，下游 run-slot 也必選中相同 profile branch。Legacy API 遇已 bound target 缺新參數須同步拒絕，不能暗中啟動舊 branch。
- generic guard 只保護同步 critical section；Promise executor 裡呼叫 actual `spawn` 後立即釋放，再 await exit。同步 onSpawn budget/PID bookkeeping 也不得掉到 leaf 外或遺漏。
- `prepareFridayRelease` 整個函式有 `freezeRunner`／comparison `spawnSync` 等待，不得整包入 leaf。只圍各真正 write group，CLI 等待在外；child own F39/F40 再鎖最後 writer，parent 回來寫 FROZEN receipt 仍重新 fresh。這不宣稱那條中間唯讀 checker start 也有 F07/F43 的 zero-start 證明。

### 3.4 F35 不是「既有 lock」

`commitIssuance` 和 missed writer 已用同一 `data/strategy-evaluation/.process-settlement-lock`；但當前 `settleResearchMainline` 只是讀、計算、write，沒有 acquire 此鎖。F35 的 existing_outer 說法不真。

新 profile write branch 必加入**同一既有 lock namespace**，鎖內重驗 index／issuance own B，再取 source leaf，才寫 settlement/index。不是另造 `.calendar-settle.lock`。舊公開 API、金融計算、price/date/source validation、idempotency 不改。這是必要 engineering hunk，不把新 lock 加法冒稱既有保護。

F33 default checker 是 imported **同步純 reader** `checkResearchMainlineStrategyState`，不是 CLI；可在 source leaf 內完成真 checker/readback/COMMITTED。read-only v4 lineage/helper 不得再 acquire 同一非 reentrant leaf；也不能為方便引入公開 bypass boolean。

## 4. 43-row proof contract（不是 coverage）

`fence-review.json` **逐列保留原 normal caller／protected effect／observables 並給裁定與修正**。F05/F07/F13/F35 以原封包邊界為 REJECT，其餘 ADOPT 或 ADOPT_WITH_MODIFICATIONS 都只是設計義務接受，不是測試 PASS。F16 改歸真 parent writer。

### 4.1 每列共通協定

1. A、B 是**兩個 OS process**。A 走正常 caller 建立 G/B/context，正確初始化到該 named seam，記實際 argv、Node/dependency pins、PID/start identity。
2. 在**下一個真 effect 之前、leaf 之外**停 A；baseline 必包含此前合法完成的 effects。B 改／刪一個**已綁定** ref，明列 before/after bytes/SHA/inode，再釋放 A。不能只在 helper 檢查入口加 fault。
3. A 必回具名產品錯誤／明確拒絕狀態，**下一個 protected mutation/send/start counter=0**；該群 target bytes/SHA/inode 與 baseline exact。先前已完成的 mutation 不倒抹，也不能用 exit0 或新建一個診斷檔當全欄通過。
4. 同一正常 caller 的合法正例要真到那個 effect；多 write group、多 batch／resume／save、每個 async gap 分別安排 barrier。不把一個 Fxx 當一個 case，不能用一例覆整列。
5. 另測同實體 source lock contention：正常 producer/writer 與 consumer 真取同 physical bank lock，既有 outer 先、source leaf 最後；BUSY 不搶、不刪 stale lock、不另造平行 lock。巢狀 pure reader不能反向取 writer outer。
6. 全 refs fresh：annual、TWSE raw/text、TPEx raw/text；另包括本 contract 實際用來提升 precision/availability 的 receipt refs。current S1 私有 provenance + deepfreeze 保持。copy/clone/spread、same G 外 root/path、wrong B/episode/range/purpose、缺失/漂移都拒。
7. setup error／module missing／strict TypeError／取消或 skip 分開記，不算產品拒絕或 RED。原負件保留，精確 gzip raw/argv/counts/source pins，不能從 exit 推論寫入結果。

鎖不是 lease：full-ref fresh 的證明點在最後同步 effect initiation；不聲稱阻止不守鎖的任意 OS writer 在最後 read 後篡改、也不承諾跨遠端 await 原子性。正式部署前要列 source-ref 合法 mutator census，證 create-only 或同 lock 協議；不能用 fixture pass 掩蓋未治理的 source writer，也不能改指向另一個 copy 來隱藏原已綁 ref 的 drift。

### 4.2 F26 必拆到每個真正 send／save

`notion-recording-delivery.mjs` 的全部工具呼叫走 supplied `client.call`，save 也是 supplied callback。`notion-stdio-client.mjs` 當前 `request` 的 `new Promise` executor 會同步 `stdin.write`；async `call` 在第一個 `await request(...)` 前已執行該 initiation。故**固定、受驗的 delivery-local adapter**可不改這兩個共用 source：

- leaf 內只同步呼叫真 `.call`、保存 pending Promise；立即出 leaf，外面才 await response。這不是准許 arbitrary async callback 帶入 leaf。
- save 用受保護 persist 的同步 body；不要外層 guard 再呼叫一個自己重取同 lock 的 persist。critical raw write body 私有，不給 public bypass flag／可存活至 await 後的 token。
- search/get/readback 也經 adapter；create、update、每個 children append batch、**最後 append**、resume 各自 full-ref fresh，不重用第一次 create 的許可。
- 每次 await 回來後，save、next send、final DELIVERED state／delivery receipt 仍各自 fresh。`NOTION_FAILED`、fork/retry 或 cleanup catch 不得吞 source fence error 再寫 canonical business state／多送一次。
- row 的 baseline 若已有第一批送出，要明寫；不能聲稱已送出的遠端 side effect 被撤銷。timeout/unknown 不等於未送達，不能 rebuy／盲 retry。

此結論依賴**真已 pinned stdio implementation**的同步 initiation；未來換 SDK、在 send 前新增 await，必重拆 last-start seam。回應後 readback success 不證明 send 時 fresh。F26 tests 可用有 fidelity 的注入 transport counters，不呼叫真 Notion；其證明仍不是 native Notion／通知送達。

### 4.3 Budget、晚到未綁來源與 final append

- model/CLI 的 actual start、durable reservation、unknown outcome、模型真耗用是不同事實。保留 C06 同一 cap／attribution；已啟動／unknown 的 intent 不退款換新一輪。早期 source 拒絕須 actual model0；late barrier 已有 reservation 則記真 baseline，不能造 ledger0。
- Web 的 r0/r1 subject/context/reservation/receipt 及**最後 journal append**都算 protected，O_EXCL 輸家不新買 cap；legacy context unavailable 不遷移。F30 不能寫完 receipt 後漏掉末尾 append。
- 已 consumed freeze 的 B/G／input pins 是 authority context。晚到未綁 G/document 保留但不自動收編、不失效合法舊 freeze；已綁 ref 真壞才拒。任何 rollback/cleanup 只依原 owner／原 bytes 規則，source-invalid 時不得再做未受 fence 的 canonical restore。

## Ownership、fresh dispatch 與 Done 分層

### 必須另封的 dispatch gate

1. Root 採本修改後的新 scope／contracts／43-row obligation，而非修改 sealed v2 原件。先處理 F05/F07/F13/F35 與 precision/finance gate；本輪不 dispatch。
2. fresh base 最早為已採用 C04/S1/C14 的 **971691f**；目前已觀察外部 84ee22d 推進，Root 必核其採用權威及依賴交集，再取當時真正 accepted HEAD，重新釘 source/dependency/protected/test inventories，不能混 e498 或未採分支。本輪不代替 C11 覆核。
3. C04 owner 保九實變/event-runtime/consumed freeze；S2 只接 B/G carrier 與時點 fence。C06 owner 保 receipt/model attribution、unknown/recovery/budget，不寫新 launcher。C08 owner 保 raw3/context/authority/r0/r1 cap；新 source fence不得借 staged content 冒正式 authority。C14 owner 保完整十二項採用、raw-first/retry/CI helper invariants。
4. 共用 `post-close-trigger.sh/.test` 雖已解除「尚未採用」阻塞，S2 改後仍要同版 intersection regressions、保其餘十一項 accepted pins，並重新做 same-version CI/source/dependency pins 的正式 gate。沒有平行 source writer、沒有舊檔整片覆蓋。
5. 新隔離 seed 的 HEAD=local/remote、精確 allowlist 與 protected/source/test/dependency pins 由 Root 驗定後，才有後續實作授權。worker 不靠 stale 封包自己選環境／模型／權限。

| 層級 | 可關什麼 | 本輪狀態 |
|---|---|---|
| 設計採用 | 四項修改採納、新 sealed scope/contract/proof plan | 本報告建議；待 Root 採用 |
| local fixture/source | truthful v3 正負例、合法 forward STOCK 正常全鏈、全部必要 seams 雙 process nextMutationStopped、同版 regressions/pins/raw | **未實作／未執行／未接受** |
| native official/source adoption | 真 normal producer 採官方 raw、profile/episode binding、真 native transport/消費/dispatch/readback | 原官方 raw 已有；其餘**未驗** |
| same-version CI／staging/deployment/native/formal | 經原 owner/Root 正式 gates，含部署接線與正式 authority/驗收 | **未驗；本報告不簽** |

R1 REJECT、I1 `ACCEPT_NARROW_IMMUTABLE_SNAPSHOT`、S1 `SOURCE_FRESH_PRIMITIVE_ACCEPTED_NARROW` 及先前設計/transport 結論一律保留。本輪不得宣稱 all-consumer accepted、S2 source accepted、C02_done、native 或 formal。

## 自身檢核與交付

只有本輸出目錄新增報告、pins、summary 和讀取輔助程式。before/after 有界原件 byte identity、外部 HEAD 變更、額外讀取 pins 見 `preservation.json`；output 自身 hashes 見 `evidence-manifest.json`。本 reviewer 沒有 source/test/policy/annual/authority/既有 evidence 改寫；不把外部 commit 歸為自身改動或整個 repo unchanged。

自身 audit 第一次把 `originals` list 誤當 map，exit1 `AttributeError`；只修本輸出目錄的讀取程式後重跑成功。這不是產品 test failure，更不是穿透／RED。沒有產品 setup stub、沒有安裝依賴。

第一輪 finalizer 另因外部 HEAD 推進而 exit1 `AssertionError`；已據實分類、保留固定 subject 並列入封存限制，沒有忽略或抹掉這次 drift。

可直接交接的下一步：**Root 先採精度／policy gate 與修正 scope，再封 fresh dispatch；不要先開實作後補設計。**

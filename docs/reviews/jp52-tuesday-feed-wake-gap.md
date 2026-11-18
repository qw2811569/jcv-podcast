# JP-52 週二對帳單、缺件開工包與寫稿端喚醒盤點

release（本次發行分支）已有對帳單產生器、週二排程範本、週五缺件照送，以及雙向交接的一部分；仍缺週二限時送進 inbox（Drive 收件匣）、週三缺 research brief（研究交接清單）照送、統一嘗試紀錄及自動叫醒 app 的送達證明。本人現在不用操作；先依下方順序開窄票，正式機部署與 11/24（二）自然排程驗收另列，這份報告不代表功能已上線。

## 查核版本與界線

下文 SHA 是檔案或版本的指紋，raw 是未改動的原始內容，snapshot 是同次唯讀快照，timer 是定時啟動設定；producer 是產原件的程式，consumer 是讀原件的一端。partial 表示部分缺件，native 指平台原生結果，與本機假資料測試分開。

- 需求來源為本票轉述的 `TOOL-20261118-tuesday-card-feed` 第 2、3、4 項；本輪未到 Drive 讀授權單原檔。
- 固定查核 `origin/release/p3-drive-flow-v3` 的 `875085f5706b09c36610d9a4a990fa086b0f804b`，也是開工 HEAD。Assistant 本輪在沙箱外提供 `git ls-remote` 同 SHA 收據，因此未 fetch、未更新其他分支。
- physical cwd 是本票 `task-52-task`，host 為 `jcv-code-dev`；已讀 `CLAUDE.md`、`AGENTS.md`、兩層 INDEX 與現行 cowork 契約。共用頁 revision 139 與 brief 相同；本輪 `shared-context.py check` 因 `.shared-context.lock` 唯讀 exit 3，依 brief 沿用 Assistant 2026-11-17 PASS，未宣稱本輪重新驗過環境。
- `codebase-memory` 是儲存程式結構的索引；`jcv-podcast-release-v3` 索引停在 2026-10-30，root 也不是本票工作樹。coverage 查詢顯示本次十個主要檔案均 `excluded / freshness: missing`，三個相關目錄有 coverage gap。因此結論全部回到固定 SHA 的檔案、`git log` 與文字搜尋，不以索引空結果判定不存在，也未重建索引。
- 本票只新增此報告；暫存、離線測試與 proof 放 `.tmp/jp52`，不進 commit。未操作正式機、開發機 unit／timer／state／lock，未對當集原件執行 producer、寫 Drive／Notion、啟動製稿模型或修改持倉原件。
- 下文的 manifest 是正式部署包的檔案及雜湊清單。**列入且 SHA 相符只證明這版包內有該檔，不代表現役機器已安裝、排程已啟用或實際送達。** 本輪核得清單共 470 檔；以下列入項目的 pin 均與固定 release bytes 相符。

## 三件事的結果

| 要求 | 已有、可沿用 | 仍未滿足 |
| --- | --- | --- |
| 週二 18:30 前對帳單進 inbox | 獨立 JSON／CSV collector、驗證器、週二出卡入口、正式 timer 範本 | 現有入口禁止週二 18:30 前產製；feed 只收週三／週五，沒有週二投遞路徑；累計口徑須核對指定原始進場價；九檔當週原件未在本票驗到 |
| 週三／週五缺研究 brief 仍交可用原件 | 週五 collector 可缺 brief；到截止可送 partial；START-HERE 已列研究缺件 | 週三 collector 先拒絕缺 brief，builder 也要求至少一份 brief 綁定原件；缺 `inbox/feed-status.json` 的每次嘗試帳 |
| 叫醒 Claude app 並有送達回執 | 開發機收單有 ACK／ANS；另一方向已有 `WAKE_APP → 原 Claude fire_trigger → app-check` 文件契約 | 程式只寫 WAKE_APP 文字，未接自動呼叫與耐久送達對帳；沒有本票週二／開工包對應的 app 收件回執 |

## 2．週二對帳單

### 程式、測試、歷史與部署包

| 原件位置 | 已有行為 | 現有測試名／位置 | 最近相關 commit／PR | 正式 manifest |
| --- | --- | --- | --- | --- |
| `podcast/tools/run-weekly-scorecard.mjs:102–129,157–176,232–286` | 用當集週三 air_date 的前一天當截止，承接前週完整窗，collect→verify→render→verify，升格原件並寫交付收據 | `run-weekly-scorecard.test.mjs:75`「週二完整窗、7 份資料與真圖片驗收入口；重跑沿用相同 bytes」；`:195` brief 已有而 raw 缺件拒重收；`:203` 日期／owner 檢查 | `3ee86984`（10/09）補 font import 閉包；基底 `cf4cec03`（10/07） | 有，`:1661` |
| `podcast/tools/collect-weekly-scorecard.mjs:73–75,122–146,799–825,879–921,946–1045,1078–1132` | 讀追蹤池與揭露帳，抓行情、核官方原件，產資料、掃描及權息事件 | `collect-weekly-scorecard-prior.test.mjs:63` 前窗 partial 不得退舊；`lib/weekly-scorecard-dividend.test.mjs:30,53` 歷史事件正規化、只列實際官方來源；`verify-weekly-scorecard.test.mjs` 為資料及權息反查 suite | `cf4cec03`（10/07） | 有，`:581`；verifier 有，`:1781` |
| `podcast/tools/post-close-trigger.sh:151–162,624–699`；`deploy/systemd-user-formal/jcv-podcast-postclose.timer:7–8` | 週二 T-1 先獨立處理卡片，再處理盤前底；timer 是 18:30、20:30 | `post-close-trigger.test.mjs:1327,1342` 週二會呼叫 `run-weekly-scorecard --prepare`；runner 的 `:205` 明測 18:00 拒絕 | trigger 最近 `027bcdd2`（11/02）；正式 timer 最近 `fdca1534`（10/16） | 都有，`:1457`／`:41` |
| `podcast/tools/build-cowork-brief.mjs:438–449,1497–1507` | 週三 brief **讀取**已產的唯一 scorecard JSON，並不負責生產它 | `run-weekly-scorecard.test.mjs:195` 及 `post-close-trigger.test.mjs` 的獨立週二路徑 | `71739aad`、`027bcdd2`（11/02） | 有，`:289` |
| `podcast/tools/check-card-source-alignment.mjs:204–218,300–304` | 把既有 scorecard JSON 與 renderer 雜湊綁進圖卡來源收據，不抓行情、不送 inbox | `check-card-source-alignment.test.mjs:320` 非空來源母體 record／verify；`:274` 來源漂移拒絕 | `41d41f10`（10/11） | 有，`:353` |
| `podcast/tools/export-scorecard-source.mjs:45–78,98–127` | 打包**週五預測名單**、契約及 ZIP，schema 為 `podcast-scorecard-source/v1`，不是每週九檔報酬 exporter | `export-scorecard-source.test.mjs:41` frozen roster exact package；`:56` 缺 canonical roster 拒絕 | `19520419`、`bf7ab04e`（11/02） | 無 |

manifest 行號皆指 `deploy/vm-runtime-manifest.json`。歷史記錄取固定 release 的 `git log --no-merges -- <path>`；表內沒有 PR 編號的舊 commit 不猜對應 PR。

### 現在實際產什麼、依賴什麼

`run-weekly-scorecard` 不以週三 research brief 成立為前提；相反地，raw 不存在而 brief／staged 已存在時會拒絕新增，避免已消費原件被換掉（`:236–237,260–261`）。它仍依賴 active 的待製作週三集、上一個週三的完整 JSON、追蹤池、揭露帳及行情來源；上一個週三資料不齊也不能跳更舊一集。

輸出在 `podcast/ep<N>/weekly-scorecard-<週二日期>-data.json`／`-data.csv`，同批另有 cumulative／weekly scan、cumulative／weekly events 與 capital-events 共七份資料；另產 HTML／JPG、`weekly-scorecard-delivery.json` 及 `podcast/.tmp/weekly-scorecard/{latest,last-success,last-attempt}.json`。這些都是本地產出；`CARD_READY` 收據沒有 Drive 收件或 app 收到的意思。renderer 失敗可保留 staging raw，但目前成功升格仍綁圖卡流程，資料投遞不宜被圖卡阻擋。

| 授權單欄位 | release 的實際欄位與限制 |
| --- | --- |
| 九檔 | `universe.count/codes` 是從外部 workspace 的 `docs/podcast/tracking-universe.md` 動態解析，未寫死九檔（collector `:73,122–146,951–956`）；此檔不在本票 checkout，未讀外部 checkout／正式當週原件，所以尚未核實九個 code、起算價及資料完整性。不能拿舊集快照代本週名單 |
| 週報酬 | JSON `weekly` 含起訖收盤、報酬、交易天數、事件；CSV 有 `weekly_published_return_pct` 與 raw debug 欄 |
| 依原始進場價的累計 | 現值是「加入追蹤日後第一個交易日**開盤價**」到期末，做除權息還原（`:799–813,879,973`），JSON 為 `start_open_raw`／`cumulative`，CSV 為 `cumulative_published_return_pct`。尚未證明該開盤價就是授權單指定的原始進場價，不能稱為個人實際損益 |
| 持倉與下車 | `discipline_marker` 依 `holdings-disclosure-ledger.json` 的 effective_date 解析；下車仍留追蹤池、報酬照算。真正退出母體另在 JSON `exited_this_week`（`:625–663,971`），CSV 只有 active rows，沒有完整退出附表。揭露帳本身也有成交價／張數未提供的註記（`holdings-disclosure-ledger.json:155,180`），不可補造 |
| 除權息 | JSON 有兩個窗的 events、官方原文壓縮封存、SHA、掃描與交叉核對；CSV 有本週事件、現金、價值影響欄（`:737–788,862–877,1003–1041,1081–1112`） |
| 資料來源 | JSON 有全局 sources、逐股 source_trace／official_crosscheck、官方文件；CSV 有推薦來源及 official dataset:match，但不包含完整官方原文與逐股全部來源，須連同 JSON 交付 |

### 具體缺口

- 缺一條不等週三 brief、可直接把週二 JSON／CSV 交進 inbox 的完整路徑；現行 `drive-cycle.py:156–169` 只接受週三／週五。
- `run-weekly-scorecard.mjs:113–114` 禁止週二 18:30 前產製，加上 timer 18:30 才啟動，無法達成「18:30 前送達」；只提前 timer 仍會被程式拒絕。
- 缺指定九檔及原始起算價的當週權威原件核對，現有追蹤起算口徑不能直接改名成實際成交成本。
- 目前 CSV 不承載完整退出附表及來源細節，投遞契約須明定 JSON 為完整原件、CSV 為表格摘要，或另加附表，不默默丟掉欄位。
- 缺正式機自然產製、真 inbox 逐檔 bytes／SHA 核回及台北到達時間的同批收據，部署包有檔不能代證。

## 3．缺件開工包

| 原件位置 | 現況及測試 | 最近相關 commit／PR | 正式 manifest |
| --- | --- | --- | --- |
| `podcast/tools/lib/drive-session/formal-reader.py:82–110,177–189,236–260` | 週三 brief／required raw 缺件直接 `SOURCE_REQUIRED_MISSING`，尚未形成 snapshot；週五缺 brief 可形成 gaps 並繼續補收固定單元。`formal-reader.test.py:25` 明確要求週三缺 brief 停；`:32` 週五缺 brief 留 gap | `bdfa22bb`，PR [#137](https://github.com/qw2811569/jcv-podcast/pull/137)，11/14；前版 `0cecdce0` | 有，`:825` |
| `podcast/tools/prepare-drive-session.mjs:107–132,212–231,270–301` | 週三要 `boundCount > 0` 且 core ready 或到截止；無 brief 永遠是 0。週五有 material 即可在截止送 partial。START-HERE 已有「本次缺件（第一屏）」及研究未 ready 文字，卡料缺件另附後段 | 同 #137；缺件分流來自 `16f58f83`、`0cecdce0`（11/06） | 無 |
| `podcast/tools/wait-drive-session.py:11–33,87–130,166–201` | 五分鐘槽等待；週三 15:35→16:30、週五首批至 16:00、18:40 補批至 19:35；截止以最後完成 snapshot 建 partial，不再遠端讀。命令返回後存本機 `NN-0/1.log`，builder 有回傳時有 `NN-packet/readiness.json`，終態有 ready 或 stopped；STOP 另留不可變 marker | `0cecdce0`（11/06） | 無 |
| `podcast/tools/drive-cycle.py:705–734,1336–1378,1399–1423` | 先存 intent 再 prepare／upload；上傳透過開發機既有 Codex launcher，成功驗逐檔 raw、method 與最後唯一 packet；結果留 state、preparation log、upload receipt／events | 最近 `875085f5`，PR [#150](https://github.com/qw2811569/jcv-podcast/pull/150)；上傳核回 `bd8c468e`，PR [#132](https://github.com/qw2811569/jcv-podcast/pull/132)；STOP 續跑 `27018a35`，PR [#125](https://github.com/qw2811569/jcv-podcast/pull/125) | 無 |
| `deploy/install-drive-feed.py:8–24,63–67`；`deploy/systemd-user/jcv-podcast-drive-feed.timer:7–9` | 另建 immutable feed release，自己存 source-manifest／SHA256SUMS；timer 是週三 15:35、週五 15:35／18:40。這是開發機 feed 包，不能因不在正式 manifest 就說 repo 沒做 | installer 最近 #150；timer `16f58f83`（11/06） | 都無 |

相關既有測試還有：

- `drive-session.test.mjs:322`「brief required research inputs control research readiness; raw materials ship with gaps」、`:348` 空 brief 不冒 research ready、`:498` 週三 boundCount／core／deadline 限制。
- `wait-drive-session.test.py:120` 週五無研究送現有原件、`:132,138` 週三等到 16:30 停、`:163` 部分研究到 16:00 才送、`:174` transport error 不盲重試。
- `drive-cycle.test.py:319` 缺三份新 method 仍交包並列 gap、`:657` 同槽只做一次、`:795` 未知寫入不 fallback、`:827` 每份 raw 與 final note 都要核回；JP-2 的預算／claim／舊 STOP 保護不重置。

所以不是「一缺就全停」，也不是「兩天都能缺 brief 照送」：週五正常路徑已有；週三在 collector 和 builder 各擋一次，必須一起調整。資料日期、集數、來源 SHA 漂移仍須拒絕，不能把壞來源當成普通缺件放行。

固定 SHA 的 `git ls-tree` 找不到 `feed-status` 路徑，`git grep -n -I feed-status <SHA> -- podcast deploy scripts` 也無命中（exit 1）。現有本地嘗試收據不是零，但沒有同步到 `inbox/feed-status.json` 的統一帳；不能重寫成「完全沒紀錄」。

### 具體缺口

- 週三缺 brief 或 brief 綁定原件時，仍無法把其他合法原件送出，必須同修 collector、builder 與等待／截止契約。
- 缺從環境／收料／prepare／upload 每次嘗試到 inbox 的狀態投影，需保留原 attempt、錯誤、缺件、時間及未知寫入，不以最後成功洗掉歷史。
- 缺件第一屏已有研究欄位，但卡料及 method 缺件還可能附在後段，總表應收斂成同一份可讀清單並保留細節。
- 現有 uploader 限開發機且會啟模型，不能搬到正式機或假定符合本次「不花錢」；正式零新增費用傳輸尚有下節共用依賴。
- #137 的正式 reader 與開發 feed source 分開部署，仍須各端同版收據；`deploy/transcript-feed-20261114/RUNBOOK.md:62` 已明列只換正式 reader 不代表全鏈生效，本票不查 live。

## 4．寫稿端喚醒

### 先分清兩個方向

| 方向／位置 | 現有能力與回執 | 測試、歷史及部署包 |
| --- | --- | --- |
| Claude app → 開發機，`podcast/tools/dev-channel-poller.py:142–178,183–213,493–580,615–648` | 巡讀 requests 的 `TOOL/REQ`，排隊後單一 worker 執行既有 Codex launcher；ACK 是收件、ANS 是結果，核原 bytes，另有 local heartbeat、result 與有限復原。這不是叫醒 app，也不是開啟已關機 VM | `dev-channel-poller.test.py:329,336,363,388,147,175` 涵蓋閒置唯讀、單次派工、ACK 先驗、無 delivery 視為失敗、重試帳不能歸零、未知歷史不當零。PR [#122](https://github.com/qw2811569/jcv-podcast/pull/122)，merge `cfe23e6d`（11/14），最近 source `70a9c655`（11/13）。poller／`deploy/systemd-user/jcv-podcast-vm-wakeup.{service,timer}` **都不在正式 manifest**；timer 範本每兩分鐘 |
| 開發機 → Claude app，`podcast/tools/blocked-data-mirror.py:825–843` | verified batch 交完後在 coordination 追加一次 `WAKE_APP` 文字；沒有呼叫 app trigger，也沒有等待 app 收件回執 | `dev-channel-tools.test.py:343–361` 驗一批一條 WAKE、`:566` 驗文件中的既有喚醒 ID；這些只證明訊息及文件契約。mirror 最近 #150／`875085f5`，前版 #141／`0c2342d7`；mirror 不在正式 manifest |
| 原 Claude 對話 → app 排程，`deploy/blocked-data-mirror.md:59–65`；`podcast/method/delivery-contract.md:120` | 文件要求原 Claude 用既有 `fire_trigger` 叫醒，再由 app 回 `answers/ANS-YYYYMMDD-<短名>-app-check.md`；Drive `app-wakeup.md` 為入口原件，ID `1kgkO2pko_vUJCJJMOnQQPCC8PMJlHSrU`。repo 文件保存 trigger ID，但本票沒有讀 Drive 原檔或原生工具重驗，不能拿這個歷史 ID 直接施工 | `docs/runbooks/dev-channel-vm-wakeup.md:77` 也直說系統不能自行喚醒 app，由 Claude 接續。這三份文件都不在正式 manifest；未找到固定程式自動消費 WAKE_APP、呼叫 trigger、驗 app ACK 的完整實作 |

11/11 第一輪無模型 Drive 寫入負件與後續單次模型 writer 方案都還在 `docs/runbooks/dev-channel-vm-wakeup.md:7–23`；11/13 的掃描與兩次受限復原規則在 `:59–69`，不能拿較舊「不重試」段落覆蓋後來規則。這些是 repo 留存的歷史原件／契約，本票沒有重跑真喚醒，也未讀現役 heartbeat 或 jobs。

### 具體缺口

- 缺從本批週二／開工包「已投遞並核回」到既有 app trigger 的自動交接，現行 WAKE_APP 文字本身不會喚醒 app。
- 缺以同一批次 ID／原件 SHA 關聯的「已請求、trigger 接受、app 已讀、處理結果」回執；VM ACK／ANS 和 Drive upload DONE 都不能代 app 收到。
- 缺已存在、可由指定 owner 使用且不新增費用／密鑰／權限的喚醒入口當次能力證明；若只能靠額外模型或新認證，須維持 blocked，不能套用 vm-wakeup 的每單模型 writer 當成符合禁令。
- 缺 app 尚未收到、重複 trigger、未知結果及斷線恢復的耐久對帳，沿原批次處理，不能重置 attempt 或因未見回執就無界重送。

## 共用依賴不能略過

release 內 [JP-44 報告](jp44-drive-upload-path.md) 第 3–5、13–21、89–105 行（PR [#146](https://github.com/qw2811569/jcv-podcast/pull/146)，`25af7c43`，11/17）已記錄：開發 feed 的成功上傳由 agent 工具流程處理檔案轉換；正式機直接 RPC 仍缺已驗可用的無模型轉換入口，當時正式憑證及權限也未證明。RPC 是程式對工具發出的呼叫訊息。它交的是調查，沒有修產品 uploader。

這份依賴只能推出「不能直接重用現有開發 uploader 當正式無模型路徑」，不能推出所有零新增費用路線都不存在。本票沒重新驗正式認證，也不提出新增 key、改 scope／分享權限或用額外模型的替代方案；後續先由傳輸 owner 找出現有已授權入口及真正例。找不到就一次列明阻點，保留 11/24 驗收未滿足，不能把人工上傳算成正式排程完成。

## 建議依序拆票

以下是下一批票的建議，沒有開票或授權施工；U-ID 只用於本報告對照。每票由單一 owner 處理，不重做已存在的 CSV、週五 partial 或 vm 收單器。

### U1　先把週二資料契約與時間窗補齊

目標：沿既有 collector／verifier 產可投遞的九檔 JSON／CSV，資料投遞不等 brief 或圖卡，並允許收盤後、18:30 截止前完成。

- 檔案邊界：`podcast/tools/run-weekly-scorecard.mjs`、必要的 `collect-weekly-scorecard.mjs`／`verify-weekly-scorecard.mjs` 與對應 tests；若需獨立入口，建議新增 `podcast/tools/prepare-tuesday-scorecard.mjs` 及同名 `.test.mjs`，只包既有資料產線，不讓舊 CARD_READY 改代表 Drive 完成。
- 前提及本人依賴：先只讀核指定九檔與原始起算價原件；若原始進場價就是既定追蹤基準，保留並明記來源，若原件不足才一次列出缺哪幾檔／哪個價，不修改持倉帳或補造交易，也不先要求本人重講既有裁示。
- 正驗收：給 11/24（二）當日與前週完整窗，九個 code 逐項核週報酬、起算價／來源、累計、持倉／下車、權息與官方來源，JSON／CSV 同窗，brief 缺件及 renderer 失敗仍可交有效資料。
- 負驗收：九檔或權威起算資料不足、前窗不連續、行情缺件及來源漂移如實拒絕／列缺，不退舊窗、不覆寫已交 bytes。
- 部署：本票先本機驗，不啟 timer；正式切換交 U3。失敗保留原 CARD_READY／staging 與原件，不撤舊資料。

### U2　接通正式零新增費用投遞及嘗試帳

目標：用已授權且已實證的無模型入口把 U1 JSON／CSV 送至既有 inbox，並讓每次嘗試進 `feed-status.json`。

- 檔案邊界：傳輸 owner 先沿 `podcast/tools/lib/drive-native-adapter.py`、`lib/drive-session/readonly-apps-client.py` 與既有 uploader 呼叫點確認可用介面；可用才新增 `podcast/tools/lib/feed-delivery.py`、`lib/feed-status.py`、`deliver-tuesday-scorecard.py` 及對應離線 `.test.py`，消費 U1 產物。這些是建議的新檔名，狀態 schema 在該票 brief 固定；不得直接改 transcript 流程或搬 `drive-cycle` host guard。
- 前提及本人依賴：現成認證、目標資料夾與同 ID 更新能力要有 owner 當次收據；缺入口就停該段列明依賴，新增密鑰、付費或權限變更都不在本授權內，不能先做再補問。
- 正驗收：保存投遞 intent 與 attempt，create 後逐檔讀回 ID／parent／MIME／bytes／SHA；相同資料不重建，合法狀態更新同一檔；`feed-status` 保留每次時間、缺件、失敗及回執關聯。
- 負驗收：timeout／未知寫入先核原 ID，不盲重送；重開程序及狀態投影失敗也不丟原 attempt、不歸零額度；Drive 故障先耐久落本機，恢復後補投原嘗試歷史，故障期間明示 inbox 狀態可能落後。
- 部署：先隔離驗收及已授權的傳輸正例，正式排程接 U3；不把 fake transport PASS 當真 Drive 可用。

### U3　週二正式切換與 11/24 自然驗收

目標：在 11/24（二）18:30 前，由正式排程產製並送達九檔原件，留下同批到達證據。

- 檔案邊界：建議新增 `deploy/systemd-user-formal/jcv-podcast-tuesday-feed.{service,timer}`，以已核 U1／U2 路徑渲染，更新 `deploy/vm-runtime-manifest.json` 及 `docs/runbooks/podcast-tuesday-feed.md`；若沿原 postclose timer，該票須改 `jcv-podcast-postclose.timer` 並證明不多跑其他 lane，不能兩套同時啟用。避免重開既有錄前／Notion writer。
- 正驗收：部署 owner 另票核正式 host、現裝 SHA、可用認證、相關 timer／來源；11/23（一）前完成有界 rehearsal；11/24 用自然 trigger 的開始／結束、資料期末、inbox 真 raw 讀回與台北送達時間核「18:30 前」，不能用 18:30 才開始或手動補送代過關。
- 負驗收及回退：資料／傳輸失敗留 feed-status；回退本次 timer／程式來源，保留已交檔、原 state／locks／attempt。未達時限照實 failed，不用週三 brief 補成週二成功。
- 本人依賴：需要正式部署票的明確執行範圍及原驗收門；本盤點票不含部署。若 U2 找不到合法入口，11/24 完整驗收仍 blocked，不能承諾按期完成。

### U4　補週三缺件照送並共用嘗試帳

目標：讓週三也能交合法現有原件，週五沿既有分流，兩天的嘗試均接 U2 狀態模組。

- 檔案邊界：`lib/drive-session/formal-reader.py`、`prepare-drive-session.mjs`、`wait-drive-session.py`、`drive-cycle.py` 及對應 tests；`deploy/install-drive-feed.py` 與正式 manifest 隨依賴各自更新，不把開發 uploader 誤裝正式機。
- 正驗收：週三／週五各跑缺 brief、有 brief 但缺部分 raw、卡料／method 缺件；有可用原件就依該票明定的交料時間送出，START-HERE 第一屏逐一列缺且 `research_ready=false`，feed-status 能回查每次 attempt。
- 負驗收：完全無可用原件、集號／日期歧義、SHA 漂移仍拒絕；維持唯一 packet 最後發布、週五第二批不覆寫首批、舊 STOP／claim／剩餘次數保護。
- 本人依賴及部署：週三是否保留原 16:30 截止窗，可由 Assistant 依本授權和既有節目時程定明，別讓作者自行猜；只有要改明示硬限制才問本人。正式 reader 與開發 feed release 的切換各由 owner 另票驗，回退來源而不刪狀態。

### U5　把既有 app 喚醒交接接成可核回的送達

目標：讓既有原 Claude 喚醒入口消費已投遞批次，app 回同批已讀回執，再接既有處理結果。

- 檔案邊界：`podcast/tools/blocked-data-mirror.py` 的 WAKE_APP 交接、feed 完成交接點，建議新增 `podcast/tools/lib/app-wakeup-request.py` 及對應 `.test.py` 保存 request／receipt，更新 `deploy/blocked-data-mirror.md`／`docs/runbooks/dev-channel-vm-wakeup.md`；app method／接收端由原 Claude writer owner 在自己的票維護，本票作者不跨 owner 改它。
- 前提及本人依賴：原 Claude owner 先讀回 Drive `app-wakeup.md`、現役 trigger 與已授權呼叫能力，沿唯一既有對話；有合法、零新增費用入口才實作，缺 capability 一次列明，不新開模型或用 VM ACK 冒 app 回執。
- 正驗收：自然交料的同一 batch／原件 SHA 能串起投遞 DONE、喚醒請求、真 trigger 回應、app 已讀及 app-check；本人不手動貼訊息也能開始，持續同時只有一個製稿工作，手機通知若需驗則另列 native 結果。
- 負驗收及回退：重複請求不多開製稿；trigger 結果未知先對帳，app 沒回要明示未確認而不標完成；回退喚醒 consumer，保留 requests／receipts／attempt，資料投遞繼續獨立記帳。
- 部署：只有確定的呼叫 owner 及入口才安排部署；不能把「coordination 多一行」或文件中的 ID 當作已接通。

## 本輪檢查與尚未證明

本輪只跑隔離假資料測試及唯讀查核，不跑會寫正式／集目錄的完整 `npm test`，不取行情、不測真 Drive／Notion。來源查核全文、初次測試 log 及後續工具輸出摘錄保存在 `.tmp/jp52`，由 Herdr proof 隨票交付。

| 本輪實跑命令（皆設本票 TMPDIR） | 結果及證明範圍 |
| --- | --- |
| `python3 -B .tmp/jp52/audit.py` | exit 0，逐一比固定 release bytes／manifest pin／最近 commit；17 個主要程式與排程位置相符，feed-status 路徑與程式搜尋無命中 |
| `node --test --test-concurrency=1 podcast/tools/run-weekly-scorecard.test.mjs podcast/tools/export-scorecard-source.test.mjs podcast/tools/lib/weekly-scorecard-dividend.test.mjs` | exit 1，export／dividend 兩個檔案通過，scorecard 檔失敗；不稱整組通過 |
| `node --test --test-isolation=none --test-reporter=tap podcast/tools/run-weekly-scorecard.test.mjs` | 為定位前項而執行；13 通過，跨程序鎖測試 cancelled，`test timed out after 6000ms`，exit 1，未證明跨程序鎖測試通過 |
| `node --test --test-concurrency=1 podcast/tools/drive-session.test.mjs`，再用 `--test-isolation=none --test-reporter=tap` 定位 | 都 exit 1；診斷模式 53 通過、3 失敗，包含 `CARD_PLAN_ERROR: spawnSync git EPERM` 及卡料缺 binding 的衍生斷言；保留沙箱拒絕，不宣稱產品回歸或通過 |
| `python3 -B podcast/tools/wait-drive-session.test.py` | exit 0，21 tests；證明 fixture 下的窗口／缺件行為 |
| `python3 -B podcast/tools/lib/drive-session/formal-reader.test.py` | exit 0，9 tests；包含週三缺 brief 拒絕及週五缺件留 gap，未連正式機 |
| `python3 -B podcast/tools/dev-channel-poller.test.py` | exit 0，54 tests；Drive／runner 為測試替身，不代表 app 喚醒成功 |

沙箱外重跑已依規定提權提交，超過五分鐘未返回時已設 status「需 Assistant 代跑」，完整命令為在本票 cwd 執行 `python3 -B .tmp/jp52/checks.py`；這項未回來的結果不算 PASS。以上負件不以刪測試、延長 timeout、清 lock 或修改產品程式處理。獨立 review 及最後報告差異檢查另由 Herdr 隨 commit 記錄。

尚未證明：

- 現役正式機的程式／部署包、timer 啟用狀態及自然執行結果。
- 指定當週九檔、原始進場價、11/24 收盤資料及完整數字正確性。
- 正式機可用的零新增費用 Drive 寫入入口，以及週二原件／feed-status 真寫入與核回。
- 原 Claude app 喚醒入口的當次能力、無人手介入送達、app 收件／製稿及手機通知。
- 11/24（二）18:30 前自然投遞的首次正式驗收。

短續做紀錄：以固定 release 原件確認可沿用與缺口，下一步先開 U1／U2；兩者成立後由部署 owner 接 U3，U4／U5 另依上述界線接續。歷史失敗、額度與舊交付看板均未改寫；未開新實作票、未修產品程式。

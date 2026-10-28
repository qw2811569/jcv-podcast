# EP59 三線收尾：錄前延遲、週三固定單元、冷資料、EP57/58 逐字稿（主審整合，2026-09-30）

- 主審／整合：Claude Code（claude-opus-5-5，啟動參數 `--effort max`；實際 effort 見 §8，尚未由回執證實）。
- 範圍：只改本線 tools／tests／incident／審查收據與流程契約中對應段落；未 commit、未 push。
- EP59 邊界：沒有寫 Notion、沒有跑 EP59 錄前 runner、沒有動已錄口播稿、音檔、raw／witness、卡、凍結 source；`ep59/cowork/recording-completed.json` 只讀驗證、未重建。EP59 相關 128 個檔案在工作前後逐檔 SHA256 相同（§5.4）。
- Codex 只做盲點驗收，本輪沒有派工；以下是單一模型成果，尚未經跨模型互審，不宣稱 10/10。

> **P0 更正（2026-09-30 晚，Codex 與 root 發現）：** 本檔原稿把「Claude 初讀 ACCEPT 就先交 Notion 可錄頁」寫成「EP60 起」啟用，流程契約還寫成「本人裁示」，兩者都不成立。本人尚未裁示單審／雙審可錄門檻；而且這條分支跳過同版完整錄前 machine gate（持倉、日期、來源、固定單元等），不論門檻怎麼定都不能照現況上線。已改成未授權實驗、production 預設關閉（§3.1、§11）。根因也改寫成多個主因（§1、§2.3），不是只有互審後置。測試全綠不消除這個政策錯誤。

## 1. 結論

1. **慢有多個主因，不只互審後置。** EP59 實測時序（§2）：上游原料晚——研究 brief 被 W04 重算擋到 18:12:08 才建立，作者排程從 16:30 空等約 1 小時 40 分；作者研究／寫稿耗時——18:12 開工到 18:52:51 自審稿約 40 分（研究約 13 分、寫稿約 7 分，中間 guard 空檔約 20 分）；互審串行且會失敗——Claude 初讀退稿後人工修 33 分，之後 Codex 一次失敗、一次逾時，四輪沒有一輪交出正式可錄版。EP55–59 五集，正式交付只有 EP56 走到 DELIVERED，時間是播出日 2026-09-18 23:53（是否晚於當晚錄音未另查證）；其餘四集停在 REPAIR_REQUIRED／WRITING_REVIEW_REQUIRED／REVIEWING，EP55–58 各自的延遲原因本輪沒有逐集拆解。主持人一直是拿暫存稿錄音——這是我們交付時序的責任，不是主持人拿錯頁。
2. **上游那一段的細節。** 週二（T−1）盤前底兩次抓 TPEx 斷線沒補成；週三 16:32 研究 brief 被 W04 重算擋下，而這份重算原定週二盤後完成，實際在週三 18:07 才採用；三次自動補跑又因為程式只認 preclose 而空轉。研究 brief 18:12 才到，作者排程 16:30–18:10 每十分鐘都在等原料。
3. **這輪實作了四件事：** (a) 「單審先交可錄頁」（Claude 初讀 ACCEPT 就上 Notion 並通知，Codex 與完整 recording-ready 排在後面）——**已降為未授權實驗、production 預設關閉**，EP60 不會走（§3.1、§11）；(b) 週三族群榜正文 gate：段落標題不再算內容，毫秒級，寫稿驗收與錄前 gate 共用同一支，錄音頁用同一個判準把起點變成標題；(c) 退稿迴圈自動化：同一窗內補一次修訂、Claude 只重審差異；(d) 上游補跑路徑的 late-start bug 修正。另完成 F1–F6 與 `--check` 唯讀覆蓋。
4. **沒有真實錄音驗證。** EP60（10/02 週五）照原雙審＋同版完整 recording-ready 交付，單審先交不會實跑；EP61（10/07）才是族群榜正文 gate 的第一個週三現場 witness。未經 EP61 實錄前，不宣稱防漏已被真實錄音驗證。

## 2. 主路徑為什麼慢（實測時序，台北時間）

### 2.1 上游：原料與研究 brief

| 時間 | 事件 | 證據 |
|---|---|---|
| 9/29(二) 18:30、20:30 | T−1 盤前底收集兩次都失敗：TPEx dailyQuotes `terminated`／ECONNRESET，VM 代取也失敗；之後沒有第三次 | `.tmp/post-close/2026-09-29.log` 第 333–369、561–562 行 |
| 9/30(三) 15:01、16:00 | 缺 `editorial-intake.preclose.json`，週三首次交付停下 | `2026-09-30.log` 第 16、32 行 |
| 16:25–16:30 | 人工 late-start 候選底通過；族群榜第一次收集 exit 2（窗與 market-pack 不一致），16:29 重跑通過；16:30:10 原料就緒 | 同檔第 48、93、181 行 |
| 16:32:12 | `COWORK_BRIEF_BLOCKED industry_q4_opportunities W04 尚待 2026-09-29(Tue) 收盤重算與複審` | 同檔第 198 行；`data/q4-2026-opportunities.json` 的 `recheck.due = 2026-09-29(Tue)` |
| 17:00、17:30、18:00 | 三次自動補跑都停在 `editorial-intake-preclose-check`（ENOENT）：程式首次交付已改用 late-start，但補跑路徑仍硬驗 preclose | 同檔第 216–258 行 |
| 18:04–18:07 | W04 重算結果 18:05:48 產出、Claude 反方 PASS 18:04:45、18:07:29 採用 | `review/w04-2026-09-30-recheck.json`、q4 檔 mtime |
| 18:12:08 | 研究 brief 建立（人工，非排程） | `ep59/cowork/brief.research.json` mtime |
| 16:30–18:10 | 作者排程 11 次 `WAITING_SOURCE` | `~/Library/Logs/jiucai-podcast/author.out.log` 第 3394–3404 行 |

W04 重算原定週二盤後完成，但週二沒有任何檢查提醒它未完成，直到週三 brief 被擋才開工。這是上游研究沒有在 T−1 做完，程式只能把問題攔在錄音日。

### 2.2 作者：研究與寫稿

| 時段 | 事件 | 耗時／用量 |
|---|---|---|
| 18:12:44–18:25:40 | 研究模型（16:30 窗，attempt 1） | 775,939 ms；prompt 含快取 18,541,800 tokens；US$8.45 |
| 18:25:41 | 16:30 窗寫稿呼叫：log 0 bytes、用量 UNAVAILABLE | 失敗原因無法從現存收據判定（attempt 1 state 已被 attempt 2 覆寫） |
| 18:25:41–18:46:01 | writer guard 先後被持有到 18:36:51、18:46:00；18:40 tick 回 `GUARD_BUSY` | 約 20 分鐘空檔 |
| 18:46:01–18:52:51 | 寫稿模型（18:30 窗，attempt 2）→ `SELF_REVIEWED_DRAFT` | 406,360 ms；12,898,160 tokens；US$5.61 |

更正：交辦文字說「首輪 18:46 開始、18:52:51 結束研究」，收據顯示 18:46–18:52:51 是**寫稿**呼叫；775,939 ms 的研究呼叫在 18:12–18:25。

### 2.3 互審：四輪都沒交出可錄版

| 輪 | Claude 第二讀 | Codex | 結果 |
|---|---|---|---|
| R1（attempt 1） | 18:52:52–18:55:55，182.6 s，1,780,147 tokens，US$1.62 | 未跑 | Claude 初讀退稿（3 項：驗證句事實錯、緯創持倉未揭露、現金優先與本人權證衝突） |
| — | 18:55–19:28 | — | **人工修稿 33 分鐘**：18:30 是當天最後一窗，作者 job 回 `WINDOW_ATTEMPT_USED`，不會自動修 |
| R2（attempt 2） | 19:28:16–19:31:36，200.4 s，2,959,680 tokens | 19:31:36–19:36:26，289 s，exit 1 | 互審執行失敗，額度用完 |
| — | 19:40:27 | — | 人工 staged 同步 Notion（投影 `8fb276b4…`），主持人拿這頁 |
| R3（`--repair` 重開） | 19:48:31–19:51:59，207.8 s，2,593,479 tokens | 19:51:59–19:59:59，480 s 逾時（exit 124） | 失敗 |
| — | 20 時許 | — | 本人錄音；20:02:44 標題、20:05:47 稿再改，頁面比最終稿早約 25 分鐘 |
| R4（attempt 2） | 20:11:48–20:15:14，206.7 s，2,688,041 tokens | 20:15:15 起，子程序已消失，`latest.json` 停在 `REVIEWING` | 無結果 |

根因（多個主因並列；原稿標「按影響排序」並把互審後置排第一，影響大小沒有量化，已撤回排序）：

1. **上游原料晚**：T−1 研究任務（W04 重算）未完成、T−1 網路失敗無第三次、補跑路徑 bug；研究 brief 18:12:08 才建立，作者排程 16:30–18:10 空等（§2.1）。
2. **作者研究／寫稿耗時**：研究約 13 分、寫稿約 7 分，中間 writer guard 空檔約 20 分；16:30 窗寫稿呼叫 0-byte，原因無法判定（§2.2）。
3. **互審串行且會失敗**：Claude（約 3 分）→ Codex（5–8 分，且兩次失敗）→ Claude 最後互讀（約 3 分）→ 採用 → recording-ready → Notion。任何一步失敗，主持人就沒有正式可錄頁。
4. **退稿後的修訂靠人工**：作者 job 只在 16:30／18:30 兩窗叫模型，同窗用過就停；18:30 之後被退，只能等人。
5. **每輪都全稿重讀**：Claude 初讀退稿後的下一輪一律全稿（因為 Codex 還沒讀過），每次 Claude 讀取 1.8–3.0M tokens（多數是快取讀），約 3–3.5 分鐘。

## 3. 這輪實作的修法

### 3.1 單審先交可錄頁（未授權實驗，production 預設關閉）— `tools/run-podcast-delivery-job.mjs`

**狀態（2026-09-30 P0 封存，見 §11）：** 本節原稿寫「EP60 起」，流程契約還寫「本人裁示」，兩者都不成立。本人尚未裁示單審／雙審可錄門檻；這條分支本身只跑週三固定單元檢查，跳過同版完整錄前 machine gate（`check-recording-ready`：持倉、日期、來源等），不論門檻怎麼定都不能照現況上線。以下描述的是實驗分支本身的行為，只在測試明確 opt-in 時發生。

- Claude 第二讀的初讀 JSON 改為「錄音關鍵事實讀」：ACCEPT 代表數字與出處、本人持倉揭露與交易原句、固定單元、會誤導聽眾的結論都核過，可以錄（prompt 明寫，任何需改稿或問本人的問題都要 REJECT，不能留給 Codex）。
- ACCEPT 後立刻：用當輪快照稿重跑固定單元 gate → 投影 → 同步 Notion 錄音頁（回執沿用 `ep<N>/cowork/staged-notion-sync.json`）→ 讀回成功即用既有通知入口發「韭菜之聲｜EP<N> 可錄稿已交」，內含網址與投影前 12 碼。
- Codex 跨模型反證與最後互讀接著跑，只決定 canonical 採用、原 recording-ready 與「唯一錄音版」見證；同版正式採用沿用同一頁、零寫入。Notion 失敗只記在 `state.recordable`，不打斷互審。
- 互審之後若出現新版：頁面保留、不自動覆寫；可錄層與正式採用層都發 **Code（交付時序）** 分叉訊號，列新舊投影前綴、差幾段、第一處差異（F2）。沒有「勿錄」字樣，也不加主持人限制。
- 實驗分支內，互審卡關（Codex 失敗、額度用完、Codex 退件）時通知第一句是「可錄稿已交 Notion（網址，投影），錄音不受互審影響」；production 預設不會出現這句（`recordableLead` 同樣綁實驗旗標）。
- 流程契約：`cowork-workflow.md`〈2026-09-30 單審先交可錄頁：未授權實驗，預設關閉〉與〈可見與可錄分開〉已改成預設關閉的寫法。

以下估算只在本人日後選單審、且同版完整 gate 接進實驗分支之後才適用（**估計，非量測**；未計完整 recording-ready 的耗時）：18:52:51 自審稿 → 18:55:55 Claude 退稿 → 19:00 作者同窗修訂（約 7 分）→ 約 19:10 Claude 差異重讀 ACCEPT → 可錄頁。比 19:40 人工 staged 頁早約 30 分鐘，而且不依賴 Codex 成敗。上游若照原定在週二做完 W04，brief 可提前到約 16:30–16:40，可錄頁可落在 17:30 前後。

### 3.2 週三族群榜正文 gate（EP60 起）— 新檔 `tools/lib/wednesday-sector-board.mjs`

- 只看段落標題**以下**的口播正文（用 Notion 投影同一份 `publicStyleText`，所以 gate 看到的就是錄音頁看到的）。
- 第一段正文要有族群榜起點：獨立短句（如「接著是本週族群榜。」）或下一層標題；起點判準 `isSectorBoardCue` 與錄音頁投影共用，gate 通過的起點在 EP60+ 錄音頁一定是 heading。
- 起點以下正文要點到當期正式榜（`ep<N>/sector-board.json` 的 `board.strong_row_ids`／`weak_row_ids`）強勢、弱勢代表各至少一檔，並有至少兩個當期數據；證據不足可明說「這週沒有主軸」免數據門檻，但依 LOCK 仍須保留個股強弱。第二段正文要講到「每週對帳單」（同一個漏洞類別）。
- 接線：`check-cowork-staged.mjs` 寫稿驗收（作者寫稿當下就被擋）、`check-recording-ready.mjs`（EP60+ 改用同一支；EP51–59 保留原判準不追溯）、實驗分支可錄先交前再驗一次。作者寫稿 prompt 已補 EP60 起的寫法。
- 速度：EP59 真稿節錄 0.74 ms；測試上限 50 ms。
- 不讀圖卡、不把圖卡變成錄音 blocker；缺 `sector-board.json` 則 fail closed（它本來就是錄音 lane 的 canonical 原料）。

### 3.3 差異重審與有限重試

- `planReviewScope`：Claude 初讀退稿後的修訂版，`mode` 仍是 `full`（Codex 還沒讀過，全稿），另加 `claude_mode: 'diff'`，Claude 只重審差異；差異檔 SHA 納入錄前證據驗證（改動就失效）。
- `run-podcast-author-job.mjs`：當版被交付 lane 具體退稿時（沿用 `pendingCodeRejection` 四條件，舊版退稿不觸發），同一窗內允許一次修訂呼叫；第二筆退稿才回 `WINDOW_ATTEMPT_USED` 交 Code。修訂完成後既有 author trigger 立即叫交付。
- 付費互審仍是每集兩輪、執行失敗同版重試的原規則。Codex 失敗時主持人仍沒有正式可錄頁——單審先交已預設關閉（§3.1），這點本輪沒有改善。

### 3.4 需要本人決策時提早問／已凍結證據索引

- 提早問：沿用既有 `owner_question`（退件 JSON 一句短問，通知放在下一步前面）。本輪沒有新增機制，production 順序也沒變：Claude 初讀本來就排在 Codex 前，第一輪初讀退稿帶 `owner_question` 時，問題約在自審稿後 3 分鐘內送出、不等 Codex（這個早退在本輪之前就存在）。
- 已凍結證據索引：沿用每輪 `snapshot/` 三份快照與 `review-context.json`，族群榜 gate 只讀已凍結的 `sector-board.json`。**本輪沒有做「每個數字對應研究包出處」的新索引**（口播用中文數字，與研究包阿拉伯數字機械對應不可靠），列為未做。

### 3.5 上游 readiness — `tools/post-close-trigger.sh`

- 補跑路徑改用與週三首次交付相同的 provenance 分支：已改用 late-start 的週三，補跑只驗 late-start；late-start 與 preclose／postclose 並存就停。修正前 EP59 的 17:00／17:30／18:00 三格全部空轉。
- 限制：EP59 的 W04 在 18:07 才採用，而週三最後補跑格是 18:00，所以**單靠這個修正救不回 EP59**；它保證上游阻擋在補跑格之前解除時，排程能自己接手建 brief。

### 3.6 監控盲點：`--check` 唯讀覆蓋

- `run-podcast-delivery-job.mjs --check`：`recording-completed.json` 或 `recording-binding.json` 存在時，回 `RECORDED_PROTECTED`，原 `latest.json` 狀態放 `history_status`，不改寫任何檔。當日由 `run-cowork-handoff` 唯讀重驗；非播出當日只確認停止檔存在並註明。
- 排程下一 tick：停止檔存在時在 `inspect` 回 `RECORDED_PROTECTED` 後直接返回，不取 guard、不叫模型、不連 Notion，也不發通知（錄完保護不是卡關）。
- 真實 EP59 唯讀驗證：`run-cowork-handoff --episode ep59 --phase writing --mode status` → `RECORDED_PROTECTED`；`run-podcast-delivery-job.mjs --check` → `status: RECORDED_PROTECTED`、`history_status: REVIEWING`、`marker_check: run-cowork-handoff 當日唯讀驗證`，exit 0。

### 3.7 首輪審查 F1–F6 的處置

| 項 | 處置 | 證據 |
|---|---|---|
| F1 型別比對沒牙齒 | 測試改成真實 Notion「轉成文字」形狀（payload 搬到 `paragraph` 鍵、文字不變），並補反向「段落轉標題」；兩者都斷言 `OWNER_EDIT` 且寫入 0 次 | mutant N1（拿掉型別比對）被兩支測試殺掉 |
| F2 舊頁分叉無訊號 | 正式採用層與可錄層都發分叉訊號，責任標 **Code（交付時序）**，列新舊投影；不寫 Notion、不加主持人限制 | F4b 測試斷言文字不含「勿用／勿錄／本人（」 |
| F3 數值沒綁 | 從 staged 原檔獨立重算投影、稿、標題 SHA；讀回 SHA 由 mock 真實 blocks 重算；通知前綴與網址只准來自 `recording_version`（刻意把舊 notion 網址換掉也要發當版）；EP60 斷言 `layout_version === 2` | mutants D1、D2、D5、P1、P2 全殺 |
| F4 staged 回收區塊零覆蓋 | 補同版沿用（0 新頁、0 寫入、網址等於 staged 頁）與不同版 fail closed（0 寫入＋F2 訊號）兩支 | mutant D3 殺掉 5 支測試 |
| F5 型別讀回 SHA 無證據 | 抽出 `readbackDigest`，補「只差型別、指紋必不同」；並記錄 EP59 以前 v1 只看文字、不回頭重解讀舊頁 | mutants N2、N3 殺 |
| F6 通知後備路徑 | EP60 起 DELIVERED 缺 `recording_version` → `DELIVERED_WITHOUT_RECORDING_VERSION`（blocked，Code），不發「完成」；EP58 舊收據照舊 | mutant F6 殺 |

## 4. 工作樹既有 `check-recording-ready.mjs` 改動的審查

這些改動在本輪之前就在工作樹（不是我寫的），我逐項判斷是否新增不必要的錄前 blocker：

- 刪除第一段 900 字上限：符合 2026-09-11 本人裁定「第一段無三分鐘／900 字硬上限」，減少 blocker。**保留。**
- 新增週三固定單元 includes 檢查：方向對，但有「標題算內容」漏洞（EP59 事故主因之一）。EP60 起改接 §3.2 正文 gate；EP51–59 保留原判準不追溯。
- 新增週三 `prepare-industry-map-week.mjs --check`：與 podcast skill 既有規定（週三錄音出口自動跑產業地圖 check）一致，非新增規則。
- 新增「EP59+ 缺當版 Code 交付與口吻候選雙簽不得冒充可錄」：它讓正式 recording-ready 依賴 Codex 互審完成。**production 預設下它仍是錄音 blocker**：單審先交已降為未授權實驗、預設關閉（§3.1），同版完整 `check-recording-ready` PASS 才可標可錄。原稿「新流程可錄頁不經過 recording-ready、能不能錄以『可錄稿已交』通知為準」已撤回。
- `research-claude.md` 1800 字上限只對 exact 採用的審查原文豁免：合理，未改。

結論：production 預設的錄音路徑仍是 寫稿驗收 → Claude 第二讀 → Codex 跨模型反證 → Claude 最後互讀 → 採用 → 同版完整 recording-ready → Notion，Codex 仍在錄音路徑上；圖卡與錄後不在路徑上。本輪新增的錄音路徑 blocker 是使用者要求的族群榜正文 gate（毫秒級）。

## 5. 測試與驗證（在 self-media 根目錄或 podcast 目錄執行；實際輸出）

1. `node --test podcast/tools/wednesday-sector-board.test.mjs` → 8/8 pass（含「只有 H2 標題、正文無榜必紅」與「EP59 真稿節錄可過」，節錄為 staged 稿第 3–44 行逐字，SHA256 `575bc8c9…`）。
2. `node --test podcast/tools/notion-recording-delivery.test.mjs` → 13/13（原 11 + 2）。
3. `node --test podcast/tools/run-podcast-delivery-job.test.mjs` → 62/62（原 52 + 10）；`run-podcast-author-job.test.mjs` → 76/76（原 75 + 1）；`post-close-trigger.test.mjs` → 91/91（+2）；`check-recording-ready.test.mjs` 56/56、`check-cowork-staged.test.mjs` 7/7、`check-post-close-scheduler.test.mjs` 7/7。
4. `npm run -s test:podcast-runtime`（已把兩支新測試接進清單）→ **1087/1087 pass，exit 0**。修改流程契約後，讀取契約的 4 個套件再跑一次 391/391。
5. Mutation（`/tmp/ep59-mut` 副本，每支先確認錨點只命中 1 次、檔案確實改變、跑完還原並比 SHA）：**32/32 被預期測試殺掉**，基準線先全綠（gate 8/8、notion 13/13、delivery 62/62、author 篩選 4/4、trigger 篩選 5/5）。副本內作者測試另有 2 支因 repo 外檔案（`scripts/launch-claude.sh`、根目錄 workflow）找不到而紅，與本輪無關，故以名稱篩選；正式樹 76/76 全綠。逐支結果：`review/ep59-opus-max-three-line-closure-2026-09-30.mutation.json`（SHA256 `5b4f6408…`）。
6. EP59 保護：`ep59/`、`data/delivery-jobs/ep59/`、`data/author-jobs/ep59/` 共 128 檔（排除 `.session-lock*`）工作前後逐檔 SHA256 相同；staged 稿 `c2d6ac2e…`、staged 標題 `e63ab2b3…`、staged Notion 回執 `082c8e12…`、補錄稿 `85beac27…`、錄完聲明 `5b00e774…` 均未變。

## 6. 三線狀態

### 線一：EP59 錄前延遲與固定單元漏講

- **已驗**：§3 程式與測試、32 支 mutation、真實 EP59 唯讀 status／`--check`、EP59 檔案未動。
- **未驗**：真 Notion MCP 建 `heading_3`（只有 mock；本機 server 規格只列 paragraph／bulleted，EP59 divider 讀回證明它會轉送規格外型別，但 heading 尚無 live 證據）；真 Claude 是否每次都寫初讀 JSON（只影響第一輪早退；單審先交實驗預設關閉）；同窗修訂在真實晚上的耗時；16:30 窗寫稿 0-byte 的原因。
- **外部等待**：EP59 音檔上傳後走錄後流程（目前不能稱補錄完成，補錄稿 `ep59/補錄-本週族群榜.md` 只是文字）；EP60（10/02 週五）走原雙審＋同版完整 recording-ready，單審先交預設關閉、不會實跑；EP61（10/07 週三）族群榜正文 gate 與錄音頁 heading 的第一個現場 witness。

### 線二：冷資料

- 沿用 Code 回報，**本輪未重驗**：只完成 1206 worktree 回收，實際釋放 372,314,112 bytes；Drive 新封存仍回 403。**不能稱遷移完成。**
- 外部等待：Drive 權限（403 解除前不做封存搬移）。

### 線三：EP57／EP58 逐字稿

- 沿用 Codex 回報，**本輪未重驗、未連線**：兩集 Notion live 與本機逐字稿一致；六段音檔 ASR 互相衝突，尚無人耳聽校。**不能稱逐字稿完美。**
- 外部等待：人耳聽校那六段。

## 7. 未做與理由

- **T−1 上游到期提醒**（W04 這類「週二該做、週三 brief 會擋」的研究）：目前只有 `q4-2026-opportunities.json` 一個 `due` 欄位，而 W04 的擋關邏輯在另一條線尚未提交的 `build-cowork-brief.mjs` 改動裡；另寫一份檢查會變成兩個權威。建議做法：把該段擋關抽成唯讀函式，由既有週二 T−1 lane 呼叫，未完成就在週二晚間告警。
- **週三早盤補收盤前底**：週二兩次 TPEx 斷線後沒有第三次。preclose 在播出日收盤前收集仍符合事前性（既有 fixture 就有 09:10 收集的例子），但要改 launchd 排程與排程契約並重新安裝，超出本輪授權；列為建議。
- **研究模型本身的 13 分鐘／1,850 萬 tokens**：本輪沒動作者研究流程；若要再壓，下一步是看研究呼叫的逐輪讀檔（多數是快取讀），不是砍 reviewer。
- **錄音頁原地改版**：刻意不做。本人可能正在頁面上手改或照著唸，自動改寫風險大於收益；新版以具名分叉訊號交 Code。
- **數字對出處的新證據索引**：見 §3.4。

## 8. 模型與 effort 收據

- 可讀到的證據：本 session 的父程序 argv 是 `claude --model claude-opus-5-5 --effort max --print --permission-mode bypassPermissions --no-session-persistence --output-format json`（pid 94123，`ps` 讀回）；系統提示自述模型 ID `claude-opus-5-5`。
- **無法在 session 內核對**：CLI 的 `modelUsage` 只在結束時寫進 `/Users/chenkuichen/app/test/.tmp/ep59-recording-gate-review/opus-max-round2.json`（撰寫本檔時 0 bytes）。所以 effort=max 只證明「有這樣啟動」，**沒有回執證明實際以 max 執行**；請讀該檔的 `modelUsage` 後再下結論。

## 9. 改動檔案（podcast/ 相對路徑；SHA256 前 12 碼，改前 → 改後）

- 新增 `tools/lib/wednesday-sector-board.mjs` → `0ca4018174b6`
- 新增 `tools/wednesday-sector-board.test.mjs` → `2a37ddd9e690`
- `tools/lib/notion-recording-delivery.mjs` `aad27e8ec1d4` → `8a2f8dad71cc`
- `tools/notion-recording-delivery.test.mjs` `e0e595fbaa91` → `21238ded3507`
- `tools/run-podcast-delivery-job.mjs` `6065420fc482` → `38ad01c96b70`
- `tools/run-podcast-delivery-job.test.mjs` `f810ee4c1bb1` → `40cbb8166e7e`
- `tools/lib/production-notify.mjs` `fb71746d64e4` → `f3f7a3638c4f`
- `tools/check-recording-ready.mjs` `1406ce89199b` → `80c784476d65`（工作樹原有他人改動保留）
- `tools/check-cowork-staged.mjs` `4f22b3a94044` → `d205f7d4646a`
- `tools/run-podcast-author-job.mjs` `b27eb202494a` → `7f21b2684e09`
- `tools/run-podcast-author-job.test.mjs` `4e7677961c35` → `6130d78efc46`
- `tools/post-close-trigger.sh` `f4b335a3f70c` → `5d1a7e9018fd`（工作樹原有他人改動保留）
- `tools/post-close-trigger.test.mjs` `9cc20ecccbc4` → `3346920a5238`
- `cowork-workflow.md` `d0f1e8393541` → `fd229a954b4c`（只加三處句子與一段 2026-09-30 段落）
- `../package.json`：`test:podcast-runtime` 尾端加兩支測試路徑（改前 SHA 未記錄；其餘他人改動未碰）
- `review/ep59-recording-sector-omission-2026-09-30.md`：尾端追加補記，原文未改
- 新增 `review/ep59-opus-max-three-line-closure-2026-09-30.md`（本檔）、`review/ep59-opus-max-three-line-closure-2026-09-30.mutation.json`

工作樹另有大量他人未提交改動（lecture、其他 tools、registry 等），本輪未碰；提交前應依鐵律 2 拆分。

## 10. 請 Codex 盲點驗收的重點

1. （擱置）單審先交已降為未授權實驗、預設關閉；觸發條件等本人決定單／雙審門檻、同版完整 gate 接進去之後再審。
2. （僅實驗分支）可錄頁在 guard 釋放期間寫 `ep<N>/cowork/staged-notion-sync.json`（與既有人工 staged 工具相同）；是否有與作者寫入競爭的情境。
3. 族群榜 gate 的數據規則（中文數字＋單位）與起點規則（12 字內短句或下一層標題）會不會誤擋正常寫法；正式榜代表只認 `strong_row_ids`／`weak_row_ids`，作者點名全市場其他強勢股是否該算。
4. 同窗修訂的額度記在叫模型前；叫模型前就失敗時額度不退，是否過嚴。
5. 分叉訊號只列差異段數與第一處，是否足夠讓 Code 處理新版交付。

## 11. P0 封存：單審先交可錄頁預設關閉（2026-09-30 晚）

- **問題**（Codex 與 root 發現）：`recordableFirst = episode >= 60` 讓 10/02 EP60 排程直接走「Claude 初讀 ACCEPT → Notion 錄音頁 → `RECORDABLE_DELIVERED`」，Codex 跨模型反證與同版完整 `check-recording-ready` 都排在後面。本人未裁示門檻；測試全綠不消除政策錯誤。
- **程式**（`tools/run-podcast-delivery-job.mjs` `38ad01c96b70` → `62e9eeb299c7`）：`runDeliveryJob` 新增參數 `unauthorizedSingleReviewRecordableExperiment`，預設 `false`、只認嚴格 `true`；實驗分支、Claude 初讀 prompt 的「錄音關鍵事實讀」措辭、`recordableLead`（「可錄稿已交…錄音不受互審影響」）都綁它。production 入口都碰不到：CLI 只接受 `--check`／`--repair`；launchd `com.jiucai.podcast.author` 經 `podcast-friday-author-trigger.sh` 跑 CLI 不帶參數；`com.jiucai.podcast.cards` 經 `podcast-card-trigger.sh` 跑 production tick，tick 以無參數呼叫 delivery；程式不讀對應環境變數。常數改名 `UNAUTHORIZED_RECORDABLE_EXPERIMENT_MIN_EPISODE`，註解撤回「本人裁示」。正式雙審路徑未改。
- **測試**（`tools/run-podcast-delivery-job.test.mjs` `40cbb8166e7e` → `87d3ceb1ecb1`）：
  - 新增 production witness「production 預設（未 opt-in）」：EP60、Claude 初讀 ACCEPT，四情境（ACCEPT、字串 `'true'` 當 opt-in、Codex 退件、Codex 失敗）。ACCEPT 時順序必須是 `claude-1.md → codex-1.md → confirm-1.md → check-recording-ready.mjs → notion-page`；四情境都沒有可錄通知、沒有 `recordable`，`next_action` 與 review.md 不含「可錄稿已交／錄音不受互審影響」，Claude prompt 維持「這只是早退訊號，不是可錄簽名」；互審沒過時 Notion 寫入 0。
  - 新增「production 預設沿用實驗期留下的 state.recordable」：先 opt-in 產生 `recordable: DELIVERED`，再以預設跑到額度用完，`next_action` 與新增的 review.md 段落都不得宣稱可錄。
  - 原四支早交測試改為 `optInUnauthorizedExperiment(...)` 明確 opt-in，標題加「[未授權實驗·明確 opt-in]」，不再當 production witness。
- **紅綠**（`node --test podcast/tools/run-podcast-delivery-job.test.mjs`，self-media 根目錄）：改前基準 62/62；新 witness 對修前程式紅（`accept`：`notion-page`、`notice:RECORDABLE_DELIVERED` 排在 `codex-1.md` 前）；程式改完、舊四支尚未 opt-in 時 59/63，紅的正是那四支早交測試，證明它們先前靠「預設開啟」在跑；全部完成 64/64。
- **Mutation**（self-media `.tmp/delivery-mutation-20260930221740/`，tools 真檔案複製、0 symlink；每支先驗錨點只命中 1 次且檔案確實改變，跑完還原並比對；副本跑完已刪，`driver.mjs`、`result.json` 與反向驗證腳本留在該目錄，非版控）：副本基準線 64/64；M1 預設開啟（等同修前）fail 2（witness 的 `accept` 順序斷言、沿用 state 那支的 next_action 斷言）；M2 opt-in 改成 truthy fail 1（`string-opt-in` 情境）；M3 `recordableLead` 不看旗標 fail 1（沿用 state 那支）。3/3 被預期斷言殺掉。
- **回歸**：`node --test` 七支（delivery、build-cowork-brief、post-close-trigger、run-podcast-author-job、podcast-friday-drill、run-podcast-production-tick、check-recording-ready）476/476，含四支讀 `cowork-workflow.md` 的套件。
- **文件**：`cowork-workflow.md` `fd229a954b4c` → `6115a1defc4a`（〈可見與可錄分開〉尾句、2026-09-30 段落改寫）；本檔改 P0 更正、§1、§2.3、§3.1–3.4、§4、§6、§10 與本節。
- **改前 SHA 驗證**：把本節改動反向套回，三檔都還原成 §9 記錄的改後值，代表 §9 之後、本節之前沒有其他人改過這三檔。
- **EP59 邊界**：沒有寫 Notion、沒有跑 EP59 錄前 runner，沒動已錄稿、音檔、raw／witness、卡、凍結 source、marker。EP59 低於實驗門檻、`data/delivery-jobs/ep59/latest.json` 沒有 `recordable`，所以這次程式改動對 EP59 沒有行為變化；EP59 有方法快照凍結（manifest 含 `cowork_workflow`），改根目錄契約不影響它的交付輸入。未 commit、未 push。
- **仍待本人**：可錄門檻要單審還是雙審。不論哪種，實驗分支都要先接上同版完整 `check-recording-ready` 才可能上線；本次只做封存，沒有接。
- **刻意沒改**：`tools/lib/production-notify.mjs` 對 `RECORDABLE_DELIVERED` 的通知文案（「Codex 跨模型反證接著跑，不擋錄音」）——production 已產生不出這個狀態，只剩實驗分支會觸發。`review/ep59-recording-sector-omission-2026-09-30.md` 第 32 行只是指向本檔的連結。

## 12. T−1 W04 補丁獨立覆核（Opus 5.5 max，唯讀，2026-09-30）

- 收據：`/Users/chenkuichen/app/test/.tmp/ep59-recording-gate-review/opus-max-tminus1-readonly-brief.md`、`opus-max-tminus1-readonly.json`。實際 argv 為 `claude --model claude-opus-5-5 --effort max --print --permission-mode plan --no-session-persistence --output-format json`；exit 0，17m45s、58 turns，JSON `modelUsage.canonicalModel=claude-opus-5-5`。`max` 有 argv 證據，JSON 沒有獨立 effort 欄位。這是這次特殊深度覆核，不是每週主筆流程。Claude 沒有改 repo 檔。
- 裁決：**僅 ACCEPT「W04 週二 T−1 告警接線」**。builder 與 checker 共用 `resolveQ4WeekAdoption`；shell 在 scorecard/collector 前檢查，非零告警但不阻斷收料。103 個 focused tests 與真 checker CLI 手跑通過；但未驗補丁後 launchd 自然跑過，更不代表交稿準時或有人收到通知。
- 反證一（Codex 另以短命 `/tmp` fixture 實跑）：把 `q4.recheck.due` 漂到 `2026-09-30(Wed)`，9/29 真函式回 `NOT_DUE`、exit 0；builder 仍以 9/29 為結果日期下界，週三可能擋下。需 fail-closed 校驗 due 與 W04 週二日期一致。課表 checker 直接讀 JSON、builder 完整 `loadCurriculum`，亦可能 READY／BLOCKED 分叉。
- 反證二：單元測試只 import/check 函式，shell 測試 fake node 對 checker 直接回預設 exit code；把 CLI `process.exitCode = 3` 改成 0，現有 103 個測試仍可全綠，但真 shell 不會告警。真 CLI 9/29 手跑 exit 3 不是自動回歸；需補 spawn 真 CLI 的 blocked／not-due／not-applicable 測試。
- 時序界線：9/30 W04 18:07 才採用，既有週三 postclose 最末 slot 為 18:00；author runner 缺 brief 只回 `WAITING_SOURCE`，不自行 prepare。故當時無無人值守恢復，只能人工 retry；此次 T−1 補丁沒有修這段。
- 前向界線：W04 是已過單次到期，EP61/W05 以後為 `NOT_APPLICABLE`；不能把此補丁稱為未來每週到期防漏。以上兩個負例已交 T−1 作者窄修；後續獨立驗收見下。完整原文在 JSON `result`，本節只保留判定與關鍵缺口。

### §12 後續窄修與 Codex 獨立驗收

- T−1 作者把 W04 due 收成 `W04_Q4_RECHECK_DUE`／`assertW04Q4Due`，builder 和 checker 共用；checker 改用 `loadCurriculum` 完整課表驗證。真 Node CLI 測試現在證明缺結果、due 漂至 9/30、roadmap 漂移都 exit 3，堵住 Opus 指出的 CLI 接縫假綠與 due 假陰。
- `post-close-trigger.sh` 的 W04 桌面通知正文具名到期，fake osascript 測它只發一次；其他告警仍是既有通用正文。Codex 獨立重跑兩支 targeted test **106/106 PASS**（約 33 秒）、真資料 9/29 checker `W04_RECHECK_BLOCKED` exit 3、`check-cowork-brief.mjs --episode ep59 --phase research --check` `COWORK_BRIEF_PASS`；`bash -n`、`node --check`、scoped `git diff --check` exit 0。root 另跑完整 runtime **1195/1195 PASS**，不把它記成 Codex 本人執行。
- **最終狹義 ACCEPT**：W04 T−1 告警接線和以上反例窄修；未驗真 launchd 自然執行／通知被本人看見。W04 只在已過的 9/29 具正例、EP61+ 不適用，18:07 採用後無自然 prepare/retry，仍不能稱「未來每週準時交可錄稿」已解決。非 W04 若課表壞掉，checker 也可能用 W04 標題告警，但 shell 不阻斷 collector。

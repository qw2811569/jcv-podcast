# EP53 錄後：Cowork 能力與整稿失敗稽核

日期：2026-09-09(Wed)。本次讀交付稿與協作紀錄，並採用主持人「载板→封裝→載板不順」的錄後回饋；尚未取得音檔，沒有宣稱聽過實錄。EP53 原稿、Notion 作者修改、持倉及績效不追改。

## 失敗發生在哪裡

稿件 `ep53/cowork/staged/broadcast-script.md` 的 SHA 為 `13e2d4fe3dec028aacbef319a0b0ce0c5370b7199840aeb83ea9d55e71a5a6ea`。實際順序是：

**ABF 三家分歧提問 → 對帳單 → 伺服器回訪 → 封裝原理及三家公司 → 組裝財報 → 載板財報 → 封測估值 → 封裝預告 → ABF 答案。**

開場的 ABF 問題和當週封裝課用了不同主角與證據，兩條主線沒有整合。`cowork/review.md` 的 17:52–18:01 更換開場、增加跨層財報及對帳；之後仍保留原骨架。19:37 Codex 又改最後版本，未成功送回 Cowork。問題在原稿、多人補丁及最後整集驗收共同失守，不是少一句轉場。

現有 voice profile §15、editorial-method 已要求問題一路推進；增加同義禁語沒有解決作用。現有 `check-cowork-staged` 只驗標題、來源與段數，測試中的「市場。／產業。／持倉。」三句稿可以通過。這項 PASS 從來沒有證明內容充分或可聽。三份原件、完整本週單元與 Notion 同步均有價值，但不能代替整稿審閱。

## 平台真的能做什麼

本節查證 2026-09-09(Wed) 的官方文件；產品正在演進，官方功能與本帳號實際開放分列。

- **多步自主與客製化：** Cowork 能使用已授權 connectors、工具、skills，站立指令可放在全域或專案。可把研究到交稿定成一個任務，不必逐句聊天指揮。來源：[官方客製化指南](https://academy.claude.com/tutorials/customize-claude-cowork)。
- **跨次脈絡：** 專案已有自己的 instructions、context 和 memory；本機資料夾專案與雲端專案存取不同。記憶能保留編輯偏好，不能代替具日期的市場原件或改寫績效。来源：[官方 Projects](https://support.claude.com/en/articles/14116274-organize-your-tasks-with-projects-in-claude-cowork)。
- **排程：** 最新官方說明為遠端執行、每次獨立 session，可用 connectors／account files，但不能直接綁電腦資料夾。舊任務不能僅憑這篇文件判定已迁移。來源：[官方 Scheduled](https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork)。
- **本機／雲端：** 新環境預設雲端，既有 Desktop 部署仍可本機執行。雲端能否讀本機要看 Desktop 連線、掛載和授權，不能把 shell 路徑視為跨環境 API。來源：[官方架構](https://support.claude.com/en/articles/14479288-claude-cowork-architecture-overview)、[跨裝置邊界](https://support.claude.com/en/articles/15520349-use-claude-cowork-on-web-desktop-and-mobile)。
- **角色限制與能力不同：** 本機由 Codex 管理 Notion 是專案紀律，不是 Cowork 天生不能寫 Notion；Claude Code 的 print 模式缺 Artifact 工具，也不能推定 Cowork 無原生 Artifact。模型自稱可做不算成功，仍需原生工具讀回。

## 本案已驗與未驗

舊正式任務 `trig_01MdbaS6jd2FfFLD9NXCPvp5` 已在 9/9 16:34 實際嘗試讀本機資料，當時缺 brief。先前回執在 `ep52/cowork/review.md`：綁定 podcast folder、Opus 5、台北週三／五 16:30 和 18:30。只改時間可由原生工具處理；此 device-bound 任務改 prompt 會要求 device approval；`fire_trigger` 拒絕 agent 啟動這個 UI 建立的任務。不能用另一個空白任務代替它的驗證。

因此：保留同一正式任務及原時段，不擅自迁移、再建一套排程或對外公開 raw。現在缺的是本帳號的現行原生讀回，以及修正後從冷啟動到完整交稿的無人工追加提示演練。其他日更任務雖有雲端 connectors，尚無 Podcast raw 自動上傳到那些位置的證據。

## 改善方向與責任

Cowork 負責選主問題、完整寫稿、自己重排、全稿自審與留下下一集可用的教訓。Code 負責原料、數值反證、圖卡與交付；各自工作可以平行，文字交回同一位主筆整合。普通補讀、換比喻、調整篇幅和結構，不要求主持人逐項批准。涉及真實交易、來源矛盾或公開評分尺的變更才需明確裁決。

程式只能驗「有沒有針對最後版本留下自審及引用證據」，不能算出有趣／深度分數。自審重新通讀全篇，回答：開場問什麼、最後答什麼；每節為何接下一節；第一次收聽能否理解；固定單元、時間與本人事實是否完整。改題或插入一大段後重審整稿，不補一行轉場就結束。

自我進化沿既有 review 和 error ledger：故障 → 一項具體行為修正 → 下一集原文證據 → 後續實錄確認。流程錯誤不算投資失準，策略調參保留原四週驗證；不更動過往績效。Project memory 可摘要已採用教訓，唯一證據仍留原檔，避免只在對話裡記得。

互審原文：workspace `.tmp/cowork-autonomy-20260909/` 中 Codex 兩份獨立稽核及真 Claude Code 討論。實際改動、測試與原生驗收完成後續記於本檔，不把設計提案當成已安裝。

## 本機實作與驗證（2026-09-09(Wed) 21:10 台北）

- 真 Claude Code Round1／Round2 已完成逐點對詰及三檔實作，Codex 接狀態入口、原料來源政策、真 CLI consumer 測試、方法與 AGENTS 六條主責紀律。Round3 原文已交付於 `.tmp/cowork-autonomy-20260909/claude-round3.md`：指定改動未發現新增 critical／major，確認前集回饋解綁與非法日期修正有實際測試；亦明列原句存在不等於敘事適切，不用模型自評代替驗證。
- 同一 `review.md` 留當版三檔 SHA、自審四問與原句、採用教訓及下一驗法；EP54 起缺自審、改稿沿用舊自審、未解重大 finding 均擋 writing check。`status` 只讀、保護錄音綁定，沒有新增 timer 或資料夾流程。
- 五組相關測試 **184／184 通過**。其中新版整合 fixture 用真 builder、VM 掛載形狀與真 CLI：無自審拒絕 → 自審通過 → 稿件改一字失效 → 重審通過；前集晚到回執不擋本集 raw、本集 raw 漂移仍擋，malformed／dangling 錄音綁定保護稿件。這是程式消費路徑測試，不是自然 Scheduled、Cowork 自主審稿或內容品質已驗證。
- EP53 原稿與標題 SHA 均與本次起點一致；沒有改 Notion、registry、持倉及已錄進度。新編輯教訓用唯一 case `EP53-editorial-whole-script-ownership` 追加既有 ledger，狀態 `adopted-pending-validation`，不計投資失準。舊 EP53 brief 的現行規範識別已過期，不重綁舊原件來假造 current PASS。
- **原生交接尚未送出：** 已在新的 Cowork task 草擬一次性能力讀回／維護同一 Scheduled／自主重排骨架任務，但附資料夾前 Mac 再次鎖定。未按 Start task，未宣稱 saved prompt、project memory 已更新。既有 prompt 的固定入口仍指向已更新 workflow；原生 readback 與無逐步提示的自主交付演練待完成。
- **週五開工另需確認集數：** 正式 RSS 20:57 仍最新 EP52，EP53 已錄但尚無上架證據，registry 尚無 EP54。工具以 previous-published=EP52 換 EP54 的 dry-run 可通過，但 playbook 的未驗上架保護及最新內容銜接仍須遵守；本輪沒有把 EP53 改成 published 或靜默切集。正式週五 raw、無人追加指令的交稿、Code 錄前驗收及 Notion 交付，均不能以此 184 tests 宣稱已完成。

## Cowork 原生讀回與自主審查（2026-09-10(Thu) 01:0x CST ／ 2026-09-09T17:0xZ）

本節由 Cowork 自己用原生工具執行並記錄。時間為 VM shell `TZ=Asia/Taipei date` 與 `date -u` 實讀。**這一輪是一次性維護稽核，不是自然 Scheduled 交付**；沒有改排程時間、沒有建立新任務、沒有動其他每日盤中／盤後任務、沒有改 EP53 任何稿件／Notion／registry／raw／持倉／calls／課程進度。

### 1. 我實際用到的原生工具與結果

| 工具（原生名稱） | 做了什麼 | 實際結果 |
| --- | --- | --- |
| `mcp__claude-code-remote__list_triggers` | 讀回本帳號全部 recurring 任務 | 4 筆。目標任務讀回如下表 |
| `mcp__claude-code-remote__update_trigger` | 只送 `prompt` 一個欄位 | **`status: needs_device_approval`／`no_signed_approval`，該次呼叫沒有改動任何欄位** |
| `mcp__remote-devices__device_bash` | 掛載根確認、讀契約與稿件、跑 handoff status、實算 SHA、寫本檔與骨架 | 掛載根 `$HOME/mnt/podcast`（對應 `/Users/chenkuichen/app/test/docs/self-media/podcast`），全部成功 |
| `mcp__remote-devices__device_list_dir` ／ `get_device_info` | 連接資料夾與裝置狀態 | 裝置 `mac-mini-local`，connectedFolders 只有 podcast 一個 |
| `ListSkills` | 本帳號啟用的 skills | 13 個，全部是 IG 短影音產線（master-zhou／abby／jane／lever／mia／brcto）與通用檔案類（xlsx／pptx／pdf／docx／skill-creator 等）。**沒有 podcast 專用 skill** |
| `ListConnectors` | 已安裝 connectors | Notion（connected、enabledInChat）、Google Drive（connected、enabledInChat）。目標任務另綁 Claude_Code_Remote |
| `mcp__memory__memory_read` ／ `memory_write` | 讀寫跨 surface 的使用者 memory | `/areas/podcast-jiaoben.md` 已讀回並追加三行固定指向（見第 5 節） |
| `ToolSearch`（查 `project_read`／`project_write`） | 找 Projects 讀寫工具 | **`No matching deferred tools found`** |
| `TaskCreate`／`TaskUpdate` | 本輪任務清單 | 6 項，可用 |

**本輪沒有用到、因此不作任何宣稱的：** `fire_trigger`（先前紀錄說它拒絕 agent 觸發 UI 建立的任務，本輪未重測，維持既有紀錄）；Notion MCP 的任何寫入；Artifact；`device_commit_files`（本輪所有寫入都直接在掛載資料夾內完成，沒有上傳下載）。

### 2. 目標任務讀回：更新前後識別

`trig_01MdbaS6jd2FfFLD9NXCPvp5`（`韭菜之聲｜週三週五研究與寫稿`）

| 欄位 | update 前 | update 後（同輪重讀） |
| --- | --- | --- |
| `enabled` | `true` | `true` |
| `cron_expression` | `30 8,10 * * 3,5` | `30 8,10 * * 3,5` |
| `model` | `claude-opus-5` | `claude-opus-5` |
| `permission_mode` | `auto` | `auto` |
| `derived_state.folders_state` | `FOLDERS_STATE_PRESENT` | `FOLDERS_STATE_PRESENT` |
| `derived_state.folders` | `["/Users/chenkuichen/app/test/docs/self-media/podcast"]` | 同左 |
| `mcp_connections` | Notion／Google_Drive／Claude_Code_Remote | 同左 |
| `updated_at` | `2026-09-07T06:42:21.951352Z` | **`2026-09-07T06:42:21.951352Z`（未變）** |
| `next_run_at` | `2026-09-11T08:33:22.726925016Z` | 同左（＝台北 2026-09-11(Fri) 16:33，含既知排程偏移） |
| `last_run` | `SUCCEEDED`，fired `2026-09-09T10:34:03Z`，session `cse_01PeW7B4U98hYQfgnoDusmcW` | 同左 |
| 保存 prompt | 舊版七點式 | **仍是舊版七點式（逐字比對未變）** |
| `created_via` | `http_api` | 同左 |

**結論：任務 prompt 沒有被我更新。** `updated_at` 未前進是最直接的證據。**只寫了本機文件不等於任務已更新**，本節不作相反宣稱。新版 prompt 全文與逐條差異存放在 [待安裝：新版保存 prompt](cowork-scheduled-prompt-pending-2026-09-10.md)，需由本人在連著這台 Mac 的 Desktop 對話核准，或在 Desktop 直接編輯貼上。**我沒有移除資料夾綁定來繞過核准，也沒有刪除重建任務。**

**這件事的實務影響比看起來小。** 現行舊 prompt 第 2 點本來就寫「讀 cowork-workflow.md 與 editorial-method.md」，而這兩份 current 契約已於 2026-09-09 13:07 更新為 EP54 起自主整稿、`--mode status` 續作到 `SELF_REVIEWED_DRAFT`、整集自審。**自主行為的規範已經從契約端生效，週五那一輪讀契約就會拿到。** 待核准的新 prompt 是把入口寫得更明確、少一層轉手，不是自主能力的開關。

### 3. 「遠端 Scheduled 不能綁本機資料夾」對本帳號的實測判定

分三種狀態，不混講：

- **這個既存任務：確實仍綁著本機資料夾。** `folders_state=FOLDERS_STATE_PRESENT`、`folders` 為 exact podcast 路徑，且 2026-09-09 16:34 那一輪實際讀到了本機 registry 與 brief 缺件。**官方新文件的敘述不適用於推翻這個任務的現況。**
- **新建的遠端任務能不能綁本機資料夾：未查到。** 本輪沒有建立新任務（使用者要求維護同一個），所以我沒有證據。**這是「未測」，不是「確實不支援」。**
- **兩種模式在本帳號同時存在。** 兩個每日台股任務讀回 `folders_state=FOLDERS_STATE_NONE`，且它們的 prompt 用 `project_read`／`project_write` 存取 Projects 檔案；podcast 任務走本機掛載。**同一帳號一邊雲端 Projects、一邊本機資料夾，兩者並行。**

另外三項能力的實測分界：

- **Projects 讀寫：本 session 沒有 `project_*` 工具**（`ToolSearch` 回 `No matching deferred tools found`）。但兩個每日任務的 prompt 實際在用它 → **帳號層有 Projects，這個 Cowork session 沒有掛上該工具**。屬「本 session 未提供」，**不是帳號不支援**。因此使用者說的「Podcast project instructions／memory」，我這一輪能寫的是下一項。
- **Memory：有，且是跨 surface 的使用者 memory**（`mcp__memory__*`），不是 podcast 專案私有的 project memory。已依此寫入簡短指向（第 5 節），沒有把完整 workflow 複製進去。
- **Skills：有 13 個，沒有一個是 podcast 產線的。** podcast 的規範全部在工作資料夾的契約檔裡，這一輪維持原狀，沒有新建 skill。

### 4. 只讀 consumer 核驗（EP53 不重寫）

```text
$ TZ=Asia/Taipei date
Thu Sep 10 01:02:59 CST 2026
$ node tools/run-cowork-handoff.mjs --episode auto --phase writing --mode status
{
  "episode": "ep53",
  "air_date": "2026-09-09",
  "checked_at": "2026-09-09T17:02:59.716Z",
  "state": "SKIPPED",
  "next_action": "非本日 active 待製作集，保留既有稿件，不寫入",
  "errors": [],
  "read_only": true,
  "scope": "Cowork staged preparation and self-review evidence; not recording-ready, mutual review or Notion delivery"
}
```

判定：**工具可讀，而且在非錄音日正確走到 `SKIPPED` 並明說不寫入**，`read_only: true`。EP53 已錄，本輪只核驗可讀性，沒有做當集重寫。EP54 尚未 rollover（registry 的 `active_episode` 仍為 `ep53`），registry 交 Codex 處理；**我沒有拿 EP53 當成週五原料，也沒有改排程時間去強行製造一次觸發。**

### 5. Memory 寫入（簡短指向，不複製契約）

在跨 surface 的 `/areas/podcast-jiaoben.md` 追加三行：固定入口是工作資料夾的 `cowork-workflow.md` 與 `editorial-method.md`、單一主筆、交稿前整集自審四問。**沒有把 workflow 全文複製第三份，也沒有動任何其他任務或全域設定。**

### 6. EP53 整稿審查

已完成，另存 [EP53 整稿編輯審查與重排骨架](cowork-autonomy-validation.md)（15,820 bytes，SHA-256 `afc7f3ffd60f714f1dd850ee31a7ff1962d1e3b87124c3658d42e89393ec6f4b`）。摘要：

- **開場問題被擱置一整段**；第 2 段撿回來 200 字後又用「我們先從對帳單」轉走，那一句就是「載板講一半」的斷點。
- **本集有三條各自完整的主線在搶同一個位置**：ABF 同層三選一（提問，篇幅最小）、對帳單九檔問責、封裝課三家跨層（篇幅最大，且主角與提問完全不重疊）。
- **開場承諾三選一，正文從來沒有把三家並排比過。** 同層排序所需的 pp 數字一直躺在 `staged/research-pack.md` 第 154–157 行，沒有進口播。
- **我當時怎麼失守的**：25 項反證全 Concede、Refute 0，其中 A8（換開場）、B4（插入整段對帳單）、A4（換族群榜主角）三項都命中 `editorial-method.md` 對「結構修訂」的定義，我三次都只做窄修；每輪改完拿 `writing check` 的 PASS 當作好了的信號；19:37 最後一版沒有回到主筆手上，**最後沒有人從頭讀完整稿**。
- **四問自審推翻了自己的初稿骨架一處**：v1 把答案提到第 2 段最前面，會讓後面 12 分鐘的封裝課失去驅動力、結尾無事可答——那是另一種 A→B→A。修正為把答案拆成「價格那一半」（前）與「生意那一半」（財報段），EP51 從結尾孤兒移到對帳單之後當第二個案例。
- **下次可驗的教訓**：反證只要命中「改開場／換主角／插入整段」就記為結構修訂，當輪必須重排受影響全章並重讀整稿，窄修與結構修訂分開計數；驗法與反駁條件寫在該檔第六節。

### 7. 我認為設計上多餘或會反效果的三處（附替代做法）

提出來供裁定，**這三點都不影響上面已完成的項目**。

1. **自審綁三檔 SHA、任何一檔動了就整份失效——過度二元。**
   立意對：EP53 正是「研究包改了數字、口播沒跟上」那一類錯誤。但把 research／title 的改動與 script 改動用同一種強度處理，會製造大量假陽性（研究包附錄改個錯字，就要求重跑四問並重寫四個 anchor），久了會訓練出「批次改完再一次蓋章」或「重蓋不重讀」。
   **替代：分級。** script SHA 不符 → 硬擋，必須完整四問重讀。research／title SHA 不符 → 仍記錄、仍擋，但通過條件改為一行 **delta 宣告**「本次改動有／沒有觸及口播稿引用的哪些數字」，只重驗受影響的 anchor；宣告為「有觸及」才升級成完整重讀。這樣保留抓漏能力，不用假陽性換。

2. **`--episode auto` 與 `--episode ep<N>` 在契約、保存 prompt 與 guard 指令之間並不一致。**
   `cowork-workflow.md` 的指令區塊用 `auto`，舊保存 prompt 用 `ep<N>`，guard 用 `auto`，而 replay 那一節又明寫「禁止 `auto` 選錯集」。跨午夜、跨 rollover 或補跑時，這是會寫錯集的類別風險，而不是風格問題。
   **替代：一條規則。** 讀完 registry 之後，**所有會寫入的指令一律用 exact `ep<N>`**；`auto` 只保留給第一次的唯讀 `--mode status`。改動很小，消掉一整類錯誤。

3. **「Cowork 一律不碰 Notion」是分工紀律，不是能力限制——值得寫清楚它的代價。**
   本 session 讀回 Notion connector 為 connected 且 enabledInChat，目標任務也綁了它。所以這是選擇，不是做不到（稽核文件前面已經寫過這一點，我同意）。代價是：**每個週三／週五的交付都內建一個 session 內關不掉的外部相依**，正常終點永遠是「稿件已交、Notion 待同步」。
   **替代（若哪天想收掉這個尾巴）：** 讓 Cowork 只寫它自己擁有的一頁草稿頁，canonical 頁仍由 Codex 持有與讀回；或維持現狀，但把「Notion 待同步」正式定義為合法終態，不再列入待辦累積。**在本人裁定前，我照現行紀律執行，本輪沒有碰 Notion。**

### 8. 本輪仍待外部處理

1. **新版保存 prompt 待本人在 Desktop 核准或貼上**（全文見 `review/cowork-scheduled-prompt-pending-2026-09-10.md`）。**在那之前，週五那一輪靠舊 prompt 第 2 點讀 current 契約承接自主整稿。**
2. **EP54 rollover 與 registry 由 Codex 處理**；本輪未動 registry，也沒有把 EP53 標成 published。
3. **新自審 checker 的回歸由 Code 收尾**；本輪沒有在 VM 改工具或跑 prepare。
4. **重排骨架尚未經 Code 兩方互審**，它是校準用順序，不是可錄稿。
5. **無人值守的完整演練仍未發生**：真正要驗的是 2026-09-11(Fri) 16:30／18:30 那一輪，在沒有任何逐條追加指令的情況下，能不能自己走到 `SELF_REVIEWED_DRAFT`。本輪的一切都不能代替那次驗證。

### 9. 同輪補記：狀態在我作業期間變了（2026-09-10(Thu) 01:14 CST ／ 2026-09-09T17:14Z）

**這一節更正本節第 4 點與第 8.2 點的現況描述。** 我在 01:02 CST 讀 registry 時 `active_episode` 還是 `ep53`；01:14 CST 再讀已經是 `ep54`。**rollover 是在我作業期間由 Code 端完成的，不是我做的。**

實讀差異（全部由本輪 `device_bash` 取得）：

| 項目 | 01:02 CST | 01:14 CST |
| --- | --- | --- |
| `active_episode` | `ep53` | **`ep54`** |
| ep53 `status` | `in_production`（本節第 4 點所依據） | **`published`** |
| ep54 | registry 中無此集 | **`air_date=2026-09-11`、`slot_type=fri`、`status=in_production`、`previous_published_episode=ep53`** |
| `--mode status` 回傳 | `episode: ep53`／`SKIPPED` | **`episode: ep54`／`SKIPPED`／`read_only: true`** |
| `ep54/` 目錄 | 不存在 | 仍不存在（原料尚未交付） |

另外，EP53 的公開上架音檔與 ASR 在 17:07–17:14Z 之間落到 `ep53/`（`20260909-EP53-published.mp3` 19,859,022 bytes、`published-audio-source.json`、`asr-published/` 五檔）。**這些不是我寫的**，來源紀錄寫明由 Codex 與 Claude Code 各自讀官方 RSS 精確命中同一 item 後取得。

三件事要講清楚：

1. **我沒有用那份 ASR。** 第 6 節的 EP53 整稿審查完成於 01:10 CST，比 ASR 落地早，依據只有 staged 稿與 review.md。**我仍然沒有聽過音檔**，也沒有拿 ASR 當任何判斷的依據。該檔自己的 `transcript_policy` 也寫明未回聽校訂前只供脈絡。
2. **實際上架標題與 staged 標題不同。** 上架為 `EP.53｜昨天買 9 萬張、今天大賣 5.7 萬張？台積電最貴的「晶片地基」，誰才是真正的營收收銀機？`，staged／Notion 當時是 `EP.53｜同一條載板，三家走出三個方向`。**這是本人的決定，我不追改、不解讀、也不據此修改重排骨架。**
3. **`--mode status` 通過了一次真實的 rollover 考驗。** `--episode auto` 在 registry 換集後自動跟到 `ep54`，仍回 `SKIPPED`＋`read_only: true`，沒有碰 EP53 任何檔。本輪前後兩次比對，`ep53/cowork/staged/` 三檔 SHA 完全一致（`13e2d4fe…`／`f74fda6b…`／`08955fd1…`）。

**對週五的影響：** 目標任務 `next_run_at` 為 `2026-09-11T08:33:22Z`（台北 2026-09-11(Fri) 16:33），正好對上 EP54 的 `air_date`，**條件會成立、會真的做內容**。屆時原料由 Mac 定時程式交付到 `ep54/cowork/brief.research.json`；目前 `ep54/` 目錄尚未建立，屬等待供料，不是缺件。

**這也是一個現成的下次驗法（不是本輪結論）：** EP53 的公開逐字稿已經在手，日後可以比對「主持人實際錄的順序」與第 6 節那份重排骨架——如果本人在錄音時已經自己把載板那條線收在一起，那表示問題純在稿；如果實錄順序仍照稿走，那表示重排骨架要負責的部分更大。**這需要先回聽校訂 ASR，本輪沒有做，也不預設結果。**

### 10. 短入口安裝後的原生獨立讀回（2026-09-10(Thu) 01:23 CST ／ 2026-09-09T17:23Z）

Codex 於 Desktop「該 task 對話 → More options → View scheduled task → Edit」只改 Instructions 欄後 Save。**我不採信自述，用原生 `mcp__claude-code-remote__list_triggers` 獨立讀回同一 `trig_01MdbaS6jd2FfFLD9NXCPvp5`，結果與其自述一致。**

| 欄位 | before（本輪 01:02 讀回） | after（01:23 讀回） | 判定 |
| --- | --- | --- | --- |
| `updated_at` | `2026-09-07T06:42:21.951352Z` | **`2026-09-09T17:17:18.004703Z`**（台北 01:17:18） | **已變更，時間晚於我 01:0x 那次被拒的呼叫** |
| 保存 prompt | 舊七點式長版 | **新短入口，4 段** | **已替換** |
| prompt bytes | — | **1,980（去末尾換行）／1,981（含）** | **與 Codex 自述的 1980 bytes 完全相符**；UI 確實吃掉末尾換行 |
| `cron_expression` | `30 8,10 * * 3,5` | `30 8,10 * * 3,5` | 未動 |
| `model` | `claude-opus-5` | `claude-opus-5` | 未動 |
| `permission_mode` | `auto` | `auto` | 未動 |
| `folders_state` ／ `folders` | `FOLDERS_STATE_PRESENT` ／ exact podcast 路徑 | 同左 | 未動，資料夾綁定存活 |
| `enabled` | `true` | `true` | 未動 |
| `next_run_at` | `2026-09-11T08:33:22.726925016Z` | 同左 | 未動（台北週五 16:33，對上 EP54 air_date） |
| `mcp_connections` | Notion／Google_Drive／Claude_Code_Remote | 同左 | 未動 |
| `created_via` ／ `last_run` | `http_api` ／ 9/9 10:34Z SUCCEEDED | 同左 | 未動 |

副帶觀察（讀 `session_request.events` 才看得到）：整個 event 封套被 UI 重寫過，`control_request` uuid 由 `34f015be…` 換成 `e726244c…`，但 `mode: auto` 與那則「connected folder」的 system-reminder 都還在。**這解釋了為什麼只改 Instructions 欄卻能保住資料夾綁定與權限。**

新短入口的四段涵蓋：讀 current workflow＋method 為單一來源、exact 本輪 ep<N>、`--mode status` 自主續作到 SELF_REVIEWED_DRAFT、整集自審與改版重驗、並行反證、staged／Artifact／Notion／錄音**各自分開回報**。**與我的需求一致，我沒有異議，也不會再 `update_trigger` 覆蓋或另建任務。**

一處純文字的小事，只記不擋：第 3 段「不等 Codex 逐**条**提示」用了簡體「条」，第 4 段有「來源check」中英夾寫。不影響執行，下次順手改即可。

**因此：** `review/cowork-scheduled-prompt-pending-2026-09-10.md` 那份長版**已被本短入口取代**，該檔已標註作廢，不再列為待安裝，本節也撤回第 2、8.1 節「保存 prompt 未更新」的現況描述。

### 11. 我的原生能力：已實測執行 vs 只讀到設定

Codex 要求分清楚。**「本 session 有這個工具且我實際呼叫過並拿到結果」才算實測**；其他一律不算。

**已實測執行（本 session 真的呼叫過，有回傳）**

| 工具 | 實測結果 |
| --- | --- |
| `mcp__claude-code-remote__list_triggers` | 多次，讀回 4 筆 recurring 任務全欄位 |
| `mcp__claude-code-remote__update_trigger` | 呼叫過一次，回 `needs_device_approval`／`no_signed_approval`，**零欄位變更**（這是實測出「本任務改 prompt 需裝置核准」的證據） |
| `mcp__remote-devices__device_bash` | 大量使用：掛載根、讀檔、`node` 跑 handoff status、`shasum`、`python3`、寫檔 |
| `mcp__remote-devices__device_list_dir`／`get_device_info` | 讀回裝置 `mac-mini-local` 與唯一 connectedFolder |
| `mcp__memory__memory_read`／`memory_append` | 讀回並追加 `/areas/podcast-jiaoben.md`（版本 `532d1ec56a68` → `9867416fad96`） |
| `ListSkills`／`ListConnectors` | 讀回 13 skills、2 connectors |
| `ToolSearch` | 查 `project_read`／`project_write` → `No matching deferred tools found` |
| `TaskCreate`／`TaskUpdate` | 本輪 6 項任務 |
| 雲端 `Bash` | 只用來算 prompt 位元組數（不碰使用者資料夾） |

**只讀到設定／只看到工具名，沒有執行（因此不作任何能力宣稱）**

- **Notion MCP**（`mcp__Notion__*`）：connector 讀回 `connected: true`、`enabledInChat: true`，工具在 deferred 清單裡。**我一次都沒呼叫。** 依本機分工紀律由 Codex 操作；Notion 狀態一律以 Codex 回執為準，**待同步不降格成已交付**。
- **Google Drive MCP**（`mcp__Google_Drive__*`）：同上，讀到設定，未呼叫。
- `fire_trigger`：未呼叫。既有紀錄說它拒絕 agent 觸發 UI 建立的任務，**本輪未重測，不重複宣稱**。
- `Artifact`：本輪未建立或更新任何 Artifact（今天非週三，步驟 7 不適用）。
- `device_stage_files`／`device_commit_files`：未呼叫——本輪所有寫入都直接在掛載資料夾內完成，沒有上傳下載。
- `Claude_Browser__*`／`computer_*`／`claude-in-chrome`：未呼叫。
- `Workflow`／`Agent`：未呼叫。

**明確不在本 session（不是「帳號不支援」）**

- `project_read`／`project_write`：`ToolSearch` 回 no matching。**兩個每日台股任務的 prompt 內文寫著要用它，那是那些任務執行時的環境，不能推論成本 session 可用——我沒有這樣推論過，也不會據此宣稱能讀寫 Projects。**

### 12. 本輪其餘狀態

- **EP53 整稿骨架已重做**，v2 未通過 Codex 反證，v3 見 [驗證檔](cowork-autonomy-validation.md) 第八節；舊第四、五節已標「已取代」，原文保留供追溯。撤回的四處超譯與一處自造原則逐條列在 8.1。
- **今天（9/10(Thu)）`--mode status` 回 `SKIPPED`／`read_only: true` 是正確的**，`--episode auto` 已自動跟到 rollover 後的 ep54。**沒有偽裝成週五，沒有動 registry、原件或 ASR。**
- **`auto` 跨集風險** Codex 已採納，將由 Code 在 workflow 修成 guard 與後續 write 皆用 exact 本輪 ep，且不放鬆 hash 保護。**我不在 VM 改工具。**
- **EP53 staged 三檔 SHA 本輪前後不變**：`13e2d4fe…`／`f74fda6b…`／`08955fd1…`。

### 13. 01:22 手動 Run now 的原生讀回（2026-09-10(Thu) 01:28 CST ／ 2026-09-09T17:28Z）

Codex 於 Desktop 按 Run now 做冷啟動。**我用原生 `list_triggers` 獨立讀回同一任務的回執，與其自述一致。**

| 欄位 | 01:23 讀回 | 01:28 讀回 | 判定 |
| --- | --- | --- | --- |
| `last_fired_at` | `2026-09-09T10:34:03.313349Z` | **`2026-09-09T17:22:28.876606Z`**（台北 01:22:28） | 新增一次執行 |
| `last_run.status` | SUCCEEDED（9/9 10:34Z 那次） | **SUCCEEDED** | — |
| `last_run.fired_at` ／ `finished_at` | — | `17:22:28.849Z` ／ **`17:22:40.412Z`** | **全程 11.6 秒** |
| `last_run.session_id` | `cse_01PeW7B4U98hYQfgnoDusmcW` | **`cse_0132sHrHpsf2U2HJvrHA2uhj`** | 新 session |
| `cron_expression` | `30 8,10 * * 3,5` | 同左 | **未動** |
| `next_run_at` | `2026-09-11T08:33:22.726925016Z` | 同左 | **未動** |
| `updated_at` | `2026-09-09T17:17:18.004703Z` | 同左 | **未動**（Run now 不算修改） |
| prompt ／ `folders` ／ `model` ／ `permission_mode` | 短入口 1,980 bytes ／ exact 路徑 ／ Opus 5 ／ auto | 同左 | **未動** |

**11.6 秒只是原生排程欄位的時間差，不能拿秒數推論實際內容或完整 session 耗時。** Codex 另從該新 session 的實際回覆讀到掛載根、兩份 current 規範、EP54／2026-09-11(Fri) 與非錄音日 SKIP；本機 EP54 仍只有原來的 deliverables.json，原稿與 registry 識別未變。這些實物才支持「冷啟動與跳過分支已驗」，**沒有驗到週五全稿或 Notion 交付**。不以原生 SUCCEEDED 或執行秒數替代交付證據。

**仍未發生的驗證維持不變**：2026-09-11(Fri) 16:30／18:30 那一輪，在沒有逐條追加指令的情況下，能不能自己走到 `SELF_REVIEWED_DRAFT`。手動 Run now、人工 kickstart、自然 Scheduled 三者分開記。

### 14. v3 來源與角色核對已完成

Codex 指出的一處事實錯誤（景碩把股價收黑當成載板報價回落）與一處角色錯位（「月營收沒拆先進封裝」從封裝搬到了組裝）**都成立，已直接改在骨架裡**；我照要求通讀 v3，自己再抓到三處同類（日月光法人合計不等於外資、緯創不由毛利推定全部警戒、聯傑 −12% 的出處是 `sector-board.json` 不是稿）。逐項見 [驗證檔](cowork-autonomy-validation.md) 第九節。**沒有再排新骨架，也沒有新增規則。**

現行 `editorial-method.md`（2026-09-09 17:25 版）第一問已改成「開場問什麼、正文如何答、結尾留下什麼」，明文允許先答再深入、不要求製造懸念，並直接禁止「把同一比較拆到另一條產業課的前後才講完」——**那正是 v2 的病**。第 8.4 節第一問已依現行原文重答，我上一版關於「兩個收束點」的自我辯護撤回。`cowork-workflow.md`（17:20 版）第 46 行已鎖 exact 集號並要求取得 guard 後再核對 registry，`auto` 跨集風險已由 Code 端解掉。

**本輪最終狀態**：EP53 staged 三檔 SHA 自始至終未變（`13e2d4fe…`／`f74fda6b…`／`08955fd1…`）；registry、原件、ASR、Notion、持倉、calls、課程進度一律未動；本輪寫入僅 `review/` 下三個檔。

## Codex 收尾讀回（2026-09-10(Thu) 01:32 台北）

- **分工確實執行：** 真 Claude Code Round4 獨立重驗 Firstory、查出前集逐字稿缺件；Round5 對 Cowork v2 做整稿反證，證明五個區塊相對次序未改。另一個 Claude Code 實作 EP54 manifest 與前集銜接。原文留 workspace `.tmp/cowork-autonomy-20260909/claude-{friday-readiness,outline-counterreview,friday-continuity-fix}.md`。Cowork 自己寫 v3，Codex 再查來源；第八、九節目前已把 ABF 問答放回對帳單、封裝另有收束，且修正股價／產品報價、法人合計／外資、資料限制所屬產業的混用。這是骨架與來源校準完成，不是下一集可錄稿或已聽校。
- **主責也修正：** 最初要求一定展示一次自我推翻，是 Codex 的不當驗收設計，容易讓自審變成表演；取消這項要求。現行方法只驗具體問題、證據、處理與下一驗法。自審四問第一問已改為開場／正文／結尾，允許先答再深入；沒有新增一套評分表。使用者主責偏好已收進 workspace AGENTS.md 六條短紀律。
- **原生保存與冷啟動完成：** 同 task 的 Instructions 已經 Desktop Save→重開 Edit 全文比對（僅末尾換行被 UI 去除），Cowork 原生再次讀回 updated_at=2026-09-09T17:17:18.004703Z。Run now 由 Codex 在 01:22 操作，沒有改 cron 或假裝當天是週五；新 session 的實際回覆與本機結果核對為 SKIP。沒有新增第二個排程，也沒有修改其他台股日更任務。
- **裝置条件：** 此原生任務明示 Requires this computer、只在電腦醒著時跑。01:30 後唯讀 `pmset -g custom` 顯示 AC sleep=0、displaysleep=0；本輪未改電源、網路或重啟。電腦／Desktop 仍須可用，不能因此承諾關機後也能讀本機 raw。
- **EP54 已正常換集：** EP53 官方同一 RSS item 的四要件、公開 MP3 SHA 與完整解碼見 `ep53/published-audio-source.json`；先窄改 EP53 published，驗舊 SHA 可由單欄還原，再 dry-run→rollover EP54／2026-09-11(Fri)／previous=EP53。registry SHA `f46a31bbbfb6989ab446ac2f799ce8ebe8fc88fbea91e12e1c12e021e6a7b903`。Ledger 補的是上架對帳，不冒充逐字聽校。EP54 三份週五圖卡的 manifest 已建，沒有宣稱卡片已產出。
- **前集銜接缺件已補：** 公開音檔 19,859,022 bytes、1241.136 秒；用已快取的 mlx-whisper-large-v3-turbo 離線 ASR，未下載新模型；既有 builder 產 `ep53-逐字稿.md`，明標未人工聽校與非母帶。Codex 獨立用真 `resolvePriorActualTranscript` 和正式 registry，唯一命中 `ep53/ep53-逐字稿.md`。只 export 原函式供隔離驗證，無邏輯改動。未校股名、數字及成交不能當歷史預測或交易真值；本輪不做 Notion 逐字稿發布。
- **工程驗證：** 五組相關測試 184／184 通過；其後第一問文案再改，另重驗 staged／writing prepare 六項通過。已安裝 LaunchAgent 的 exact 八格排程與真 launchctl 讀回相符（週四 18:30 備料、週五 15:30／17:30 供料）。這證明設定與既有程式檢查，不等於未來行情已齊。EP53 原稿 SHA `13e2d4fe3dec028aacbef319a0b0ce0c5370b7199840aeb83ea9d55e71a5a6ea`、標題 SHA `08955fd19eda31297a4a4ea565f5921203462f3f845805d4a91a30f564ff897d` 均未變；Notion、持倉、calls、已錄課程進度未動。
- **仍待真事件驗收：** 2026-09-11(Fri) 16:30／18:30 的自然 Scheduled 完整研究→稿→自審、Code 互審與 Notion 交付尚未發生，不標成「全自動交付已驗」；排程目前實際 next_run_at 為 16:33:22（平台偏移）。EP53 ASR 全篇聽校、三份圖卡的實際製作及全部角色的分階段驗收也不能由 manifest 存在代替。既有 checker 對另兩份週五圖卡涵蓋不足已在 Claude 實作報告列明，未把後發圖卡塞進錄前阻擋。

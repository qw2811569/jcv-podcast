# O1-deadline：比較模式的截止備援收口

你是這張工單的真 Codex Cloud 實作者。這是有界工程任務，並非製作新一集。你不是唯一工作者；不要回退別人改動，不要修改其他 lane。

**本人最新更正：今天要錄的是 EP66；EP65 已發布且受保護。** 新功能最後須用 EP66 或其他未錄新集驗收，不能拿已錄 EP65 重開。請明確檢查既有比較意圖能否泛化 episode：若現有只支援 hardcoded EP65，就在交付精確列出 generalize 依賴、入口、所需最小所有權與缺證，供 root 另外整合；不得刪除 EP65 保護、改日期／registry 來偷開新集，亦不得全 repo 重命名。此票局部修補不能冒稱已完成 EP66 比較模式驗收。

## 固定來源與工單額度

- Repo：`qw2811569/jcv-podcast`，Cloud environment `jcv-p3-review`，ID `6ad1968ccfd48191988f35f28ba7b8a8`。
- Source branch：`p3/b3-r2-completion-20261022`。
- 必須先核對實際 checkout HEAD **恰為** `ee1f967dab3a0c369d6616fac52178a30d437eaf`；不符就停下回報原始 HEAD，不 checkout 別的 repo、不借 P4 環境、不自行拉主線或合併他人分支。
- Controller 已在開發 VM jcv-code-dev 核對 physical P3 root、遠端 branch exact HEAD 與 shared-context revision 84 PASS。Cloud 端仍遵守 AGENTS；若沒有主機共用頁，誠實註記，只做隔離 source／fixture 工作，不作 VM／GCP／部署／正式 writer 操作，不假造該頁。
- 此票最多 **1 次實作 + 1 次針對發現的修正**；不開無止盡審查／修補迴圈，不另派子工單，不透過換 namespace 重置任何額度。

## 所有權

只准修改：

1. `podcast/tools/podcast-recording-deadline.mjs`
2. `podcast/tools/podcast-recording-deadline.test.mjs`（可新增同名直接測試檔的必要 case，不改別的 suite）
3. 如需寫交付報告，只能 `podcast/review/system-completion-2026-10-23/cloud/O1-deadline-report.md`。

`ep65-flow.mjs`、`ep65-candidate-consumer.mjs`、其測試與其他 production modules 只讀。若安全修復必須改所有權外檔案，交具體缺口與最小 API 提案，不能越界。

## 必讀來源與已核對現況

讀 `AGENTS.md`、`INDEX.md`、`podcast/INDEX.md`、`podcast/cowork-workflow.md`、`podcast/editorial-method.md`、`podcast/EPISODE-PLAYBOOK.md` 的相關契約。讀上述兩個 owned files，並只讀既有 `ep65-flow.mjs`、`ep65-candidate-consumer.mjs`、`run-podcast-delivery-job.mjs`、`lib/friday-cards-policy.mjs` 及 `lib/research-mainline-job.mjs` 的相關入口。

本地提案 `podcast/review/workflow-optimization-2026-10-23/recommendations.md` 未必在遠端；O1 的精確已授權要求完整附於本 prompt：

- 既有 deadline 在缺正式可錄稿時會另產 `fallback/fallback-draft.md`，自有 `MAX_FALLBACK_ATTEMPTS=2` 與 40 分鐘模型上限，未直接讀 A/B 比較意圖，形成第三條製稿與額外次數的風險。
- 比較意圖啟用時，deadline 必須讀現有意圖／狀態，只回報當前合法 A/B 工作、缺件與下一個既有入口，或在既有合法鏈續接；**絕不可另生第三稿、呼叫 fallback 模型、增加／重置修訂預算**。本票採最小安全的只讀交接即可，不必新增調度平台。
- 現有 `inspectEp65ComparisonIntent({ podcastDir, episode })` 在 `ep65-candidate-consumer.mjs` 匯出，使用 `data/ep65-flow/prearm.json`；回傳 `WAITING_EP65_COMPARISON`、`EP65_COMPARISON_INTENT_BLOCKED` 或 `RECORDED_PROTECTED`，普通無比較回傳 null。它對已觀察錄音 marker 優先，驗 root／host／purpose／ownerReference。可重用，不能放寬校驗。
- `ep65-flow.mjs` 的 `snapshot({root})`、selection／checks 與 existing public entrypoints 是原狀態來源；不要自製可信 state、不吞毀損狀態後降級到 legacy fallback。
- 保留每稿只准一次修改、當版雙 gate、本人確認、原 writer locks、防重跑、current subject SHA／nonce、來源包 proof 與錄完停止。deadline 不可自行選 A 或 B、採用、重畫或同步 Notion。
- **普通未啟用比較的 legacy 行為保留**，不得用本票改掉歷史正常備援流程。
- 主線、圖卡、作者截止各自如實表達；不改任何截止規則。圖卡 **22:00** 後禁止新製作、主線 **23:59:59.999** 前合法發行、模型新啟動 **23:00** 截止都維持。22:30 的主線不能因此新產卡、冒稱三組齊全或改稱 CASH。若相關模組不在所有權內，只驗保留／報告限制，不亂改它們。

## 行為驗收

先以 direct tests 重現缺口，再最小修改。必須測實際 `runDeadline` 的 side effects 與真狀態讀取，不能只驗 schema 或把整個比較判定 mock 成成功。

正例：

- 真 fixture 的比較意圖，分別等待 B、等待互審、等待本人確認：deadline 回報對應的現有工作／缺件，不啟模型，不寫 fallback，不動 A/B state、revision／nonce／selection／原鎖。
- 同版合法狀態仍能沿既有比較／採用鏈接續；deadline 不消耗額度或改寫 proof。
- 未啟用比較的普通 legacy：原有備援成功、重驗、失敗與限次行為照留，既有 direct suite 通過。

反例：

- 壞意圖、毀損／缺少已啟比較 state、安全路徑錯誤，不能退回第三稿或當成可錄。
- 已錄 EP65（含壞意圖或 marker 優先的情境）完全停止，不能重啟模型、改稿、清額度或寫正式成品。
- 舊 subject／nonce、第二次修訂不被 deadline 變成新任務；用現有驗證入口或保全真 fixture 的狀態與 rejection 證明，不能添加放寬條件。
- 22:30 晚發主線只保留既有 deadline 契約，不允許新產卡／三組齊全／CASH。其他 lane 的完整 integration 若本票無法證明，明列缺證，不宣稱通過。

至少執行 owned direct suite `node --test podcast/tools/podcast-recording-deadline.test.mjs` 與合理的既有 EP65 regression（不要為跑測試修改它們）。可使用本地 isolated temporary fixtures，不讀／改正式機 runtime，不觸發模型或外部 writer。

## Done、拒收與回收

Done = 所有權內最小可回收 patch／commit、真正反行為證據、legacy 保留、未改 22:00／23:59 規則、未增加任何製稿額度。

越界、第三稿或額外模型、跳過 current gate／nonce、重開已錄稿、用 schema PASS 充內容／手機／native／formal 驗收，均拒收。

可在 Cloud task 隔離分支 commit 交付或直接提供原生完整 diff；不要 merge 到 source branch、不要 deploy、不要操作 dedicated CI／staging／正式機／Notion、不要寫已錄稿件或更改語意選股政策。最終回覆列 actual baseline、所有變更 paths、commit（若有）、每條測試命令／exit／通過數／skip、已解與未解、針對修正輪次與限制。Controller 以 `codex cloud status TASK_ID` 和 `codex cloud diff --attempt 1 TASK_ID` 回收，root 另行審查／整合；本票不自行宣告系統全面驗收。

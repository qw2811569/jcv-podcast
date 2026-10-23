# Podcast 流程獨立審查（Claude 雲端，2026-10-23）

狀態：審查意見，非已採用規則。來源固定 `ee1f967dab3a0c369d6616fac52178a30d437eaf`（branch `p3/b3-r2-completion-20261022`）；只讀程式與規範，未讀 Pi／主責結論、未執行任何 lane。以下排程與 CI 只代表設定存在，不代表正式環境已運作。

## 1. 最高優先的五個瓶頸

| # | 瓶頸 | 性質 | 依據 |
|---|---|---|---|
| 1 | 週五圖卡 22:00 硬截止早於研究主線 23:59 截止，族群表態卡又依主線結果；22:00 後合法發行的主線，卡片已是 `DEADLINE_MISSED`。現行文件仍寫可接到隔日 02:00，與程式矛盾。 | 觀察（矛盾）＋推論（實際會漏卡） | `podcast/tools/lib/friday-cards-policy.mjs:62-64,86`；`podcast/tools/lib/research-mainline-job.mjs:257`；`podcast/cowork-workflow.md:23` |
| 2 | 主筆每窗一次機會，研究＋寫稿串在同一窗，每段逾時 45 分；checker 退件或子程序失敗就用掉該窗，18:30 是最後一窗。 | 觀察 | `podcast/tools/run-podcast-author-job.mjs:56-57,65-68,614-616,971,1082` |
| 3 | 17:30／18:15 備援稿由另一個 Claude 寫未雙審稿，時間早於 A 的第二窗；A/B 雙稿＋手機選稿上線後，這是第三條稿件路徑，不在兩稿額度與選稿 nonce 內。 | 觀察（時程）＋推論（與 A/B 契約衝突） | `podcast/tools/podcast-recording-deadline.mjs:3-7`；`deploy/systemd-user-formal/jcv-podcast-recording-deadline.timer:8-11`；`podcast/tools/ep65-flow-README.md:14,18` |
| 4 | 新聞只以完整 URL 去重；同一事件不同媒體、Google News 轉址都會留下，事件合併全丟給主筆模型讀。 | 觀察（程式）＋推論（耗研究時間） | `podcast/tools/collect-research-news.mjs:471-478` |
| 5 | 成本收據只彙總 author／delivery／cards；週五主線最多八個付費階段，未見 usage 欄位，B 稿也無收據。重工找不到最貴的一段。 | 觀察 | `podcast/tools/report-podcast-production-cost.mjs:9-13`；`podcast/tools/lib/research-mainline-job.mjs:51-60`；`podcast/tools/run-research-mainline-job.mjs:25` |

次要：產業課綱 25 週安排「尚待逐月核對」，沒有排程更新者，程式只依 air_date 查表、對不上就停（`podcast/cowork-workflow.md:44,67`）；技術與訂單沒有專門 collector，PDF 不 OCR，全靠主筆在 45 分內讀（`podcast/cowork-workflow.md:69`）。

## 2. 責任分配

| 項目 | 程式 | AI | 本人 |
|---|---|---|---|
| 新聞去重 | 正規化轉址、標題相似＋同公司＋同日聚成事件群組，保留全部原連結 | 判斷哪個事件改變主張、補讀原文 | 不參與 |
| 技術／訂單研究 | 收集法說 PDF、營收、法人並列 gap（已有）；標「未讀」頁數 | 讀 PDF、寫訂單與技術判斷，主張附頁碼 | 只回答交易事實 |
| 產業地圖更新 | 課表與 roadmap 比對、air_date 投影、fail closed（已有） | Codex＋Claude 在凍結前修未播課綱並互審 | 改月份取捨才需裁決 |
| A/B 交接 | A 自動 capture；B 收件後驗 SHA、跑同套 gate；額度與 nonce 計數 | B 在 app 內寫三原件 | 啟動 B、上傳 B、手機選稿與確認 |
| 修稿與互審 | 退件綁版本、限次、記用量（已有） | 第二讀、跨模型反證、整合修稿 | 不審稿面字句 |

## 3. 時間安排

現行（設定）：週二／四 18:30、週二 20:30 事前料；週三 15:01、週五 15:30 盤後料；主筆 16:30–18:30、18:30–23:00；備援稿 17:30、18:15；週五圖卡 15:30–22:00，21:00 預警；主線截至 23:59。

Proposed：
- 週五把族群表態卡截止與主線結果對齊：主線改 21:30 自訂內部目標（不改 23:59 合法期限），或族群表態卡在主線晚發時進入有限延長窗（沿現有 `PREPARING/PROMOTED/FROZEN` 收據），二擇一由主持人定。
- 主筆研究段與寫稿段拆窗額度：研究 checker 退件不吃掉寫稿機會（仍守每集上限）。
- A/B 期間，備援稿只在 A 與 B 都沒有可 gate 稿時跑，且輸出標成候選 C 不可選，或直接停用。
- B 稿：雲端 app 沒有可程式呼叫的啟動與回收介面，只能本人手動貼 brief、下載三原件交 `ep65-app-intake.py`。不要寫成自動回收；程式只負責 18:30 起提醒「B 未收件」。

## 4. 三張最小工單（Proposed）

**T1 週五卡片與主線截止對齊（P0）**
- 範圍：`friday-cards-policy.mjs` 窗口判定與 `cowork-workflow.md:23` 敘述擇一修正；沿用現有發行收據。
- 效益：避免合法主線因卡片先截止而漏卡。代價：一個時間判定加測試。
- 正例：主線 22:30 發行 STOCK，卡片狀態可續作或明確 `MAINLINE_LATE`，文件與程式一致。反例：無主線收據時 22:00 後仍 `DEADLINE_MISSED`，不重選股。

**T2 備援稿納入 A/B 契約（P1）**
- 範圍：`podcast-recording-deadline.mjs` 讀 EP65-flow state；有已註冊候選即 SKIP。
- 效益：不產生未雙審第三稿、不搶 guard。代價：一個狀態讀取。
- 正例：A 已 capture，17:30 回 SKIP。反例：A、B 都無稿，仍照原行為推手機並標未雙審。

**T3 新聞事件聚合＋主線用量收據（P2）**
- 範圍：在 `research-news/v1` manifest 加 `event_groups`（不刪文章）；主線每階段寫 `model_usage_history`，成本報表加 mainline lane。
- 效益：主筆少讀重複稿；看得到主線花費。代價：一個聚合函式、一個 lane。
- 正例：兩家媒體同日同公司同事件歸一群，原連結都在。反例：同公司不同事件不得合併；無回執記 unknown 不寫零。

## 5. 反對的表面優化與真正取捨

反對：用新聞篇數或簽名數當研究品質；為了「快」改成每十分鐘叫模型；另建協調器或狀態庫；把 CI 綠燈或 timer active 寫成正式上線；為程式可判定的事（SHA、截止、額度）加人工批准。

需主持人決定：
1. 週五主線晚發時，要犧牲族群表態卡，還是延長卡片窗？
2. A/B 期間備援稿停用，還是保留為不可選的保險？
3. B 稿沒有固定完成時間：要不要設一個「過時就只用 A」的鐘點？
4. 研究深度與 45 分逾時：要給週三產業研究更長的研究段，還是接受較窄的主題？

# Podcast 正式營運規格：Claude 獨立審查（只讀，沒有改任何檔）

**結論**：遲錄不是單一 bug，是三件事疊在一起。
1. 研究跟寫稿都排在錄音日 16:30 之後，T−1（錄音前一天）沒有排模型工作。
2. 上一集逐字稿是研究的必要輸入，但沒有任何排程負責產它。
3. 開發用的工作樹同時也是排程在跑的那一份，製作中途 commit 會讓排程自己拒跑。

EP59（9/30）的檢討已經點名第 1 點，列在「未做」，EP62 又重演一次。

## A. 事故根因表（時間皆為台北 2026-10-09）

| # | 事實（附來源） | 推論 | 需求原本就有嗎 | 缺哪一層 |
|---|---|---|---|---|
| 1 | 週四逐字稿：repo 規範、systemd timer、plist 都找不到。`selectTranscript` 唯一呼叫者是 CLI（graph inbound＝1）。EP61 週三 23:11 上架，週五 12:13 才在聊天中手動跑 ASR，17:15 選定（`77bf7eb`），研究 brief 17:16 才產出 | 研究被逐字稿擋住，這一擋就晚了 46 分鐘 | 有：`episode-workflow.md:37` 要求 T−1 核對上 1–2 集實際逐字稿 | 程式＋接線＋自然排程驗收 |
| 2 | 臨時 runtime 只授權 10/7、10/9 兩天（`run-temporary-vm-lane.mjs:50-52`），週四 preclose 沒跑；EP62 brief 綁的是 `editorial-intake.late-start.json` | T−1 收料其實是固定需求，卻被當成「當天加開」 | 有：`cowork-workflow.md:62` 寫明週二／四凍結 | 接線＋權限（授權只給單日） |
| 3 | 16:39–19:29 之間，runtime 工作樹進了 14 個 commit。各 lane err.log 累計 14 次 `VM_RUNTIME_SOURCE_CHANGED`／`PIN_MISMATCH`（10/7～10/9 合計）。17:05、18:45 各送一次「VM 製作入口待修」，18:30 窗實際 18:47 才開跑 | 在開發樹裡產內容，直接吃掉排程時間 | 無規範 | 接線（沒有 release 隔離） |
| 4 | 每窗只能跑一次（`run-podcast-author-job.mjs:62-64`，`SAME_WINDOW_REVISION_LIMIT=1`）。16:30 窗 17:46 結束時是 `SELF_REVIEW_INCOMPLETE`，之後空等到 18:30 | 窗口設計本身造成 44 分鐘空檔 | — | 程式 |
| 5 | 互審 R1 18:53 REJECT，R2 19:14 REJECT，兩輪用完變 `REPAIR_REQUIRED`（`run-podcast-delivery-job.mjs:968-971`），19:29 改由人工 R062 收尾 | 和 EP59 同型；跑得再快也解決不了被退件 | 雙審是既有規則 | 不是缺層，是最強反證（見 G） |
| 6 | 12:30 本人持倉詢問有送到 Telegram，但標題是「EP62 **圖卡**卡關」（`lib/production-notify.mjs:291-292`，preflight 這條 lane 沒對應名稱，預設成「圖卡」）。全天送了 22 則通知，很多是作者正在跑時的正常中間狀態 | 本人真正要回答的事被埋掉 | preflight 已存在 | 程式 |
| 7 | 系統只會發通知，收不到回覆（查無 `getUpdates`／webhook）。`ep62/holdings-source.md` 是 16:28 手寫的 | 本人回覆只能經由聊天 | — | 接線 |
| 8 | `selectTranscript` 沒有檢查選定者是不是產出方。EP61 `selected_by=Claude`，理由欄寫的也是 Claude 產出 | 「非產出方」只靠自律；是不是同一個 session 無法判定 | 有：`cowork-workflow.md:218` | 程式 |

brief 第 4 點要修正：production tick 裡 cards 和 delivery 是**並行**的（`run-podcast-production-tick.mjs:75` 用 `Promise.all`）。真正串行的是 delivery 內部 Claude→Codex 兩段審查，以及 author 觸發的 delivery 撞鎖時回 75（busy）。

## B. 最小可靠架構

主方案：**正式 VM jcv-dev 原生登入**。jcv-dev 上跑 systemd lanes，模型用本機 `claude`／`codex` CLI 訂閱登入（在該主機自己登入，不搬 OAuth），ASR 用本機 `.venv` faster-whisper。

| | 正式 VM 原生登入 | Mac worker |
|---|---|---|
| 可用時間 | 常駐 | 睡眠、關機就停；`cowork-workflow.md:24` 已把這列為外部條件 |
| 跨機交接 | 不需要 | 要靠 P2 live dispatch，但它還沒驗收 |
| 單一 writer | 用 `writerHost` 綁主機（`formal-vm-runtime` 分支已有，未合併） | 兩台機器都會寫 |
| 風險 | 登入 token 過期、配額用完就整線停 | 本人裝置狀態沒辦法監控 |

Mac 不當備援，因為沒有安全的雙寫切換方式。

**切換前必須具備**：
1. 開發 VM 的 timer 已停用並有讀回證據。
2. `data/` 搬遷後逐檔 SHA 相符。
3. jcv-dev 上 `claude auth status`、`codex login status` 的 native 收據。
4. 新增「auth-health」lane：每天 08:00 跟每個窗口前檢查登入，失敗就通知（proposed）。
5. ASR 用一集真實音檔（約 18 分鐘）實測耗時。現在 service 設 `CPUQuota=100%`，等於只給 1 核，ASR 要另外放寬配額。
6. 本人明示切換。

## C. 消除重複規範、卡死的 gate

**現行**：同一件事分散寫在 cowork-workflow、playbook、程式裡；文件還留著 Mac 路徑（`launchd`、`/Users/...`），runtime 實際已經是 systemd。

**提案**：讓程式成為唯一權威，不另建 registry。
- 每個 lane 匯出 `{需求, producer, consumers, 會擋哪條 lane, 通知 owner, 自然驗收證據}`。
- `tools/render-lane-contract.mjs --check` 從這些匯出加上 timer 產生表格，取代 `cowork-workflow.md` 的「排程責任」敘述段；文件跟程式不一致就判紅。

| 需求 | producer | 會擋誰 | 現況 |
|---|---|---|---|
| 前集逐字稿選定 | 無 | research | 缺 producer，做 D 補上 |
| T−1 preclose | postclose | research | 正式機常駐後補上 |
| 持倉確認 | 本人 | 錄前 | 通知標錯、沒有回收管道 |

雙審、R059、來源與交易真值**都不降級**。只改兩件事：通知分類（作者執行中的中間狀態不推播），以及 preflight 標題改成「本人待答」。

## D. 週四／週六逐字稿 lane（全部 proposed）

時刻：Thu／Sat 09:00、13:00、18:00、22:00（proposed，本人從未指定）。

1. `sync-published-registry.py --proof ep<N>` 用精確集號比對；還沒上架就回 `WAITING_PUBLISH`，到週日 12:00 仍未上架才通知本人。
2. 新增 `fetch-published-audio.mjs`：沿用 EP61 手動做法（直接下載原檔、bytes 要等於 enclosure length、記 SHA），寫出 `published-audio-source.json`。同一個 SHA 就回 `NOOP`。
3. `transcribe.py` 跑 large-v3，同一音檔 SHA 最多 3 次，給獨立的 CPU 配額。
4. `build-transcript.mjs --audio` 產出 `asr_draft` 收據。
5. Codex 用 `launch-codex.sh` 做唯讀判定（要綁 SHA），由程式代執行 `select-prior-transcript --by "Codex:<run-id>"`。同時在 receipt 加 `producer` 欄，`transcript-authority.mjs` 要拒絕「選定者＝產出方」。
6. Notion 走現有的 `sync-transcript-to-notion.mjs`。Notion 沒同步完**不擋**下一集研究，因為研究只需要選定結果。
7. 補登多集逐字稿時從最舊一集開始，但下一份 brief 需要的那集優先。
8. 已選定後如果 RSS 換了音檔：rebind 還沒實作，所以停下並通知，不動 pointer。

失敗通知同一狀態只送一次。權限：只能寫 `ep<N>/published-audio*`、逐字稿檔、`data/transcript-jobs/`；網路只讀 Firstory。

## E. T−1 預寫與量測 SLA

- **T−1 研究窗**：週二／四 21:00（proposed）用 preclose brief 跑 research，產 staged 草稿。錄音日只看 delta：delta 碰到 thesis 相關輸入才重跑研究，否則直接進寫稿；改過的段落走既有的差分重審。
- **週五的限制**：開獎要等錄音日收盤，所以週五 T−1 只能先做第 1、3 段骨架。
- **交易日曆**：T−1 讀官方日曆。前一天是休市日就移到最後一個交易日，或錄音日上午。
- **持倉**：T−1 20:00 第一次問（既有）；錄音日 14:00 還沒回就升級推播（proposed）。照規定不能代填本人交易。
- **訂閱配額**：rate-limit 錯誤要分開記錄，不回退 API。EP62 author 的 CLI 估價約 US$21，只是用量換算，不是帳單。研究那一輪讀了 2,000 萬快取 token，是要先處理的地方。
- **量測 SLA**（還沒有本人核准的錄音時刻）：記錄 T−1 研究完成、`SELF_REVIEWED`、`RECORDABLE` 三個時間點的實際值。

## F. 分期工單

| 期 | 工單 | owner | 驗收 | 回滾 |
|---|---|---|---|---|
| 0（10/13 18:00 前） | 修 preflight 標題與通知分類 | Claude | unit test，加上一次自然 preflight | revert |
| 0 | 審查後合併 `formal-vm-runtime`；正式機只跑釘住的 commit；週三／五 15:00–23:00 不部署 | Claude＋Codex | 窗口內 0 次 `SOURCE_CHANGED` | 停 timer，回開發 VM（需本人同意） |
| 0 | 主機登入＋auth-health | Codex＋本人 | native 收據 | — |
| 1 | D 的 1–8 步 | Claude 寫，Codex 審 | 10/15(Thu) 與 10/17(Sat) 各至少一次自然執行；下一份 brief 綁到選定結果 | 停 transcript timer |
| 2 | T−1 研究窗＋差分規則 | Claude | 連續兩集在 T−1 23:00 前 staged | 停用該窗 |
| 3 | 「不用聊天開發也能產一集」 | 全體 | 一整週週二 18:00 到週六 02:00 對正式 runtime 0 commit，本人只回持倉跟錄音 | — |

## G. 最強反證與待本人裁示

**反證**：
- EP59、EP62 都是在**內容層**被雙審退件。流程再快，品質不過一樣不能錄。
- 我手上沒有 EP62 的實際錄音時間戳，所以無法證明是系統延遲造成晚錄。
- ASR 在正式機要跑多久、訂閱配額的上限，兩者都還沒量測。

**只有這四件需要本人決定**：
1. 週三、週五「可錄」的目標時刻。
2. `asr_draft` 能不能同步到 Notion 公開閱讀版（EP61 README 寫「不能直接同步」）。
3. 要不要開 Telegram 回覆管道，讓持倉確認不用經過聊天。
4. jcv-dev 的切換授權。

## MCP 使用證據

- Project：`podcast-runtime-review`，generation 2026-10-07T14:05:35Z，fast 模式，8127 nodes，排除 188 檔。
- 用過的查詢：`list_projects`（27）→ `search_graph`（runAuthorJob 373-1071、runDeliveryJob 347-941、productionTick 43-77）→ `trace_path`：
  - runAuthorJob both：33 callees／2 callers
  - runDeliveryJob both：44 callees／2 callers
  - selectTranscript inbound：只有 CLI 一個呼叫者
- `check_index_coverage`（14 個路徑）：author、delivery、`build-cowork-brief` 三支是 `metadata_changed`，已改讀當版 source；其餘 `metadata_match`。
- 「沒有排程在跑 ASR」這個負向結論是用 grep 確認的：tools 裡沒有非測試的呼叫者，timer／plist 也沒有提到。

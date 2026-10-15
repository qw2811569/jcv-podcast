建議採「正式 VM 單一 runner＋既有訂閱 CLI＋本機離線 ASR」。主要缺口是需求未接成可自然完成的執行鏈，以及失敗後沒有一致的截止處理。本輪僅讀取與審查，未修改、製作、部署或再派模型。

**MCP 使用證據**

已完整讀指定 skill，實際執行 `list_projects → index_status → search_graph → trace_path(both) → get_code_snippet → check_index_coverage`。

- `podcast-runtime-review`：root=`podcast/tools`，generation=`2026-10-07T14:05:35Z`、fast。查到 `runAuthorJob`、`runDeliveryJob`；both depth 1 分別為 **33 callees／2 callers、44／2**，包含模型呼叫、來源摘要、通知與採用。
- Coverage：author、delivery、build-cowork-brief 為 `metadata_changed`；實際 transcription engine 被排除；其餘 `metadata_match` 僅是 best-effort。均以當版 source 複核。
- 全 repo `jcv-podcast-temp-review` generation=`2026-10-07T03:37:38Z`；設定、狀態、review 原件多為 `not_tracked`，已直接讀取。未刷新索引；負向結論均查 source，沒有把 graph 查無結果當成不存在。

**A．事故根因**

| 已驗事實與來源 | 判定／缺層 |
|---|---|
| [工作流程](/home/chenkuichen/app/jcv-podcast/podcast/episode-workflow.md)已有錄前、圖卡、錄後要求；[臨時 runner](/home/chenkuichen/app/jcv-podcast/podcast/tools/run-temporary-vm-lane.mjs)的十項 lane 不含音檔／ASR，目前啟用九項、當日到期。 | 既定需求；缺端到端程式、接線及自然驗收。 |
| [RSS 對帳](/home/chenkuichen/app/jcv-podcast/podcast/tools/sync-published-registry.py)只更新發布事實；[ASR](/home/chenkuichen/app/jcv-podcast/podcast/tools/transcribe.py)與 builder 已存在。所查部署範本沒有週四／六串接。 | 缺排程串接；不能稱轉錄能力不存在，也未證明正式端權限齊備。 |
| [author](/home/chenkuichen/app/jcv-podcast/podcast/tools/run-podcast-author-job.mjs)限播出日窗口；timer 為 16:30／18:30。 | T−1 收料不等於提前寫稿；缺預寫階段。 |
| [tick](/home/chenkuichen/app/jcv-podcast/podcast/tools/run-podcast-production-tick.mjs)可並行 cards／delivery，但共用 production lock；delivery 審查實際串行。 | 鎖範圍與長工時可能拖延；尚須量測，不能直接判 CPU 是根因。 |
| EP62 最後讀到 author=`SELF_REVIEWED_DRAFT`、delivery=`REPAIR_REQUIRED`、兩輪已用；[第二輪原件](/home/chenkuichen/app/jcv-podcast/podcast/data/delivery-jobs/ep62/round-2/reviews/codex-review-2.json)確有排序尺、事件版本及個股外推問題。 | 包含真實內容缺陷；不能全歸咎 gate。較早 preflight 的本人輸入提示不證明目前仍缺，也不證明未錄。 |
| [authority](/home/chenkuichen/app/jcv-podcast/podcast/tools/lib/transcript-authority.mjs)要求 exact-byte 選定；既有權威不可直接重綁。 | 保護合理；缺受控 revision 接線，改 pointer 不能補救。 |

[EP57 修補](/home/chenkuichen/app/jcv-podcast/podcast/review/ep57-production-latency-repair-2026-09-23.md)與 [EP59 檢討](/home/chenkuichen/app/jcv-podcast/podcast/review/ep59-opus-max-three-line-closure-2026-09-30.md)已處理若干鎖、提示與通知問題；測試成功仍未閉合週期自然交付。

**B．最小可靠架構**

主方案由正式 VM 持有唯一 P3 runtime，訂閱 CLI 走既有 launcher；ASR 使用本機已備妥模型。Mac worker 作備援：睡眠、斷線會破壞排程保證，須有 heartbeat、失聯截止及同 task／SHA 去重。

切換前須驗服務帳號原生登入、非互動重啟、訂閱配額耗盡時停止、禁止付費 API 回退、P1 顯式唯讀路由、Notion 權限與通知收件證據。OAuth 不搬端；不依賴尚未驗收的 P2 live OAuth，也不操作個人 Web UI。`cost_usd` 僅用量估價；登入方式不證明額外付費已關閉。容量先在測試端量測，再另案部署。

**C．消除重複規範與卡 gate**

以既有 contract／`required_inputs` 串起：

`需求錨點 → producer 原件／SHA → 消費者 → 阻擋 lane → 工程 owner → 通知 → 自然驗收`

例如前集實錄缺選定，阻擋 research；修復交 transcript lane，不能一概要求本人處理。規範保留單一權威，其餘入口引用；每集方法快照繼續凍結。

保留雙審、R059、來源雙證與交易真值。現有差分審可沿用；研究、事件或來源變動必須重建同版證據並重審。事件 canonical 已升格時，須受控 revision，同步 research、稿件與簽字，禁止只改一處消掉錯誤。

**D．週四／六錄後鏈**

**Proposed**：07:00 查 RSS，07:30／09:00／12:00 有限重查。延遲上架保留 pending 並通知，後續每日有界補查；backlog 從既有 registry 與缺收據推導，不能只處理當前集。

精確集號、GUID、pubDate、enclosure 同項核對 → 下載暫存、驗可解碼並算音檔 SHA → 離線 ASR → builder → 非產出方檢視 exact bytes、選定 authority → [現有 Notion 程式](/home/chenkuichen/app/jcv-podcast/podcast/tools/sync-transcript-to-notion.mjs) → 下一集來源凍結。

同音檔且有效收據完整即 NOOP；半途失敗從缺階段續跑。ASR 最多兩次，模型缺失立即停，不臨時下載。維持 `asr_draft`，不假稱人工聽校；公開音檔不冒充錄音母帶。既有 authority 遇新音檔先停並通知。Notion 使用既有 append-only、頁面映射及 readback，保留本人編輯；選定者須真實分離，不能只填另一個名字。

**E．提前製作與 SLA**

**Proposed**：T−1 20:30 完成研究與預寫；錄音日只補必要行情、新聞、R059、事件與持倉差分。連假依官方交易日曆決定實際交易日與資料截止，不套固定減一天。

真持倉輸入截止暫提 12:00；缺完整性標示 unknown，不能造交易或宣稱沒交易。輸入齊備後以 **45 分鐘完成可錄版＋Notion readback** 為量測目標，累積十集再評估 p95；30 分鐘無進度升級工程 owner，90 分鐘未完成通知本人原因與預估時間。這些是交付目標，不是本人已批准的錄音時刻。

訂閱限制時排隊、停止並通知；維持既有兩輪上限，不自動重設、不偷回退 API。來源差分必須觸發相應重審。

**F．分期工單**

| 工單／owner／檔案 | 相依、驗收、回滾 |
|---|---|
| ① Claude 定內容契約；Pi 接 producer／阻擋責任，修改 workflow、brief builder。 | 先統一 current／legacy；缺件各有工程去向；回復版本與原快照。 |
| ② Pi 建 transcript job，沿用 RSS、ASR、builder、authority、Notion 工具。 | 依①；驗延遲、跨集、NOOP、離線、分離選定；失敗保留原件，停新 timer。 |
| ③ Pi 改 author／delivery／tick，Codex 跑驗收。 | 依①；驗 T−1、差分、鎖競爭、限额與截止升級；以功能開關回原行為，保留收據。 |
| ④ Codex 接正式路由與 systemd。 | 依②③及另案授權；先測試端，再正式；回舊 service/config，禁止雙 writer。 |
| ⑤ 三方驗收自然營運。 | 不開聊天也完成一集；週四、六各至少一次 timer 自然觸發，留 journal、各階段 SHA、選定者、Notion readback 與通知證據。手跑不能替代。 |

不另建 registry、課表、簽核帳或萬能 agent。

**G．最強反證與本人裁示**

最強反證是：目前已有模型 guard、來源凍結、差分審與真實跨模型退稿。因此「全部重寫」或「放寬 gate」都缺乏依據；新方案也必須證明訂閱登入可長期非互動運作、完整音檔 ASR 不拖累錄前交付。

真正需本人裁示只有：正式營運接線授權及各端原生登入安排、錄前交付截止時間、週四／六 proposed 排程。程式缺件、重試、鎖與證據串接由工程負責，不再全部轉成本人待辦。


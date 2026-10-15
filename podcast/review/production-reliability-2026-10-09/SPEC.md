# 韭菜之聲：零新增模型 API 費用的正式營運規格

日期：2026-10-09；時區：Asia/Taipei。狀態：**工程規格提案；簽收狀態見MUTUAL-REVIEW.md，尚未部署／自然排程驗收，不覆蓋既有製作契約**。本文件只規定未來工程；歷史觀測時間與本輪互審狀態分開記錄。§12細化前文工單與狀態，衝突處以§12的提案設計為準，不改現行程式行為。

## 0. 結論與成功定義

不重做一個萬能 AI agent。把現有節目工具接成「固定製作服務＋既有訂閱 CLI＋離線 ASR」。AI 研究與寫稿只是受限工序；程式掌管日期、來源、版本、續接與通知。正式製作不能依賴主持人在開發對話裡逐步催辦。

成功不是「寫完規範」「tests PASS」「timer active」，而是：

1. 沒有開發聊天，仍依 registry 的週三／週五集型製作並交付當版可錄稿與 Notion 讀回。
2. 週四、週六會自行查公開音檔、產逐字稿，並完成下一集需要的非產出方權威選定；沒上架會列待辦，不靜默漏掉。
3. 主持人只須提供無法從來源推得的交易事實、必要的方向裁決與錄音／發布授權，不負責接線、解鎖或拼資料。
4. 每項承諾都有 producer、consumer、owner、失敗去向、期限與**自然執行證據**。
5. 不使用新增付費模型 API、usage credits 或自動加購。訂閱配額不足必須明報，不能承諾零費用且無限供給。

本規格不是今日 EP62 的救稿指令，不修改已錄／已發布事實。

## 1. 稽核範圍與已知事實

共用環境頁 revision 5 已 check PASS；目前為 P3 開發工作樹、host `jcv-code-dev`。正式主機職責依共用頁，本輪沒有正式主機 live 查驗或部署。

| 發現 | 證據 | 正確解讀 |
|---|---|---|
| 現有 runtime 是當日臨時用途 | `.podcast-local.json`、`tools/run-temporary-vm-lane.mjs`、`review/vm-temporary-runtime-2026-10-09.md` | 日期不符回 EXPIRED；10/10 00:00 expire timer。不能以延長日期取代正式版本 |
| 現有臨時 lane／timer 沒有錄後音檔／ASR 工序 | 上述 runner 的 `lanes`、`deploy/systemd-user/` 全部 timer／service、相關 trigger 原件 | 有轉錄工具，不等於週四／六的端到端排程已接通；本結論限定本 repo 查覈範圍，未宣稱所有遠端／Mac 都不存在 |
| 主筆僅在錄音日的 16:30、18:30 windows 執行 | `tools/run-podcast-author-job.mjs` 的 AUTHOR_WINDOWS 與日期／slot 判斷 | T−1 有收料，不代表 T−1 研究／預寫已實現；必須改 producer/consumer，不能只把時刻寫早 |
| 雙方審查仍有串行依賴 | `tools/run-podcast-delivery-job.mjs` 的 Claude review → Codex review → Claude final review | Codex 讀 Claude memo，再作獨立反證；不是兩份盲審平行。不得把平行方案當現況 |
| 圖卡與 delivery 工作平行，但 parent 持共同 production lock | `tools/run-podcast-production-tick.mjs`、`lib/production-lock.mjs` | 圖卡 lane 還可能透過共同鎖延後人工 repair；需要拆資源／鎖邊界的工程驗證 |
| EP62 發生實質退稿 | `data/delivery-jobs/ep62/claude-initial-{1,2}.json`、`codex-review-2.json` | 相對排序尺不一致、事件帳與口播不同版、單家公司推論整族羣；不是全部 gate 都多餘 |
| local latest 不全是即時真相 | EP62 preflight `checked_at=2026-10-09T04:30:00.827Z`，delivery 兩輪狀態另存 | 12:30 的 OWNER_INPUT_REQUIRED 不可當晚間仍缺交易確認的證據；需比對當版來源與新回執，不倒填舊成功 |
| 訂閱登入可用 | 本輪 `claude auth status` 為 claude.ai / max；`codex login status` 為 ChatGPT | 不是正式主機可用證明，也不是 usage credits 已關閉證明 |
| 證據與 gate 有歷史版本／索引限制 | 下方 MCP 紀錄 | 圖譜只用找結構，來源當版 bytes 纔是事實 |

2026-10-09 20:53 左右用正確的 user bus 唯讀查到 10 個 `jcv-podcast-today-*` timer，包含 expire；沒有修改或啟停服務。第一次沒有 user bus 的 `systemctl` 失敗不算排程未運作證據。

### 根因分層

- **已證明**：臨時開發 runtime 與正式常駐接線未同一驗收；錄後自動鏈在本 repo 缺入口；研究／寫稿太晚才開始；有版本一致性與研究尺度問題到審稿時才發現。
- **結構風險**：巨大規範含 current、legacy 與舊機器路徑，模型容易將參照變成 blocker；重試次數用完後主要靠 Code 人工接回，沒有完整營運值班責任。
- **待量測假說**：CPUQuota=100%、模型用量、共鎖、ASR／render 競爭是否造成瓶頸。禁止未測就加 VM、改模型或刪 gate。
- 主持人在開發環境要求內容是環境接線的輸入條件，不是系統可以反覆漏做既定需求的理由。

兩方審查後補驗：`data/vm-runtime/logs/*.err.log` 確有 `VM_RUNTIME_SOURCE_CHANGED`／`VM_RUNTIME_MANIFEST_PIN_MISMATCH`，包含 author／release。開發檔與執行檔共用，使保護性拒跑成為實際製作障礙。**解法是 release 隔離，不是取消 manifest 檢查。** 實際延遲分鐘數還需逐次 job／log 時序對帳，本規格不採用未完整重建的因果估計。

另查到 `renderNotification` 將非 delivery/mainline/calendar 的 lane 名稱預設為「圖卡」；需補 recording-preflight／本人待答分類，避免交易問題被包成圖卡卡關。原件：`tools/lib/production-notify.mjs`。通知節流不能壓掉本人待答、deadline 或失敗送達。

## 2. 成本契約：subscription-only

### 2.1 可以怎麼呼叫

正式 runner 呼叫現有 `launch-claude.sh --local <brief>`、`launch-codex.sh --local <brief>`；不新增模型 HTTP API、不自行抽 OAuth token 當通用 API。公開 RSS／官方資料來源／Notion 既有程式的資料 API，不是本規格禁止的「新增模型 API」。

正式服務帳號在**正式執行端自己的入口**登入已訂閱 CLI；不從開發機搬 `.credentials`、OAuth、API key、session 或原 queue。部署前確認供應商允許該個人使用情境；不共享訂閱給其他人／租戶、不用 Web UI 抓取繞限額。

### 2.2 強制前檢與禁用項

每個模型 child 啟動前留不含祕密的 receipt：provider、CLI version、實際登入方法、模型、policy version、允許的訂閱模式。以下均為新工程要求：

1. dedicated worker 環境拒收模型 API key／bearer override、API base URL、cloud-provider／gateway 路由與 `apiKeyHelper` 等會改計費來源的設定；不能只 unset 一個 key 就稱安全。
2. Claude extra usage／usage credits、fast mode 的另計費功能不得啟用；不調高 spend limit、不買 credits。若 CLI 無法機械證明帳號付費選項關閉，留本人設定的非祕密讀回證據，狀態為待確認，不能宣稱已達零新增費用。
3. 訂閱限額／登入失效：記 `SUBSCRIPTION_LIMITED`／`AUTH_REQUIRED`，按 provider 可取得的 reset time 延後，沒有時間則有限重查；不中途換到付費 API。
4. 同一輸入版本已完成就零新模型呼叫；同版 Notion／下載／通知故障只重試相應程式。
5. `total_cost_usd` 是 CLI 估價，不等於帳單；報表分列「訂閱用量／估價」「已證實額外費用」「未知」。不把未知寫 $0。
6. 原有每集自動輪次上限維持；禁止 `--repair` 或改版重置成無限輪。人工修復能否再消耗訂閱額度須有具名權限與 episode-wide 統計，不以「不花 API」當無限重工許可。

官方資料於本輪讀取：
- [Codex authentication](https://developers.openai.com/codex/auth/)：ChatGPT 與 API key 是不同登入方式。
- [Claude Code authentication](https://code.claude.com/docs/en/authentication)：多種 credential source 有優先序，訂閱 OAuth 不能保證覆蓋 API key／provider 設定。
- [Claude Code costs](https://code.claude.com/docs/en/costs)：Pro/Max 有用量限額與另購 usage credits；usage/cost 數字不是 invoice。

本輪兩個 reviewer 透過既有 wrapper，用訂閱登入並移除常見模型 API override；**帳號額外付費設定尚未讀回，不能保證本輪實際新增帳單為零**。不再加第三個模型供應商。

## 3. 正式架構與唯一製作責任

### 主方案：正式 VM 原生訂閱 CLI worker

```text
正式排程／監控（程式，不叫模型）
  ├─ T−1 收料／研究交接 → Claude 預研究／預寫
  ├─ 錄音日必要差分 → 主筆整稿 → 現行互審 → full recording gate
  │                                           → Notion 讀回 → 通知
  ├─ 圖卡／正式研究發行（各自完成線、獨立低優先資源）
  └─ 週四／六 RSS backlog → 下載 → 離線 ASR → builder候選
                              → 非產出方選定 → 下集 brief
                                             └→ 公開版審查／授權 → Notion讀回
```

選這條是為了不依賴 Mac 睡眠／Desktop／人工開對話，也不把尚未驗收的 P2 live OAuth dispatch 當前置。**正式 VM 訂閱登入尚未驗收，因此只是建議主方案，不是已可上線。**

P3 擁有自己的 content、runtime 與 receipt；P1 資料與 P2 launcher 以顯式 host config 路由到已部署版本。不得寫外部 checkout；launcher 的 subscription-only 防護由 P2 owner 修改／驗收，P3 不越權窄修外部 scripts。正式 release 只攜必要工具與可信歷史／原件，不全量複製開發 `.tmp` 或未提交工作樹。

**既有候選先複審，不重做：** 本機已有 `formal-vm-runtime` 分支，本輪讀到 tip `624412f`，包含 `deploy/systemd-user-formal/`、writer-host／mode 防護與 runner 測試。它是候選，不是已合併／已部署證據。R07 先驗此分支的需求差距、source pins、訂閱策略、移轉與自然驗收，再決定沿用哪些改動；不另造功能重複的正式 runner。正式執行的 code release 與開發工作樹分離，製作窗不原地改 runtime code；內容／state 仍需依合法 writer 正常更新，不把「不可修改 code」擴成「稿件不能修」。

### 備案：Mac 訂閱 worker

僅當正式 VM CLI 登入／使用條件無法成立，才選既有 Mac worker。正式 scheduler 提供有界、SHA-bound 任務；worker 回傳有界產物、timeout 與身份／版本證據。Mac 可睡眠、斷網、未登入，因此需 heartbeat 與無 worker deadline；部署既有 dispatch 前先完成真 live task 驗收。這條有更多接線，**不是今天的預設補救**。

同一集同一 lane 只有一個 writer。切換 worker 主機必須暫停舊 writer、確認整個 child group 已結束、對齊版本後才恢復，不能兩機「備用」併發寫。

### 狀態模型：沿用，不另開 registry

沿用 `episode-registry.json`、`data/*-jobs/<ep>/latest.json` 及既有錄音／發布／transcript 收據。可以增加 ops/readiness 投影，但它只引用原件，不成為第二份 authority。

對主持人顯示五條獨立線：可錄稿、Notion、圖卡、實錄逐字稿、公開發布。每條附當版時間與連結；「已錄保護」不等於錄前審查曾 PASS，「ASR 草稿」不等於人類聽校。

## 4. 固定節奏：提前做研究，不偷用未來資料

以下時刻／SLA 是**建議驗收目標**，未獲本人批准，不冒稱既有錄音約定：

| 時點 | 工作與輸出 | 未完成如何處理 |
|---|---|---|
| 週二／四 18:30 收料 | 既有 preclose raw；下一集來源及 prior transcript debt 清單 | 缺上集權威／事件帳當晚通知工程 owner，不等錄音日 |
| T−1 收料驗過後 | Code 完成既有題目／研究交接；Claude 預研究、預寫不依賴當日收盤的章節 | 時間／來源不具事前性就明留 late-start，不補假 preclose |
| 錄音日 09:30 | 前集、官方交易日曆、provider auth／配額、磁碟、必要持倉輸入 ready check | 只問未確認新交易，一個問題；不把舊裁示再問一次 |
| 錄音日 12:30 | 研究比較標準／事件條件先審、預稿與確切剩餘差分 | 同期間比較或主題缺口先修上游，不留給整稿後才發現 |
| 盤後必要來源就緒 | 週三 R059 第一段當日投影；週五正式開獎所需期末價／事件結果 | 必須等的資料明列；不等圖卡、shorts、完整 release |
| 必要來源就緒後 90 分鐘 | 目標取得當版 full recording gate PASS＋Notion 讀回 | 60 分鐘風險通知、90 分鐘違約通知，具體 lane／owner／下一步 |
| 確定的錄音目標前 60 分鐘 | 主持人收到「可錄」或單一真停點 | 不用 23:00 才發現兩輪已耗盡；不降低真實資料／審稿門檻 |

### 必須改程式的地方

- 現有 author 僅 air-date 同日；需加入明確 **T−1 preparation phase**，輸出 staged／預研究而不是 recording-ready，記真實來源截點。
- 上游規劃與正式主筆責任不改。預稿只能承接已交接題目，不能讓 Claude 借提前工作自行重排課表。
- 盤後差分依受影響段落重整、重簽；當日必要公開市場來源不可以 T−1 預稿代替。週三 EP≥62 R059 保留；Friday 原窗口與主線發行規則保留。
- reviewer 在研究交接先抓「同期間／同尺」「證據能否支持排序」「事件條件是否已發生」「一家公司是否被擴成整族羣」。這是提早發現，不新增另一份籤核帳或代替最終互審。
- 保留 Claude 第二讀、Codex 跨模型反證、最後互讀與 full recording gate 的現行順序。真平行審查會改 existing receipt/order 契約，列後續待決提案，不作首波必要條件。
- 連假先驗 TWSE／TPEx 官方交易日曆，錄音日照 registry；休市不自動停播、不偽造當日 row、不任意取消週五選股，依既有 v3 的首／末交易日窗口。

## 5. 週四、週六錄後自動化：必須交付的完整鏈

### 5.1 排程與 backlog

提案：週四／六 08:00 起始、每 30 分鐘檢查到 12:00；起始未上架只記 `WAITING_PUBLICATION`。有明確預期集卻超過窗口，12:00 發具名提醒；之後每 2 小時檢查至當日 22:00，翌日／下次服務啟動做 overdue backlog reconcile。所有時刻須本人確認。

不是用 active episode 抓「最新一集」。依 registry 掃已排／RSS 可證且尚欠 transcript 的 exact ep，保留跨集 backlog；限制作業併發以免拖慢錄前。週四／六是假日仍跑。停播／cancelled 則按 registry 明確 SKIP。

systemd `Persistent=true` 可補一次漏跑，但**不能取代 backlog**。重啟時由 runner 計算欠件，補跨日只跑錄後 lane，不觸發原有 today-only 錄前 job。

### 5.2 狀態機與冪等

```text
研究來源線：WAITING_PUBLICATION → RSS_PROVEN → AUDIO_VERIFIED → ASR_RUNNING
  → ASR_DRAFT_READY → AUTHORITY_REVIEW_PENDING → RESEARCH_SOURCE_READY
公開閱讀線：READING_REVIEW_PENDING → READING_APPROVED
  → NOTION_SYNC_PENDING → NOTION_READBACK_VERIFIED
```

任何步驟另可回 `RETRY_AT`／`REPAIR_REQUIRED`；這些是 proposed 錄後 job 狀態，不冒充現有實現。

1. 同一 RSS item 精確命中 `EP.<N>｜`、guid、pubDate、enclosure。沿用 `sync-published-registry.py` 的驗證語意；`--proof` 只回 URL hash，下載需從**同一份已驗 RSS bytes**解 enclosure，不拿另一輪「最新 URL」拼接。
2. 下載 `.part` 到 bounded directory，限制 scheme／host／redirect／size，禁止 private-network SSRF；真解碼、duration、bytes、SHA 驗過才 atomic rename。HTTP 200 不代表有效音檔；音檔 provenance 沿用 `published-audio-source.json`，標公開版非母帶及廣告限制。
3. 同 ep＋audio SHA＋engine/model/prompt/corrections digest 是 ASR 工作 identity。完全相同且 receipt 完整為 NOOP；新音檔／新模型需新 version，不覆寫已選定前集 transcript，不抹掉人工修正。
4. 沿用 `.venv`＋`tools/transcribe.py`＋已部署離線 Whisper 模型；不使用雲端 speech API。首次下載／模型完整性在 staging 做，正式依 pin；無模型／依賴就 `REPAIR_REQUIRED`，不在錄製日安裝。
5. 沿用 `build-transcript.mjs --srt … --audio …` 產稿、timing、receipt；明標 `asr_draft`，數字與股名不因機械 PASS 變真值。ASR timeout 先測完整真音檔後設定，不能拿一秒靜音 witness 訂 SLA。
6. 非產出方讀 exact transcript bytes、來源 receipt 與必要疑點，透過現有 `select-prior-transcript.mjs` 選定。`asr_draft` 可合法作研究脈絡來源，仍不能宣稱已聽校。選擇者不可是產出方或自己代簽；預算／身份不合則 pending，通知工程 owner。該選定需在下集 research 凍結前完成。**現有函式只驗 selectedBy 非空，並未機械保證產出／選定分離**；R03 要綁實際 producer/reviewer run identity 與 exact-byte review receipt，不能只比較「Claude／Codex」兩個字串，也不能追改 EP61 舊事實。
7. 研究可消費的 ASR 與可公開閱讀的逐字稿是不同門檻。`ep61/published-audio/README.md` 明說未逐字校對不能直接公開同步；預設 ASR 完成只供本機／研究。**不得因 authority 選定成功便自動同步未校公開逐字稿。** 經既有適用內容審查／授權後，才指定本集既有 Notion page ID，先 dry-run/live fetch 核對作者修改，再由既有 podcast sync 程式窄寫、讀回；沒有 page 不新建第二頁，記待修。補 `readback_at` 與當版 projection／remote hash；留未知 blocks 與作者修改。Notion 待審／待同步不阻擋已合法選定來源供下一集 research。
8. 下集 brief 只消費已選定的 exact bytes。新 ASR 版本不自動換 pointer；rebind 未實作時停下，若要新增 controlled rebind 另建工單與授權，不能手改 authority。

RSS／下載傳輸失敗每個 ep/version 共最多三次呼叫（首次＋兩次重試，等待5／15分鐘；30分鐘為升級提醒而非第四次呼叫）；ASR process failure 自動重試最多一次且不覆蓋成功版本；外部頁面 drift、來源／SHA 損毀、身份衝突零盲重試。未上架屬於等待，不算下載失敗次數。通知另有獨立有限重試；transport接受不等於本人已讀或工程已承接。

## 6. 規範減量：每條規則接到正確工序

不刪資料誠實、交易真值、來源 SHA、雙審與公開授權。首波建立「既有需求接線矩陣」，放本規格附件，只有 pointers，不再抄規則全文：

| 固定要求 | producer / consumer | 阻擋線 | 驗收 |
|---|---|---|---|
| 週三／五固定單元、口吻 | 主筆 staged → writing checker／delivery | 錄前 | 當版全文互審＋recording gate |
| 週三 R059 當日市場回顧 | 共用投影 resolver → brief／writing／gate | 錄前必要來源 | 正常與休市／late-start 負例 |
| 本人交易事實 | 既有 holdings source／signoff →稿／gate | 涉及持倉的錄前 | 已確認事實、不把缺回覆當沒有交易 |
| 圖卡及正式主線 | card／mainline jobs →各自 gate | 自己的 release lane | 成品及同版簽名；不反灌錄前 |
| 原生 Artifact | 原生能力 →獨立回執 | Artifact 自己 | pending 不阻擋錄音 |
| 週四／六音檔逐字稿 | 新薄 runner →現有 ASR／builder／authority | 錄後；authority 欠件阻下集 research | 自然排程、exact 來源與非產出方選擇 |
| Notion／通知 | 既有同步／send 程式 →讀回／送達回執 | 各自交付線 | 不是 child exit 0，也不是 review 自述 |

每條現有 gate 必須有適用集型／cohort／lane、輸入、失敗 owner 與動作。只屬排版／風格 review 的項不得默默升級 error；要改變已裁定的 hard gate，列明確裁示，不能藉「優化」擅改。

歷史／過期路徑只留歷史入口，不再注入每輪完整正文。brief 沿已綁定方法快照、role→path 索引和受影響條款提供上下文，疑點回讀原件；不新建競爭 authority、不修改消費中的快照。

**已存在的固定需求不叫臨時加碼。** 新要求先分類：舊規範漏實現／程式 bug／新需求。只有第三種才評估新 scope；前三種都留出處、owner、驗收狀態，不以「已寫文件」關單。

## 7. 可靠性、期限與值班責任

- 錄前優先，圖卡與 ASR 低優先獨立資源池；ASR 同時最多一個。併發模型數量以配額與實測定，不全量三方參與每個步驟。
- 拆 production lock 前先畫所有共享寫入（canonical、receipt、Notion、state）並負例測試。模型可在只讀快照工作；最終採用與外部寫入仍短鎖＋版本 compare-and-swap。絕不按 lock 年齡刪除／搶鎖。
- stale lock：先比 PID＋啓動身份＋process group／主機；foreign host／identity 不明零自動接管。保留證據、具名交工程 owner。未來 fencing 若無法跨舊 runner 保證，則先維持人工確認。
- service timeout 與 child timeout 都有限，超時等整個 group/cgroup 終止才釋鎖；只看到直接 child exit 不夠。監控不拿 producer 鎖，即使 production 卡住仍能通知。
- 日常狀態必須顯示 observed_at、輸入版本、last success、due_at、retry_at、lane owner、next action。陳舊 preflight 要標 stale；health 200 與心跳不能代表稿件可錄。
- deadline 前主動升級給**工程值班 owner**；只有真正的本人交易／公開承諾／方向裁決才問主持人。不能寫「交 Code」卻沒有實際收件與承接回執。
- 配額不足且必需 reviewer 缺席時，按既定邊界誠實延期／通知；不得把同模型新 session 當跨模型簽字或沿用舊 PASS。

## 8. 分期工單與回滾

「P3 owner」指本 repo 工程主責；Claude 負責內容側複審、Codex 負責來源／版本／營運反證，Pi 負責測試與文件一致性。P2 launcher 工作另派 P2 owner；同模型不冒充獨立簽字。

| 工單 | 修改範圍（現有／擬新增） | owner／相依 | 完成證據與回滾 |
|---|---|---|---|
| R01 固定需求盤點／現況看板 | 本附件、既有 receipt 的只讀 ops projection | P3；先做 | 不同 lane 紅燈不互蓋、陳舊 state 負例；移除投影不影響 authority |
| R02 subscription-only worker | P2 既有 launcher／preflight＋P3 provider policy | P2＋P3；R01 | API override／helper／cloud route 拒絕、訂閱限額、額外付費關閉證據；回滾停模型派工，絕不回 API |
| R03 錄後薄 runner | 擬 `tools/run-podcast-postrecord-job.mjs`／tests；複用 RSS／ASR／builder／selection／sync | P3＋Claude複審；R02 | 下節全部負例、真實音檔 staging 鏈；停 timer 保留版本／receipt |
| R04 提前研究／預稿 | author job、brief／handoff及對應 tests | P3＋Claude；R01 | T−1 真實截點、錄音日受控差分，R059及Friday窗口不退化；關閉 prewrite 不刪除當前作品 |
| R05 共享鎖／資源隔離 | production tick、production-lock、systemd service | P3＋Codex；R01 | 圖卡／ASR慢或失效不拖 delivery、雙 writer 負例、真實崩潰恢復；恢復舊鎖模式暫停競爭 lane |
| R06 Notion及通知收據 | 既有 sync／notify，補明確 readback_at／來源綁定 | P3；R03 | remote drift、作者修改、發送失敗可續接，不能重叫模型；停止外寫保留 pending |
| R07 正式 release／cutover | 擬正式 runtime entry、systemd production units、host config及runbook；不改臨時 runner混充 | 環境主責＋P3；R02/R03/R06 | 測試 VM 真部署、原件歷史可重驗、雙 host sole writer、目標主機 native receipt；回到已驗 release，未結束 lane 不換writer |
| R08 兩週自然營運驗收 | `review/` 具名 receipt/index，不新增規則引擎 | P3＋兩方複核；R07及R04/R05/R06完成 | 四次週三／五稿件、至少各一次週四／六研究來源鏈；公開阅读線按授權另驗，失敗不補假未來結果 |

首波優先 R01→R02→R03/R06→R07：先補真實遺漏的錄後鏈與正式接線，這一階段只承諾「常駐runtime＋錄後研究來源」。R04/R05逐一在 staging 驗過並滾動交付；兩者及R06通過後才进入R08，宣稱完整無開發聊天的錄前製作。不得把首波切換成功說成整套節目改善已完成。

R01 同批納入已查實的 preflight 通知分類與正常中間狀態節流；R03 納入 producer/reviewer identity 驗證及 ASR 公開同步門檻；R07 以現有 `formal-vm-runtime` 候選為起點複審，不承諾直接合併。每項子工單都要有負例與自然回執，不能以「已列規格」結案。

### Release 清單

pin code commit、依賴鎖、模型／prompt、P1/P2 host config 和可信歷史證據；runtime state、音檔／raw與 receipts 單獨備份／恢復。先在 staging 可控目錄建立必要原件與主機自己的登錄，不搬祕密或整份開發 queue。測試前與恢復後覈對 content hashes；正式不做安裝／build／模型下載實驗。

切換當天：暫停舊 production timers → 等子程序全停 → 備份狀態與 writer identity → 部署已驗 release／host config → 重驗原件和單 writer → 受控 live job → 驗外部讀回／通知 → 開正式 timers。需要獨立部署授權，本輪未執行。

回滾不覆寫外部頁面／已發佈事實；先停新派工再確認子程序結束，回既有已驗 code，沿 durable receipts reconcile。備份恢復不能讓同音檔重複轉錄或重放已完成發佈。

## 9. 驗收不能省的負例與自然證據

### 機器／隔離測試

1. RSS最新不是目標集／重複同前綴／未來 pubDate／缺 enclosure／超時。
2. enclosure redirect到內網、僞mp3、截斷、磁碟不足、中斷 `.part`。
3. 同 SHA NOOP、新 SHA不覆蓋舊 authority、重啓補 backlog、不重新消費已完成 Notion版本。
4. ASR無模型、OOM、超時、空SRT、疑似廣告／數字識別；只記草稿，不補假聽校。
5. 產出方自選被拒、選定 SHA drift、選擇 receipt有而pointer缺的受控續接、未實現rebind不偷改。
6. Notion page缺失、作者修改、unknown blocks、讀回時間缺失、網絡半途斷。
7. API key／helper／cloud provider優先序、auth失效、訂閱額度到頂；付費回退調用次數必須爲0。
8. 圖卡持鎖／ASR高負載不遮蔽deadline通知；child還活不能釋鎖；兩機同lane不雙寫。
9. R059正常／休市／來源ready後消失，Friday遇週五休市，取消集、跨日重啓、late-start。
10. 研究／口播／事件帳不同版被提早報出；相同問題重試不消費新輪次，真實內容修訂重籤當版。
11. candidate→root receipt錯path、缺covered provenance時parent拒選unknown；首次無root source也能經新job輸入產稿，existing不同root source不回退／不覆寫；job音檔／SRT／public source binding漂移、缺廣告限制、symlink／越界均拒絕。
12. SELECTING前journal含exact重試參數，selection orphan／pointer先落而sidecar未落可零模型續接；換reason／selected_by／subject、sidecar drift必拒。選定後root receipt覆寫／刪除由新job consumer guard偵測，不能只靠legacy readAuthority；newjob journal遺失不得降級legacy。首次無root source安裝後voice必仍排除上架音檔廣告、reading projection來源正確、md的source連結不落空；public metadata刪除／drift後重跑全歷史corpus仍EXCLUDED＋GAP，不反向變eligible。voice GAP只補voice。
13. 普通bare CLI選定新job不得繞guard：prefix缺但root receipt automation stamp存在，或已達pinned cutover集數，仍走newjob嚴格檢查；prefix／stamp build-id不同、job資料遺失即修復。有效live SELECTING回pending且擋消費；journal壞／逾時／child死後reconcile失敗才REPAIR_REQUIRED。pending亦照原deadline提醒，不永遠默等。
14. 歷史公開集沒有transcript receipt也受voice保護：cutover前實查inventory的ep52等集移除／改動root source metadata後仍EXCLUDED＋GAP；md有同集public-source引用但metadata缺時亦排除，不把沒收據當自錄母帶。inventory必用真實查核的ep／metadata SHA，不補猜音聽／來源；切換移轉含此inventory與原件，兩端hash對帳。

修改相關代碼後跑既有 `npm run test:podcast-runtime`，新增gate再跑negative fixtures；完整suite與自然排程分開記。這輪是文檔／調研交付，**未聲稱這些新功能或測試已經PASS**。

### 自然驗收證據包

必須由約定排程自身觸發，不以手動 Run now替代：timer事件時間、job_id、當集exact來源／SHA、階段時長、模型用量／登錄模式、selected authority、Notion remote readback、通知送達。週四一次、週六一次，且至少一集沒開開發對話也完成錄前。

建議兩週統計：準時交可錄稿比例、必要來源就緒到交付時長、第一次實質審查通過率、人工救火次數／原因、逐字稿欠件年齡、重複模型呼叫數、配額阻塞、通知失敗。目標四次錄前都達批准deadline、週四／六無靜默漏件、API／credits調用0；未達就保留 failed case／工單，不用平均數掩蓋單集遲交。

## 10. 尚需本人裁示的最小清單

1. 正式主機部署授權與「正式 VM 原生訂閱 worker」方案；未驗證登入前不上線。
2. 週三／五最晚希望幾點拿到可錄稿、週四／六錄後起始時刻；本規格90分鐘／08:00是提案。
3. 訂閱達到上限、必要審查仍未完成時，接受延期／暫停的通知規則；若要改雙審門檻須另案明示，不隱含在本次授權。

若希望未逐字人工校對的 `asr_draft` 也自動送到 Notion 閱讀頁，須另外明示允許的標示與審查門檻；預設不外送，因此**不需要等這項裁示才能實作音檔下載、ASR與下集研究交接**。Telegram 回覆持倉的專用通道是後續選項，不作首波正式接線的前置，且須另驗身份、episode及防重放。

不再詢問已經固定的節目單元、既有周四／六需求、每集是否要Notion；它們按既有出處實現。

## 11. 三方審查與 MCP證據

父方 Pi 已執行 Verify tier：`list_projects`、兩project `index_status`、`search_graph`、`trace_path(runAuthorJob,both,depth=1)`、exact paths `check_index_coverage`，再讀現行 source。

- `podcast-runtime-review`：generation `2026-10-07T14:05:35Z`；author/delivery metadata_changed，source fallback；production tick／RSS sync／ASR wrapper／builder／authority／selection metadata_match。fast排除188檔，不能作全repo無功能的負向證明。
- trace：runAuthorJob 33 callees / 2 callers，包含 deliveryInputs、resolveAuthorWindow、callModel；graph只輔助導航，現行code爲準。
- `jcv-podcast-temp-review`：舊generation `2026-10-07T03:37:38Z`；本輪refresh aborted_previous_preserved，未冒稱刷新成功。

另外兩方的真實輸出與MCP使用說明落在本目錄；第一輪綜合裁決見 `REVIEW.md`，後續交換／修訂／同版簽收見 `MUTUAL-REVIEW.md`。Pi與Codex是同模型側，不冒稱三獨立模型簽字。最終簽收必須綁相同SPEC原始bytes的SHA；設計簽收不是正式功能或內容品質保證。

## 12. 互審補強：可直接實作的接線契約

本節全部為新工程要求。命令／狀態名稱是提案，不能當現有功能。變更各工具時保留legacy呼叫與原件，新增負例，不以手動搬檔／改SHA代替實作。

### 12.1 builder候選、首次升格與版本保護（R03）

分開兩個cache identity：
- ASR：episode、音檔SHA、engine與依賴版本、模型檔manifest、prompt／辨識參數digest。
- builder：SRT SHA、builder與實際依賴版本、asr-fixes、speakers、drop-cues、keep-repeats、gap-recovery、published-audio-source、recording-corrections的SHA／缺席標記。以實際receipt欄位及傳遞依賴驗，不能只hash兩個檔。

改修正表只重跑builder，不重跑ASR；只補Notion／通知更不重跑這兩步。NOOP必須同identity且所有對應output hashes完整相符；輸出缺件／drift不是NOOP。

下載及ASR也使用immutable job root，不只隔離builder。新音檔按audio SHA存job資產、SRT與prompt／engine輸出按ASR identity存job；P3 transcribe wrapper新增有界output-root契約並驗實際engine所有寫入位置，不假定現有engine已接受新參數、不偷偷將輸出回寫ep第一層。已選定root的原音檔、SRT、published-audio-source及其原件同樣零覆寫；新版本僅保存在job。first-install若需對既有legacy source建立binding，journal列清楚來源path／SHA與ownership；未知或不同root source先停止對帳，不能先換來源再宣稱稿沒變。

現有builder直接寫root五份產物，無`--out-dir`。R03先抽可測的render/build函式或新增明確bounded output參數：讀真實episode原件，輸出到`data/transcript-jobs/<ep>/<build-id>/candidate/`，禁止symlink／越界；候選階段不呼叫會改root的post-transcript voice。完整產物與manifest在候選內一次驗過，從原音檔／SRT一路可追。

**新job builder輸入亦需改接：** 新入口（提案`--job-manifest`）顯式讀parent manifest綁定的job音檔、SRT與published-audio-source，逐項驗episode、path／SHA／bytes、公開版非母帶及廣告界線，不回退讀root舊來源。job音檔限核准job root，禁止symlink／越界；legacy入口維持原驗證，不能把目前`--audio`的ep-dir限制直接放寬成整個filesystem。新job缺source metadata、關鍵廣告限制或binding漂移即REPAIR_REQUIRED，不能因現有builder把缺source當optional而產出無廣告標示稿。candidate與首次root receipt皆保留實際job來源identity，轉接只改output path，不把來源假報成root原件。

同一job封存實際採用的修正表／episode control bytes及其original-path→snapshot SHA mapping，build以綁定snapshot為有效輸入，不邊渲染邊讀可變root。工具依賴綁immutable code release／model manifest；後續合法改全局修正表／升級工具只產新build版本，不使歷史已選定版被目前root input漂移誤判，原音檔／SRT與輸出則仍按原job證據驗完整。

為相容現有authority只認ep第一層，首次升格使用既有檔名：`ep<N>-逐字稿.md`、timing、collapsed-cues、shorts-candidates與`transcript-receipt.json`。不把候選子目錄／新副檔名當成已被既有consumer接受。

**root舊讀者的公開來源也必須接通：** 首次升格時若root沒有`published-audio-source.json`，以exclusive create安裝job綁定的同bytes副本，列同一journal並驗SHA；已有相同版本驗後保留，已有不同／未知來源停止對帳而不覆寫。這是第六件必要首次產物，不只是五件transcript檔。來源音檔仍可存immutable job root；此metadata副本讓voice的上架廣告排除、reading projection的來源／廣告標示，以及md既有`${ep}/published-audio-source.json`引用不失效。copy只補首次缺件，不自動更新已選定版；consumer guard也驗此root metadata SHA，voice／reading不得因只讀root而失去job廣告界線。

首次升格流程：取得該ep錄後writer鎖→重驗候選與root ownership→寫PREPARING journal、保存目標期望hash→以exclusive create／同版續接寫入產物→receipt最後寫入→校驗所有hash→journal COMMITTED→才列為可選候選並啟動selection。所有相關candidate列檔／brief入口新增未commit保護；不讓半套root被選走。若中斷只能依同journal驗已寫bytes後補缺，任一不同就停止，不能覆蓋本人檔案。

**receipt path轉接：** 候選receipt的outputs指向job root，不能原樣搬到ep root。commit前產新的root-addressed v1 transcript receipt：outputs path使用現有canonical相對路徑，sha／bytes由實際首次安裝檔驗過，來源identity仍指向保留的原件；在job manifest明列candidate→root mapping、兩receipt SHA與同一build-id。root authority列候選時必須認covered asr_draft及有效provenance，不能選unknown繞過錯path。candidate receipt保留不改；每項首次source binding也經同journal完整性檢查。legacy v1 receipt與已選定根檔不追補。

post-transcript voice在COMMITTED後才另執行，維持既有衍生候選用途／不自動升格詞庫。voice失敗只記自己的GAP及補跑receipt，不使已合法研究authority倒退、不重ASR／builder，也不改selected bytes。

已有有效authority時不自動覆寫任何root transcript及來源receipt；相同版本直接讀回選定結果，新版本只保存在job candidate並回`REVISION_REQUIRES_REBIND`。沒有authority但root已有未知／人工版本同樣停止並具名對帳。controlled rebind仍另案，不阻首次自動鏈完成。

selection任務由parent產生producer-run／reviewer-run lineage，審閱者只交stdout判定與exact input／output SHA，parent驗後代執行既有selection CLI並讀回authority。兩個run不同仍不夠：reviewer不可在producer ancestry或可寫候選工序中，角色／run identity須來自launcher觀測而非任意`--by`字串。這是可信工作區的程序證據，不冒稱OS／密碼學隔離；P2若尚無可驗的唯讀worker邊界，改用實際非產出方人工核對，pending不假稱自動成功。

**v1相容與聽校真值：** 現有selection欄位是封閉集合，R03不在既有v1收據塞producer／run欄位。新增機器審閱證據放`data/transcript-jobs/<ep>/<build-id>/selection-review.json`，綁producer／reviewer觀測與輸入SHA，parent驗過才執行v1首次選定；側錄選定收據SHA及authority generation。新job驗收必須同時驗此sidecar與既有authority，歷史v1不追補、不被新側錄要求判紅。尤其**模型審閱不得傳現有`--review-evidence`參數**，該參數會升為human_reviewed；新ASR job維持有provenance的asr_draft，unknown僅是legacy真實狀態，不擅自升格。只有真正人工聽校、綁同SHA的證據才可使用現有人工參數。若未來schema v2，另加向後相容解析與明確migration，不倒改歷史bytes。

首次自動選定另有SELECTING→RESEARCH_SOURCE_READY job journal。pointer已落地但sidecar尚未綁選定SHA的crash，只在selected SHA／bytes與reviewed subject、producer lineage全部相符時補記sidecar，不重叫模型／不另選一次；不同即REPAIR_REQUIRED。首次auto transaction期間，downstream brief維持pending直到sidecar與authority讀回一致；這是新job的guard，不回頭要求歷史v1補證據。完成後才解除guard，voice另走獨立衍生receipt。

呼叫selection CLI前先durable存完整exact參數：path、SHA／bytes、reason、selected_by、review_evidence（機器固定null；真正人工聽校則保存exact evidence path／SHA）、build-id、reviewed subject／reviewer output SHA與producer lineage。orphan續接重放這組原參數，不重新編reason或再問模型。首次auto已ready後，下集brief每次消費仍驗job manifest／sidecar／selection、root transcript receipt與public source metadata的既定hash及產物coverage；root receipt刪除／覆寫即BLOCK＋REPAIR_REQUIRED，不能因legacy readAuthority只驗selected bytes便放過。這是newjob guard，不重驗合法已變動的全局修正表、不追補legacy原件。

**辨識新job不能靠journal是否存在：** 凡此runner產生候選的首次選定（含人工非產出方fallback），由parent將selected_by寫成`p3-postrecord/v1:<build-id>:<reviewer-run-id>`並在sidecar存實際principal／run觀測。此前綴只負責路由新job guard，不當身份證明；身份仍驗可信launcher／人工證據。讀v1 selected_by有此前綴（或畸形此前綴）即走嚴格newjob檢查，缺manifest／journal、錯build／run一律REPAIR_REQUIRED；sidecar未完成依後述live SELECTING例外回pending，其他缺件才repair，不能降級legacy。沒有新標記且符合後述cutover歷史範圍的v1維持原讀法，不回改selected_by。reserved namespace只由parent建立，啟用後新runner不得用普通名稱規避此標記；搬遷／還原／回滾缺newjob資料的負例必測。

為防工程owner照舊錯誤訊息直接跑bare CLI，candidate與root **transcript receipt**新增可選`producer_job={schema_version:"p3-postrecord/v1",build_id}` stamp，build時就綁入並在首次receipt SHA凍結（不改closed selection欄位）。新consumer只要見prefix、stamp任一或畸形標記就走newjob guard；prefix與stamp的build-id皆有時必相符。新job缺prefix不能只補字到既有selection，而是REPAIR_REQUIRED、走parent受控修復；新候選／未選定錯誤訊息改指向parent人工流程，不建議bare selector。

production config另必填並pin `postrecordGuardFromEpisode`（依cutover實際首個新錄後target確認，不從latest猜），該集及以後不論marker是否遺失均要求newjob證據；較早但有prefix／stamp也同樣要求。沒有任何新marker且早於cutover的歷史v1維持原讀法。此配置是驗證政策，不是第二份選擇authority；cutover盤點既有有效selection避免回溯套錯，調整需release／config重新核准，回滾保留同一界線，不為通過驗收改值。

有效SELECTING journal且來源完整、parent／child仍在批准timeout內運作時，consumer回PENDING並阻消費，不把預期尚未寫完sidecar叫REPAIR_REQUIRED。journal缺失／壞掉、身份不符或timeout後reconcile失敗才repair；live／dead以process觀測與既有group處置驗，不靠鎖檔年齡。兩種狀態都不放行，deadline與缺ACK升級不被pending抑制。

voice每次重跑歷史corpus，對自動newjob先過consumer guard；已知公開音檔的歷史集也不能因root metadata遺失而變成主持人語料。由既有transcript receipt的public binding／已驗來源識別公開集，檢查root metadata存在且匹配既有source SHA；缺件、drift或無法確認原有公開來源時該集EXCLUDED並記GAP，不提取用詞、不自動升格詞庫。歷史metadata無可驗binding時保守排除，不追補本人音聽事實；這是衍生分析保護，不改legacy authority pointer或選定bytes。

歷史ep52等沒有transcript receipt，不能只靠上段receipt路由：R03／cutover實查現有`published-audio-source.json`，把驗過的episode／metadata SHA inventory凍結進release釘住的production設定；此inventory只標記已知public來源，不選transcript、不是第二份authority。inventory列到的集即使root metadata被漏搬／刪除也維持public分類，缺件／drift一律EXCLUDED＋GAP。md中同集`published-audio-source.json`來源引用行亦作保守public標記，metadata不在或無法驗則排除，不假稱已證實audio身分。新增已驗public來源在下次release/config pin更新inventory，不在正式任意改；新job仍有stamp／cutover guard，因此不等待inventory更新才受保護。移轉前以原件SHA逐件盤點，缺既有inventory／證據不啟用正式voice工序，不補造歷史receipt。

此guard作用於下游研究／公開consumer，不阻parent bootstrap：保留現有v1 core readback作selection／orphan internal使用；新增consumer helper包core＋newjob檢查，相關brief／實錄resolver及自動公開同步入口改用helper。parent先由core驗首次pointer與exact參數、補sidecar並標READY，再用consumer helper最終讀回；不向模型暴露繞過guard的旗標。core讀回不宣告研究ready，僅供受控transaction續接；consumer不可退回core放行。如此pointer先落的中斷仍可repair，不會因sidecar尚未綁完而形成循環依賴。

研究來源ready獨立於公開閱讀ready。公開版審查必須綁exact文本與來源、標明未校疑點及廣告界線；任一未獲允許的數字／股名疑點不直接公開。未授權ASR自動同步時，頁面狀態為pending，已合法選定的研究來源照供下集。只更正公開閱讀版不得無聲替換已凍結研究authority。

### 12.2 T−1 preparation與air-date正式交接（R04）

新preparation只接受registry已明列的exact planned/in_production ep、air-date、slot與既有題目交接。沒有合法target／前集來源先記缺口，不能從目錄猜集號、假造witness或跳過rollover規則。

T−1輸入用途明標preparation，存`data/author-jobs/<ep>/preparation/<input-id>/`：驗過preclose、選定前集transcript、既有題目／課表、方法原件及持倉已確認版本各綁SHA／bytes。只產預研究、可預寫章節與remaining-input清單，不產當日market claim、完整Friday結果或可錄簽字；**不寫root source-freeze、method-snapshots、official research/writing brief或Friday canonical pair**，不可把缺air-date市場的preparation偽裝成完整official research brief。方法hash只記preparation receipt，與正式方法快照區隔。

air-date必要來源就緒後，走現有正式handoff／brief builder與methods/source-freeze，並加入受控採用preparation的lineage：比對T−1方法及全部實際採用來源；未變可重用exact證據，變動列diff與受影響章節／主張，方法變動也須再判適用。未採用的候選不全量重算。正式方法版以此次合法正式freeze為準；preparation方法不同則相關內容必須重評，不把昨日快照無聲塞進當日manifest。正式brief全部required_inputs仍須過原check；preparation摘要不取代原件。週三R059市場與Friday正式開獎結果必須由當日合法producer補齊，缺件就WAITING_SOURCE＋deadline，不借昨天資料放行。

來源READY後下一個tick即可啟動air-date author，不再以16:30／18:30作最早開始門；保留日期／slot／錄完保護及最晚停止時間。原窗口限額轉成episode-wide計數，**包含preparation與當日修訂**：author最多6次模型呼叫（原兩窗各最多research＋writing＋一次revision的上界）；delivery仍最多2輪、每輪最多3次呼叫；cards仍原兩輪上界，mainline按原policy計，不用換phase重置。正式實作須比對原policy及所有call sites；若原實際上界更低採低者，不擴額度。純prepare／Notion／通知重試不扣模型輪次。15:10來源齊全就不能空等16:30，但已用完episode預算照實升級，沒有自動第三輪review。

現有Friday pair producer不覆寫已存在的不同canonical。首波preparation不升格事件pair，當日合法research／writing才升格；這仍無法解決已升格後寫稿修訂的不同版，因此完整R04必須實作同ep未錄／未發布的受控pair revision：持writer guard、驗old pair及source baseline、封存舊bytes與簽字→暫停相關consumer→驗新pair／research／稿各自一致→PREPARING revision journal→成對替換及重綁受影響brief／review→COMMITTED後重跑完整錄前gate。

官方research brief已消費後，現有builder／freeze不能直接重寫。新增controlled-revision入口只接受parent持有的revision transaction及舊SHA，封存舊official brief／source-freeze／method manifest／staged review，產新brief與manifest lineage、相同方法snapshots可重用但manifest綁新brief SHA；source-freeze與其消費者同批切到新revision。其讀入期間一律受同transaction保護，不能拿一個手動CLI旗標繞過immutable檢查。方法／主題等需要本人裁決的改動仍守原規範，普通編輯修訂不新增人工審批。

Crash recovery只能完成同transaction或恢復verified舊版整對與整套brief／freeze；consumer在PREPARING或無法確認commit時BLOCK，不讓一半新一半舊被消費、不先刪canonical、不touch mtime製造事前性。新accepted簽字必須綁新subject，舊簽字僅封存不重用。已錄stop marker／binding即拒絕此路徑。此工程屬完整R04，不假稱R07首波已具備。

### 12.3 subscription-only放行條件（R02）

provider policy只在已證實以下全部成立時放行：允許的provider CLI／模型版本、該主機當前原生訂閱登入、effective credential路由非API／cloud／gateway、extra usage／credits及另計費模式已關閉、CLI非互動可用。任一unknown或衝突回`COST_POLICY_UNVERIFIED`，零模型spawn；不是先跑再算費。證據須綁帳號識別的hash、worker設定digest、讀回時間與政策版；不儲存token。計費證據記`evidence_kind=machine|owner_attested`與實際讀回原件／日期，人工讀回不可報成機器保證，沒有關閉證據就是UNKNOWN。有效期限為配置，預設24小時，登入／設定／版本變更立即失效，過期先重驗；人工設定證據不能宣稱能偵測遠端在有效期內偷偷變更，故部署前仍需本人維持禁用額外費並以帳單對帳驗證。

模型允許清單與reviewer模式為配置，不在規格偷偷改已裁定模型。配額不足、policy未驗、登入失效都不自動替換模型／買credits／API fallback。限制檢查與一般資料API憑證分離，不因移除模型key破壞Notion／Telegram。完整政策由P2 owner實作，P3每次派工驗有效receipt。

### 12.4 owner、通知與不依賴開發聊天的輸入（R01/R06）

正式host配置必須指定實際工程值班收件端與承接方式，不能只填模型名／Code；未配置不啟用production timers。沿用現有通知state增補incident_id、source_version、due_at、transport_receipt、ack_at／ack_actor、retry_at及resolution，不新建第二份製作authority。通知worker不拿長製作鎖。

同incident的發送共三次、首次＋5／15分鐘重試；30分鐘未獲工程ACK另發deadline escalation，不視為新模型修稿輪。transport accepted僅是送出，ACK須經指定operational入口確認；沒有ACK不能顯示「已承接」。工程診斷／來源補查屬批准playbook才自動執行；改code只能到開發／staging走release，不讓AI在正式runtime原地修程式。

第一版本人交易回覆採有界的P3 operational CLI／檔案提交入口，沿用既有holdings schema與signoff：exact ep、涵蓋到何時、本人確認原文／身份、交易明細或明確「沒有新交易」。parent檢查ep/date／input hash並產accepted receipt，已凍結後有新交易須受控revision，不能默認未回覆=無交易。入口僅允許已授權的本人／操作者，保留真實來源，不由模型假冒本人。具名操作命令提案為`podcast-ops holdings --episode ep<N> --request-id <id> --input <json>`與`podcast-ops acknowledge --incident <id>`；parent依本機授權身份、request nonce／期限、exact輸入SHA驗證，nonce消費後不可跨集重放，規則不接受一般模型任意聲稱本人。

這條是R01需交付的程式能力，部署前須驗本人／指定操作者確實可用的操作端（例如本人現有安全遠端終端）；若本人無法使用這個端，則完整R08前必須包同parser的已授權回覆adapter，不能「未來手機UI」就簽收無聊天成功。首波若仍經Code轉錄，回執明記人工介入，不能宣稱已達完整無聊天營運。核心不以尚未驗收的Telegram webhook或P2 live dispatch為前置，手機端實作另守身份與防重放，不新增逐件審批。

### 12.5 deadline、queue與可驗收完成（R01/R05/R08）

同時量兩個時鐘：本人批准的固定交稿deadline D（端到端）與必要來源ready_at（服務延遲）。未ready仍可能違反D並必須提醒，不能反覆刷新ready_at把遲交藏掉；重大input revision另記影響，不抹去原deadline。D未配置不啟用自動可錄承諾；本提案90分鐘是驗收目標，不是保證或批准時間。

priority固定：deadline監控獨立保留執行資源；內容工作為錄前來源／主筆／delivery＞圖卡／ASR背景，同時最多一個ASR。隊列可在未spawn前延後背景工作，已spawn不任意kill以免留下半寫；需要中止走group termination＋journal。資源預算與單次timeout用staging完整真音檔及稿件實測設定，未量測不增加正式主機配額。

有限timeout工程預設：每次author模型45分鐘，delivery reviewer沿當版`MODEL_TIMEOUT_MS`預設8分鐘，不把author handoff的20分鐘誤稱reviewer上界；獨立author service120分鐘、delivery service75分鐘、ASR service90分鐘、ops tick5分鐘，整個process group/cgroup逾時終止並保留journal，不能只殺直接child。R05切獨立lane service後才使用以上service限額，舊shared tick不得套短timeout誤殺另一lane。實測超出預設先failed／報owner，不在正式自動調大，調整值在staging重驗。同一任務不因重啟重設模型次數或deadline。ASR長到接近90分鐘仍不證明錄前能準時；R08必須跑併發負載與配額耗盡負例。

第一階段cutover驗收常駐／單writer／錄後研究來源；完整R08另須T−1／revision／通知與owner-input、錄前資源隔離全部負例通過，並留至少四次正常節目與各一次週四／六自然來源鏈。外部授權／帳號設定未完成即阻部署，不能拿「設計已簽收」說可運行。

每次最終方案簽收附SPEC_SHA256、design-only verdict、接受／反駁回應及未解重大項。三方同版無P0/P1才稱「規格互審完成」；實作、staging、正式受控讀回與自然排程是後面的獨立完成線。交付先在對話貼可閱讀的結論與待裁示，不再只給local links；Notion規格書外送另核現有程式scope，未授權不冒用節目頁同步器。

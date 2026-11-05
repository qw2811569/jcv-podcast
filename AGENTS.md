# Podcast repo 工作入口

<!-- jcv-shared-context:begin v1 -->
## 共用環境資料（開工必讀）

- 開工先讀 `/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md`：VM、GCP project、帳號、repo 角色／owner 與驗收界線的唯一共用頁（由同目錄 `state.json` 產生，勿手改）；並跑 `python3 /home/chenkuichen/.config/jcv-development/shared-context.py check` 以來源／hash 驗證，非 `PASS` 視同讀不到（見第四條）。
- 讀完先確認 physical cwd（`pwd -P`）、repo ID 與目前 host，再讀本 repo 規則。本入口：P3 Podcast，physical `/home/chenkuichen/app/jcv-podcast`。
- 共用頁只管環境事實，不覆蓋本 repo 的專案規則與領域界線。本 repo 舊文件裡的主機／規格／驗收快照與共用頁衝突時，以共用頁（本人最新選定）為準。
- 共用頁不存在或讀不到：回報缺項；涉及 VM／GCP／部署的操作停下，不憑舊文件或記憶猜。
<!-- jcv-shared-context:end -->

先讀 `INDEX.md`、`podcast/INDEX.md` 與當集 brief。操作與內容規範以 `podcast/cowork-workflow.md`、`podcast/editorial-method.md` 及 `podcast/EPISODE-PLAYBOOK.md` 為準。維持繁體中文、資料日期與來源核對、真實原件互審。

這是獨立的 P3 工作樹，所有節目程式、稿件與 runtime state 都在本 repo。P1/P2 只經顯式 workspace 設定讀取及呼叫；不得修改外部 checkout。模型必須走既有 launcher；憑證留在主機自己的入口。2026-10-30 本人裁示：Drive 候選稿的 Notion 節目頁只由 Claude app 寫，程式只收件存檔與錄前檢查；舊程式寫頁流程不得再作為這條流程的 writer。詳見 R074 及 `podcast/cowork-workflow.md`。不得把 repo 建立、check 成功或 timer active 當作今日稿件已可錄、通知已送達或正式環境已切換。

2026-10-07 的 VM 執行為本人授權的當日臨時用途（歷史紀錄；現行 VM 職責以共用頁為準），正式 VM／Mac 的接線另案處理。重跑不刪鎖、不改已錄／已發布事實，不為通過 gate 補造本人交易。

## 重複裁示與施工續行（本人 2026-10-25）

- 本人對同一類問題已反覆作相同決定時，主控應把裁示更新成持續適用的規範，並同步 Claude 入口；後續先沿用，不因換工單、模型或對話重新問同一授權。不能只回「已記下」。
- 已反覆核准的同範圍有界窄修、Cloud 任務 ERROR 的有界恢復及 Codex Cloud 平行作業，由主控依原範圍、已批准額度與原件派工續作；Claude 同時只允許一個製稿工作。子代理與 Cloud 作者不得自行加開模型、重送任務或跨 owner 改碼。
- 每張任務的明確命令上限、封版後不改版、失敗停該票、原 Pi 覆核與全部驗收門仍保留。未知的舊執行次數不得算成零，不以換票、清鎖、換對話或省測試重置額度；同一根因重複失敗先修根因、工單或工具流程，沒有新的可驗證方案就記阻點、續作其他線，不反覆貼相同工單或把提問當排程器。
- 本人已選 Claude 原生排程＋手機互動、同時單一製稿工作；原三步設定及 Drive 交換驗證已完成，不再要求重做。實際接通、本人採用、手機／通知與正式完成仍以各自原件驗收，不由這些裁示代證。
- 只有真正新增範圍或風險、改變本人明示的硬上限、不可逆操作／正式發布、或必須本人提供的新依賴，才提出新的具體問題；先完成已授權且可獨立處理的工作。Root 自設輪數、傳輸大小或 metadata 格式錯誤不等於本人授權失效。 主控先核原件是否已有真正final，再依[主控傳輸恢復](docs/runbooks/podcast-controller-transport-recovery.md)續原thread完成未交的覆核；不得把自家parser失敗變成本人必須再次核准，也不藉恢復增加source額度。本人後續的明確停止／暫停與更窄限制優先。
- 新增同類裁示時，只補決策、適用條件與出處／現行進度連結；不複製整段對話，也不把舊失敗或待驗收改成通過。
- 主控每次接新要求、切換工作與回報前，先核對 [本次交付看板](docs/superpowers/plans/2026-10-23-podcast-delivery-board.md) 的所有未完成承諾，維持負責人／下一步／驗收原件。新要求不得蓋掉舊交付；稿件完成、工程check或模型READY不能代圖卡HTML／PNG／ZIP實際交付。此項由主控維護，不要求窄票作者跨scope修改看板。
- 多票反覆因共用介面未接、只會拒絕合法流程或正常路徑證據缺漏退件時，主控先對齊 producer→consumer 的單條真正常流程、交接 API 與實際執行環境，再整理下一張具體工單；不靠新增拒絕測試、stub 綠或換票號宣稱問題解決。各票局部修復與整體完成分帳。
- 本人已要求自行到 IG 核對舊圖卡發布版本時，由主控沿既有瀏覽器／公開貼文及發布原件查證。HTTP 限流、空登錄或本機圖版不同，不得轉成再問本人「是否發過／是不是這版」、請重貼網址或重做同一確認；保留讀取受阻的實際證據，繼續查可用原件，未核實就維持未知。本人責備重問不算公開版本確認。
- 本人明確說「我就有發」時，發布事實依本人確認接續本集回顧與圖卡；記真實確認時間及所指母體，不再以缺IG網址、平台圖檔SHA或程式cutoff重問本人。平台獨立查驗與事前已知性另列，不倒填發布／確認時間，也不以此代證native／正式工程門。
- 本人反覆要求清理施工副本（2026-10-26續令）：讀碼／覆核優先讀既有Git物件與具名檔案，不為每個審查複製歷史集數或完整工作樹。已結束副本由主控核原件、現用依賴與程序後主動退休，保留未提交差異及可驗還原資料；清理須回報實際容量，不只新增備份。細節沿 [容量退休流程](docs/runbooks/podcast-storage-retirement.md)，Claude入口同依本條。
- 本人2026-10-26續令：Codex Cloud可多單施工；Codex／Claude／Pi負責審核、持續討論並自行裁定下一步，Claude沿唯一既有對話且節省token。CI在已核資源內平行，GitHub交付與開發容量同步驗收；以24小時內完成、2026-10-28（三）Claude桌面版能真實製作為目標。僅新增關鍵本人依賴或改變明示硬限制才詢問；原話、三方回覆與本輪進度見[桌面交付續作](podcast/review/system-completion-2026-10-26/desktop-ready/work-plan.md)，原票額度與負件不重置。

<!-- jcv-work-order:begin -->
<!-- generated from qw2811569/jcv-agent-bridge:workflow/AGENTS.shared.md; sha256=7c541a36b5c5510e114a862054de1b553b4b6938acd2a6022d5758aca83ae0ef -->
## 共用工單開發規則

規則版本：JCV-WO-20261104-v6。載入驗證碼：WO-74ce1b92。
本段由 P2 `workflow/AGENTS.shared.md` 產生，勿在各 repo 手改。本人 2026-11-04 的風險分級取代一般修改每票互審／固定跨模型或三方評分的通用要求；個別具名領域簽核保留。本人 2026-11-03 的流程裁示優先於舊文件要求常駐主控／lead 轉述的段落；產品功能、領域規則、必要複審、合併及部署保護照原規定。

- 沿用既有 issue／施工清單，工單至少有目標、必要背景、程式位置、驗收、依賴、狀態及短續做紀錄。只存結論與證據位置，不複製聊天歷史；不得另行重企畫產品。
- Intake 來源唯一索引為 P2 [workflow/backlog-sources.json](backlog-sources.json)。執行帳本或可執行 queue 為空時，必回查各 repo 既有清單、全部 open issues／PR（不限 ready-for-agent 標籤）及各任務 Claude 原始交接，不只讀單一收尾對話；空 queue 或 Claude 停工不代表全 repo 無任務。來源未查全須明記缺項，不得報無工作。
- 只有原 source、現行 code、原額度、owner、依賴及必要審查／scope 查清且可開工的項目才可 admission 為 ready；open issue 不等於可派。已修未關 issue 記 skip 與既有 commit 證據；待審、外部依賴、未 triage 分別記明原因，不硬塞 ready。沿原 source 保留累計額度／用量、重試次數及短續做紀錄，不因換票或 session 歸零。
- Intake 僅沿既有來源核對、去重與補接，不自動解析聊天開票、不重寫 scheduler／FSM、不啟動常駐中控 AI；原功能、審查、scope、名額及重試上限不變。
- 接手先唯讀四個 repo 最新 Claude 對話的最後實質訊息；依訊息時間戳，不用檔案 mtime 或背景 task 通知判完成。只提短結論與原件位置，不整段注入聊天。最新定位索引由 P2 `workflow/claude-status-20261103.md` 提供，舊快照仍需重查。
- 本人 2026-11-03 重申：Claude 停工到週四（2026-11-05），依本人原定安排，本程式不自行恢復。禁止為施工、複審或載入驗證啟動 Claude；必要簽核保留待審，Codex 獨立工作繼續。可用狀態唯一維護於 P2 `workflow/availability.json`。
- 先讀本 repo `.jcv/workflow.json`。透過 `jcv-work-order` 認領，一個開發 AI 同時一張票，在該票獨立分支／worktree 施工；不能私改主工作樹或認領紀錄。
- 本人 2026-11-04 已授權自動領單與執行。已開 Codex session 接到開發／續作要求時，先執行 `jcv-work-order take codex:<本 session ID> <本 repo 的 P1/P2/P3/P4>`；固定程式選單、交易認領與建隔離 worktree，再讀返回的 brief 施工。已有認領就續同票；只讀問答／規則載入驗證不領單，不能冒用別個 session owner。`all` 只用於明確跨 repo 施工要求。
- Pi 的固定排程每分鐘掃四 repo 已建妥的 `ready/retry_wait` 工單，同 repo 依建立時間、跨 repo 輪流；新票不需修改 ID 清單。依賴須原生讀回已合併、重試到期、owner／名額／writeSet 都合格才啟動。沒有可做票就 idle 並留原因，不為填滿名額另造功能。
- 一票交付後，本輪仍有連續施工授權的 Codex 可再執行 take 領下一票；`idle/held` 就保存短紀錄並結束，禁止常駐模型輪詢。`deliveryOnly` 由固定程式續交付、不重開作者。自動 Codex native backend 預檢仍 RED，維持停用；take 只接既有互動 session，不用 bypass 代證。
- 認領、狀態、名額、重試由固定程式與持久交易處理。未知中斷先保留，不因逾時重複派工；重試有上限，換 session 不歸零。
- 審查依 `~/.config/jcv-workflow/installation.json` 的 sourceRoot 下 `workflow/review-policy.md`（JCV-REVIEW-20261104-v1）分級，Claude 暫停前後均適用。L1 純非行為、L2 可驗證的一般局部修改：原必要同 head checks／證據完整時免逐票 AI review；L3 權限／隔離、正式操作、持久資料／核心計算、claim／重試／審查控制及驗收標準變更：保留一次合格獨立 review，原指定 Claude／跨模型／領域門另照原規定。未知或影響不明從嚴，不因只是測試／文件降級。
- intake 記分級理由、scope、分類者與證據，施工者不得自行降級。只有顯式有效 L1/L2 才可空 requiredReviews；既有票逐票核 source／exact head／原要求，沿 classify-review 固定交易保留舊新值，禁止整批清空或重置額度。免審不代表已有人審過，不免 CI／native／原負件與人工合併部署；L2 非阻塞抽查、一位 reviewer 不再找 reviewer-of-reviewer。
- 交付要有 commit、PR、實跑測試及短續做紀錄。必要審查未完就 `pending_review`；釋放施工名額，只有明列依賴的票須等候，不要求常駐中控 AI 轉述。
- 不自行合併、部署、force push、關閉原驗收門或擴大寫入範圍。審查只對相同 head SHA 有效；修訂後重驗。缺依賴一次列明，沿用已授權範圍，不反覆要求同一批准。
- 先跑單票試點。驗收記功能結果、input／cached／output tokens、費用及來源（未提供為 unknown）、開始／結束與耗時、人工介入次數；不能以 PR 數量判定成功。功能交付與評估未完成前不擴用；完成後，必要審查仍待審的票不阻擋其他獨立任務，只有明列依賴與合併門繼續等。
<!-- jcv-work-order:end -->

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

## 2026-11-13 分工定案（TOOL-20261113-roles-adopted）

每輪先依 [method 的三方分工](podcast/method/delivery-contract.md#三方分工與收稿驗收2026-11-13-優先適用) 判範圍；[本人定案原件](docs/reviews/roles-source-20261113.md) 為出處。寫稿端自行完成內容、Notion 與收稿驗收；開發端只交工具／規則／自動管道，不接一次性代查代做。正式缺件不擋 app 做稿，但不能補造資料或借用舊集 packet。app 可計 SHA／bytes、按實跑項目判驗收；整套未跑須標「正式檢查未跑」，不冒稱正式 runtime／可錄／發布通過。程式事後存檔與版本紀錄不擋稿。

規則先在 app 生效，再收進 repo／method；本次規範候選、Drive 放料、正式部署與真實驗收分帳。既有開發機 feed／mirror 不因分工定案就被稱為已移正式；搬遷、總覽同步及工具包沿各自單據審查，未授權不操作正式機、交易／錄音／發布事實。部署待辦與 owner／下一步見 [本單盤點](docs/reviews/roles-adopted-20261113.md)。

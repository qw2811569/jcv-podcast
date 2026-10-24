# Podcast repo 工作入口

<!-- jcv-shared-context:begin v1 -->
## 共用環境資料（開工必讀）

- 開工先讀 `/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md`：VM、GCP project、帳號、repo 角色／owner 與驗收界線的唯一共用頁（由同目錄 `state.json` 產生，勿手改）；並跑 `python3 /home/chenkuichen/.config/jcv-development/shared-context.py check` 以來源／hash 驗證，非 `PASS` 視同讀不到（見第四條）。
- 讀完先確認 physical cwd（`pwd -P`）、repo ID 與目前 host，再讀本 repo 規則。本入口：P3 Podcast，physical `/home/chenkuichen/app/jcv-podcast`。
- 共用頁只管環境事實，不覆蓋本 repo 的專案規則與領域界線。本 repo 舊文件裡的主機／規格／驗收快照與共用頁衝突時，以共用頁（本人最新選定）為準。
- 共用頁不存在或讀不到：回報缺項；涉及 VM／GCP／部署的操作停下，不憑舊文件或記憶猜。
<!-- jcv-shared-context:end -->

先讀 `INDEX.md`、`podcast/INDEX.md` 與當集 brief。操作與內容規範以 `podcast/cowork-workflow.md`、`podcast/editorial-method.md` 及 `podcast/EPISODE-PLAYBOOK.md` 為準。維持繁體中文、資料日期與來源核對、真實原件互審。

這是獨立的 P3 工作樹，所有節目程式、稿件與 runtime state 都在本 repo。P1/P2 只經顯式 workspace 設定讀取及呼叫；不得修改外部 checkout。模型必須走既有 launcher；Notion 節目頁僅能由現有 podcast 程式寫入，憑證留在主機自己的入口。不得把 repo 建立、check 成功或 timer active 當作今日稿件已可錄、通知已送達或正式環境已切換。

2026-10-07 的 VM 執行為本人授權的當日臨時用途（歷史紀錄；現行 VM 職責以共用頁為準），正式 VM／Mac 的接線另案處理。重跑不刪鎖、不改已錄／已發布事實，不為通過 gate 補造本人交易。

## 重複裁示與施工續行（本人 2026-10-25）

- 本人對同一類問題已反覆作相同決定時，主控應把裁示更新成持續適用的規範，並同步 Claude 入口；後續先沿用，不因換工單、模型或對話重新問同一授權。不能只回「已記下」。
- 已反覆核准的同範圍有界窄修、Cloud 任務 ERROR 的有界恢復及 Codex Cloud 平行作業，由主控依原範圍、已批准額度與原件派工續作；Claude 同時只允許一個製稿工作。子代理與 Cloud 作者不得自行加開模型、重送任務或跨 owner 改碼。
- 每張任務的明確命令上限、封版後不改版、失敗停該票、原 Pi 覆核與全部驗收門仍保留。未知的舊執行次數不得算成零，不以換票、清鎖、換對話或省測試重置額度；同一根因重複失敗先修根因、工單或工具流程，沒有新的可驗證方案就記阻點、續作其他線，不反覆貼相同工單或把提問當排程器。
- 本人已選 Claude 原生排程＋手機互動、同時單一製稿工作；原三步設定及 Drive 交換驗證已完成，不再要求重做。實際接通、本人採用、手機／通知與正式完成仍以各自原件驗收，不由這些裁示代證。
- 只有真正新增範圍或風險、改變本人明示的硬上限、不可逆操作／正式發布、或必須本人提供的新依賴，才提出新的具體問題；先完成已授權且可獨立處理的工作。Root 自設輪數、傳輸大小或 metadata 格式錯誤不等於本人授權失效。本人後續的明確停止／暫停與更窄限制優先。
- 新增同類裁示時，只補決策、適用條件與出處／現行進度連結；不複製整段對話，也不把舊失敗或待驗收改成通過。

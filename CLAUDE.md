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

## 重複裁示與施工續行

先依 [AGENTS.md「重複裁示與施工續行」](AGENTS.md) 沿用本人已反覆確認的決定，包含 IG 版本由主控自行查證的分工；此處不另抄一份規則。Claude 同時只允許一個製稿工作，實際完成仍依原件驗收；施工副本與暫存清理同依該節及 [容量退休流程](docs/runbooks/podcast-storage-retirement.md)。

2026-10-26 Cloud多單施工／三方審核、單一Claude節省token、CI平行與週三桌面可用目標，同依上述AGENTS裁示；[本人原話及本輪進度](podcast/review/system-completion-2026-10-26/desktop-ready/work-plan.md)。

## 2026-11-13 分工定案（TOOL-20261113-roles-adopted）

每輪先依 [method 的三方分工](podcast/method/delivery-contract.md#三方分工與收稿驗收2026-11-13-優先適用) 判範圍；[本人定案原件](docs/reviews/roles-source-20261113.md) 為出處。寫稿端自行完成內容、Notion 與收稿驗收；開發端只交工具／規則／自動管道，不接一次性代查代做。正式缺件不擋 app 做稿，但不能補造資料或借用舊集 packet。app 可計 SHA／bytes、按實跑項目判驗收；整套未跑須標「正式檢查未跑」，不冒稱正式 runtime／可錄／發布通過。程式事後存檔與版本紀錄不擋稿。

規則先在 app 生效，再收進 repo／method；本次規範候選、Drive 放料、正式部署與真實驗收分帳。既有開發機 feed／mirror 不因分工定案就被稱為已移正式；搬遷、總覽同步及工具包沿各自單據審查，未授權不操作正式機、交易／錄音／發布事實。部署待辦與 owner／下一步見 [本單盤點](docs/reviews/roles-adopted-20261113.md)。

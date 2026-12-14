# Podcast repo 工作入口

共通工作規則（角色、審查、合併、部署、機器與資料）看 `/Volumes/JCV-Projects/tools/WORKFLOW.md`。本檔只寫這個 repo 自己的規則。

## mac-mini 例外（2026-11-27 本人授權）

- 僅限 mac-mini（`Mac-mini.local`）上的 `/Volumes/JCV-Projects/app/jcv-podcast`。在此可唯讀查詢正式機，例如使用既有 Bridge 的 `read-drive-formal-inputs.mjs`／formal-reader，或執行 SSH 唯讀指令。結果須記錄 `READ_ONLY` 與 `writes 0`。
- 不得寫入正式機、部署或變更正式環境狀態。需要這些操作時，將請求寫入 `/Volumes/JCV-Projects/tools/prod-requests/`，交由 MacBook Home Assistant 處理。
- 週三、週五 15:00–19:30 為 drive-feed 時窗，避開這段時間讀取正式機。
- 出處：`/Volumes/JCV-Projects/tools/handoff/jcv-podcast-handover-20261127.md` 第 6 節。

先讀 `INDEX.md`、`podcast/INDEX.md` 與當集 brief。操作與內容規範以 `podcast/cowork-workflow.md`、`podcast/editorial-method.md` 及 `podcast/EPISODE-PLAYBOOK.md` 為準。維持繁體中文、資料日期與來源核對、真實原件互審。

這是獨立的 P3 工作樹，所有節目程式、稿件與 runtime state 都在本 repo。P1/P2 只經顯式 workspace 設定讀取及呼叫；不得修改外部 checkout。podcast 程式內部呼叫模型照舊走 launcher（那是產品程式）。憑證留在主機自己的入口。2026-10-30 本人裁示：Drive 候選稿的 Notion 節目頁只由 Claude app 寫，程式只收件存檔與錄前檢查；舊程式寫頁流程不得再作為這條流程的 writer。詳見 R074 及 `podcast/cowork-workflow.md`。不得把 repo 建立、check 成功或 timer active 當作今日稿件已可錄、通知已送達或正式環境已切換。

2026-10-07 的 VM 執行為本人授權的當日臨時用途，正式 VM／Mac 的接線另案處理。開發 VM 已於 11/25 停機，現於 mac-mini 開發。重跑不刪鎖、不改已錄／已發布事實，不為通過 gate 補造本人交易。

## 重複裁示與施工續行

先依 [AGENTS.md「重複裁示與施工續行」](AGENTS.md) 沿用本人已反覆確認的決定，包含 IG 版本由主控自行查證的分工；此處不另抄一份規則。Claude 同時只允許一個製稿工作，實際完成仍依原件驗收；施工副本與暫存清理同依該節及 [容量退休流程](docs/runbooks/podcast-storage-retirement.md)。

2026-10-26 Cloud多單施工／三方審核、單一Claude節省token、CI平行與週三桌面可用目標，同依上述AGENTS裁示；[本人原話及本輪進度](podcast/review/system-completion-2026-10-26/desktop-ready/work-plan.md)。

程式施工、審查與合併依 `/Volumes/JCV-Projects/tools/WORKFLOW.md`。

- 需要本人或 MacBook 處理的事（包含正式機操作）寫成檔案放進 `/Volumes/JCV-Projects/tools/prod-requests/`，不用 `hc send`。
- 合併不用 main-safety 或 `npm run pr:merge`。

# Podcast repo 工作入口

<!-- jcv-shared-context:begin v1 -->
## 共用環境資料（開工必讀）

- 開工先讀 `/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md`：VM、GCP project、帳號、repo 角色／owner 與驗收界線的唯一共用頁（由同目錄 `state.json` 產生，勿手改）；並跑 `python3 /home/chenkuichen/.config/jcv-development/shared-context.py check` 以來源／hash 驗證，非 `PASS` 視同讀不到（見第四條）。
- 讀完先確認 physical cwd（`pwd -P`）、repo ID 與目前 host，再讀本 repo 規則。本入口：P3 Podcast，physical `/home/chenkuichen/app/jcv-podcast`。
- 共用頁只管環境事實，不覆蓋本 repo 的專案規則與領域界線。本 repo 舊文件裡的主機／規格／驗收快照與共用頁衝突時，以共用頁（本人最新選定）為準。
- 共用頁不存在或讀不到：回報缺項；涉及 VM／GCP／部署的操作停下，不憑舊文件或記憶猜。
<!-- jcv-shared-context:end -->

## mac-mini 例外（2026-11-27 本人授權）

- 僅限 mac-mini（`Mac-mini.local`）上的 `/Volumes/JCV-Projects/app/jcv-podcast`。這台讀不到共用頁時，仍可唯讀查詢正式機，例如使用既有 Bridge 的 `read-drive-formal-inputs.mjs`／formal-reader，或執行 SSH 唯讀指令。結果須記錄 `READ_ONLY` 與 `writes 0`。
- 不得寫入正式機、部署或變更正式環境狀態。需要這些操作時，將請求寫入 `/Volumes/JCV-Projects/tools/prod-requests/`，交由 MacBook Home Assistant 處理。
- 週三、週五 15:00–19:30 為 drive-feed 時窗，避開這段時間讀取正式機。
- 出處：`/Volumes/JCV-Projects/tools/handoff/jcv-podcast-handover-20261127.md` 第 6 節。

先讀 `INDEX.md`、`podcast/INDEX.md` 與當集 brief。操作與內容規範以 `podcast/cowork-workflow.md`、`podcast/editorial-method.md` 及 `podcast/EPISODE-PLAYBOOK.md` 為準。維持繁體中文、資料日期與來源核對、真實原件互審。

這是獨立的 P3 工作樹，所有節目程式、稿件與 runtime state 都在本 repo。P1/P2 只經顯式 workspace 設定讀取及呼叫；不得修改外部 checkout。施工與審查照 `/Volumes/JCV-Projects/tools/PI-WORKFLOW.md`（助理 Pi＋Claude、執行者 Pi＋Codex、審查 Codex 唯讀）。podcast 程式內部呼叫模型照舊走 launcher（那是產品程式）。憑證留在主機自己的入口。2026-10-30 本人裁示：Drive 候選稿的 Notion 節目頁只由 Claude app 寫，程式只收件存檔與錄前檢查；舊程式寫頁流程不得再作為這條流程的 writer。詳見 R074 及 `podcast/cowork-workflow.md`。不得把 repo 建立、check 成功或 timer active 當作今日稿件已可錄、通知已送達或正式環境已切換。

2026-10-07 的 VM 執行為本人授權的當日臨時用途（歷史紀錄；現行 VM 職責以共用頁為準），正式 VM／Mac 的接線另案處理。重跑不刪鎖、不改已錄／已發布事實，不為通過 gate 補造本人交易。

## 重複裁示與施工續行

先依 [AGENTS.md「重複裁示與施工續行」](AGENTS.md) 沿用本人已反覆確認的決定，包含 IG 版本由主控自行查證的分工；此處不另抄一份規則。Claude 同時只允許一個製稿工作，實際完成仍依原件驗收；施工副本與暫存清理同依該節及 [容量退休流程](docs/runbooks/podcast-storage-retirement.md)。

2026-10-26 Cloud多單施工／三方審核、單一Claude節省token、CI平行與週三桌面可用目標，同依上述AGENTS裁示；[本人原話及本輪進度](podcast/review/system-completion-2026-10-26/desktop-ready/work-plan.md)。

程式施工、審查與合併自 2026-11-27 起改依 `/Volumes/JCV-Projects/tools/PI-WORKFLOW.md`。

## 派工流程（2026-11-27 起優先）

下方 Herdr 區塊與 `/Volumes/JCV-Projects/tools/PI-WORKFLOW.md` 牴觸時，以 PI-WORKFLOW.md 為準：

- 派工入口：助理用 Pi＋Claude 派工，執行者用 Pi＋Codex 施工、測試並開 PR。
- 審查分級與跨模型簽字：程式 PR 改由 `codex exec -s read-only` 唯讀審查，最後一行回報 `VERDICT`；不沿用舊分級與跨模型簽字流程。
- 交件：執行者最後一行回報 `DONE <PR 網址>`，不用 `herdr-task ready`。
- 不自行合併：執行者不合併。審查 0 blocker、0 major 時，由助理執行 `gh pr update-branch <N>` 更新至 PR 的目標分支，等 CI 全綠後執行 `gh pr merge <N> --squash --match-head-commit <sha>`，鎖定通過 CI 的 head SHA；不用 main-safety 或 `npm run pr:merge`。

需要使用者或 MacBook 處理的事（含正式機操作），寫成檔案放進 `/Volumes/JCV-Projects/tools/prod-requests/`，不用 `hc send`。
PI-WORKFLOW 第 4、5 點原訂以 `hc send` 交接的權限受阻代合與正式機操作，本 repo 一律改寫檔到 `/Volumes/JCV-Projects/tools/prod-requests/`。

<!-- jcv-work-order:begin v1 -->
## 共用 Herdr 任務規則

規則版本：JCV-HERDR-20261111-v1。載入驗證碼：HERDR-20261111。
本段由 P2 `workflow/AGENTS.shared.md` 產生，勿在各 repo 手改。

- Herdr 是唯一互動派工入口；指揮中心只留 Telegram 手機下單。停止 `jcv-work-order take`，同一來源不重複派工。
- 沿用既有 issue／施工清單與授權範圍。任務附目標、必要背景、程式位置、驗收、依賴及短續做紀錄；只存結論與證據位置，不複製聊天歷史、不另行重企畫產品。
- 一個開發 AI 同時一張任務，在該票獨立分支／worktree 施工；不得回退他人修改或擴大寫入範圍。跨 repo 配合用對方 folder 的 Herdr 任務，或 `herdr-task tell-assistant` 給對方 space。
- 審查依 `~/.config/jcv-workflow/installation.json` 的 sourceRoot 下 `workflow/review-policy.md`（JCV-REVIEW-20261104-v1）分級：有效 L1/L2 在原必要同 head checks／證據完整時免逐票 AI review；L3 保留一次合格獨立 review。未知或影響不明從嚴，施工者不得自行降級；原指定 Claude／跨模型／領域門保留，同模型獨立 review 不算跨模型簽字。
- 交付需 commit、PR、實跑測試、proof 及短續做紀錄，以 `herdr-task ready` 交本人驗收。審查只對相同 head SHA 有效，修訂後重驗；免審不免 CI／native／原負件及人工合併部署。
- 不自行合併、部署、force push、關閉原驗收門或擴大 scope。缺依賴一次列明，沿用已授權範圍，不反覆要求同一批准。
<!-- jcv-work-order:end -->

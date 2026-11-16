# TOOL-20261116-three-methods：本輪計畫與驗收

範圍來源：Drive 單據 `1uU_aaeNegEylY6ljwO4MfGSMI2gF7EMp`，原件 SHA256 `a7a388a62a5fd9a9d075a42f695be2a70b2c642c8a9d780a653caa8e3d6a7bc2`。本輪只在開發機、單一 launcher/context；base `origin/release/p3-drive-flow-v3` = `0c2342d7621bc91a9678a213c6bab4f834c040b5`。

## 已定案與邊界

依單據的第十一節整合，不執行三套 skill 的通用互動提問或另開模型；專案指定的全部事實查證、最多兩輪潤稿及時間趕降級優先。jcv-ig-posting 只列告知，不改它、Buffer 或短片排程。舊 CLI、正式機、Notion、podcast/data、單集與 registry 均不操作；不合併、部署或 push。既有交付看板的舊承諾保持原狀，本窄票不接手。

## 執行單位

- U1：只改 `podcast/method/{app-writing-rules,delivery-contract,app-card-rules}.md` 與依既有 stamp 程式更新的 `source-manifest.json`。依序發想、寫稿、潤稿、查證、收稿驗收、交件、圖卡；各欄位只有一處完整定義。通過來源／版本／body commit 檢查；不修改權威 ledger 或用新 hash 掩蓋來源漂移。
- U2：`podcast/tools/receive-drive-drafts.test.py` 驗證三欄 UTF-8 Markdown 經現有收件器完整保存；既有固定單元測試仍須通過。只加相容性證據，不新增 candidate-review 格式擋稿門。
- U3：`docs/runbooks/desktop-writer-account-shell.md` 記錄下次發殼須從帳號現行版出發，保留所有本人追加、尤其第十一節。帳號現行版尚未取得，所以不製作／發送 repo 舊殼；這不是 method 修改的前置阻點。回 ANS 列已收條目、未發布界線與 app 刪重條件。

檢查依據：codebase-memory 的 release 索引是 2026-10-30 世代；相關 tools 為 excluded、method freshness missing，因此改讀本 worktree 的現行來源，沒有建新索引。`check-fixed-units` 的 Node CLI／app Python v1.0.1 都只讀口播稿；`receive-drive-drafts.py` 對三稿讀 UTF-8、保存原 bytes，不解析 candidate-review 欄位。

復原：只捨棄本工作樹／本任務 commit；未修改主樹或正式環境，不刪原 ACK、heartbeat、收件與失敗原件。完成線為本機可審查 commit＋本輪 Drive ACK/heartbeat/ANS bytes 驗證；正式 method、app 安裝、自然製稿及實際圖卡查證均另驗。

## 驗收紀錄

- `python3 podcast/tools/receive-drive-drafts.test.py`：exit 0，9 tests；含本單新增合成三欄、CRLF 與 UTF-8 原 bytes 保存案例，無 registry／Notion 寫入。
- `python3 podcast/tools/fixed-units.test.py`：exit 0，7 tests；既有缺段負件仍告警。不是實際單集或正式可錄證明。
- `python3 podcast/tools/stamp-desktop-writer-methods.py --write --version 0.8.11 --source-commit ae7c368ccb92d3f5cff5422e14d0a63781ee5e39`：exit 0；三份正文已先 commit，再以真 body commit 蓋標頭，未重新 pin 權威來源。
- `python3 podcast/tools/check-desktop-writer-sources.py`：exit 0，PASS；method 0.8.11、repo 殼仍 0.9.0，13 個來源、12 個既有裁示 pin 未變。不是帳號殼已更新的證明。
- `python3 podcast/tools/check-desktop-writer-sources.test.py`：exit 0，28 tests；涵蓋來源漂移拒絕、body commit、標頭與 package 回歸。測試用 ZIP 只在臨時 fixture，不交付殼。
- `node --test podcast/tools/lib/friday-fixed-units.test.mjs podcast/tools/lib/wednesday-sector-board.test.mjs`：exit 0，31 tests，0 skipped；固定單元正負件維持既有結果。
- `git diff --check`：exit 0。相關自動測試合計 75 項，沒有執行全 repo CI、正式 gate 或真 app 製稿／出圖。
- 受限版 `ce-code-review` 同 context 自查：已讀 base→本輪的三份 method、收件測試、發殼 runbook 與 stamp diff，沿實際 receiver 與 fixed-unit 呼叫路徑核對；未發現具證據的 blocker／major／minor。不是獨立 reviewer 簽字。

U1／U2／U3 本機單位完成。下一步由既定整合 owner 採用本分支並依另案權限發布；app 端在真 Drive method 讀回前不要刪第十一節。未取得帳號現行殼原檔，不製作可安裝的新殼；下次發殼 owner 沿 runbook 取原件。沒有新增可泛化的教訓，未執行 ce-compound 寫提案或持久 memory。

`mode: return-to-caller`；`standalone_shipping_skipped: true`。

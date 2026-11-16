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
- source stamp 與來源／package 回歸待封版後記錄。

`mode: return-to-caller`；`standalone_shipping_skipped: true`。

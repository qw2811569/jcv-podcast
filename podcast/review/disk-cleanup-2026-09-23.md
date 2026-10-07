# 2026-09-23 暫存容量清理

本人明示授權：「允許 你們兩個把容量清一下」。Claude 獨立唯讀覆核、Codex 單一刪除者。

## 實際處理

- 原始 `df -h /`：297 MiB 可用。最大占用為 `/private/tmp/claude-501/bash-edit-diff`，約 12 GiB 的臨時 Git objects/index/refs，不是正式 repo。
- 先清理已檢查的一份 15:15 副本，釋放約 428 MiB；之後依 Claude 覆核再清 41 份，共 42 份。
- 後批逐份驗證 exact 絕對路徑、無 symlink、Git 暫存結構、整樹超過 60 分鐘未寫入，且刪除前 `lsof +D` 無開啟檔案。刪除使用 `rm -r`，沒有父目錄或 glob 刪除。
- 主批刪除 9,514,004,593 邏輯 bytes；保留 14 份，包括本輪／前輪修復、Claude 覆核與靠近仍開啟 VSCode session 啟動時間的早期副本。`du` 剩 2.7 GiB。
- 最終 `df -h /`：9.6 GiB 可用。實際釋放以 `df` 為準，不將邏輯 bytes 當成 APFS 淨釋放量。
- 我方修復 Claude PID 99941 原先以 SIGSTOP 暫停；清理後已 SIGCONT，實際狀態 R。用戶 VSCode Claude PID 95643 未停止、未重啟。

## 邊界與風險

未碰 `/Users` 下的專案、音檔、raw、Notion、對話紀錄、憑證、Desktop VM。已刪暫存無法還原；之後操作可以生成新快照，但不能重建過去那一刻的差異基準。`lsof` 空不等於未來不再使用，因此保留近期及疑似仍開啟 session 的副本；無法以此宣稱每個舊副本的 owner 都已退出。

這是一次性清理，沒有安裝按年齡自動刪除程式。Claude 每次新 session 仍可能再產生數百 MB 快照，避免重複派工仍是必要的容量與 token 控制。

## 原始回執

- Claude 原文：workspace `.tmp/ep57-flow-repair/disk-review-result.md`
- 主批逐筆路徑、時間、bytes、removed 清單：workspace `.tmp/ep57-flow-repair/disk-cleanup-receipt.json`
- 一次性清理工具：workspace `.tmp/ep57-flow-repair/clean-diff-cache.mjs`

主批 stdout：
```
{"mode":"delete","candidates":41,"retained":14,"eligibleBytes":9514004593,"removed":41}
```

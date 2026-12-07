# 整批到齊回執的 SSH 入口（QOP-28 第 2 步，方案 A 範本）

狀態：**範本，未安裝**。正式安裝、放金鑰、改 `authorized_keys`、在 n8n 建憑證或節點，都要等本人授權方案 A，並依原切換程序與回退做。本檔只說明 repo 內已備好的部分與安裝時要填的值。

## 為什麼走 SSH

回執的 live 模式必須讀放料程式自己的狀態（mac-mini `~/.local/state/jcv-podcast/drive-feed/state`），正式 n8n 卻在 MacBook。12/8 的 MacBook 只讀盤點顯示：既有入口（gate 8090／8091、help launcher、P7）都碰不到這份狀態，n8n 也沒有 Podcast、Drive、SSH 節點。所以回執要在 mac-mini 算，再由 n8n 用原生 SSH 節點取回。

## repo 內已備好

- `podcast/tools/drive-batch-receipt-ssh.py`：forced command 入口。
  - 用戶端只能送 `receipt`，或 `receipt YYYY-MM-DD`（台北播出日；用在週五第二批超過午夜才完成的情況）。沒有命令視同 `receipt`。其他一律 exit 2 `COMMAND_REFUSED`，不跑任何 release 程式。
  - 先核 `SHA256SUMS` 的雜湊等於 `--sums-sha256`，再逐檔核雜湊，而且入口本身與回執工具都必須在清單內，才跑工具。
  - 路徑、remote、PATH 全由 `authorized_keys` 的 `command=` 固定，用戶端改不到。工具只拿到 HOME、TZ、PATH、LANG 四個環境變數。
  - stdout 印一個 JSON：`{schema, exit, summary, receipt_sha256, receipt}`。退出碼跟工具一致：0 到齊且已交接、3 未到齊、5 當天沒有節目、2 錯誤。有任何疑點（輸出壞掉、退出碼對不上、回執不在 out-dir、exit 0 卻沒有同 `batch_key` 的回執、逾時 900 秒）都回 2。
- `deploy/install-drive-feed.py` 的 release 清單加入 `drive-batch-receipt.py`、`drive-batch-plan.mjs`、`drive-batch-receipt-ssh.py`。用既有安裝程式產生的 release 會帶這三支檔，而且列在 `SHA256SUMS` 內。

## 安裝時要填的值（授權後）

1. 用既有安裝程式，從合併後的核准 SHA 產生新的 release（不覆寫既有 pin）。記下 release 路徑與 `SHA256SUMS` 的 SHA-256。
2. mac-mini `~/.ssh/authorized_keys` 新增一行，給 n8n 專用的新金鑰（金鑰由本人或 HA 依原程序產生，不放進 repo）：

   ```text
   restrict,from="100.126.94.101",command="/opt/homebrew/bin/python3 -I -B <release>/podcast/tools/drive-batch-receipt-ssh.py --sums-sha256 <SHA256SUMS 的 sha256> --podcast-root <正式 podcast root> --feed-state /Users/chenkuichen/.local/state/jcv-podcast/drive-feed/state --rclone-remote gdrive: --out-dir <回執資料夾，不得在上述任何資料夾內> --path /Users/chenkuichen/.nvm/versions/node/v24.13.1/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" ssh-ed25519 <n8n 專用公鑰> n8n-qop28-receipt
   ```

   `restrict` 已含 no-pty、no-port-forwarding、no-agent-forwarding、no-X11-forwarding、no-user-rc。`--podcast-root` 要指向產出 brief 的那棵樹（它的 vendored validator 必須在 `TRUSTED_VALIDATORS` 內）。
3. n8n（MacBook）只新增一條工作流，不動六條正式排程：
   - Schedule：週三 16:00–23:30、週五 16:00 到週六 01:30，每 30 分鐘一次（放料每輪最長 22500 秒，第二批可能超過午夜）。午夜後那幾次送 `receipt <週五日期>`，不然工具會用週六日期而回 5。重複觸發由下面的 Remove Duplicates 擋。
   - SSH 節點（Execute Command，憑證用上述專用金鑰）：命令 `receipt` 或 `receipt <日期>`。
   - Code 或 Set：把 stdout 解析成 JSON。
   - IF：`exit == 0`。不是 0 就只記錄，不派。
   - Remove Duplicates（跨執行，依 `receipt.batch_key`）：同一批只往下派一次；重試或重複觸發不重派。
   - 往下派稿；執行紀錄保留 `batch_key` 與 `receipt_sha256`，供第 3 步對回同一批。

## 回退

刪掉 `authorized_keys` 那一行、停用 n8n 這條工作流即可。入口只讀，不寫放料狀態與 Drive；回執資料夾保留，不刪。

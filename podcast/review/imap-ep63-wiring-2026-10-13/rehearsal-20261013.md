# 10/13 早版預演結果（P3，補做於 2026-10-14(Wed) 13:12 CST）

10/13 當天未執行；EP63 錄音日 15:10 前補做計畫第 1–2 步，只 prefetch、不凍結真集。

1. P4 檔 `early-20261013.json`：releaseId `20261013-1510-f5f1c199`、packet `ed2ba4cc…`、marketTradeDate 2026-10-13、status normal（10/13 16:50 寫入）。
2. 真 reader prefetch（`--episode ep00-imap-dryrun --mode prefetch --expected-date 2026-10-13`，judgment／rubric SHA 同計畫）：exit 0；SSH reader `jcv-imap-reader@34.80.207.76` 連線成功，candidate 與 P4 檔同 releaseId／packet SHA，`shaMatch／schemaValid／coverageComplete／requiredScenariosPresent` 全 true。
   但 candidate `status=failed` → plan `reject`、report `delayed`、reason `status-failed`。原因：同日 22:40 full release 在 G-CAL-01 失敗（P4 交接 `2026-10-imap-incident-20261013-full.md`），補做當下 status 端點對 10/13 回 failed。早版在當時是 normal，這是事後狀態，不是 reader 故障。
   收據：`data/industry-map/receipts/ep00-imap-dryrun-prefetch-0e002de8-a8f1-4927-a67e-86cc1bd86929.json`。
3. 拒收反例、第 4 步隔離 fixture 未補做。

結論：reader 路徑可用；今天 EP63 照設計在 15:10／15:40／16:10／16:40 早版 normal 時凍結，16:45 前未就緒會不可變延後、口播不講 IMAP 排名。今天早版能否成功仍未證。

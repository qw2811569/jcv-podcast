# 開發機快取清理

本機 `jcv-code-dev`，帳號 `chenkuichen`（UID1001）；不操作其他 VM。

`jcv-dev-cache-clean.timer` 已啟用，每六小時（00／06／12／18:15，隨機延遲最多五分鐘）清理白名單內的可重建快取。`Linger=yes`，登出仍排程。規則在同目錄 `dev-cache-policy.json`，程式為 `tools/dev-cache-clean.py`。

- NuGet HTTP 與 VS Code 安裝下載包保留一天；GitHub HTTP 兩天；pip、npm、Node compile cache 七天；Claude debug logs 十四天。
- NuGet expanded package cache 十四天未使用／未變更才清整個 package version；只要其中一個檔案新或使用中，就整包保留。清掉後下次需要該套件會重新下載。
- 程式檢查 open FD、mmap、cwd／exe，跳過使用中的整個 cache；略過 symlink／多重 hardlink。`sudo -n` 只用於唯讀 `/proc` 檢查；刪除仍由一般帳號執行。
- 不掃專案 `.tmp`、工作樹、對話紀錄、模型、稿件、runtime、驗收封存，也不刪鎖。

既有 `jcv-cold-move.timer` 每天 03:30 **搬移冷資料，不是刪除資料**。新增 systemd drop-in 讓它經同一程式先檢查資料碟獨立掛載、空間與原 script dry-run，逐目錄預留 20 GiB 及 copy overhead；每筆仍交既有 script 重驗 72 小時未變更／未使用。原 P1 script 未修改。任何 `FAIL`／非零退出會如實變成 service failure，避免原 script 最後 SKIP 蓋掉前面 copy failure。

```bash
systemctl --user list-timers jcv-dev-cache-clean.timer jcv-cold-move.timer
python3 -I -B ~/.config/jcv-development/tools/dev-cache-clean.py  # dry-run
systemctl --user start jcv-dev-cache-clean.service
cat ~/.config/jcv-development/evidence/dev-cache-clean/latest-apply.json
```

`cleanup` exit2 代表快取清理已執行，但任一磁碟可用空間低於20 GiB，需看收據 `capacityAlerts`；`cold-move` exit75 代表空間不足、拒絕搬移。告警不會被 reset 假裝成功。

2026-10-22 本輪的 before、分段清理原件、清理測試、目錄占用與 timer 讀回放在 `evidence/dev-storage-20261022/`。只有已列入規則的下載／衍生 cache 有被刪除；資料碟的歷史驗收副本仍保留，容量問題不能靠繼續搬移解決。

回退：`systemctl --user disable --now jcv-dev-cache-clean.timer`；刪除 `~/.config/systemd/user/jcv-cold-move.service.d/space-and-status.conf` 後 `systemctl --user daemon-reload` 可恢復原搬移入口（原入口會漏報 copy failure，不建議恢復）。清過的快取由相應套件／工具自行重建。

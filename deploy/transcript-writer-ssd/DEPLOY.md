# 逐字稿排程改寫 SSD 正式根（MacBook 端）

## 發生什麼事
MacBook 的 `local.jcv.auto-transcript`（每 30 分鐘）跑 `~/jcv-jobs/transcripts/auto.sh`。新集上架後，它在 MacBook 轉逐字稿，再用 ssh 進 mac-mini，把 `epNN` 的音檔與逐字稿寫進 `~/app/jcv-podcast/podcast`。
12/8 正式機換到 SSD（`/Volumes/JCV-Projects/runtime/jcv-podcast`），這支腳本在 MacBook、不在任何 repo，所以沒有一起改。ep79（12/9 23:49）因此寫進已退役的內碟舊樹。

## 這個 PR 做什麼
`repoint.py` 在 MacBook 跑，只把 `~/jcv-jobs/transcripts` 第一層 `*.sh`、`*.py` 裡的舊路徑換成 SSD 正式根。不動排程、憑證、`state-last-ep`，也不動 mac-mini。
它不進正式機 release，合不合併都不影響 12/14 換版；12/14 裝完前先不合併。

## 操作（MacBook，19:30 後、EP80 上架前）
    D=/Volumes/JCV-Projects/tools/prod-requests/jcv-podcast-transcript-writer-ssd-20261211
    python3 -I $D/repoint.py check      # 只看會改哪幾行
    python3 -I $D/repoint.py apply      # 備份、改檔、語法檢查；失敗自動還原
    python3 -I $D/repoint.py rollback   # 退回原檔
    ssh mac-mini 'test -d /Volumes/JCV-Projects/runtime/jcv-podcast/podcast && echo ROOT_OK'
MacBook 沒掛 `/Volumes/JCV-Projects` 時，先把 `repoint.py` 複製過去並核對 SHA-256。
印出 `STOP` 就是什麼都沒改。看不懂的路徑寫法會停下，不猜。

## 驗收
EP80 上架後，SSD 正式根的 `podcast/ep80/transcript-receipt.json` 存在，且 `~/app/jcv-podcast/podcast/ep80` 不存在。

## 沒涵蓋
- `auto.sh` 原檔不在 mac-mini，主控沒看過；寫法依 jcv-ops `macmini/jobs/INVENTORY.md`。所以 `check` 的輸出要先看過再 `apply`。
- ep79 的 11 個檔要不要補進正式根，另案處理。
- 長期解是 jcv-ops #71 的 mac-mini 版（目的地本來就是 SSD）。它要新增常駐排程，需要本人同意。

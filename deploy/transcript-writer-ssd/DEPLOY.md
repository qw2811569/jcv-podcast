# 逐字稿排程改寫 SSD 正式根（MacBook 端）

## 發生什麼事
MacBook 的 `local.jcv.auto-transcript`（每 30 分鐘）跑 `~/jcv-jobs/transcripts/auto.sh`。新集上架後，它在 MacBook 轉逐字稿，再用 ssh 進 mac-mini，把 `epNN` 的音檔與逐字稿寫進 `~/app/jcv-podcast/podcast`。
12/8 正式機換到 SSD（`/Volumes/JCV-Projects/runtime/jcv-podcast`），這支腳本在 MacBook、不在任何 repo，所以沒有一起改。ep79（12/9 23:49）因此寫進已退役的內碟舊樹。

## 這個 PR 做什麼
`repoint.py` 在 MacBook 跑，只把 `~/jcv-jobs/transcripts` 第一層 `*.sh`、`*.py` 裡的舊路徑換成 SSD 正式根。不動排程、憑證、`state-last-ep`，也不動 mac-mini。
它不進正式機 release，合不合併都不影響 12/14 換版；12/14 裝完前先不合併。

## 操作（MacBook，19:30 後、EP80 上架前）
1. 先確認 ssh 過去看得到、也可寫 SSD 正式根（不寫任何檔）：

       ssh mac-mini 'R=/Volumes/JCV-Projects/runtime/jcv-podcast/podcast; test -d $R && test -w $R && test -f $R/tools/build-transcript.mjs && echo ROOT_OK'

   `test -w` 看不出 macOS 隱私權限擋寫；但同一條 ssh 已經在寫同一顆 SSD 的 `tools/prod-requests/out/`，所以風險低。
2. `D=/Volumes/JCV-Projects/tools/prod-requests/jcv-podcast-transcript-writer-ssd-20261211; python3 -I $D/repoint.py check`
   逐行看「改前／改後」。**每一行都必須是在 mac-mini 上執行的路徑**（在 ssh 指令或 ssh 的 heredoc 裡）。若是 MacBook 本機要用的路徑，停下回報，不要 apply。
3. `python3 -I $D/repoint.py apply`：備份、改檔、語法檢查。
4. 要退回：`python3 -I $D/repoint.py rollback`。

MacBook 沒掛 `/Volumes/JCV-Projects` 時，先把 `repoint.py` 複製過去並核對 SHA-256。

| 動作 | 印出 | 意思 |
| --- | --- | --- |
| apply | `APPLIED` | 已改好 |
| apply | `STOP` | 沒改，或已還原成原檔 |
| rollback | `ROLLED_BACK` | 已退回 |
| rollback | `STOP` | **沒有退回**，檔案維持現狀 |
| 兩者 | `RESTORE_FAILED`（結束碼 3） | 檔案可能只改一半：先停排程，再用訊息裡的備份人工還原 |

整行註解不檢查也不改。12/11 在 MacBook 試跑，`auto.sh` 應該只改第 22 行（ssh heredoc 裡的 `cd`）。

## 驗收
EP80 上架後，SSD 正式根的 `podcast/ep80/transcript-receipt.json` 存在，且 `~/app/jcv-podcast/podcast/ep80` 不存在。
沒出現時，看 MacBook 的 `~/jcv-jobs/transcripts/logs/auto.log` 和 `state-last-ep`：還是 79，下一輪（30 分鐘）應會重試；已是 80 就不會自己重跑，要人工補。先回報，不要先 rollback，退回後會再寫進內碟。

## 沒涵蓋
- `auto.sh` 原檔不在 mac-mini，主控沒看過；寫法依 jcv-ops `macmini/jobs/INVENTORY.md`。所以 `check` 的輸出要先看過再 `apply`。
- ep79 的 11 個檔要不要補進正式根，另案處理。
- 長期解是 jcv-ops #71 的 mac-mini 版（目的地本來就是 SSD）。它要新增常駐排程，需要本人同意。

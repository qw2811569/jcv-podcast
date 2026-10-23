# Pi C02b-R1 原反例保全

這是原件封存，不是重跑或新驗收。原 Pi `REJECT`、group 1 exit 1／group 2 exit 0 與 mutable branded object 反例均按原 bytes 留存；root 後續 deepfreeze 修正及 Pi 重驗另有紀錄，本包不給結論。

已複製全部 top-level 普通檔，只有與既有 `closure-authority-audit.json` 完全相同的 `audit.json` 改以 SHA 依賴引用，避免重複 embedded official raw。另複製原 sandbox 的 91 個 import 相依 source 小檔（不是目前已修 source）、5 個原 immutable policy fixture 小檔，以及當時 annual 3774 bytes。

未跟隨或封存 symlink；未複製 cases、outside fixture 目錄、node_modules 或大批 packet/raw。逐檔 archive path、來源絕對 path、bytes、SHA256、inode/mtime 保全核對在 `manifest.json`。原 `/tmp/C02b-R1-pi-review-xvLiLC6w` 未寫入或刪除。

## 原料依賴

- `closure-authority-audit.json`：SHA256 `ba24b401d0591669040e485e3c986014c23f9796ed424315264678d26d0a159e`；183535 bytes。來源絕對 path 在 manifest。它與原 top-level `audit.json` byte-identical。
- `ep66-source-readback.json`：SHA256 `ddee369ab5f511a92554d5c8ce0bffb6b489a14fd93f7dd8d2f222e938fef356`；7382080 bytes。72 份 base64 原料均逐份驗過 `packet-receipts.json` 的 bytes/SHA；完整市場原件不重複保存。

## 將來重跑的界線

本次沒有執行以下動作。將來若獲單獨授權，先將本 archive 複製至新的空白 `/tmp` root，再依 manifest 重驗 archive hashes。將 exact-SHA audit 複製成新 root 的 `audit.json`；讀 exact-SHA readback，逐筆 base64 解碼至新 root 的 `packet/<path>`，核對 `packet-receipts.json`。原 annual 小檔已保留。

保留的 `setup.py` 是原始證據，勿直接重跑：它會從目前 integration 的 literal W 讀 source，現在已有 root 修正，與原被拒 snapshot 不同。archive 的 `sandbox/podcast/tools/` 已保留原 91 檔，可作原反例 subject。原 `review.mjs` group 2 另從 literal W 讀 immutable policy；將來需先驗 live policy bytes 與本包 5 個原 policy fixture 相符，若不同，只能在新 scratch 的獨立 driver 明載調整至這些 readonly snapshot，不能改封存原 `review.mjs`。

只有在新 scratch 完成原料 hash 核對後，才可另案執行 `node <new-root>/review.mjs 1`／`2`；新 stdout、exit、case 與 symlink 只能落該新 root，不覆寫本包或原 `/tmp`。本包內的 group outputs 是當時原回執。

本次 probe runs/source reviews/source edits/Git/Cloud dispatch/external requests 全部為 0。

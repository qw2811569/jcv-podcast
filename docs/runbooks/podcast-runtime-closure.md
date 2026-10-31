# Codex-44 runtime 清單差集與驗收

基線：Codex-43 已在正式機 byte 核對的舊 HEAD `05e80e06458efb78c07e17915358c9bf1606d606` manifest（420 檔）；比較 `80bcd244`（413 檔）。本票不連正式機、不讀 token。

**實際為移除20、加入13，淨少7，不能把淨差當成7個具名刪檔。** 下表20項均納入 closure 差集；仍被用到的4項已回補。其他16項不由本票從正式機刪除。

| 檔案 | 處理 | 理由 |
|---|---|---|
| `podcast/data/stock-names.json` | RESTORE | 仍由 runtime caller 使用；恢復到候選 manifest，沿 closure edges 驗證。 |
| `podcast/data/weekly-taiwan-watch-authorities.json` | RESTORE | 仍由 runtime caller 使用；恢復到候選 manifest，沿 closure edges 驗證。 |
| `podcast/tools/check-script-repetition.mjs` | RESTORE | 仍由 runtime caller 使用；恢復到候選 manifest，沿 closure edges 驗證。 |
| `podcast/tools/ep64-reviewed-repair.mjs` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/historical-sources/scan_biaotai-ep64-20261016.py` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/lib/card-artifact-classification.mjs` | RETIRED_FROM_MANIFEST | 舊卡片模組已被現行 release 替代；現行 release 無檔案、無 runtime caller，正式既有檔不主動刪除。 |
| `podcast/tools/lib/card-source-preview.mjs` | RETIRED_FROM_MANIFEST | 舊卡片模組已被現行 release 替代；現行 release 無檔案、無 runtime caller，正式既有檔不主動刪除。 |
| `podcast/tools/lib/ep64-repair-revision.mjs` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/lib/ep64-reviewed-evaluation.mjs` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/lib/ep64-reviewed-historical-pins.json` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/lib/ep64-reviewed-qa-compat.mjs` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/lib/ep64-reviewed-repair-authority.mjs` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/lib/friday-reviewed-qualitative.mjs` | RETIRED_FROM_MANIFEST | 舊卡片模組已被現行 release 替代；現行 release 無檔案、無 runtime caller，正式既有檔不主動刪除。 |
| `podcast/tools/lib/script-repetition.mjs` | RESTORE | 仍由 runtime caller 使用；恢復到候選 manifest，沿 closure edges 驗證。 |
| `podcast/tools/lib/weekly-event-font-contract.mjs` | RETIRED_FROM_MANIFEST | 舊卡片模組已被現行 release 替代；現行 release 無檔案、無 runtime caller，正式既有檔不主動刪除。 |
| `podcast/tools/prepare-event-review-render.mjs` | RETIRED_FROM_MANIFEST | 舊卡片模組已被現行 release 替代；現行 release 無檔案、無 runtime caller，正式既有檔不主動刪除。 |
| `podcast/tools/recipes/ep64-event-r4-r2-review.json` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/recipes/ep64-event-r4-r3-review.json` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/recipes/ep64-event-r4-review.json` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |
| `podcast/tools/recipes/ep64-event-render.json` | RETIRED_FROM_MANIFEST | EP64 一次性修復／歷史渲染配方；現行 release 無檔案、無 runtime caller，既有正式原件留存不刪除。 |

原先新增13項列於 `.tmp/codex44/manifest-delta.json`，主要為 Drive receive／候選交接。

## 閉包與隔離驗證

`python3 deploy/check-runtime-closure.py` 從全部正式 units、`run-temporary-vm-lane` map、manifest每一筆及 feed installer 的 FILES 走遞移閉包；追 JS import/export/require、Python import、literal呼叫路徑、new URL資源。新未解析程式路徑、缺檔、未列manifest及SHA差異均失敗。動態episode/state／P1/P2與第三方依賴逐項分類，保留external／non-source-reference報告，非靜態可證的任意運算路徑不宣稱已窮盡。

`python3 podcast/tools/runtime-manifest.test.py` 先驗 shell→JS→轉匯出→Python→helper 及 JSON資源缺件，再建只含manifest檔案＋測試config／registry的隔離樹：十條lane原CLI verify-only、各root module載入、shell語法、author/delivery --check=SKIPPED、deadline --check、receive/handoff/health模組載入、Python compile。另建只含feed清單的樹，真正載入prepare module並跑drive-cycle verify-only。無node_modules symlink、無主機config/憑證、無model／Drive／Notion。這不代正式GCP metadata／receive native verify-only，也不代未來行情或可錄。

## feed 釘版影響

**原15檔source bytes變更0項。** 候選installer由15擴為16：補 `podcast/tools/lib/previous-friday.mjs`，因prepare-drive-session靜態import。現用80bcd244的15檔immutable安裝與timer完全未動；Claude需裁定新source/16檔何時重釘版，後續B另驗，不在本票安裝。

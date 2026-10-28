# 2026-09-30 本機容量與冷資料收據

本日為 EP59 主筆保留空間，僅處理明確目標；沒有清空工作區、改交易原件或刪 Hugging Face 逐字稿模型。根目錄 `.tmp` 與 `docs/self-media/.tmp` 的下列舊快照，先打包、解壓到臨時目錄，逐檔 `diff -qr` 相同後才移除原目錄。這些封存目前**只在本機**，不是雲端備份。

| 已移除原目錄 | 本機可還原包 | SHA-256 |
| --- | --- | --- |
| `.tmp/rlcd-skill` | `.tmp/rlcd-skill-20260930.tar.gz` | `e9e7517874ce0a15aa503ee7e7ae3cb41adf86d5cfe6f30fd88756e208c31b27` |
| `.tmp/biaotai-cache` | `.tmp/biaotai-cache-20260930.tar.gz` | `d35aca580ca6c8ed0988c19f13ddc37d2649567d426531d0bd936d94f64f9e35` |
| `.tmp/industry-map-public-sync-20260925` | `.tmp/industry-map-public-sync-20260925.tar.gz` | `a6bcd7326d0baf5697ad95e0494dce7b1feed5e477d3d6026d44c022a2f29d8c` |
| `docs/self-media/.tmp/biaotai-cache` | `docs/self-media/.tmp/biaotai-cache-20260930.tar.gz` | `c8af8202f1e20ef6bc5df8d24f98a9229119cc1e3fb80ead1010ca60fa7532f3` |
| `docs/self-media/.tmp/a3-daily-20260823`、`a3-continuity-20260823`、`a3-continuity-refresh-20260823` | `docs/self-media/.tmp/a3-ep48-snapshots-20260930.tar.gz` | `2049f95762923758b38dcd179c9b5e461eb414a12a96e9342cbb5a9b6c88ab64` |

另用 `git worktree remove` 移除已驗 `git status --porcelain` 為空、無執行中程序的根 repo 暫存 worktree：`wt-hpi-3g-epoch`、`wt-hpi-4`、`wt-hpi-6a`、`wt-hpi-6b`、`wt-hpi-6c`、`wt-status`、`wt-1206`、`wt-chore`、`wt-hpi-6`。提交內容仍在 Git，可重建；除了第一個 `wt-hpi-3g-epoch` 之外，其餘 ignored/untracked 先封存於權限 0700 的 `.tmp/worktree-ignored-archive-20260930/`。第一個 worktree 的 ignored/untracked 未先另存，不能宣稱全部可復原。nested self-media 的 `decision-calibration-pr/self-media` 亦為乾淨 worktree，移除的是可重新安裝的 `node_modules` 與 Python cache；分支仍保留。

已清除可重新下載的舊 Playwright `chromium_headless_shell-1217`、未執行的 full `chromium-1234`，以及 Chrome/Codex `Cache`、`Code Cache`。保留 `chromium_headless_shell-1234` 給目前出圖。瀏覽器登入資料、profile storage、Notion 更新待處理檔均未觸碰。若日後有工具特定要求 full Chromium，需要重新安裝相應 Playwright 版本。

雲端冷封存另見 `lecture/新手投資講座/cold-archive-receipt-2026-09-30.md`：`.tmp/csv-staged-tree` 已在 Google Drive 驗 bytes/SHA 與逐檔還原才刪本機；`podcast/data/raw` 1,990 檔已遠端驗一致，仍留本機供現在的 brief。試傳 `.tmp/ui-batch-review.tar.gz` 遭 Google Drive 403 rate limit，**本機原件未刪**，不得記成遷移成功。

EP59 的本機作者程序預設 5 GiB fail-fast；本次因仍僅約 4.65 GiB，在未改程式預設值下，以現有 `PODCAST_AUTHOR_MIN_FREE_BYTES=4294967296` 做**單輪有監測的 4 GiB 門檻**。這是一次性風險接受，不代表 5 GiB 長期問題已解決；後續須在雲端額度恢復後再遷移舊冷檔，不可自行刪目前原料或降低全域安全線。

## 20:43 CST 補充：雲端狀態與單棵舊工作樹回收

- `gdrive:` 是本機唯一已設定的 rclone remote；既有 `工作資料-冷封存/2026-09-30/csv-staged-tree.tar` 的雲端 SHA-256 當場讀回仍為 `6cd40deab7539362877d4d433b8335aabe970bdd71a069cfcf102d7a61b70787`。新傳 `a3-ep48-snapshots-20260930.tar.gz` 時收到 Google Drive shared client 的 `403 RATE_LIMIT_EXCEEDED`，沒有傳成；其餘五組本機壓縮包與 `ui-batch-review.tar.gz` 都未刪，也不能算雲端已遷移。沒有改用持倉看板的 GCS primary bucket 充當私人冷封存。
- `cross_model_review`: Claude Opus 5.5，2026-09-30，**有條件 ACCEPT** 單一路徑 `/Users/chenkuichen/app/test.worktrees/1206`；獨立原文在根 repo `.tmp/sandbox-gc-1206/claude-review.md`。覆核確認 2816/2816 個檔案等於 Git HEAD、無 ignored/untracked/程序占用，PR #1206 已合併，HEAD 在 GitHub ref 上，可由 Git 重建。
- 執行前 `npm run sandbox:gc` dry-run 只有該路徑一筆「可回收」；`npm run sandbox:gc -- --apply` 回報 `回收 1/1`。執行後精確路徑不存在，註冊工作樹由 7 棵變 6 棵。Data volume 的 `df -k /System/Volumes/Data` 可用量由 **3,249,676 KiB** 增至 **3,613,264 KiB**，差 **363,588 KiB = 372,314,112 bytes**（約 355 MiB）。這是實際 `df` 差，非 `du` 估計；執行期間其他程序亦可能改變磁碟使用量。
- 這次沒有清 Podcast raw、錄音、逐字稿、卡、witness、現行 worktree、其餘舊工作樹或本機唯一壓縮包。`sandbox-gc.mjs` 走訪預算用盡時的註解把安全方向寫反，Claude 指出此缺陷；這次各工作樹 entry 數未觸及預算，尚未另行修程式。

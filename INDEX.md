# 韭菜之聲 Podcast

獨立 repo：`/home/chenkuichen/app/jcv-podcast`。製作入口為 [podcast/INDEX.md](podcast/INDEX.md)，現行操作契約為 [podcast/cowork-workflow.md](podcast/cowork-workflow.md)。

2026-10-07 本人裁示：今天先在開發 VM 暫時運行，正式 VM 對接另外處理。今天的本機設定、排程回執與停用方法見 [README.md](README.md)。節目與資料的 gate 沿用既有工具；公開上架仍按單集本人授權。

P1 行情治理與 P2 派工 launcher 是顯式外部依賴；路徑由不進 git 的 `.podcast-local.json` 設定。既有歷史稿件與 P5 研究資料保留在 `podcast/`。語音引擎原始碼在 `podcast/vendor/transcription/`，來源雜湊見 `SOURCE.json`。

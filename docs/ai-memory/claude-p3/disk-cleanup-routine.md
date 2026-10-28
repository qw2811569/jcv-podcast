---
name: disk-cleanup-routine
description: 本人要求定時清容量：重工作前後查 df，清自己產生的暫存；低於 20G 到共用協調檔通報
metadata:
  node_type: memory
  type: feedback
  originSessionId: 0f9f8cb5-0112-4811-a9c9-08fffb8c18e5
  modified: 2026-10-09T18:33:33.135Z
---

本人 2026-10-10 說「記得定時清容量」。開發 VM jcv-code-dev 根碟 242G，2026-10-10 01:5x 剩 34G。

**Why:** 多個 session／Codex／測試共用同一顆碟，暫存累積會擠爆；同一規則先前也由同機 session 傳達（低於 20G 要通報）。

**How to apply:**
- 每次跑大量測試、派多個 Codex、出圖卡或錄後 ASR 前後，跑 `df -h /`。
- 只清能確定是自己產生的：本 session scratchpad 用完的大檔、P3 測試殘留 `/tmp/r059-job-mutations-*`（`podcast/tools/testlib/r059-job-mutations.mjs` 產生）、自己派工的暫存；刪前 `lsof +D` 確認沒人在用。
- 別人的（其他 repo 的 `/tmp/claude-1001/-home-chenkuichen-app-test`、`~/.codex/sessions`、不明 `/tmp/podcast-*`）不刪，只回報。
- 剩餘 <20G：寫 `/home/chenkuichen/app/test/.tmp/session-coordination.md` 通報。
- A05 施工複本（P3 `.tmp/construction-*`，每份約 675M）：2026-10-14 本人選「刪舊的，留最新 3 份」，用 `git worktree remove --force` 刪登記過的、非登記的用 python `shutil.rmtree`，紀錄寫 `podcast/review/construction-execution-2026-10-10/cleanup-*.log`。這是當次授權；下次同樣情況先提同一選項請本人點頭，不自行刪。

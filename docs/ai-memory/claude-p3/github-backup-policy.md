---
name: github-backup-policy
description: 本人 2026-10-15 指示所有 repo 要靠 GitHub 備份，VM 額度沒了換帳號也能復原；P3 每段工作 commit＋push、大檔放 Release、repo 外設定寫復原手冊
metadata:
  node_type: memory
  type: project
  originSessionId: 443de7a5-def9-46c7-99b8-7e2dbd0aebd5
  modified: 2026-10-15T11:19:55.329Z
---

本人 2026-10-15（經 P4 jcv-courses-9d 轉達）原話：「記住所有repo該怎麼備份或運用github就運用，不然到時候我vm額度沒了，要切換帳號就沒東西可以復原」。

**Why:** 開發機與正式機都在 GCP，額度用完或換帳號時，只有 GitHub 上的東西帶得走。P3 曾累積 100+ 個未提交檔（EP61–63 整批）、本機分支 2 個未推 commit，全在開發機上，掛掉就沒了。

**How to apply:**
- 每個工作段落結束就 commit＋push；文件與本人裁示走 PR 進 `migration/podcast-standalone-20261007`（P3 預設分支）。暫時不能合主線時（例如當日臨時排程封條期間），先推到 `backup/...` 分支。
- 大檔（部署包、驗收證據、本機 runtime 資料）放私有 repo `qw2811569/jcv-podcast` 的 GitHub Release，附 SHA256SUMS；不塞進 git 歷史。**音檔不備份**：本人 2026-10-15「音檔不用備份上去吧」（經 -07 轉達），mp3／母帶都不上 Release，要用時從 Firstory 重下。
- repo 外但復原需要的東西（systemd unit、`.podcast-local.json` 的欄位說明、Notion／Telegram／Claude／Codex 登入方式、Claude 記憶檔副本）寫進 repo 的復原手冊。
- 秘密（token、runtime.env、Notion 憑證）不放 GitHub，只記放在哪台主機、怎麼重新取得。
- 2026-10-15 已做：Release `p3-backup-audio-ep61-ep63`（EP60–63 mp3）、`p3-backup-runtime-20261015`（data/raw＋jobs 等）、`p3-backup-history-20261015`（舊 self-media 39 分支 bundle）；手冊在 `docs/ops/RESTORE.md`（PR #5），新增 repo 外依賴就同 PR 更新它。runtime Release 定期重打。音檔 Release `p3-backup-audio-ep61-ep63` 是指示前上傳的，刪不刪待本人決定（刪除不可逆，要本人親口說）。
- 上傳前用 env 秘密實際值＋Notion token 逐檔比對（只印命中數）。用 `git cat-file --batch` 掃歷史時 stdin 要給檔案，不要先寫完再讀，否則 pipe 塞滿互等。
- 合併 PR 前要有複審（auto mode 會擋「Merge Without Review」）；docs PR 也先派 Codex 審。
  自 2026-11-27 起，PR 審查與合併改依 `/Volumes/JCV-Projects/tools/PI-WORKFLOW.md`：Codex 唯讀審查，執行者不合併，由助理依第 4 點更新分支、等 CI 全綠後以通過 CI 的 head SHA 進行 squash merge。
- 相關：[[recording-day-runtime-gotchas]]。

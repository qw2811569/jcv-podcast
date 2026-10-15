---
name: github-backup-policy
description: 本人 2026-10-15 指示所有 repo 要靠 GitHub 備份，VM 額度沒了換帳號也能復原；P3 每段工作 commit＋push、大檔放 Release、repo 外設定寫復原手冊
metadata:
  node_type: memory
  type: project
  originSessionId: 443de7a5-def9-46c7-99b8-7e2dbd0aebd5
  modified: 2026-10-15T10:43:34.927Z
---

本人 2026-10-15（經 P4 jcv-courses-9d 轉達）原話：「記住所有repo該怎麼備份或運用github就運用，不然到時候我vm額度沒了，要切換帳號就沒東西可以復原」。

**Why:** 開發機與正式機都在 GCP，額度用完或換帳號時，只有 GitHub 上的東西帶得走。P3 曾累積 100+ 個未提交檔（EP61–63 整批）、本機分支 2 個未推 commit，全在開發機上，掛掉就沒了。

**How to apply:**
- 每個工作段落結束就 commit＋push；文件與本人裁示走 PR 進 `migration/podcast-standalone-20261007`（P3 預設分支）。暫時不能合主線時（例如當日臨時排程封條期間），先推到 `backup/...` 分支。
- 大檔（上架音檔、部署包、驗收證據）放私有 repo `qw2811569/jcv-podcast` 的 GitHub Release，附 SHA256SUMS；不塞進 git 歷史。
- repo 外但復原需要的東西（systemd unit、`.podcast-local.json` 的欄位說明、Notion／Telegram／Claude／Codex 登入方式、Claude 記憶檔副本）寫進 repo 的復原手冊。
- 秘密（token、runtime.env、Notion 憑證）不放 GitHub，只記放在哪台主機、怎麼重新取得。
- 相關：[[recording-day-runtime-gotchas]]。

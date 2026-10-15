---
name: gcp-spend-alert
description: 共用協調檔出現「gcp-spend ⚠」時，回覆本人的第一句就要提醒 GCP 額度快用完
metadata:
  type: project
---

2026-10-13 P1（test-7e）轉達：本人 GCP 每次儲值 US$300 給所有 VM，剩 US$50 要提醒。P1 有估算 timer，會在 `/home/chenkuichen/app/test/.tmp/session-coordination.md` 寫「gcp-spend ⚠」。

**Why:** 本人要在額度用完前知道，避免 VM 被停。

**How to apply:** 開工或長任務輪詢時順便看協調檔有沒有新的「gcp-spend ⚠」；有就在給本人的回覆第一句提醒，用白話寫剩多少、從哪看到。相關：[[disk-cleanup-routine]]。

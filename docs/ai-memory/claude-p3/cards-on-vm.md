---
name: cards-on-vm
description: 2026-10-07 本人裁示：Podcast 圖卡以後在 VM（jcv-code-dev 的 jcv-podcast repo）製作，不靠 Mac launchd
metadata:
  node_type: memory
  type: project
  originSessionId: 0f9f8cb5-0112-4811-a9c9-08fffb8c18e5
  modified: 2026-10-07T11:42:45.942Z
---

2026-10-07 本人說「以後在 VM 這裡做圖卡」。圖卡 lane（`jcv-podcast-today@cards`／`podcast-card-trigger.sh`）歸 VM 跑，不再假設 Mac 的 `com.jiucai.podcast.cards` 會出卡。

**Why:** 獨立 repo 的 2026-10-07 臨時 VM 只開了錄前 lane，cards lane 未啟用，EP61 圖卡因此沒人做。

**How to apply:** 正式 VM 接線或延長臨時 runtime 時，`enabledLanes` 要含 `cards`、裝 `jcv-podcast-today-cards.timer`，expire service 也要一起停它。開之前先跑 `node tools/run-podcast-card-job.mjs --check` 確認不是卡在輸入（EP61 當時卡在受眾簡報被送審輪改過、每週對帳單沒產、舊集 `data/card-jobs` 沒搬到新 repo）。

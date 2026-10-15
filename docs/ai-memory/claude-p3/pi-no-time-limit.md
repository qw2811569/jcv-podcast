---
name: pi-no-time-limit
description: Pi 派工不要設時間上限；外層不包 timeout，manifest timeoutSec 填 launcher 上限
metadata:
  node_type: memory
  type: feedback
  originSessionId: 0f9f8cb5-0112-4811-a9c9-08fffb8c18e5
  modified: 2026-10-14T00:55:03.944Z
---

本人 2026-10-14 指示「pi不用設上限時間」。

**Why:** Pi 照抄大檔（如 70KB fixtures）很慢，900 秒預設會在寫最後一檔時被砍，白跑一輪。

**How to apply:** 跑 `/home/chenkuichen/app/test/scripts/launch-pi.sh` 時外層不包 `timeout`；manifest 的 `timeoutSec` 填 launcher 允許的上限（`scripts/lib/pi-task-tools.mjs` 的 `timeoutSecCap`，2026-10-14 是 3600）。launcher 本身的硬上限屬 P1 檔案，不由 P3 改；要完全取消需請 P1／Codex 改。相關：[[no-idle-waiting]]

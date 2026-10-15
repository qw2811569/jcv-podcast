---
name: staged-edit-triggers-author-run
description: 改 ep<N>/cowork/staged 稿而沒同時重簽自審，author runner tick 會自動開付費寫稿輪
metadata:
  node_type: memory
  type: feedback
  originSessionId: 2d1cfebf-f1f0-4690-acfe-b9454c1936c3
  modified: 2026-10-07T12:20:48.264Z
---

改 `ep<N>/cowork/staged/broadcast-script.md` 後，若 review.md 的唯一 cowork-self-review 還綁舊 SHA，狀態立刻變 `WRITING_REVIEW_REQUIRED`；錄音日窗內的 `run-podcast-author-job.mjs` tick（約每 10 分鐘）會自動取 writer guard 並叫一輪付費 Opus 寫稿。2026-10-07 EP61 A/B 承接修稿時就這樣多花一輪（約 23 分鐘、US$4.31），期間還有兩個寫者搶同一份稿。

**Why:** author runner 只看狀態機，不知道有人工授權的修稿正在進行；舊自審一失效就當成需要重寫。

**How to apply:** 錄音日或寫稿窗內修 staged 稿時，先在暫存檔把稿改好、跑完 check，再把稿與重簽好的自審在同一個動作原子寫入（或請 parent 先暫停排程）。動手前先看 `ep<N>/cowork/.session-lock` 與 `pgrep -f run-podcast-author-job`，有人持鎖就不寫。相關：[[cards-on-vm]]

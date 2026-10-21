---
name: recording-day-runtime-gotchas
description: 開發機當日臨時排程跑週三／週五集時實際卡過的點與處理法（EP63 2026-10-14 實測）
metadata:
  node_type: memory
  type: project
  originSessionId: 443de7a5-def9-46c7-99b8-7e2dbd0aebd5
  modified: 2026-10-14T11:07:14.199Z
---

EP63（2026-10-14 Wed）在 jcv-code-dev 用「當日臨時排程」製作時踩到的坑，下次開工先防：

- **排程要本人授權才開**：改 `.podcast-local.json` 的 `temporaryRuntimeDate`／`enabledLanes` → manifest `configuration_sha256` → drop-in `PODCAST_VM_MANIFEST_SHA256` → expire timer 日期 → enable timers。auto-mode 分類器會把啟用 systemd timer 當 persistence 擋下，先問本人一句再做。開了之後當天別改 `podcast/tools/**` 等封條檔。
- **週二沒開排程＝盤前底與對帳單原料都沒有**：週三 15:01 後手動跑 `collect-editorial-intake.mjs --phase late-start --week <本週一> --baseline <上週最後交易日>`。基期不是「上週五」——10/9 國慶補假休市，填 10/9 會查無行情。
- **FinMind 共用帳號會被別人用爆（HTTP 402）**：對帳單 collector 走 FinMind；額度是滾動一小時，用 `v2/user_info` 看 user_count，降到夠用再補觸發 postclose。
- **圖卡 tick 先花約 10 分鐘巡查前集欠卡，才平行跑錄前互審**，而且 tick 幾乎無縫連跑、一直占 production lock；要手動 `run-podcast-delivery-job.mjs --repair` 時先 `systemctl --user stop jcv-podcast-today-cards.timer`，跑完再開。
- **研究包被已消費的 writing brief 綁 SHA，沒有受控重綁入口**：互審若只剩研究包問題，主筆改不了（會還原），正式 recording-ready 出不來。EP63 本人選「現在送 Notion 直接錄」，用 `sync-staged-recording-notion.mjs ep<N>`（草稿同步，非可錄收據）。受控修訂入口待實作。

- **錄完後自動出卡會全擋**：放 `recording-completed.json` 後市場投影回 NOT_APPLICABLE，card job 重建研究 brief 必然漂移（INPUT_BLOCKED）。週三族群榜要在錄完前出卡，或錄後走人工：Code 出卡＋Claude／Codex 各寫 manual-*-review.md＋`--verify-reviewed`。族群榜卡還要正式 `ep<N>/draft.md`（staged exact bytes 升格，見 EP63 post-recording-promotion.json）。

**Why:** 這些都讓 EP63 錄前多卡 1–2 小時。
**How to apply:** 週三開工時對照這張單先排除；相關 [[cards-on-vm]]、[[staged-edit-triggers-author-run]]。

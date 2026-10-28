# 週五「下週族群表態」接續修復（2026-09-27）

## 實際破口

Claude 獨立覆核指出：研究主線可在週五 23:59:59 前合法發行，release lane 也容許週六 00:00–02:00 補齊原料，但圖卡 lane 23:00 關窗後只接「未發行、有正式漏發結算」的週。合法晚發行反而被判 `card_deadline_passed_unverified`。Claude 在 repo 外隔離 fixture 重現了週六 00:30 已發行與漏發兩種結果；原文留在 workspace `.tmp/podcast-friday-role-audit/claude-review.md`。該時間點是情境測試，不是 EP60 自然排程結果。

## 當版改動

- `tools/lib/research-mainline-preflight.mjs` 增加兩條 lane 共用的 `verifiedMainlineForEpisode`，只接受同集的 `ISSUED_VERIFIED` 或合法 `TERMINAL_VERIFIED`。
- `tools/run-podcast-release-job.mjs` 使用共用判定，不再各自列一份狀態條件。
- `tools/run-podcast-card-job.mjs` 對 EP60+ 同集正式發行，在週五 23:00 到週六 02:00 前持續容許未用的既有圖卡輪次；正式 preflight 未過、單有 issuance 檔案、沒有 finalization、兩輪已耗盡，都不會因此放行或加購第三輪。原本 EP58+ 已驗 terminal 接續保留。
- 同組四個 manifest 欄位引用同一張圖，現在只計一張且列重複宣告缺件；不再能以 4/4 假完成。
- EP60+ 出卡模型的實際 brief 明講 EP58 `shot.mjs` 是硬編舊集／v1-v2 的歷史 renderer，只可參考版型；必須按當集已驗 policy_ref 與官方交易日重建 v3 進出場窗。這避免直接複製舊 renderer，但仍不是新集出卡成功的證據。
- `cowork-workflow.md` 的排程責任同步寫明這個時窗，避免文件仍指示只接 terminal。

## 驗證與未完成

- 新負例先重現：同一張圖重複宣告原先被算 `4/4`；修後 `1/4`、`MISSING`。
- 新逾時反例先重現：週五 23:10 正式發行原先回 `REPAIR_REQUIRED/card_deadline_passed_unverified`；修後能走到等待正式卡片原料，週六 00:10 同樣可續，02:10 仍關窗。未登記 issuance 實跑 preflight 仍不放行。
- `node --test tools/run-podcast-card-job.test.mjs tools/run-podcast-release-job.test.mjs tools/podcast-friday-drill.test.mjs`：125/125 PASS。
- 尚未驗證 EP59（2026-09-30 週三）與 EP60（2026-10-02 週五）的自然排程、兩模型實際出圖、Notion、發布；屆時依當輪回執分別判定，不用這份測試宣稱完成。

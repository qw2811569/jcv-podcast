# 週五 145 項測試獨立審計（2026-09-26）

Claude Opus 5.5 唯讀逐檔審核 `check-friday-events.test.mjs`、`run-podcast-author-job.test.mjs`、`run-podcast-delivery-job.test.mjs`，並在隔離副本改壞產品碼做 mutation test。完整逐項紀錄在工作區 `.tmp/ep58-sector-closure/test-suite-audit-claude.md`；此檔記決策與實際處置，不把「數字變少」當品質。

結論：145 項中可安全刪除 0；8 項可表格化合併為 3 項，但每個輸入列與斷言仍要保留，執行時間只省數十毫秒，這輪不做。三檔合跑約 1.6 秒。值得先修的是六個 mutation 可逃過原測試：重複 event marker、forward broadcast、legacy stance basis、互審執行順序、三階段標籤與 reviewer 角色。

本輪已在原測試檔補同事件 marker 重複的負例、forward `broadcast:false`、缺 `legacy_stance_basis`；delivery 收據負例重新簽 hash，讓測試真的命中順序、標籤與角色檢查。author 事件檔缺件的 fixture 改成符合真流程：研究階段不先擋，writing prepare 升格時擋。沒有放寬產品 gate，也沒有為縮數量刪案例。

實跑：

```
node --test tools/check-friday-events.test.mjs tools/run-podcast-author-job.test.mjs tools/run-podcast-delivery-job.test.mjs tools/promote-friday-events.test.mjs tools/podcast-friday-drill.test.mjs
tests 175
pass 175
fail 0
duration_ms 1666.720291
```

175 是 145 原三檔加上 promote 17、drill 13；本輪新增的是測試內的負例列，不是另外加 30 支重複測試。不能從本機 175/175 推論 hosted CI 全綠：Claude 查到最近一輪 hosted CI 在進入 `npm test` 之前，因 EP52 `definition-lock.json` 缺件而失敗，該整體鏈仍需另驗。另有 launcher opt-in 測試寫死主 repo 路徑，應搬到主 repo 的 launcher suite；這不是重複測試，暫未搬動。

後續針對「不增加測試數、只補真正會漏寫的路徑」再查官方休市表 producer：同一支既有測試加入下載途中 active episode 改變的負例，原程式錯誤回 `WRITTEN`；已改成下載後重驗 registry 集號與日期，回 `SOURCE_RACE_BLOCKED` 且不寫舊集。另有一支 v2 漏發登記測試原 fixture 缺官方日曆而誤紅，已補 fixture，不放寬漏發判定。實跑 `node --test tools/research-mainline-v2-first-trading-day.test.mjs tools/run-research-mainline-job.test.mjs tools/research-mainline-strategy.test.mjs`：53/53 pass、180.72575ms。這仍不等於下週自然排程完成。

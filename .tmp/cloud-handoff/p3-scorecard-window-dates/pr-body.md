## 摘要

每週對帳單抬頭「本週」窗口從 `本週 10/06–10/13` 改成 `本週 2026-10-06(Tue)–2026-10-13(Tue)`，兩端星期由 ISO 經既有 `cardDateLabel()` 計算（EP63 卡面審 B5）。

## 變更

- `podcast/tools/lib/scorecard-render.mjs`：`weekWindowLabel` 改用 `cardDateLabel` 組兩端；非 ISO 或起日 ≥ 截止日直接 throw。
- `podcast/tools/gen-weekly-scorecard.mjs`：只更新寬度註解（實測值）。gen 的 DOM 自檢原本就用同一個 label 當期望值，自動同步。
- `podcast/tools/lib/scorecard-render.test.mjs`：驗收字串、跨年非週二、拒收倒置／非 ISO。
- `verify-weekly-scorecard.mjs` 未改（不比對抬頭窗口）。

## 版型

Chromium 實渲染 ep55/57/59：抬頭文字 658px → 872px（可用 960px，餘裕 88px ≥ 門檻 15px），仍單行；垂直餘裕不變（14.7px），所以不另起一行。

## 驗證

- `node --test podcast/tools/lib/scorecard-render.test.mjs`：13/0；mutation（手打 Tue、缺年份、舊 MM/DD、拿掉倒置檢查、gen 樣板手打）全部被抓到。
- `run-weekly-scorecard.test.mjs` 14/0、`card-renderers-linux.test.mjs` 5/0。
- verify／collect-prior 測試與 `check-card-qa.mjs`：雲端缺 P1 workspace 與開發機字型，與乾淨 base 同樣紅，需開發機補跑。

## 注意

renderer 的 SHA 綁進交付收據，合併後對已交付那週跑 `scorecard:check` 會轉「待複核」（不會覆寫舊卡）。

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01MDq2v72rkwr3hY1W4JL4ti

# 研究主線第 1–4 週回顧：證據封存，非正式簽核

2026-09-26(Sat) 將 workspace `.tmp/ep58-correction-review/` 的四份獨立／互審原文逐 byte 複存於此；`cmp` 四份皆相同。它們記錄當時各自看到的程式與資料版本，後續程式已變動，不能把其中的暫時性缺口敘述直接當成當前狀態。

| 原文 | SHA-256 |
|---|---|
| `codex-provisional.md` | `03ddc20405f2b372798abeaa2800e7c7cc7797781c570be1accac4ce5c3577f5` |
| `claude-provisional.md` | `45790b99cede417f7b5b31a3dc14047f9ed6b6b8c9d699ef8eeb34ebab37e13d` |
| `mutual-codex-provisional.md` | `8c4258fb1fa6d1f1d5998c32877945c07c95c653f59a696163f88ea896399577` |
| `mutual-claude-provisional.md` | `b3bf356ae570200b2b0a8b1b2aabe8eaa807adfab4b17a30ac5aa6e2d9350851` |

共同的資料結論：seq 1 EP52 為主動 CASH、seq 2 EP54 奇鋐一筆股票 call 判平手、seq 3 EP56 與 seq 4 EP58 為漏發。唯一股票樣本不足以宣稱策略勝率；漏發不是 CASH。EP56 另有週五休市的日曆設計缺口。這四份稿件的共同判斷是**暫不簽正式策略回顧**，並非策略已驗證成功或失敗。

當版檢查 `node tools/run-research-mainline-preflight.mjs --check` 回 `FOUR_WEEK_REVIEW_REQUIRED`；`data/strategy-evaluation/research-mainline-shadow-index.json` 的 `reviews` 仍為零。此目錄不充當 `review_evidence_refs` 的 canonical 路徑、不寫 `index.reviews[]`、不解鎖 seq 5。正式簽核前，需按當版 checker 重新核對四週數值與官方 raw 的可重播保存、雙方當版互審、實際簽核，以及 2026-10-09(Fri) 休市的後續規則裁決；不能只因檔案存在就打 10/10。

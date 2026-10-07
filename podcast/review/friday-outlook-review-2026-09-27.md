# 週五「下週族群表態」錄前防漏互審 · 2026-09-27

範圍：EP60 起的週五主筆與三階段互審提示；不改 EP58 已錄稿、卡片、行情、registry 或排程。

## Claude Code 唯讀反證

結論 `REVISE`（方向接受）。原提案「具名最可能先表態」可能在證據分不出先後時逼主筆硬挑第一名，也可能與晚間四象限卡的掃描結果看似互相矛盾。另指出：研究端原句「不預寫具體族群」與寫稿端具名產業優先序衝突；規則若只寫進 prompt，後續重寫 prompt 會消失。Claude 確認首讀、Codex 跨模型反證與最終互讀三份提示均收到要求，未把卡片晚間定案誤解成口播可空白。

## 整合裁決與驗證

- 將口播要求改成已凍結最新完整交易日的**相對優先序**；若證據分不出先後，可明講沒有族群勝出、現金優先，並交代最接近的族群缺什麼。不為等晚間掃描延後錄音，不預填四象限個股名單；事後卡片籌碼結果不同，照實並陳。
- 將「不預寫」限定於 carousel 欄位的卡片名單；口播錄前產業判斷不在此限。相同原則寫進 `editorial-method.md`，主筆和三位 reviewer 的提示均會讀到。
- `node --test --test-name-pattern='週五研究 prompt|EP59 週五：研究同一輪|Wednesday and Friday: three separate model calls' tools/run-podcast-author-job.test.mjs tools/run-podcast-delivery-job.test.mjs`：3/3 PASS。定點檢查涵蓋週五研究／寫稿兩階段、三份 reviewer 提示，且週三提示不混入週五要求。`git diff --check`：PASS。

此輪只證明流程提示與互審讀入接線。是否真的不漏、判斷是否有深度，仍以 EP60 實際錄前稿、互審原文與三組成卡驗收；不能用 prompt 測試宣稱成品完成。

## 第二輪：Claude 對錄前防漏 gate 的反證與修正

Claude 唯讀覆核原文：工作樹 `.tmp/podcast-friday-outlook-closure/claude-review.md`，裁決 `REVISE`。我原先新增的「下週 × 族群／現金 × 排序」字串檢查有兩個真問題：上週圖卡名稱《下週族群風向》加「撤回」即可把只有開獎的稿誤放行；「下個禮拜，新錢先放著」這類自然口語反而被擋。Claude 另查明 EP58 錄音當時仍是 staged／Notion 稿，沒有走到 `draft.md` 的 recording-ready，所以只守最後一道出口無法阻止同類事故。

已刪除該字串檢查。EP60 起週五第二段改用不口播的 `<!-- friday-outlook -->` 錨點與至少 40 字可見正文，位置、重複、code fence／HTML 註解與「見圖卡」短句都檢查。唯一驗證邏輯在 `tools/check-friday-events.mjs`，由 `tools/check-cowork-staged.mjs` 的 writing check 與最終 Friday events／recording-ready 共用。主筆提示、`editorial-method.md` 與互審提示同步指向這塊口播；語意品質、具名比較、證據與改判點由跨模型互審判定，不把字數 PASS 說成觀點 PASS。

Claude 建議 EP60 起 forward event 至少一件；這點**不採納**。當週可能沒有雙證支持的事件，硬設一件會逼主筆湊催化，與「現金優先、不硬挑」衝突。保留現行 0–3 件契約；但當版 reviewer 仍須逐字查下週改判點是否可反駁，缺證據就退稿，不虛構事件。其餘錨點、共用 parser、staged 前置驗收與負例均採納。

驗證：`node --test tools/check-friday-events.test.mjs tools/check-cowork-staged.test.mjs tools/check-recording-ready.test.mjs` → 97/97 PASS。新負例涵蓋只有開獎、標題假冒、第一／第三段、fence、外層註解、重複 marker、短句、借下一個事件的口播湊字；正例使用主持人自然的現金優先與載板優先語句，不依賴檢查器字彙。EP60 未到，尚無無人值守實跑證據。

後續再收緊錨點必須獨立成行，補 inline 反例；主筆 EP60 提示與三位互審者讀取錨點的定點測試通過。`npm run test:podcast-runtime` → 805/805 PASS；`node --test tools/check-recording-ready.test.mjs` → 55/55 PASS；`git diff --check` → PASS。這些是本機回歸，不等於 2026-10-02(五) 無人值守錄前成品已驗收。

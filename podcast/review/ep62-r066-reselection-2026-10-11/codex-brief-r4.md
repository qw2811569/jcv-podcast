# Codex R4：EP64 開獎前補齊兩支直接讀者＋股名正則

接續同一任務。工作目錄 `/home/chenkuichen/app/jcv-podcast`，HEAD `41d41f1`（R066 已登記並升格，已提交）。開工先跑 shared-context check，非 PASS 就停。

## 現況

- EP62 R066 登記 entry `72a992f8…`（frozen_at 2026-10-11T05:25:31.499Z），升格紀錄 `data/card-jobs/ep62/friday-reselection-promotions.jsonl`；活檔已是新五檔 6672、4979、6488、4763、4915，背景 2449、6805、8021。
- 你 R3 列的「仍需改」兩支：`tools/selection-validation.mjs` 不接受 R066 的 `ep62-r066-validation-issuance/v1`；`tools/q3-confirmation-shadow.mjs` 重播舊 experiment 要用留存原件，並需知道 live 名單改了。
- Claude 審查另發現：`freeze-published-calls.mjs` 與 `r066DisclosureProjection` 的 disclosure 股名正則 `([一-龥]{2,8}(?:-KY)?)[*＊†\s]*${code}` 吃不到「材料*-KY 4763」（星號在中文與 -KY 之間），所以 EP62 disclosure 的 4763 name 是 null。

## 要做

1. `selection-validation.mjs`：EP62 讀 R066 validation issuance（含 original_issuance_sha256 綁定），EP64 結算 EP62 時以新五檔為公開母體；其他集數行為不變。先寫會失敗的測試。
2. `q3-confirmation-shadow.mjs`：EP62 的 shadow issuance／population 不改寫；舊 experiment 重播用 `reselection-versions/<subject>/originals/` 的留存原件；append-only 註記 EP62 live Q3 依 R066 改為 4979／6488（登記時間、entry sha），結算時 live 對照用哪一組要在註記與輸出寫清楚，不得默默換。先寫會失敗的測試。
3. 股名正則：讓 `材料*-KY` 這類名稱抓得到（「*」可出現在中文與 -KY 之間），`freeze-published-calls.mjs` 與 `r066DisclosureProjection` 用同一規則。**EP62 已登記／升格的 bytes 不改**（4763 name 維持 null，屬已凍結事實）；只影響之後的 freeze。補測試。
4. 背景三檔結算入口（研究用、不上卡）：EP64 開獎時能以同一門檻算出 2449／6805／8021 的結果，寫到獨立研究檔（append-only），不進 verdicts、scoring-population 或任何卡面。做不到就寫明後續做法。

## 完成條件

- `npm run -s test:podcast-runtime`、`cd podcast && python3 -m unittest discover -s tests` 全過（注意：測試不可依賴 EP62 活檔是登記前狀態，要用留存原件建 fixture，同 R3 修正後的 `ep62-reselection.test.mjs` 作法）。
- 列出新增／修改 runtime 檔與 SHA（我來 pin）。
- 更新 `delivery.md` 加 R4 段，最後訊息寫：每項修法、測試名與數字、背景結算入口用法。

## 禁止（同前）

不 commit／push、不寫 Notion、不貼 IG、不跑 mark-published、不部署、不刪鎖；不改 `owner-rulings.jsonl`、R066 登記 entry、升格紀錄、留存副本或已升格的 EP62 活檔；不碰 P1／P2；不改判定門檻、觀察窗、基準。

# Codex R3：EP62 R066 登記後升格（活檔換新版、原件留存）

接續同一任務（R1／R2 brief、`delivery.md`）。工作目錄 `/home/chenkuichen/app/jcv-podcast`。開工先跑 shared-context check，非 PASS 就停。

## 現況

- 主責 Claude 已實看並簽 ACCEPT（`data/card-jobs/ep62/r066-candidates/2026-10-11T05-14-10-670Z/claude-review.md`），並於 **2026-10-11T05:25:31.499Z 正式登記**：`data/card-jobs/ep62/friday-reselections.jsonl` 一筆，entry sha256 `72a992f8996e14839e95a60b49d45385e8ee0103531f061cd88c0f682ce202d3`，subject `dbd42785…`，新五檔 6672、4979、6488、4763、4915，背景 2449、6805、8021。log：`podcast/review/ep62-r066-reselection-2026-10-11/claude-freeze.log`。
- 這筆登記 entry、`reselection-versions/<subject>/` 裡的 receipt／originals／after 一律不可改；新程式必須能驗證這筆既有 entry。

## 問題

`ep62/` 底下的活檔（`published-calls.json`、`frozen-calls.json`、`forecast-contracts.json`、`selection-validation-issuance.json`、`下週族群風向/` 的 card-data／HTML／四張 PNG，以及新增的 `r066-preflight.json`）還是舊版或不存在。會經 R066 resolver 的 consumer 已讀到新名單，但還有 19 支直接讀活檔、不經 resolver：`lib/biaotai-disclosure.mjs`（卡上「④ 歷史 N 筆」等公開數字）、`scan_biaotai.py`（同象限冷卻）、`render-friday-carousel-draft.mjs`（EP64 上週開獎頁）、`build-cowork-brief.mjs`（EP63／EP64 寫稿資料包）、`sync-notion-calls-db.mjs`、`selection-validation.mjs`、`biaotai-legacy-comparison.mjs`、`q3-confirmation-shadow.mjs`、`open-loops.mjs`、`podcast-recording-deadline.mjs`、`check-biaotai-card-disclosure.mjs`、`check-biaotai-disclosure.mjs`、`check-research-mainline-strategy.mjs`、`check-roster-coverage.mjs`、`lint-deliverable.mjs`、`lib/card-output-applicability.mjs`、`lib/friday-fixed-units.mjs`、`prepare-ep58-friday-release.mjs`、`backtest_biaotai_q34.py`。本人發 IG 也是從 `ep62/下週族群風向/` 拿圖，現在那裡是舊圖。

## 要做：升格（promotion）

1. 新增升格步驟（建議 `tools/promote-ep62-reselection.mjs`，支援 `--check`）：先完整驗證既有 sealed 登記；確認每個活檔目前 bytes 等於 `original_files` 留存副本（不存在的新檔例外），再把 `outputs` 列的 11 個邏輯檔以 atomic replace 換成 `after/` 的新 bytes；寫一筆 append-only 升格紀錄（獨立檔，不改登記 entry；綁登記 sha256、每檔舊 SHA、新 SHA、時間）。只能升格一次；中途失敗要能安全重試或明確 BLOCK，不得留下半套。
2. resolver 調整：已升格時，EP62 的 FROZEN／R064 base 驗證對這 11 個檔改用 `original_files` 留存副本；活檔必須等於 R066 新 outputs；未升格時維持現行行為。`fridayArtifactFile` 映射在升格後指回活檔即可（同 bytes）。
3. 測試（先 red 再 green）：升格後 resolver 綠；改任一升格後活檔、留存副本、升格紀錄、登記 entry 都 BLOCK；第二次升格 BLOCK；未升格舊路徑照舊。另以 fixture 模擬升格後，實際呼叫至少 `lib/biaotai-disclosure.mjs` 的 published-call 讀取、`scan_biaotai.py` 冷卻讀取、`render-friday-carousel-draft.mjs` 的上集名單讀取、`build-cowork-brief.mjs` 的 published-calls 讀取，證明讀到新五檔、讀不到背景三檔。
4. `ep62/下週族群風向/` 其他檔（`draft-roster-projection.json`、`render-qa.json`、`render-options.json`）照 R064／R066 現行保護處理；若有 EP62 卡片檢查因此誤判，修檢查或寫明處理，不要改原件。
5. 可選（快就做，不阻擋）：Q3 shadow 若需知道 EP62 live 已依 R066 改為 4979／6488，只 append 註記，不改 issuance／population；EP64 開獎時舊三檔的背景結算入口（只進研究紀錄、不上卡）——做不到就在 delivery 寫明後續怎麼算。

## 完成條件（不要自己升格）

- `promote-ep62-reselection.mjs --check` 對真實 EP62 PASS；**不執行真正升格**，停在待 Claude 執行。
- `npm run -s test:podcast-runtime`、`cd podcast && python3 -m unittest discover -s tests` 全過；更新 runtime pin 清單（含新工具）。
- 更新 `delivery.md`（改寫成 R3 現況），最後訊息寫：升格會換哪些檔（舊→新 SHA）、測試名與數字、19 支直接讀者各自升格後的狀態（自動正確／仍需改／不相關）、可選項有沒有做。

## 禁止（同前）

不 commit／push、不寫 Notion、不貼 IG、不跑 mark-published、不部署、不刪鎖；不改 `owner-rulings.jsonl`、登記 entry、留存副本；不碰 P1／P2；不改判定門檻、觀察窗、基準；不從池外補股。

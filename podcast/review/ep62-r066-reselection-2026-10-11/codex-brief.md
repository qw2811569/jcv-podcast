# Codex 任務：EP62 下週族群表態依 R066 發布前重選（實作＋實跑）

工作目錄：`/home/chenkuichen/app/jcv-podcast`（P3，branch `migration/podcast-standalone-20261007`，HEAD a2682db）。開工先跑 `python3 /home/chenkuichen/.config/jcv-development/shared-context.py check`，非 PASS 就停。

## 本人裁示（唯一授權來源）

- `podcast/decisions/owner-rulings.jsonl` 第 64 行 R066，本人原話「改新規則」，line SHA256 `82b3770dfc971cae684c54acf1bb3eaf1d3e6f428d8d7fe49d94511bef47e6a3`。內容：EP62 尚未發布、觀察週 2026-10-12(Mon) 尚未開始，對已凍結的 EP62 掃描依 R065 新挑法重選②③④。
- R065（第 63 行）裡「EP62 已凍結的卡照現狀發布，不重選」由 R066 取代；R065 對 EP64 起的規定不變。
- 注意：`podcast/review/biaotai-r065-pool-fix-2026-10-11/` 裡提到的「R066」是已移除、非本人原話的 Claude 更正草稿（`rejected-r066-ledger.jsonl`），跟現在第 64 行的本人 R066 無關，不要混用。
- 不得修改 `owner-rulings.jsonl`。

## 要做到的結果

1. **席次**：用同一份凍結掃描 `podcast/ep62/biaotai-scan.json`（SHA `07792caf8655783aa76e4e4c7c747269cf1b4e18cbb94b16fb8305d8328c5379`），不重抓行情、不重跑市場資料。以 `q34-r7-2026-10-11` 與 Q2 seat policy r2（`tools/lib/biaotai-seat-policy.mjs` 的 `rankPublicSeats`／`legacySeatRankings`）在原合格池（資格、冷卻、UNKNOWN 照原凍結池）排序。唯讀示範見 `podcast/review/biaotai-r065-pool-fix-2026-10-11/ep62-readonly-demo.json`：②騰輝電子-KY 6672（池僅 1 檔，照 R065 池不足規則有幾檔發幾檔）、③華星光 4979＋環球晶 6488、④材料*-KY 4763＋致伸 4915。新名單必須過現行正式 preflight（`tools/preflight-new-call.mjs` 同等檢查）；被正式檢查擋下的，依 R065 同排序遞補，結果以正式檢查為準。①維持 EP62 原狀（研究主線 MISSED_ISSUANCE，R063 文案）。觀察窗 2026-10-12～2026-10-16、判定門檻、基準都不變。
2. **登記時間**：新席次的正式登記（凍結／issued_at）必須早於 2026-10-12T01:00:00Z（台北 09:00）。請在 2026-10-11 22:00（台北）前交可審成品，留時間給審查與修正。來不及就停在可審狀態並回報，不得補造時間戳；屆時 EP62 照原凍結版發布、R065 自 EP64 起。
3. **append-only**：原 PREPARING／PROMOTED／FROZEN 三行、R064 copy amendment、以及原凍結輸出（`ep62/published-calls.json`、`frozen-calls.json`、`forecast-contracts.json`、`selection-validation-issuance.json`、`下週族群風向/` 的 card-data／HTML／PNG）一個 byte 都不改寫；先留存原 bytes 與 SHA，再寫新版。新收據要綁 R066 line SHA、凍結掃描 SHA、r7 policy SHA、Q2 seat policy SHA、原 FROZEN 與 R064 收據 SHA，並寫明舊席次（京元電子 2449、富世達 6805、尖點 8021）轉入背景對照、不進公開計分。設計可二選一，你決定：(a) 延伸 R064 的 resolver 鏈，加一種只限 EP62／R066／窗前的重選紀錄；(b) 原凍結版作廢＋同一 pipeline 重發一組新的 PREPARING／PROMOTED／FROZEN。無論哪種，R065 的 `auditPublicSeatPolicy`「ep<64 不得用 r7」對其他集數照舊擋，只有綁到 R066 的 EP62 例外。
4. **下游全部認新名單**：`tools/lib/friday-copy-amendment.mjs` 現有 13 個 consumer（check-card-process、check-card-source-alignment、check-ep-deliverables、check-card-qa、check-visual-signoff、mark-published、ep-deliverables.check-all、freeze-published-calls、prepare-reveal-inputs、verify-publication、verify-published-calls、run-podcast-card-job、prepare-friday-release）以及 EP64 開獎會用到的 compute-verdicts／reveal 流程，都要解析到新席次；舊席次永遠不得被公開計分。要有測試證明：新名單被讀到、舊名單不被計分、竄改任一舊檔或新檔會 BLOCK、R066 收據不能套到 EP62 以外或窗開之後。
5. **卡面重出**：`podcast/ep62/下週族群風向/` 依新席次重出封面、03 籌碼矩陣、04 排行（02 上週開獎是 EP60 的開獎，內容不變）。文案由你主導，照本人對卡片文案的既有要求（`card-format-system.md`、`audience-and-tone.md`、`voice-profile-奎叔.md`、EP62 現有卡面語氣）；①保留 R063／R064 的研究結論文案。卡面不得暗示新名單在節目裡講過（已上架的 EP62 音檔口播的是京元電子、富世達、尖點；逐字稿與 Notion 不動）。1080 原圖＋240 縮圖實看。Codex 與 Claude 各一份同 subject 的 ACCEPT（格式照 R064 的 REVIEWER／CARD_REVIEW_VERDICT／CARD_SUBJECT_SHA256／COPY_VISUAL_1080_240）；Claude 那份由我（主責 Claude）實看後寫，你備好 subject 與待審清單即可。
6. **Q3 shadow**：`podcast/ep62/q3-confirmation-shadow-issuance.json` 與 v1 policy／index 不改寫；若 shadow 需要知道 live 席次改了，只能 append 註記。
7. **既有 release blockers**（raw dir 被算成卡組、deliverables 缺 canonical draft 等）不在本任務範圍，不補造、不繞過；但本任務新增的檢查要全綠。

## 驗收

- 先寫會失敗的測試再實作（TDD），貼 red／green log。
- `npm run -s test:podcast-runtime`（repo root，現為 1496）與 `cd podcast && python3 -m unittest discover -s tests`（現為 214）全過。
- 列出所有新增／修改的 runtime 檔給 `deploy/vm-runtime-manifest.json` 重新 pin（我來 pin，不必自己改 manifest）。
- 交付寫到 `podcast/review/ep62-r066-reselection-2026-10-11/delivery.md`：新席次（含每檔正式檢查結果）、新收據路徑與 SHA、原檔留存位置、測試結果、待 Claude 審的 subject SHA、未完事項。

## 禁止

不 commit、不 push、不寫 Notion、不貼 IG、不跑 mark-published、不部署、不刪鎖、不改已錄音檔／逐字稿／已發布事實；不碰 P1／P2 checkout；不改判定門檻、觀察窗或基準；不從池外補股；模型呼叫只走既有 launcher。

## 反駁我至少一點

我傾向 (a) 延伸 resolver 鏈（13 個 consumer 已會解析 R064 鏈，改動面較小）。如果你認為 (b) 作廢重發比較乾淨或比較不會漏，請直接說理由後照你的判斷做。

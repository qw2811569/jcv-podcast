# Codex 任務：給 P4 IMAP 監看用的 Telegram sender 入口（P3 持有憑證）

工作目錄 `/home/chenkuichen/app/jcv-podcast`。開工先跑 `python3 /home/chenkuichen/.config/jcv-development/shared-context.py check`，非 PASS 就停。另一個 Codex 正在同一工作樹做 IMAP 接線（`podcast/review/imap-ep63-wiring-2026-10-13/`，會改 `run-cowork-handoff.mjs`、`build-cowork-brief.mjs`、`check-cowork-brief.mjs` 等）：**你只新增檔案**，不改那些檔，不改 `package.json`、`deploy/vm-runtime-manifest.json`（我來加測試清單與 pin）。主工作樹他人 dirty 檔不動。

## 授權

P4 帳本 `/home/chenkuichen/app/jcv-courses/lecture/新手投資講座/industry-map/research/decisions/owner-rulings.jsonl` 第 16 行 IMAP-R016：本人同意 IMAP 告警沿用既有 Podcast Telegram 管道；只送 deadline missed、earlyMismatch、到期／恢復等事件，先做一次本人實收測試；不搬移 P3 credentials。

## 需求（P4 jcv-courses-74 提出）

P4 的 IMAP 監看程式在開發機（jcv-code-dev），每 10 分鐘＋交易日 16:45 讀正式 status。事件很少：16:45 無當日早版、19:30 無當日全市場版、earlyMismatch、連續失敗、恢復；可選每日 23:00 摘要。

做一支 P3 持有的本機 sender，例如 `podcast/tools/send-imap-alert.mjs --event-id <id> --text-file <path>`（或 stdin），用 P3 既有 production-notify／Telegram 實作與 `podcast/data/production-notify/telegram-channel.json` 的 env 入口送出；回傳 JSON（sent／deduped／rate_limited／disabled／error）與 exit code。要求：

- 憑證留原處：P4 呼叫者看不到、讀不到 token；輸出與收據不含 token、chat id。
- 同一 eventId 只送一次（append-only 去重紀錄，放 `podcast/data/imap-alerts/`）；全域頻率上限（建議每小時 6 則、每日 30 則，超過回 rate_limited 並記錄）；文字長度上限、只收純文字、加固定前綴「【產業地圖】」。
- `--dry-run` 不送出、只驗輸入與去重；`--check` 唯讀報告設定是否可用。
- 先 red 再 green；測試用假 transport，不真送。另跑你新增的測試檔與 production-notify 既有相關測試全過；列 runtime pin 清單與要加進 `test:podcast-runtime` 的測試檔名。
- **不要真的送任何訊息**；實收測試等本人同意後由 Claude 執行。

## 交回

`podcast/review/imap-alert-sender-2026-10-13/delivery.md`：介面（給 P4 的呼叫說明，一段可直接轉貼）、去重與頻率規則、收據位置、測試結果、pin 清單、待辦。不 commit／push、不部署、不改正式機、不碰 P1／P2／P4 checkout。

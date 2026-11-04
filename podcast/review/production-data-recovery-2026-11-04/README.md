# EP69 正式資料恢復包（2026-11-04）

進度：來源根因已重現，精確兩檔補丁及隔離正／負測試通過；正式未套用，今天原料與 App 成稿尚未完成。

- `source-manifest.patch`：只將 producer 正常更新的預覽頁從 fixed source manifest 移至既有 mutable-input policy。
- `bundle.json`：基線、補丁與兩檔 before／after SHA；其餘 463 筆 source pin 不變。
- `verify-recovery.py`、`scorecard-fixture.mjs`：實跑未改 producer 及兩個 verifier；原版先重現拒絕，補丁後通過，程式／設定／pin 漂移及錯 host 仍拒絕。
- `verification.json`：本輪隔離驗證原件；不代正式或內容驗收。
- `verification-attempts.json`：兩次 fixture 設定負件；沒有重置正式操作或模型輪次。
- `input-inventory.json`：當期真原料盤點、日期口徑與實錄缺件。
- 操作、停止、回退及補料順序見 `docs/runbooks/podcast-generated-preview-recovery.md`。

正式 native 16:21 重查仍為原 manifest，唯一漂移仍是 11/3 18:31 正常更新的 `podcast/每週對帳單.html`。原件：P2 `.tmp/p3-data-audit-20261104/repair-preflight-pins.json` 及對應 transport 收據。

固定工單：`P3-prod-data-recovery-20261104`；owner `codex:01a1a59d-f0f7-75d2-a24f-7a1d673ddd2b`。`deploy/` 為工具保護範圍，本票交可審查 patch，不直接改保護檔或正式環境。必要 Claude 複審維持待審，不啟動已暫停的 Claude。

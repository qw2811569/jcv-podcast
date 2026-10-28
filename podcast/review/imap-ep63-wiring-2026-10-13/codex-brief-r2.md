# Codex R2：IMAP 接線補時序與 earlyMismatch

接續你 R1（`delivery.md`）。工作目錄 `/home/chenkuichen/app/jcv-podcast`，未提交狀態沿用。另一個 Codex 剛交付 `send-imap-alert.mjs`／`serve-imap-alert.mjs`／`lib/imap-alert-client.mjs`（`podcast/review/imap-alert-sender-2026-10-13/`），它的測試檔請一併加進 `package.json` 的 `test:podcast-runtime`；不要改它的程式。開工先跑 shared-context check。

## P4 已答（`p4-answers-20261013.md`）

早版合格判準：`status=="normal"`、`statusReleaseId==releaseId`、`marketTradeDate==expected`；status.json 早版為 normal／reasonCode OK／scope critical-early；不要求 scope full；stale／stopped／unknown 不收。本週 judgment `52f78cfe…c4c9c`、rubric `a8dedafa389b69bcbd1ef42ac447cb53c6d47ad6c929b8d7f28a77dddd78e633`，freeze 時固定帶 `--expected-judgment-sha`／`--expected-rubric-sha`（設定放 repo 內一處，可每週換）。你 R1 的 status gate 若與此一致就不改，不一致就對齊並補測試。

## 必修

1. **時序（Claude 決定）**：air_date 當天 16:45（台北）之前，reader 還沒有當日合格 packet 時，回可重試的 `IMAP_NOT_YET`：不寫 deferred、不寫 consumed、不產 research brief，讓下一個 post-close／author tick 再試；16:45 之後仍無合格包才寫 immutable deferred 並繼續研究。拿到合格包就照 R1 freeze。補測試：15:01 無包→NOT_YET 且無任何寫入；16:00 有 15:40 包→freeze；16:50 無包→deferred；deferred 後不換版。說明這對 15:01／16:00／17:00 tick 的實際效果。
2. **earlyMismatch 閉環**：凍結後若 P4 判定該 releaseId earlyMismatch（從 reader `status`／`release <id>` 可讀到的欄位，以現行 P4 公開欄位為準；不確定欄位名就寫成可設定並列待 P4 確認），錄音前檢查（`check-recording-ready.mjs` 或你判斷的錄音 gate）要擋「受影響的 IMAP 排名主張」，訊息清楚；已錄音／已發布則只在 `ep<N>/recording-corrections.md` 加更正列並要求新 revision，不覆寫凍結副本。補測試（假 reader）。
3. 全套 `npm run -s test:podcast-runtime` 與 Python 全過；更新 pin 清單（含 sender 三檔）。

## 交回

更新 `delivery.md` 加 R2 段（時序表、earlyMismatch 規則、測試數字、pin 清單）。停在待 Claude 審，不 commit／push、不啟用 timer、不建 EP63 entry、不送 Telegram、不碰正式機（唯讀 reader 除外）。

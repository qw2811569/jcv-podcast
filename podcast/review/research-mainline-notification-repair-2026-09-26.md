# 研究主線漏發誤報修復：Code × Claude 互審

日期：2026-09-26(Sat)。本檔只記本輪「不要把漏發報成成功／截止後靜音」的小修；**沒有**聲稱已建立 STOCK／CASH 自動寫入者、正式四週回顧或下週自然排程驗收。

## 根因與分工

Claude 唯讀查明：目前 `run-podcast-author-job.mjs` 不寫 research-mainline issuance；card runner 只消費正式發行或已驗的漏發結算。Mac 通知不是研究派工。更重要的是，原預檢把 `TERMINAL_VERIFIED`（含 MISSED）與正常發行同樣靜音，卡片已驗收時只報「圖卡完成」；到週六又可能變 `NOT_DUE`。Claude 原始設計反證：workspace `.tmp/podcast-mainline-writer/claude-review.md`，SHA-256 `170b23becfcf945ddfb92ca8883b5fc3dc2794695e32e69f7a9dc65cf076e791`。

## 這輪已接的程式

- 策略 checker 回傳通過 exact-ref 驗證的 `target_terminal_status`；預檢將它與正式 issuance 分開。已登記 MISSED 不再靜音；VOID 或類型不明不冒稱 MISSED。
- 預檢在當集週五截止後仍檢查 active Friday 的 terminal；逾期無登記時回 `MISSED_RECORDING_REQUIRED`，但**先**查四週結算／正式 review，沒有 review 就先回 `FOUR_WEEK_REVIEW_REQUIRED`，不叫 Code 做一件 checker 會擋的登記。
- 圖卡的兩條 `ALREADY_VERIFIED` 快路徑保留當版 `process_settlement`。若為 `MISSED_ISSUANCE`，通知標題是「圖卡已驗收／研究漏發」，不把 Q1 空格叫成主動 CASH。
- 獨立預檢遇卡關以 exit 4 呈現，通知送不出則 exit 3；card trigger 仍繼續跑其他獨立工作，不因此重買模型。

## 互審與實跑

Claude round 1 `REJECT`：兩條圖卡快路徑的欄位沒有測試牙齒，而且原預檢只在週五到期窗口報 terminal，真實 MISSED 是午夜後才合法。原文 `.tmp/podcast-mainline-writer/patch-review.md`，SHA-256 `3467e58e2f537a070c1541564029a865eb112117ac4b8837c75820602a5e07a9`。

Claude round 2 `REJECT`：逾期無登記的提醒排在四週 review 前，指向做不到的下一步。原文 `.tmp/podcast-mainline-writer/patch-review-round2.md`，SHA-256 `f71f983717b693ff5f8fc791c41bc57e71a862eec8261b220964c41a1fc652e2`。

Claude round 3 定點 `ACCEPT`：前兩項阻擋已解除；它在暫存副本移除兩條欄位，各有測試變紅，還把錯誤的 review 順序、集號與提醒文字逐一 mutation 成紅。原文 `.tmp/podcast-mainline-writer/patch-review-round3.md`，SHA-256 `1066888b9af15a7ec5d55601ef3d61027aee89cb8ff4d958e2b22020fb82dd1c`。Claude 另指出「四週尚未結算、截止後仍需 INPUT_BLOCKED」缺測試；Code 已在同一支測試補斷言，未增加另一個測試案例。

`node --test tools/lib/research-mainline-preflight.test.mjs tools/podcast-friday-drill.test.mjs tools/research-mainline-strategy.test.mjs tools/run-podcast-card-job.test.mjs`：**96 pass / 0 fail，約 2.25 秒**。`git diff --check` 通過。EP58 本機唯讀實跑：card `--check` 回 `ALREADY_VERIFIED`、三組各 4/4，且 `process_settlement=MISSED_ISSUANCE`；真 checker 回 `target_terminal_status=MISSED_ISSUANCE`；當下 preflight 回 `TERMINAL_VERIFIED/MISSED_ISSUANCE/review_required:true`，通知文字同時點名漏發與前四週 review 未簽。這不是當週自然排程或本人已讀通知的證據。

## 仍開放，不能說「已不會再漏」

1. **正式研究 writer 不存在。** 需獨立於稿件與圖卡，讓 Codex／Claude 各寫 memo、互審同一 decision SHA，程式再組裝驗證 issuance；不能讓 renderer 自動寫 CASH。截止後 MISSED 也應由程式如實登記，而非只通知。
2. **第 1–4 週正式 review 未簽。** index `reviews=[]`；暫行 memo 封存不充正式 signoff。EP54 唯一股票樣本用的兩份官方 raw 已依下節做定點備份，但正式 memo、互審與 signoff 仍缺。
3. **2026-10-02(Fri) 的出場日 2026-10-09(Fri) 休市。** 當版 v2 日曆連 CASH 都會擋，待本人裁定日曆處理；未裁定前不可花模型費用卻宣稱能發行。
4. **source control 仍有多個未版控 runtime 檔。** 本機通過測試不等於 clean checkout 可執行；本 repo 另有數百個非本任務 staged 檔，不得整包提交。


## EP54 原始價格證據的定點備份（不冒充全庫備份）

2026-09-26(Sat) 11:50 CST，兩份 `data/raw/` content-addressed TWSE JSON 用 `rclone copyto --immutable --checksum` 寫進既有私有 remote `gdrive:韭菜之聲-raw-備份/`；兩次均顯示 `Copied (new)`。檔名與本機 SHA-256 逐 byte 相符：

- `3bf98858f157fc389afef6759bd671e18cd07010da15c46a9917a8f4cd16642c.json`（09/14 原始價格，約 234 KiB）
- `02f2d0008779b260f3ccbfb174da8627125aae2624ffccfabb375d4c0fc68e8b.json`（09/18 原始價格，約 233 KiB）

其後 `rclone check data/raw 'gdrive:韭菜之聲-raw-備份' --include <兩檔> --one-way --checksum -v` exit 0，原始輸出為 `Using md5 for hash comparisons`、`0 differences found`、`2 matching files`。這證明驗收當下遠端有兩份相同 bytes，不證明未來不被刪、不是公開可重播存證，也**沒有**把 1078 份未列入全庫 `raw-backup-receipt.json` 的其他 raw 變成已備份。rclone 同時警告此 remote 使用即將於 2026 年停止的共用 Google Drive client_id；要另行處理，不把這項備份說成永久可靠。

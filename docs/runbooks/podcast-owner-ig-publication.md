# owner-ruled-card IG 發布章操作

本流程只適用 `source: owner-ruled-card`，一般集數仍走既有整集 release preflight。本 PR 不部署或蓋正式章；以下命令只供後續已授權的正式操作票使用。

2026-11-01(Sun)17:46 的既有 production Bridge operator 唯讀結果：metadata 確認 jcv-dev／jcv-dev-joyce-20260605，shared-context revision118 PASS；以正式使用者執行 `command -v moli` 回127，未安裝。正式機禁止為本流程安裝 Moli。

## 兩步現抓及蓋章

1. 開發機使用既有 `/home/chenkuichen/.local/bin/moli`（v1.1.19），Python 先 `shutil.which` 再解析絕對路徑執行；缺少時 BLOCK 並提示兩步流程。使用全新證據目錄，現抓不可用 `--html-file`：

```bash
python3 podcast/tools/public-release-context.py --fetch-ig-evidence https://www.instagram.com/p/De9elQdFGqe/ --frozen-at '<該集 recorded_at>' --evidence-dir /path/to/fresh-ig-bundle
```

此步自行保存 `fetch-receipt.json`、`page.html`、依序 `slide-N.jpg`，記每一檔 HTTP status／final_url／fetched_at／bytes／SHA256。429、登入殼頁、owner／shortcode／taken_at 不符、缺圖或圖不是真 JPEG／PNG 均 BLOCK。頁面 body 的 SHA 會隨動態內容改變，各次個別保存，不要求跨次相等；圖片 SHA 必須與兩份讀圖完全一致。

2. 把該證據包與 content receipt 及其引用的兩模型讀圖／圖片／日曆／輸入頁原件，透過既有正式 operator 的有界檔案交接帶到正式機；不搬憑證。正式蓋章明示 `--ig-evidence`：

```bash
node podcast/tools/mark-published.mjs ep66 --url https://www.instagram.com/p/De9elQdFGqe/ --content-receipt /path/to/ep66.json --ig-evidence /path/to/fresh-ig-bundle
```

此模式完全不連 IG，只能驗證證據包內資料自洽，不能驗證其來源。fetched_at 與所有 SHA 都在同一份可寫 JSON 裡，6 小時檢查只防拿到過期的包，不防有寫權的人改過時間或內容的包。此為 2026-11-01 Claude 明文接受的風險。包與每個 resource 的 fetched_at 都須距執行當下不超過6小時、不得未來；過期要回開發機重新現抓。重核固定檔名集合、全部 bytes／SHA／HTTP／final_url；重讀包內 HTML 的 og:url、JSON owner、shortcode、taken_at 及張數。兩份 `ig-independent-visual-read/v1` 分屬 `codex:*`／`claude:*`，依序綁相同圖片 SHA，EP 標籤和 code＋name＋quadrant 均完全等於凍結名單。不得拿舊 HTML 替代失敗的現抓；在有 Moli 的開發機省略 `--ig-evidence` 才會於執行當下現抓，失敗不自動降級。

貼文 taken_at 必須嚴格晚於 `selection_week_end` 台北當天23:59:59；同 shortcode 不得已有別集 published_versions、history 或 `ep*/publication-confirmations/` 原件登記（confirmation 不按副檔名篩選，所有一般檔案均掃 case-sensitive 原始bytes的候選shortcode；合法JSON也掃，因此無scheme、裸/p/或percent-encoded URL同樣受檢。confirmation命中按所在集目錄歸屬；history命中按可定位的JSON列episode，無法歸屬即BLOCK。別集命中BLOCK，同集命中不BLOCK；無法解析、不可讀或子目錄逐檔列binding_gaps並隨本次封存receipt保存。raw掃描的no-hit不豁免既有canonical history完整性／版本鏈門）。同集更正仍須 `--correction`，保留版本聯集；貼文晚於首交易日依 R075 只記錄，不影響計分。

## 封存與中斷恢復

每版保存至 `ep<N>/publication-evidence/<shortcode>/vN/`。固定集合：`content-receipt.json`、`visual-read-1.json`、`visual-read-2.json`、`calendar.json`、`input-page.html`、`input-slide-N.jpg`、`fetch-receipt.json`、`page.html`、`slide-N.jpg`、`receipt.json`；張數取自收據。多檔少檔均 BLOCK。history 記各檔 bytes／SHA 及版本 digest，verify 重新開檔核對，不需網路，也不因封存超過6小時失效。六小時限制是蓋新章時的證據新鮮度。

`verify-publication`／`verify-published-calls`／`freeze --settle` 不做發布 intent 恢復。有未完成 intent 時先核原件，再由已授權操作者明示：

```bash
node podcast/tools/mark-published.mjs ep66 --resume
```

只有 intent、history 尚未寫時，驗舊 snapshot／history 後刪該 intent 和該版本證據目錄，下一次正常命令重新現抓／驗包再蓋章。history 已寫、snapshot 未寫時，驗 intent／history／舊 snapshot／證據後只補同一版本，不再追加。成功後 intent 改名 completed；異常或竄改仍 BLOCK。`--resume` 只恢復，不新增章。

## 已知限制

這道關防範模型／流程錯誤，例如貼錯文、蓋錯集、讀錯名單或拿到舊資料；不防有寫權的人故意偽造。兩步證據包的 fetched_at 與所有 SHA 都在同一份可寫 JSON 裡，正式機只核自洽，不能驗證來源；6 小時只防拿到過期的包，不防有人修改時間或內容後重新組成自洽的包。此殘餘風險由 Claude 於 2026-11-01 明文接受，不新增簽章。

不做 OCR；名單內容靠 Codex 與 Claude 兩個不同家族模型讀圖作證，仍有共同誤讀或不實簽認風險，保留原圖／雙讀供事後稽核。history 是可變正式 runtime，不進安裝 manifest；有正式寫權者也可同時改 history 與 snapshot，該風險沿 r3 接受。自動巡檢本票只留提案，未接線。


## R075 typed source 與 legacy 研究狀態的界線（G15）

`checkResearchMainlineRevealState` 對 `source: owner-ruled-card` 且 `verdict_source: contract` 的來源，先核 exact definition-lock／窗口／call 母體／contracts pins，再呼叫原 R075 verifier。通過後回 `NOT_APPLICABLE_OWNER_TYPED`，刻意在 legacy research-mainline index／state／四週回顧檢查之前返回；R075 typed profile 不能借用 `research_mainline_settlement` 或 legacy issuance_ref。

這只表示該 R075 開獎不屬於舊模型帳，不授予舊帳通過，也不清除舊帳負件。歷史策略、issuance／settlement 與四週回顧仍由保留的歷史 checker／mainline-deadline 逐一回報。回歸測試以無效 legacy index 不擋已驗 R075 typed source、來源 pin 漂移照樣拒絕，固定這項預期。

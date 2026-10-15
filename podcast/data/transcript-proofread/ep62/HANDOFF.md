# EP62 ASR 錯字提案交接

- 任務：只交錯字提案及隔離驗證，不改正式來源、不寫 Notion。
- 提案：`proposed-fixes.json`，84 條；44 句 needs_listening；15 項 kept_as_spoken。
- 出處：本集 `published-audio/asr-large-v3/ep62-firstory.srt`、`cowork/staged/broadcast-script.md`、`data/stock-names.json`；逐條來源命中在 `fix-evidence.json`。
- 驗證：`validation-receipt.json`，建置器與閱讀投影 PASS；738 → 738 句，111 句局部替換；時間碼、阿拉伯數字與 274 個受保護檔案的 SHA 未變。`applied-diff.json` 留下全文差異。
- 本人界線：只修 ASR 誤聽，數字與買賣方向不據稿改寫；台星科法說「沒給營收、毛利率」保留。未做人工音檔聽校。
- 未完：回聽 `needs_listening`；本輪未做正式套用及同步，副本附帶詞庫候選因缺歷史稿件為 GAP。
- 下一步：由整合主責審查提案與疑點；另有明確授權才套入正式 `tools/asr-fixes.json` 的 ep62 段、重建與同步。本案不 commit、不刪鎖。

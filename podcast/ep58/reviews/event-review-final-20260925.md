# EP58《上週大小事開獎》當版內容與視覺複查

- 內容覆核時 `editorial.json` SHA-256：`fde94f3d46895ccb73c4088b79084c45c82f4c0fbdaf0a913145f32f1a0624a2`；人工簽名後 release 版 SHA-256：`258227257f6eef443277ce5600165a736630c6b95d4c27c1f203ff69e84a003c`。內容未改，只有 `review` 欄位從 pending 轉 approved。
- release HTML SHA-256：`b78b2b7e109bc9bea618238b076d3855e7b647d46fcef6d288042ca73df94001`；卡④ PNG SHA-256：`28e9d06dd0163d2c9a040915744345bfddc8aa2273dd58f09fffb9c967f4d9b4`，與 Claude 定點覆核所見圖片相同。
- Codex 跨模型複查：三件事分開講。國巨漲 5.45% 但沒有能驗證第三季毛利續航的新數字；奇鋐公司撤回條件未觸發，卻因同層股價落後而降回觀察；雙鴻漲贏也不追，且收回「整層一起被買」的說法。封面與內頁不再三次重播奇鋐降級或 EP56 的 7.04→20.25 差距。
- 明確反證處理：卡④早版「沒有整層一起漲」與列出的三檔全漲自相矛盾，已改成「各漲各的」；9/11 起算的孤兒報酬窗從副標移除，9/18–24 的三檔報酬與 9/29 再比較的窗口分開。卡②的 5.45% 只在主標一次，550→580 在副標，資料列放立場與升降檢查點。卡③的三個報酬數字只在資料列。
- 四張 1080 PNG 已親眼檢查：文字、日期與頁尾均無裁切；`node tools/check-weekly-taiwan-watch.mjs ep58 --slot fri --stage review` 與 `node tools/check-card-qa.mjs ep58 --html ep58/上週大小事開獎/EP58-上週大小事開獎.html` 通過。技術 PASS 不代替內容簽核。
- Claude 上一輪同模型第二讀（`.tmp/podcast-ep58-repair/event-review-card-final-claude-result.md`）僅因卡④上述矛盾 REJECT；修後當版定點讀（`.tmp/podcast-ep58-repair/event-review-card-one-line-claude-result.md`）ACCEPT。兩模型內容審查、兩組共八張 release 檢查與當版視覺 QA 均通過。未拿到 EP58 實錄逐字稿，現在只與錄前稿對照；不宣稱音檔已核、圖卡已公開。

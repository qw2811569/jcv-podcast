# EP62 R066 R2 待 Claude 實看與登記

正式 preflight PASS。subject：`dbd42785cf4a9a8aaf3b33b18b6f69d0369dcd22182dc8c94282ccda8440cc0b`。

acceptance：`data/card-jobs/ep62/r066-candidates/2026-10-11T05-14-10-670Z/acceptance.json`。

四張原圖在候選 `ep62/下週族群風向/`，四張縮圖在候選 `thumbnails/`。請實看同 subject，核對封面 footer 兩欄、卡②原版不變、卡③／④新五檔與原 scan 的數字、Q1 R063／R064 文案，以及更新註記只在 04 頁首一次且為實際日期。

請自己寫 `claude-review.md` 到本候選資料夾，包含 REVIEWER: Claude、CARD_REVIEW_VERDICT: ACCEPT、CARD_SUBJECT_SHA256: dbd42785cf4a9a8aaf3b33b18b6f69d0369dcd22182dc8c94282ccda8440cc0b、COPY_VISUAL_1080_240: PASS 四個獨立行。計算原件 SHA，追加 acceptance.reviews（reviews 不影響 subject），先跑 `node tools/freeze-ep62-reselection.mjs data/card-jobs/ep62/r066-candidates/2026-10-11T05-14-10-670Z/acceptance.json --check`。

僅由 Claude 在真實時間早於 2026-10-12(Mon) 台北 09:00 時執行正式登記；逾窗不得補造 issued_at/frozen_at。登記後讀回新五檔、背景三檔、兩版 bytes 與收據。Codex R2 未執行正式登記。若簽核前活檔改變，check 會擋，須重新產候選並重新實看同 subject。

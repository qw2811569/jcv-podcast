# Codex R2：EP62 R066 重選——補正式檢查資料＋修審查意見（停在待 Claude 簽核）

接續同一任務：`podcast/review/ep62-r066-reselection-2026-10-11/codex-brief.md`（R1 brief）與你的 `delivery.md`。工作目錄 `/home/chenkuichen/app/jcv-podcast`。開工先跑 shared-context check，非 PASS 就停。HEAD 已是 `0a5b583`（我合併了 formal-vm-runtime，只動 deploy/ 與 run-temporary-vm-lane，跟你的檔案不重疊）。

## 1. 放行：補抓正式檢查用的歷史序列（主責 Claude 授權）

R1 brief 的「不重抓行情」是指不重做市場掃描、不改凍結 scan／候選池／公開數字。正式 preflight 需要的一年價格序列可以抓，條件：

- 只用 `tools/preflight-new-call.mjs` 現有的 FinMind evaluator 路徑與主機既有 token 入口；不印、不複製 token。
- 請求一律截止 2026-10-08（end-exclusive 2026-10-09），與原 preflight 同一套 as-of／lookback 參數；原始回應照現行方式 content-addressed 存證，replay 只吃存證。
- 只抓 prefix resolver 需要的代號：先 6488、4763、4915；遇 HARD_BLOCK 才依同一原合格池排序往下抓必要遞補檔。不從池外補，不抓其他資料。
- 結果以正式檢查為準，名單可能因此改變；卡面、收據跟著正式結果走。

## 2. 必修（審查意見）

**F1（P1）解析時重驗活檔會變成定時炸彈。** `validateCandidate()` 在每次 `resolveR066Reselection()` 都重算活檔 SHA，包括 `card-format-system.md`、`audience-and-tone.md`、`voice-profile-奎叔.md`（根目錄檔、無 `/`，第 134 行會檢查）以及 `ep62/card-process-receipt.json`、`ep62/visual-signoff.json`、`ep62/audience-brief.json`、Q3 shadow 兩檔。規範文件每週都會改；EP62 的 visual-signoff／card-process 本來就要為新 PNG 和收尾重簽。凍結後任何一次正常修改，mark-published、verify-publication、EP64 開獎都會被擋。改法：活檔比對只在登記（freeze）當下做；登記後解析改驗 `reselection-versions/<subject>/originals/` 的留存副本與新 artifacts；只有「必須永遠不變」的檔（原凍結選股檔、原卡檔、FROZEN／R064 收據）才在解析時比活檔。補測試：登記後改規範文件或 visual-signoff 不擋；改留存副本或原凍結檔仍擋。

**F2（P1）`published-calls.json` 的 `disclosure` 還是舊名單。** 候選版 disclosure（卡③籌碼矩陣回顧層）列 2449／6805／8021，但新卡③顯示 6488／4763／4915。原因是 `oldPub={...base.snapshot,...}` 沿用舊 disclosure，驗證又強制等於它。改成依新矩陣重產 disclosure（欄位與既有 freeze 產法一致），補測試：disclosure 代號＝卡③代號，且不含背景三檔。

**F3（P3）call attribution 的 `q2_entry_*` 是抄同格範本。** 請改用 `freeze-published-calls.mjs` `attributionOf()` 同一規則（`gates.quadrant_1_2.raw_price_stage === 'q2'` 才帶值）。這次 6488／4763／4915 剛好都是 q1（null），值對但寫法脆弱。

**F4（P1，卡面）封面 footer 拿掉了免責聲明。** 候選封面左下由「觀念分享 · 非投資建議」換成「圖卡名單更新 2026-10-11(Sun)」，違反 `card-format-system.md` 第 129 行 DESIGN LOCK（封面 footer 左欄固定「觀念分享 · 非投資建議」、右欄「四象限看位置，不是買進排序」）。封面 footer 恢復原樣；「圖卡名單更新」只留 04 排行頁頁首那一行。日期要等於實際名單更新日；若最終候選在台北 2026-10-12 00:00 之後才產出，寫實際日期。補測試：封面 footer 兩欄與原版相同、更新字樣全卡只出現一次。

## 3. 完成條件（不要登記）

- 補料後重跑 `prepare-ep62-reselection.mjs`，產生新候選與新 subject；正式 preflight `gate: PASS`。
- 1080＋240 四張實看；寫你自己的 Codex 審查原件（REVIEWER／CARD_REVIEW_VERDICT／CARD_SUBJECT_SHA256／COPY_VISUAL_1080_240 四行，照 R1 格式）放新候選資料夾，並列入 acceptance.reviews。
- `freeze-ep62-reselection.mjs <acceptance> --check` 除了「缺 Claude ACCEPT」以外全綠。
- `npm run -s test:podcast-runtime` 與 `cd podcast && python3 -m unittest discover -s tests` 全過；更新 runtime pin 清單。
- **不要執行正式登記**，停在待 Claude 簽核；Claude 實看後自己寫審查並執行登記（窗前）。
- 更新 `delivery.md`（精簡改寫成 R2 現況，不重抄 R1），最後訊息寫：最終名單與每檔正式檢查結果、新 subject、acceptance 路徑、測試數字、F1–F4 各自的修法與測試名。

## 禁止（同 R1）

不 commit／push、不寫 Notion、不貼 IG、不跑 mark-published、不部署、不刪鎖、不改已錄音檔／逐字稿／發布事實；不改 `owner-rulings.jsonl`；不碰 P1／P2 checkout；不改判定門檻、觀察窗、基準；不從池外補股。

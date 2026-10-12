# Codex 任務：EP62 下週族群表態再刪說明字眼（R068，你主導文案）

工作目錄 `/home/chenkuichen/app/jcv-podcast`，HEAD `a7471f0`。開工先跑 `python3 /home/chenkuichen/.config/jcv-development/shared-context.py check`，非 PASS 就停。

## 本人裁示

`podcast/decisions/owner-rulings.jsonl` 第 66 行 R068，line SHA256（含 LF）`20b4950e8b47cf8ec1b42e296fa88bd9372084daf84960bd8eeb3a6875d2d163`。本人附圖指著 R067 版卡④的「④ 歷史 24 筆：14 中、3 平手、7 失準。」說：「就不會有這種說明的字眼，你們不懂嗎」。R067 時你我都以「勝率事實」為由保留它，判斷錯了。不得修改 `owner-rulings.jsonl`。

## 標準（比 R067 更嚴）

卡面只留：股名、代號、數字（張數、報酬、超額）、判定（中／失準／平手等）、日期與觀察窗、頁碼與期數、必要的格／欄標題、「觀念分享 · 非投資建議」一處。任何解釋「這張卡怎麼讀、怎麼算、口徑是什麼、過去成績如何」的字都刪，即使是事實；拿不準就刪。被移出的資訊留在 JSON／收據。

現行活檔（R067 版，`podcast/ep62/下週族群風向/`）我看到要處理的（不限於此，四頁逐字掃）：

- 04：「④ 歷史 24 筆：14 中、3 平手、7 失準。」（本人點名）；「，共 5 個交易日」。
- 02：「還原總報酬 · 加權報酬指數」；「報酬：2026-10-02(Fri) 收盤 → 2026-10-08(Thu) 收盤」若只是口徑說明就刪，若觀眾需要這段日期才看得懂數字，改成最短的日期。
- 03：頁尾「上市／上櫃普通股」；頁尾「① 未發行 · ② 1 · ③ 2 · ④ 2」若跟頁首「下週 5 檔」重複就刪。
- 01：kicker、副標若屬說明而非結論，一併檢討。

## 工程要求

1. **只動文字**，資料 token（股名、代號、數字、判定、觀察窗、順序、象限、published calls、契約、計分母體）不變，沿用 R067 的資料 token 檢查器。
2. **append-only 疊在 R067 之後**：R067 目前只允許一個 subject，請擴成可連續疊加的文案修訂鏈（第二筆綁 R068 line SHA、父節點＝R067 COMPLETED entry），R066／R067 已登記的紀錄、留存副本不改；前版 bytes 另存；登記後升格活檔，所有 resolver 與直接讀者認得這層。
3. **gate**：若有 gate 要求卡上要有歷史筆數或口徑說明（歷史揭露、基準揭露等），改成資訊留在 JSON／收據、不上卡；附測試。
4. **模板**：下週族群表態出卡模板與 `card-format-system.md` 同步改（註明 R068），之後的卡不再產生這些字。
5. **測試**：先 red 再 green；測試不得依賴 EP62 活檔某時點狀態，用留存副本或 fixture。`npm run -s test:podcast-runtime`（現 1568）與 `cd podcast && python3 -m unittest discover -s tests`（214）全過。
6. **實看**：四張 1080＋240；寫你的審查原件（四行格式同 R067）。

## 完成條件

停在「待 Claude 簽核」，不要自己登記或升格。交付寫 `podcast/review/ep62-r068-no-explanations-2026-10-12/delivery.md`：每頁前後對照表、gate／模板改動、測試數字、runtime pin 清單、待審 subject、簽核與執行指令。

## 禁止

不 commit／push、不寫 Notion、不貼 IG、不跑 mark-published、不部署、不刪鎖；不改 R066／R067 紀錄與留存副本；不碰其他卡組、P1／P2；不改判定門檻、觀察窗、基準。

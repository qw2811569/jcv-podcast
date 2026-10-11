# Codex 任務：EP62 下週族群表態刪去無用文字（R067，你主導文案）

工作目錄 `/home/chenkuichen/app/jcv-podcast`，HEAD `7f35a4c`。開工先跑 `python3 /home/chenkuichen/.config/jcv-development/shared-context.py check`，非 PASS 就停。

## 本人裁示

`podcast/decisions/owner-rulings.jsonl` 第 65 行 R067，line SHA256（含 LF）`0648a685cc0b903f0421e3751d7de62e63eb9bc10a95f1717144da6a54b13316`。本人原話：「我發現你圖卡都喜歡加一些沒用的字，你讓codex重新改圖卡的字」；問哪些卡還沒發時，只選「EP62 下週族群表態」。不得修改 `owner-rulings.jsonl`。

## 對象與現況

`podcast/ep62/下週族群風向/` 四頁（01 封面、02 上週開獎、03 籌碼矩陣、04 排行），目前活檔是 R066 登記並升格後的版本：登記 entry `72a992f8…`（`data/card-jobs/ep62/friday-reselections.jsonl`），升格紀錄 `data/card-jobs/ep62/friday-reselection-promotions.jsonl`。尚未發布。其他卡組（EP62 每週台股大小事、EP62 上週大小事開獎、EP60 各卡）可能已發布，一律不動。

## 文案（你主導）

原則：卡面每個字都要回答觀眾的問題（哪檔、多少、哪一週、上週準不準）。同一句全組只出現一次。不放流程、方法、更新、內部記帳的說明；這些資訊留在 JSON／收據。

我看到的候選（僅供參考，最後由你決定）：

- 「本週研究結論：不選股（未正式發行）」全組出現四次（封面、04 頁首、04 ①格），「埋伏格本週未發行」也重複。R063 只要求卡面寫明本週研究結論、不留空格，寫一次就夠。
- 02：「EP60：本人確認已發布；公開 URL 待補」（內部記帳）；「還原總報酬 · 基準：加權報酬指數」「報酬計價：…收盤 → …收盤」跟「觀察週」重複。
- 03：「以下為已發生資料」；「① 未發行・② 1 檔・③ 2 檔・④ 2 檔」在副標和頁尾各出現一次。
- 04：「格內百分比為本週已發生報酬。」「下集逐檔回看。」「圖卡名單更新：2026-10-11(Sun)。」（Claude 自己加的，本人點名這類字）；股名旁徽章跟格標題重複（「流出要避」「看戲別當佈局」）；頁尾「下週 5 檔 · 四象限觀察」。
- 01：頁尾右欄「四象限看位置，不是買進排序」。
- 保留：股名、代號、所有數字、判定、資料期間與觀察窗日期、單位（張）、「觀念分享 · 非投資建議」至少一處。「④ 歷史 24 筆…」你判斷要不要留（本人重視勝率，是事實不是註記）。

## 工程要求

1. **只動文字。** 股名、代號、數字、判定、日期、股票順序與象限歸屬、published-calls 的 calls、契約、計分母體一律不變。寫檢查器比對修訂前後的資料 token，任何資料變動就 BLOCK。
2. **append-only 文案修訂疊在 R066 之後。** R066 登記 entry、升格紀錄、留存副本不改；修訂前 bytes 另存；修訂紀錄綁 R067 line SHA、R066 entry sha、修訂前後每檔 SHA。沿用 R066 的「活檔＝最新版」作法：修訂登記後把新卡升格回 `ep62/下週族群風向/`，讓所有讀者和本人拿圖都是最新版。所有 resolver（含 R064 鏈、R066、直接讀活檔的讀者）要認得這層。
3. **檢查關卡。** 若有 gate 要求被刪的字一定要上卡（例如發布出處、歷史揭露），改成把資訊留在 JSON／收據，不上卡；附測試。
4. **模板。** 同一套刪字改進下週族群表態的出卡模板與 `card-format-system.md` 對應段落（註明依 R067），之後的卡不再產生這些字。
5. **測試。** 先 red 再 green。測試不得依賴 EP62 活檔的某個時點狀態（R066 的教訓：升格後 26 項測試因此全紅），用留存副本或 fixture 建材料。`npm run -s test:podcast-runtime`（現為 1547）與 `cd podcast && python3 -m unittest discover -s tests`（214）全過。
6. **實看。** 修訂後四張 1080 與 240 都看；寫你自己的審查原件（REVIEWER／CARD_REVIEW_VERDICT／CARD_SUBJECT_SHA256／COPY_VISUAL_1080_240 四行，同 R066 格式）。

## 完成條件

停在「待 Claude 簽核」：修訂候選、檢查 `--check` 除缺 Claude ACCEPT 外全綠，**不要自己登記或升格**。Claude 實看後簽核並執行。交付寫 `podcast/review/ep62-r067-copy-cleanup-2026-10-11/delivery.md`：每頁刪了哪些字、改成什麼（前後對照表）、保留的理由、gate／模板改動、測試數字、runtime pin 清單、待審 subject 與執行指令。

## 禁止

不 commit／push、不寫 Notion、不貼 IG、不跑 mark-published、不部署、不刪鎖；不改 R066 登記／升格紀錄／留存副本；不碰其他卡組、P1／P2；不改判定門檻、觀察窗、基準；模型呼叫只走既有 launcher。

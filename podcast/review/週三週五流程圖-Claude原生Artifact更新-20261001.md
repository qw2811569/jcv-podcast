# 一次性任務｜更新現有私人 Claude 原生 Artifact，不建立新網址

本人要在**原本那個流程圖網頁**看到我們使用的程式、規範與奎叔口吻，以及運用方式與進化循環。Code 已把這些內容加進本機 HTML，請直接用 Claude 原生 Artifact 工具**更新同一份 Artifact 的新版本**。

- 唯一來源：`/Users/chenkuichen/app/test/docs/self-media/podcast/週三週五-Podcast製作流程圖.html`
- 當版 SHA-256：`1fffbf00deded00a2965728e7ca8915935a048bb10b8a281bcacfb70074235f3`，bytes `27626`。讀檔前請實算核對；若不同，停止並報差異，不用舊檔或猜內容。
- 要更新的**既有**流程圖 Artifact：`b6d73cc8-e9d3-4049-bbc4-c0619e2f4e91`；現有網址 `https://claude.ai/artifact/PaXFXZa1gVENN8WeiCzkGg`。前版版本 id `1790784016-cf8d`。標題維持 `韭菜之聲｜週三週五 Podcast 製作流程圖`。
- 絕不可建立第二份流程圖 Artifact；絕不可修改既有的週三產業地圖 Artifact `1c6b1176-c19e-40a8-bb2a-4ac1198bce5c`。
- 分享範圍維持 **Only you / private**，不要改為 anyone with the link。

執行：

1. 完整讀取本機 HTML。它已包含原頁流程圖與新增 `#methods`、`#learning` 兩節，保留既有設計及手機版。Artifact 平台若需要拿掉 doctype／外層 html/head/body 或把本機相對來源連結轉為純文字，可以做**機械相容處理**，但不要改敘事、數字、程式名、欄位意思或 section ID。
2. 用 Claude 原生 Artifact 工具讀回既有流程圖的 ID／版本／private，再對**同一個 ID** publish 更新。找不到 update 能力時回報 `pending native artifact`，不可 create 新份冒充更新。
3. 更新後立刻用原生 read/list 讀回**同一個 ID**：標題、URL、更新後版本 id／時間、Only you/private、正文至少含 `一集節目，實際怎麼走`、`星期三｜中場更新＋產業地圖`、`不是每集從零開始：我們實際拿什麼做`、`錄完才知道哪裡該改：下一集怎麼進化`、`voice-lexicon-candidates.py`、`review/error-ledger.jsonl`。新版本不得仍是 `1790784016-cf8d`。
4. 唯讀核對週三產業地圖 Artifact `1c6b1176-c19e-40a8-bb2a-4ac1198bce5c` 的版本仍是前版 `1790765919-0763`，不要更動它。

只回報實際原生工具結果。這不是 Podcast 新集寫稿任務；不要改任何稿件、registry、持倉、圖卡或原料。

## 實際交付回執（2026-10-01）

- 本機來源實算：27,626 bytes，SHA-256 `1fffbf00deded00a2965728e7ca8915935a048bb10b8a281bcacfb70074235f3`。
- Claude 原生工具在原 Artifact `b6d73cc8-e9d3-4049-bbc4-c0619e2f4e91` 發布 Version 2，version id `1790785243-fe95`，原生網址仍是 `https://claude.ai/artifact/PaXFXZa1gVENN8WeiCzkGg`；讀回為 `owned by you, private`。
- 原生 read 讀回指定六段文字各一次，五個 section ID（`flow`、`structure`、`methods`、`learning`、`checks`）均在；發布檔 27,595 bytes，讀回有平台自動外框，核心逐位元組相同。
- 週三產業地圖 Artifact `1c6b1176-c19e-40a8-bb2a-4ac1198bce5c` 僅唯讀，版本仍 `1790765919-0763`。
- 本機 Chrome 以 1440px 與 390px 視窗驗過：無橫向溢出、無頁面錯誤。這是本機視覺驗證；原生 read 證明內容和隱私，不能單獨代替原生頁面視覺驗證。

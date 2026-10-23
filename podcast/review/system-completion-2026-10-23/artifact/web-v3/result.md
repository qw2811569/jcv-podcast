# C11 原生互動導覽 v3（U27 網頁版主要入口）：結果

狀態：**已沿原 URL 更新成 private 的 Version 3；native 讀回核心與 source 逐 bytes 一致。native viewer 實點未證。** 一輪製作加一輪自審。沒有部署、沒有接 runtime、沒有新建其他 artifact；這只是導覽文字更新，不代表網頁版交換區、收件或 Skill 已接通。

## 原件與版本

| 項目 | 值 |
|---|---|
| URL | https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC |
| id | 914131ca-ff45-4016-b72f-3860f91c74c9 |
| 更新前 live | 1792734855-a569（Version 2），與已接受版本、既有 `../native-readback.html` 同 bytes；無衝突 |
| 新版本 | 1792736594-e25e（Version 3） |
| 隱私 | 更新前後都是 private、本人擁有；分享設定沒動；沒有宣告 runtime capabilities |
| 工具 | 內建 Artifact list → read(path) → read → quickstart → publish(url) → read(path) → read；原文見 `native-tool-results.md` |
| 保留 | `../product-walkthrough-v2.html`、`../native-readback.html`、`../native-receipt.json` 等 v2 檔案原 bytes 未動；Version 1、2 留在服務端版本歷史 |

## Bytes 核對

| 檔案 | bytes | sha256 |
|---|---|---|
| `product-walkthrough-v3.html`（source） | 33340 | 14c386223e003f204a5282d21b2730ba73fffc929a3bcfb03f7d661b9cf49841 |
| `native-readback.html`（工具自存 index.html） | 33886 | 9fe27921a640a1904b2b61eeb2597c0030d7d091418ce53f89c1443e6a6d90c4 |
| 讀回核心（去掉 531 bytes skeleton 前綴與 `\n</body></html>` 後綴；前綴與 v2 讀回相同） | 33340 | 與 source **相等** |

## 內容改了什麼（以 v2 為底）

1. 〈成品與用法〉主流程改成 Claude 網頁版：先「設定一次」三步（裝上「韭菜之聲寫稿入口」、開啟程式執行與檔案建立、連上你授權的私人交換區），各步標「還沒裝／主持人動作／接線施工中」；再「之後每集說一句」。明寫程式還沒送當集資料時，Claude 只會回「待接線」，不叫主持人補檔。
2. 角色欄改「Claude 網頁版負責」：從交換區讀程式送來的研究包；檔案指紋由程式算。
3. 桌面版降為次要說明一行：之後可相容、交換區換成本機資料夾、現在不用設定。不再把本機資料夾當主流程。
4. 新集「兩份稿比較」線的 RED 白話寫出：上一版驗證被退回、接線還在重驗；頁面按鈕不算真製稿、通知或選稿。
5. 時間軸 16:30 卡點改成「網頁版要真的接通、測過才換主筆，現在還沒接通」。其餘週三／週五時點、三方分工、800V／台達／光寶階段例子沿用 v2。
6. 資料來源：新聞固定版本原文鏈已驗；即時 FinMind 原始資料傳輸還沒接；兩源問題不算解決。
7. 今天實況改為 13 條（4 已核、8 施工中、1 主持人動作）：新增網頁版 Skill 0.4（包候選、未安裝）、交換區與收件接線、新集兩份稿比較、新聞固定版本原文鏈、即時行情原始資料接線；舊壓縮檔改寫成「已存證回收約 1.31GiB、每六小時清理照跑」；EP66 仍互審、EP65 actual 仍缺（拿掉「連線 403」這類工程字樣）。
8. 頁面沒有 task ID、長 SHA、nonce、Permit、CONNECT、「錢變貴」；展示標示保留；沒有 fetch、模型、通知或 Notion 連線。

## 瀏覽器與 native viewer 證據（分開列）

- **本機 Chromium 141（Playwright 1.56.1）**：1280 與 390 兩種寬度，四個頁籤、週三週五、時點、三個案例、四個篩選、手機寬切換全部實點。橫向溢出 0、console error 0、初始只顯示一個頁籤、toast 初始隱藏、非字型網路請求 0、禁字命中 0。見 `browser-check.json`。**這是本機 HTML 測試，不能代替 native viewer。**
- **Native viewer（claude.ai 網頁、桌面或手機）**：**未證**。本 cloud session 沒有登入 claude.ai 的瀏覽器，也沒有 computer-use、Chrome 擴充或手機工具。

## 負向與界線

- 更新前 live 版本就是已接受的 Version 2，沒有衝突，所以沒用 force，也沒另建 artifact。
- durable 監看註冊失敗（mint_failed），只如實記錄，沒有宣稱在監看。
- 沒請本人按 Allow；沒對其他 app 或其他人送訊息；沒改分享。

## 尚待

- 本人網頁版／手機用 native viewer 實點。
- 「今天實況」是靜態寫入，狀態變了要另一輪更新。

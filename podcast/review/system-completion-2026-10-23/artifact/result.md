# C11 原生互動導覽 v2：結果

狀態：**已沿原 URL 更新成 private 新版本，native 讀回與 source 核心逐 bytes 一致；native viewer 實點未證。** 一輪製作加一輪自審。沒有部署，沒有接 runtime，也沒有新建其他 artifact。

## 原件與版本

| 項目 | 值 |
|---|---|
| URL | https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC |
| id | 914131ca-ff45-4016-b72f-3860f91c74c9 |
| 原版本 | 1792723564-ca5a（Version 1），內容沒有改動，留在版本歷史 |
| 新版本 | 1792734855-a569（Version 2） |
| 隱私 | 更新前後都是 private、本人擁有；分享設定沒動；沒有宣告 runtime capabilities |
| 工具 | 內建 Artifact list → read → quickstart → publish(url) → read → read(path)；原文見 `native-tool-results.md` |

## Bytes 核對

| 檔案 | bytes | sha256 |
|---|---|---|
| `product-walkthrough-v2.html`（source） | 30822 | a64bffe48341e3eae44012ff4c5adb1b1391292d51c8c5ce8949d5209943c52c |
| `native-readback.html`（工具自存的 index.html） | 31368 | 9230a6abc32b49207ecb6cf4a557d249b7fddd91695277c09ee3d5c90da1cd9f |
| 讀回核心（去掉 531 bytes 的發布 skeleton 前綴和 `\n</body></html>` 後綴） | 30822 | a64bffe4…c52c，**與 source 相等** |

## 內容對照需求

1. 成品與用法：兩句入口「現在開始做Podcast」「錄完了該收尾」，用示意對話呈現並標成導覽展示。程式、Claude、主持人各負責什麼分三欄寫；「不用再做」列出搬檔、核對指紋、跑檢查程式。
2. 時間軸：可切換週三和週五。九個時點依序是前一天、當天上午、15:01 或 15:30（以及 16:00、17:00、17:30、18:00 補抓）、16:30／18:30、17:30／18:15、稿件完成、21:00／22:00、錄完、每六小時清理。點一下會顯示程式、Claude、主持人各自做什麼和卡點。頁面明示時間不是上線保證，也不寫交稿 ETA。
3. 研究：起點是產業地圖、全市場、前集欠帳。往下走技術、送樣、驗證、量產、訂單、出貨、營收獲利，每家公司都要給下一個驗證日。案例有 800V 主題、台達（10/15 OCP 整合展示，10/29 15:00 法說）、光寶（SiC 元件驗證，時段待核）。頁面說明三者不是買進排序，也沒有引用 Supermicro 初估或其他稿中因果。FinMind 寫成「既有資料管理程式供行情／財務、錄音日只讀已存」。新聞補充接線標施工中，明寫兩源問題還不能算已解決。轉載不算兩證，送樣、展示、驗證都不算訂單。
4. 互動只有換頁籤、週三週五切換、時點、案例、篩選和寬度切換。沒有 fetch、模型、通知或選稿按鈕。Playwright 證實 non-font 網路請求為 0。
5. 今天實況共 10 條：3 條已核、6 條施工中、1 條主持人動作。內容涵蓋 Skill 0.3 未安裝未實測、EP66 互審、休市與新聞守門在修、EP65 actual 缺（Firstory 連線 403，不拿草稿充數）、五舊檔已 private 保存並下載核對。頁面沒有出現 task ID、長 SHA、nonce 或 Permit；瀏覽器檢查 forbidden_text_hits 為空。
6. 三類狀態同時用底色、框線樣式（實線、虛線、雙線）和文字標籤區分，不只靠顏色。頁面沒有「錢變貴」。

## 瀏覽器與 native viewer 證據

- **本機 Chromium 141（Playwright）**：在 1280 寬和 390 手機寬下，四個頁籤、週三週五、時點、案例、篩選和手機寬切換都實際點過。橫向溢出都是 0，console error 為 0，初始只顯示一個頁籤，見 `browser-check.json`。自審第一次跑時發現四個頁籤同時顯示（本機包裝沒有發布 skeleton 的 hidden reset），已自帶 `[hidden]` 規則修正後重驗。**這是本機 HTML 測試，不能代替 native viewer。**
- **Native viewer（claude.ai 桌面或手機）**：**未證**。本 cloud session 沒有登入 claude.ai 的瀏覽器，也沒有 computer-use、Chrome 擴充或手機工具，所以沒有開過 native viewer，也沒有實點。

## 負向與界線

- 沒有找不到原件、權限錯或衝突的情況，所以沒用 force，也沒另建 artifact。
- durable 監看註冊失敗（mint_failed），只如實記錄，沒有宣稱在監看。
- 沒請本人按 Allow。沒有對其他 app 或其他人送訊息。

## 尚待

- 在本人的桌面和手機上，用 native viewer 實點驗證。
- 頁面「今天實況」是靜態寫入，之後狀態變了需要另一輪更新。

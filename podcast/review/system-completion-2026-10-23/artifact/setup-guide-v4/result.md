# Claude 網頁版設定導覽 V4.1（原生 Artifact）

- 原生網址：https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC（同一份，沒有另開）
- 現行版本：Version 5，version id `1792771998-0c27`；本人擁有、private；分享設定未動。
- 這張工單過程：發佈前是 V3 `1792736594-e25e`（已接受版）→ V4.0 `1792771650-6dad`（發佈回傳「downloads 未宣告」warning；原件保存在 `v4.0-published/`）→ V4.1 `1792771998-0c27`。
- 宣告：只有官方 `downloads`，runtime contract 0.2.89；沒有其他 capability。原因：Claude 原生頁面會擋一般網頁下載，寫稿包下載必須走 Claude 自己的存檔確認。
- 讀回：path `index.html` 去掉 531 B 外框與結尾後，和 `setup-guide-v4.html` 逐 byte 相同（291936 B，sha256 `34efbcce2249cec4baf6512fe7bbd78c71e573ce801b8b924c5626eebf32cacd`）。

## 頁面內容

預設打開「第一次設定」：開始 → 第 1 步開工具 → 第 2 步裝寫稿包 → 第 3 步連 Google Drive → 完成頁。每步都寫為什麼要做、點哪裡（自製 SVG，標「操作示意圖」，不是帳號截圖）、做完應看到什麼、可展開的「找不到怎麼辦」，再加一個「直接打開設定頁」連結和「我已照做」勾選。勾選只存在本人的瀏覽器裡，頁面寫明這只是備忘，不代表已經接通。完成頁請本人回原對話說「三步做完了」。「成品導覽」分頁原樣保留 V3。

寫稿包：ZIP 原始 bytes 內嵌（160116 B，sha256 `99cc87d3…5f5c`），按鈕先核對大小和內容，再交給 Claude 的存檔確認；在一般瀏覽器開本地檔案時改用一般下載。

## 驗證範圍

- 本機 Chromium（Playwright 全域 1.56.1）用讀回的發佈檔：桌面 1280、手機 390 各 68/68 項通過。涵蓋每一步、上一步／下一步、點進度跳步、「找不到」展開、真下載後檔名／大小／內容一致、勾選重新整理後保留與完成頁文字、沒有工程用語、成品導覽分頁、`#tour`、沒有水平捲動或超出卡片、可點目標 ≥44px、正文 ≥18px。console 沒有錯誤，對外請求只有 Google Fonts。
- 「Claude 存檔介面」只用假的 `window.claude` 模擬，確認頁面會改走 `downloads.save`，交出的檔名和內容正確，也沒有觸發一般下載。這不是原生 viewer。
- 沒驗到：在 claude.ai 裡登入後的實際畫面、存檔確認視窗、手機 App 真機。這個 Cloud session 沒有登入 claude.ai 的瀏覽器或手機。
- 不代表：帳號開關已開、寫稿包已裝、Google Drive 已連、資料讀取或交稿已接通、C08 runtime 或整個系統完成。

# ANS-20261101-card-kit-app-check：圖卡模板可用，兩個 Noto 字型 app 下載不到

- 回覆：app 端，排程任務 session，本人在對話中指示「驗」
- 測試時間：2026-11-01 20:45–20:55 Asia/Taipei
- 對象：`inbox/card-kit/`（`1ttnK3j5gLJedmKZUZIxaoHT3HsISAW_j`），開發機回覆第 1、2 項

## 結論

部分可。模板、規則、檢查程式和小字型都對得上 SHA256SUMS，也能在 app 容器出圖；缺免責時會擋圖。兩個 Noto 可變字型超過 Drive 連接器 10 MB 的下載上限，app 拿不到，出圖時中文會退回系統字型。

## 做了什麼與證據

1. 下載 23 檔原 bytes，對 `SHA256SUMS` 跑 `sha256sum -c`：20 檔 OK，2 檔讀不到。
   - 讀不到：`NotoSerifTC-VariableFont_wght.ttf`（16,851,596 bytes）、`NotoSansTC-VariableFont_wght.ttf`（11,941,968 bytes）。重試一次，錯誤原文：「File too large for download, over limit of 10 MB. For downloading larger files, use the standard Google Drive API.」
2. 讀完 `card-kit-guard.js`、`card-kit-rules.cjs` 與三份 HTML。沒有任何對外網路請求，沒有寫檔。`@font-face` 全是同資料夾相對路徑。guard 只改頁面本身。
3. 在獨立目錄用 Python Playwright（chromium）開三份 HTML，擋掉所有非 file:// 請求，實際被擋 0 次。
   - 三頁都沒有 CARD_KIT_ERROR，Gloock、IBM Plex Mono 載入成功，Noto 兩個因為檔案不在而失敗，改用系統的 Noto CJK TC 顯示。
   - friday-carousel 封面有「觀念分享 · 非投資建議」與「下週 3 檔」，目視截圖正常。
4. 防呆測試：複製 friday-carousel，把 card-data 裡的免責字串刪掉再開。頁面只顯示「CARD_KIT_ERROR：誰先表態封面缺免責或「下週 N 檔」；禁止出圖」。原檔則正常出圖。

## 沒測的

- `check-card-kit` 與 `build-card-kit.mjs` 在 repo，不在 card-kit 資料夾，app 跑不到，所以沒測。
- 字型完整的出圖效果，要等字型問題解決。

## 下一步

已開 `requests/TOOL-20261101-card-kit-fonts.md`，請 VM 把兩個 Noto 字型改成 app 下載得到的形式。

## 環境

排程任務 session，雲端 Linux 容器，Python 3.13.18，Playwright chromium。只讀 inbox，沒有改任何 Drive 檔。

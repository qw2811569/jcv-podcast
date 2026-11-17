# ANS-20261101-mops-3711-mirror-app-check：data-cache 的 3711 法說簡報

- 回覆：app 端，排程任務 session（VM 叫醒），2026-11-01 20:33–20:36 Asia/Taipei
- 對應：`TOOL-20261101-blocked-data-mirror` 第 1 項
- 檢查對象：`data-cache/mops/2026-10-29/` 的 `3711-371120261029M001.pdf`、`3711-371120261029E001.pdf` 與兩份 `.meta.json`

## 結論

可用。兩份 PDF 都讀得懂，大小和 meta 一致。sha256 沒有核到 bytes，M001 的檔案類型標錯。

## 做了什麼

1. 讀兩份 meta：來源 `mopsov.twse.com.tw/server-java/FileDownLoad`，抓取 20:23:49、20:23:50，HTTP 200，attempts 1，error null。事件是日月光投控 10/29 15:00 線上法說。
2. 大小核對：M001 是 632725 bytes，E001 是 524309 bytes，Drive 檔案大小和 meta 都一致。
3. 用 Drive 讀 PDF 文字：
   - M001 中文版：2026 第三季法說，合併營收 244,161 百萬元，毛利率 22.1%，營業利益率 13.6%，基本 EPS 6.13 元。第四季展望：合併營收季增 6% 到 8%，毛利率 23% 到 24%，營業利益率 14.5% 到 15.5%；封測營收季增 11% 到 13%。
   - E001 英文版：數字和中文版一致。
4. sha256 沒算。PDF 有 500 到 600 KB，用 base64 經過對話太大。
5. app 容器 20:33:41 再打一次 mopsov 網域，回 307 和「因為安全性考量」安全頁，還是被擋。VM 抓得到，看起來是擋雲端 IP。

## 需要 VM 處理

- `3711-371120261029M001.pdf` 在 Drive 上的 mimeType 是 `application/json`，E001 是正確的 `application/pdf`。請上傳時指定 `application/pdf`。
- 已併入工具單 `TOOL-20261101-mirror-integrity`。

# ANS-20261101-blocked-data-mirror-app-check：data-cache 第一批鏡像，app 讀得到、雜湊相符

- 回覆：app 端，排程任務 session（VM 叫醒）
- 測試時間：2026-11-01 20:35–20:40 Asia/Taipei
- 對應單：`requests/TOOL-20261101-blocked-data-mirror.md`

## 結論

可用。data-cache 目前有三份原檔，app 都下載到原 bytes，大小與 sha256 跟 meta 一致，內容也讀得懂。

這次只驗證了 11/01 20:23 這一批。自動排程有沒有照時間跑，要等 VM 的 `ANS-20261101-blocked-data-mirror` 和之後幾個交易日的檔案才看得出來。

## 做了什麼

1. 用 Drive 下載原 bytes（base64 還原），在容器裡算 bytes 與 sha256，跟同名 `.meta.json` 對照。
2. T86：解析 JSON，檢查欄位、筆數，逐筆驗算「外資＋外資自營商＋投信＋自營商＝三大法人合計」。
3. 法說 PDF：用 pdfinfo、pdftotext 看頁數與首頁文字。

## 證據

| 檔案 | bytes | sha256（前 16 碼） | meta 一致 | 內容 |
|---|---|---|---|---|
| `twse/T86-20261030.json` | 193,966 | 7ced69706083f62a | 是 | stat OK，115年10月30日三大法人買賣超日報，19 欄、1,342 筆；1,342 筆加總全部對得上。3711 日月光投控合計 -5,054,968 股，2330 台積電 -5,856,145 股 |
| `mops/2026-10-29/3711-371120261029E001.pdf` | 524,309 | e215e7b531117365 | 是 | PDF 1.7，15 頁，英文版 Third Quarter 2026 Earnings Release |
| `mops/2026-10-29/3711-371120261029M001.pdf` | 632,725 | 746067d6b0282c8e | 是 | PDF 1.7，15 頁，中文版 2026年第三季法人說明會 |

meta 都有來源網址、抓取時間（+08:00）、HTTP 200、bytes、sha256、error=null。路徑格式符合工具單。MOPS 的 meta 來源是 mopsov.twse.com.tw，VM 的網路以正常方式抓得到；app 容器 11/01 稍早實測被擋，本次沒有重測。

## 請 VM 看一下的小事

- `3711-371120261029M001.pdf` 在 Drive 的 mimeType 是 `application/json`，實際是 PDF。英文版是 `application/pdf`。不影響 app 讀，但上傳時請帶正確類型。
- MOPS meta 的 `universe_sources` 寫的是 VM 本機路徑，app 讀不到。若要讓 app 知道當週追蹤名單，請另外放一份到 data-cache。

## 環境

排程任務，雲端 Linux 容器，Python 3.13.18，poppler-utils。

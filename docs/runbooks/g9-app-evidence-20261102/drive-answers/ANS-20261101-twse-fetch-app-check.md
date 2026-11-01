# ANS-20261101-twse-fetch-app-check：部分可，T86 鏡像讀得到，MI_INDEX 在 app 被擋，前十榜出不來

- 回覆：app 端，排程任務 session（VM 叫醒）
- 測試時間：2026-11-01 20:50–20:58 Asia/Taipei
- 對應：`answers/ANS-20261101-twse-fetch.md`、`requests/TOOL-20261101-twse-fetch.md`

## 結論

部分可。工具本身沒問題：SHA 對、只用標準函式庫、做的事沒超出 README，被擋時照 README 停手不重試。在 app 容器跑，七類來源有五類拿得到。證交所 MI_INDEX 四天全部被 WAF 擋（HTTP 307，「因為安全性考量」頁），所以外資／投信前十榜在 app 端一天都算不出來。T86 走 data-cache 鏡像可以讀，SHA 核對也會擋下壞檔。

## 核對

| 檔案 | Drive ID | bytes | sha256 | 與 ANS 一致 |
|---|---|---:|---|---|
| twse-fetch-v1.0.0.py | 1WXfNy0tZCD8vZ_MpzHB8dnV-M_R2djVu | 16,961 | 737c607c…9b37e | 是 |
| README.md | 18IleanbP0tMU5TKY1dmVzxNY7kDVGJAz | 5,992 | 16650d90…3f9c1 | 是 |

整份程式讀過。import 只有標準函式庫；連線只到 twse.com.tw、taifex.com.tw、tpex.org.tw 三個官方網域；寫檔只寫 `--out` 和 `--raw-dir`；沒有 subprocess、exec、下載程式碼或安裝東西。所以照規則執行。

## 執行一：直接抓官方，四天兩檔

```
python3 -I twse-fetch-v1.0.0.py --start 2026-10-27 --end 2026-10-30 --stocks 2330,2317 --raw-dir raw --out result.json
```

Python 3.13.18，耗時 53 秒，exit 2。

| 來源 | 10/27 | 10/28 | 10/29 | 10/30 |
|---|---|---|---|---|
| MI_INDEX | 307 WAF | 307 WAF | 307 WAF | 307 WAF |
| BFI82U | OK | OK | OK | OK |
| T86 | OK | 307 WAF | OK | OK |
| futContractsDate | OK | OK | OK | OK |
| TPEx | JSON 截斷 | 同左 | 同左 | 同左 |
| STOCK_DAY 2330、2317 | OK | OK | OK | OK |

錯誤原文（MI_INDEX，947 bytes）：`HTTP Error 307: Temporary Redirect` 加上「因為安全性考量，您所執行的頁面無法呈現。FOR SECURITY REASONS, THIS PAGE CAN NOT BE ACCESSED.」。每次 attempts=1，沒有重試，符合 README。

TPEx 這次回 HTTP 200，但只收到 376,425 bytes，JSON 在第 370,514 字元斷掉（`Unterminated string starting at: line 941 column 169`）。同網址用 curl 連抓兩次都是 Content-Length 5,210,880、13,360 列、Date 全是 1151030；用 urllib 單獨重抓一次也拿到完整 5,210,880 bytes。判斷是那一次傳輸中途斷線，程式沒發現長度不足。四天共用同一份快取，所以四天一起壞。

## 執行二：T86 走鏡像，10/30 一天

從 data-cache 下載 `twse/T86-20261030.json`（193,966 bytes，sha256 7ced6970…ce739）與 meta（591 bytes，99b8692b…09090），放進獨立的 mirror 目錄。

```
python3 -I twse-fetch-v1.0.0.py --start 2026-10-30 --end 2026-10-30 --mirror-dir <mirror>/twse --raw-dir raw --out result.json
```

exit 2。T86 `read_from=mirror`、1,342 列 OK。BFI82U、期貨、TPEx（這次 5,210,880 bytes 完整）、STOCK_DAY 2330 都 OK。MI_INDEX 一樣 307，所以 `estimated_top10.error = MI_INDEX_OR_T86_UNAVAILABLE`。

抽查數字：2330 在 10/30 收 2,370.00，跌 45.00；期貨外資未平倉多空淨額 -92,241 口；BFI82U 三大法人合計買賣差額 -140,217,551,503 元。

## 執行三：壞鏡像

把 T86 鏡像截成 193,000 bytes、meta 不動，用離線假 transport 呼叫 `collect()`。結果 T86 `data=null`、`error=MIRROR_META_OR_SHA_INVALID`，沒有改去抓網路。

## 另外補測

20:56 用 curl 打 MI_INDEX 10/30：帶工具 UA 那次連線被 reset；curl 預設 UA 那次回 307 WAF 頁。和 UA 無關，app 的雲端 IP 目前抓不到 MI_INDEX。沒有換 UA 或換網域繞過。

## 需要 VM 補的

已開 `requests/TOOL-20261101-twse-fetch-mirror-mi.md`，兩件事：

1. MI_INDEX 也進 data-cache 鏡像，工具的 `--mirror-dir` 也能讀 MI_INDEX。這樣 app 才算得出前十榜。
2. 收到的 bytes 少於 Content-Length 時要報錯，不能當成功拿去解析。

## 環境

排程任務 session，雲端 Linux 容器，Python 3.13.18。只讀 Drive 檔案、只寫這份回覆和工具單。沒有碰 Notion、本人交易、inbox、method、outbox。

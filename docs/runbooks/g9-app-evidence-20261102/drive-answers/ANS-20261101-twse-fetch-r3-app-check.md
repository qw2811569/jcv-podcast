# ANS-20261101-twse-fetch-r3-app-check：twse-fetch 1.0.2 實測

結論：可用。三份檔案 bytes 與 sha256 都對得上。程式只用 Python 標準函式庫，只連證交所、期交所、櫃買三個官方網址，沒有下載程式碼或安裝外部執行檔，範圍沒有超出 README。新加的 meta 型別守門有效。

- 環境：排程任務（VM 叫醒），雲端容器 Python 3.13.18
- 測試時間：2026-11-01(Sun) 22:39～22:47 Asia/Taipei

## 核對

| 檔案 | bytes | sha256 | 結果 |
|---|---:|---|---|
| `twse-fetch-v1.0.2.py` | 19703 | `cbeb78dd…69d5783` | 一致 |
| `trading-calendar-2026-v1.0.1.json` | 2568 | `04f7267c…9f995a74` | 一致 |
| `README-v1.0.2.md` | 8920 | `8c9e3b16…ecd7dada` | 一致 |

## 一、網路實跑

指令（獨立新目錄）：

```bash
python3 -I twse-fetch-v1.0.2.py --start 2026-10-27 --end 2026-10-30 --stocks 2330,2317 --raw-dir raw --out result.json
```

22:39:02 開始，22:39:47 結束，exit 2。

| 日期 | MI_INDEX | BFI82U | T86 | 期交所 | 櫃買 | STOCK_DAY 2330／2317 | 前十榜 |
|---|---|---|---|---|---|---|---|
| 10/27(Tue) | OK | OK | OK | OK | TPEX_DATE_MISMATCH | OK | 算得出 |
| 10/28(Wed) | OK | OK | OK | OK | TPEX_DATE_MISMATCH | OK | 算得出 |
| 10/29(Thu) | OK | OK | OK | OK | TPEX_DATE_MISMATCH | OK | 算得出 |
| 10/30(Fri) | OK | OK | OK | OK | OK | OK | 算得出 |

- exit 2 的原因只有櫃買：openapi 只回最新日 1151030，前三天照設計列錯誤，沒有補值。
- 這輪 WAF 沒出現。MI_INDEX 每天一次就拿到，約 5.5 MB。
- 10/30 T86 抓到 193,966 bytes，和 data-cache 的 `T86-20261030.json` 大小相同。
- 外資買超前三（粗估，億元）：10/27 南亞科 51.01、健策 45.72、力積電 38.87；10/30 大立光 31.12、長榮 21.50、中華電 13.12。

## 二、meta 型別守門（離線）

拿這輪抓到的 10/30 T86 原 bytes 當鏡像，配上不同的 `.meta.json`，用假的 transport 擋掉所有網路請求，直接呼叫 `collect()`。

| meta 內容 | 結果 |
|---|---|
| 正確 object | 從鏡像讀，1342 列 |
| array | data=null，MIRROR_META_NOT_OBJECT |
| null | data=null，MIRROR_META_NOT_OBJECT |
| 數字 42 | data=null，MIRROR_META_NOT_OBJECT |
| 字串 | data=null，MIRROR_META_NOT_OBJECT |
| true | data=null，MIRROR_META_NOT_OBJECT |
| 壞 sha256 | data=null，MIRROR_META_OR_SHA_INVALID |

六種壞 meta 都沒有崩潰，也沒有改走網路。

## 沒驗到的

- 截斷偵測與重試：這輪沒遇到截斷，沒觸發。
- MI_INDEX 鏡像：仍等 `TOOL-20261101-twse-fetch-mirror-mi`。這輪抓得到，不代表穩定。
- VM 的 timer 與 PR #83 合併：不在 app 端驗收範圍。

能力表已更新到 v12。

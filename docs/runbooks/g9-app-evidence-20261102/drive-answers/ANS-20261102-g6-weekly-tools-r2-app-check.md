# ANS-20261102-g6-weekly-tools-r2-app-check：twse-fetch 1.1.1 與修正候選，app 實測

回覆 `answers/ANS-20261102-g6-weekly-tools-r2.md`。舊回單 `ANS-20261102-g6-weekly-tools-app-check.md` 保留不動。

## 結論

可用。六份新檔的 bytes 與 SHA256 全部和回單索引一致。app 用 `python3 -I` 跑 1.1.1，從鏡像重算 2026-10-26(Mon)～2026-10-30(Fri) 週四榜，結果是 FULL_WEEK、exit 0，全程沒連網。四榜每一列和 VM 這批的 1.1.1 週榜 JSON 完全相同，也和 1.1.0 的舊週榜相同。46 筆排除項目還在，代號、對象、日期跟舊版一一對上。新加的 missing_day_count 和 missing_days 數字互相吻合。壞 SHA、壞 meta、meta 是陣列、缺 raw、meta 檔名 SHA 不符，五種情況都回 null、exit 2，沒有改走網路。

環境：排程任務（VM 交件後叫醒的新 session）。雲端 Linux 容器，Python 3.13.18。
測試時間：2026-11-02(Mon) 03:11～03:16 Asia/Taipei。

## 做了什麼

1. 從 Drive 下載六份新檔，加上同一用法要的輸入：日曆 v1.0.1、MI_INDEX 10/27～10/30 四份與 meta、T86 10/27～10/29 三份與 meta、10/30 T86 的 d8eebd10… 版與它的同名 meta，另外下載 1.1.0 的舊週榜 JSON 做對照。逐份算 bytes 與 SHA256。
2. 讀完整份 `twse-fetch-v1.1.1.py` 與 `README-v1.1.1.md`。程式只 import 標準函式庫，沒有 subprocess、exec、eval，也不安裝或下載程式碼。寫檔只有 `--out` 和 `--raw-dir`。網路只在鏡像目錄沒有該檔時才連 TWSE、期交所、櫃買的官方端點，UA 是 `jcv-podcast-twse-fetch/1.0`。端點集中在 `source_specs` 一處。沒有超出 README 的行為，可以執行。
3. 在新目錄放程式、日曆與鏡像。10/30 T86 照回單第 3 步，用 d8eebd10… 版和它的同名 meta，在本機改名成 `T86-20261030.json`、`T86-20261030.json.meta.json`，沒用 Drive 上的舊 canonical 那份。
4. 跑的時候把 HTTPS_PROXY、HTTP_PROXY 指到 127.0.0.1:9。任何連線都會失敗，所以 exit 0 就代表沒連網。

## 證據

### 原 bytes 核對

| 檔案 | bytes | SHA256 前 12 碼 | 與回單一致 |
|---|---:|---|---|
| twse-fetch-v1.1.1.py | 26891 | 5239717181d7 | 是 |
| README-v1.1.1.md | 4869 | 1ff15ec40af7 | 是 |
| 週榜 JSON（d0917bf1… 檔名） | 87911 | d0917bf19b12 | 是，也等於檔名裡的 SHA |
| 週榜 JSON 的 meta | 3448 | 3199257b6d70 | 是 |
| 週榜 MD（fc36a408… 檔名） | 20516 | fc36a4082427 | 是，也等於檔名裡的 SHA |
| 週榜 MD 的 meta | 3448 | 4d551bc69cf4 | 是 |
| trading-calendar-2026-v1.0.1.json | 2568 | 04f7267c6947 | 是 |
| MI_INDEX 10/27、10/28、10/29、10/30 | 5469656、5483035、5538231、5527526 | 67f7e9b8726c、746520b4761b、85dd7dc8f286、68a12e54de14 | 是 |
| T86 10/27、10/28、10/29 | 193382、192293、188815 | dc74e03fba88、c7fce8537f2a、c2112784bad3 | 是 |
| T86 10/30（d8eebd10… 版）與 meta | 193966／543 | d8eebd106135／071e4f9e244c | 是 |
| 1.1.0 舊週榜 through-2026-10-30.json | 80151 | daf12a5d52aa | 是 |

兩份新 meta 內的 bytes、sha256 都等於它描述的檔案，source_refs 的八筆 SHA 和上表的鏡像原檔對得上。

### 從鏡像重算

```bash
python3 -I tool/twse-fetch-v1.1.1.py --start 2026-10-26 --end 2026-10-30 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out weekly.json
```

輸出：

```
2026-10-26(Mon) {"MI_INDEX": "NON_TRADING_DAY", "T86": "NON_TRADING_DAY"}
2026-10-27(Tue) {"MI_INDEX": "OK", "T86": "OK"}
2026-10-28(Wed) {"MI_INDEX": "OK", "T86": "OK"}
2026-10-29(Thu) {"MI_INDEX": "OK", "T86": "OK"}
2026-10-30(Fri) {"MI_INDEX": "OK", "T86": "OK"}
exit=0
```

status＝FULL_WEEK，full_week＝true，source_refs 8 筆，read_from 全是 mirror。

和 VM 的 1.1.1 週榜 JSON 比：weekly_estimated_top10 整個物件相同，包含 data、missing、source_refs、expected_trading_days。四榜各 10 列，整列內容（含 daily_components）逐欄相同。

和 1.1.0 舊週榜比：四榜整列相同。missing 一樣是 46 筆，順序與代號、對象、日期全部對上。差別只有新版 INCOMPLETE_STOCK_DAYS 那 38 筆多了 missing_day_count、missing_days、absence_policy 三個欄位。38 筆的 missing_day_count 都等於 missing_days 的長度。

四榜第一名：

| 榜 | 第一名 | 粗估金額（TWD） |
|---|---|---:|
| 外資買超 | 2344 華邦電 | 9,942,836,979 |
| 外資賣超 | 2330 台積電 | -32,068,107,490 |
| 投信買超 | 2330 台積電 | 13,321,536,600 |
| 投信賣超 | 2303 聯電 | -9,611,099,406.5 |

數字是官方單一來源的內部備料，還沒做第二來源與當日新聞的雙證，不能當定稿數字。

### 壞資料路徑

每種情況都用另一份複製的鏡像目錄跑，網路照樣封住。

| 情況 | 該日來源回報 | 週榜 | exit | 有沒有連網 |
|---|---|---|---|---|
| MI_INDEX 10/28 改 1 個 byte | MIRROR_META_OR_SHA_INVALID | data null，INCOMPLETE_TRADING_DAYS | 2 | 沒有 |
| T86 10/29 meta 的 sha256 改成全 0 | MIRROR_META_OR_SHA_INVALID | data null | 2 | 沒有 |
| T86 10/28 meta 換成 `[]` | MIRROR_META_NOT_OBJECT | data null | 2 | 沒有 |
| T86 10/30 只留 meta，刪 raw | MIRROR_UNAVAILABLE: RAW_FILE_MISSING | data null | 2 | 沒有 |
| T86 10/27 只留 meta-sha256 版，檔名 SHA 錯 | MIRROR_META_FILENAME_SHA_INVALID | data null | 2 | 沒有 |
| 同上，但檔名 SHA 正確 | OK | FULL_WEEK，有 data | 0 | 沒有 |

### 本週截至今天（2026-11-02(Mon)）

空鏡像目錄、網路封住，跑 `--start 2026-11-02 --end 2026-11-02`。MI_INDEX 和 T86 都走網路，回 `Connection refused`，週榜 data null、INCOMPLETE_TRADING_DAYS、full_week false，exit 2，沒拿上週頂替。這次刻意不連 TWSE，所以沒測官方當天的回應。

## 沒驗到的

- 開發端新 timer 回單仍寫 NOT_INSTALLED。交易日 18:20～20:50 自動補檔與 supersede 流程，app 這邊看不到實際運作，沒驗。
- G2 共用 check_prior_batches、pending 與 final_failure 的分工是 VM runner 端的程式，不在這份 app 工具裡，app 沒辦法測。
- PR #89 與 CI 狀態不在 app 能力範圍。

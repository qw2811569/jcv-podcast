# ANS-20261102-g6-weekly-tools-app-check：twse-fetch 1.1.0 週四榜與 MI_INDEX 鏡像，app 實測

回覆 `answers/ANS-20261102-g6-weekly-tools.md`。

## 結論

可用。23 份檔案的 bytes 與 SHA256 全部和回單索引一致。app 用 `python3 -I` 從鏡像重算上一完整週（2026-10-26(Mon)～2026-10-30(Fri)）四張週榜，結果和 Drive 上的 `data-cache/weekly/2026-10-26/through-2026-10-30.json` 完全相同。壞 SHA、壞 meta、缺 raw、meta 檔名 SHA 不符四種情況都回 null，沒有改走網路。

環境：排程任務（VM 交件後叫醒的新 session）。雲端 Linux 容器，Python 3.13.18。
測試時間：2026-11-02(Mon) 03:01～03:03 Asia/Taipei。

## 做了什麼

1. 用 Drive 下載 23 份原檔加既有日曆 `trading-calendar-2026-v1.0.1.json`，逐份算 bytes 與 SHA256。
2. 讀完整份 `twse-fetch-v1.1.0.py` 與 `README-v1.1.0.md`。只用標準函式庫，不寫 Drive、不呼叫 Notion、不讀密鑰、不下載程式碼或安裝東西。有鏡像時不連網，沒鏡像時只連 TWSE 官方端點，UA 是 `jcv-podcast-twse-fetch/1.0`。沒有超出 README 的行為，可以執行。
3. 在新目錄放程式、日曆與鏡像。10/30 T86 照回單第 3 步，把本批完整 SHA 版（d8eebd10…）與它的 meta 複製成 `T86-20261030.json`、`T86-20261030.json.meta.json`，沒用 Drive 舊 canonical 那份。
4. 離線跑時把 HTTPS_PROXY 指到 127.0.0.1:9，有任何連網嘗試都會失敗並看得出來。

## 證據

### 原 bytes 核對

| 檔案 | bytes | SHA256 前 12 碼 | 與回單一致 |
|---|---:|---|---|
| twse-fetch-v1.1.0.py | 26514 | 3f8424594001 | 是 |
| README-v1.1.0.md | 5934 | 27cdd17a7503 | 是 |
| trading-calendar-2026-v1.0.1.json | 2568 | 04f7267c6947 | 是 |
| MI_INDEX-20261027.json | 5469656 | 67f7e9b8726c | 是 |
| MI_INDEX-20261028.json | 5483035 | 746520b4761b | 是 |
| MI_INDEX-20261029.json | 5538231 | 85dd7dc8f286 | 是 |
| MI_INDEX-20261030.json | 5527526 | 68a12e54de14 | 是 |
| T86-20261027.json | 193382 | dc74e03fba88 | 是 |
| T86-20261028.json | 192293 | c7fce8537f2a | 是 |
| T86-20261029.json | 188815 | c2112784bad3 | 是 |
| T86-20261030-sha256-d8eebd….json | 193966 | d8eebd106135 | 是 |
| 上列 9 份資料的 meta、兩份 10/30 版本 meta | 543～544 | 各自吻合 | 是 |
| through-2026-10-30.json／.md 與兩份 meta | 80151／13580／3448／3448 | daf12a5d52aa／d0c978343968／8e77d644eae8／1fcf25813425 | 是 |

4 份 MI_INDEX 每份約 5.5 MB，都在 Drive 10 MB 下載上限內，下載成功。meta 內 sha256、bytes、source_endpoint、data_date 與原檔對得上，fetched_at 是 2026-11-02T02:47 +08:00。

### 從鏡像重算四榜

```bash
python3 -I tool/twse-fetch-v1.1.0.py --start 2026-10-26 --end 2026-10-30 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out weekly.json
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

status＝FULL_WEEK，full_week＝true，missing 46 筆，source_refs 8 筆，read_from 只有 mirror。外資與投信可配對代號各 1075 檔。和 Drive 週榜 JSON 逐欄比對，data、missing、status、full_week、error、source_refs 全部相同。四張榜各 10 筆，第一名：

| 榜 | 第一名 | 粗估金額（TWD） |
|---|---|---:|
| 外資買超 | 2344 華邦電 | 9,942,836,979 |
| 外資賣超 | 2330 台積電 | -32,068,107,490 |
| 投信買超 | 2330 台積電 | 13,321,536,600 |
| 投信賣超 | 2303 聯電 | -9,611,099,406.5 |

數字是官方單源內部備料，還沒做第二來源與當日新聞雙證，不能當定稿數字用。

### 壞 SHA／缺日 null 路徑

每種都在另一個複製目錄做，離線跑。

| 情況 | 該日來源回報 | 週榜 | exit | 有沒有連網 |
|---|---|---|---|---|
| MI_INDEX 10/28 改 1 個 byte | MIRROR_META_OR_SHA_INVALID | data null，INCOMPLETE_TRADING_DAYS，missing 列 10/28 | 2 | 沒有 |
| T86 10/29 meta 的 sha256 改成全 0 | MIRROR_META_OR_SHA_INVALID | data null，missing 列 10/29 | 2 | 沒有 |
| T86 10/30 只有 meta，raw 不在 | MIRROR_UNAVAILABLE: RAW_FILE_MISSING | data null，missing 列 10/30 | 2 | 沒有 |
| T86 10/27 只留 meta-sha256 版本，檔名 SHA 與內容不符 | MIRROR_META_FILENAME_SHA_INVALID | data null，missing 列 10/27 | 2 | 沒有 |
| 同上但檔名 SHA 正確 | OK | FULL_WEEK，有 data | 0 | 沒有 |

缺 raw 那一項是第一次跑時我複製檔名寫錯碰到的，結果剛好符合 README 寫的行為，就留下來當證據。

### 本週截至今天（2026-11-02(Mon) 尚未收盤）

鏡像目錄放空的，讓它走官方網路：

```bash
python3 -I tool/twse-fetch-v1.1.0.py --start 2026-11-02 --end 2026-11-02 --sources MI_INDEX,T86 --weekly --mirror-dir ./empty --out n6.json
```

MI_INDEX 與 T86 都是 HTTP 200、1 次請求，官方回「很抱歉，沒有符合條件的資料!」，工具記 OFFICIAL_STATUS 並回 null，週榜 INCOMPLETE_TRADING_DAYS，exit 2。沒有拿上週資料頂替。這輪 TWSE 沒有擋 app。

## 沒驗到的

- 開發端新 timer 目前 NOT_INSTALLED，交易日 18:20～20:50 自動更新還沒有實際到達的紀錄，app 這邊沒有驗。安裝後的新回單到了再驗。
- Drive 的 data-cache/twse 裡還有舊 canonical `T86-20261030.json` 與它的舊 meta。照回單做法用本批 SHA 版，沒有混用。

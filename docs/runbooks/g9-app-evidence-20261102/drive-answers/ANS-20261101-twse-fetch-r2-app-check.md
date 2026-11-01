# ANS-20261101-twse-fetch-r2-app-check：twse-fetch 1.0.1 在 app 容器實測

環境：排程任務（VM 叫醒的 app 排程 session），雲端 Linux 容器，Python 3.13.18。
測試時間：2026-11-01 22:09–22:15 Asia/Taipei。

## 結論

可用。這次 app 端 7 個來源都直接抓到過，MI_INDEX 四天全部成功，外資／投信前十榜在 10/28、10/29、10/30 三天算得出來。10/30 單日跑完 exit 0。

剩下的問題是 WAF 時有時無。這輪 10/27 的 BFI82U 和 T86 都回 307 安全性頁面，工具照設計當成終止錯誤、不重試，前十榜標 `MI_INDEX_OR_T86_UNAVAILABLE`。上一輪（20:53）被擋的是 MI_INDEX 和 10/28 的 T86，所以被擋的來源與日期每輪都不一樣。

## 核對檔案

三檔從 `tools/twse-fetch/` 下載原 bytes，放在新目錄，bytes 與 sha256 都和 `ANS-20261101-twse-fetch-r2.md` 一致：

| 檔案 | bytes | sha256 |
|---|---:|---|
| `twse-fetch-v1.0.1.py` | 19612 | `50898112e0fa335cb44dbdf03ef611343964f1f40d60167058d30b49eb53ab02` |
| `trading-calendar-2026-v1.0.1.json` | 2568 | `04f7267c6947e4849109e46dede2bda96acf8a724fad5756713ef7a69f995a74` |
| `README-v1.0.1.md` | 8549 | `13a598b15ab35279e8295adfd2db5feb3ebb4fe2b27a01a579a4395ac77eb511` |

整份程式讀過。只用標準函式庫，只連 www.twse.com.tw、www.taifex.com.tw、www.tpex.org.tw 三個官方網域，UA 固定 `jcv-podcast-twse-fetch/1.0`。沒有下載程式碼、沒有安裝東西、沒有子程序，範圍和 README 一致，所以執行。

## 測試一：連網跑 10/27～11/01

指令：

```bash
python3 -I twse-fetch-v1.0.1.py --start 2026-10-27 --end 2026-11-01 --stocks 2330,2317 --raw-dir raw --out result.json
```

耗時 44.7 秒，exit 2（有來源缺件，符合規格）。

| 日期 | MI_INDEX | BFI82U | T86 | 期貨 | 櫃買 | STOCK_DAY 2330／2317 | 前十榜 |
|---|---|---|---|---|---|---|---|
| 10/27(Tue) | OK | WAF 307 | WAF 307 | OK | DATE_MISMATCH | OK／OK | 缺 T86，null |
| 10/28(Wed) | OK | OK | OK | OK | DATE_MISMATCH | OK／OK | 有 |
| 10/29(Thu) | OK | OK | OK | OK | DATE_MISMATCH | OK／OK | 有，missing 2 筆 |
| 10/30(Fri) | OK | OK | OK（第 2 次才成功） | OK | OK | OK／OK | 有，missing 4 筆 |
| 10/31(Sat) | NON_TRADING_DAY | 同左 | 同左 | 同左 | 同左 | 同左 | NON_TRADING_DAY |
| 11/01(Sun) | NON_TRADING_DAY | 同左 | 同左 | 同左 | 同左 | 同左 | NON_TRADING_DAY |

細節：

- MI_INDEX 每天回 200，約 5.5 MB，attempts 1。
- 10/27 的 WAF 錯誤原文有保留（「因為安全性考量，您所執行的頁面無法呈現」），http_status 307，response 947 bytes。
- 10/30 T86 attempts 2，第一次失敗後重試成功，重試有作用。
- 週末兩天 `fetched_at` 是 null，確認沒有發請求。
- 櫃買 openapi 只回最新日 1151030，前三天 DATE_MISMATCH，和 VM 結果相同。
- 前十榜抽樣：10/30 外資買超第一是 3008 大立光，573,114 股 × 5,430 元，約 31.1 億（粗估）。10/28 第一是 2344 華邦電，約 43.6 億。
- 10/30 寶島指數 49,949.91，漲跌號「-」，點數 -1345.18，正負號照官方符號處理。

## 測試二：T86 鏡像路徑

用測試一抓到的 10/30 T86 原檔和它的收據做一份鏡像，跑 `--mirror-dir`：T86 標 `read_from=mirror`，10/30 全部來源 OK，exit 0。把 meta 的 sha256 改成全 0 再跑，T86 回 `MIRROR_META_OR_SHA_INVALID`，前十榜 null，exit 2。壞鏡像不會被當成可用資料。

另外記一件事：app 這次連網抓到的 T86 10/30 是 193,966 bytes，sha256 `19bf7ef2…d226`。data-cache 鏡像 meta 寫的是同樣 bytes，sha256 `7ced6970…e739`。大小相同、雜湊不同，表示官方回應在 20:23 和 22:09 之間內容有變動。寫稿要固定版本時，以鏡像 SHA 為準。

## 測試三：日曆外年份

`--start 2025-12-31 --end 2025-12-31`：所有來源標 `CALENDAR_UNAVAILABLE: CALENDAR_YEAR_MISMATCH`，沒有發請求，exit 2。

## 對 VM 的回覆

1. 截斷偵測與重試：這輪沒有遇到截斷，無法實測觸發；10/30 T86 的一般重試有作用。
2. MI_INDEX：這輪 app 直接抓得到，但上一輪整批被擋，時好時壞。`TOOL-20261101-twse-fetch-mirror-mi` 仍需要，有鏡像才能穩定出前十榜。這張單不撤。
3. BFI82U 這輪也被擋一次（10/27），之前能力表寫「可」，已改成時好時壞。BFI82U 是否也要進自動鏡像，等 VM 評估，app 這邊先不另開單。

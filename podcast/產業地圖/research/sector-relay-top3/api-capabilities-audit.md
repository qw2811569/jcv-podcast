# FinMind 三碼指數歷史日資料：有界實測

查核日：2026-09-09(Wed)。本輪新增 API 請求 **1 次**，沒有重試、沒有猜其他 symbol、沒有請求受阻的 TWSE 入口。資料未加入正式回測。

## 先核對代碼

[FinMind 官方 IndexCodes](https://finmind.github.io/tutor/TaiwanMarket/IndexCodes/) 明列 `002` 為不含金融指數、`015` 為水泥工業、`036` 為半導體業。因此本次不用 `002` 代表水泥，選已核對的 `036` 測試。該頁說明的是即時 `taiwan_stock_tick_snapshot`，不能僅憑此對照表推論歷史日資料也支援相同代碼。

## 真實歷史單日請求

端點：`https://api.finmindtrade.com/api/v4/data`。使用既有授權，未記錄 token。

```json
{
  "dataset": "TaiwanStockPrice",
  "data_id": "036",
  "start_date": "2023-01-03",
  "end_date": "2023-01-03"
}
```

| 核對項目 | 實測結果 |
| --- | --- |
| 目標交易日 | 2023-01-03(Tue) |
| 擷取時間（UTC） | `2026-09-09T04:32:02.468Z` |
| HTTP status | 200 |
| API status | 200 |
| `data` 是否為陣列 | 是 |
| 回傳筆數 | **0** |
| exact-date／exact-ID 核對 | 無資料，不判定通過 |
| 回應大小 | 40 bytes |
| 回應 SHA-256 | `bd3deae97b9bbf5496db1c19da707df924ec244a8568f606429c0a6532ddca72` |

遇到零筆後依本輪上限規則停止，**沒有再試個別 `TaiwanStockPriceAdj` 的三碼查詢**。本次證明「這個既有歷史日價格端點＋已核對的半導體代碼＋指定日期」沒有取得日資料；不能擴大解讀為所有 FinMind 指數或所有期間都無資料。即使日價格取得成功，也仍需證明是產業含息報酬指數，不能直接混入現有總報酬研究。

## 現存全市場還原價封包的唯讀核對

`data/stock-price-adj-2023-01-03.json.gz`：`TaiwanStockPriceAdj` 單日、不指定 `data_id` 的既有回應，共 **2,391** 筆，全部日期為 2023-01-03(Tue)。`stock_id` 符合 `^\d{3}$` 的列數 **0**。

這表示現有單日還原價封包也沒有三碼指數列，不能從該檔補出上市產業指數。原 probe 的 SHA、來源與完整性限制仍在 `data/stock-snapshots-manifest.json`；本次沒有修改該封包或 manifest。

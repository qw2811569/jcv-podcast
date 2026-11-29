# JP-104 fixture：2026-11-23 TWSE 法人金額

- 取得：2026-11-27 20:36（台北），mac-mini 隔離 worktree 跑真 `collect-market-pack.mjs --sessions 2026-11-23 --baseline 2026-11-20 --out <repo 外>`，直連官方公開端點。沒有讀正式機。
- 該 draft pack（SHA256 `5c352707…432f621a`）餵 release 基線 checker（blob `e53d5fb2`）得 exit 2 `DATA_CONFLICT`，訊息與 11/27 正式 postclose log 相同：`dealer_proprietary.sell：BFI 139.49 億 vs T86 VWAP 140.97 億，差 1.48 億 > 該 actor×leg 容忍 1.41 億`。

| 檔案 | 官方端點 | 內容 |
|---|---|---|
| `bfi82u.json` | `https://www.twse.com.tw/rwd/zh/fund/BFI82U?dayDate=20261123&type=day&response=json` | collector 凍結的 canonical raw 原樣，SHA256 `d77620209f6c5d523bc9621012384d33a8d45216409be7553d61439c22243851` |
| `fmtqik.json` | `https://www.twse.com.tw/exchangeReport/FMTQIK?response=json&date=20261123` | 原樣，SHA256 `b5141b3f7b28098a2c67a989396cdc9eba64500ccb9dbd8756aa612b3013f7c7` |
| `t86.json.gz` | `https://www.twse.com.tw/rwd/zh/fund/T86?date=20261123&selectType=ALLBUT0999&response=json` | gzip 前即 canonical raw 原樣，SHA256 `9b0a033fa9605d70cc4177f951a2d7f22663c095374f5806464a496c7cd8452d`（1,370 檔） |
| `mi-index-t86-codes.json.gz` | `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=20261123&type=ALL&response=json` | 原 canonical raw SHA256 `2fd6e9d1b608d9bfecd325f9d2565b6014927026445059ceb05b88a5a567752c`；「每日收盤行情(全部)」只留 T86 出現的 1,370 檔（原 42,665 列），其餘表與欄位不動。裁剪後 SHA256 `01985df559a0557dc51dff486de52d805a444e791a61fc8191d2d2e1deaa2115` |
| `twse-row.json` | 由上列原件組成的 pack TWSE 列 | collector 原輸出 |
| `flow-cross-witness.json` | collector `vwapLegWitness` 輸出 | 只留 method、coverage、vwap_legs；`input_raw_sha256` 由測試依實際寫入的 raw 重填 |

T86×VWAP 估算只用 T86 出現的代號，所以裁剪後的估算與區間與完整 MI_INDEX 逐位相同（checker 會要求重算值等於 witness）。TPEx 列與 11/27 分層列由 `tools/testlib/jp104-twse-flow-fixture.mjs` 合成，不是官方資料。

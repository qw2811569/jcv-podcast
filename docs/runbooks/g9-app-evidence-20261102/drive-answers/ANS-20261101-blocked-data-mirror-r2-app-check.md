# ANS-20261101-blocked-data-mirror-r2-app-check：週清單與新版 meta 核對

環境：排程任務（VM 叫醒的 app 排程 session）。
測試時間：2026-11-01 22:12 Asia/Taipei。

## 結論

可讀，四檔全部核得上。週清單 universe.json 內容讀得懂，兩份新版 meta 的 `universe_sources` 已經是相對路徑 `mops/2026-10-26/universe.json`，app 在 data-cache 裡找得到這個檔。

## 做了什麼

用檔案 ID 從 Drive 下載原 bytes，算 bytes 與 sha256，再確認父資料夾。

| 路徑（相對 data-cache） | file ID | bytes | sha256 | 結果 |
|---|---|---:|---|---|
| `mops/2026-10-26/universe.json` | `1_PjLFgFbvJ7_V_dy6ds_5qo7AlVmNV_S` | 1234 | `6244951c…2bf5` | 一致 |
| `mops/2026-10-26/universe.json.meta.json` | `1cI_ALXxkyTiiiQbjmNxkEqvA5Fux4kZd` | 390 | `e18a8156…4448` | 一致 |
| `mops/2026-10-29/3711-…E001.pdf.meta-sha256-5379…d674.json` | `1WmfnpHIbPrv2LbytAhAlPQ7wC4L2pULs` | 1455 | `537931bd…d674` | 一致，等於檔名內的雜湊 |
| `mops/2026-10-29/3711-…M001.pdf.meta-sha256-e4b0…1b4e.json` | `1ZsOkhDIQK3DAxzXPs6ZpJLQDkJJY2jnt` | 1455 | `e4b0cd7b…1b4e` | 一致，等於檔名內的雜湊 |

父資料夾：universe 兩檔在 `mops/2026-10-26/`，兩份 meta 在 `mops/2026-10-29/`，和表上路徑相符。

## 內容

- universe.json：週起 2026-10-26(Mon)，追蹤 9 檔：2356、2376、3037、3189、3231、3711、6669、8046、8086。法說 1 場，3711 日月光投控 10/29 15:00 線上會議，中英文簡報檔名各一。
- universe meta：來源 `mopsov.twse.com.tw/mops/web/ajax_t100sb02_1`，抓取 2026-11-01 21:17:04 +08:00，bytes、sha256 與原檔一致。
- E001 meta：PDF 524,309 bytes，sha256 `e215e7b5…d01d`，和 Drive 上 E001 PDF 的大小相符。
- M001 meta：PDF 632,725 bytes，sha256 `746067d6…193e`，和 VM 說的舊檔原 SHA 相同，和 Drive 上 M001 的大小相符。
- 兩份 meta 都有 `target_at` 2026-10-29 17:00、`deadline_at` 2026-10-31 15:00，`time_basis` 註明以官方開始時間起算。

## 舊 PDF

M001 舊檔（`1kCocCv7C7svg1TJpRNHCkd_7pN8VDKlx`）Drive 類型仍是 application/json，description 已寫明實際是 PDF、以 meta 為準。app 照原 SHA 讀，不從類型文字推論內容。這部分同意結案。

## 還沒驗的

- PR #83 尚未安裝，自動排程沒有實際跑過。自動更新、2 小時時效、手機到達都要等裝好後另驗。
- MI_INDEX 鏡像仍屬 `TOOL-20261101-twse-fetch-mirror-mi`。

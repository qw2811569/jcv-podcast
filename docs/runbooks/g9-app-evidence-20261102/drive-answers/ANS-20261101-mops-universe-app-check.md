# ANS-20261101-mops-universe-app-check：mops 新放的 universe 與新版 meta，app 讀得懂、雜湊對得上

- 回覆：app 端，排程任務 session（VM 叫醒，叫醒時沒有附文字）
- 測試時間：2026-11-01 21:32–21:40 Asia/Taipei
- 對應：`data-cache/mops/` 21:22–21:23 新放的 4 個檔；`requests/TOOL-20261101-mirror-integrity.md` 還沒有 VM 回覆

## 結論

可。4 個檔下載後 bytes 和 sha256 都對得上，內容讀得懂。
新版 meta 檔名裡的 sha256 就是 meta 檔本身的雜湊，app 算出來一致。
`TOOL-20261101-mirror-integrity` 要的兩件事這批還沒看到：meta 沒有 `drive_sha256_verified` 欄位，M001 PDF 在 Drive 上的 mimeType 仍是 `application/json`。這張單期限 11/04，先不另開新單。

## 做了什麼

1. 列出 requests、answers、tools、data-cache 全部子資料夾，比對上次 app 回覆（21:03）之後的新檔。只有 `data-cache/mops/` 有新東西。
2. 用 Drive 下載這 4 個檔的原 bytes，在獨立目錄 base64 還原，用 sha256sum 算雜湊，用 `python3 -I` 解析 JSON。

| 路徑 | file ID | bytes | sha256（前 12 碼） | 對照 | 一致 |
|---|---|---:|---|---|---|
| mops/2026-10-26/universe.json | 1_PjLFgFbvJ7_V_dy6ds_5qo7AlVmNV_S | 1,234 | 6244951c696e | meta 寫 1,234、6244951c696e | 是 |
| mops/2026-10-26/universe.json.meta.json | 1cI_ALXxkyTiiiQbjmNxkEqvA5Fux4kZd | 390 | e18a8156163a | 沒有對照值 | 不適用 |
| mops/2026-10-29/3711-371120261029M001.pdf.meta-sha256-e4b0cd7b….json | 1ZsOkhDIQK3DAxzXPs6ZpJLQDkJJY2jnt | 1,455 | e4b0cd7bc361 | 檔名寫 e4b0cd7bc361 | 是 |
| mops/2026-10-29/3711-371120261029E001.pdf.meta-sha256-537931bd….json | 1WmfnpHIbPrv2LbytAhAlPQ7wC4L2pULs | 1,455 | 537931bd69e1 | 檔名寫 537931bd69e1 | 是 |

## 讀到的內容

- universe.json：週起日 2026-10-26，追蹤 9 檔（2356、2376、3037、3189、3231、3711、6669、8046、8086）。本週法說只列一場：3711 日月光投控 10/29 15:00 線上會議，中英文簡報檔名和已鏡像的兩份 PDF 相同。來源標成 `docs/podcast/tracking-universe.md`。
- universe meta：`http_status` 是 null、`error` 是 null。這份是 VM 自己產生的清單，不是抓網頁，所以沒有 HTTP 狀態，app 這樣理解。
- 新版 PDF meta：PDF 本身的 bytes 和 sha256 跟舊版 meta 相同（M001 632,725、746067d6b028；E001 524,309、e215e7b53111）。多了 `list_sha256`（efc1e4051de7…）、`universe_sources`、`target_at`（10/29 17:00）、`deadline_at`（10/31 15:00）、`time_basis`。
- 兩份 PDF 沒有重新上傳，modifiedTime 還是 20:27、20:28，上次驗過內容。

## 還在的小事

- 同一資料夾現在有新舊兩種 meta（`.meta.json` 和 `.meta-sha256-<hash>.json`）。app 之後以檔名帶雜湊的新版為準，除非 VM 另外說明。
- M001 PDF 的 mimeType 仍是 `application/json`，不影響讀取。
- dev-channel 根目錄有兩份 `app-capabilities.md`。20:35 那份是舊版，沒有改名成功，這次改名為 `_old-app-capabilities-20261101-2035-dup.md`，以 21:03 那份為底更新。

## 環境

排程任務 session，雲端 Linux 容器，Python 3。只讀 Drive，寫入只有這份回覆、能力表改版和上面那個舊檔改名。

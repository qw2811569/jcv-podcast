# JP-37／#207 fixture：2026-12-16 TWSE 法人金額（EP82 postclose 停線的那一列）

只放大盤彙總行情，不含任何個股代號或逐檔資料。來源是 EP82 postclose 的 pack（SHA256 `68f7a91a…`）所引用、collector 凍結的官方原件。

| `parts.json` 欄位 | 來源原件 SHA256 | 內容 |
|---|---|---|
| `bfi` | `9fd8c2dae35c9e4f7e7f47d7c7b3fd1dbd5a000c860cb6082ca37ef8dc9603fc` | TWSE BFI82U 三大法人買賣金額，原樣 |
| `fmtqik` | `34d6c5a184860b919eaee920d1c8fbb58f53cf49f96991582f332c88d9fb745a` | TWSE FMTQIK 大盤每日成交，原樣 |
| `witness` | `634024bc9dde4135fba0efae1f3e39b0f50f3cfce2796cb8f240e978e443f359` | collector 的 T86 股數 × MI_INDEX VWAP 十欄估算；只留 method、coverage、vwap_legs |
| `t86` | `b52ec5f60578e0ad4ec537b3329c8935ec5b9f2a94d73f9b26bf1e595a753262` | **彙總列，不是原件**：原件 1,356 檔，這裡壓成一列 |
| `mi` | `ba0b6e62d2c6df35e46615055c76f0dc88dfb39a42c2ffd33a2f953ba5a585d5` | **彙總列，不是原件**：指數表只留加權指數，逐檔行情壓成一列「每股 1 元」 |
| `twseRow` | pack 的 2026-12-16 TWSE 列 | collector 原輸出 |

彙總方式：股數欄直接填 witness 的估算金額，配上每股 1 元，所以 checker 重算的十欄和原件重算逐元相同。
價格區間無法從彙總列還原，測試不得拿這份 fixture 驗區間。完整原件（51 份）的重跑結果記在 JP-37 報告。

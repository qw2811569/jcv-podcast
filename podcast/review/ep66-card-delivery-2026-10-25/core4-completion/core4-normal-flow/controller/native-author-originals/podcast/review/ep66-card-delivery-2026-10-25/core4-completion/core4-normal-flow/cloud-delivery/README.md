# EP66 core4 normal-flow Cloud delivery

狀態：**PARTIAL / upstream replay payload insufficient for the required full scanner**。產品接縫修復與 targeted suites 已通過；真 scanner 三次錯誤均保留。第三次在補齊 seed 內官方 10/16 benchmark raw 後，仍因 seed 只有 10/19–10/22 四個雙市場 normalized sessions，而原 scanner 的 MA20 gate 需要 20 個 session；Cloud transport 又由 proxy 明確 403，故未產生非空 full scan，後續 verdict/selection/card-data/projection 不得偽造。

已完成：
- 顯式 isolated historical-review receipt 綁定，保留 10/22 原觀測與 10/25 真重建；普通 live 路徑不放寬。
- EP64 舊 contracts 缺 parent_population 的 review-only 有界缺省；原 planned end 10/23 保留，effective end 10/22 分欄。
- direct owner confirmation 以 `owner-confirmed` 消費；不合成 URL、published_at、url-verified 或事前已知。
- `reveal-preview.jsonl` 證明 direct ep64 與 previous-window 唯一選中相同五檔。

`receipts/scanner-attempt1.*`：隔離 root 缺 ordinary-share-rule；`attempt2.*`：缺 q2 policy；`attempt3.*` 與最終 `scanner.*`：官方 endpoint transport 403。這些錯誤均未改綠。`scanner.argv.txt` 為實際 argv。產品 diff 與逐檔 source copies 在本目錄，Root 可原樣取回。

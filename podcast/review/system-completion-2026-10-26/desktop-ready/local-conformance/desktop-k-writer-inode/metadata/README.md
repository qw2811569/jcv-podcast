本票僅補 Pi 在 `triad/k-product-final-source-review/report.md` 指出的 O_EXCL inode 連續性 P1。固定六案見 `plan.json`；原 101/101 與舊封版原件保留，不能代替這個新反例。

Root 建立 separate expected（schema `podcast-k-writer-inode-acceptance/v1`），提供 `cases`（case_id/golden/source_refs）、`contract_sources`（具名原件 path/bytes/sha256/locator）及 plan 中三個 limits。測試只消費這些來源；Root capture 合併原68＋新6 IDs。初始 baseline 可真 RED，不能以 setup/load/observer error 充當負例。

三個 fault case 各用原 `genuineEpisode(..., stopAt: raw)`＋原 provision 的全新隔離 fixture。before 路徑在原建檔 fd 真 close 後停；同 fd 修復路徑在該 fd 真 read 前停。兩種只由實際 IO 決定，都替換成相同 bytes 的新 regular/nlink1 inode，不讀候選 source 決定結果。parent 保存原 inode、foreign bytes、原件 refs、被動 /proc argv/startticks、時間、完整 streams、exit/reap/cleanup。修復可達六案 PASS；before 接受 foreign 會保實際採入證據並 RED。

兩個無故障 same-fd case 觀察 product 真正返回的完整 read bytes、原 O_EXCL open identity、read 後 fd/leaf identity 與 close 順序；observer cold verification 另標，不算 product read。正常控制仍走 public request/read/cancel/history，不用 stub、function checker 或 boolean 授權。未支援的合法 IO 必須明記 HARNESS/OBSERVER_GAP，不迫使產品改回 pathname。

本目錄 source 目前只供 Root 靜讀與機械物化。未獲 manifest／GO 前，禁止 node、import、compile、syntax check、probe、suite；不改產品／原 dataset／舊三 test／controller。785 runtime 與測試 input 由 Root 精確封 pin；這是 LOCAL 新負例，不稱 Cloud。

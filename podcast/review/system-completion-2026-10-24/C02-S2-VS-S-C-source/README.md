# S-C native source delivery

本票完成既有 `check-post-close-witness.mjs` 內的 fixed-target bound writer 與 shell transport：post-close closed15／closed8、preclose closed11、完整 stdin raw、每 target 自有 companion、K2 private handle fresh leaf、固定 target readback，以及 bound writer nonzero 直接停止。原 `--check` ready-only reader未放寬；無 bound context 且無 owned residue 的 legacy 路徑保留。

正常測試使用 repo 的真 K2 fixture 建 binding，經真 Node writer 出版 run/latest 與各自 sidecar，再逐 bytes 讀回；它不冒稱 A/B/V 金融全鏈或 K2/S2 最終接受。A/B 真 port、V 合法資料、全 phase/catch/resume 的整合 census、同版 fullK2/C14/CI/native/formal 仍由 Root held。

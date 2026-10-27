# 週五圖卡：收盤後製作，22:00 交付

本候選尚未正式啟用。三組獨立驗收與發行後重審簡化仍在施工，以下是本次驗收契約；完成層級以 review 報告為準。

2026-10-23(Fri) 起，週五三組卡由同一條 cards 排程負責。下週族群表態、每週台股大小事、大小事後來呢各自回報來源、製作、審查與正式驗收狀態；只有三組當版都正式驗收，整條 lane 才回報完成。

不依稿件的卡使用已驗的研究及正式選股來源，不等 writing、稿件採用或錄音結束。需要編輯判讀的來源仍須由真正的研究 producer 完成；官方原料齊全不等於研究判讀或圖卡驗收完成。稿件依賴不得擴散成其他卡組的等待條件。

官方缺料每十分鐘重試到 22:00。盤後 frozen witness／author brief 不回填，晚到籌碼走既有 preview 取料及其檢查；preview generation 完整仍不代表正式 scan、selection 或 issuance 已建立。空、損毀、錯期資料不得成為有效快取，合法零值與正式 CASH 依原方法驗證。

審查保留每張數字逐筆對原件、Claude 與 Codex 各一輪內容核對，以及 1080／240 實看。發稿時序不決定是否計分。沒有具名且綁定來源及卡面版本的真缺陷，不例行重審；確定性發行、來源／製程／視覺／QA／forecast 等原本數值與發行保護繼續有效。

21:00 還沒完成，獨立 `friday-cards-deadline` service 透過既有 Telegram 管道回報三組缺件、步驟與 owner。22:00 再回報最終缺件；出卡停止後只補送未成功的告警，到 23:50。只有可核對的 Telegram transport accepted receipt 能記為送出，不代表本人已讀；通道失敗保留 pending，不能把退出碼 0、排入程序或檔案存在當作送達。

期限 observer 使用獨立 process 與 lock，不等待 production tick、author 或繪圖。status 子程序最多等待 15 秒，Telegram transport 有自己的 timeout；因此「21:00」指 timer 啟動時點，不冒稱手機收到訊息的秒級保證。查不出狀態也須告警，不能當成完成。

正式部署沿 phase6：等互助板空窗，保存 native identity、共用 revision/SHA、dirty 與受保護原件；僅接受同版 CI／真跨模型審查，再以 ff-only 更新、重 pin、逐 lane `--verify-only`、還原原 timer 狀態並驗新 timer。開發機不啟 writer。此文件不證明這些正式步驟已完成，實際結果看本次 review 報告。

離線回放：`node podcast/tools/replay-friday-cards.mjs`；完整測試：`npm run test:friday-cards`。EP64 原件只供歷史診斷；新版僅對未來政策生效，反事實回放明列獨立合成集號，不改 EP64 原件或已錄／已發布事實。

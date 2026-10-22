# 待本人裁示的原生觀察修正

白話：設定檔已寫好、系統還沒有讀入，是下一步正式讀入前的中間狀態。建議明確記為尚未載入，保持每一步完整檢查與獨立紀錄；不寫成完成。

狀態：本人已明示「採用，繼續修正（建議）」，裁示 B3-MANAGER-ABSENCE-20261022；原話與邊界見 owner-decision-manager-absence.json。

依本人採用，實作只限已批准新 N、原 baseline 的既有 missing row、當次原 owner/manager epoch 的精確 GetUnit NoSuchUnit、已受證 file-only CAS 與實際檔案 inventory 相符。這個 row 是 canonical absence sentinel，不能宣稱十二欄來自當次 Properties.Get；保留對實際 NoSuchUnit 的獨立 witness。原 Capture schema、SOURCE28、Permit、baseline bytes、FD/inode、activation、每一步前後完整 Boundary 與 durable outcome/checkpoint 均不變。

其他已有 fragment 的 unit 意外不在 manager memory、錯 owner/epoch/source/path、沒有原計畫批准且本步可獨立驗證的 file CAS、原 baseline 不符、loaded Environment 缺失或其他 coverage 不全，仍須拒絕。不能全域刪掉 UNIT_NOT_LOADED、先 Ref 再驗 after-Boundary、載入式 getter、從 disk pins 補 loaded pins，或改 allLoadedPins。

先由 Claude 提交具體 reader/observer/predictor 同形差分與實際 consumer 負例，再由 root/Pi 原件驗收。需要的新 baseline 或 formal/staging 操作不由本文件推補；完整原生驗收仍需真批准原件及其 source/closure 證據。

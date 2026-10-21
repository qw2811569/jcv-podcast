# Friday Cloud 差分主責整合

原 Cloud r1、r2 與 font-wait 原始 diff／失敗輸出保留在主工作樹 construction-execution-2026-10-21/cloud，不以本文件覆蓋。

主責採用 r2 同一 parent/child wallStarted 的前進 fixture clock，另將 coordinator 的 clock callback 改為當前合成 Date；若仍回固定 f.now，review completion 與後續 issue 會倒序。三個負例傳遞既有 coordinator writer lease，拒 CARD_WRITER_BUSY 假陽性。wrong-number 注入改寫原 HTML 後會先命中既有 rendered-original digest gate，斷言綁 exact prereview original-drift；沒有把它冒稱獨立的逐數字 gate 實證。

production waitForForecastRoleReady 改同步輪詢 FontFaceSet.status，不阻塞 fonts.ready；deadline 改 monotonic performance.now。原 2000ms／120ms／25ms／三次 topology 條件、popup/Worker/async counters、對外 evidence shape 保留。原模組 runtime pin exact 更新，471 個 pin 全保留，新 unit 進完整 Friday 與 fast CI。沒有新 dependencies、skip 或 threshold 調整。

實跑（PLAYWRIGHT_BROWSERS_PATH=0）：新 unit 15/15、0 skip、exit0；兩個完整 prereview 檔 6/6、0 skip、exit0，136.1s，含真 Chromium carousel 生產→原 pair→release/audit 完整正例與三個 paid-review=0 的具體拒絕。完整 raw logs／source與命令收據在主工作樹 cloud/Friday-font-wait-native-{unit,focused}*。

Cloud r2 report 建議的 npm run test:friday 不是本 repo script；正確完整入口為 npm run test:friday-cards。後續整套結果須由原主機完整實跑，不以 21 focused tests 代簽，也不將 fixture pair/transport 稱為真 Claude/正式卡。

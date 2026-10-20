# 週五圖卡工具驗證

這是獨立的開發／CI 測試封包，28 件 Python 原始檔由 SOURCE.json 逐檔固定。

執行 `python3 -I -B scripts/friday-operator/run-checks.py`，驗當版來源、release evidence parser、同輪綁定及完整增刪檔交易／回退。
Git、私有檔案與 flock 為真操作；systemctl、node、metadata、shared 與 proc 表是 SYNTHETIC 測試替身。每案只操作私有暫存目錄，沒有正式部署入口。

App 仍指向 PR #19 的34975bb；本封包不改其來源、manifest、原467件匯出或正式機。這份CI不代表正式工具、排程或通知已驗收。

CI 私有 fixture 透過既有 `owner=` 宣告合成請求身份；程序保持 runner 的實際 uid/gid，原正式身份白名單維持。完整 Capture 存到每次獨立的 `artifacts/SYNTHETIC-*`，不改來源快照。

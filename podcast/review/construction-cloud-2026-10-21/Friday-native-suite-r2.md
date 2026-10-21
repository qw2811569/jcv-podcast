# Friday 全套失敗與普通入口 fixture 補正

前輪 source92092dc 的完整47-entry suite：806 tests／803 pass／3 fail／0 skip，1872.6秒。原 log 保存在主工作樹 cloud/Friday-full-after-font-fix.log，未覆寫。

兩個 future-Friday runtime case 的 fixture 原本把 shell stub 標成 legacy、期待 VM lane 直接呼叫 Friday coordinator。既有已接受 B1 行為是原 shell→tick→lock→coordinator→通知；本次只改 fixture marker ordinary 與 bypass trap，五個日期/slot case 均必須經普通入口。正式程式不變，deadline/wrong-writer/非播出日案例保留。全該檔11/11、0skip、exit0。真 tick/通知/去重另由既有 suite 驗證，不冒 stub 為原生整套。

另一個失敗是字型 readiness，原門檻沒有放寬。一次2CPU focused diagnostic仍通過，臨時 font-state 診斷已移除，renderer 位元組仍為 Pi 接受的8a264975。查明前輪工具強制 PLAYWRIGHT_BROWSERS_PATH=0 但本機該 cache 不存在，所以實際回退 Google Chrome154.0.8037.97。repo install:browsers 沒有這個override；同 CI 預設的真 Playwright browser是151.0.7922.34，已實開/讀version/close，收據在cloud/Friday-browser-native-default.json。這是環境差異證據，未將單案續驗稱為全套修好。

package raw pin已依真正verifyRuntime語意補齊；實際verifier在私有production-mode無憑證config上，先因package drift拒絕、補正後471/471 exact成功。兩個diagnostic wrapper/setup錯誤另保留，不算產品測試RED或產品失敗。沒有改正式browser設定、逾時、原件、模型或部署。

下一個完整執行使用此固定來源與正常browser預設；完整原始輸出與退出碼才是本輪結果，不預簽PASS。

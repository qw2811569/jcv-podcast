# EP65 多附件傳送

`podcast/tools/ep65-reading-delivery.py` 沿原 `ep65-app-reading.py` 的完整凍結包驗證與逐 byte 閱讀投影，逐檔傳送 TXT、PDF 及 reading-manifest.json。它不摘要來源，也不改原 ZIP prepared directory。設定沿既有 distribution config 的本人固定私人 folder／provider；輸出另用新的絕對路徑。

先以 prepare 並帶 --config、--config-sha、--package-dir、--package-sha、--reading-dir、--output-root 建立不可變 delivery-plan.json；再以相同參數、--plan-sha 和 upload 逐檔傳送。程式以 source/package/reading/config/四件tool的 SHA 全套核對，對既有同名只驗不改；新檔沿原 Rclone immutable copy，下載完整內容並核 SHA/bytes，每檔核完後再重驗整組。中斷可以用相同 plan 重送，成功收據只建一次，不改原件時間。錯誤若已嘗試copy，明報 remote_write_may_have_occurred。

本機 synthetic 測試不連 Drive。現行 provider 缺獨立 live 身分驗收，因此只允 synthetic 或 unverified；兩者都不宣稱 live_verified/app_read_verified，file_url 留空，unverified 的 uploaded 為 null。這是可核對的送檔程式候選，仍需本人 folder URL、該主機合法 provider 登入與 native 身分/逐檔讀回驗收，再接 app 原件實讀；不能把合成成功或本機 plan 當成資料已送達。Notion 仍由現有 P3 writer 寫入，未從此模組寫任何頁面。

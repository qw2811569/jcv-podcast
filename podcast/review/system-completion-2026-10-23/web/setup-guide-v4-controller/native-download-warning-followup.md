沿同一對話接續，root已正常送達單次Artifact發布核准（sequence354），看到V4原生更新＋readback。請完成你原本工單；另必須核對這個真publish回傳warning：

This page refers to the `downloads` capability ... but does not declare it ... it will not work when opened.

請讀實際HTML及原生quickstart判斷：若是註解字串／未使用的claude.use造成誤報，去掉未使用參照，維持既有Blob下載；若原生sandbox的真下載必須用該capability，這是本次圖解網站所需的刻意下載功能，root依本人已要求的網站＋下載包授權，容許僅宣告官方downloads capability並用其正規API（其餘capability與private/sharing不變）。不可只以本地Playwright下載成功就忽略native警告。這是網站QA，不是C08 runtime修票。

若要修HTML再更新，保留V4負warning與原發布原件，沿原URL更新、讀回新版本/core/privacy，owned資料夾不變。不新增session，不動runtime或H來源分支。

三步可用的官方直接入口已由官方支援頁href核對：
- https://claude.ai/settings/capabilities
- https://claude.ai/customize/skills
- https://claude.ai/customize/connectors
若你已放無須重複；它們只是開設定頁，不代表讀到本人帳號。請盡快完成commit/push，讓root回收成品檢圖。

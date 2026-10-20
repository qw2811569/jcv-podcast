# EP65 雙稿驗收契約

本人指定 2026-10-21(Wed) EP65 採同資料雙稿：正式 author lane A、Claude app B，各最多修一次，最後由本人手機選一份錄。私人 Drive 是資料入口，Notion 是候選區；手機網頁沿 P2 owner 身分入口。資料準備與未來交易日完成是不同驗收點。

## 驗收

1. 正式機唯讀 export 同一凍結資料包，附逐檔 SHA/bytes/資料日/來源，不以 preview 或歷史包充數；未到交易日明列 pending。
2. Claude app Skill 含 PR #9 的同集論點重播規則；收件保留原文、集號、作者來源及 package SHA。
3. A/B 使用相同 gate 執行入口和同版規則，gate 收據釘當版完整 SHA。換稿/改標題/改選股/重出卡後重新檢查相應 subject；過舊收據不得選稿。
4. 手機可讀雙稿、修改標題、本人確認改選股、重出卡、跑檢查、選版本。必須有實際 producer/consumer 接通，缺 adapter 不能以唯讀畫面稱 ready。
5. 真人選稿驗 owner session、Origin/CSRF、nonce、expected revision、完整 SHA；只允許 revision 0 與一次修訂，模型提案不是本人確認。Notion 僅由既有 P3 程式寫入；先候選區，選定且 gate 通過後才進正式節目頁。
6. EP64 原音稿/recording-binding/已錄已發布事實保留。不發 IG、不 mark-published、不刪鎖、不搬憑證、不碰 P4 nginx/htpasswd。
7. P3 CI 由 jcv-ci-1-p3 實跑、P2 用其獨立 runner；有實際 job/runner 收據才算通過。部署先排協調檔，且不得與 codex-cards-r6/codex-binding-drift 同時進行。
8. 交付本人EP65操作清單.md，最多10步，日期期限2026-10-20(Tue)18:00。沒有完整到端證據時標 PARTIAL 並列缺項，禁止宣稱可錄。

## 本輪施工分工

A 真資料唯讀 export、B Skill/收件、C P2手機/Pi、D author/共通gate/Notion；主責做整合/跨模型複審/專用CI/native驗收。測試先紅後綠，local/CI/手機/正式證據分別保留。

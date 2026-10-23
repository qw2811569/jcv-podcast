# Claude 原生 Artifact 發佈修復工單

本人明確要求 Claude 製作並私人發佈原生互動式成品導覽；已完成 HTML 與驗證，舊 Cloud session 的 Artifact pending confirmation 在網頁沒有 Allow。這是同一件成品的發佈修復，不要開發新 UI。模型、工具、命令都在 Anthropic Cloud 執行。

## Ownership 與原件

你只擁有 podcast/review/product-walkthrough-2026-10-23/native-publish-recovery/ 及本工單成功後的 Artifact receipt/delivery 修正；你不是唯一在作業的人，不得覆寫其他作者的檔案或反轉別人的變更。不得動 native source、source pins、CI、workflow、runtime、EP65 或其他 repo。

唯一 HTML 原件在真已推送的 commit b522eaba7ee2ce4fe7d3bfd6d69c0202feb8c2ad，分支 claude/p3-b3-r2-native-source-0tu08o，路徑 podcast/review/product-walkthrough-2026-10-23/product-walkthrough.html，45582 bytes，SHA256 65105c2f9968302251041a5b4b6ce8d94787376ef36a3701b4b5b17f0a4b1044。請由 git fetch 該真分支、git show 該 blob 取精確 bytes；不要 cherry-pick/merge 工程分支、不要全 repo 安裝或跑測試。

## 先交付可回收診斷，再發佈

1. 開工按 repo 的 AGENTS.md/CLAUDE.md，讀共用環境與 check；不要碰 VM/GCP。不需任何本機開發機 fallback。
2. 在你實際可見的 built-in tools 找 Artifact，讀它自己的 quickstart/help，用其真實 schema。閱讀 https://code.claude.com/docs/en/artifacts 與 https://code.claude.com/docs/en/permission-modes 的相關段。以可見正常資訊記錄 cwd、source bytes/hash、可用 Artifact actions、permission mode（若不能確定就 unknown）。保存 quickstart 原始說明或真工具錯誤。
3. 先用 Artifact list/read 檢查這次成品是否已存在（先前實際沒有 id/url/version）。若已經是相同成品且 native readback core 精確相同，直接回收它，避免重複。舊 PaXFXZa1gVENN8WeiCzkGg 是 9/30 流程圖，不同成品，不能覆寫；BjFe9fbV8ZAhgrTKVd5SH1、F4WNWxURfU5eY6UrakZ7xu 亦非本案。
4. 在 native-publish-recovery/diagnosis-before-publish.md 與 raw/ 保存上述真實結果和計畫，**先 commit/push 一個診斷 checkpoint，再呼叫 publish**。不要在保存報告以前就停在無法操作的 prompt。
5. 使用官方正常 Artifact 流程，以同一 HTML bytes 發佈新私人 Artifact，預期名稱「韭菜之聲工作台｜成品導覽」，零 connectors、downloads、capabilities、分享設定變更。官方通常使用 session 的暫存頁面目錄；若需要把 git 原件複製進該正常暫存目錄，必須逐 byte SHA 相同、不改內容、不修改工作目錄權限政策。
6. 保存 Artifact publish/readback/permission 原始結果；驗證 readback 核心與65105來源完全相同，允許 tool 自己的 wrapper（須分開 hash/bytes）。回報實際 id/url/version/privacy，不得猜網址、不得把普通 HTML 或其他服務當作原生 Artifact。
7. 若再次要求確認、被政策拒絕或帳號功能不支援，保存真實結果、停止重試，commit/push 精確 blocker/下一步。不能推測網頁有 Allow；本人已確認沒有。不得修改政策、bypassPermissions、feature flags，不能偽造 consent/control_response 或猜 API。

## 已知原生事實

舊作者 session_0129dDTbMcNRnM9sQ94UCmUj 的 request ee4b1916-f4c0-46bb-8e89-f37e04db78a5，工具 Artifact，source pin=65105，kind=file，__artifactPlanConsentAsk=false，runtime capabilities 無，target=null。後端 decision_reason_type=other、worker requires_action；這不能證明網頁按鈕存在。網頁不提供 Allow、CLI attach 此帳號不支援（本機已2.1.309，Cloud亦2.1.309）、Browser Bridge 未連線。不要要求 Codex 代按。原始等待紀錄由 Codex 保全。

UI 已由原 Claude 完成並推 b522。Cloud Chromium raw/wrapped、390/1280、light/dark，20個實際 visibility 與各主要互動已驗；本任務不再 QA、不下載 browser、npm install 或重新設計。產品頁為「展示版・尚未連正式資料」，按鈕只改記憶中的展示資料，沒有正式資料操作。只有真正拿到原生 Artifact/private/native readback 才可稱本工單成功。

請提交診斷與最後結果到你的真 Cloud 分支並 push，最後清楚列 commit/id/url/version/private/source/readback 結果。

# 本人新派工：用 Claude 原生 Artifact 展示 Podcast 最後成品與使用方式

本人原話：「你們在施作的過程，告訴我最後成品會長怎樣？還有我要怎麼使用？讓Claude做成它內建的原生的互動式網站給我看」。請現在製作並交付，不只回計畫。

## Owner 與範圍

你負責 `podcast/review/product-walkthrough-2026-10-23/` 的展示HTML／說明／原生Artifact收據；在你自己的Cloud branch commit，不動Root分支。你不是唯一施工者，不要revert其他人的修改。P3來源固定 `ee1f967dab3a0c369d6616fac52178a30d437eaf`，tree `0240d39c147d5af62b3932a96d60eb41e0b1a966`；CI6仍在跑，禁止改任何product source/test/workflow/pin、正式資料、VM或排程。只做使用者可點的成品導覽，不能把展示當已部署。

## 必須是Claude原生Artifact

先檢查你可用的原生Artifact create/update/publish/readback工具。使用真正Claude Artifact，提供真 `claude.ai/artifact/...` URL、ID、version、privacy與native readback。不要用本地HTML、GitHub Pages、Sites或Vercel冒充；不要猜URL。如果帳號中有相符的「Podcast製作流程」Artifact，先讀原件，吻合才沿原ID更新；不要改無關的Pi工作台Artifact。維持private／使用者自己的存取，不為了可看擅自改公開。若原生工具不可用，立刻明說具體缺項，仍交完整互動HTML與使用說明，Root接續處理原生發佈。官方說明已確認Claude Code可把session產物發佈成私人互動Artifact：https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them 。

## 這次要讓本人看到什麼

以「韭菜之聲工作台｜成品導覽」為主標，手機優先、桌機也可用。繁體中文、白話、視覺清楚、精緻且易點；不要工程監控牆。頂部簡短標「展示版・尚未連正式資料」，操作均只改展示狀態。

1. **首頁：今天做什麼。** 用三個明確入口導覽「準備節目」「錄完收尾」「看週五進度」。可切手機／桌機檢視。
2. **準備與選稿。** 示範素材收齊→同包A/B兩稿→並排比較／差異→逐段修改與標題→本人確認採用→錄前檢查與Notion全文讀回狀態。呈現三份Claude app原文收件、每稿一次修改額度、版本與重複採用防護，使用者不必看nonce或CLI。
3. **錄完與圖卡。** 示範「模擬錄完」後稿件受保護，12張圖卡可分類／點開預覽、看到待補／待審／可交付的差別。EP65已錄是既有事實，可在歷史角落顯示「已錄・受保護」，不要可點回去重做；不要宣稱已發布或音訊已binding。
4. **週五進度。** 三組圖卡進度、缺件提示，清楚展示21點與22點的提醒條件。現在只做可切換情境的展示，不發Telegram、不把API送出當本人已讀，也不提前簽自然觸發。EP66可作「示範集」；不要冒充當集真卡。
5. **怎麼用。** 清楚展示「你只需要決定什麼」與「系統自動做什麼」。做可點導覽／逐步下一步；包含缺素材、需要重新登入、忙碌稍後再試的示範情境、返回與重設。所有按鈕都有可見反應，避免死連結。

展示內容用明示的示範資料，不補造市場數字、本人交易、真A/B採用、錄音／發布／通知／Notion事實，不動EP64原13資產。既有工程能力出處：P3本版計畫 `docs/superpowers/plans/2026-10-20-p3-completion.md` A2/B1/D1/D3；P2手機PR5 `https://github.com/qw2811569/jcv-agent-bridge/pull/5`，head `48110ae0e441e1f9e9148e658ce94f13885f709f`，支援三原文收件、兩稿比較、標題／段落編修、保存版本、本人確認採用與圖卡預覽，但P2真手機／原生到端仍待驗。Demo中可展現最終預期互動，不能說這些已上線。

## 交付與Done

- `product-walkthrough.html`：自足HTML/CSS/JS，手機390px無水平溢出、鍵盤可操作、可重設；不裝大型依賴、不跑長測、不啟動新後端。
- `how-to-use.md`：面向本人的簡短操作說明；另列展示與真正待交付的差別。
- `native-artifact-receipt.json`：實際原生ID／version／URL／private狀態／readback內容SHA與工具結果投影；如果沒有原生發佈，status明記NOT_PUBLISHED，不能假填。
- `delivery.md`：真URL、交付檔SHA、實際測試／readback範圍與缺項。請commit到你自己的Cloud branch，回報真commit及路徑。不要修改或reset Root的ee1分支。
- 若可用原生瀏覽器，實點入口、A/B選擇、編修、模擬錄完保護、卡片預覽、週五缺件切換、重設；若只能靜態/本機驗證，照實記錄，不稱native手機驗收。

此為本人明示新派工，可以恢復你已終局的Cloud session；它不是先前CI修正的再審，也不是native operator-release批准。請立即開始。

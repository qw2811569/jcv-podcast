Root已完整讀完d7523fa3的605行HTML、3份說明與原實點log，來源SHA28e11ac8完全對上第一次native publish source pin。現在做一輪定點收尾後直接完成原生發布，不必再等Root另給許可。

1. 先用真browser在目前未改HTML上實查可見tabpanel：.view{display:grid}可能蓋掉UA的[hidden]隱藏，導致所有分頁同時可見；原測試只核hidden狀態/操作，沒核非當頁真正不可見。請保存真before computed display/isVisible與可見面板數。如確有此bug，加明確[hidden]{display:none!important}（或等效精確修正），保留原log，不以只看hidden=true冒真的隱藏。
2. how-to-use中CI6仍在跑已過時：同版四job＋未改native CI consumer＋清場已通過，原件85725953da628a0dbde637a2aa1c844c119f044b；native apply、手機、formal仍待各自驗收。HTML與說明不要把EP65「沒有發布／沒有音檔綁定」當已查證的最新事實，改為「已錄・受保護；發布與音檔綁定另依原件確認」。保留已錄事實與不可重做。UI的NOT_DUE可改白話「今天不是週五，不提醒」，不必露工程代碼。
3. 用最終exact HTML做390淺色／1280深色確認：每次換5分頁恰1個真正可見的tabpanel，其他4個isVisible=false；手機換行分頁每個可見可點、無overflow。由於hidden修正影響整個導覽，再跑原有互動檢查一次即可（原9步與A/B編修採用/錄完保護/圖卡/Friday規則/重設）。另存raw/final-browser-check，記HTML與包裝各自SHA、真exit、final新截圖；舊log保留。不要rm-rf或加大型依賴。
4. receipt/delivery補清楚第一次publish曾提出原生權限請求但未完成，而非整次從未呼叫publish；Root保存了原requires_action。完成定點修正與最終檢查後commit/push所有自有交付檔，接著直接呼叫原生Artifact publish這個最終HTML（default private、capabilities無），不再等Root額外確認。完成後真正readback，保存原生tool publish/read的結果與ID/URL/version/privacy/完整readback SHA及與source核心一致的真檢查，再commit/pushreceipt/delivery。若仍原生requires_action，保留exact新source pin，讓本人在原Cloud頁按Allow，Root已經發出這個請求。不要猜URL或改公開。

只動product-walkthrough目錄，ee1程式／tests／pins與VM全保持，這輪僅上述定點修正，不加新功能。Root已讀相符既有Podcast流程圖的readback判斷：9/30靜態流程圖屬不同交付，這次另建成品導覽符合需求。

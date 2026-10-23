這是本人新要求的設定導覽網站內容工單；沿同一個 Claude Cloud session session_01F2FuA8tiJ6Ssfsa5Vph4yw 接續，不新開 Claude/session/subagent。原 C08 修碼票已拒收，現在絕不再修它，不重置任何額度。你不是唯一工作者，不 revert 別人的檔，不修改 Podcast runtime/tests/config/研究/EP66稿或正式資料。

本人原話：「claude 網頁版設定，讓他做成原生網站要圖文並茂盡可能白話，不然這樣我看不懂」。要交真正 Claude 原生 Artifact 網站，不只交 HTML 或 Markdown。沿唯一既有私人原 URL 更新：https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC ，id914131ca-ff45-4016-b72f-3860f91c74c9。先真 Artifact list/read/quickstart 核本人所有權、private、實際最新版；已知上次接受 V3/version1792736594-e25e。不得猜 HTTP endpoint、改 sharing/runtime capabilities、公開、force 或新建另一 Artifact；若原件已有本人/他人的新內容，先完整讀取並保全，不能覆掉。工具不可用時如實交可review成品與具體負證，但不能造 native 成功。

模型用既有環境/launcher，保持本Cloud對話。所有舊C08來源與原件唯讀；若要新 branch 可在本Cloud repo建網站內容branch，不能把它當新session。現在本票source單獨以 frozen H=f121923dbff2d12d067d3d3b47c8538159008307 讀資料（必要只fetch origin p3/system-completion-20261023，git show H:path讀，不checkout/merge H、更不能推root的source branch）。root目前正在收H的原CI，該branch不可動。

只owned新目錄 podcast/review/system-completion-2026-10-23/artifact/setup-guide-v4/；可放HTML、內嵌/本地SVG圖解、native工具原文回執、native-readback.html、receipt/result、desktop/mobile實測與截圖。其他資料唯讀。總輸出以3MiB內為目標，別複製整份repo/舊diff。可commit/push本owned目錄到你自己的branch，保留真commit/remote ref；不merge，不動main/root source branch。

請用frontend-design的設計精神：大字、溫暖清楚的圖解教學，有明確韭菜之聲個性，安靜的墨綠＋奶油白＋一個醒目重點色，留白充足；中文正文字體至少18px，按鈕至少44px，手機390寬可順順讀。圖要真正說明點哪裡，不是只放emoji/icon。可用自製SVG/HTML圖解，必須清楚標「操作示意圖」；不得把繪圖冒充本人帳號截圖。簡單一步一畫面＋上一／下一步或清楚三段進度。先讓本人讀得懂，避免工程面板/一堆卡片術語。保留V3既有成品操作展示，導覽可作其他分頁；本次預設打開「第一次設定」這條主線。

只教3件事，每件都講「為什麼要做、點哪裡、做完應看到什麼、找不到怎麼辦」：
1. 開工具：個人帳號 Settings → Capabilities → Code execution and file creation 打開。白話像「讓Claude能處理資料、做檔案」。示意圖標出帳號/設定位置、Capabilities、開關3個落點；不假定已開。公司/學校帳號看不到時用短短可展開說明：可能要組織管理員開權限，不要求本人懂Team/Enterprise術語。
2. 裝我們準備的寫稿包：Customize → Skills → ＋ / Create skill → Upload a skill，上傳現成ZIP，再打開「韭菜之聲寫稿入口」。要有真的可用「下載寫稿包」按鈕，下載 jcv-podcast-writer-0.4.2.zip。這個既有唯讀檔在 H:podcast/review/system-completion-2026-10-23/web/jcv-podcast-writer-0.4.2.zip；可把原ZIP bytes用base64內嵌，Blob/data URL下載，避免私人GitHub登入/相對路徑失效。不得重新build或改ZIP；要真驗下載後仍160116B/SHA99cc87d371131cc51a12ebe6d11eb5490640b19c47c3c4f1b4b4e9895c915f5c（先讀回H核對）。白話說「這是已準備好的規則包，直接選它上傳，不用解壓縮、不用自己整理資料夾」。畫出下載→上傳→打開三段圖。
3. 連Google Drive：Customize → Connectors 找 Google Drive，依Google官方畫面選本人要用的帳號連接；回實際要製稿的Claude對話，輸入框旁＋ → Connectors 確認Google Drive開關開。用清楚雙圖：A連帳號／B在這個對話打開，解釋兩件事都要做。不請本人貼密碼/token，不操作帳號授權。Drive設定不是每集搬檔。Google Docs等其他工具不要擴成第四個前置門檻。

root剛在本輪以官方頁核對以上路徑，底部放「畫面不一樣？看官方說明」直接連結兩頁，避免亂猜新UI：
https://support.claude.com/en/articles/12512180-use-skills-in-claude （官方目前頁日2026-09-22）
https://support.claude.com/en/articles/10166901-use-google-workspace-connectors （官方本週更新）
自製示意不是官方/本人實際截圖，別捏造真畫面。一般個人帳號是預設主線，找不到選項才展開替代說明。

讀取既有H檔：web/one-time-setup.md、web/jcv-podcast-writer-0.4.2.zip、artifact/web-v3/product-walkthrough-v3.html、artifact/web-v3/native-receipt.json（以上相對 podcast/review/system-completion-2026-10-23/）。上次V3原source33340B/SHA14c386223e003f204a5282d21b2730ba73fffc929a3bcfb03f7d661b9cf49841，native core讀回相同，private分享不動。

產品文字別出現nonce、source hash、proof、CI、canonical、transport、I1/I2、21tests等工程細節。只要明白說「這頁教你設定，不會替你打開Claude帳號開關；你勾選只代表你已照做」。目前本人答覆仍「尚未完成／不確定」，不能把本頁打勾/三步完成當成已偵測接通。最後說「三步都做完，回原對話說『三步做完了』，再由我們確認能不能讀資料和交稿」。目前寫稿系統還在接線，不能宣稱已能自動製稿/送Notion/通知/正式收尾。每集口令示例可放可收合「設定之後怎麼用」，但不可假裝真的執行。所有UI互動不得發真API/模型/通知或變更帳號/稿件。

驗收/交付：
- 用真可用瀏覽器在桌面1280及手機390檢查每一步/上一下一/找不到選項/ZIP下載/勾選語意、不溢出；保留實際screenshots與console錯誤/測試範圍。不能只靜態grep就稱互動測完。不要install大依賴或重跑全CI。若native viewer無登入權限，local HTML互動與native發佈讀回分開記。
- 再用真Artifact publish更新原URL（分享/權限不變），read同URL path index.html及metadata讀回新version/private，核source/core bytes一致。保存工具actual回傳原文與HTML，不造固定版本號。
- root會獨立看圖/讀成品；回報清楚的原生URL、新version、privacy、真commit/ref、owned files/hash、browser結果與尚未驗的native viewer/手機真機範圍。不能把網站完成升成C08runtime或全系統完成。
請現在直接製作、驗證並更新原生網站，不要只回計畫，不要另開Claude。

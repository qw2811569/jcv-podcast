# O2-news：新聞 URL 正規化與疑似同事件提示

你是這張工單的真 Codex Cloud 實作者。這是有界工程任務，並非產新內容。你不是唯一工作者；不要回退別人改動，不要修改其他 lane。

**本人最新更正：今天要錄的是 EP66；EP65 已發布且受保護。** 本票新功能後續用 EP66 或其他未錄新集驗收；不可改已錄／已發布 EP65 來做測試，隔離 RSS fixtures 不是真製作驗收。

## 固定來源與工單額度

- Repo：`qw2811569/jcv-podcast`，Cloud environment `jcv-p3-review`，ID `6ad1968ccfd48191988f35f28ba7b8a8`。
- Source branch：`p3/b3-r2-completion-20261022`。
- 先核對 checkout HEAD **恰為** `ee1f967dab3a0c369d6616fac52178a30d437eaf`；不符停下交原始 HEAD，不換 repo、不借 P4 環境、不自行合併主線。
- Controller 已在開發 VM jcv-code-dev 核對 physical P3 root、遠端 branch exact HEAD 與 shared-context revision 84 PASS。Cloud 端遵守 AGENTS；若沒有主機共用頁，誠實記錄，只做隔離 source／fixture 工作，不作 VM／GCP／部署／正式 writer 操作，不假造共用頁。
- 最多 **1 次實作 + 1 次針對發現的修正**。不無止盡修補，不另派任務，不新增平台。

## 所有權

只准修改：

1. `podcast/tools/collect-research-news.mjs`
2. `podcast/tools/collect-research-news.test.mjs`
3. 若確有必要，新增很小的 `podcast/tools/lib/research-news-events.mjs` 與其直接測試 `podcast/tools/lib/research-news-events.test.mjs`，不得藉此建新框架。
4. 如需交付檔，只能 `podcast/review/system-completion-2026-10-23/cloud/O2-news-report.md`。

其他 collector、prepare、shared-research、選股／graph／正式 writer 只讀，不改排程或共享來源責任，不整段改 Promise.all，不新增來源或放寬網路 allowlist。

## 已授權需求（遠端未必有本地提案，因此精確附入）

讀 AGENTS、INDEX 與 `podcast/INDEX.md`，以及 cowork-workflow／editorial-method／EPISODE-PLAYBOOK 的相關來源紀律。讀 owned collector 與 tests，沿既有 research-news manifest 與 raw receipts 改善。

現況：`collect-research-news.mjs` 目前在收完 feeds 後只用 `article.link.trim()` 去重；已保留發布／取得日期、raw content-addressed bytes、receipt、quarantine、gaps、consumed manifest SHA／bytes 保護與 source-policy。這些必須保留。

這張 O2 **只實作 URL 與事件提示子包**；T−1 排程、collector 併行、全文抓取、研究結論與差分平台均不在本票。

- URL 正規化去 fragment 與明確 tracking query（例如 `utm_*`／`fbclid`／`gclid`），保留原始 link。用明確有限規則，不可刪所有 query；內容識別參數／path 大小寫不能被誤合併，不把不同 article ID 當同一 URL，不 resolve redirect 或偷偷多發請求。
- 原 URL 的變體可以整理在同一 canonical URL 身份下，但**所有原鏈、來源 publisher／source、title／description、發布與取得時刻、raw_ref／receipt 都可追溯**。同 canonical 的矛盾版本不得靜默丟棄，不得因去重只剩一方說法。採 additive 欄位、同組保留 articles 或明確 variants 均可，但不破壞既有 consumer 核心欄位。
- 依現有 metadata 做保守的**疑似同事件提示分組**：明確標為 heuristic／hint／待 AI 補讀原件，保留全部來源與矛盾，不宣布「已證同事件」。不同 URL 的轉載不因 hostname／publisher 數增加就當兩個獨立證據；來源獨立性未知仍是 unknown／unverified。
- 不可只因同公司、同日期、股票代碼相同或同一個寬泛關鍵字就合併刪掉不同事件；分組只協助並讀，不自動刪文章或替 AI 下事實結論。
- 不把今天抓到的舊公告叫今天發生；發布日、取得日與 `retro_collected` 維持原分界。RSS 標題／摘要仍不是全文、來源名氣不等於查證。
- 不改請求預算、allowlist、raw bytes、日期與安全 path guard、同日 TTL／fingerprint、quarantine／gaps 或 consumed manifest 防覆寫契約；新欄位若影響 cache／manifest 版本，要明確處理相容性並驗原守門，不能拿舊 cache 冒充新整理完成。
- 不恢復 OCR，不呼叫模型，不新增 credentialed provider，不更動語意選股政策／產業地圖採用論點。

## 必要正反行為驗收

先寫 meaningful direct regression，再最小修復。測試必須走 `collectResearchNews` 及輸出 manifest／raw receipts 的真路徑，fetch 可用隔離 RSS fixtures，不可只測 helper schema 或 snapshot。

正例：

- 同文章的 tracking／fragment 變體能判為相同 canonical URL，全部原鏈、原件引用及來源資訊仍可回查。
- 不同發布者的同事件轉載能合看為疑似提示，保留每篇與矛盾敘述；輸出不能宣稱有兩份獨立證據。
- 日期、unknown／malformed quarantine、unsafe URL、TTL／fingerprint 與 consumed manifest 防覆寫既有行為不變。

反例：

- 同公司、同日但不同事件／不同 article query ID 不合併刪除；functional query 保留。
- 同 canonical URL 的內容矛盾／後續改稿仍有各自原件，不能「先到先贏」抹掉其中一方。
- 舊文今日取得仍是原發布日；資料缺口不自動確定訂單／技術突破，不把 publisher／轉載數當證據獨立性。
- 已被 brief 消費的原 manifest bytes 不能因新功能／cache refresh 被覆寫。

執行 `node --test podcast/tools/collect-research-news.test.mjs`，若新增 helper 再執行其 direct tests；可加合理的既有 consumer regression，但不改它們。測試不用 live 網路，不寫正式 runtime／Notion 或已錄稿。

## Done、拒收與回收

Done = 所有權內最小可回收 patch／commit、正反測試真輸出、原件／矛盾／日期／budget／consumed SHA 保護保留、事件提示及證據獨立性界線明確。

刪不同事件、靜默吃掉來源或矛盾、將轉載充獨立雙證、恢復 OCR、開新平台、改選股語意、改正式機／Notion／已錄稿，均拒收。

可在 Cloud task 隔離分支 commit 交付，或直接提供原生完整 diff；不要 merge source branch、deploy、操作 dedicated CI／staging／正式機。最終回覆列 actual baseline、paths、commit（若有）、測試命令／exit／通過數／skip、資料格式與相容性、heuristic 限制與未解缺口、已用針對修正輪次。Controller 用 `codex cloud status TASK_ID` 與 `codex cloud diff --attempt 1 TASK_ID` 真回收；root 另審整合，不宣稱完整 Podcast／手機／formal 驗收。

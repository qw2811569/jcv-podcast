C03 真實實作工單。Repo qw2811569/jcv-podcast，branch p3/system-completion-20261023，基底必須是 67f95b2ab7f4fff30b12a3a1e7ad0ee08b64b76e。先確認 HEAD，再讀 AGENTS.md 與 podcast/review/system-completion-2026-10-23/cloud/finmind-source-audit.md/.json（已核30現檔）。那份audit的「唯一整合票C03」是本票scope、producer/consumer、Done、負例與rollback權威。

請完成P3補充新聞來源的可測producer→consumer→author context接線，不能只交設計。Owner只限：
podcast/tools/lib/research-news-sources.mjs（新）及直接測試；
collect-research-news.mjs/test；
prepare-cowork-materials.mjs/test；
build-cowork-brief.mjs及直接測試；
lib/podcast-author-context.mjs及直接測試；
本輪cloud/C03-result.md/json。
你不單獨作業，不revert其他人的改動。O2已受審的v1、URL variants/event hints與RSS逐篇raw反查必須保留。不改deadline、calendar、voice、cost、flow、proof、registry、P1/P2外部checkout、guard、credentials或正式資料。

預設pin-only，這是2026-10-23週五：本票真上游FinMind requests必須0。讀到內容可追的真pin/已綁MOPS名冊/PDF才投影；fixture完成真整合，不造原件或把索引說成事件已確認。對沒有P1 external source環境的Cloud，不猜token或直接fetch替代。governed adapter可以明確injected現有queryFinMindDataset介面且fail-closed；live配額process/auth依賴未核則保留具名gap，不在本輪宣稱live。cache_ok不是cache-only，MOPS fallback不可繞過研究日guard。去重code/window、明確requestBudget、沿governor無新增retry，receipt不能存header/token。

請用bounded正反測試驗真正collectResearchNews→buildCoworkBrief→author context（不是單helper假綠），Friday/registry/clock/402/429/redirect/rawdrift/credential leak/null/missing refs/consumer ignore附加欄位都具體拒絕；配置required來源失敗要gaps/complete(false)，合法空陣列與failure分開。保持研究原件與已消費brief不可覆寫。一次實作與原測試通過後交精確完整diff、source hashes、rawconsole和未完live依賴；不新增第二平台、不FullCI或部署。

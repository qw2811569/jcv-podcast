# C03 單一 live RSS 可行性

判定：FEASIBLE_VIA_ACCEPTED_EXPORT_ONLY_NO_LIVE_RUN。可沿已接受的 collectResearchNews export，在全新 own/tmp physical root 選一個既有 DEFAULT_SOURCES 做一次有界 collector invocation，不必改產品、來源設定或 registry。這張沒有發網路、import／執行產品模組或跑 tests；FinMind live 預算維持 0。

## 精確入口與來源

collect-research-news.mjs:397–407 export collectResearchNews({ podcastRoot, episodeArg, asOfDate, selectionContext=null, stockIds=[], fetchedAt, fetchImpl=fetch, sources=DEFAULT_SOURCES, supplemental=null })。sources 可用 [DEFAULT_SOURCES[0]]，不修改 exported array 或設定。

已配置來源在同檔 :21–25：

- DEFAULT_SOURCES[0]：https://feeds.feedburner.com/rsscna/finance，publisher=中央社，kind=original_article。:22 的既有註解指向 CNA 官方 RSS 服務頁 https://www.cna.com.tw/about/rss.aspx；本張未連該頁或 feed，未證明今日可用。
- DEFAULT_SOURCES[1]：https://money.udn.com/rssfeed/news/1001/5591，publisher=經濟日報，kind=original_article。本張未連線；它是既有另一來源，不是本次失敗後可自動追加的 fallback。

建議之後單次取 DEFAULT_SOURCES[0] 原物件，將 exact URL／publisher／kind 原樣記入 scoped receipt。allowlist 是 :27 的 host set，:174–182 拒非 HTTPS、內嵌帳密、未允許 host。只取 default 的原 URL，不新增同 host 的任意路徑。

沒有可用的直接 CLI flags：collect-research-news.mjs:643–645 直跑只印由 prepare 呼叫的訊息並 exit 2，沒有 argument parser。prepare-cowork-materials.mjs:370–383 只接受 --replay、--episode、--podcast-dir、--write、--supplemental-news-config、--supplemental-news-config-sha256；不提供單一 RSS 選擇。其 :270–302 會先跑財務／可能的市場與文件 collector，:305–314 才跑 news，並沒有傳 sources。整個 prepare CLI 不適合這張 RSS-only、其他上游 0 的界線。

## 最小合法 own/tmp fixture

之後只需一個全新 mkdtemp 的既存、非 symlink physical 目錄作 podcastRoot；確認 realpath 等於指定 root，沒有接 canonical 的 symlink／hardlink，也沒有舊 manifest 或 brief。helper 會建立 data/raw 與 episode 下的必要父目錄，不需 episode-registry、selection、daily-analysis、source config 或 credentials。既有測試 :11–14 也以空 mkdtemp 當 helper root；本張只讀未跑。

一次 export invocation 的選項應為：podcastRoot=<OWN_TMP_PHYSICAL_ROOT>、episodeArg='ep66'（只作隔離檔名，不代表 canonical 集數狀態）、asOfDate=<執行當下真 Taipei day>（今天是 2026-10-23）、stockIds=[]、selectionContext=null、sources=[DEFAULT_SOURCES[0]]、supplemental=null。fetchedAt 省略，使用真實現在時間，不捏造日期。:408–414 先核 ep 正整數格式、真日曆日期、非空 sources、時間與 allowlist。

關鍵是 supplemental=null，不能以 governed＋budget0 代替。:586–590 因 null 完全不呼叫 collectSupplementalSources；library :1–4 僅 node builtins，P1 governor 的 dynamic import 只在 :103–116 governed 分支內。因此此路徑不讀 P1 checkout、registry、provider 設定或憑證，沒有 FinMind／provider／model 呼叫。不要跑上層 prepare。

## 請求／重試與嚴格一次的差別

內建常數 :16–18 是每 feed 最多 2 attempts、每 attempt 8000ms、body 2MiB。:223–247 是固定兩次 loop，沒有可調 retry option；redirect='manual'，3xx 不跟隨、非 OK／非完整 RSS／超量 body／timeout 都失敗重試。沒有 backoff／跨來源 fallback。一次 helper 呼叫、單一來源，預設最多 2 次 fetchImpl 呼叫；兩個網路 timer 合計最多 16 秒，不能把它說成包含 fs／解析的嚴格 process wall deadline。

若 parent 的『一次』要求真 native fetch delegation 最多 1 次，現有 fetchImpl 注入介面可加一個 own-process guard：只允許 exact selected URL 與 manual redirect，第一次呼叫真 native fetch，後續 helper retry 在委派前丟 RSS_REAL_FETCH_BUDGET_EXHAUSTED。這只是既有 export 的 transport budget／觀察，不回傳假 Response、不 stub 被測 helper、不改 source；本張只提出，不建立或執行 driver。guard 的核心條件是 nativeFetchCalls>=1 就拒絕，只有真正呼叫 native fetch 前才加 nativeFetchCalls。

需分別記 helperFetchCalls、nativeFetchCalls、每次真回應的 HTTP status／URL／時間或 error。helper 失敗時 coverage.attempts 固定記 2；若第二次由 guard 擋下，實際 nativeFetchCalls 仍是 1。第二次 guard error 可能成為 manifest 最後 gap，第一個 HTTP／timeout 原因須從 own scoped transport receipt 保留。沒有 guard 時不可聲稱內建最多一個真 fetch。這些是 function-level 委派次數，不冒充 DNS／TCP 封包統計。

## raw／manifest 原件與 readback

只有 response.ok＋body 不超量＋完整 RSS 結構時，:498–502 將 fetch 回傳的 body bytes 寫到 <ROOT>/data/raw/<sha256>.txt，source_receipts 含 path、sha256、bytes、source_url、fetched_at。不是 FinMind body_ref／descriptor，也不是壓縮 wire bytes 或完整文章。

manifest 在 <ROOT>/ep66/editorial-intake-sources/research/research-news.json，:623、:639–640 寫入並回傳 {manifest,manifestPath,cacheHit:false}。:268–288／:325–339 對 root、父目錄、leaf 作安全檢查；:355–365 是現成 receipt bytes／SHA 驗法。之後直接只讀 manifest 與每個 raw receipt，核 relative path 正規式、physical own root、regular leaf、bytes、SHA／hash 檔名、exact selected URL、retrieved_at/fetched_at 與 manifest SHA；不為 readback 再跑 collector。既有 raw readback 測試在 :368–383，只讀作契約指針。

HTTP／redirect／invalid RSS／oversize／timeout 失敗時，該 feed 不會寫 raw receipt（:491–495）；只留下 failed coverage／gaps，可能沒有 raw。不可為了交付 raw 另抓一次、改 URL、跟 redirect、改來源，或把失敗 body 假稱 helper 已存。這是仍須接受真上游可能返回負證據的界線。

helper.complete :614–619 只對本次傳入 sources 的 fetch/parse completion 判定，一個來源成功可為 true；NO_ELIGIBLE_ARTICLES_IN_WINDOW 或 all_quarantined 另有 gaps／data-quality 欄位。scoped sidecar 要原樣保存 helper.complete，另外明列 selected_source_count=1、configured_default_sources_count=2、full_configured_feed_coverage=false、not_finmind_evidence=true。不能把 subset.complete 稱為全部 feeds、文章品質或全 C03 live 完成。

本輪已接受四 pins 全部 fresh SHA／bytes 相等，見 feasibility.json。Graph 2026-10-07 覆蓋過期的既有缺口沿 fresh source fallback，不做 absence 推論。此可行性只補 RSS branch 的真 upstream/raw 觀察設計，不能替代 FinMind exact transport 證據；FinMind／supplemental／provider／model 仍為 0。

本目錄只新增本報告與 source/pin 指針 JSON；沒有 live driver、network、Git、Cloud、VM、credentials、source 修補或 tests。

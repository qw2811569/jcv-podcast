# C03 單一中央社 RSS 真上游窄觀察

結果：RSS_SINGLE_SOURCE_RAW_READBACK_PASS_NARROW。僅一次既有 export invocation；沒有換來源或追加真 fetch。是否採用由 parent/root 判定。

- actual Node：v24.13.1；binary：/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node
- exact URL：https://feeds.feedburner.com/rsscna/finance
- HTTP status：200；response URL：https://feeds.feedburner.com/rsscna/finance
- Content-Type：text/xml; charset=utf-8；Date：Fri, 23 Oct 2026 13:20:41 GMT
- native fetch 委派數：1；helper fetch 呼叫：1；本機擋下重試：0
- source pins before/after：True；own/tmp 已清除：True

HTTP／body parse／raw readback：同一合法 RSS raw 的 SHA／bytes／逐 byte readback 相符。

coverage：[{"source_url": "https://feeds.feedburner.com/rsscna/finance", "publisher": "中央社", "status": "ok", "attempts": 1, "raw_item_count": 20, "kept_count": 20, "excluded_future_count": 0, "excluded_postretrieval_count": 0, "excluded_stale_count": 0, "excluded_unsafe_link_count": 0, "quarantined_unknown_date_count": 0, "all_quarantined": false}]
articles／usable：20／20
retrieved_at：2026-10-23T13:20:40.593Z
helper.complete：True；gaps：[]
執行缺口：[]

helper.complete 僅指本次單一 feed；fullConfiguredFeedCoverage=false，不代表兩個預設 feeds、文章品質、FinMind 或 native formal。原 manifest 未改值。RSS body 是 fetch 回傳的 body bytes，沒有冒稱 wire 壓縮封包或完整文章。

透過既有 collectResearchNews export，明示 sources:[DEFAULT_SOURCES[0]]、supplemental:null、stockIds:[]；未執行 prepare CLI。保留原 8 秒／2MiB／manual redirect，第二 helper retry 僅在本機記錄並擋下。native 委派次數不冒稱 DNS/TCP 封包統計。

FinMind／supplemental／paid provider／credentials 讀取／Podcast model／VM／Git／install／tests／source 修改皆 0。完整 raw/manifest（若存在且符合 cap）、transport 原件、argv/stdout/stderr/exit、四 pins 與 root before/after 分開保留。

# 本輪MCP查核界線

Pi主責真查：index_status、search_graph（找到renderNotification／selectPriorTranscriptPath）、trace_path both depth2、check_index_coverage。project=`podcast-runtime-review`，root=`/home/chenkuichen/app/jcv-podcast/podcast/tools`，generation=`2026-10-07T14:05:35Z`，fast排除188檔，未refresh。

- build-cowork-brief／author／delivery：metadata_changed，讀current source。
- lib/production-notify.mjs／script-vs-delivery.py：metadata_match，仍抽讀現行內容。
- lib/wednesday-market-projection.mjs：not_tracked，直接讀source。
- 索引路徑以tools為root；誤查production-notify.mjs或select-prior-transcript.py的missing不是現行能力不存在。actual分別lib/production-notify.mjs／select-prior-transcript.mjs。
- both trace列出builder／checker附近caller，generic `resolve`還指到price-evidence module，不作真callee證據；current函式預設resolvePriorActualTranscript，只有此source補證可用。

此為Scout＋targeted current-source verify，不是全repo Auditor；不能由無gap、無node、或完整的這一頁推得沒有其他入口。各子方R1真MCP／R2–R4治理碼審的使用與限制以其原件為準。雲端未取歷史、188排除檔以及不在33來源內的程序沒有「全面驗收」聲明。

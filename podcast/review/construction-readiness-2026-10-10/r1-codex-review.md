結論：建議 D0 有條件放行隔離開發，尚不能簽「完整理解」或正式切換。本輪只讀；完整讀 CHARTER，共用 check PASS rev5，SPEC SHA 相符。

真 MCP 經既有 stdio 取得：`podcast-runtime-review`，generation `2026-10-07T14:05:35Z`；fast 排除188檔及 fixtures/vendor，coverage 全頁取完。brief／author／delivery 等 metadata_changed，週三 resolver not_tracked，已讀 current source 補證；非全 repo audit。

查到 producer→brief→author→串行互審→錄前 gate→Notion讀回；tick 平行卡片／delivery但共鎖；builder觸發 voice，卡片讀方法 snapshots。D0尚欠完整入口／測試表、外部接線、自然時序及歷史對帳。

- S01 [podcast/INDEX.md:31](/home/chenkuichen/app/jcv-podcast/podcast/INDEX.md:31) 仍稱內容不上VM；[cowork-workflow.md:92](/home/chenkuichen/app/jcv-podcast/podcast/cowork-workflow.md:92) 固定Mac路徑；現行 [workspace-roots:20](/home/chenkuichen/app/jcv-podcast/podcast/tools/lib/workspace-roots.mjs:20) 要顯式設定。R01須補 redirect 工單；保留歷史與 hard gate。
- S02 [episode-workflow:69](/home/chenkuichen/app/jcv-podcast/podcast/episode-workflow.md:69) 說當日市場 opt-in；[週三 resolver:18](/home/chenkuichen/app/jcv-podcast/podcast/tools/lib/wednesday-market-projection.mjs:18) 強制未錄EP≥62適用，brief／gate消費。R01修入口、R04守R059。
- S03 [selector:251](/home/chenkuichen/app/jcv-podcast/podcast/tools/lib/transcript-authority.mjs:251) 只驗 selectedBy 非空，未證明非產出方；[voice回看:217](/home/chenkuichen/app/jcv-podcast/podcast/tools/script-vs-delivery.py:217) 仍按檔名，可能與選定來源不同。R03須驗 lineage 及 consumer guard。
- S04 [author:62](/home/chenkuichen/app/jcv-podcast/podcast/tools/run-podcast-author-job.mjs:62)、[author:443](/home/chenkuichen/app/jcv-podcast/podcast/tools/run-podcast-author-job.mjs:443) 限播出日兩窗；[tick:83](/home/chenkuichen/app/jcv-podcast/podcast/tools/run-podcast-production-tick.mjs:83) 持共同鎖。R04補提前研究、R05拆資源；平行不證明 repair 不被拖。
- S05 [notify:291](/home/chenkuichen/app/jcv-podcast/podcast/tools/lib/production-notify.mjs:291) 將 preflight 預設圖卡，[notify:445](/home/chenkuichen/app/jcv-podcast/podcast/tools/lib/production-notify.mjs:445) 留跨程序 lost-update；送出亦非ACK。R01／R06補分類與承接。
- S06 [臨時runner:10](/home/chenkuichen/app/jcv-podcast/podcast/tools/run-temporary-vm-lane.mjs:10) 的lane表無錄後鏈，[runner:51](/home/chenkuichen/app/jcv-podcast/podcast/tools/run-temporary-vm-lane.mjs:51) 異日EXPIRED。R03補鏈，R07審現存 `formal-vm-runtime@624412f`；候選非部署。

歷史先查索引／metadata。direct_user：[2026-05-06(Wed)，原件26行](/home/chenkuichen/.codex/archived_sessions/rollout-2026-05-06T14-51-08-019dfc0d-fbb5-7363-91fe-8dd49cfe33bb.jsonl:26) 抱怨「看來podcast的沒留」；[另一原件，byte 1965290069](/home/chenkuichen/.codex/sessions/2026/09/12/rollout-2026-09-12T18-14-01-01a05b64-7143-7a93-bf30-7fcd130acdb4_01a0951c-19d3-7a33-afa4-da4d53975367.jsonl) 於2026-10-01(Thu) 00:05:28 CST要求展示生成用的程式、規範與口吻，已核為Podcast流程頁。1.97GB檔只抽頭8／尾16MiB；delegated_brief／assistant_summary非本人原話，近期抱怨未查全。記憶僅導航。

批次是提名，尚無承接ACK。每批read限上述來源、SPEC及輸入receipt；工具前綴 `podcast/tools/`。Claude複審，測試由另一run寫及驗：

1. B1/R01、R06：Codex寫 `podcast/INDEX.md`、`podcast/episode-workflow.md`、`lib/production-notify.mjs`；Pi寫擬新增 `lib/production-notify.test.mjs`，驗過期、分類、ACK。
2. B2/R03：Pi寫擬新增 `run-podcast-postrecord-job.mjs`、`lib/postrecord-consumer-guard.mjs`；Codex寫對應 `.test.mjs`，驗自選、半commit、metadata消失。consumer接線名單待D0補，不稱完整R03。
3. B3/R04、R05首批：Codex寫 `run-podcast-author-job.mjs`、`run-podcast-production-tick.mjs`、`lib/production-lock.mjs`；Pi寫三者現有 `.test.mjs`，驗T−1、慢卡、雙writer。Friday revision另列D0缺口。
4. B4/R07、R08：待具名release owner；只寫擬新增 `deploy/podcast-release-manifest.json`、本readiness目錄 `release-readback.json`；另一操作者驗恢復與自然排程。

每批pin worktree commit／dirty hashes、release、input receipt，凍結allowlist及run-id；writer不能自驗。cursor存commit階段、SHA、餘步／額度；人工介入記actor、原因、時間。漂移、foreign lock、身份／費用UNKNOWN停相依工序；值班5／15分鐘重試，30分鐘無ACK升級。Pi＋Codex不得稱獨立模型。回滾先停派工、確認child全停，再回已驗release；保留原件、journal、pending與發布事實。

工作桌可沿既有Artifact投影receipts，不必新造web app；signed SPEC不取代需求盤點，role不等於具名派工。start packet須含同SHA提案、缺口表、manifest、紅綠負例、cursor、回滾與ACK。外部未驗仍可做隔離fixtures／parser／恢復測試；正式切換另授權，登入、成本、單writer、外部讀回缺一即停。R08仍需四次週三／五、各一次週四／六自然證據。本輪未跑測試。


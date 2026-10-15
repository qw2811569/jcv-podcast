# 第二輪：三方交換反證，審最終規格而非各自提案

本人最新要求是三方互審、修到完整解法。上一輪只有獨立審查＋Pi整合，未達要求。這輪只讀，不修改檔案、不部署、不再派模型、不跑製作job、不讀憑證。輸出stdout，繁體中文約1200–1800字；不要漫遊整季內容。

## 同版subject
`/home/chenkuichen/app/jcv-podcast/podcast/review/production-reliability-2026-10-09/r2/spec-input.md`
SHA256=c5a388c1e47c83dcc2e786561d3ae4faf1c7452663b41d769b37f2f3d6b9a223。先實算SHA，審這份凍結副本，不讀會變的SPEC替代。

## 必讀與互讀
同目錄上一層 `claude-review.md`、`codex-review.md`、`REVIEW.md`。Claude明確回應Codex最強反證，Codex明確回應Claude最強反證，兩方也回應下方Pi問題。說明哪些自己第一輪主張撤回／維持及證據，不得只說「同意」。

## Pi對整合版的自我反證（請查缺漏）
1. 圖中authority→Notion→下集brief仍是線性，卻正文允許Notion待審不擋研究；狀態机也把兩線合併，需拆。
2. builder固定寫root canonical transcript，authority候選只認ep一層；新版本輸出／NOOP identity／矯正digest／已選定保護未具體設計。不應靠新增名字或子目錄就假設consumer可吃。
3. T−1 author現有日期／brief／method snapshots契約需改；只有說preparation phase不夠，哪份原件凍結、air-date mandatory市場未ready如何避免失敗／假資料？週五開獎依賴與事件pair revision也要具體。
4. R07在R04/R05之前，卻R08要完整無聊天錄前；需劃清首波cutover能承諾什麼、完整完成需要哪些工單。
5. subscription-only精準拒絕規則＋每端原生登入＋unknown extra usage fail-closed必须具體，不能既允許未知又承諾零額外費；但目前review session不能假稱已機械防護。
6. 工程owner／deadline只有role沒有真正ack與outbox；既定持倉回覆目前靠聊天，如何在不新增一堆審批下避免營運只能靠開發聊天？
7. scheduler空白時刻／retry interval／budget被當待本人批准能讓最終設計被接受嗎？區分配置參數和未決架構；不要把實作缺口歸類成external prerequisite混過去。
8. 本人不能開local links，最終交付需可讀內容渠道（對話內摘要，Notion只既有程式及明確scope），不能只README。

## MCP必做、證據範圍
使用codebase-memory-mcp：index_status／search_graph，對最關鍵疑點trace both與coverage。若native MCP未列工具，可使用已安裝 `/home/chenkuichen/.local/bin/codebase-memory-mcp cli --quiet <tool> ...`，仍是真同服務查詢；不可冒稱用過。
父方Verify：project podcast-runtime-review，root /home/chenkuichen/app/jcv-podcast/podcast/tools，generation2026-10-07T14:05:35Z，fast。runAuthorJob373–1071、runDeliveryJob347–941 metadata_changed；build-cowork-brief也changed，必讀当版source。selectTranscript247–295、renderNotification287–309 metadata_match，已source核对。188檔排除。只需針對疑點source fallback，不刷新index、不做全repo缺功能斷言。

## 有界source
可讀本repo tools/lib/transcript-authority.mjs、transcript-tiers.mjs、build-transcript.mjs、build-cowork-brief.mjs、run-podcast-author-job.mjs、promote-friday-events.mjs、production-notify.mjs、production-lock.mjs；cowork-workflow.md相關章節與episode-workflow.md；formal-vm-runtime分支只讀show，不切branch。只需能定義清楚規格，不實作。

## 輸出格式
- SUBJECT_SHA256=<實算>
- VERDICT=ACCEPT或REVISE（design-only，不是deployment驗收）
- P0/P1重大未解項：每項ID、SPEC章節、具體缺陷、最小可實作文字修法與負例驗收。
- Concede／Refute：對方及Pi各至少一點，理由與source。
- 已解決/未解決：自己上一輪主張的狀態。
- MCP使用證據：project、generation、tool與source fallback。

不要自評10分、不用「完美」保證；沒有真正問題可ACCEPT但要說明最強反證為何已處理。帳號設定、部署授權、錄音deadline可以外部前提待驗；不可把不清楚的state、producer、rollback列待驗就接受。兩輪仍有問題就給可直接寫入的替代段落，主責會修後再送同版複審。

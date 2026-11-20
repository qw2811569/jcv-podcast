# P3 GitHub 舊 PR／issue 整理（2026-11-21，JP-64）

核對基準：`origin/release/p3-drive-flow-v3` @ `c9c9e52b`。每項都讀了程式與測試，並在本機重跑相關測試；不是只看 commit 標題。本票沒改程式、沒關 PR、沒動 #143。

## 結果

- 關掉 4 個 issue：#112、#104、#96、#11。
- 留言待本人決定 4 項：issue #97、#116；PR #117、#70。
- 還要做的：0 項。剩下沒做的都建議標「不做」，理由在下表。
- #143 已於 2026-11-17 合併（不是 open），本票沒碰。

## 逐項

| 編號 | 白話標題 | 結論 | 證據 |
|---|---|---|---|
| issue #112 | 週三集晚翻 published 會讓週五 feed 整窗停掉 | 已關 | [#137](https://github.com/qw2811569/jcv-podcast/pull/137)（[`bdfa22bb`](https://github.com/qw2811569/jcv-podcast/commit/bdfa22bb90dc9b9334b90f4d2aab19f752a6cb9c)）；`podcast/tools/lib/drive-session/formal-reader.py` 的 `compatible_friday_registry_publish`；測試 `formal-reader.test.py::test_shared_registry_binding_contract`（共用 27 個正反例）。重跑 13/13、`card-registry-source.test.mjs` 全檔 30/30。[關閉留言](https://github.com/qw2811569/jcv-podcast/issues/112#issuecomment-7048248867) |
| issue #104 | 字型授權收據對應＋EP50／52 舊圖卡外連字型反例 | 已關 | 第 1 項 [#142](https://github.com/qw2811569/jcv-podcast/pull/142)（[`a726ba60`](https://github.com/qw2811569/jcv-podcast/commit/a726ba60a0003ec64d88c556c144446445c28d2e)），授權檔與版權原文 SHA 讀回吻合；第 2 項 [#108](https://github.com/qw2811569/jcv-podcast/pull/108)（[`6e87a697`](https://github.com/qw2811569/jcv-podcast/commit/6e87a697c295bfa398c4805880afb771491c781e)），參數化測試展開成「EP50 原始歷史 HTML：封鎖外連後必因 remoteResources 不符而拒絕」與「EP52 原始歷史 HTML：封鎖外連後必因 remoteResources 不符而拒絕」兩項。`card-qa-font-fixture.test.mjs` 重跑 3/3。[關閉留言](https://github.com/qw2811569/jcv-podcast/issues/104#issuecomment-7048254868) |
| issue #96 | 週榜：已定案的失敗不重抓、截止時間共用、Top10 說明 | 已關 | [#141](https://github.com/qw2811569/jcv-podcast/pull/141)（[`0c2342d7`](https://github.com/qw2811569/jcv-podcast/commit/0c2342d7621bc91a9678a213c6bab4f834c040b5)）；`weekly-market-materials.py`、`blocked-data-mirror.py` 的 `collection_cutoff`；README v1.1.1。測試 `dev-channel-weekly.test.py` 28/28（如 `test_past_final_sidecars_skip_automatic_fetch`）、`dev-channel-tools.test.py` 77/77。[關閉留言](https://github.com/qw2811569/jcv-podcast/issues/96#issuecomment-7048256281) |
| issue #11 | 舊集換尺後 check-all 永久紅 | 已關 | [#101](https://github.com/qw2811569/jcv-podcast/pull/101)（[`308b37bb`](https://github.com/qw2811569/jcv-podcast/commit/308b37bb)、[`fbd2d008`](https://github.com/qw2811569/jcv-podcast/commit/fbd2d008)）；`podcast/tools/lib/historical-verdict-rulers.mjs`；測試 `historical-verdict-rulers.test.mjs` 12/12。原重現指令 `compute-verdicts ep42 --verify` 輸出第一行 `PASS --verify: HISTORICAL_FROZEN_INTEGRITY_PASS ruler=EP42-frozen-2026-08-01 files=8 stored=5/7=71.4% current_ruler=FAIL non_gating`，check-all ep42 的「開獎判定核驗」為 ✅。[關閉留言](https://github.com/qw2811569/jcv-podcast/issues/11#issuecomment-7048257634) |
| issue #97 | IG 發布確認檔的集號綁定漏擋 | 留言待本人；建議不做 | [#144](https://github.com/qw2811569/jcv-podcast/pull/144)（[`5867e8c7`](https://github.com/qw2811569/jcv-podcast/commit/5867e8c7bfda8cdf7405630ab5cc1be7bfb08c84)）修掉別集宣告、引號錯位、子目錄、怪目錄名。**未做**：UTF-16 檔與「壞 JSON 內 `\u` 轉義貼文碼」實測只記缺口、不擋；「search-marker 收緊」寫得太含糊，對不到具體程式。確認檔都是自家工具寫的 UTF-8，幾乎不會遇到。[留言](https://github.com/qw2811569/jcv-podcast/issues/97#issuecomment-7048266370) |
| issue #116 | 舊集（EP39–69）圖卡庫存缺件 | 留言待本人；建議不做 | 11/06 已比對：0 組確定欠、14 組無法證明。`inspectCardSets` 沒套 `since_episode` 的誤報 bug 還在，但正式排程只看 EP55 以後，不受影響。舊卡不補做。[留言](https://github.com/qw2811569/jcv-podcast/issues/116#issuecomment-7048267254) |
| PR #117 | 錄後逐字稿改由 app 校對＋relay | 留言待本人；建議關閉 | 本人 11/19 改走「未校對直接寫頁尾」，已由 [#157](https://github.com/qw2811569/jcv-podcast/pull/157)（[`d561f472`](https://github.com/qw2811569/jcv-podcast/commit/d561f472fe049b7b918fdd888c7bd19e2088a7dc)）合進 release。[留言](https://github.com/qw2811569/jcv-podcast/pull/117#issuecomment-7048268111) |
| PR #70 | 策略連續性稽核與 EP60 history 恢復方案（只有文件） | 留言待本人；建議關閉 | [#101](https://github.com/qw2811569/jcv-podcast/pull/101) 的 R18 已整份審過並吸收可用結論，還指出本 PR 的 benchmark 寫錯；EP60 原始資料仍缺 54/72，無法恢復。剩「A3/A2 策略結算」要另開實作票，建議不做。[留言](https://github.com/qw2811569/jcv-podcast/pull/70#issuecomment-7048269021) |
| PR #143 | release 合回預設分支 | 不動（已於 11/17 合併） | [#143](https://github.com/qw2811569/jcv-podcast/pull/143)：MERGED 2026-11-17T12:13:26Z |

## 本人要不要動手

只有一件可做可不做：在 GitHub 上把 #97、#116 這兩個 issue，和 #117、#70 這兩個 PR 關掉（四項都建議關）。不關也不影響任何流程。

## 重跑方式

- 測試檔名有點，Python 要直接執行：`python3 podcast/tools/formal-reader.test.py`，不能用 `python3 -m unittest`。
- worktree 沒有 `node_modules`；本票暫時用捷徑指向主工作樹的，用完已刪（`.gitignore` 的 `node_modules/` 不會忽略捷徑，小心別 commit 到）。瀏覽器測試要加 `PLAYWRIGHT_BROWSERS_PATH=/home/chenkuichen/.cache/ms-playwright`。
- #97 的實測腳本放在本票 `.tmp/triage/probe97/probe.mjs`（不 commit）。

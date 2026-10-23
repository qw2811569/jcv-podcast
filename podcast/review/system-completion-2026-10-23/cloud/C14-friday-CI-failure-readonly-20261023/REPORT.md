# Friday native CI：凍結 H 唯讀失敗診斷

真 Friday job `120471084014` 的 Node24.13.1 結果為 **788 tests，733 pass，55 fail，0 skipped/cancelled/todo，exit1**。其中54個 failure blocks 在三個 synthetic fixture setup 的真 builder postclose validation 就停下；另外1個是 isolated preview fixture 的新增 import dependency 缺失。這兩種前置失敗都有 native log 與凍結 H source 直接證據；本報告沒有把未走到的產品行為宣告正確，也沒有把55個失敗當成55個獨立產品缺陷。

來源限定 `H=f121923dbff2d12d067d3d3b47c8538159008307`，以 `git show H:path` 讀 immutable blobs。沒有讀取未接受 working author 作為 source。原 run `39970356054`、attempt1，runner150／`jcv-ci-1-p3`，14:47:07–14:50:05 UTC。原 `job.log` 已核為231866B、SHA256 `91aee4ca9dfa652d6ff6ec81d1ea4b068472da0fa9059a28458a2b894bcf4a8a`；原件保留原目錄，沒有另複製整份。

## 計數與第一個根失敗

Native log `:1143–1150` 是唯一 outer Node summary；`:1142` 的 inner regressions「5／0」沒有再加成793或重複 coverage。spec reporter 在初次結果及 failing-tests 詳細區都重印失敗，所以不能把111個 `✖` markers 當111 fails。55個 `test at` blocks 逐筆分類在 `diagnosis.json`。

第一個 visible failure 是 `job.log:362`（14:48:25.601 UTC），測試 `friday-card-scope.test.mjs:102`「real sealed research dispatches a companion…」。詳細 exception `:1154–1168`：

`sealedFutureResearch(:80) → buildCoworkBrief(:2180) → resolveEditorialIntake(:936–938) → checkEditorialIntake(postclose) → COWORK_BRIEF_BLOCKED`。

它在建 research brief 時已停止，還沒到該 test `:103` 之後的真正 scope dispatch、guard/owner 等目標 assertions。這是跑到真 consumer 的 source contract rejection，與 npm/dependency 安裝、runner capacity 問題不同；該 job 的 npm ci、browser install 均成功。

54個同類 failures 的真 stack 分布：

| Setup seam | Failures | H 中直接 source pointer |
| --- | ---: | --- |
| `sealedFutureResearch` | 21 | `podcast/tools/friday-card-scope.test.mjs:59–80` |
| `prepareFutureFridayCardFixture` | 32 | `podcast/tools/testlib/friday-future-authority-fixture.mjs:27–71,196–207,247` |
| `prepareGenerationFridayCardFixture` | 1 | `podcast/tools/testlib/friday-generation-authority-fixture.mjs:29–73,209,249` |

## Fixture／正式 producer／休市規則的交界

三個 seams 都源於 `researchFridayFixture` 的普通交易日2026-10-02 fixture。它的本機 synthetic producer `research-card-integration-fixture.mjs:211–242` 手寫 postclose：`as_of=airDate`、`after_as_of=airDate`、`new_sessions=[airDate]`、twse/tpex 當日 rows，recheck只有MOPS；`:278–289` 原始 preclose cutoff 是10/01。這份普通日輸入本身不是10/23休市輸入。

`sealedFutureResearch:66–73` 把 air_date 與部份內容10/02替換成10/23，再重綁SHA；它沒有把 preclose cutoff 改為10/22，也沒有重建零市場差分。future/generation 兩個 fixture 的 `redated()` 將 synthetic 日期整批+21天、保持年度官方 calendar bytes原封不動，重建 scan 後再 repin intake；postclose仍保留 ordinary-session payload。這解釋 native exception 的六項／五項實際錯誤：market pack含air-date／as_of不對、after_as_of不對、第一類 before_as_of不對、新sessions與rows不空、缺精確休市recheck。

H 的正式規則具有一致的 producer/checker 來源：

- `lib/market-closure.mjs:14` 明載10/23全日休市、`last_complete_session=2026-10-22`；`:27–31` 產精確 recheck。此處只依凍結 source 判讀，沒有為此診斷重做外網日曆查證。
- 正式 producer 是 `collect-editorial-intake.mjs:460–535 → lib/editorial-intake.mjs:422 buildPostcloseDelta`；不是不存在的 prepare-editorial-intake CLI。helper `:444–451` 以同一closure決定expected market date及preclose cutoff；`:493–509` 從已完成sessions算newSessions，並加入精確closure recheck。
- 真 checker `check-editorial-intake.mjs:523,544–557,567–579,704–705` 要求 current market pack停在10/22、不含10/23；before/after為10/22、new_sessions/rows為空、包含精確recheck。builder `:933–938` 只把這個真錯誤升為 BLOCK。

因此，**這54筆直接 counterexample 已可定位為 synthetic setup 未符合新增／既有休市契約**；沒有證據要求放寬 production validator。沒有執行正式 collector，也沒有歷史版本語意比較，故不能進一步宣告「整個正式 producer/live完全正確」或「產品沒有其他回歸」。54筆目標行為都尚待合法輸入之後的真執行證據。

另有日曆 seam 必須保留：年度原件 `twse-holiday-schedule-2026.json:22–28` 沒有1151023臨時颱風休市；future/generation fixture以年度parser重建scan，不會自動帶入 `confirmedDualMarketClosure` 的臨時休市。不得為修 fixture 改官方年度 bytes、刪除實際休市規則，或宣告跨兩種日曆的正式來源整合已由這次測試證明。

## 第55筆：isolated preview 的 import closure

`job.log:1821–1848`，`lib/friday-cards-retry.test.mjs:97`：在第一個 `result(10/23,15:29,NOT_DUE,0)` 就收到 `ERR_MODULE_NOT_FOUND`，未到NOT_DUE狀態檢查，更未跑到busy／21:50／22:00等原行為 assertions。

H 的 fixture copylist `:103–105` 只複製 preview、preview-complete、market-closure、retry四檔；真鏈為：

`podcast-biaotai-preview.mjs:12 → lib/market-closure.mjs:1 → lib/closure-witness.mjs:4 → lib/research-mainline-strategy.mjs`。

後者只有node:crypto、node:util imports（`:1–2`）。所以最小缺兩個真 dependency：`closure-witness.mjs`、`research-mainline-strategy.mjs`。closure-witness在凍結 Friday CODE `friday-runtime-resources.mjs:75` 已有；這個失敗是test自有isolated root的copylist不完整，不能稱正式VM／CODE少此檔，也不能只補第一層後宣告closure閉合。

## 未啟動窄工單

狀態 **PROPOSED_ONLY／NOT_DISPATCHED，0 I3**。Owner：Friday test fixture maintainer。僅四個 owned paths：

- `podcast/tools/friday-card-scope.test.mjs`
- `podcast/tools/testlib/friday-future-authority-fixture.mjs`
- `podcast/tools/testlib/friday-generation-authority-fixture.mjs`
- `podcast/tools/lib/friday-cards-retry.test.mjs`

工作只限 synthetic輸入合法化與test自有import closure：先按真producer／checker契約重建休市市場來源、preclose截止／completed sessions、零postclose市場差分與精確recheck，再重綁receipt SHA；保留原目標assertions與普通交易日覆蓋。preview test複製上述兩個真dependency，不stub helper、不改預期exit/status。production／checker／官方calendar／CODE／workflow／package與frozen branch不在修改scope。

Done所需真證據：三個setup都過真brief/postclose check並實際走到原目標assertions；第55筆走完原CLI retry/busy/date assertions。負例仍須由真validator擋下假10/23行情、過舊preclose cutoff、缺closure recheck與receipt內容/SHA漂移。只過setup不算54筆下游完成；不得跳過失敗、削弱assert、fake provider接受或換source policy換綠燈。任何未來已獲接受變更的四required同樹CI／新H仍屬controller另案判定，本提案沒有啟動修補、整合或CI重跑。

## 原件界線

`diagnosis.json` 保存55筆case IDs、計數／native excerpts、分類限制與未啟動工單；`frozen-source-pointers.json` 保存18個immutable source pins與精確行號，讀法為 `git show H:path`。native checkout log `:172–173` 證H，但後面的完整checkout/tree witness step因前一步fail而skipped，沒有假稱此job完整source seal。

未查其他job、未取消／重投原run，tests／network／Cloud／Pi／model／Git mutation／source或fixture修改均0。初次報告打包過量重複source節錄曾暫超cap，已只刪減本ownership目錄的自有重複節錄、改留immutable指標；原native log與source完全未動，最終總量另列manifest。

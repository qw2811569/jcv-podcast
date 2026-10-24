# C14 final closure preflight（唯讀）

accepted subject 固定 `971691f800e2b5c4cb8dc481cc950674c3032e4b`。本包只讀 source／Git metadata，沒有修改 production、pins、selectors、Git refs；沒有執行 CI、測試、production module import、Cloud、Pi、archive 或 VM 操作。這是 root H2 前的清單與閉包核對，不重做既有工程 Pi857。

**先修清單：保留現 manifest 511 rows，補已採的 `event-runtime-scope.mjs`、`podcast-source-freeze.mjs`，修目前八筆舊 SHA；C11 真採後另補 decoder。四個已採 direct tests 與兩個 C11 direct tests 需要 required selector。S2 必須等 actual source 再補，不以設計推算 final count。**

## 實測數量與分層

| 層 | 現況 | 必要更新後，尚不含 S2 |
|---|---:|---:|
| VM manifest | 511 rows；503 exact／8 stale | accepted-only 至少 513；若 C11 採用至少 514 |
| Friday fixed resource union | 196（CODE180＋schema10＋font6） | accepted-only 197；若 C11 採用 198 |
| Friday CODE | 180 | 加已採 event helper →181；若 C11 採 decoder →182 |
| Friday19 entrypoints local import closure | 180 files；實檔皆存在 | C11 overlay 181；不是 tests 數或 native 覆蓋數 |
| all-manifest JS roots／local import closure | 380 roots；人工排除兩個 generated-code regex 偽路徑後 382 files | accepted 缺兩個 manifest members；C11 再加一個 |
| required package selectors | test:ci 82／Friday47／Bug45 17 | 建議已採四 tests 加 test:ci →86；若 C11 兩 tests 再加 →88 |
| isolated runtime core＋fixed extras | 66 unique | 由明示 core／extras 去重，沒有自動尋找新 tests |
| SOURCE／bootstrap | 原 SOURCE28、native production6＋兩 metadata＝36 全 exact | 不變 |

完整 path/SHA/edge/count 在 `manifest-readback.json`、`friday-import-closure.json`、`all-manifest-import-closure.json`、`selectors.json`、`protected-source28-native36.json`。上述計算只用 source 與既有 closure test 相同的 literal local import grammar；computed CLI／產生程式字串仍逐點閱讀，不把 regex 命中直接當 loader 證據。

## Root 必改位置

1. `podcast/tools/lib/friday-runtime-resources.mjs:28` 的 `FRIDAY_RUNTIME_CODE` 加 `tools/lib/event-runtime-scope.mjs`。真 parent 是 `build-cowork-brief.mjs:42`、`prepare-cowork-materials.mjs:10`，另有 `lib/podcast-author-context.mjs:5`。這支已在 accepted971，並非新產品修正。若 C11 最後採用，再加 `tools/lib/png-rgba-decoder.mjs`。
2. `deploy/vm-runtime-manifest.json:3 files` 保留原511路，新增 `podcast/tools/lib/event-runtime-scope.mjs` 與 `podcast/tools/lib/podcast-source-freeze.mjs`。後者由 `run-podcast-author-job.mjs:40` 真 import；它在 Friday19 閉包之外，所以只看 Friday 清單會漏。C11 採用再新增 decoder。各新增模組的既有 children 均已在原 manifest，沒有缺少 source 檔。
3. `package.json:scripts.test:ci` 保留現82個 direct paths，加入下表四個已採 test。C11 採後再加其兩個 direct tests。可使用既有其他 required job 分配實際負載，但不能移除原 selectors、依 `test:node` glob 冒充 required 覆蓋、或改 fast workflow body。
4. 所有 final source 與 selectors/list bytes 定案後，重算全部 retained/new runtime rows。除了八筆目前 stale，`friday-runtime-resources.mjs` 與 `package.json` 本身都已有 pin，改後必須再 pin；C11 checker 也已有 pin。故不含 S2，accepted-only 最少十筆現存 row 更新，採 C11 最少十一筆，再加二／三個新 rows。這是這個 subject 的計數，不是永久常數。

| source 層 | required jobs 現漏的 direct test |
|---|---|
| accepted C04 | `podcast/tools/event-runtime-scope.test.mjs` |
| accepted C04 | `podcast/tools/lib/event-runtime-context.test.mjs` |
| accepted C08 | `podcast/tools/lib/podcast-source-freeze.test.mjs` |
| accepted C08 | `podcast/tools/lib/podcast-web-session.test.mjs` |
| UNACCEPTED C11 | `podcast/tools/check-card-source-alignment.test.mjs` |
| UNACCEPTED C11 | `podcast/tools/lib/png-rgba-decoder.test.mjs` |

目前八筆 stale：`build-cowork-brief.mjs`、`check-cowork-brief.mjs`、`lib/closure-witness.mjs`、`lib/market-closure.mjs`、`lib/podcast-author-context.mjs`、`post-close-trigger.sh`、`prepare-cowork-materials.mjs`、`run-podcast-author-job.mjs`（均在 `podcast/tools/`）。完整 declared／actual SHA 已存，這裡不重抄 hash。

## C11 copy／pack 真路徑

本輪只讀原 R3 四 source pins，全部仍等封件；R3 原 REJECT／R4 待修的 test hunk 不被本包提升為採用。checker 在 candidate `check-card-source-alignment.mjs:44` 真 import decoder；decoder 只 import Node crypto/fs/zlib。沒有新 npm 套件或 compiler closure。

candidate checker test 在 `:116` recursive `cpSync(import.meta.dirname, toolsDir)`，兩個 shared Friday future/generation fixtures 同樣 recursive copy 整個 `SOURCE/tools`；正常完整候選有新 module 時，會一併帶入。`friday-carousel-review-once.test.mjs:29` 用該真 fixture，再在 `:56` 呼叫真正 checker。其他含 checker 字樣的 `ep-deliverables.release-preflight.test.mjs`／`ep-deliverables.check-all.test.mjs` 是明示 stub checker，不需要為文字命中補 decoder。這次沒有改 fixture 或跑測試；未來 sparse 必須實際包含新檔，不能以目錄存在代替 copy 閉合。

真正 sealed runtime pack 的固定集合來自同一 `fridayRuntimeResourceNames()`：`friday-mechanical-release.mjs:104 codePins`、`:116 collectFridayCarouselResources`、`friday-signed-draft.mjs:43 resources`、`friday-prereview-qa.mjs:111 names`。漏加 inventory，即使根 source 或 fixture 有 decoder，也不等於 pack/list 已攜帶。既有 Friday required suite已明列 `lib/friday-runtime-import-closure.test.mjs`，其 literal closure／native resolver／manifest raw pins 會核這些路徑；本包沒有執行它。

C08 `podcast-web-session.mjs:1–32` 明示 default-disabled、沒有 tick/inbox/author import，現 code search 只見兩個 test callers。它應留在全 Git source artifact 並加入 direct CI test；不能單因 source accepted 就把它增列部署 runtime。`podcast-source-freeze.mjs` 則有真 author caller，必須補 VM pin。

## S2 尚待 actual source

以 forward971 已封設計為準：41 existing production paths、預定新 `lib/calendar-source-binding.mjs`，另 fixture 與五個新 tests；43-focused 設計檔有38個現存、五個未建。當前19個未進 required selectors；其中四個就是上表已採 tests，先補後剩15個設計相關缺項，精確名稱在 `finalization-plan.json`。這不是說這15個已有 source 或都必須塞同一 fast job。

新 binding、`closure-witness.mjs`／`research-mainline-strategy.mjs`／既有 `research-mainline-lineage.mjs` forward reader，以及實際變更的 producer／writer／consumer，須在真 source 回收接受後重追 literal、computed CLI、copy 與資源邊，再逐路增列／rehash。當前沒有 final S2 pin／selector count，不能現在 pin placeholder、future hash 或 borrowed e498/971 bytes。現 S2 41 paths 中未在 VM manifest 的另外一支是上述 default-disabled web helper，不能憑 scope 存在就當部署入口。

## H2 與 final freeze 做法

SOURCE SHA 仍為 `6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae`；28個 original rows、六 native rows、NATIVE-SOURCE 內 metadata／rows digest 全 exact；完整 bootstrap＝36。Permit/Capture/StepResult、native_trust/test_native_trust、歷史API不需要本次變更。M1 normalized fast body SHA 仍為 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`。

四 required jobs 是 fast／friday-cards／bug45／friday-operator，四者 source timeout 45min；runner service source `RuntimeMaxSec=50min`。這裡只讀 source，不代表已讀 live loaded VM budget。writer skill 真命令仍在 required friday-cards job：`python3 podcast/tools/build-desktop-writer-skill.test.py`，沒有失敗旁路。root 最後只在同一 final source 做一次完整 H2，保所有原 assertions／原 skip 規則與 checkout/source-tree witness；不得拿分散舊綠代完整結果。

最後 accepted deltas＋inventory＋selectors＋所有 runtime SHA 完成並 commit/push，才固定新 full head/tree／新 output／Git-reader locator，做一次全 Git export/archive 與一次 streaming readback。全 Git artifact 會帶入已 committed 的新 decoder／tests；不是只封 VM runtime rows。

舊 `pin-final-accepted-source.py:9–39,44–79` 硬編歷史 WT、六SHA、舊互審、507 rows及四允許變更，**不可執行**。舊 `export-frozen-source.py:12–14` 也硬編歷史 OUT/WT；只沿用其逐 blob SHA1/SHA256、type/mode、一次 archive 與 streaming readback 算法，root 需先明示接到真正 final repo/ref／新輸出，不能直接用舊實體樹。原 streaming reader不extract，不增加一份工作樹副本。

目前971 Git metadata：tree `eff46495e5c1165d09f43e8cfd3935231b065d36`、12,113 tracked blobs、907,353,228 uncompressed bytes、最大16,851,596 bytes，仍在原 exporter 20,000 rows／1GiB total／64MiB single blob界內。這不是 final S2/C11/freeze rows，最後必重算，不能覆用這個 count。

## 證據界線

`input-pins.json` 所列27個關鍵 accepted physical files 均逐 blob 等971；manifest全511路 actual SHA 已讀回。graph project `jcv-podcast-temp-review` generation `2026-10-07T03:37:38Z`；coverage確認 tools excluded、workflow/manifest/native metadata missing/not_tracked，故本次完全以精確 source/read/rg補足，不 reindex、不把 graph 缺索引當產品缺檔。

`all-manifest-import-closure.json` 保留兩個 regex 偽路徑原件：來自 `replay-author-prepare.mjs:157` 寫出的 continuation 字串，實際相對於 generated `root/continue.mjs`，兩 target 早已 pinned；人工解明沒有漏 module。沒有拿 regex 偽路徑開 source 票。

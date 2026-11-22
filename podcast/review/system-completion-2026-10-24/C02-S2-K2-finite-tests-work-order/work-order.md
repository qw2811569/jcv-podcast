# K2-TEST 有限測試交付工單（DRAFT／NOT DISPATCHED）

唯一基準：C02-S2-K2-R2-pi-review/report.md、harness.mjs、results.json 的原16案，及 C02-S2-K2-R3-normal-root-dispatch/controller/source-completeness-gate.json。只補既定 finite 缺交，不重設計、不展 full S2／雙OS 43rows。原05a所有負件與author Node22/41PASS原件保持。

Owner=後續真 Codex Cloud test author；同一既有 WT `/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024`、branch `p3/calendar-normal-k2-20261024`；你不獨占codebase，不回退他人。此文件作者未執行產品、Cloud/Pi/CI或新WT，未改source/ref。

## 前置／精確範圍

Root先收K2-R4 helper-only SC01/SC02工程交付及最終source/API/error-code seal；不是把未採候選宣稱accepted。原R3 tree15bb826cd85e3125a3cac8f3b830e5ac4ed2956b只是比較基準。`pins.json`是目前四test實檔和sealed references的觀測，不是未來R4新pins。dispatch前重新exact readback R4 helper、固定prepare/closure、P/Q、五official inputs、原94protected；任何unexpected drift停，不自行改工單映射或湊綠。SC01只補新data.authority_ref完整triple；SC02 draft slots ROOT_INVALID/ANNUAL_INVALID/POLICY_INVALID/JSON_INVALID，typed與effect error原identity保留，需真final source確認。helper仍UNACCEPTED時可在Root明示test-only release後測候選，但不稱已source接受。

唯一可改四既有檔：
- podcast/tools/lib/calendar-source-binding.test.mjs
- podcast/tools/calendar-source-binding.integration.test.mjs
- podcast/tools/calendar-source-binding-fence.integration.test.mjs
- podcast/tools/testlib/calendar-source-binding-fixture.mjs

helper、prepare-calendar、closure-witness、legacy兩test、P/Q、官方raw、canonical registry/policy、其他prod/test均readonly。不得新增test/prod path、測試框架、generic mutation平台；原16 harness可機械移植為四檔內 table-driven cases/fixture utilities。正常factory仍只複製原5official bytes＋receipt/audit/profile/PQ進own temp，無WT/node_modules大拷貝、無hardlink改原件、無network/model/通知。後續author evidence只用Root release具名新目錄，不能覆原05a/R1–R4原件；本draft不建立delivery prefix。

## 原測試與補強規則

原unit測試名：`C02-S2-K2-normal source creates and freshly reads an immutable binding`；`C02-S2-K2 caller triple and deleted PIN fail critically`；`C02-S2-K2 Pi P0 succeeds and N1-N7 semantic mutations all reject critically`；`C02-S2-K2-R3 exposes frozen verified data and permits identity-stable registry progress`；`C02-S2-K2-R3 generic Friday range succeeds and strict date/path/rebind cases reject`。
原integration：`C02-S2-K2 explicit CLI check/write stays source-only`。
原fence四名：`C02-S2-K2 drift and one-microsecond cutoff are fenced`；`C02-S2-K2 private handle rejects clone/spread and deep-freezes public data`；`C02-S2-K2 valid private leaf is synchronous, fresh, and BUSY-safe`；`C02-S2-K2 foreign drift after read prevents refresh and leaf effect`。
保全部原assert本義，僅補不足的fixture/mutation與精確assert：N5目前只改B必補request/B/intent同步；N4補完整published物件；原N6 B-only仍另保LINKAGE case，隔離TIME案不能混算；A原點是duplicate TWSE＋TPEx text漂移，保原16不偷換；另A-raw-drift-companion滿足最新raw漂移要求；E必建立真nonnull previous full triple。舊test名字不能當證據；新增finiteID掛真subtest與實際mutation receipt，不刪測試/改expected接受錯誤。

## 有限執行與guard隔離

`case-census.json`固定89 IDs（含原16）；multi-entry rows逐entry回報，不把多surface觀測數冒unique native assertions。全部在既有五檔suite同一次執行內完成，不另在sealed harness原路跑。semantic negative先用正常producer取得合法baseline，再按原harness seal順序同步所有link SHA/bytes，保持該測試之外不變；drift negative刻意保原pin。先assert mutation確已寫入且其他prerequisites合法，再呼叫public API，斷言CalendarSourceBindingError instance、exact code、critical===true與callback預期；不能accept任何throw或OR多個codes。setup exception另列SETUP_ERROR並fail，不能當expected guard。

Chronology用original clock/owned輸出為起點，明示fixture clock且offset-aware最多6位小數；不用全域mock Date、不能改official出版/取回真時間。TIME-*所有request/B/import/adoption/G/intent/PIN links一致後才呼叫，使TIME_ORDER_INVALID可達；同instant不同offset要真成功，cutoff早bound1µs要真命中TIME_ORDER，而原N6只證LINKAGE。對malformed annual刻意重封links，assert到R4 ANNUAL_INVALID parser槽；若admission或更早guard遮蔽，保原件列exact gap，不改helper或放寬預期。

每次fresh測五refs全部：10個REF cases各跑read/refresh/leaf/sameintentcheck，缺TPEx不能被duplicate TWSE掩蓋。P/Q每次真重讀父P3→P2→BASE及兩Q；只驗新payload投影ref的full triple，clone原P/Q內wire不補欄位；authority bytes由當次raw計；不改legacy P/Qwire、不新簽owner金融authority。registry只改status／sameintent active的合法成功保，identity錯誤拒。partial6個單殘留＋PIN語義／缺PIN，check零寫，無optional null降級。effect sentinel含EEXIST必原object返回，不當BUSY、不聲稱撤銷任意effect。

## 必交原件／truth refs

每finiteID收：file+exact subtest名、factory inputs refs、mutation前後actual refs、reseal DAG refs、invoked entry及caller參數、期望guard、actual error name/code/critical/cause分類／object identity結果、callback delta、setup_error:null或真錯、start/end UTC與hrtime elapsed_ns、process.execPath/version/pid/argv/cwd、clock mode/輸入/producer bound_at。來源內容只留SHA/bytes/path，不複製官方PDF/raw大件。
P0及RANGE正常案例直接在producer回來時讀實檔：normal-import、profile-adoption、registry-snapshot、year-view、binding、intent、PIN七件，保存actual JSON/bytes/SHA/相互refs，及request/五inputs/receipts/audit/profile/PQ refs；不是按prose重建、不是手寫accepted issuance。API-data保存真read/refresh/leaf.data與recursive freeze結果，非只keys。normal source_only僅證source/binding/API，不冒金融STOCK、V、fullK/S2或native。
每case API前後記canonical leaf集合/bytes/SHA/inode；允許owned source-lock acquire/own cleanup及test diagnostics單列，不能把canonical改叫diagnostic。負例canonical delta0，legacy first check IMPORT_REQUIRED也須全owned output零寫。sameintent READY要七artifact bytes/inode/bound_at不變。BUSY要foreign lock同inode/SHA，retry新漂移真拒。

## 唯一 focused5 命令／停止規則

沿原R3 runtime.argv的同五檔、同順序、loader與concurrency；只Node executable依實際端點選擇：
```sh
"$NODE_BIN" --import ./podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-concurrency=1 podcast/tools/prepare-research-mainline-calendar.test.mjs podcast/tools/lib/closure-witness.test.mjs podcast/tools/lib/calendar-source-binding.test.mjs podcast/tools/calendar-source-binding.integration.test.mjs podcast/tools/calendar-source-binding-fence.integration.test.mjs
```
作者最後一次該focused5；controller以Node24.13.1同command另一次。兩legacy required tests已在五內，readonly，不再額外跑；本票不跑全Friday、其他suite、原Pi harness第二次。Cloud若只有Node22如實記，不能label Node24；controller真Node24分層。
作者source/tests/inputs seal後捕actual command/start/end/ns/stdout/stderr/exit與case census、正常truth refs、code mapping，controller回收exact4test delta+helperreadonlypins後再同命令一次。失敗保raw與第一guard差異，停止，不自動補source/fixture/重跑；不得install deps/stub loader，用原C04-C05-R4/dependencies.mjs。新缺依賴列exact path，不fullcheckout。
Done=固定IDs全具真mutation/expected guard與setup0、normal/data真refs、五檔真footer綠、scope/protected exact；root另定Pi/採用，不借舊39/41綠抵新缺件。rollback僅不採四test候選hunks，保所有raw，不revert helper/他人。這張不要求fullS2/fullSTOCK/雙OS43row，不以未授大scope作INCOMPLETE藉口。

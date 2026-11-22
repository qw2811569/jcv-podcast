# K2-R2：fresh 語意與私有消費核心窄修草案

**DRAFT，等 Root SEED_RELEASE；現在不實作／commit seed／submit。** 同 WT/branch `p3-calendar-normal-k2-20261024`，不新副本。沿 R1 真 native 未採進度，不從84ee重寫：task `task_e_6adc4abb5d5883238aff58c2e1528f8f`、index tree `ff2314212c87f4554cf91533548caf40976a644e`，HEAD180a40a是metadata seed。整份R1仍UNACCEPTED／0採用，不重設歷史額度。

## 範圍與必讀

僅 `podcast/tools/lib/calendar-source-binding.mjs`＋必要三個既有newtests：`lib/calendar-source-binding.test.mjs`、`calendar-source-binding.integration.test.mjs`、`calendar-source-binding-fence.integration.test.mjs`及 `testlib/calendar-source-binding-fixture.mjs`。其他source／oldtests全readonly。

prepare-calendar整檔21670B/SHA9119d9e3d16f530a2d0a8abb328bbbab28dd9cc604311e44a50bbd6569281ccd；closure-witness整檔13541B/SHA9f4972b7597125865ee191416c2ce1fce1db42d14fff4804f5408c35ea11bf01，均readonly。保已PASS owncatch/lazyimport／舊notify else；runChild/shell/strategy/lineage/annual/PQ不動。你不是唯一工作者，不回退他人或K3。

Review根目錄R=`podcast/review/system-completion-2026-10-24/`。先全文讀 `R/C02-S2-K2-R1-pi-reject-review/{report.md,native-public-final.md,probe.mjs}`，讀results.json八案；原K2 final-manifest＋addendum權威不變（G7/B14/D15/aux）。R1 helper起點18665B/SHAa5466c94fb858a7a4bfabd13622334c5b7085ddf6924c28fd2f31fdd941d619a。

## 有限修正，不只補七個if

1. 首建、fresh、refresh、same-intent共用完整closed validator：G/B/D/request/import/adoption/intent/PIN所有keys/literal/purpose/scope/year/asof/inventory/exception/publication及互相coherence。固定episode paths；caller B、G、intent/PIN linkage皆核完整path/bytes/SHA，不能自行stat補caller bytes。
2. 用原readonly annual parser與原year/coverage檢核；移除年度字串includes。retrieval `{ref,market}`唯一record；extraction `{ref,record_id,method}`精確audit selector、TWSE原PDF/text363B/reuse關係、TPEx raw.data.content UTF8 exact470B／閉市語意。移除audit全文includes。import/adoption/profile契約及所有census/entry/時間依賴逐fresh重驗，不假owner批准，不造G/B循環或required_refs自由陣列。
3. 每次fresh先完整驗parent policy／authority triples，再重跑原lineage兩API核BASE→v2→effectivev3及原Q。immutable registry snapshot triple＋固定current該Eidentity照addendum；create原active gate保，歷史reader不因無關active/status進度誤失效，不另用ambientindex授權。
4. 共用嚴格真日期／offset／整數微秒及range validator，不靠Date.UTC rollover、不字串排序、不提前截毫秒。source availability/import/adoption/bound≤cutoff；真caller需求union⊆B.range⊆G.scope，不寫死11/02–06。N6先證完整時序拒絕，再以等offset與隔離1µs邊界測算法。原字串保留，sourceasof不是採用時刻。
5. 保public producer/read entry正常相容；補WeakMap私有provenance、遞迴deepfreeze、refresh及同步source-leaf消費API、optional/required固定pin讀口。reader從caller完整descriptor fresh取得handle；refresh/leaf只收該private handle，JSONclone/spread不得變brand。bound pin失／partial依既有immutableintent分類，optional不得降legacy。
6. same-intent移至同physical source bank leaf內，取得lock後完整fresh，沿原receipt/G/B/bound_at；不可等待前快照直接READY。同步effect initiation及typedcritical錯誤、BUSY／retry後fresh；不得leaf內await／重入／另造平行lock。保障合作API，不宣稱防任意惡意callback。額外generation/rebind可critical unsupported，fullK義務保。

## 必要輸入／保留進度

沿現fixture的五真input、1903B retrieval receipt、183535B extraction audit、12174B原profile clarification、五原P/Q、synthetic ep68 registry；不重造toy inputs、簽章、時間、source或複製WT／大raw。normalCLI/public producer→import/adoption→G/B/intent/PIN主幹、caller triple及owncatch沿用。新API精確exports/signatures／handle與descriptor／errors／leaf／paths封API-CONTRACT.md及api-contract.json，V/S仍待真正接受。

## 有限Done／檢查

- 原Pi **P0成功＋N1…N7全typedcritical拒絕**：purpose、2027scope、空inventory、date-only帶午夜、原v2 P替effectivev3、cutoff早availability1µs、adoption冒金融批准。維持原normal初始化，語意案重算G/B及intent/PIN全triple穿hash門，無setup error。只證reader，不冒writer／雙OS。
- 真正clone拒絕：read取得handle→clone/spread傳refresh/leaf，critical且callback0；深層refs／arrays不可改。正常handle同步callback1；讀後foreign ref drift→refresh/leaf critical且callback0。same-intent BUSY／retry後fresh、deletedPIN、partial狀態皆真案，勿只assert JS identity不等。
- 五refs逐一missing/drift；錯issuer/URL/id/recordkey/rawtext／aux、正確hash錯P/Q及parent/authority drift、date/offset等值與非法rollover／1µs、range/root/episode/path、check零write、unrelatedregistry變化保持合法。每案保存actual error、baseline及下一port0；setup failure另列。
- 真正常CLI／readback、same-intent原bytes/time保留；實存G/B/PIN/census triples，別只敘述。新runtime真實記錄；R1 Node22原收據／REPORT虛報不改，新Node24證據另列。

source完整READY／full.diff／通知readonly pins／scope seal後，必要Node24 focused5一次：原readonly prepare-calendar.test、lib/closure-witness.test＋三newbindingtests，`--test --test-concurrency=1`，沿既有真dependency mapping、不install/stub。原8案由新tests精確承接或把harness複本導向新own evidence；**不得原路執行probe.mjs覆寫舊Pi OUTPUT**。作者有raw/runtime/argv/elapsed/exit/case table；controller在必要門通後另一次Node24。缺件或任一RED就保0採用，不suite掩蓋、不放寬assert。

## 兩階段release／交付

Root SEED_RELEASE後才可同WT把R1 exactnative未採startingpoint＋必要小工單／report／harness及原bounded inputs封新seed；metadata／源碼來源分層、產品作者仍真Cloud。seed必含本輪正確release及每prompt relative input，逐Gitblob/SHA核；Root獨立readback並 **SUBMIT_RELEASE** 後才一真Cloud／attempts1，不隱式重送或loop reset。

author evidence proposed `R/C02-S2-K2-R2-normal-source/`，以root release為準；不覆R1/Pi原件。原05a工程審由Root叫，controller不新Pi/Claude/agent／本機補產品／VM/CI／live操作。任一scope越界／七RED仍過／private leaf缺件即拒；Root不採即rollback，不revert他人。fullK、其他consumer雙OS、STOCK／fullS2／nativeformal均未關。

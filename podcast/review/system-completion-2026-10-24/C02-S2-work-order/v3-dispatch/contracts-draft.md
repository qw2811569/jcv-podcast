# S2 v3 draft：來源／發行／effect contract

**DRAFT_PINNED_FOR_ROOT_REVIEW，sealed draft待Root審核及明確RELEASE，尚不能dispatch。** accepted base `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。原05a native final `2026-10-24T04:15:22.704Z ADOPT_WITH_MODIFICATIONS`只審設計；1800s MCP timeout/isErrortrue與完整native final、程序自然退出分開保留，不能寫成source accepted。本稿不改原v2。

## Root已選定的來源精度

兩市場新publication一律 `{date:'2026-10-22',at:null,precision:'date'}`。TPEx原件只有日期；TWSE舊detail到分鐘也不在本票借成秒精度instant。date-only未知時間不是午夜，不用publication date推當時已知。legacy v2/S1 strict及全部原API、privatebrand/default/static/replay完全保留；新增closed forward v3 branch/reader/append/refresh/consume，不把v3裁欄或借brand偽裝v2。

真retrieved字符串保持原件六位小數及offset：TWSE `2026-10-24T01:55:00.844667+00:00`，TPEx `2026-10-24T01:54:05.494118+00:00`，各自pin原retrieval receipt。不得因Date/toISOString只保毫秒而截為較早可用時間、倒填10/23舊取得事件，或改寫原receipt。必要比較須保持至少microsecond精度／offset語意；若用較粗表示只可保守不提前，仍保存原字符串及receipt原bytes，不能冒exact正規化。

新v3仍closed核原approved exact issuer/type/URL/notice-id、2026 annual、10/23 FULL_DAY、真raw/text SHA/bytes與raw→text。新reader私有provenance固定physical root/path/G、deepfreeze與fresh全refs；v2原五refs不變，v3對任何用來證availability的receipt refs也要fresh，不只新增欄位自簽。固定source bank鎖同實體`${bundleRoot}.lock`，create-only G/previousG/B，無mutablelatest與clone authority。

## B與兩種purpose

工程profile建議 `episode-calendar-source-binding/v1`，YearView source_profile `TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1`；purpose closed區分 `RECORDING_KNOWN_FACTS`、`FORWARD_ISSUANCE`。B至少固定episode/registry_air_date/selection_date、registry ref、required source range/purpose、annual ref、實際適用exceptions、previousB、完整retrieval/availability receipt refs、正常adoption時刻、決策source cutoff與profile。時間不能由selfhash/approved布林授權；normal producer的receipt、原effective policy/authority與source cutoff必可重建互核。

同集artifact typed companion攜B/G與artifact ref/episode/purpose/window；market-pack closed schema不塞extension。B/G置於checker驗過的brief.source_policy/required_inputs，現有純authorContext projection保fullbrief不改；actual context/brief寫點在author parent。跨集reveal分開source B／target B，各對正episode/range與同admitted bank，不強迫不同集B相同；不新增未受審multi-bank locking平台。

已consumed/issued/frozen用自己的immutable B/G/policy/inputs。晚到未綁G/document不自動收編、不invalid合法舊freeze；bound ref真壞才停。省略profile/B/companion不能讓已boundtarget回legacy無pin寫路徑；純歷史readonly APIs照原contract。

## 已採的closed年度YearView（04:30原05a窄澄清）

狀態 **ADOPTED_DESIGN_NOT_SOURCE_ACCEPTED**，Root已採`C02-S2-forward-profile-clarification/clarification.md`全文；沒有剩餘年度view設計疑義，仍須Root審本sealeddraft及明確RELEASE才能派source。source/localfixture/native均尚未接受。

新G本體是`contract:"closure-bundle/v3"`、`profile:"TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1"`的YearView：scope固定TWSE/calendar_year2026/from2026-01-01/through2026-12-31；`source_as_of:"2026-10-24T01:58:52.525577+00:00"`為真direct-readback snapshot；`exception_inventory:"EXPLICIT_KNOWN_FACTS_NOT_FUTURE_COMPLETENESS"`，原annual_ref與唯一approved10/23 FULL_DAY雙issuer完整descriptors/refs。**profile/year/scope/source_as_of/inventory/全refs在canonicalYearView的G hash內**，正常builder驗原annual與原件metadata後建立新G，不是recording-only G貼標籤、不借brand。annual過原parser/coveragegate；不改annual、不宣稱未來公告完整，也不豁免既有source-selection/currentness gates。

B的`contract:"episode-calendar-source-binding/v1"`、`source_profile` exact同YearView；view_ref:{path,bytes,sha256:G}、episode/registry_ref/air_date/selection_date/purpose、required_calendar_range、原policy_ref/authority_refs、source_cutoff_at/bound_at/previous_binding_ref精確閉合。新issuance仍`contract_version:"research-mainline-shadow-issuance-v4"`，calendar_source:{profile:上述YearViewprofile,binding_ref:{path,bytes,sha256:B},view_generation:G}；重列G必與B.view_ref exact，沒有第二authority。**實體非空G及10/23inventory/全refs不能因本週沒命中exception省掉。**

三層分開：G.scope是年度sourcecoverage；B.range是本次真caller日曆需求；window按原policy算。必`實際caller日曆需求聯集 ⊆ B.required_calendar_range ⊆ G.scope`。P1範例range10/26..11/06，不為命中10/23拉長；若normalmaterials/context真calendarlookback更早，由normalproducer按真需求聯集宣告，不漏宣告、不任意擴range湊例。一般資料列日期不自動等該consumer的日曆查詢需求，依真callertrace核。**不要求exceptions⊆B.range，也不要求window命中每個exception。**

全部所需source真可用（含normal localimport provenance）、profile工程採用及B綁定，皆必≤source_cutoff≤decision≤issuance，並守原job截止/sequence。source_as_of不是建立/採用/綁定時刻；這些由正常流程另記，不能從publicationdate推可用或預填假記錄。原create-only/previousG/previousB/physicalrootpath/consumed不重綁全保。

P1正常全鏈：隔離futurefixture例如ep68 selection10/30，B.purposeFORWARD_ISSUANCE，原annual/parser真驗11/02..06為sessions，正常原v3policy導entry11/02/exit11/06，`applied_exceptions=[]`。10/23留在年度G inventory，不能說它改變這週結果。所需source/正常adoption/B先於cutoff（範例10/30 20:00+08，只是fixtureclock且仍過原jobtimegate），真producer→B→STOCK job/decision/互審→issuance-v4→checker/consumer→context/freeze。不是缺11月未來閉市公告，也不需要新owner金融裁示；未來價格/registry/review輸出明標synthetic，不冒native/真交易/真模型。

另一known-facts例以同YearView查10/16歷史window，可證10/23 exception使exit10/22，**只證resolver語意，不使舊10/16發行合法**，也不替代P1。N1把真10/24取得/採用證據倒灌10/16decision/issuance，normalcaller下一effect0；N2新profile G=null／legacyannualbrand、或拿recording-onlydate-scope G改B標籤皆拒。一般週沒命中exception合法，空G/refs不合法。

需要refs每次消費/最後effect全fresh：原annual A＋TWSE PDF/text＋TPEx raw/text五refs，加所有availability/extraction/authority receipts，**沒命中10/23仍核四raw/text**。TWSE text是舊PDF.js extraction重用，pin原closure-authority-audit對應record/receipt及同PDF bytes；retrieval receipt同root-direct-official-source-readback.json exact1903B/SHA89f6fc…，各descriptor釘自己marketrecordkey及原微秒字符串。annual/episodeCALENDAR另path須exactbytes/SHA與自己的receipt，可用性依原metadata或正常localimport，不造issuerfetchtime。audit內嵌base64不是rawpath，normalimporter仍要有准入實體raw/text ref，不能只信自填SHA。

沒有未來新閉市raw不阻P1一般週localpositive；若要驗未來**實際閉市週native**才須當週真公告/當時可用receipt/正常決策及後續真價格，不得造公告/owner簽名/實績。P1也不豁免原stock/price/authority等gates。

## v4閉合compatibility與權威

新 `research-mainline-shadow-issuance-v4`是**來源與發行表示契約**，不是policy-v4。closed `calendar_source`引用exact B/profile/ref；在legacy exactKeys前明確分支，不能裁掉新欄位偽裝v3、造legacy annual WeakSetbrand。須釘原effective policy-v3、BASE→amendment/owner authority鏈與effective range、原annual source/raw、approved profile/version、自己B/range/purpose/availability/cutoff。

v3 calendar_contract仍exact：market TWSE、evidence_role CALENDAR、原annual URL、FIRST_TWSE_TRADING_DAY_OF_WEEK_AFTER_SELECTION／LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE／USE_LAST_TRADING_DAY_CLOSE／ALLOW_FRIDAY_OPEN_TO_CLOSE。TPEx只作本sourceprofile雙市場原件核對，不更改policy市場、股票資格或經濟尺。v2/unknownpolicy、wrongeffective/ref/authority、改market/URL/entry/exit、falsecutoff均拒。central lineage讀issuance自己的B，oldv1/v2/v3 parser/policy/raw/issuance/replay/consumed一字不改；typecritical errors不能轉legacy/CASH/MISSED。

原v3經濟、return/price evidence、four-week review、stock/candidate deep-dive、party/nonce/sequence/deadline gate全保。fixture若缺合法原authority/raw/sequence前置，記具名setup缺件；不能造owner簽章、改gate、用CASH或AUTHORITY_REQUIRED拒絕冒fullgreen。策略模組與closure/binding import cycle不靠top-level I/O或移除privatebrand解；要真Node import/API proof。

## 修正actual writer／lock／start

- F04：collector在leaf內同步call原writeMarketPackDraft，helper readonly。F05：**promote-draft真CLI**新branch支援顯式fixture root，舊CLI/API保；checker execFileSync在leaf外，之後在leaf內重驗exact已checkeddraft/sidecar/B/fullrefs再rename+receipt，不是shellprecheck。
- F07/F43：保runSlotShell/main、runRelease的舊sync exports與runner；另建具名runSlotShellGuarded/mainGuarded、runReleaseGuarded，normalnewCLI明確await。actual spawn與同步onSpawn/PID bookkeeping在leaf內，ChildProcess拿到即釋放，再await。不得把Promise當舊syncstate，不把spawnSync整段wait包leaf。activeboundtarget缺參數的舊入口須同步拒。
- F08：scan pair、manifest、marker、registerIssuances及允許的ownrestore各自finalfresh。catch source fence不得盲restore canonical或寫未驗businessstate。
- F13：四個await producer內部已寫檔，故最小pinned input view＋本attempt owned stage root先隔離，primary正常root私有provenance由parent持有。stage不是authority，不複製source樹/憑證/repo，不搬brand。financial/history/docs/news保原producer，await後每個raw/material/receipt canonical port以主root原relativepath/bytes在leaf內重驗input/selection/consumed及candidate refs再發布。stage新增raw不等canonical採用。financial collector另有真可寫CLI/export：canonicalboundroot缺治理port須在fetch/write前拒，不改financialmath/genericrawformat。若最小view無法保真input/targetroot，交具名writer/path缺口停件，不能暗擴41或聲稱wrapper已封。
- F16：pureauthorContext只回object、已保fullbrief；真contextPath／brief atomic在author job，改parent寫點，不建不存在contextCLI/test。F19作者自己runAuthorChild.spawn也要guard，不能只改lib/run-child。
- F35：current settle沒有settlement lock。新profile寫branch加入**既有canonical** `data/strategy-evaluation/.process-settlement-lock`，鎖內重讀index/issuance/B再取sourceleaf；不是假稱既有guard或新造parallel lock。F33 default checker是pure同步reader，可在既有settlement→source內做transaction/readback/COMMITTED，不能nested acquire非reentrantleaf。
- F26：固定delivery-local adapter包每一client.call真同步stdin initiation，Promise待外面await；每save的raw persist同步body單層fresh，無publicbypass/跨awaittoken。search/readback/create/update/每batch（含最後append）/resume與最後DELIVERED、receipt皆各自fresh；sourceerror不能被NOTION_FAILED/fork/retry catch吞掉再寫或多送。這依賴已pin stdio在firstawait前同步request→stdin.write，換SDK需重拆。只測有fidelity的零外網transport，不實送Notion。
- F27–F30：web packet/context/subject/r0-r1reservation/raw-derived/receipt及**最後CANDIDATE_STAGED/RESUMED_COMPLETE journal append**全是protected；O_EXCL cap、fixedauthority/context不可另買／重綁。F38整個prepareFridayRelease有await/spawnSync，不包整函式；各localwrite/childownF39/F40/child回來finalFROZEN receipt分別fresh。

全部保outer先、sourceleaf最後；同實體lock BUSY不搶、不按age刪，ownfinally只清自己鎖。僅承諾合作mutator＋pre-use drift，不承諾任意不合作OSwriter或remoteawait原子性。真部署前要列source-ref合法mutator census/create-only或同lock治理，不用fixture綠代部署權限。

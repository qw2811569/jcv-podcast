# K2-R3 有限窄修草案

FINAL／僅Root review，非release。Pi native final REJECT；MCP另收，非正常完成或產品RED。現在不seed/submit/改產品。沿同WT/branch p3/calendar-normal-k2-20261024，R2 native tree6a122fe8b57f4ffdaa8d375e627e6b62b3efe0e6是UNACCEPTED進度，不從84ee重寫、額度不重置。

只允原5paths：podcast/tools/{lib/calendar-source-binding.mjs,lib/calendar-source-binding.test.mjs,calendar-source-binding.integration.test.mjs,calendar-source-binding-fence.integration.test.mjs,testlib/calendar-source-binding-fixture.mjs}。prepare-calendar21670B/SHA9119d9e3…1ccd、closure-witness13541B/SHA9f4972b7…bf01整檔readonly。你不獨占repo，不回退K3/他人。

沿原K2 sealed/addendum、profile clarification、R2工單。全文讀C02-S2-K2-R2-pi-review/report.md及harness/results/runtime，原OUTPUT只讀不能原路重跑覆件。Pi一次16案setup0：P0及原N1–7正確；N5真同步request/B過hash到policy；N6原B-only先LINKAGE拒，不冒隔離1µs已證。保這些進展及normal producer/import/adoption/G/B/PIN、原P/Q/五官方input/真時間。

## 八項有限修正

1. 資料API：依Pi H2具體payload補handle.data；fresh直接交其已驗annual與policy census，不丟掉後叫V重讀。保原4欄及effect(h)簽名：
```
data={G,B,annual_view:{market,sha256,year,closed_dates,trading_exception_dates},
 policy:{effective_ref,effective_policy,
 lineage:[{ref,version,policy,authority_ref,authority}]},
 registry_identity:{episode,air_date,slot_type,weekday},
 range:{requested,binding,scope}}
```
G/B深clone；G7/B14/D15不變，報告B15是筆誤，禁加key；lineage=P3→P2→BASE，BASE authority兩欄null，refs完整triple、version另欄、effective_ref=B.policy_ref。父P bytes取同次已驗raw長度，不改caller bytes或legacyP/Q契約。WeakMap provenance含同data；read/refresh產新deepfreeze，leaf同鎖fresh才給新h。clone/spread/data非handle；非lease/不跨await。V未實作，本票只供已驗年度facts/週末例外/原v3 entry-exit金融尺所需資料，不借legacybrand或改parser。
2. 通用range：移除11/02–06 hardcode；驗caller需求⊆B.range⊆G.scope及年度，null caller=requested=B.range。FORWARD依原選週/次週所需union，RECORDING依原purpose需求驗覆蓋。另一合法Friday ep69/11-13 range11/09–20正常producer→fresh必過，原ep68不退。不承諾未來公告完整。
3. 完整fresh來源：每次先驗全5inputs，不依供入D列決定是否讀TPEx；twse/tpex精確各一。producer/fresh共用來源與aux，保receipt唯一market、audit typed record、TWSE extraction及TPEx data.content byteexact。以原5官方/年度bytes+SHA tuple作固定profile admission（owned copy路徑可不同），錨10/23FULL_DAY原文；不造公告平台/重抽raw/改G7/B/D15。保原closed aux+time鏈，API JSON封既有keys/固定paths。
4. registry身份：真日期須實際Friday，不只fri字串；snapshot triple不可改；current每fresh重讀只比E/air_date/slot_type/weekday，不整row/status/active或全SHA；current hash僅觀測。合法同E recorded與無關row/active推進可讀；E/date/slot真變仍critical。
5. sameintent：先辨既有immutable evidence，進同physical lock核request path/SHA/PIN/fullfresh再READY；不requireActive/不改bound_at。只有真首建鎖內active==E。保BUSY、不搶刪lock、不葉內await/重入、不開rebind。
6. fixedpaths：驗E格式，caller/PIN/intent B.path必正常pathsFor(E).binding；G/snapshot/import/adoption鏈也核固定per-E，完整bytes/SHA照驗。別用一起重簽PIN自證alternateB。PIN getter驗contract/E/ref/generation；任一owned import/adoption/view/snapshot/B/intent殘留都不能optional降null，partial critical不覆寫。
7. previous_binding_ref非null一律typed REBIND_UNSUPPORTED，不實作history/generation。
8. typed日期/入口：date格式/範圍/有限性先於toISOString，再roundtrip；月13/rollover→DATE_INVALID critical。新層包request/registry JSON/missing及原annual/lineage驗證錯為穩定CalendarSourceBindingError並保cause；已typed不重包，effect錯誤與sourcevalidation分開。不改legacy parser/lineage。

## 真正有限Done

原16例同點固定斷言：P0、B-status、C-active、RANGE成功；N1–7及A-dupTWSE+TPEx漂移/D-aliasB/E-nonnullprevious/F-month13全typedcritical。語意負例重簽request/G/B/import-adoption/intent/PIN所需完整triple穿hash；drift保原pin。不得把setup或合法錯拒算GREEN。API-data驗真G/B/annual/PQ/ranges完整與deepfreeze、正常leaf callback1；clone/spread/data/跨root/foreigndrift→callback0。

原finite缺交的最小matrix須逐具名實證：5refs各missing/drift；issuer/URL/id/record/raw→text/aux；parentP與兩Q/census；同request/B時間重簽的等offset/隔離1µs（保原N6另案）；range/E/path；真BUSY後外漂、解鎖retry拒；刪PIN/partial任一殘留；check零寫與normal sameintent原bytes/bound保。不要只沿用名稱或原39PASS。保存正常G/B/PIN/intent/import/adoption真triples、每案actualerror/code/critical/callback與setup0。

source完整後必要focused5一次：Node24 --test --test-concurrency=1，原prepare-research-mainline-calendar.test.mjs、lib/closure-witness.test.mjs及三binding tests；沿既有dependency mapping、不install/stub。作者若僅Node22如實記runtime，controller Node24另列。有限RED/缺交先封，不用大suite抵銷。舊R1/R2 raw與Pi OUTPUT不改。

API-CONTRACT.md/json封真exports/signatures/closedaux/固定paths/data/typederrors，輸出本票own evidence（Root release定prefix）。原41/34總scope、fullK/S2、其他ports雙OS/STOCK/nativeformal不提前關。兩階段Root SEED_RELEASE→同WT exactseed/push/census→Root gitshow/SUBMIT_RELEASE才一真Cloud attempts1；原05a工程審由Root叫。任一越界/16case退步/資料缺/有限負證缺即拒，Root不採只保候選，不revert他人。

# 原S2 readonly mutating ports：有限scope盤點

`READINESS_FOR_ROOT_SCOPE_REVIEW_ONLY`。只讀既有真caller所選路徑；不是追加source／test／Cloud／Pi／budget授權。只新增本notes與input-pins；三檔額外票、原K2-to-closure seam各自保留未授／未封狀態，不偷合成新native票。本文的SB/M/K標籤是port索引，不是新finiteID或coverage數。

基準：候選commit `4ddf9c7805eff2dcf8dee68907658f6b2044ef46`；26個具名source/test bytes＝current physical＝d586 index。sameWT HEAD仍8f2、Root84，沒有切refs。codebase-memory generation2026-10-07T03:37:38Z只涵main；26路徑coverage均outside_project、has_more=false，故讀下列精確source片段，0 reindex／廣掃539/610／產品或網路執行。

## caller與ownership先分清

- **S-B**：run-slot `buildCommands:602–774`實際選下列七支；legacy執行點1020–1040逐command spawnSync，`background:true`只改失敗處理，並非非同步背景spawn。bound入口1206–1220仍在mutating分支無條件BOUND_CHILD_PORT_REQUIRED，現在不能宣稱已帶context跑這些children。七callee均不在原41；S-B的run-slot本來有owner。
- **M**：run-cowork-handoff `buildCoworkHandoffPlan:165–265`選定五個producer家族；execute:267–330用runner(spawnSync)且各加`--podcast-dir ROOT`。五callee均不在原41，caller本來歸M；**不在41不等於必須另派一票**，下文列可原caller組合的同步API。check、writing、replay、resume未選到的write分支不硬算。
- **K→T**：K shell的legacy preflight→deadline在MISSED_RECORDING_REQUIRED時真寫；最終record-research-mainline-missed.mjs本來就在41、歸T。不能把它報成新unowned terminal。未owned的是preflight/deadline wrapper的transport/catch，而K已有新branch、T已有終端writer範圍。

## S-B七個已選mutating ports

所有argv以下略去`process.execPath tools/`；只記源碼模板，0實際run。

| port／真selector與argv | 實際write與await | 現有API／最小缺口 |
|---|---|---|
| SB1 collect-reveal-scan：case632，`collect-reveal-scan.mjs epE --write` | collectRevealScan:1595–1622依次await calendar/benchmark/actions/exclusions；default fetchOfficial會寫共享raw/cache。main:1679–1682 atomicWrite canonical `epE/reveal-scan-contract.json`，其mkdir/tmp/rename見1647–1652 | 公開collectRevealScan({episodeArg,podcastDir,fetcher})是async資料API，checkStoredRevealScan是只讀；未提供bound persist hook。只在SB caller leaf包最後canonical，仍漏default fetcher raw/cache。需同process真closed4/ownB及每次raw/cache／canonical寫前leaf；不得拿fetcher stub或無--write冒read-only |
| SB2 collect-reveal-daily：case636，`collect-reveal-daily.mjs epE --write` | module頂層讀definition-lock/scan；每日期TWSE/TPEx await forceRefresh，經同market-fetch持久raw/cache；最後校驗完整母體才:246–248寫 `epE/reveal-daily.json`，atomic tmp/rename:48–56 | 沒有可import而零副作用的main/data API；不帶--write仍會取料與寫raw/cache。新profile CLI/context及跨await後write seam是真缺，不能靠caller spawn guard代替 |
| SB3 preflight-new-call：scan-biaotai:683–717 | firstPassExists且receipt缺：`--scan epE/selection-first-pass.json --output epE/selection-preflight.json --selection-slot-date END`；兩者皆缺時先scanner no-history/no-policy，再以biaotai-scan.json跑同output。receipt已存在則`--verify-receipt`純驗，不寫。runCli:2028–2059 await FinMind/evaluator/receipt build；PASS才freeze `selection-first-pass.json`，任何gate receipt仍atomic output。兩writer:1942–1971用fs/promises寫tmp、await rename | 公開buildSelectionPreflightReceipt/evaluator/loadStrategyPolicyPins可重用，verify API同步；沒有export的同步最終write入口。現有兩次async檔案commit要每次await後fresh，或轉該既有commit為同步leaf群；禁止只在argv組裝/await runCli外包leaf。`--output stage`也受scan宣告receipt_path exact約束，不能偷改scan繞過 |
| SB4 compute-verdicts且E≥66：:651–653，`biaotai-legacy-comparison.mjs settle-due` | main:201按INDEX_PATH所有row順序await settleLegacyComparisonBackground。每集可await collectRevealScan；temp `.cache/r065-comparison/outcome-*`先寫population/definition-lock、finally rm；default collector仍寫全局data/raw與official cache。:167–171 writeOnce outcome/raw-manifest/settlement，append settlement ledger；既settled也可能補append。:175–194 catch可寫INADMISSIBLE disposition及disposition log | 公開settle API有collector/rawVerifier/sourceVerifier注入，writeOnce/appendRef私有。**batch每row需該row自己的immutable B/G，不能把當前run-slot E/B套全batch**；legacy無bound資料保持legacy，不用ambient最新B。source critical不得被background catch改INADMISSIBLE或由run-slot:1038另寫errors.jsonl後continue。所有temp/raw/append/catch/cleanup按原家族一併修，不拆票洗budget |
| SB5 collect-sector-board：case741，`--episode epE --baseline BASE --end END` | 讀同集market-pack，頂層await起迄雙市場quotes、company master與corporate actions；共用market-fetch持久raw/cache。:391–393 mkdir/write `epE/sector-board.draft.json`；現selector沒給--out | CLI有--out/--market-pack但無export純main；只改out到stage不會補raw或stage本身source fence。需要同closed4/ownB傳到真正commit，provider等待放leaf外；canonical promote是既有S-A，不由本盤點順改 |
| SB6 collect-weekly-scorecard：case759，`--episode epE` | 頂層await官方/FinMind、多來源Promise.all；:1126–1133在epE目錄寫七檔 `weekly-scorecard-END-{data.csv,data.json,cumulative-scan.json,weekly-scan.json,cumulative-events.json,weekly-events.json,capital-events.json}`。archiveOfficialDocument:615只gzip/base64回傳原bytes，**不另寫data/raw**；raw原件在payload內 | CLI有--out-dir/--week-start/--end，無export data/commit API；不能將new source context當業務日期選擇。七個真outputs及stage一組以原exact資料契約leaf提交；不要把本collector誤列為market-fetch共享raw writer |
| SB7 verify-weekly-scorecard且needsRender≠false：case763–769，`gen-weekly-scorecard.mjs --episode epE` | 默認輸出 `epE/每週對帳單/epE-每週對帳單-END.html/.jpg`。:343–344先HTML/mkdir，再await chromium.launch/page/goto/evaluate/fonts；:569 screenshot({path:imagePath})自己async落JPEG，finally await browser.close | CLI有--data-dir/--out-dir但無export renderer。僅guard spawn或最後promotion仍漏HTML/stage與瀏覽器JPEG。最窄既有render尾端可先await screenshot取得真buffer（不帶path），fresh leaf內同步persist；HTML也在自己的leaf，等待全部外置。這是同一renderer既有effect接線，不是新renderer/platform；未授改碼 |

SB1/2/5共同的`lib/market-fetch.mjs`不在41：freezeRaw:40–66 mkdir＋content-addressed tmp/wx/rename；fetchOfficial:186–267在cache hit仍可freezeRaw，HTTP await成功後264先寫`.cache/official/<key>.json`，再await1200ms，最後freezeRaw。它沒有現成「正常fetch但零raw/cache持久化」開關。三條真family不能靠最後輸出counter0掩蓋這些較早writes；Root可把必要同源最窄hunks封在既有owner實作中，不需為同一raw persistence另造task/helper/品牌。本文不授這個共享檔修改。

## M確定選中的五個producer家族

execute對各argv額外附`--podcast-dir ROOT`；ROOT必與同closed4 physical root一致，operation E/date仍來自registry原selector。

| 家族／plan predicate與argv | 真write／等待 | 可保callee不改的原caller接法與限制 |
|---|---|---|
| M1 research＋wed＋!resume：sync-tracking-universe `--write`，其後另`--check`（此write predicate沒有排replay） | 68–90公開builder讀canonical tracking markdown；170–180 private writeAtomic更新 `data/cowork/tracking-universe.snapshot.json`，tmp/wx/rename/readback；current相等或locator相容就no-op，無await | 公開buildTrackingUniverseSnapshot／trackingSnapshotFile／readCurrentTrackingUniverseSnapshot已有。原M caller可在leaf內組合相同snapshot持久化與current/noop/locator語意，先由Root封這個M hunk；不需新平台或獨立budget。但CLI main/private writeAtomic不是現成可call的export，不能假稱直接包spawnSync已完成；若仍選原CLI才須最窄callee/context seam |
| M2 research＋fri＋E≥66＋!replay＋!resume：prepare-prior-debt `--episode epE --phase research --write` | 241–270公開preparePriorDebt完全同步；create `review/epE-recording-DATE/prior-debt.generated.md`，既存只核projection/noop，另核manual prior-debt.md未變，沒有outer lock/await | **可直接在原M caller leaf呼叫既有preparePriorDebt({podcastDir,episodeArg,phase,write:true})，不用改callee**。output真ref/companion在同caller處封；不提前選ambient新prior，不新增finiteID/authority |
| M3 research＋wed＋E≥53＋!resume＋!replay：prepare-industry-map-week `--episode epE --prepare --write` | 公開main:888–936同步prepareState後writeAtomicJson:749–765；唯一series檔`data/industry-map-series-state.json`，expectedRaw CAS、tmp/fsync/rename/readback；沒有await／own outer | **可原M caller在leaf直接調既有main([...原args,'--podcast-dir',ROOT])，不用改callee**，保其0/非0/raw結果、原CAS與所有preconditions。`--check`是只讀seam；不要把原test runner stub當真series write proof |
| M4 research＋E≥55＋!replay：prepare-shared-research `--episode epE --write --publish`（resume仍可選） | 同步prepareSharedResearch:9–86先writePacket versions/<source_sha>.json、epE/cowork/shared-research.json及latest（保immutable與不倒退）；--publish再寫data/shared-research/publish-receipt.json。write分支可spawnSync本repo課程builder，publish分支只有外部publisher存在且原授權成立才spawnSync遠端publisher | **本地packet group可在M caller組合公開compileSharedResearch/validatePacket/writePacket等同步API進leaf，不必為此改callee/lib**，保reused/latest/consumed保護。不能整個prepareSharedResearch包leaf，內部可能等待children。此checkout的`podcast/產業地圖/build-data.mjs`不存在；外部workspace publisher與publication authorization未讀、未宣稱不存在/有權/已觸發。無論publisher缺件或未授，publish receipt仍是真write。若正常資料條件實際選中外部child，再具名交接該原port，不在本次擴掃外checkout |
| M5 research＋!replay＋!resume＋industryMapEnabled（E≥63、wed registry實際Wed）：unshift prepare-industry-map `--episode epE --mode freeze --expected-date DATE --expected-judgment-sha POLICY --expected-rubric-sha POLICY` | 201–299真freeze：可能在16:45前先remoteCandidate只查；之後持IMAP `.import-lock`可再SSH reader、寫immutable versions、epE/cowork/industry-map-packet.json、latest與每次receipts/UUID.json。53–65 write helper含tmp/wx/link或rename/cleanup；82–89 own outer。NOT_YET返回才可確為零落件；不能把所有freeze都稱只讀 | 不能整段包source leaf（含remote wait＋outer反序）。最小port在原existing IMAP outer持有、遠端等待後的真write群內接同ownB leaf；或者Root具名讓M caller用既有public outer/read/protect/write組合相同流程，不能注入fake reader繞正常I/O。prepare本體/私有remote planner沒有現成guarded commit export，是真scope待封，不能宣稱M加一次spawn guard即足 |

M5失敗分支同源補充：run-cowork-handoff:317–325 freeze exit75停止；exit2會調`deferIndustryMap`寫epE/cowork/industry-map-deferred.json。lib/industry-map-binding:23–37雖同步，但自己取得同IMAP outer；不能leaf包whole function導致sourceleaf→outer倒序／重入。可由M原caller具名組合原outer→leaf→public protect/read/write的同一deferral語意，不必因此自派獨立callee票；若保原function入口則缺leaf-inner seam。source critical絕不可當exit2普通defer後繼續M producers。這是M5 family既有catch effect，未新增第六M任務。

## K preflight→deadline→T 真MISSED

原path：shell:25執行run-research-mainline-preflight→reconcileResearchMainlineDeadline:7–16；只有inspect回MISSED_RECORDING_REQUIRED才record({write:false})→record({write:true})。deadline catch:29–43可await EEXIST後recheck，最後轉INPUT_BLOCKED；preflight還會notifyLaneResult。source critical不得在這裡吞成business成功/通知後繼續。

recordMissedIssuance:31–108是**原T owned同步API**，先核真clock/registry/lineage/索引序列/官方calendar，write分支90取`.process-settlement-lock` outer，98 wx settlement、99 wx index temporary、101 rename index，finally清自己temp/lock。因此外caller把whole record包source leaf也會鎖反序；T原hunk應在既有outer內、最後fresh後同步提交，保real-clock/no-backfill/無forced transaction。

最小選擇先用既有scope：K新profile等待T已封bound public terminal入口並直送closed4，legacy wrapper僅legacy；**不用因最終writer另買新source票**。reconcile已有inspect/record/pause注入供test與正常API組合，但現K shell CLI並沒有這條bound API transport。若Root堅持沿現reconcile/preflight新profile路線，這兩unowned wrapper的closed4與typed-rethrow才需要具名最小scope修訂；不是本盤點默認准改。T callee已有owner，不能反向把它漏列。

## 原S-B pinned input-view路線：有限可行性補判

**不先升七張callee票。** 原S-B owned run-slot可在本檔內固定七支stage entry，以primary真K verifier/private handle、K3實際startGuard啟動原byte-exact callee；其副作用只准owned stage，原真checker之後由parent每canonical/raw/append群再fresh採用。這不是whole-child Promise／spawnSync等待包leaf；不造共用wrapper、第二verifier/brand或authority JSON，也不改callee計算／正常資料。

這條路須先證：relative imports／__file__/import.meta.url均來自最小regular-copy view；必要registry/types/lock/published snapshot/history/policy/raw及所有transitive inputs逐件封SHA，不能copy全WT、symlink回primary、搬credential或用預設cwd誤寫primary。每份輸出用parent primary ownB判讀，child stage的JSON／brand不取得primary授權；checker實際看過的stage raw bytes/full refs在最後採用時相同。新raw按原content-addressed規則採用，HTTP cache若不屬canonical必明列stage-only不回寫，不把raw刪成cache。失敗保存真stage/raw/exit；source invalid後parent canonical/marker/receipt/register/rollback新增0，stage與own cleanup另帳。

| port | 在原callee不改的固定input-view下 | 精確限制／尚待封 |
|---|---|---|
| SB1 reveal-scan | **應用I/O可stage。** market-fetch ROOT由複製模組位置推導，故data/raw、.cache/official與reveal-scan-contract均可落stage；原main --check可真驗staged結果 | 必含definition-lock引用的published snapshot及Friday-copy/reselection依賴。ref.path以stage root resolve且不得逃出，不能漏helper再稱guard RED；完整closure與實際paths尚未封，不能拿本文當封件 |
| SB2 reveal-daily | **應用I/O可stage。** 原entry同上述stage market-fetch、lock/scan輸入，canonical daily亦在stage；正常check-reveal-daily/公開validate API可驗 | imports會讀同stage lock/scan，缺相依即setup stop；無需把closed4盲塞原CLI。保所有日迭代raw/cache，不能只取最後daily輸出 |
| SB3 preflight | **相對input refs情況可stage。** 原--scan/--output隨stage cwd，兩個async tmp/rename與first-pass均在stage，parent等完成後真--verify-receipt，再分群採用 | scan宣告receipt_path必與原stage --output exact相合；若frozen輸入為絕對primary path，不能改JSON迎合，須交具名阻點。FinMind只由原正常host/env入口讀，不copy secret／偽造response；stage不持primary authority |
| SB4 settle-due | **I/O可stage，採用仍有實質未封點。** index及每row真來源完整byte-exact复制，可把temp/raw、outcome/manifest/settlement/log/disposition全放stage | 不能只用當前E/B收整個batch；各被採用row的primary ownB/immutable issuance/demand與legacy適用性要封。不可filter/改index bytes來假裝原batch。沒有單獨公開pure完整settlement checker；VERIFIED branch本身仍可能append ledger，不可當天然零寫checker。需Root封原真驗證路徑與per-row adoption，未封就PENDING，不能補新checker平台 |
| SB5 sector-board | **應用I/O可stage。** 原entry/market-fetch在view，market-pack/taxonomy/masters等真讀封齊，draft/raw/cache均stage；原check-sector-board驗draft，再parent交既有promotion群 | 既有--out/--market-pack可指ownedstage，但單改--out而把imports留primary不夠。不得以繞開S-A真checker/companion的parent自製判斷取代；stage碼與每import原bytes不改 |
| SB6 weekly collect | **七outputs可stage；外部只讀依賴須具名封。** 原outDir預設stage epE，raw四原件已嵌payload，原verify-weekly-scorecard由同view讀驗 | module-init:73–74會resolveWorkspaceRoot及EnvFile；tracking-universe是workspace絕對只讀路徑，env/token也屬host入口。未見此branch對workspace的產品write，不能誤報外root write；但pinned view不能漏這些正常public inputs。若正常環境不能在不搬secret/不加redirect wrapper下提供它們，報exact setup缺件交Root，不假稱view完整 |
| SB7 renderer | **應用HTML/JPG可stage。** 原episode-artifacts從view推root，--data-dir/--out-dir可對stage；真renderer/layout checks與既有scorecard驗證後parent採用，不需改原screenshot算法 | browser自行使用的profile/tmp/cache尚未由此readback證明全在ownedstage；原playwrightLaunchOptions只封browser executable。若stage-only包含這些OS residue，須Root封正常runtime實際temp路徑／可用設定並留PID原件，否則精確PENDING，不宣稱零外root寫。不能新裝browser/shim或以假renderer抵正常件 |

market-fetch的官方relay源碼只在遠端fetch公開URL、回stdout，未見遠端持久化產品write；它仍是原有可選正常取料依賴，本輪0網路。所有parent adopting effects都要真primary lastfresh；兩OS proof須分開驗「primary漂移在start前→spawn0」與「callee已正常start、await期間primary漂移→parent下一採用0」，保先前合法stage/counter與真normal，不用stage結果證明primary已接受。

**契約是否已足以直接派送，不能私自判寬：**
- 原S-B-prompt:8明寫「Python先真Node verifier」及「所有寫入只能ownedstage」，後接Node真驗stage、逐canonical fresh promote；:17另要求「computed readonly child完整必要inputs先定位」。這支持在原run-slot內準備同層最小資料轉運，不需要先改七callee或多買budget。
- 同時S-B-author-task:67明禁「未接profile的readonly child不可盲塞flags，更不可省context跑mutating legacy」；原Pi S-B-report:86也要求缺port交Root、不另造平台。原句沒有明示「這七個未接profile Node writer可一律視作Python同層candidate-stage child」。因此**技術可行項不等於已獲契約放行**。
- 最有限待Root／原Pi design裁定是：primary verifier＋固定pinned view＋只寫ownedstage＋原checker＋逐primary ownB採用，是否滿足這七項的既有context義務；若明示接受，就以原S-B owned run-slot完成，不改callee、不新票。SB4 per-row/checker、SB6 public/env inputs、SB7 browser residue各精確缺口仍須封；若不接受，才由Root具名最小scope hunk，不能直接把本盤點當追加授權。

M2/M3同步公開API、M1/local-shared packet可原M caller組合的判讀保留；不因這次stage分析增加不必要M callee票。原41來源分工與全部normal／雙OS／同版原門不變，本節0stage製作／0執行／0源碼改動。

## 共用最小接線與現有test/read-only邊界

- 只沿已封closed4 `{--podcast-root,--calendar-source-episode,--selection-date,--calendar-source-json}`及closed descriptor；每process自己用K真API取private handle，校對actual operation root/E/date/purpose/demand union／own PIN/full B triple/G。不得新JSON authority／第二brand／ambient最新B。post-issuance／settlement／batch每row使用自己已凍immutable B/G；context不選集、不授金融或改日曆。
- await HTTP/model/browser/child wait外置；直接primary執行路徑的每個下一raw/cache/stage/canonical/append/promotion/catch write前用sameownB sourceleaf重驗。上節受控input-view child的ownedstage候選輸出與parent primary採用分層，不能混稱primary已fenced。保原outer→sourceleaf，BUSY不搶不刪、不重入，不以await整個child或spawnSync阻塞包leaf。source invalid後不blind rollback；已耗budget/已合法effects保，own residue/lock cleanup分帳。stage亦是真effect，不是豁免。
- S-B自己既有command start/stage/promote/marker/manifest/registration/error-log仍歸S-B；callee缺port不能免作這些owned hunk，也不能只靠callee修抵caller。source critical在callee catch、background/disposition、M defer、deadline catch各點保持typed code/cause，0重新採購或business降級。
- 現有可見seams：run-slot.test:380–434對真buildCommands argv有assert；run-cowork-handoff.test有plan＋runner injection；prepare-prior-debt.test:41–57實際API/norewrite；record-missed.test:32–86 preview/actual write/clock/noop/lock與stale index。它們未在此執行，也未被聲稱覆蓋new-profile/兩OS。七collector在此frozen checkout沒有同名.test.mjs實體，這只是具名檔位觀察，不宣稱全repo沒有其他測試。public fetcher/evaluator/collector injection可供既有測試，不能拿假fetch/假model組正常accepted proof；不新建harness/testpath。

Root待決只需scope/routing表：SB七真callee＋共用market-fetch尚缺bound persistence；M2/M3直接在原caller、M1/local-shared packet可原caller組合（保完整舊語意），M5在原IMAP outer內接leaf；K用原T writer入口，wrapper是否必改取決於Root選路。本表直接primary路徑缺口需先與上節既定input-view選項合讀；所有必要同源hunks應跟原owner的同一修正一次收齊，不為加票拆小包；不自定新budget、亦不把本盤點當source授權。normal producer/consumer與逐effect兩OS真證待其原release，不造正常件，不縮92/fullK2/C14/43rows/CI/native/formal。

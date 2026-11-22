# C02 S2 唯一 native attempt：收件及續作界線

判定：**REJECT_INCOMPLETE_FULL_S2，0 source 採用**。本文件只整理原已採設計的施工依賴，沒有新設計、產品修改或派送授權。Partial 只可作明示 **UNACCEPTED startingpoint**；連 core 都未窄接受。後續各票須 root 另行 RELEASE；此次唯一 submit 及既有歷史額度不重置。43-file union 未啟動，沒有測試 PID；controller 未重現六例，未啟動產品測試。

## 1. 固定交付／原始證據

- Accepted base `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。
- 唯一 seed/ref：`0cf979c049f30248f7e658f479c2dc046aeec1d5` / `p3/calendar-source-s2-20261024`；candidate HEAD 仍 seed，未 commit/push native source。
- 唯一 native task：`task_e_6adc3810f44c83238d6aa56664713c4e`。Submit 04:46:03Z、CLI exit0、attempts1；04:51:01Z status READY 只表示服務生命週期，作者 REPORT 自稱 INCOMPLETE。
- 唯一 `native-full.diff`：38186B，SHA256 `0e08d9b2b9e5c9c55837212b6a7eefaba6e3370b3b41ac667674e12c7e8150c5`。04:51:16Z CLI exit0，未第二次取 diff。
- Candidate 是 **index tree** `b197ba9eb52c63e360958c6cde6c866e6d1f98a2`，不是 commit。15 new Git blobs 與 native full.diff index exact；`candidate-recovery.json` 列每檔 bytes/SHA/blob、59 protected checks，除允許的工程 doc 外原 pins 保持，C11 四檔 exact。
- 原生 status/submit/full.diff 的 JSON/stdout/stderr 在本目錄；作者七個原件逐 byte 複本在 `native-author-originals/`，原候選路徑仍保。作者 self-manifest 的14 listed files全部 bytes/SHA 相符；沒有補造缺失原件。
- Recovery R0：首次 sparse patterns 漏 seed14，物理檔被 skip-worktree 移出；已由原 Git bytes 恢復、14 exact，原 R0/streams保留，非作者改檔。`error.log` 1507B 是 untracked CLI 邊件，未印內容、未採入、未刪。
- `native-recovered-source-only.diff` 是 controller 由同 index 導出的 source/test/doc 子集；不能替代唯一 native-full.diff。
- native source refs 不前進，root/main refs不改，0 adoption。後續 root 可依 tree/blob/full.diff 取回相同未採 partial，不須再 Cloud diff。

## 2. 已做與未做：以原作者 REPORT 為準

實變 production 僅 `lib/calendar-source-binding.mjs`（新）與 `lib/run-child.mjs`（opt-in startGuard），加工程 doc、四個微型 tests、一個398B fixture與七個作者 evidence。其餘原41既有 hunk 中40檔沒有變更，run-child partial 也未接受；new binding 不算既有41。原作者六例只涵蓋 canonical serialization、microsecond比較、unbranded/G-null拒絕、actual child startGuard 正負，不包含正常 official importer、B producer或金融 STOCK 全鏈。

作者明示：normal YearView official-five-file import/P1 未完成；F01–F37、F39–F43 無 effect evidence；兩 OS process/90最低groups/39既有 tests/實際 promote CLI/financialcollector/writerports/settlementlock/authorcontext/web/Notion final writes 都未做。其 census 把 helper spawn 標成 F38，但原 F38 是 prepareFridayRelease；不得據此扣除原 matrix任何義務。

作者六例原 raw TAP：6 PASS/0 FAIL，duration_ms=304.708765。actual-command 的 runtime=v22.22.2、case-results runtime=v22.22.0，兩處不一致；start/end差1.571ms與TAP總時間也不符。這些 metadata原樣保留，不能當Node24、可信耗時或成本。REPORT另稱 closure-witness12/12，沒有對應 command/raw 原件，僅作者自述，不補借舊收據。此次未跑43的原因是明示交付缺口，沒有實測 closure error，不能歸因已知 canonical closure未合版。

### Partial core 的明確 static 缺口

以下是 root 指認、controller現全文讀179行binding source確認的靜態缺口；未跑動態反例，不冒充 RED執行：

1. `canonicalCalendarJson`排序scope keys；`validateYearView`卻以 `JSON.stringify(scope)`對插入序常數，canonical寫入後讀回可能自己不符。必須正常 official append→read CLI 正例驗證，不能只測serializer。
2. `withFreshCalendarBinding`只 refresh後呼叫 effect，沒有同 physical bank leaf lock。
3. append最後 full validation發生在 `createOnly`取 lock前，沒有 lock內最後 full refs re-read→effect原子界線。
4. registry/policy/authority refs只hash bytes，缺原episode/date/policy authority語意；原 gates與authority chain仍需實作，不可把hash等同合法。
5. `verifyForwardCalendarSource`未對呼叫者傳入 `binding_ref.bytes` triple完整核對。

因此後續首票必須修正／完成 core；不能把現有 helper 當已完成共同API。候選 API與pins列於第5節，僅定位 partial，不預先批准接口。

## 3. 有限施工包：先 core 固定 API，再接各 normal port

這是原41existing+1new的施工分界，沒有擴 source allowlist。每包只有列出的窄 hunk；tests只能沿 sealed-v3 原34existing+4new/1fixture/1doc 範圍選其相關入口，不造不存在的promote-draft.test。每包只在 root 另 RELEASE 後真 Cloud 實作、原Pi工程審及root決定，不先開WT或派送。

| 包 | 原既有檔數 | 前置 | 最小完整交付 |
|---|---:|---|---|
| K：official YearView/B/fresh-leaf | 4 + new binding | accepted base +真14seed | 正常 calendar CLI導入五refs/真receipts→新年度G→B→episode固定pin→正常freshread/effect；samephysical leaf lock內最後驗證；先固定共同API與真runChild啟動界線。 |
| V：金融v4正常發行 | 5 | K真固定API | normal preflight/job→各stage/decision→STOCK issuance/index→原checker；原policy-v3精確閉compat；保原經濟/簽章/sequence/時間gates。先完成此正常P1發行，再宣稱carrier能消費。 |
| S：market/slot/post-close/release | 12 | K；需要issuance者再依V | 真collector→checker→promote-draft CLI、intake三phase、scanner guard/stage/promote/register/marker、witness Node出版與guarded async release。 |
| M：materials/author/freeze/checkpoint | 11 | K；真資料依S、P1發行依V | 真financial/history/doc/news隔離stage→個別canonical ports；research/writing/authorcontext→freeze；各自spawn/receipt/state/修訂及checkpoint。正常consumer/freeze與V的同一合法P1串接。 |
| T：金融terminal/settlement/verdict | 3 | K+V | 自己issuanceB、同canonical settlement outer→sourceleaf；MISS/settle/verdict兩write flags各真port。 |
| R：cards/release/published freeze | 4 | K；normal chain依M/S/V | 真model start/预算与adoption、prepare release分組、browser後published寫入、selection雙入口freeze/report。 |
| X：delivery/Notion/web | 2 | K；normalchain依M/R | 真delivery固定Notion initiation adapter與每save/lastappend/finalpersist；web packet/context/reservation/derived/receipt/最後journal各自fresh。 |

K 必須先完成正常 official producer與真API，才能把 V、S及其後其他carrier分開施工；不能多包同時各自定義 binding schema、brand、source errors、lock protocol或startGuard。V先交可驗正常STOCK發行；M再把該發行經真materials/research/writing/author/freeze完成同一P1全鏈。任何包的局部完成都不等於 full S2。

V與S在K固定後可由root分配互斥source，但本文件不啟動平行工作。M需要真S輸入時必等其相同tree可用，不可用mock companion跳過normal producer；T/R/X按上述資料依賴接續。後包若發現K API必要更動，交回K owner一次修改／重封pins／重跑受影響caller，不在下游私建第二套權威。

各包Done都要同 caller有效正例抵達真effect；每個負例由兩獨立OS process完成 baseline→foreign drift→A下一個effect0，保存PID/start、barrier、輸入/target SHA/bytes/inode及typederror。沒有完成所屬每個actual stage/batch/save/resume/catch/finalappend就明示INCOMPLETE，不能拿helper例或拒絕例當normalgreen。

## 4. 原41檔逐一歸屬與窄hunk

完整權威仍是 sealed `source-scope-draft.json` 與原Pi report/fence-review。本表只索引原hunk，不變更語意。所有路徑均相對repo，表內省略共同 `podcast/tools/`。

| 包 | 原source path | 原窄hunk／施工責任 |
|---|---|---|
| K | `prepare-research-mainline-calendar.mjs` | Explicit forward-only CLI branch: v3 import/read, B create, episode pin; truthful retrieval receipts; no implicit v4 finance adoption. Retain old CLI/API and static result. Build true new annual YearViewG then B; real calendar demand union/range and time order per adopted04:30clarification; no Gnull. |
| K | `podcast-mainline-preflight-trigger.sh` | Carry explicit root/episode/date/B/G/profile into normal calendar/job argv. Binding errors stop before any model; no latest discovery or force/replay promotion. |
| S | `collect-market-pack.mjs` | Acquire/verify bound context before fetching; after all awaits invoke synchronous writeMarketPackDraft under final source leaf, paired receipt. No helper-library edit. |
| S | `check-market-pack.mjs` | Read-only new-profile pack/receipt/B/G and actual last-session validation; retain true dual-market checker, old schema/type/date checks. Checking alone does not publish. |
| S | `collect-editorial-intake.mjs` | All three commitPreparedSnapshot call sites get own final bound source leaf after fetch waits, paired source metadata. Preserve consumed/frozen ownership and raw provenance. |
| S | `lib/editorial-intake.mjs` | Only typed forward calendar fact/range input where needed by builders; keep legacy static APIs/defaults and pure economic/cutoff rules. No authority inferred from helper output. |
| S | `check-editorial-intake.mjs` | Require exact B/G companion on bound episode, dates and full refs; critical source failures may not become OPTIONAL/MISSING_INPUT. |
| S | `run-slot.mjs` | Keep runSlotShell/main legacy sync. Add explicit guarded async new-profile orchestration for actual Python spawn; await outside leaf. Fresh synchronous scan/manifest/marker/registration groups separately, no blind rollback after fence failure. |
| S | `scan_biaotai.py` | Carry and verify the explicit binding via real pinned Node verifier at normal seam; no duplicate Python authority, fake10/23 row or changed decision math. Scanner result is staged until guarded Node promotion. |
| S | `prepare-reveal-inputs.mjs` | Revalidate source and target episode identities/pins, same admitted bank/range, at definition-lock write. No borrowed episode receipt. |
| M | `lib/trading-checkpoint.mjs` | Source-aware checkpoint reader/normal writer dispatch, same effective calendar view, final per-write leaf only; preserve old checkpoint contract. |
| V | `lib/research-mainline-job.mjs` | Thread B/G from preflight through all stages; enforce startGuard in launcherModelRunner to actual runChild spawn. Reserve/unknown budget never rebuy. commitIssuance: settlement outer then source leaf around synchronous journal/issuance/index/check/readback group. |
| V | `check-research-mainline-strategy.mjs` | Recognize v4 only through own B and validated v3 policy lineage, same record invariants; no v4-to-v3 field stripping. Pure checker stays synchronous/read-only, no nested source lock. |
| S | `post-close-trigger.sh` | Start at accepted C14 version; propagate B/G to real children. Delegate actual bound promotion and witness publication to guarded Node ports; never hold leaf across shell/Node wait or Python os.replace. Preserve raw-first/retry/producer lock. |
| S | `check-post-close-witness.mjs` | Bound-witness writer/reader port: source leaf at actual JSON publication, preserve existing producer lock ownership and consumed-witness read-only retry. Witness never supplies policy/source authority. |
| M | `run-cowork-handoff.mjs` | Carry exact bound context to material/brief/promote children, recheck at each own receipt/state write; no fresh read cached across runner wait. |
| M | `prepare-cowork-materials.mjs` | F13 mandatory output isolation: derive minimal pinned input view in owned attempt root; run existing async financial/history/doc/news producers only there; after awaits final full-ref leaf publishes each intended canonical port/receipt with consumed checks. Never wrap entire async producer. |
| M | `build-cowork-brief.mjs` | Both research and writing brief builders bind required input receipts plus source_policy B/G and same dates; final synchronous write leaf. Preserve C04 event-runtime authority. |
| M | `check-cowork-brief.mjs` | All new-profile critical B/G errors fail closed before optional context projections; old schemas/legacy branch unchanged. |
| M | `lib/podcast-source-freeze.mjs` | Freeze source/method snapshot groups under final source leaf after author outer guard; previous consumed B/G immutable. No wrapper around model wait and no ambient late docs adoption. |
| M | `run-podcast-author-job.mjs` | Actual F16 context write at authorContext(...) -> atomic(contextPath) and brief atomic; unchanged pure library already projects full brief. Fresh state/budget/write groups. runAuthorChild has its OWN direct spawn(:191), not lib/run-child: install startGuard at that real syscall too. Old C06 accounting/rollback only for own transaction. |
| S | `run-podcast-release-job.mjs` | Retain synchronous runRelease default/runner=spawnSync. Add named guarded async forward branch and awaited CLI dispatch; actual spawn protected, no silent fallback. Child run-slot must choose matching async profile branch. |
| K | `lib/closure-witness.mjs` | Add separate closed v3 append/read/refresh/consume brand/profile/provenance, never widen v2/S1 old branch. Full annual + two raw + two text refs, same physical bank lock, create-only generation and previousG. Closed YearView profile/scope/source_as_of/inventory/allrefs inside newG hash, date-only publication and exact microsecond receipt refs, never recording-only relabel. |
| V | `lib/research-mainline-strategy.mjs` | Explicit v4 dispatch before legacy exactKeys, separately branded forward calendar view + closed v3-policy compatibility table. Reuse same v3 economic/sequence/deadline/call/price rules; no manufactured legacy brand or policy-v4. Separate annualG scope/B demand range/originalpolicywindow; valid10/30P1 entry11/02exit11/06 with applied_exceptions=[]; reject N1/N2/relabel. |
| V | `lib/research-mainline-lineage.mjs` | v4 reads issuance own exact B/G and referenced effective v3 authority chain; v1/2/3 remain exact. Typed source errors rethrow, not legacy/CASH/MISSED fallbacks. |
| V | `run-research-mainline-job.mjs` | Normal CLI profile and expected binding transport into preflight/job/model stages; active bound target missing companion cannot take old default. |
| T | `record-research-mainline-missed.mjs` | Direct CLI own binding and existing settlement outer, full fresh refs immediately before issuance/index group; preserve real-clock/no backfill/no forced transaction. |
| T | `settle-research-mainline.mjs` | F35 currently has NO settlement lock: new-profile write branch must join SAME existing shared settlement-lock namespace before final source leaf and locked index revalidation; retain legacy API/math/price validation/idempotency. |
| T | `compute-verdicts.mjs` | Separate --write verdict and --sync-scoring-population final leaves using own issuance B, not current ambient binding. Exact old financial outputs and price checks. |
| R | `prepare-friday-release.mjs` | Guard each promotion/disposition/receipt canonical write group inside existing card writer; source leaf not around whole prepareFridayRelease (freezeRunner and comparison spawnSync wait). Pass B to actual child; fresh again for final FROZEN receipt. |
| R | `freeze-published-calls.mjs` | Real CLI accepts explicit binding/fixture root only in new branch; source leaf after all browser awaits and immediately before published-calls write. Downstream selection issuance gets its own final leaf. |
| R | `selection-validation.mjs` | Direct freeze and write-report each own final source leaf, preserve old API/result/clock and SOURCE/M1/Permit boundary. No diagnostic reclassification of canonical writes. |
| M | `promote-audience-brief.mjs` | Existing checkpoint outer then leaf around synchronous canonical promotion, consumed ownership and source/target B checks. |
| M | `promote-friday-events.mjs` | Existing event writer ownership then leaf for canonical pair plus source companion, all C04 exact original checks retained. |
| M | `lib/audience-brief-revision.mjs` | Keep durable revision cap/accepted lineage; guard accepted revision record and pointer at final writes. Source drift never refunds/rebuys cap. |
| R | `run-podcast-card-job.mjs` | C06 actual model accounting retained; state and budget groups fresh; exec/runChild guard at actual model/CLI spawn. Import/await promotion API before leaf, then synchronous promoteFridayCompanionCandidate call within leaf. |
| X | `run-podcast-delivery-job.mjs` | Fresh budget, state, adoption, delivery receipt writes. F26 every actual Notion .call via fixed guarded synchronous initiation adapter, every save via fresh persist, final blocks append included; waits outside leaf. Critical source error rethrows before retry/fork/NOTION_FAILED writes. |
| X | `lib/podcast-web-session.mjs` | Actual packet write, context/blob/subject write, O_EXCL reservation, derived/receipt/journal append groups all require own B/G before mutation, preserve normal shared r0/r1 budget/authority. Final journal append not exempt. |
| K | `lib/run-child.mjs` | Opt-in synchronous startGuard thunk invoked inside Promise executor around actual spawn + synchronous onSpawn bookkeeping only. No await under leaf; all old no-guard behavior unchanged. No cached guard token. |
| S | `promote-draft.mjs` | MISSING real F05 writer: retain checker execFileSync outside leaf, then re-read/check exact payload and companion under fresh leaf at renameSync. Explicit bound fixture-root CLI, old API unchanged, no check-then-shell-rename gap. |
| M | `collect-candidate-financials.mjs` | MISSING direct writable CLI/export: before fetch/write refuse canonical bound target without valid governed source port; F13 uses isolated attempt output root and wrapper promotion. Root-aware guard only; do NOT alter financial fetch/calculation/raw format or generic writeJsonAtomic API. |

新 `podcast/tools/lib/calendar-source-binding.mjs` 僅K ownership。`lib/recording-market-pack.mjs`、`lib/podcast-author-context.mjs`仍readonly；F13在normal wrapper/真financial port解，不擴改其他asyncproducer。C04/C06/C08/C11/currentC14/source-freeze原契約不退，其他source和canonicalpolicy/annual/registry/nativeSOURCE/M1均不准順手修改。

## 5. K首票接口與正常／負例的必要界線

現partial定位（未接受）：

- `lib/calendar-source-binding.mjs` 13570B SHA256 `67164c911654cd0419d85dd488e5bc567ef8adda196073de10a8aae73de1bfba`。
- `lib/run-child.mjs` 2730B SHA256 `9469558b6460caa540b2d76f885bbadf47bb5734c859d776106eaddabfba2728`。
- 候選export：`canonicalCalendarJson`、`compareCalendarInstants`、`appendCalendarYearView`、`readCalendarYearView`、`appendCalendarBinding`、`readCalendarBinding`、`refreshCalendarSource`、`isVerifiedCalendarSource`、`withFreshCalendarBinding`、`verifyForwardCalendarSource`。這只是candidate API inventory；K須依已採設計驗證／修正，之後才pin共同API。
- K固定輸入應涵蓋 physical root/path、expectedG、完整 B ref triple、episode/date/purpose、caller需求範圍與cutoff；私有reader brand/deepfreeze不可外部JSON重建。新錯誤須typed且critical，不可降OPTIONAL/CASH/MISSED/retry。實際export拼法由K真作者收斂後封，不讓下游猜。
- 原outerlock→同physical bank sourceleaf；leaf內重新讀全部必要ref/bytes/identity/authority再同步effect。禁止sourceleaf內await model/CLI/browser/Notion、asynccallback、spawnSync等等待；actualspawn及固定Notion adapter只同步啟動、bookkeeping完即釋放，等待後每write另取freshleaf。
- Appendix G的必要refs/receipts無論本次B是否命中10/23都fresh。Append/create-only/identicalnoop/previousG及B/episode pin在相同序列化界線，不能只在取lock前驗一次，也不能用brand當lease。

K正常證據：真calendar CLI在安全fixture root只讀官方五原件／extraction+retrieval+authority receipts，建立可readback的closed YearViewG、B與episodepin；canonical寫入再read須過、identical noop不改bytes。G hash含profile/year/scope/source_as_of/inventory/annualref/真10/23fact與全部refs。正常 effect確實發生，與drift拒絕配對。

K負例至少保root/path/symlink/ancestor、expectedG、B triple bytes/path/SHA、raw/text/receipt/registry/policy/authority drift、crossroot/crossepisode/sourcepurpose/範圍/時序、relabel/Gnull/空annual-only、lock等待後漂移；每真protectedgroup依原matrix擴兩OS，不以此列表取代matrix。

V正常P1：10/30 forward STOCK→原11/02..06 sessions→entry11/02 exit11/06、`applied_exceptions=[]`；原job/signatures/decision/issuance/checker必走，policy仍原v3。不手造acceptedissuance或brief跳掉producer。M接同P1直到research→writing→freeze/context、下游consumer讀同B/G。另knownfacts歷史resolver證10/23閉市令exit10/22，不能因此把10/24原件倒灌10/16發行。全normalchain完才有P1完整positive。

兩issuer publication固定date-only/atnull；TWSE retrieval `2026-10-24T01:55:00.844667+00:00`、TPEx `2026-10-24T01:54:05.494118+00:00`原字串與真receiptpins不截早、不補時分。G source_as_of `2026-10-24T01:58:52.525577+00:00`；profile為 `TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1`。caller需求聯集⊆B.range⊆G.scope，原policywindow分層；availability/profile採用/Bbound≤cutoff≤decision≤issuance。年度scope不代表未來官方complete，仍不造未來閉市。

## 6. 43義務／90最低groups的無遺漏交接

下表group數只是原sealed最低effect分類，**不是cases、不是coverage**。每行的每group都要normalpositive +兩OSprocessnegative，actualstage/batch/phase/send/save/resume/catch必展開。跨包共用runChild只在K改sharedAPI；各normalcaller仍由其owner補port和證據，不能把一個helper spawn當F21/F24/F32/F43全過。

| 義務 | 包 | 最低groups | 真caller |
|---|---|---:|---|
| F01 | K | 1 | mainline preflight → calendar CLI --write → forward append |
| F02 | K | 1 | calendar CLI --write → binding creation |
| F03 | K | 1 | calendar producer → episode fixed binding pin |
| F04 | S | 1 | post-close → collect-market-pack → writeMarketPackDraft |
| F05 | S | 1 | post-close checker → canonical market pack promotion |
| F06 | S | 3 | preclose/postclose/late → editorial collector commitPreparedSnapshot |
| F07 | S | 2 | run-slot → actual Python scanner start |
| F08 | S | 6 | run-slot scanner result → scan promotion |
| F09 | S | 1 | prepare-reveal-inputs → definition lock |
| F10 | M | 1 | author/checkpoint → promote-audience-brief |
| F11 | M | 1 | handoff → promote-friday-events |
| F12 | M | 2 | delivery → accepted audience revision |
| F13 | M | 6 | handoff → prepare-cowork-materials normal CLI |
| F14 | M | 1 | handoff → build research brief |
| F15 | M | 1 | handoff → build writing brief |
| F16 | M | 2 | author job authorContext object → parent atomic(contextPath), then brief/prompt atomic |
| F17 | M | 2 | author → freezeResearchSources → method snapshots/source freeze |
| F18 | M | 4 | author stage → budget/attempt/state persist |
| F19 | M | 1 | author runAuthorChild → actual spawn |
| F20 | R | 4 | card job → budget/attempt/state persist |
| F21 | R | 1 | card job → runChild actual model/CLI start |
| F22 | R | 2 | card job → reviewed candidate canonical promotion |
| F23 | X | 4 | delivery → budget/attempt/state persist |
| F24 | X | 1 | delivery → runChild actual model/CLI start |
| F25 | X | 4 | delivery → recording-ready/adoption |
| F26 | X | 7 | delivery → external dispatch initiation |
| F27 | X | 2 | web normal source → packet export |
| F28 | X | 2 | web raw3 → context/subject creation |
| F29 | X | 2 | web raw3 → O_EXCL reservation budget |
| F30 | X | 3 | web raw3 → derived outputs/receipt commit |
| F31 | V | 4 | mainline job → stage/state/budget local persist |
| F32 | V | 1 | mainline launcherModelRunner → runChild actual spawn |
| F33 | V | 1 | mainline commitIssuance → journal/issuance/index |
| F34 | T | 1 | record-research-mainline-missed direct CLI |
| F35 | T | 1 | settle-research-mainline direct CLI |
| F36 | T | 1 | compute-verdicts --write |
| F37 | T | 1 | compute-verdicts --sync-scoring-population |
| F38 | R | 3 | prepare-friday-release promote |
| F39 | R | 1 | freeze-published-calls real CLI after browser preflight |
| F40 | R | 2 | selection-validation --freeze/direct or freeze caller |
| F41 | R | 1 | selection-validation report writer |
| F42 | S | 1 | post-close operational witness publish |
| F43 | S | 2 | run-podcast-release-job → actual release child start |

各包最低groups：K=3, V=6, M=21, S=17, T=4, R=14, X=25；合計90。每group完整ID/effect/positive/negative/evidence要求仍逐項讀原 `fence-effect-groups-draft.json`，不可只依此數字執行。

特別不可漏：F05 checker等待外、rename前fresh；F07保同步舊runSlot與新guardedasync分流；F13四stage與financial direct guard；F16真parentcontext寫入；F19author自己的directspawn；F26每Notioncall/save/finalappend/錯誤catch；F30最後journal；F35新branch真join既有settlementnamespace；F38等待外各receipt另fresh；F43同步舊API與async新API分流。原C14RAW_FIRST消耗後retry先no-write，不為sourcefencing強迫重解析baseline或重寫。

## 7. 後續收件與最終Done（未授權執行）

每包先核真native READY/full.diff/作者原件/source seal、scope與protected exact，再跑該包必要Node24focused/真normalcaller和全部所屬兩OSphasecases；保完整argv/runtime/start/exit/stdout/stderr與來源pins，沒有證據如實缺件。原六例Node22只歷史partial，不折算Node24或未知cost。

原v3 `test-plan-draft.json` 的43file union/原始argv保留；當全S2source真正齊備、候選seal與依賴完整後，由root決定一次同tree必要去重union。現在不跑。Final須43row所有actualgroups＋完整合法normalSTOCKproducer→issuance/checker→materials/research/writing/freeze/context及其主要consumer、歷史反例、legacyAPI/v1-v3/consumedfreeze/C04/C06/C08/C11/C14守門都保，原Pi工程accept及root採用。部件綠燈、AUTHORITY_REQUIRED安全拒、非金融profile、Gnull annual-only或helper測試均不能關fullDone。

已知canonicalVM/Fridayclosure缺module/stalepins由root既有C14機械合版責任處理；若後續真focused遇阻，保exactmodule/caller/error交root，不改manifest/runtime lists超本票、不stub／放寬assert。此次沒有43union執行，因此不聲稱這個已知限制曾擋作者。

Rollback：任何新票不符其固定allowlist或normal/effectDoD就拒收，保native原件；root acceptedbase不採。現partial繼續保持index tree/full.diff可定位、0adoption，不能由controller私補source或把其改名成acceptedcore。後續新source/ref/Cloud/Pi/WT仍待root另RELEASE，本文件不行使該權限。

# LOCAL_SYNTHETIC 正常 fixture 建置路徑（唯讀、0 執行）

**結論：可以依原規則建立；不需要新增 P/Q owner 金融裁示。** 最穩路徑是空的隔離 fixture index＋原 policy/authority bytes，透過原 `recordMissedIssuance` 逐週建 seq1→8 的 MISSED 終局；4 後、8 後各建立一份全新的 synthetic KEEP review，經原 review/signoff/index validators 與真 file checker。最後10/30 seq9仍走正常 STOCK job 全鏈，不能用前八週 MISSED 冒 P1。這是可施工的 source-read 結論，**未跑任何 constructor、validator、test 或產品 CLI，沒有 GREEN receipt**。

關鍵限定：現有 review 端只有公開 validators＋測試 fixture constructors，**沒有找到 mainline review producer/builder CLI 或 durable writer**。因此不能聲稱「呼叫正常 review writer」；review 是本人已允許的 LOCAL_SYNTHETIC 測試輸出，fixture assembler 依正常 schema/ref 組裝並走真 validators/checker。若未來要求 production review writer，屬另一個具名缺件，不能借此文件宣告存在。

基底84ee，原 primer/readback 原 bytes 保留。本次僅新增此說明；未改 source/fixture/WT/refs，未跑 tests/Cloud/Pi/CI/network。K 仍 `PENDING_K_ENGINEERING_ACCEPTANCE`，不猜其 API。

## 1. 為何不直接 clone canonical index 當完整 fixture

fresh 84ee index 只有週seq1..6與review1–4；直接 issuance/settlement refs 除 seq6 外逐 SHA 符合。seq6 指向 `ep62/research-mainline-shadow-settlement.json`，預期 SHA `523851a29973cce1c2dd8bc25072d53bb85bd6d72f5b84e383bdb1c458202099`，但工作檔與 `git ls-tree 84ee -- <path>` 均無此檔。這不是缺新的金融裁示，也不能拿新合成檔冒該舊 hash 原件。

可在隔離 synthetic fixture 只保已核實前5週、再以原API重建6→8；但此方案還攜帶原歷史 STOCK/price/raw/source/ref 閉包，不是本次最小前置。**推薦從獨立空 fixture 建完整1→8**，保原 sequence/effective_from，全部由同正常 MISSED API生成，不碰 canonical 歷史。這與既有 `record-research-mainline-missed.test.mjs:18–31` 的空 index constructor 同類：`entries:[]`、`reviews:[]`，而非手寫 accepted issuance 或刪正式 review。`strategy:1458–1488` 允許無 PILOT 的空 index，weekly從1連續，不能直接從7起。

本推薦路線不用複製原歷史 accepted issuance/settlement 或 review1–4 後改標；原正式資料留原地。後續 fixture 文件必明示 LOCAL_SYNTHETIC、用途/clock/episode labels，不稱原正式歷史。

## 2. 現有正常入口與必要 gates

| API／constructor anchor（全 podcast/tools） | 實際能力與限制 |
| --- | --- |
| `record-research-mainline-missed.mjs:31` `recordMissedIssuance({podcastDir,episode,reason,now,write})` | 真 public durable MISSED producer。`:37–42` registry Friday＋now晚於selection截止；`:47–55` index/原policy完整lineage/current SHA；`:57` 無既有entry/issuance/settlement；`:59–62` weekly.length+1、自v1 effective_from逐週；`:67–76` effective v2/v3 要episode annual原bytes→真parser→有合法nextweek window。 |
| 同檔 `:78–103` | 用 `validateResearchMainlineSettlement` 生成 no-issuance終局、計actual SHA、push真next entry、`validateResearchMainlineIndex`；write分支取既有 settlement lock，recheck registry/policy/calendar/index、wx settlement→temp index→rename，不偷鎖、不覆舊。 |
| 同檔 CLI `:109–115` | `node podcast/tools/record-research-mainline-missed.mjs ep<N> --reason <text> [--write]`；CLI root固定 import位置、clock真now，**沒有 `--podcast-dir`/`--now`**。隔離 fixture應import public API傳明確root，不在本 checkout執行這條writer。 |
| `strategy:1503` `validateResearchMainlineSignoff` | closed 4頂層fields、兩reviewer、三維各精確10與LGTM、nonempty statement、range精確4且與review一致。沒有owner-ruling/owner-signature欄位或native模型 provenance驗證。 |
| `strategy:1547` `validateResearchMainlineReview` | closed review schema；給真entries/maps時驗4 terminal、ordered exact refs、重算metrics、policy lineage、review time。不可只不帶context作schema綠。 |
| `strategy:1798` `enforceResearchMainlineFourWeekReview` | 第5/9筆即使MISSED仍要求前4週合法indexed review；有下一issuance時review必早於issued_at。MISSED不是四週檢討豁免。 |
| `check-research-mainline-strategy.mjs:185` `checkResearchMainlineStrategyState(root,ep)` | 真同步file reader，載原policy lineage、全index artifact bytes/hash/schema、4 review evidence refs、signoff、cadence；`:353–383` terminal＋registry/slot gating。不mock此函式。 |

MISSED輸出完整形狀由 producer保：`contract_version/strategy_id/episode/cohort_kind=WEEKLY/sequence/settled_at/issuance_ref=null/price_evidence_ref=null/status=MISSED_ISSUANCE/window=null/results=[]/reason/source_refs=[]`。`strategy:1258–1276` 明確允許此 no-issuance process status，與 CASH不同。**不需要股價、成交、breadth 或任何10/23市場列**。

## 3. 推薦逐步序列與 clock

隔離 root 可沿既有 test `tree(t)`/空index constructor，建立全新目錄。只複製原 v1/v2/v3 policy、兩 amendment authority 的原 bytes；active_policy_ref指原v3 exactref。初始 registry 是合成的獨立 JSON，episode labels 用下表正常數值與Friday，不接正式registry。先在fixture setup建立這些前置，不把它們稱真發行結果。

| sequence | synthetic episode label | selection_date | effective原版本 |
| --- | --- | --- | --- |
| 1 | ep52 | 2026-09-04 | v1 |
| 2 | ep54 | 2026-09-11 | v1 |
| 3 | ep56 | 2026-09-18 | v1 |
| 4 | ep58 | 2026-09-25 | v2 |
| 5 | ep60 | 2026-10-02 | v3 |
| 6 | ep62 | 2026-10-09 | v3 |
| 7 | ep64 | 2026-10-16 | v3 |
| 8 | ep66 | 2026-10-23 | v3 |
| 9目標 | ep68 | 2026-10-30 | 原v3 policy＋待V/K接受的新工程表示 |

labels只用於隔離fixture，不宣告真ep68已排程。各row `slot_type:'fri'`、`air_date`如表；seq9時active_episode指其本身。`lineage:98–105` 按episode數值ANDselection date挑effective版本，不重設根9/4。`recordMissed :59–62` 及 `validateIndex :1483–1488` 真驗序列，不能直接手填entries7/8。

步驟：

1. seed空index及exactpolicy/authority；為seq4..8各episode的 `research-mainline-trading-calendar-<selection>.json` 複製**不改bytes**的既有 official annual fixture。seq1..3 v1不需annual；每次MISSED仍真parse/resolve。registry不對這些前歷史episode建立新forward B/companion，不假冒新profile。
2. 在建置當下，以真now逐次呼叫 `recordMissedIssuance(...write:true)` 生成seq1..4；每次reason明示「LOCAL_SYNTHETIC，deadline後無issuance，非事前CASH」。preview可先讀，但只有write產出的ref與實檔作後續輸入。各stage以真checker回讀目前episode。
3. 第4筆後，取**真實較晚時間**建全新review1–4及其四evidence檔；validators＋真checker閉合後才進第5筆。不是使用已存在review改日期/range。
4. 同API生成seq5..8，特別seq7/8不發CASH、不造issuance、不造10/23行情；再建全新review5–8與四份不同角色evidence檔，真validators＋checker閉合。
5. 驗證index sequences exactly1..8、所有settlement refs current bytes、兩reviews仍在；再準備seq9的正常STOCK資料與K producer輸出，不手寫第9 entry。

**不能用未來now預記MISSED。** checker `:136–154` 的 `assertNoIssuanceTerminalTiming` 用**真 `Date.now()`**，要 `realNow > selection 23:59:59.999+08` 且 `cutoff < settled_at <= realNow`，ep58+還驗registry air_date與index selection及Friday。故推薦所有前8筆在本次fixture建置真時鐘記錄（當前10/24已過10/23截止），不倒填每週、也不填10/30/31；reviewed_at取該組最後settlement後真實時間。若同毫秒，fixture conductor須等真clock前進後取樣，不偽增未來timestamp。這是描述後續實作，**本次沒有等待或呼叫任何producer**。

最後future P1只用既有 job `now` 注入10/30的fixture clock，**不全域mock Date、不改checker**。如此舊MISSED settled_at仍≤checker真now，兩review真時間早於10/30 issued_at。記錄兩種clock分層；writer CLI仍禁 `--now`，future localfixture走JS API，不加新CLI豁免。

annual舊API在seq7可能只認original annual，不足聲稱已吸收10/23臨時closure；這裡只用它驗「該週有可執行window」以生成 `window:null` 的程序性MISSED，沒有把10/23當實際成交／價格日輸出，也不把它當10/16合法STOCK發行。最終seq9正常forward必另走接受後K G/B/fullrefs，不能以此legacy前歷史代替。

## 4. Review 的精確 constructor contract

現成pure fixture constructors：`research-mainline-strategy.test.mjs:727` `reviewFixture(entries)`、`:766` `signoffFixture()`；它們不是exported production writer，內部fakeH只適合pure tests，不能複製fake hashes到正常file checker。新的fixture conductor必從**實際producer輸出檔**計SHA，組新review，並用原API驗證。

review頂層精確9 fields：`contract_version, strategy_id, reviewed_at, range, policy_ref, settlement_refs, review_evidence_refs, metrics, decision`。

- contract `research-mainline-shadow-review-v1`、strategy `research-mainline-shadow-v1`。
- range `{start_sequence:5,end_sequence:8,settled_weekly_count:4}`（另組為1..4）；settlement_refs精確等於該4 entries依sequence排序的settlement_ref，不能換原1–4 ref或只改range。
- policy_ref綁原有效policy bytes/version；5–8用原v3，1–4可用原v1作原base。`strategy:1750–1768` 若有issuance還須沿AMENDMENT回到review policy；此推薦四MISSED沒有issuance，但真policy ref仍須file checker載入，不用任意JSON代替。
- evidence有且僅 `codex_memo, claude_memo, mutual_review, signoff`；每個都是 `{path,sha256}`。對5–8新建 `data/strategy-evaluation/reviews/research-mainline-{codex,claude,mutual}-0005-0008-<真建置日>.md` 及 `research-mainline-signoff-0005-0008-<真建置日>.json`；1–4另寫新檔。`strategy:108–113/1585–1606` role-specific pattern、四路不同path且不同SHA，`checker:325–337` 每份真bytes/JSON readback。
- 四份內容都明示LOCAL_SYNTHETIC；md各角色不同內容，signoff statement明示fixture reviewer role，**不表示真模型完成審查或owner批准**。閉schema不塞新 `synthetic` key；用允許的summary/rationale/statement與fixture外層標示分層。
- signoff精確頂層 `contract_version, strategy_id, range, reviewers`；contract `research-mainline-shadow-review-signoff-v1`；reviewers恰 `codex`/`claude`，各只有 `correctness:10,regression_safety:10,coverage:10,decision:'LGTM',statement:<非空synthetic聲明>`。range與review相同。不借真owner身分、不請新owner簽、不降低三維門檻。
- 本路線每組4 MISSED，metrics必依實物重算：`cohorts_missed_issuance:4`，其餘closed_positions/closed_cash/void_calendar/void_source各0；stock_calls/large_hits/hits/ties/misses各0；win_rate_pct=null；win_rate_basis=`all_stock_calls_in_denominator_including_ties`；summary非空。完整metrics有13 fields，不能刪zero欄位。
- decision精確 `{action:'KEEP',rationale:<非空>,next_policy_ref:null,effective_from:null,retroactive:false}`；**不用REVISE**，不建policy-v4或新amendment。

先以完整entries/settlementsByPath/issuancesByPath/policiesByPath/calendarsByIssuancePath等context呼叫原 `validateResearchMainlineReview`，以review context呼叫原 `validateResearchMainlineSignoff`。fixture assembler把新review實檔SHA註入index.reviews新row `{start_sequence,end_sequence,review_ref}`，保既有另一組；跑 `validateResearchMainlineIndex` 再真checker讀整個root。這個index.reviews接線是測試fixture metadata組裝，**不是虛構有production review writer，也不是手寫accepted issuance/index第9結果**。

`:1682–1769` 真review驗4 exact terminal refs、重算每個metric、reviewed_at>該組latest settled_at；`:1798–1860` 第5/9筆都必有前組review，next issuance還要求reviewed_at<issued_at。在4/8時主動建review，不能等第9已寫才補。保原missing-review／bad-score／shared-path/SHA／wrong-ref／late-review負例；新增synthetic正例不覆蓋它們。

## 5. CASH 替代路徑為何可選但不採作最小前歷史

原 `runResearchMainlineJob` 可以正常CASH：`run-research-mainline-job.test.mjs:186/207/251` 的week1/ep52Models展示正常memos/proposal/mutual→job buildIssuance→commit/check/readback，不能手寫finalissuance。CASH也須候選池、來源、兩memo／互審／原時窗與簽名。

結算用export `settleResearchMainline({podcastDir,revealEpisode,now,write})`（`settle-research-mainline.mjs:323`）；reveal `definition-lock.json.episode`須大寫reveal episode、`scoring_population.source_episode`小於reveal，index已有frozen issuance、currentSHA/identity/calendar全過；`:75–81` 等exit日14:00+08。CASH `buildSettlement:262` 自然產CLOSED_CASH、price_evidence_ref=null、results=[]，`:413–425` stockIds空不載priceEvidence。CLI `:483`只有 `<reveal-episode> [--write]`，fixture用JS API傳root/clock。

CASH因此不需要10/23價格，但需更多normal job與reveal前置，且不能截止後補發CASH。MISSED在截止後正當記錄程序失敗，直接以原producer建立terminal，不需要再調settle（`:369` 已terminal則ALREADY_SETTLED）。故此路線用MISSED最窄；沒有把最後P1 STOCK換成CASH或MISSED。

## 6. 最後10/30 seq9必須保留的正常 STOCK 鏈

前8週全terminal＋兩review只是輸入前置；10/30仍要K接受後正常official G/B（FORWARD_ISSUANCE、五refs/availability/profile/range/cutoff、非Gnull）、原v3 closed compatibility、11/02entry/11/06exit、applied_exceptions=[]。K API、transport及typederror仍PENDING，不在此造簽章或helper。

正常job入口 `lib/research-mainline-job.mjs:610`、stage keys`:51`、`loadDecisionInputs:352`、`buildIssuance:510`、`commitIssuance:935`；CLI `run-research-mainline-job:99`仍沿原launcher。fixture modelRunner只能以明示synthetic party各自輸出stage材料，讓**真job**採用並生成最終issuance/journal/index，不直接呼叫buildIssuance造final FROZEN替代commit。

proposal closed keys是 `contract_version,strategy_id,episode,selection_date,evidence_as_of,calls,source_refs`，proposal v0、episode/date與seq9一致；source refs只有 `{role,path,sha256}`，允許MAINLINE/UNIVERSE/CATALYST/PEER/MARKET/CHIP，恰一個UNIVERSE位於該集固定路徑、每份真bytes。memo/mutual/calendar roles由job釘，不能proposal代簽。candidate_universe是原closed9fields、coverage/至少2候選與deep-dive/當週discovery-window，原STOCK validator全部規則保。

`strategy:1140` STOCK最終required roles：MAINLINE/UNIVERSE/CATALYST/PEER/MARKET/CODEX_MEMO/CLAUDE_MEMO/MUTUAL_REVIEW，first-trading-day另CALENDAR；job補這三party refs與calendar，不能預放placeholder當final。`loadDecisionInputs:403` placeholder只作mutual前trial validator，final必真SHA。own-party mutual簽名用真proposal bytes SHA；Claude stage只能寫自己append，Codex stage只加自己append。`job:449–508/777–789` 驗prefix bytes、恰1 own sign、matching proposalSHA、stage/outputSHA；`ep52Models:207–225`是可重用的測試runner模式，fixture簽名**不是P/Q ownerauthority，也不是實際Cloud/Claude審查收據**。

正常成功首輪是5 stages（兩memo、proposal、兩mutual），拒簽再3 r2；所有8 keys的既有負例、2 attempts、1 revision、16:30≤spawn<23:00／final23:59:59.999保。fixture注入10/30的合法時計且source bound/cutoff/decision/issued順序真過；authority recorded_at<issuance。真checker/readback/COMMITTED由原job執行。需要M的freeze仍等後包，不以本fixture局部宣告full S2/native。

## 7. 不可合成的權威與本次缺件判定

原 `loadResearchMainlinePolicyLineage:57–94` currentSHA/BASE/AMENDMENT/authority與 `validateResearchMainlineAmendmentAuthority:646–722` 精確驗ruling來源、原話歸屬、amended_fields實際差、effective_from、recorded_at；checker `:243` 真issuance晚於effective authority登錄。這些原件不重寫、不重新簽、不改日期/經濟門檻。原owner P/Q authority存在且fresh bytes吻合84ee（pins下列）；**未發現 KEEP review API另要求不可合成的新owner authority/原始簽章**，不能籠統以缺5–8 review判不可造fixture。

可合成的是本人已允許的隔離registry/source/terminal fixture、review role文字/signoff輸出、modelRunner各stage材料；必真走相應producer/validators/checker，不冒真金融裁示/production history/native evidence。未解的是K工程API與接受後source binding接線，不是要求本人再批准policy。若未來同candidate實跑暴露其他真gate，保原RED及exactcode/資料，不能修改guard或補假10/23行情湊綠。

## 8. Fresh pins（84ee原bytes；本次只讀）

以下每項工作bytes等於 `git show 84ee:<path>`，完整SHA供後票重讀；原五個V source pins沿既有readback，不另造版本。

| repo path | bytes | SHA256 |
| --- | ---: | --- |
| `podcast/data/strategy-evaluation/research-mainline-shadow-policy-v1.json` | 1285 | `43f188b3947675874fe4c286285675228f42fa2b7d345efe8eebd2e0530b5307` |
| `podcast/data/strategy-evaluation/research-mainline-shadow-policy-v2.json` | 2091 | `d19777d657edf76452ca4d3b86215a7951ad2d5b826743d245b61d6315cfa171` |
| `podcast/data/strategy-evaluation/research-mainline-shadow-policy-v3.json` | 2156 | `17d2f226b121c23360c6b818adecb4ba28f778eb118d407f9d4256f37264db84` |
| `podcast/data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json` | 1404 | `d5e4054f31723d0c8c2f78f03a6535b8f1e2343b3143fed72b4f1605cc95e3d1` |
| `podcast/data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json` | 1336 | `dcbc7c5460c25a2e77485a6deae3170e369c4b8f9aaa0ee73b8d2ad502aeadb1` |
| `podcast/tools/fixtures/research-mainline/twse-holiday-schedule-2026.json` | 3774 | `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117` |
| `podcast/tools/record-research-mainline-missed.mjs` | 7640 | `1179e9b5f27231cb8f1b537fa01ba877d9a1d7188f736676aec772fc211f185b` |
| `podcast/tools/settle-research-mainline.mjs` | 19896 | `783085f2ecc9628129ecdfb0017d1e7bfe01276fe27071a85db0957e3a480c6f` |

本次採用資料／演算法僅為上列source精確閱讀；無test執行、無生新fixture/issuance/review、無Cloud/Pi/native結論。既有primer與readback兩SHA前後相同，prepared-closure原件未觸及。

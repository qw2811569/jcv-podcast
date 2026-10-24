# V 五 source 金融 v4：唯讀施工前置

狀態：`PENDING_K_ENGINEERING_ACCEPTANCE`。這是既有 K/V/S/M/T/R/X 分界下的窄票準備，不是新設計或 release。根 accepted HEAD 固定 `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；五檔工作 bytes、Git blob 與 sealed scope 均吻合，逐檔 pin 見唯一附檔 `readback.json`。S2 大票 INCOMPLETE 已由 root REJECT、0 採用，43 union 未跑；partial binding/run-child 不作已接受 API。

本次只寫本目錄兩份小文件，未改 source、policy、registry、fixture、refs、prepared-closure 原件，未跑產品測試／Cloud／Pi／CI／VM／network。graph `jcv-podcast-temp-review` generation `2026-10-07T03:37:38Z` 對五檔與兩個 direct tests 均為 tools excluded/not_tracked；結論來自精確原檔 read/rg，未 reindex。

## 權威與 ownership

以下路徑均以 repo root 為起點：

- 執行分界：`podcast/review/system-completion-2026-10-24/C02-S2-root-dispatch/controller/continuation-boundary.md`，特別是 V 五檔表、共同 API／鎖序、normal P1 與 F31–F33。
- 原 Pi 採設計：`podcast/review/system-completion-2026-10-24/C02-S2-pi-design-v2/report.md:71`（closed compatibility）、`:103`（隔離 future fixture）、`:146`（既有 settlement lock）、`:150`（pure checker）。不再設計審。
- 04:30 YearG 澄清：`podcast/review/system-completion-2026-10-24/C02-S2-forward-profile-clarification/clarification.md`。
- sealed hunk／原34 modifiable：`podcast/review/system-completion-2026-10-24/C02-S2-work-order/v3-dispatch/source-scope-draft.json`。
- 原 row／group 義務：同目錄 `fence-effect-groups-draft.json` 的 F31/F32/F33；測試集合看 `test-plan-draft.json`。本文件不以最低6 groups 冒充6 cases 或完整覆蓋。

V 僅 owns 下列五個 production source（均 `podcast/tools/`）；原 scope 的兩個 direct tests 可在之後具名窄工單內承接，不授權現在編輯：

| source | 最小 hunk／真接點 |
| --- | --- |
| `lib/research-mainline-job.mjs` | inspect/context→stage/state/budget→真 model start→decision/issuance-v4→既有 commitIssuance；所有 resume、catch、stop 持久寫口都展開。 |
| `run-research-mainline-job.mjs` | CLI/normal writer/context 傳遞與 launcherModelRunner→runChild 真 spawn；保原 launcher、排程、deadline 及只讀 `--now` 限制。 |
| `lib/research-mainline-strategy.mjs` | v4 closed schema／原 v3 policy closed compatibility／真 calendar_source；保 v1–v3 closed keys、經濟與舊 annual branded parser。 |
| `lib/research-mainline-lineage.mjs` | own issuance B/G 同 physical root、原 effective policy/authority 全 lineage，reader 不另取 leaf。 |
| `check-research-mainline-strategy.mjs` | 真 index→issuance→lineage→calendar_source→完整原 validator/source_refs/universe/readback；同步純 reader，不用 CLI 取代。 |

K owns new binding、calendar producer／preflight trigger／closure witness／run-child。它們不在 V 五檔內。S source 與這五檔互斥；K 真工程接受且 root 另 release 後才能平行，V 不私建第二套品牌、binding、error 或 lock protocol。後包需要共同 API 改動就交 K owner 重封，不能在 V 偽裝既已接受。

## K handoff：尚未接受的精確依賴

目前只釘需求，不編函式簽章、參數名、錯誤 code 或 owner approval：

1. 正常 official producer 建年度 YearView G、FORWARD_ISSUANCE B、episode 固定 pin；private provenance 來自正常 root，stage copy 不是權威。須給 K 接受後的 API/source/test pins 與真 normal append→read／noop receipts。
2. 真 root／episode／selection／policy lineage／range-demand union 與已 bound target 缺 companion 的拒絕規則；不能靠省略 flag 跳回 legacy、latest discovery 或 ambient 新 B。
3. fresh full-read：annual、TWSE raw/text、TPEx raw/text 全五 refs，含 availability/precision/retrieval/extraction/authority receipts、registry/consumer pins；B/G 要同原 source/root。lock 非 lease，不 steal。
4. 同 physical `${bundleRoot}.lock`，episode job→既有 settlement（提交時）→source leaf 最後；leaf 僅同步下一 effect，所有 await／runner 等待在外。read-only lineage/checker 不 nested leaf，不公開 bypass boolean。
5. actual startGuard 必須涵蓋真正 spawn syscall＋同步 onSpawn bookkeeping；不可只在 async modelRunner 呼叫前驗一次。job `:759` onSpawn 目前會 writeState，故 K 必須釐清它在 leaf 的位置，V 不能在已有 leaf callback 再取同 leaf。
6. typed source-invalid errors 如何識別及原樣傳播，必須先於 business state/retry/restore/final journal writes；只允許明列診斷／own-lock cleanup。不能被 generic catch 改成 MODEL/RUNNER/ISSUANCE business failure。

以上全部 `PENDING_K_ENGINEERING_ACCEPTANCE`。不借已拒大票的 candidate exports、微型測試或 API inventory 作完成證據。

## 真路徑與 hunk anchors（84ee）

### Preflight、CLI、state identity

`lib/research-mainline-job.mjs:126` inspect 是純讀；`:135` registry parse catch、`:149` index/lineage catch、`:166` 已發行／terminal/journal shortcut、`:198` sequence、`:211` annual calendar/window、`:241` 四週回顧、`:250` previous checker、`:255` window_key 是需要明確 thread B/G 的真入口。已 bound target 缺參數或 companion 不能從 ALREADY_*／legacy shortcut 漏過；原 state 的 identity/retry/spend 不可因更換 window_key 被重買。

`run-research-mainline-job.mjs:29` parseArgs 保 `--check`/`--dry-run`/`--check-inputs` readonly、`:43` writer 禁 `--now`、`:77` scheduled Friday/16:30/registry same-day gates；`:99` 正常呼叫 job。fixture 的 injected clock 走既有 JS 測試入口，不為 future fixture 放寬正式 CLI。

`job:105` 真 state/journal 在 `data/mainline-jobs/<episode>/`；`:555` writeState 走 `:99` atomic temporary wx→rename，且 updated_at 目前用 real Date，不可把它誤稱全是注入 clock。`:610` job 有 injected now/modelRunner/checker，`:627–639` job dir/lock/owner 與 own cleanup、`:648–666` journal recovery／rolled-back rename／state window drift/runs history 也要逐口納入；source-invalid 先拒 business recovery state。

### 八個 stage、retry/resume 與實際 effect

`job:51–60` 實際 keys：`codex_memo`、`claude_memo`、`claude_proposal`、`claude_mutual`、`codex_mutual`、`claude_proposal_r2`、`claude_mutual_r2`、`codex_mutual_r2`。首輪5、拒簽可再3；sealed row 的歷史 six-stage 字樣不能縮減這八口。`:42–45` 原每 stage 最多2 attempts、最多1 revision、台北16:30≤spawn<23:00，23:00後只 assemble、23:59:59.999 最終截止，全保。

| anchors（job） | 真 port／分支 | group |
| --- | --- | --- |
| `:583`、`:736–738` | 每 stage brief dir／prompt write；目前 brief 引導 canonical outputs，新分支產出先留 attempt material，fresh 後才採用，不能只 fence state。 | F31-E01 |
| `:684–730` | done output/proposal SHA、unfinished attempt 活 PGID、dead→INTERRUPTED、pair half/full、no-attempt adopt、unverified output、r2/memo existing adopt、prior own signature：每條 resume 都展，不重買。 | F31-E03/E04 |
| `:751–754` | attempt.push＋durable writeState 後才 model_calls++；早拒 budget=0，晚拒保留已合法 reservation，不 refund/rebuy。 | F31-E02 |
| `:756`、`:759`；CLI `:22–25` | modelRunner await、actual launcher→runChild spawn、onSpawn PGID/state write；目前 launcher 未 forward guard。八 stage／attempt／retry 都要真 start edge。 | F32-E01 |
| `:760–766` | catch 現在任何 error→RUNNER_ERROR，再寫 finished/code/error state；typed source error 必須先 rethrow，不能先 durable failure。 | F31-E04、F32-E01 |
| `:767–789` | protected snapshot、mutual prefix/party signature、stage done/output_sha/state adoption；fresh 採用且不能吞前置 drift。 | F31-E03 |
| `:793–797` | stop 會寫 last_status/next_action/stage；所有 return-through-stop 路徑均是 durable port，source error 不能變成這類 stop。 | F31-E04 |
| `:811`、`:824–845` | memos Promise.all await 在 leaf 外；proposal、decision input、pre-review source inventory catch 與 v1 mutual 分支。 | E01/E02/E03/E04＋F32 |
| `:853–892` | refusal/revision snapshot、revision state、r2 proposal SHA、r2 mutual header wx、r2 stages、spawn-window catch；保唯一 revision 與真拒簽，不轉 CASH fallback。 | E01/E02/E03/E04＋F32 |
| `:903–919` | 最後時計、build/validate、ISSUANCE_INVALID catch→stop/state、commit 後 stop/state；成功後 bookkeeping 也不可漏。 | F31-E03/E04、F33 |

`loadDecisionInputs :352–406`、revision loader `:412/:432` 的 missing/invalid catches 不能把 typed source refusal 吞成一般輸入錯誤；`:449–508` 每 party 自己 append 的單一 MAINLINE_DECISION_SHA256、prefix/output SHA、stage done 與 proposal hash 原 gate 保。Codex 不代 Claude、Claude 不代 Codex；quote/fence 不算 own sign。

### F33 真同步交易與 reader

`job:935` commitIssuance 已用 `data/strategy-evaluation/.process-settlement-lock`（`:938` EEXIST→LOCKED，不 steal）。順序固定 job outer→settlement outer→source leaf：`:953` stale index／existing issuance、`:956` 最終 deadline、`:959` journal wx、`:960` issuance wx、`:963` index atomic、`:966` WRITTEN、`:967` imported 同步 checker、`:968–970` exact readback、`:971–972` COMMITTED。這是 F33-E01 的一組同步交易，仍逐實際 sub-port 留證，不是只看最後 index。

`:975–986` 既有 catch 可能 CAS restore index／unlink own issuance／寫 ROLLED_BACK 或 RECOVERY_REQUIRED；typed source error 必須先 rethrow，不能為拒絕 source 先做 rollback 或 journal/stop 寫入。其餘原 checker failure rollback 保原語義。`:989` own settlement lock cleanup 與 diagnostic 證據分開，不把 source-invalid 誤報 checker failure。

`lineage:30/45` contained/current SHA；`:57–108` lineage cycle/max32、root BASE、parent/effective、authority refs；`:117` 現只 v2/v3 annual，其他回 null，需新增明確 v4 branch，不能 v4 strip calendar_source 當 v3。`strategy:1005` exactKeys 早於 `:1021` version dispatch，須明確 closed v4 而非放寬舊版 keys；`:1173` policy→issuance version compatibility 目前仍只對應舊版。closed compatibility 須保真 effective v3、原 authority/calendar_contract/annual bytes/profile/B/purpose/range/availability，拒 v2/unknown/wrong authority/改 source URL 或市場規則。

`checker:185` 純同步；`:233–254` 讀真 issuance ref→policy/effective→calendar→原 issuance validator→authority recorded_at<issued_at→index identity→全 source_refs→universe；`:267–272` price evidence catch 與 CLI `:474/:483/:496/:516` generic/StrategyError catches 均須審新 typed source propagation。readonly checker/lineage 不另 acquire leaf；不以 CLI、Promise 或新 bypass 替代 F33 的原 pure checker。T 的 settlement／price 算法不在 V 擴改。

## F31–F33 正負證明：6 是最低 groups

原6 groups 是 F31-E01/E02/E03/E04、F32-E01、F33-E01。每 actual stage、attempt、resume、revision、catch、write/save/spawn/final append 均映射具名 case；不能一個 helper test 綠就關票。

正常 positive 必從正常 public caller 固定同一 B/G，真正到達該 effect；negative A/B 為獨立 OS processes（各 PID/start），A 在 leaf 外停於具名下一 effect 前，B 漂移「已 bound own ref」，A 恢復後保 exact source error、next actual effect counter=0 與 barrier target bytes/SHA/inode 不變。不可改另一份假 source、持鎖 await、只 regex helper 或只驗報告。early refusal budget=0；late refusal 保留此前合法 reservation/send，下一 effect=0，不 refund/rebuy/把 unknown 清成未花費。各 actual interleaving 分別留證。

要展開 missing B/companion、wrong episode/date/purpose/profile/root/clone、source cutoff 早於 availability、annual-only/Gnull 偽 forward、已 consumed own B 被 ambient B 替換、late bound raw/text/receipt drift 等 sealed負例。不能把所有 source error 包 business failure 再寫 state。

## Normal P1：10/30 STOCK → 11/02–11/06（尚未執行）

唯一目標是正常 producer→G/B→job/memos/proposal/mutual→STOCK issuance-v4/index→原 checker，entry `2026-11-02`、exit `2026-11-06`、`applied_exceptions=[]`。M 之後接同一發行直到 consumer/freeze；V 局部不冒 full P1 完成。

G 是 `closure-bundle/v3`、profile `TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1`，scope 2026-01-01..12-31、真 source_as_of `2026-10-24T01:58:52.525577+00:00`，hash 含 profile/year/scope/as_of/inventory/all refs。B purpose FORWARD_ISSUANCE、registry/selection10/30；需求聯集⊆B.range⊆G.scope，澄清範例 range10/26..11/06，若真來源 lookback 更早由正常 producer 宣告聯集，不能用範例遮漏。

普通11月週沒有 exception 命中，不代表可省 G 或10/23真 refs；不能造未來11月閉市，也不說年度scope保證未來官方完整。publication 為真 date-only（10/22、at:null），retrieval 原微秒字串 TWSE `2026-10-24T01:55:00.844667+00:00`／TPEx `2026-10-24T01:54:05.494118+00:00`；全五 refs＋retrieval/extraction/authority receipts 必釘住。availability／工程 profile 採用／B bound≤cutoff≤decision≤issuance；cutoff10/30 20:00+08 是 fixture 範例，不是倒填真 now。

原 v3 policy 與 P/Q authority bytes/effective dates不動，工程 issuance-v4 不是 policy-v4。保 STOCK max2/CASH exclusive、finite prior return、原 reversal/momentum/quiet 規則及 momentum拒絕、same-period fundamental YoY、window內 catalyst、peer/universe最少2與deep dive、chip risk_only/no authority、完整 required source roles、雙方 own signatures/同 proposal SHA、當日 issued_at/deadline。不得用 mock accepted issuance／brief／單一純 resolver 繞過金融 gate。

### 現有可重用 fixture 與缺口

- `run-research-mainline-job.test.mjs:28` temp tree/copy、`:59` countingRunner、`:186` week1、`:207` ep52Models、`:251` normal job/readback/retry0spend 可重用測試結構；目前 normal 是 v1 CASH，不是10/30 STOCK。`:567` revision 模型保原拒簽/r2 assertions。
- `:68` week5 使用真 v1/v2/v3 policy＋兩 authority＋annual，但截到seq1–4並**刻意清 reviews**，是 v3 四週回顧阻擋 fixture。不能只 replace 日期就當 P1 positive。
- `research-mainline-strategy.test.mjs` 的 pure stockCall/issuanceFixture 不經 writer；v3-last-trading-day `:32` 手建 CASH/fake source hash 是 validator fixture，都不能冒正常發行。兩份既有 annual JSON 都27 rows，未有11/02..06假日列；本次未執行 resolver，entry/exit 仍待正常 job 實證。
- canonical index 目前只 weekly seq1..6（到10/09），review僅1–4；缺 seq7(10/16)、seq8(10/23)、review5–8。10/30按原9/4 root與每週連續規則應 seq9；`episode-registry.json` active ep62，沒有10/23、10/30或11/06 row。
- 因此本樹尚無可直接拿來跑 P1 的完整正常 fixture。後續窄工單須在隔離 root 正常建立一致 registry/episode/前8週終局與 required signed reviews、用原 authority/validator/checker驗；不能跳 sequence、重標review1–4當5–8、改 policy effective_from、補 owner簽名或手寫 accepted issuance。test runner 的 fixture party signatures 與真 P/Q authority 收據必分層。若既有合法 review receipt 不足，就具名交 root 前置缺件，不開新金融裁示或憑空造簽。

兩個原反例保留：10/24才取得 source 不能回填10/16 STOCK issuance（即便 known-facts resolver能算10/22 exit）；10/30 ordinary week 的 empty exceptions 不能用 Gnull／annual-only／recording 改標 forward 冒充。

## 最小測試入口與 membership（命令未跑）

原34 modifiable 中，V 直接兩檔均存在且在43 union 的39既有檔內：`podcast/tools/run-research-mainline-job.test.mjs`、`podcast/tools/research-mainline-strategy.test.mjs`。預備最小原 focused 命令：

```bash
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --test --test-concurrency=1 podcast/tools/run-research-mainline-job.test.mjs podcast/tools/research-mainline-strategy.test.mjs
```

legacy 原守門可另以只讀測試跑：

```bash
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node --test --test-concurrency=1 podcast/tools/research-mainline-v2-first-trading-day.test.mjs podcast/tools/research-mainline-v3-last-trading-day.test.mjs
```

後兩檔存在，但**不在原34 modifiable、也不在43 union**，不因此新增編輯權限。job 測試 import 真 job/main/checker，checker 再經真 lineage；未找到另名 job-lib/lineage/checker direct test，不能憑空列進命令。K 新 tests／共同 fixture入口等工程接受後由 root 精確指定；兩個原 suites 不能取代八 stage/subport/兩OSprocess/P1 新案例。43=39existing+4future，本次不啟動、未聲稱future paths均已存在。

## 下一步與拒絕／rollback 邊界

K 接受後先 fresh pins/API/typed errors/lock/spawn handoff，再由 root 明示 V release，將本 primer 的 actual ports 映到原34內兩測試與精確必要新案例，保原 asserts，對同 candidate 做正常 STOCK＋source drift evidence。若 K handoff、fixture合法 receipts 或 runner/initiation 邊界尚缺，列具名 block，不先私補 source/API。未知 import/fixture/API port 未被證明即 pending，不以假 future raw、owner簽章或 helper_GREEN 解決。

本次沒有 source candidate 或可採用 delta，rollback無 source 動作；未來 V 若拒件，保 native task/full.diff/作者原件及 RED，root採用0，不回退他人或 root branch。與 S source互斥不代表資料相互獨立；S需要 V issuance 時等同 accepted tree。full S2/43union/H2 仍由 root 統合，本 preflight 不宣告 sourceDone、native或金融發行接受。

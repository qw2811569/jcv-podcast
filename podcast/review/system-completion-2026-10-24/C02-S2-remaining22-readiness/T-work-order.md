# T：剩餘S2 readiness草案

READINESS_DRAFT_NOT_RELEASED。owner＝Root後續具名的原T單一source worker；本文件不seed/submit，不授Cloud/Pi/WT/source/test執行。你不是唯一作業者，不revert他人。先讀README.md共同contract、source-test-pins.json及dependency-pins.json；原一次實作/一次獨立審/至多一次定點修正不重置，已耗/剩餘由Root ledger封定。

## 唯一source與真實before pins

基底 RootR2 84ee22d780edcc1f1f0a15dc93d5d7c6d4645458；下列working bytes逐件等該Git blob，未實作本票S2 hunks。完整blob/test pins見source-test-pins.json，其餘產品／tests／fixture／policy／credentials唯讀。

| source（前綴podcast/tools/） | bytes | SHA256 |
|---|---:|---|
| `record-research-mainline-missed.mjs` | 7640 | `1179e9b5f27231cb8f1b537fa01ba877d9a1d7188f736676aec772fc211f185b` |
| `settle-research-mainline.mjs` | 19896 | `783085f2ecc9628129ecdfb0017d1e7bfe01276fe27071a85db0957e3a480c6f` |
| `compute-verdicts.mjs` | 74163 | `28db1b2377dccebcadd12baa718459972533a3fe40f8c3f139d1e827e2bf192f` |

只可編輯下列原existing/已准new test；不刪／弱原assert、不新增testpath：

- `podcast/tools/record-research-mainline-missed.test.mjs`（原34）
- `podcast/tools/settle-research-mainline.test.mjs`（原34）
- `podcast/tools/compute-verdicts.test.mjs`（原34）

## 精確施工與正常路線

F34 recordMissedIssuance正常CLI以own B/PIN及原真時鐘/期限/原因驗合法MISSED；existing settlement outer先、fullfresh sourceleaf後，terminal與index同原群。source錯不得轉合法MISSED、不補造交易/回填來源。

F35 settleResearchMainline baseline無settlement lock：只在新profile write branch加入原canonical data/strategy-evaluation/.process-settlement-lock，鎖內重讀index/issuance/definition與own B，再取sourceleaf寫settlement/index/readback；不造parallel lock，legacy API/price/return/adjustment/idempotency不改。

F36 --write verdicts.computed與F37 --sync-scoring-population是兩個獨立actual寫入口；各用issuance自己immutable B，而非ambient PIN，保母體/evidence/日期/原v3經濟尺。source critical先上拋，不變INPUT_BLOCKED/ordinary失敗後又寫index。normal是合法terminal與真settlement/verdict caller，各正常群都要抵effect；目前欠V/合法到期subject時列明data pending，仍保全正例義務。

## CLI/API

record-missed原 positional epN --reason TEXT [--write]；settle原 positional epN [--write]；compute-verdicts原 epN [--write] [--verify] [--sync-scoring-population] [--daily JSON]。新profile加共同closed4，原selector先解E/own issuance再比context；不加writer --now、不把context E當source selector。
共同closed4、descriptor closed3/fulltriple、companion closed7/refs closed3/generations closed1及raw duplicate-key拒絕全照README；不得第二品牌/schema/error/lock，四個V legacy function declaration/body bytefrozen。source critical/code/cause與CHILD_START_CLEANUP_INCOMPLETE不得降business成功/重購。

## 原rows／有限effect群

F34, F35, F36, F37，4個最低分類不是case數或coverage。逐actual stage/iteration/phase/await/resume/catch/finalcleanup展開，不能一helper例抵全群。

| group | 原effect義務 |
|---|---|
| F34-E01 | legitimate MISSED terminal + index under existing settlement lock |
| F35-E01 | settlement/index group after newly joining canonical shared settlement lock and locked index/issuance re-read |
| F36-E01 | verdicts.computed --write |
| F37-E01 | scoring-population --sync write |

每群都要同normal public caller真抵effect，另兩獨立OS A/B：A固定ownB/G、leaf外barrier→B漂移已bound ref→A下一真effect delta0，exact typed code/cause＋獨立counter＋target bytes/SHA/inode或missing狀態自barrier不變；PID/start/argv/runtime/clock/stdout/stderr/exit全保。每actual子phase及async返回後展開，已合法effects/budget不抹掉，own stage/lock cleanup另列。只讀checker/plan不冒normal effect。

## 依賴阻點／停止線

- V same-subject legal issuance-v4/own immutable B/G and v4 lineage reader are not yet complete/accepted; normal settlement/verdict data needs actual price/source evidence, not WAITING_MAINLINE/CASH substitute.
- F34 needs a genuinely due legitimate MISSED subject with source bound before cutoff. 10/24 source cannot be backfilled into 10/16/10/23; no future now override or owner transaction manufacture. Name any unavailable normal subject/receipt instead of removing the positive.
- F35 baseline has no settlement lock; new-profile branch must join exactly data/strategy-evaluation/.process-settlement-lock, locked issuance/index read then source leaf. Any readonly caller transport gap is reported to Root.

## 交付／Done／拒收／rollback

Root另RELEASE且source完成後，作者與controller各一次必要focused，既有Node24/C04 dependency loader，不install/stub/改runtime lists；命令是 `ACTUAL_NODE_BIN --import ./podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-concurrency=1` 後接本票上述tests。原34之外的regression不可因此取得編輯權，43union不在子票跑。

交本票完整native source/test diff、真task/status/READY、同版pins/protected readback、每actualeffect census及normal/兩OS原件；首次RED保留，未過就INCOMPLETE，不自修/重派/重跑洗綠。Done＝所有列群展開並有正負真證＋legacy全保＋Root/原獨立審同subject窄接受；data/readonly port未到仍交具名PENDING，不能關整包Done或免做正例。API必要變動回原owner一次修/重封，不在本包改readonly依賴。任何越scope、fake B/issuance/companion、弱assert或把安全拒絕當normal均拒收。rollback只不採own hunks，保raw與既有refs/locks/額度/已錄發布事實，不回退別人。

本草案0產品/tests/index/refs/Cloud/Pi/seed/submit；原92、41existing+1new、43rows/90minimumgroups、同版fullK2/C14/CI、native/formal與final source接受仍held。

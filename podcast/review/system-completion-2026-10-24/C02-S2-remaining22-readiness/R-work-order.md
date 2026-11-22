# R：剩餘S2 readiness草案

READINESS_DRAFT_NOT_RELEASED。owner＝Root後續具名的原R單一source worker；本文件不seed/submit，不授Cloud/Pi/WT/source/test執行。你不是唯一作業者，不revert他人。先讀README.md共同contract、source-test-pins.json及dependency-pins.json；原一次實作/一次獨立審/至多一次定點修正不重置，已耗/剩餘由Root ledger封定。

## 唯一source與真實before pins

基底 RootR2 84ee22d780edcc1f1f0a15dc93d5d7c6d4645458；下列working bytes逐件等該Git blob，未實作本票S2 hunks。完整blob/test pins見source-test-pins.json，其餘產品／tests／fixture／policy／credentials唯讀。

| source（前綴podcast/tools/） | bytes | SHA256 |
|---|---:|---|
| `prepare-friday-release.mjs` | 54622 | `7f660a4f6c73a5220a470ac18ff81211fdb8c006cd0fb60ae1f391c69e246323` |
| `freeze-published-calls.mjs` | 45227 | `ff1ad25ff2676b105bba18c904772f27dc05bed8c0164d8524667e7c11f708d6` |
| `selection-validation.mjs` | 39872 | `68e9ebf0d7ac7c8ff57ab1000b7ab0139a64f77ab1b84cbb27727c13a65a6a02` |
| `run-podcast-card-job.mjs` | 279867 | `24f123a58faa79aa12352abc65b8d6a6cf45dc6e98c825b3b185d71a6e033520` |

只可編輯下列原existing/已准new test；不刪／弱原assert、不新增testpath：

- `podcast/tools/prepare-friday-release.test.mjs`（原34）
- `podcast/tools/freeze-published-calls.test.mjs`（原34）
- `podcast/tools/selection-validation.test.mjs`（原34）
- `podcast/tools/run-podcast-card-job.test.mjs`（原34）

## 精確施工與正常路線

F20卡片每initial/stage/budget/attempt/history/pending/post-response/unknown state皆fresh，保C06 attribution及原預算。F21 exec→K3 runChild真spawn＋同步onSpawn，非preflight/token或return0；每model/CLI iteration等待在外。

F22先await import friday-companion-promotion，才在同步leaf呼原promoteFridayCompanionCandidate；reviewed candidate採用/收據另群，helper不改。F38 prepareFridayRelease各promotion/disposition、pre-freeze receipt、post-child final FROZEN receipt分組fresh；整函式含freezeRunner/comparison spawnSync等待，不能包一長leaf。child收原B，回來再fresh。

F39真freeze-published CLI完成browser awaits後，published-calls atomic rename前取leaf。F40 direct selection freeze與freeze-published caller的selection freeze各到真writer，reader不nestedleaf；F41 JSON/MD report真--write另守。保SOURCE/M1/Permit、published_at/consumed與真時鐘，既有API/result不變。

正常件需同M/S/V合法subject與真reviewed candidate，由card/release→真browser freeze→selection issuance/report抵達；不以手造accepted卡、safe拒絕或CLI stub當正常。每兩OS晚phase只要求新增delta0，先前合法effects保留。

## CLI/API

prepare-friday-release原 positional epN [--check|--promote] [--accepted PATH]；freeze-published沿原CLI；selection原--episode/--freeze/--write等selectors；card原--check/--verify-reviewed epN及既有subject只讀分支保。新profile加共同closed4，不能為fixture鬆正式root/時鐘/日期門或盲傳unknown flags至readonly child。
共同closed4、descriptor closed3/fulltriple、companion closed7/refs closed3/generations closed1及raw duplicate-key拒絕全照README；不得第二品牌/schema/error/lock，四個V legacy function declaration/body bytefrozen。source critical/code/cause與CHILD_START_CLEANUP_INCOMPLETE不得降business成功/重購。

## 原rows／有限effect群

F20, F21, F22, F38, F39, F40, F41，14個最低分類不是case數或coverage。逐actual stage/iteration/phase/await/resume/catch/finalcleanup展開，不能一helper例抵全群。

| group | 原effect義務 |
|---|---|
| F20-E01 | card initial/stage state |
| F20-E02 | card durable budget/attempt/history |
| F20-E03 | card pending model start state |
| F20-E04 | card post-response/unknown/failure state |
| F21-E01 | card actual model/CLI spawn syscall + synchronous onSpawn bookkeeping |
| F22-E01 | sync promoteFridayCompanionCandidate after import await |
| F22-E02 | reviewed card canonical adoption/receipt group |
| F38-E01 | prepareFridayRelease promotion/disposition group |
| F38-E02 | pre-freeze receipt group |
| F38-E03 | post-freeze child final FROZEN receipt group |
| F39-E01 | published snapshot atomic rename after browser awaits |
| F40-E01 | direct selection issuance freeze |
| F40-E02 | freeze-published caller selection issuance freeze |
| F41-E01 | selection report actual --write |

每群都要同normal public caller真抵effect，另兩獨立OS A/B：A固定ownB/G、leaf外barrier→B漂移已bound ref→A下一真effect delta0，exact typed code/cause＋獨立counter＋target bytes/SHA/inode或missing狀態自barrier不變；PID/start/argv/runtime/clock/stdout/stderr/exit全保。每actual子phase及async返回後展開，已合法effects/budget不抹掉，own stage/lock cleanup另列。只讀checker/plan不冒normal effect。

## 依賴阻點／停止線

- Normal chain requires M/S/V same-tree legal reviewed artifacts, own B/G, source freeze and original financial gates; NOT_DUE/REVIEW_REQUIRED/safe rejection cannot replace normal promote/freeze.
- Current prepareFridayRelease calls freezeRunner/comparison spawnSync and selection freezer; whole-function source leaf is invalid. Import/waits outside, exact per-write/child source handoff and final fresh receipt require readonly callee contracts; missing ports go to Root.
- Actual freeze-published CLI browser/dependency closure must be available in the sealed candidate. Missing real module/browser proof is preserved, not stubbed or fixed in runtime/manifest outside four files.

## 交付／Done／拒收／rollback

Root另RELEASE且source完成後，作者與controller各一次必要focused，既有Node24/C04 dependency loader，不install/stub/改runtime lists；命令是 `ACTUAL_NODE_BIN --import ./podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-concurrency=1` 後接本票上述tests。原34之外的regression不可因此取得編輯權，43union不在子票跑。

交本票完整native source/test diff、真task/status/READY、同版pins/protected readback、每actualeffect census及normal/兩OS原件；首次RED保留，未過就INCOMPLETE，不自修/重派/重跑洗綠。Done＝所有列群展開並有正負真證＋legacy全保＋Root/原獨立審同subject窄接受；data/readonly port未到仍交具名PENDING，不能關整包Done或免做正例。API必要變動回原owner一次修/重封，不在本包改readonly依賴。任何越scope、fake B/issuance/companion、弱assert或把安全拒絕當normal均拒收。rollback只不採own hunks，保raw與既有refs/locks/額度/已錄發布事實，不回退別人。

本草案0產品/tests/index/refs/Cloud/Pi/seed/submit；原92、41existing+1new、43rows/90minimumgroups、同版fullK2/C14/CI、native/formal與final source接受仍held。

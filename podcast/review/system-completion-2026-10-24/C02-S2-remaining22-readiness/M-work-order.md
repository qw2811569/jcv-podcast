# M：剩餘S2 readiness草案

READINESS_DRAFT_NOT_RELEASED。owner＝Root後續具名的原M單一source worker；本文件不seed/submit，不授Cloud/Pi/WT/source/test執行。你不是唯一作業者，不revert他人。先讀README.md共同contract、source-test-pins.json及dependency-pins.json；原一次實作/一次獨立審/至多一次定點修正不重置，已耗/剩餘由Root ledger封定。

## 唯一source與真實before pins

基底 RootR2 84ee22d780edcc1f1f0a15dc93d5d7c6d4645458；下列working bytes逐件等該Git blob，未實作本票S2 hunks。完整blob/test pins見source-test-pins.json，其餘產品／tests／fixture／policy／credentials唯讀。

| source（前綴podcast/tools/） | bytes | SHA256 |
|---|---:|---|
| `lib/trading-checkpoint.mjs` | 20890 | `f2e982c17cce1bbc365e018fe0f3aecfda102621486c586c3097eacbdf7430d8` |
| `run-cowork-handoff.mjs` | 23694 | `c45cbc147a894869a51916690117ff66db148e1c6b82c21ee95556872bea8e7e` |
| `prepare-cowork-materials.mjs` | 25928 | `a9a5381d1f2b66dabf924f5bcbb9d6ad5e1ee06b11e354a99cc87983ac59c543` |
| `build-cowork-brief.mjs` | 158930 | `fb348ab8b0ccb860f0caf9c9fede3622e969d0d9d8cb0f2997bafef3f4405207` |
| `check-cowork-brief.mjs` | 13694 | `3fc1976e79b8bdd2b1ad955d82e617341f7305e9c0dc3395e09be8d625744306` |
| `lib/podcast-source-freeze.mjs` | 7886 | `bfd573339d94c2094384b3c613d052198b968040fac1eb94192a2a204e939c7e` |
| `run-podcast-author-job.mjs` | 85115 | `9d20d1cd81c3990604e31f4638d714f2fca400ad4448a1e76c34ed3883c158dc` |
| `promote-audience-brief.mjs` | 25777 | `796e277e9c0dd8ba9390974badf2e4c9544b46548f44b13321d97e9248f3795f` |
| `promote-friday-events.mjs` | 12111 | `ef8e875f3b609c5b369dbc8bc3e1471b0da312ec2af402a8292cfb2cd8230575` |
| `lib/audience-brief-revision.mjs` | 34851 | `e8491dbfe59d0b0a5ab07f50f0b93c7bdae78ca3604be9e0ac84f735d8eb8ac5` |
| `collect-candidate-financials.mjs` | 61373 | `7f5be18c51ea5868ec4f22ee20d660696edf2b65aa7fe956f363c60f6cf806e2` |

只可編輯下列原existing/已准new test；不刪／弱原assert、不新增testpath：

- `podcast/tools/lib/trading-checkpoint.test.mjs`（原34）
- `podcast/tools/run-cowork-handoff.test.mjs`（原34）
- `podcast/tools/prepare-cowork-materials.test.mjs`（原34）
- `podcast/tools/build-cowork-brief.test.mjs`（原34）
- `podcast/tools/check-cowork-brief.test.mjs`（原34）
- `podcast/tools/lib/podcast-source-freeze.test.mjs`（原34）
- `podcast/tools/run-podcast-author-job.test.mjs`（原34）
- `podcast/tools/promote-audience-brief.test.mjs`（原34）
- `podcast/tools/promote-friday-events.test.mjs`（原34）
- `podcast/tools/lib/audience-brief-revision.test.mjs`（原34）
- `podcast/tools/collect-candidate-financials.test.mjs`（原34）

## 精確施工與正常路線

F10/11保 checkpoint/event outer、consumed ownership及各集 own B；audience canonical/marker/companion、Friday原pair各 actual write最後fresh。F12 revision record與pointer分開守，保durable cap/accepted lineage，late drift不refund/rebuy。

F13在四個await前建立最小pinned input view／owned attempt stage，原financial/history/doc/news真producer只寫stage；parent持primary root私有handle，回來按每raw/material/receipt canonical群fresh同步採用。stage不是authority；不copy全WT/source bank/credentials。collect-candidate-financials直呼bound canonical root須在fetch/raw/manifest write前拒無治理port，財務計算/格式及generic writeJsonAtomic不改。

F14/15正常research/writing builder真寫JSON/MD/companion，required_inputs/source_policy帶同B/G及既有frozen research集合。F16純authorContext唯讀，真atomic(contextPath)及brief/prompt在author parent守。F17 method snapshots/source-freeze兩群各守；不晚收未bound來源、不重寫consumed freeze。F18各stage/attempt/active PID/await後state、unknown/failure逐群fresh。F19 runAuthorChild:184/191自己direct spawn，需guard真syscall＋同步onSpawn；只接lib/run-child不能封此洞，等待在leaf外。

正常正例：同一合法V P1→真handoff/materials/research checker→writing/checker→author context/freeze，全部從正常public入口達effect；隔離fixture/party與價格明標synthetic，不造owner/官方原件或交易。

## CLI/API

保各檔原operation --episode/--phase research|writing/--mode/--write/--check/--podcast-dir；author只原--check或--resume-authority FILE --authority-sha256 SHA，實際E由原registry/role決定。新profile CLI才加共同closed4；pure checkpoint/freeze/revision helper只收parent已驗typed context，不能另創CLI/JSON authority。
共同closed4、descriptor closed3/fulltriple、companion closed7/refs closed3/generations closed1及raw duplicate-key拒絕全照README；不得第二品牌/schema/error/lock，四個V legacy function declaration/body bytefrozen。source critical/code/cause與CHILD_START_CLEANUP_INCOMPLETE不得降business成功/重購。

## 原rows／有限effect群

F10, F11, F12, F13, F14, F15, F16, F17, F18, F19，21個最低分類不是case數或coverage。逐actual stage/iteration/phase/await/resume/catch/finalcleanup展開，不能一helper例抵全群。

| group | 原effect義務 |
|---|---|
| F10-E01 | audience canonical/marker/companion pair |
| F11-E01 | event review/forward pair + companion |
| F12-E01 | accepted revision record |
| F12-E02 | accepted revision pointer |
| F13-E01 | minimal pinned input-view create/compare before any subproducer |
| F13-E02 | financial staged material canonical port + receipts |
| F13-E03 | history staged material canonical port + receipts |
| F13-E04 | documents staged material canonical port + receipts |
| F13-E05 | news staged material canonical port + receipts |
| F13-E06 | standalone financial bound-root guard before fetch/raw/manifest write |
| F14-E01 | research brief JSON/Markdown/companion group |
| F15-E01 | writing brief JSON/Markdown/companion group |
| F16-E01 | author parent atomic contextPath |
| F16-E02 | author parent atomic brief/prompt |
| F17-E01 | bound method snapshot group |
| F17-E02 | source-freeze group |
| F18-E01 | author planned stage/state |
| F18-E02 | author durable budget/attempt reservation |
| F18-E03 | author active-child/PID bookkeeping |
| F18-E04 | author post-child/unknown/failure state |
| F19-E01 | runAuthorChild actual spawn syscall + synchronous onSpawn bookkeeping |

每群都要同normal public caller真抵effect，另兩獨立OS A/B：A固定ownB/G、leaf外barrier→B漂移已bound ref→A下一真effect delta0，exact typed code/cause＋獨立counter＋target bytes/SHA/inode或missing狀態自barrier不變；PID/start/argv/runtime/clock/stdout/stderr/exit全保。每actual子phase及async返回後展開，已合法effects/budget不抹掉，own stage/lock cleanup另列。只讀checker/plan不冒normal effect。

## 依賴阻點／停止線

- True normal research/writing/freeze requires same-tree S inputs and V legal same-subject issuance/ownB/G, not fabricated accepted issuance/companion. Candidate source work requires new Root release; old V/S-only ruling does not authorize M.
- prepareCoworkMaterials awaits financial/history/doc/news producers that write before return. Minimal pinned input view + owned stage must preserve each real readonly producer input closure; unknown dynamic files/ports go to Root, no full checkout or authority copy.
- run-cowork-handoff also dispatches readonly writers (sync-tracking-universe, prepare-prior-debt, prepare-industry-map-week, prepare-shared-research/prepare-industry-map when selected); matching profile ports are not authorized by these 11 hunks. Enumerate actual selected branch and report exact missing port before mutating child.
- Current V loadResearchMainlineCalendarForIssuance:117-124 only handles v2/v3 and returns null for v4; V-owned v4 reader/semantic gate must be completed/sealed before full normal consumption; do not patch V from M.

## 交付／Done／拒收／rollback

Root另RELEASE且source完成後，作者與controller各一次必要focused，既有Node24/C04 dependency loader，不install/stub/改runtime lists；命令是 `ACTUAL_NODE_BIN --import ./podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-concurrency=1` 後接本票上述tests。原34之外的regression不可因此取得編輯權，43union不在子票跑。

交本票完整native source/test diff、真task/status/READY、同版pins/protected readback、每actualeffect census及normal/兩OS原件；首次RED保留，未過就INCOMPLETE，不自修/重派/重跑洗綠。Done＝所有列群展開並有正負真證＋legacy全保＋Root/原獨立審同subject窄接受；data/readonly port未到仍交具名PENDING，不能關整包Done或免做正例。API必要變動回原owner一次修/重封，不在本包改readonly依賴。任何越scope、fake B/issuance/companion、弱assert或把安全拒絕當normal均拒收。rollback只不採own hunks，保raw與既有refs/locks/額度/已錄發布事實，不回退別人。

本草案0產品/tests/index/refs/Cloud/Pi/seed/submit；原92、41existing+1new、43rows/90minimumgroups、同版fullK2/C14/CI、native/formal與final source接受仍held。

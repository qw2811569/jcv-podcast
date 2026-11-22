# X：剩餘S2 readiness草案

READINESS_DRAFT_NOT_RELEASED。owner＝Root後續具名的原X單一source worker；本文件不seed/submit，不授Cloud/Pi/WT/source/test執行。你不是唯一作業者，不revert他人。先讀README.md共同contract、source-test-pins.json及dependency-pins.json；原一次實作/一次獨立審/至多一次定點修正不重置，已耗/剩餘由Root ledger封定。

## 唯一source與真實before pins

基底 RootR2 84ee22d780edcc1f1f0a15dc93d5d7c6d4645458；下列working bytes逐件等該Git blob，未實作本票S2 hunks。完整blob/test pins見source-test-pins.json，其餘產品／tests／fixture／policy／credentials唯讀。

| source（前綴podcast/tools/） | bytes | SHA256 |
|---|---:|---|
| `run-podcast-delivery-job.mjs` | 84755 | `d5ea234aaa6e6c797fbd7761c9eb9dd3be5c12b61eb6fed6c02d3551f117ec47` |
| `lib/podcast-web-session.mjs` | 77415 | `733001239409213c3a71f19beeb1ea69182d23f357df404c6ca4fa7c3fd814fd` |

只可編輯下列原existing/已准new test；不刪／弱原assert、不新增testpath：

- `podcast/tools/run-podcast-delivery-job.test.mjs`（原34）
- `podcast/tools/lib/podcast-web-session.test.mjs`（原34）

## 精確施工與正常路線

F23 delivery initial/stage/attempt/budget/PID/post-response/unknown每群fresh；F24 K3真spawn/onSpawn，等待外置。F25 pending intent、recording canonical adoption、delivery receipt及最後DELIVERED各守，outer ownership原保。

F26用本delivery檔內固定lexical adapter包每次supplied client.call的同步stdin initiation：search/read/readback/create/update/每children batch含最後append/resume均列。effect不回thenable；Promise在leaf外await，每response後每save同步persist再fresh。來源錯先上拋，不落fork/retry/NOTION_FAILED businesswrite；較早合法外部effect不抹去。readonly stdio helper/credentials/SDK不改，驗證用有相同同步initiation fidelity的零外網transport，不能真的送Notion。

F27逐packet blob/manifest；F28 context blobs/context JSON/subject；F29 r0/r1 O_EXCL reservation與NOOP/race journal；F30 completeRevision raw/derived、receipt及FINAL CANDIDATE_STAGED/RESUMED_COMPLETE journal都在真write最後fresh。保固定authority/root/subject/parent/winner/loser/shared cap及legacy unavailable，source drift不另開counter。API回值沿C08（CANDIDATE_STAGED_FOR_REVIEW/NOOP_SAME_INTENT），journal event不是成功API值。

正常件分別真delivery public caller與web export→raw3 stage→same lineage/readback/NOOP；stage不冒native或canonical接受。本票不做新native schedule、Drive transport或writer request/grant功能。

## CLI/API

delivery原--check/--repair及registry/時鐘選E保，不另造必要--episode或新native任務flags；新profile才加共同closed4並比實際E。web-session是既有exported API，保enabled/default、固定root/authority及參數契約；API context只能由真K驗證，descriptor不是brand。
共同closed4、descriptor closed3/fulltriple、companion closed7/refs closed3/generations closed1及raw duplicate-key拒絕全照README；不得第二品牌/schema/error/lock，四個V legacy function declaration/body bytefrozen。source critical/code/cause與CHILD_START_CLEANUP_INCOMPLETE不得降business成功/重購。

## 原rows／有限effect群

F23, F24, F25, F26, F27, F28, F29, F30，25個最低分類不是case數或coverage。逐actual stage/iteration/phase/await/resume/catch/finalcleanup展開，不能一helper例抵全群。

| group | 原effect義務 |
|---|---|
| F23-E01 | delivery initial/stage state |
| F23-E02 | delivery durable budget/attempt/history |
| F23-E03 | delivery active-child/PID state |
| F23-E04 | delivery post-response/unknown/failure state |
| F24-E01 | delivery actual spawn syscall + synchronous onSpawn bookkeeping |
| F25-E01 | pending delivery/recording intent |
| F25-E02 | recording canonical adoption |
| F25-E03 | delivery receipt write |
| F25-E04 | final DELIVERED persist |
| F26-E01 | search/read/readback client.call initiation |
| F26-E02 | create/update client.call initiation |
| F26-E03 | each children append including final append initiation |
| F26-E04 | resume client.call initiation |
| F26-E05 | each save synchronous persist after response |
| F26-E06 | final delivered/receipt persist after last response |
| F26-E07 | source fence error catch must stop before fork/retry/NOTION_FAILED business write |
| F27-E01 | each packet blob copy |
| F27-E02 | packet manifest publish |
| F28-E01 | context content-addressed blobs |
| F28-E02 | context JSON/subject create |
| F29-E01 | reservation r0/r1 O_EXCL |
| F29-E02 | reservation/NOOP/race journal append |
| F30-E01 | completeRevision raw/derived group |
| F30-E02 | receipt commit |
| F30-E03 | FINAL CANDIDATE_STAGED/RESUMED_COMPLETE journal append |

每群都要同normal public caller真抵effect，另兩獨立OS A/B：A固定ownB/G、leaf外barrier→B漂移已bound ref→A下一真effect delta0，exact typed code/cause＋獨立counter＋target bytes/SHA/inode或missing狀態自barrier不變；PID/start/argv/runtime/clock/stdout/stderr/exit全保。每actual子phase及async返回後展開，已合法effects/budget不抹掉，own stage/lock cleanup另列。只讀checker/plan不冒normal effect。

## 依賴阻點／停止線

- Delivery/web normal positives need M/R (and their S/V input lineage) same-tree artifacts. Web helper remains staging/canonicalConsumer=false; do not enable canonical/native gates to satisfy fencing.
- Readonly notion-stdio-client:29-34 request executor writes stdin synchronously before call first await. Fixed local adapter must fence each client.call initiation and each save; changed client/SDK invalidates this proof and returns exact dependency to Root.
- Native schedule/Drive request-grant/phone station/transport capability work is a separate owner task; it must not be inserted into X two-file S2 fencing scope. No real Notion/Drive dispatch in finite verification.

## 交付／Done／拒收／rollback

Root另RELEASE且source完成後，作者與controller各一次必要focused，既有Node24/C04 dependency loader，不install/stub/改runtime lists；命令是 `ACTUAL_NODE_BIN --import ./podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-concurrency=1` 後接本票上述tests。原34之外的regression不可因此取得編輯權，43union不在子票跑。

交本票完整native source/test diff、真task/status/READY、同版pins/protected readback、每actualeffect census及normal/兩OS原件；首次RED保留，未過就INCOMPLETE，不自修/重派/重跑洗綠。Done＝所有列群展開並有正負真證＋legacy全保＋Root/原獨立審同subject窄接受；data/readonly port未到仍交具名PENDING，不能關整包Done或免做正例。API必要變動回原owner一次修/重封，不在本包改readonly依賴。任何越scope、fake B/issuance/companion、弱assert或把安全拒絕當normal均拒收。rollback只不採own hunks，保raw與既有refs/locks/額度/已錄發布事實，不回退別人。

本草案0產品/tests/index/refs/Cloud/Pi/seed/submit；原92、41existing+1new、43rows/90minimumgroups、同版fullK2/C14/CI、native/formal與final source接受仍held。

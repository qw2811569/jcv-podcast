# K-remaining：剩餘S2 readiness草案

READINESS_DRAFT_NOT_RELEASED。owner＝Root後續具名的原K單一source worker；本文件不seed/submit，不授Cloud/Pi/WT/source/test執行。你不是唯一作業者，不revert他人。先讀README.md共同contract、source-test-pins.json及dependency-pins.json；原一次實作/一次獨立審/至多一次定點修正不重置，已耗/剩餘由Root ledger封定。

## 唯一source與真實before pins

基底 RootR2 84ee22d780edcc1f1f0a15dc93d5d7c6d4645458；下列working bytes逐件等該Git blob，未實作本票S2 hunks。完整blob/test pins見source-test-pins.json，其餘產品／tests／fixture／policy／credentials唯讀。

| source（前綴podcast/tools/） | bytes | SHA256 |
|---|---:|---|
| `podcast-mainline-preflight-trigger.sh` | 1652 | `44bd4aef862e03c31cf02918c2c5b73490c3e2b634e194ae929f076b2cd0efbb` |
| `lib/closure-witness.mjs` | 13541 | `9f4972b7597125865ee191416c2ce1fce1db42d14fff4804f5408c35ea11bf01` |

只可編輯下列原existing/已准new test；不刪／弱原assert、不新增testpath：

- `podcast/tools/lib/closure-witness.test.mjs`（原34）
- `podcast/tools/calendar-source-binding.integration.test.mjs`（原已准new integration；待K2 handoff，非F-R1檔）

## 精確施工與正常路線

原 K 剩兩檔，非 K2/K3 重作。trigger 保第一位置 Node、import-only startup probe、原通知/exit 優先序；新 branch producer 失敗先停，不能再進可能寫 MISSED 的 legacy preflight。closure 在本檔增加獨立 closed-v3 append/read/fresh/consume，原 v2/S1 schema/raw allowlist/brand/API 不放寬；真五refs＋availability/extraction/authority receipts、create-only/previousG、完整 raw readback，不能以新 helper 抵銷。current K2 source leaf 是 data/calendar-source-bundles.lock；與原 default bundleRoot+'.lock' 同實體，outer先/leaf最後、不跨await、不 nested acquire、BUSY不搶不刪。

正常件必真 calendar CLI→closure-v3 G append/read/fresh/consume→B/PIN→shell→V actual job/startGuard；G含真10/23 inventory且本window exceptions=[]仍驗fullrefs。F02/F03歸既有K2，本票只驗transport/readback不代改。未封K2-to-closure seam時這個正常件是具名PENDING，不拿直接helper測試或FORWARD_ADAPTER_REQUIRED當完成。原shell三類exit/notify順序保，source critical時model/issuance/index/budget新增0。

## CLI/API

shell第一位置Node保留；producer沿已存在 --source-binding-request REL --expected-sha256 SHA --podcast-root ABS (--check|--write)。producer後writer才傳共同closed4；legacy --scheduled不可與operation --episode併用、writer禁--now。closure新v3 API/producer seam及shell bootstrap接法待Root封，不發明旗標。
共同closed4、descriptor closed3/fulltriple、companion closed7/refs closed3/generations closed1及raw duplicate-key拒絕全照README；不得第二品牌/schema/error/lock，四個V legacy function declaration/body bytefrozen。source critical/code/cause與CHILD_START_CLEANUP_INCOMPLETE不得降business成功/重購。

## 原rows／有限effect群

F01，1個最低分類不是case數或coverage。逐actual stage/iteration/phase/await/resume/catch/finalcleanup展開，不能一helper例抵全群。

| group | 原effect義務 |
|---|---|
| F01-E01 | generation create-only append |

每群都要同normal public caller真抵effect，另兩獨立OS A/B：A固定ownB/G、leaf外barrier→B漂移已bound ref→A下一真effect delta0，exact typed code/cause＋獨立counter＋target bytes/SHA/inode或missing狀態自barrier不變；PID/start/argv/runtime/clock/stdout/stderr/exit全保。每actual子phase及async返回後展開，已合法effects/budget不抹掉，own stage/lock cleanup另列。只讀checker/plan不冒normal effect。

## 依賴阻點／停止線

- K2 prepare-calendar:296-297 dispatches prepareCalendarSourceBinding; helper:230+ directly writeCreate(v3 view), without closure v3 append/read/fresh/consume. Root must seal K2-to-closure true normal producer seam/ownership; K-remaining cannot edit readonly helper/prepare or replace F01 by helper proof.
- Initial source-binding-request/expected-sha producer input versus post-producer closed4 writer descriptor transport must be sealed for the shell; no invented shell flag, no pre-created fake B.
- K4 new-profile deadline/preflight can write MISSED via readonly deadline helper; wait T bound terminal port or stop before it. V actual job CLI/typed propagation still candidate.
- K2 admission-order bug/U1/final helper pins unresolved; captured rejected helper is not substituted. Integration test handoff from calendar owner required; do not touch F-R1/fence file.

## 交付／Done／拒收／rollback

Root另RELEASE且source完成後，作者與controller各一次必要focused，既有Node24/C04 dependency loader，不install/stub/改runtime lists；命令是 `ACTUAL_NODE_BIN --import ./podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs --test --test-concurrency=1` 後接本票上述tests。原34之外的regression不可因此取得編輯權，43union不在子票跑。

交本票完整native source/test diff、真task/status/READY、同版pins/protected readback、每actualeffect census及normal/兩OS原件；首次RED保留，未過就INCOMPLETE，不自修/重派/重跑洗綠。Done＝所有列群展開並有正負真證＋legacy全保＋Root/原獨立審同subject窄接受；data/readonly port未到仍交具名PENDING，不能關整包Done或免做正例。API必要變動回原owner一次修/重封，不在本包改readonly依賴。任何越scope、fake B/issuance/companion、弱assert或把安全拒絕當normal均拒收。rollback只不採own hunks，保raw與既有refs/locks/額度/已錄發布事實，不回退別人。

本草案0產品/tests/index/refs/Cloud/Pi/seed/submit；原92、41existing+1new、43rows/90minimumgroups、同版fullK2/C14/CI、native/formal與final source接受仍held。

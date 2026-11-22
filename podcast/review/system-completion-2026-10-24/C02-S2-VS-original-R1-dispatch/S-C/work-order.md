# S-C 原唯一 targeted-fix R1 工單

DRAFT_READY_FOR_ROOT_REVIEW_NOT_SUBMITTED。只封 metadata，不授本機 source／tests／Cloud／Pi／model／seed／submit。作者只有在 Root 逐字核 prompt、pins、實際 seed 後另給本票 SUBMIT_RELEASE，並收到原 owner／launcher 的具名 native task，才執行下列原一次修正。你不是唯一作業者，不回退他人，不碰外部 checkout。

Root 已採唯一 Pi 初審 REJECT（thread 05a23126-0698-47a3-a147-e0cd01493812）。原真 Node v22.22.2 focused 保持 117 tests／17 PASS／100 FAIL／0 skip、exit1；兩個新增 bound writer tests 都 FAIL。Node ordinary main 內 for-await 是產品 SyntaxError；Bash 真 raw 是 line153 unexpected token ')'，第二 preclose heredoc 是靜態缺陷，不改稱 raw Python SyntaxError。17 OTHER_ASSERTION 未全部歸因，不能用 syntax 統一抹除。原 source-before 是 seed，不能回填為最後執行版 pre-run pin。

## 唯一輸入、owner 與額度

起點只用 branch `p3/calendar-vs-r1-20261024`，commit `4ddf9c7805eff2dcf8dee68907658f6b2044ef46`，tree `d586fca55c054db61c0e23c8b819dc100d4788e4`。parent `8f2a63807e4db6923177219adc2076829678c5a0`。87 native files＝16 source/test＋71 原證，仍全屬未接受候選；Root release/readback 原件全文附在 task，舊 receipt 的 S-C pending 已由最新 REJECT disposition 取代。不能拿 Root84 或其他 checkout 當已有新 API 的 seed。

只改以下 2 source、3 existing tests：

| owner path | seed bytes | SHA256 |
|---|---:|---|
| podcast/tools/post-close-trigger.sh | 56253 | c5c30bd14eee0a965bbd3015007352126b530b378ab9ea12f8a917a52a230da9 |
| podcast/tools/check-post-close-witness.mjs | 19907 | 922c6359882ec9de8c68e00e61d993c907635bbfec112498f56cd95b28078399 |
| podcast/tools/post-close-trigger.test.mjs | 110046 | 151c7554c99f4911136adf3a8208f7bccf91991fb05bec5b3daa7baf7e4cfdea |
| podcast/tools/post-close-producer-lock.test.mjs | 7956 | 19928e17ba1c62b398f7575fdb069864ea1ed6da63e1a380eb70f5b9abc756bb |
| podcast/tools/check-post-close-witness.test.mjs | 7589 | fd1a1e3f0d67b7fa08789271747ed0d685be8a469ad960f1f7f0dfcdd91a0e62 |

證據新小檔只在原具名前綴的子目錄 `podcast/review/system-completion-2026-10-24/C02-S2-VS-S-C-source/R1/`；該目錄以外的原 focused／README／effects／executed 原件全部唯讀，不覆原件。沒有第三 source／writer／shared helper／新 test path／suite／standalone harness／新 framework。原 assertions、金融尺、日期窗、accepted C14 literal closure 與 lock/retry no-write 義務保留；補 proof cases 只在原三 tests 內。必要 fixture 只能真 frozen readonly dependencies 的 byte-exact copy，不以 fake helper、fake-node 或替代 callee 滿足正常證明。

K2 `calendar-source-binding.mjs`34204B／4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f 為 UNACCEPTED_FROZEN_READONLY；prepare-calendar、fixture、兩個既准 test overlay、政策／官方原件全 readonly。K3 run-child7368B／a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000、test24006B／d792f7c1062c66f66fd0dce4ad674931d21b342852262df40fefca4e9ca3a38a 為 ACCEPT_NARROW 待 exact 整合，不是全 K 接受。不含 U1 failed 新 prefix／c836，不替換 helper 或重用失敗候選 API。

V 四個 legacy whole declaration/body 仍逐 byte frozen：parseResearchMainlineTradingCalendar、loadResearchMainlinePolicyLineage、expectedResearchMainlinePolicyEntry、assertResearchMainlinePolicyRefIsEffective。不得在這些 body、共用 policy/date validators 或 module 初始化加 K read/PIN/leaf/gate；否則 K2 fresh→V底層→K2 會遞迴。本票不改任何 V/A/B/M/T/R/X source 或 tests。

原一次實作、一次獨立初審、至多一輪 targeted fix／原整合額度不重置。這是原 S-C 唯一 R1，原初票與獨立初審已用；目前 R1 尚未使用。不能把五組缺陷拆成多輪、只修語法跑一次再補其他 source，也不能買新 probe／harness／大 suite 重試。

## 五組必須同次靜態補齊的 hunks

### 1. 合法 stdin 與兩個 heredoc 邊界

`check-post-close-witness.mjs:368–397`：完整 stdin UTF-8 raw 的讀取在合法 async 入口完成，保 await、error/exit；所有 await/checker 先完成才進同步 K leaf，leaf 內不等 stdin、child、provider、barrier。

`post-close-trigger.sh:90–169、280–330`：新 write_witness／write_preclose_receipt 必須完整移出原 Python heredoc 和 legacy 函式，兩段 delimiter 分別配對。legacy Python atomic writer 原行為只留給真合法 legacy branch。bound branch Python 只能序列化原 payload 到 stdout→既有真 Node callee stdin，不自行 mkdir/write/replace canonical；Node 不可用或 writer 非零不能回 Python fallback。不要只改第一個 PY。

### 2. 真 checked payload＋sidecar pair，最後 leaf 仍是同一 pair

`publishOne:133–158`、其 mode validator 與既有 writer 內部完成，沒有新模組／任意 target API：

- checker 前固定 payload raw 與 stage companion raw **各自** bytes/SHA/full-ref；raw JSON 先拒 top-level／nested duplicate keys，再檢 closed shape。companion closed7＝contract/artifact_ref/binding_ref/episode/date/purpose/generations；兩 ref closed3＝path/bytes/sha256；generations closed1＝view_generation。核 contract、payload triple、own immutable B triple、E、B.selection_date、operation purpose/range 及 G，不能只 Object.keys／解析後 schema。
- stage checker 驗這兩份 exact raw 與 mode 原語意。最後同步 leaf 重新讀 **同兩份** checked raw，逐 raw pin／triple 比對，再核 own B 與全 source refs／operation 條件，才做實際 publication。不能只讀 payload 或只檢一對當下自洽新 pair。
- final companion 從已驗 companion 內容只轉 artifact_ref.path 為固定 final target，其他欄位／nested 值不換、不以 fresh 資料重生 companion 掩蓋 stage drift；payload raw 不解析重排。不要求不可能的 path 不變，必須證明只有這個 path 語義差異。
- 每 target canonical payload **及 sidecar** 都在 leaf 真 readback 核 raw／triple／pair。兩 rename 不是原子 transaction；較早合法 target 成功與後 target 拒絕分記。
- stage／promotion／partial／crash／resume／cleanup 每 actual port 都列 effects。partial 不可被 reader 消費；source 拒絕不 blind restore、不重造 canonical／PIN，不抹較早合法 writes。resume 要重驗自己的 checked pair／immutable B，不能吃 ambient 最新 pair。既有 canonical bytes/SHA/inode 或 missing 態與 cleanup 前原件均採證。

### 3. 原 closed15／writer closed8／preclose closed11 的 stage 語意

`validateWriterPayload:87–111` 不是只加 keys：沿原 shell 每 phase／exit／alert caller 建完整 mode-specific 判定，不改業務出口、不統一 exit0、不把所有 fail 當 REVIEW_REQUIRED／optional。

post-close closed15 固定：schema_version/run_id/started_at/updated_at/status/phase/exit_code/episode/node_path/node_version/recording_lane_exit_code/release_lane_exit_code/strategy_evaluation_exit_code/message/log_path；episode 保 `auto`，不加第16個 source 欄位。writer closed8 保 RUNNING、READY、RECORDING_DATA_READY_RELEASE_BLOCKED、BLOCKED、PENDING_OFFICIAL_DATA、DEFERRED、SKIPPED、REVIEW_REQUIRED。run_id 僅原 YYYYMMDDTHHMMSSZ-PID segment；timestamps 必須真可解析且沿原先後／時區語意。各 lane exit／status／phase／alert 與原 actual callsites 一致，不把 release best-effort 失敗倒灌 recording。

需逐列原 calls：block_run:234–265 的一般 BLOCKED／exit3 REVIEW_REQUIRED／僅已知官方 availability 的 PENDING；defer_run:268–275；既有晚啟／retry caller:548–575；週末 SKIPPED:608；preclose:730–749；RUNNING preflight:1015；recording dry/producer:1027–1039；release/evaluation:1043–1068；所有 early runtime/date-window、catch/resume 也列，不能用一個 READY helper 抵。這些是新 seed 行號，不限制作者只修列出的行；本包實際同函式 closure 全部仍須閉合。

preclose closed11 固定：schema_version/episode/run_id/ran_on/checked_at/status/collect_disposition/collect_exit_code/check_exit_code/artifact_path/post_close_witness_written。保 schema、same E、原 ran_on／checked_at 時序，**不強制 ran_on == B.selection_date**。created/skipped-existing 與 collect exit 原語意（skipped→null）、check exit 與 PRECLOSE_READY/BLOCKED 相符；artifact_path 仍為 `${episode}/editorial-intake.preclose.json`，post_close_witness_written:false。companion.artifact_ref 指 preclose receipt，不能改成 intake payload。

原 public `validatePostCloseWitnessValue`／current reader 仍只接受兩種 ready status，日期／recording 與原 stderr/assert 不退；terminal writer 合法不等於 ready reader 應接受。固定 paths：post-close run/latest，加 alert1 才 alert path；preclose **只** `.tmp/post-close/preclose-latest.json`，不碰 post-close latest；每個 actual payload path own `.calendar-source.json`。

### 4. CLI、all-entry type、operation 先選 E、bound --check

`parseCli:321–365`、`writeBoundPostCloseWitness:160–175`、`validateCurrentPostCloseWitness:305–318` 及必要同檔 reader helpers：

- 新 flags unknown／repeat／missing/type 拒絕；alert 是字面 `0|1`，不以 Number coercion 接受空白／1.0 等。exported writer 同樣自驗 mode／alert／raw／完整 context，不只信 CLI。raw UTF-8、object shape、duplicate keys、nested closed3/7/1 都拒；不給 JSON 第二 authority。
- 共用四 flags 不變：--podcast-root、--calendar-source-episode、--selection-date、--calendar-source-json。root 是 physical ABS repo/podcast；須拒相對／root 不符／跨 root、symlink 等原 containment 不合法輸入，不把 path.resolve 默默升為合法。descriptor closed3(profile/binding_ref/view_generation)，binding_ref 完整 triple，profile exact。
- **原 registry／lane／operation selectors 先選 E**，再 exact 比 context E、own B、date、purpose、required range。不能用傳入 context 選 episode 集、不能以 witness episode:auto 或全域 latest/PIN 改來源。purpose 必過真 operation gate，不能只檢 K 兩個 enum；B.selection_date 沿原用途，日期金融門不動。沒有已封 operation/readonly port 契約時回 exact path/function/required input 給 Root，不捏 wrapper/stub。
- bound `--check` 唯讀驗 actual payload＋own companion＋自己的 immutable B／全部 refs；成功與失敗都 0 writes。缺 context／有 owned residue／partial 必拒，不能轉 legacy、補 companion、寫新 B/PIN 或以 ambient PIN 換來源。只有真正無 owned bound evidence 且未選新 branch 才保原 legacy。
- `--write-witness post-close|preclose --alert 0|1` 與原 --check 互斥，writer 不接受任意 target/payload-file flags。原 --check/--episode/--podcast-dir public signature／stdout/stderr 保留。legacy `POST_CLOSE_WITNESS_BLOCKED <原message>` 的原 message 位置不能插 name/code，原 stderr assertions 保原；bound 的 typed name/code/critical/cause 依已封機械收據另保真，不改舊 assert 迎合新訊息。

### 5. shell 所有 callers／真 children／typed 直接上拋

`BOUND_WITNESS_WRITER:62–66` 不能只看額外 argv；有 own bound residue 漏 flags 不能進 Python legacy。但 routing／B read／K import／resolver／writer 仍須在原 RAW_FIRST consumed 分類之後，並只在本次真正需 publication 的 branch 解析；不能為判 required 提前易失敗 module import 或 baseline。

`run_or_block:334–343` 及所有直接 child／writer caller 全補：source-critical 的 name/code/critical/cause 依 sealed transport 保真並直接上拋原 child exit/stderr，**不得再進 block_run／DEFERRED／BUSY／optional／fallback**，不得另一份 witness 掩蓋拒絕。bound writer 任一非零（含127）直接停，不只 block_run/defer_run 兩處。普通 legacy 業務 exit 的既有行為仍按原契約。

原 collector／slot／release/reveal 等實際 child ports 傳同版四 flags、closed3 descriptor/B/G/root/E/date/purpose；每 process 自取 K private handle，不跨 process 傳品牌或 clone Error。只有真已封 downstream port 可用；其他 owner source 不改、原 child argv 的業務 selectors 不改。不可漏 context 呼 legacy 來成功，亦不可用安全拒絕充 normal。

保 RAW_FIRST delivered／handoff-retry／consumed-drift 原分類：delivered 只真 check 已 consumed brief/current；handoff-retry 只在 brief/staged 均缺才補 handoff；consumed-drift 停且舊 witness bytes／missing 保全。baseline 故障／K import 故障不能在分類前改 brief/staged/witness 或重 prepare/recollect；collector0/model0 原證保。原 producer **OS lock** ownership、BUSY 不重入/不刪外鎖、失敗釋鎖及 C14 literal closure／retry no-write 原 asserts 保，PID／JSON 不是 ownership。

## 原三 tests 內的同次證據，不另開 probe

先完整靜態改齊五組 source、所有既有正反義務／採證，再封 final bytes；不得先 syntax-only／product import／probe／小篩選跑一輪。三 tests 允原 scope 內增補實際 cases／readonly literal fixture closure，沒有新 test path／suite／standalone harness／shared recorder；原 assertions 不刪不弱化不 skip，fixtures 不 fake K/Node/金融原件。

正常分兩層記，不能互相抵：

- 本包 frozen fixture 可做的真 shell→真 Node fixed writer→原 current reader。全 RUNNING、ready2、BLOCKED/PENDING/DEFERRED/SKIPPED/REVIEW_REQUIRED、各原 phase/alert、run/latest/alert/preclose fixed targets、late catch/retry/resume、stage/promote/partial/readback 都有同 caller 原件；terminal 預期被 ready-only reader 拒，不把它改為成功。正常 preclose 僅 own target，post-close latest 之前後 bytes/SHA/inode/missing 保證。不用 fake-node 冒真 callee，也不把呼叫前即 drift 的 rejection 當正常證明。
- A/B/V 實件的完整正常資料整合仍需同版：A 真 collector/checker/promote pair；B 真 mutating slot/scanner/reveal/release ports（new seed runSlotShellGuarded:1217 尚 BOUND_CHILD_PORT_REQUIRED）；V 合法同 subject issuance/own B/G/v4 reader。這些是 integration pending，不能越 owner 修 port、弱化 gate、把輸入 fallback 來解，也不能因 pending 省掉上列已可做的真 writer 正例。缺件交 exact producer→consumer/API/path，未跑明列 NOT_RUN，不能填 PASS。

每原 actual phase/target/catch/resume／stage promotion port 的 drift：A 真 OS process 在 **leaf 外** barrier，B 另一真 OS process 改 A 所綁 own ref；A 之後下一個 **實際** publication／callback counter=0。每案保存 A/B PID/argv/start、barrier ready/release 與發生順序、ref 原/改後 raw SHA、真 typed error/cause、actual callback counter、canonical payload+sidecar 前後 bytes/SHA/inode 或 missing、stage/partial/cleanup 所得原件；較早合法 writes 和注入後0新增分列。不能用呼叫前先改檔、mock單process、只 assert throws、假 PID/receipt 或 metadata 回填替雙OS interleaving。等待不進 leaf；若 readonly API 真缺可驗 barrier/port，只回 Root exact缺契約，不私自改 K 或作替代 API。

另必保 consumed delivered/retry 注入 baseline/import 故障下 brief/staged/witness 不變與 collector0/model0；真 producer contention/BUSY及失敗釋鎖不退。所有採證由原三 tests 的同一 focused 產生；不能跑完後另買 harness／廣測採缺證。

## 原唯一 focused 與 truthfulness

Root command-amendment **只移 controller-only --import loader**，其餘 test path／concurrency／cases／firstRED規則保。未收到本票 SUBMIT_RELEASE 不執行；收到後 final source/tests/proof 靜態全齊才跑唯一：

```text
$ACTUAL_NODE_BIN --test --test-concurrency=1 podcast/tools/post-close-trigger.test.mjs podcast/tools/post-close-producer-lock.test.mjs podcast/tools/check-post-close-witness.test.mjs
```

只替換第一個 executable 為本 native 環境實際 Node 絕對路徑，記 execPath/version。原作者 v22.22.2 不是 Node24；有既存可用 Node24 可依原 runtime 選擇並記真原件，不安裝/升級、不改 runtime gate、不假版本。Cloud dependency preflight 只讀本 checkout package/lock、實際 repo-local node_modules manifests/path/version、runtime path/version；不 product import/probe、新 shim/loader、借 controller／其他 checkout、搬 credentials。缺實際依賴則 exact missing dependency＋source候選＋0 focused，不能 mock 冒綠。

原 R1 本票 focused 至多一次；第一個新 RED 保完整 stdout/stderr/footer/partial/missing 即停，**執行後不再改任何 source/test/expected/fixture**、不重跑、不擴 suite、不額外 syntax probe。保17 OTHER_ASSERTION 未歸因者的真失敗block，改後實際結果如實記，不能用原 syntax 解釋剩失敗或硬寫全綠。成功也不擴測。

R1 evidence 只本票具名子目錄：README.md（完整/未完與精確依賴）、execution.json＋focused.stdout/focused.stderr（原空 stderr 也留）、source-baseline.json（新 seed，與執行版前 pin分帳）、source-before.json（**final 封版、真正執行前**）、source-after.json、executed/（5 owned 完整執行版）、effects-census.json＋receipts/（全部 actual ports）、normal/（cleanup前真原件）、delivery-manifest.json（排除自身逐實檔 bytes/SHA）。保 readonly K2/K3/4legacy/PQ共同inputs pins；source-before／executed／after／native交付 bytes 同版，不能 post-call偽造 before 或只hash替跑後改版背書。記實際作者/test/child PIDs、argv/cwd、UTC/ns開始結束、exit/timeout/cleanup，作者/controller分開。原證維持原件，新增R1證不能覆舊117/17/100。

只有 Root 真放本票 native task 後，作者精確 git add 自有5paths與新 R1 小證據（被ignore者才exact add -f）；不 add-A／整review／secret／模型思考／大媒體，不自行改 refs/seed/新 WT/全copy。source/task輸出由既有 launcher交付，0自行模型/agent/Cloud/Pi/VM/CI/正式writer/外送。

Done 要五組實質缺陷全補，原每 phase/target/catch/resume 正反證真、same-version final pins、C14/legacy/OS lock無退，並交 exact pending。只修兩種 syntax、只closed keys、只安全拒絕、只 transport fake-node、兩個舊 pre-call drift 測過，都不符合 Done。source候選仍交 Root／原review接受，不能自稱已accepted。

Reject：越兩source三tests／改readonly API、guard前後挪錯、final sidecar重生、只payload readback、漏terminal/alert/partial、operation由context選E、residue降legacy、typed變businesswrite、消弱舊stderr/assert、RAW_FIRST或OSlock退化、假Node/callback/PIDs、source跑後改版、缺finalbefore、追加focused/probe或budget。rollback僅不採本票 own hunks，不回退別人、不刪原件、不同步live。

K2／原92／43 rows／90 minimumgroups／same-version fullK2／C14／CI／fullS2／native／formal 全仍 held。seed release 是候選輸入，不是 source接受或本票 SUBMIT_RELEASE。

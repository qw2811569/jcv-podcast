【Root 現在正式提交 S-C 原R1唯一複驗】封件尚未送Pi為歷史狀態；現在僅依全部 supplied text 語意覆核。0工具/檔案IO/shell/tests/網路/agents。原R1已用且RED，只回有限source/proof結論，不授新Cloud、補修、重跑或apply。

原Pi R1唯一複驗，supplied-text only，0tools/施工/測試，尚未送。依原工單/完整初審/同版hunks與真raw裁定source和proof，列欠缺port/證據，不授補修/重跑。原R1已用firstRED停；四writer窄PASS不推全C，shelltestfile新regexp錯未載入，原117不得推PASS。normal/雙OS/fullK2/C14/43rows90/CI/native/formal皆未驗/held。

===== R1 WORKORDER =====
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

===== END =====

===== FULL INITIAL PI REPORT =====
**裁定：REJECT；存在真產品syntax RED及實質source缺陷，原Done亦INCOMPLETE。**

本次只依訊息原文審查，未使用工具；不授權修碼、重跑或新增修輪。

## 一、真raw的接受界線

- Node22真focused：117 tests／17 PASS／100 FAIL／0 skip。
- `main()`非async卻含`for await`，是**產品Node SyntaxError**，也使原reader CLI失效；不是fixture setup錯。
- shell真raw是line153的Bash `unexpected token ')'`，collector尚未到達。不能稱Python SyntaxError；第二個preclose heredoc錯位目前只有靜態依據。
- 兩個新增bound writer tests均FAIL，未證正常writer或REF_DRIFT guard。
- 17項OTHER_ASSERTION不能全歸因syntax；未提供的失敗block仍未完成歸因。
- 原source-before是seed；after／executed同交付不能補最終執行前pin。

## 二、保留的窄source進展

已加入既有Node檔內的固定writer分支，沒有第三writer模組；post-close closed15／writer closed8含REVIEW_REQUIRED、preclose closed11已列入。payload保stdin raw，targets及完整suffix基本符合設計，每target各呼叫一次K leaf。

原ready reader的兩status validator未被放寬；preclose沒有把ran_on硬等於B.selection_date。這些是source進展，尚無正常執行接受。

## 三、原owner內一次bounded correction map

### 1．先修兩種語法，但不能到此結案

**`check-post-close-witness.mjs:368–393`**

使stdin讀取位於合法async入口，完整讀完及validation後才入leaf；保正確await／錯誤退出，不能改成葉內等待。

**`post-close-trigger.sh:90–169、280–330`**

兩個新shell函式都必須移出原Python heredoc及legacy函式之外；正確配對delimiter，保留原Python atomic publication行為只供合法legacy branch。不能只改第一個`PY`便宣稱preclose也完成。

### 2．`publishOne:133–158`：checked pair尚未成立

目前只驗companion頂層keys；沒有驗nested closed keys、contract、payload triple、B triple、E/date/purpose/generation。final leaf也**沒有重讀stage companion**，而是重新生成另一份。

須在既有Node檔完成：

- checker前固定payload及sidecar兩份raw pins，驗完整closed7語義與同pair關係。
- leaf內重讀**兩份exact checked raw**，再核own B/fullsource及operation條件。
- final companion由已驗內容只改artifact_ref.path；不能用fresh資料重新生成來掩蓋stage companion漂移。
- canonical payload及sidecar均真readback核raw／triple；目前只readback payload。
- stage、promotion、partial、crash/resume及cleanup各自採證。既有partial不得被reader消費，也不能因source拒絕blind restore／重建canonical。
- 不宣稱兩rename原子；較早合法target成功與後一target拒絕分開記錄。

### 3．`validateWriterPayload:87–111`：closed keys不等於stage語義

post-close只完整限制兩種ready的phase／overall exit，其他writer狀態仍缺原caller語義；時間只是非空字串，lane exits亦未對照各原出口。

preclose缺checked_at／ran_on原時序及status與collect/check結果的一致性，例如錯誤check exit仍可搭PRECLOSE_READY。

依**原phase／exit／alert callsites**補mode-specific驗證，不創新門檻、不統一exit0。保preclose skipped→null、intake artifact_path及post_close_witness_written:false；ready reader仍維持原日期／recording限制。

### 4．CLI／operation／bound reader

**`parseCli`、`writeBoundPostCloseWitness`、`validateCurrentPostCloseWitness`**

- 新flags目前可重複覆寫；補重複、缺值、type及ABS physical root檢查。`Number(value)`不能把非字面`0|1`的輸入當合法alert。
- exported writer本身亦須拒未知mode／非法alert，不能只仰賴CLI。
- 原operation依registry／lane選E後再比context；不得以context選集。purpose須過實際operation gate，不只是重述K允許的兩個enum；range沿原需求核驗。
- `--check`目前忽略新context flags，仍只讀legacy payload。bound check須唯讀核payload＋own companion＋immutable B/fullrefs；缺context／partial必拒，不能補檔或用ambient PIN換來源。
- 保原public reader及legacy CLI輸出契約。現在在`POST_CLOSE_WITNESS_BLOCKED`與原message間插入name/code，**會破壞本包仍保留的原stderr assertions**；不能改assert迎合。bound機械錯誤收據另按既定契約保真。

### 5．shell routing／children／typed失敗

`BOUND_WITNESS_WRITER`目前只看額外argv，已有bound residue但漏flags仍可進Python legacy。

在原RAW_FIRST分類之後、真正需要publication時完成required routing；所有bound writer caller都須保原child exit/stderr並直接停止，不能只修`block_run`／`defer_run`兩處。

另外：

- `run_or_block:334–343`仍把所有child非零交`block_run`；typed source拒絕不能先再寫BLOCKED witness。
- 真collector／slot／release等原child ports須傳已封context；不改A/B source，不自造它們的替代port。
- consumed delivered／handoff-retry仍先分類，不能為取得B/context提前resolver、K import故障或writer。
- 原producer OS lock所有權、BUSY不搶不刪、C14 literal closure及retry no-write原assert全部保留。PID／JSON不能替代ownership。
- 新增頂層K依賴是否影響legacy／consumed故障隔離，須用原測試與caller證據確認，不能只憑「分類位置未改」宣告不退。

## 四、必需的normal與A/B雙process證據

**正常：** 真shell→真Node writer→原current reader；展開原RUNNING、兩ready、BLOCKED、PENDING、DEFERRED、SKIPPED、REVIEW_REQUIRED及各實際phase／alert／retry／catch／resume。每run/latest/alert/preclose target交payload、companion、B/G/full refs及publication/readback原件；preclose不得動post-close latest。terminal writer合法，不表示ready reader應接受terminal。

A/B/V實件是全鏈資料依賴，可精確列pending；但不能用此免除已有frozen fixture可做的真writer正常證明。fake-node只算transport。

**負例：** 每原actual target／phase／crash-resume port，A真process在leaf外barrier，B另一真process改bound own ref；A下一實際publication counter=0。保存PID/start、barrier、actual typed error/cause、callback及canonical bytes/SHA/inode或missing態。既有新增測試是**呼叫writer前就漂移**，即使修到PASS，也不能代這組interleaving證明。

另交consumed delivered/retry在baseline/import故障下的brief／staged／witness不變及collector0/model0；producer contention及失敗釋鎖保原測試。

## 五、後續邊界

上述全部靜態修齊後，才由Root在原一次定點修正／整合budget內具名release既定focused及原proof；保首次RED，第一個新RED仍停，不追加probe洗綠。

只改S-C兩source／三existing tests及具名evidence；不改helper、其他owner、金融尺或原assert。缺失before／actual／normal／雙process證據不能metadata回填。

**S-C未接受；K2、原92、43rows/90groups、same-version fullK2/C14/CI及fullS2/native/formal全部held。**

===== END =====

===== ALL TWO PRODUCT HUNKS =====
diff --git a/podcast/tools/post-close-trigger.sh b/podcast/tools/post-close-trigger.sh
index 75b2d14a68377db581d6397c02f396383d26fef0..e68bb17382fdcfcef14c89dc37074b571cb3fcd6 100755
--- a/podcast/tools/post-close-trigger.sh
+++ b/podcast/tools/post-close-trigger.sh
@@ -105,89 +105,91 @@ write_witness_legacy() {
 import json
 import os
 import sys
 from datetime import datetime, timezone
 from pathlib import Path
 
 run_path, latest_path, alert_path = map(Path, sys.argv[1:4])
 witness = {
     "schema_version": "post-close-operational-witness/v1",
     "run_id": os.environ["PODCAST_WITNESS_RUN_ID"],
     "started_at": os.environ["PODCAST_WITNESS_STARTED_AT"],
     "updated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
     "status": os.environ["PODCAST_WITNESS_STATUS"],
     "phase": os.environ["PODCAST_WITNESS_PHASE"],
     "exit_code": int(os.environ["PODCAST_WITNESS_EXIT"]),
     "episode": "auto",
     "node_path": os.environ["PODCAST_WITNESS_NODE_BIN"],
     "node_version": os.environ["PODCAST_WITNESS_NODE_VERSION"],
     "recording_lane_exit_code": int(os.environ["PODCAST_WITNESS_RECORDING_EXIT"]),
     "release_lane_exit_code": int(os.environ["PODCAST_WITNESS_RELEASE_EXIT"]),
     "strategy_evaluation_exit_code": int(os.environ["PODCAST_WITNESS_EVALUATION_EXIT"]),
     "message": os.environ["PODCAST_WITNESS_MESSAGE"],
     "log_path": os.environ["PODCAST_WITNESS_LOG"],
 }
 
-# Bound execution keeps JSON construction outside the K leaf.  The Node callee reads the
-# complete raw payload before validation and owns every fixed publication/sidecar pair.
+def atomic_write(target, payload):
+    target.parent.mkdir(parents=True, exist_ok=True)
+    temporary = target.with_name(f"{target.name}.tmp-{os.getpid()}")
+    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
+    os.replace(temporary, target)
+
+atomic_write(run_path, witness)
+atomic_write(latest_path, witness)
+if os.environ["PODCAST_WITNESS_ALERT"] == "1":
+    atomic_write(alert_path, witness)
+PY
+}
+
+# Bound execution keeps JSON construction outside the K leaf. The Node callee reads
+# the complete raw payload and exclusively owns every fixed publication/sidecar pair.
 write_witness() {
   if [ "$BOUND_WITNESS_WRITER" -eq 0 ]; then
     write_witness_legacy "$@"
     return $?
   fi
   local status="$1" phase="$2" exit_code="$3" message="$4" alert="$5" payload
   payload="$(PODCAST_WITNESS_STATUS="$status" PODCAST_WITNESS_PHASE="$phase" PODCAST_WITNESS_EXIT="$exit_code" PODCAST_WITNESS_MESSAGE="$message" \
     PODCAST_WITNESS_RUN_ID="$RUN_ID" PODCAST_WITNESS_STARTED_AT="$STARTED_AT" PODCAST_WITNESS_NODE_BIN="$NODE_BIN" \
     PODCAST_WITNESS_NODE_VERSION="$NODE_VERSION" PODCAST_WITNESS_RECORDING_EXIT="$RECORDING_RC" PODCAST_WITNESS_RELEASE_EXIT="$RELEASE_RC" \
     PODCAST_WITNESS_EVALUATION_EXIT="$EVALUATION_RC" PODCAST_WITNESS_LOG="$LOG" /usr/bin/python3 - <<'PY'
 import json, os
 from datetime import datetime, timezone
 print(json.dumps({
  "schema_version":"post-close-operational-witness/v1","run_id":os.environ["PODCAST_WITNESS_RUN_ID"],
  "started_at":os.environ["PODCAST_WITNESS_STARTED_AT"],"updated_at":datetime.now(timezone.utc).isoformat().replace("+00:00","Z"),
  "status":os.environ["PODCAST_WITNESS_STATUS"],"phase":os.environ["PODCAST_WITNESS_PHASE"],"exit_code":int(os.environ["PODCAST_WITNESS_EXIT"]),
  "episode":"auto","node_path":os.environ["PODCAST_WITNESS_NODE_BIN"],"node_version":os.environ["PODCAST_WITNESS_NODE_VERSION"],
  "recording_lane_exit_code":int(os.environ["PODCAST_WITNESS_RECORDING_EXIT"]),"release_lane_exit_code":int(os.environ["PODCAST_WITNESS_RELEASE_EXIT"]),
  "strategy_evaluation_exit_code":int(os.environ["PODCAST_WITNESS_EVALUATION_EXIT"]),"message":os.environ["PODCAST_WITNESS_MESSAGE"],"log_path":os.environ["PODCAST_WITNESS_LOG"]
 },ensure_ascii=False,indent=2))
 PY
 )" || return $?
   printf '%s\n' "$payload" | "$NODE_BIN" tools/check-post-close-witness.mjs \
     --write-witness post-close --alert "$alert" "${CALENDAR_CONTEXT_ARGS[@]}"
-}
-
-def atomic_write(target, payload):
-    target.parent.mkdir(parents=True, exist_ok=True)
-    temporary = target.with_name(f"{target.name}.tmp-{os.getpid()}")
-    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
-    os.replace(temporary, target)
-
-atomic_write(run_path, witness)
-atomic_write(latest_path, witness)
-if os.environ["PODCAST_WITNESS_ALERT"] == "1":
-    atomic_write(alert_path, witness)
-PY
+  local writer_rc=$?
+  if [ "$writer_rc" -ne 0 ]; then exit "$writer_rc"; fi
 }
 
 emit_alert() {
   local message="$1"
   local desktop_message="${2:-盤後流程需要檢查，請看本輪執行紀錄}"
   echo "$(log_stamp) ALERT $message" >> "$LOG"
   if [ "${PODCAST_DISABLE_DESKTOP_ALERT:-0}" != "1" ]; then
     /usr/bin/logger -t jiucai-podcast-postclose "$message"
     # 桌面通知只有 Mac 有；Linux 只留 logger（journald）與本輪 alert 回執。測試用 PODCAST_OSASCRIPT_BIN 明示時照跑。
     if [ "$(uname -s)" = Darwin ] || [ -n "${PODCAST_OSASCRIPT_BIN:-}" ]; then
       "${PODCAST_OSASCRIPT_BIN:-/usr/bin/osascript}" -e 'on run argv' -e 'display notification (item 1 of argv) with title "韭菜之聲 production alert"' -e 'end run' "$desktop_message" >/dev/null 2>&1 || true
     fi
   fi
 }
 
 prepare_weekly_scorecard() {
   "$NODE_BIN" tools/run-weekly-scorecard.mjs --episode "$ACTIVE_EPISODE" --prepare >> "$LOG" 2>&1
   local card_rc=$?
   if [ "$card_rc" -ne 0 ]; then
     emit_alert "每週對帳單需處理：${ACTIVE_EPISODE} exit=${card_rc}；請看 每週對帳單.html 與 .tmp/weekly-scorecard/last-attempt.json"
   else
     echo "$(log_stamp) 每週對帳單完成：${ACTIVE_EPISODE}；固定入口 每週對帳單.html" >> "$LOG"
     if [ "${PODCAST_DISABLE_DESKTOP_ALERT:-0}" != "1" ] && [ "$(uname -s)" = Darwin ]; then
       /usr/bin/osascript -e 'display notification "每週對帳單圖片已備妥，請看 podcast／每週對帳單.html" with title "韭菜之聲"' >/dev/null 2>&1 || true
     fi
@@ -281,86 +283,93 @@ write_preclose_receipt_legacy() {
   /usr/bin/python3 - \
     "$LOG_DIR/preclose-latest.json" "$ACTIVE_EPISODE" "$1" "$2" "$RUN_ID" "$TODAY" "$3" <<'PRECLOSE_RECEIPT_PY'
 import json
 import os
 import sys
 from datetime import datetime, timezone
 from pathlib import Path
 
 target = Path(sys.argv[1])
 collect_rc, check_rc = int(sys.argv[3]), int(sys.argv[4])
 # 沒跑過的 collector 不給它一個 exit code。0 代表「跑了而且成功」，跳過就是 null，
 # 兩件事分開記，讀收據的人才分得出「盤前底這輪是新建的」還是「沿用已凍結的」。
 disposition = sys.argv[7]
 skipped = disposition == "skipped-existing"
 receipt = {
     "schema_version": "post-close-preclose-lane/v1",
     "episode": sys.argv[2], "run_id": sys.argv[5], "ran_on": sys.argv[6],
     "checked_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
     "status": "PRECLOSE_READY" if (skipped or collect_rc == 0) and check_rc == 0 else "BLOCKED",
     "collect_disposition": disposition,
     "collect_exit_code": None if skipped else collect_rc, "check_exit_code": check_rc,
     "artifact_path": f"{sys.argv[2]}/editorial-intake.preclose.json",
     "post_close_witness_written": False,
 }
 
+temporary = target.with_name(f"{target.name}.tmp-{os.getpid()}")
+temporary.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
+os.replace(temporary, target)
+PRECLOSE_RECEIPT_PY
+}
+
 write_preclose_receipt() {
   if [ "$BOUND_WITNESS_WRITER" -eq 0 ]; then
     write_preclose_receipt_legacy "$@"
     return $?
   fi
   local collect_rc="$1" check_rc="$2" disposition="$3" payload
   payload="$(/usr/bin/python3 - "$ACTIVE_EPISODE" "$collect_rc" "$check_rc" "$RUN_ID" "$TODAY" "$disposition" <<'PY'
 import json, sys
 from datetime import datetime, timezone
 episode, collect, check, run_id, today, disposition=sys.argv[1:]
 skipped=disposition=="skipped-existing"
 print(json.dumps({"schema_version":"post-close-preclose-lane/v1","episode":episode,"run_id":run_id,"ran_on":today,
  "checked_at":datetime.now(timezone.utc).isoformat().replace("+00:00","Z"),"status":"PRECLOSE_READY" if (skipped or int(collect)==0) and int(check)==0 else "BLOCKED",
  "collect_disposition":disposition,"collect_exit_code":None if skipped else int(collect),"check_exit_code":int(check),
  "artifact_path":f"{episode}/editorial-intake.preclose.json","post_close_witness_written":False},ensure_ascii=False,indent=2))
 PY
 )" || return $?
   printf '%s\n' "$payload" | "$NODE_BIN" tools/check-post-close-witness.mjs \
     --write-witness preclose --alert 0 "${CALENDAR_CONTEXT_ARGS[@]}"
-}
-temporary = target.with_name(f"{target.name}.tmp-{os.getpid()}")
-temporary.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
-os.replace(temporary, target)
-PRECLOSE_RECEIPT_PY
+  local writer_rc=$?
+  if [ "$writer_rc" -ne 0 ]; then exit "$writer_rc"; fi
 }
 
 # 跑一個 producer／checker，非零就 block（寫 witness + alert + 用原 exit code 離開）。
 # 前兩個參數是 witness phase 與人話說明，其餘原樣轉給 node。
 run_or_block() {
   local phase="$1"
   local label="$2"
   shift 2
   COMMAND_LOG_START=$(( $(wc -l < "$LOG") + 1 ))
   "$NODE_BIN" "$@" >> "$LOG" 2>&1
   local rc=$?
   if [ "$rc" -ne 0 ]; then
+    if tail -n +"$COMMAND_LOG_START" "$LOG" | /usr/bin/grep -Eq 'critical=true|code=(REF_DRIFT|REF_MISSING|SOURCE_INVALID|PIN_INVALID|LINKAGE_INVALID|RANGE_INVALID|PRIVATE_HANDLE_REQUIRED)'; then
+      tail -n +"$COMMAND_LOG_START" "$LOG" >&2
+      exit "$rc"
+    fi
     block_run "$phase" "$rc" "${label}（exit ${rc}）"
   fi
 }
 
 # 保留 witness bytes 的 BLOCK，只給重試路徑用。
 # 為什麼不能沿用 block_run：它會 write_witness，而重試的整個重點就是不動 latest.json——
 # 那份 bytes 正是已交接 brief 綁的 SHA，覆寫等於在 Cowork 背後把來源抽掉。
 # 診斷寫進既有 log 的 RETRY_BLOCKED 行＋ emit_alert，不另開收據家族。
 block_retry() {
   local phase="$1"
   local exit_code="$2"
   local message="$3"
   echo "$(log_stamp) RETRY_BLOCKED episode=${ACTIVE_EPISODE} mode=${RAW_FIRST_MODE} phase=${phase} exit=${exit_code} witness_preserved=true ${message}" >> "$LOG"
   emit_alert "$message"
   exit "$exit_code"
 }
 
 # run_or_block 的重試版：紅了走 block_retry，不寫 witness。
 run_or_block_retry() {
   local phase="$1"
   local label="$2"
   shift 2
   "$NODE_BIN" "$@" >> "$LOG" 2>&1
   local rc=$?
   if [ "$rc" -ne 0 ]; then
diff --git a/podcast/tools/check-post-close-witness.mjs b/podcast/tools/check-post-close-witness.mjs
index 5f74bb51f1131286acec555ceeb5d958c7f06bd5..6cc40bf010c8c464056e741383f91a36fd7ccb5f 100644
--- a/podcast/tools/check-post-close-witness.mjs
+++ b/podcast/tools/check-post-close-witness.mjs
@@ -46,196 +46,241 @@ const PRECLOSE_KEYS = Object.freeze([
 ])
 const SHA256 = /^[a-f0-9]{64}$/u
 const RUN_ID = /^\d{8}T\d{6}Z-\d+$/u
 
 export class PostCloseWitnessError extends Error {
   constructor(message) {
     super(message)
     this.name = 'PostCloseWitnessError'
     this.code = 'POST_CLOSE_WITNESS_BLOCKED'
   }
 }
 
 function fail(message) {
   throw new PostCloseWitnessError(message)
 }
 
 const hash = raw => createHash('sha256').update(raw).digest('hex')
 const refFor = (relative, raw) => ({ path: relative, bytes: raw.length, sha256: hash(raw) })
 function exactKeys(value, keys, label) {
   if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} 根節點必須是 object`)
   const actual = Object.keys(value)
   const unknown = actual.filter(key => !keys.includes(key))
   const missing = keys.filter(key => !Object.hasOwn(value, key))
   if (unknown.length || missing.length) fail(`${label} keys 必須 closed（unknown=${unknown.join(',')} missing=${missing.join(',')}）`)
 }
+function parseClosedJson(raw, label) {
+  const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw)
+  if (text.includes('\uFFFD')) fail(`${label} 必須是有效 UTF-8`)
+  let at = 0
+  const ws = () => { while (/\s/u.test(text[at] ?? '')) at += 1 }
+  const string = () => { const start = at++; while (at < text.length) { if (text[at] === '\\') at += 2; else if (text[at++] === '"') return JSON.parse(text.slice(start, at)) }; throw new Error('unterminated string') }
+  const value = () => {
+    ws()
+    if (text[at] === '{') { at += 1; ws(); const keys = new Set(); if (text[at] !== '}') for (;;) { ws(); if (text[at] !== '"') throw new Error('object key'); const key = string(); if (keys.has(key)) fail(`${label} 有重複 key：${key}`); keys.add(key); ws(); if (text[at++] !== ':') throw new Error('colon'); value(); ws(); if (text[at] === '}') break; if (text[at++] !== ',') throw new Error('comma') }; at += 1; return }
+    if (text[at] === '[') { at += 1; ws(); if (text[at] !== ']') for (;;) { value(); ws(); if (text[at] === ']') break; if (text[at++] !== ',') throw new Error('comma') }; at += 1; return }
+    if (text[at] === '"') { string(); return }
+    const match = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/u.exec(text.slice(at)); if (!match) throw new Error('value'); at += match[0].length
+  }
+  try { value(); ws(); if (at !== text.length) throw new Error('trailing bytes'); return JSON.parse(text) } catch (error) { if (error instanceof PostCloseWitnessError) throw error; fail(`${label} 無法解析：${error.message}`) }
+}
 function parseDate(value, label) {
   if (!/^\d{4}-\d{2}-\d{2}$/u.test(String(value))) fail(`${label} 必須是 YYYY-MM-DD`)
   const date = new Date(`${value}T00:00:00Z`)
   if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail(`${label} 不是有效日期`)
 }
 function safeTarget(root, relative, label) {
   if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.includes('\\') || relative.split('/').includes('..')) fail(`${label} path 不合法`)
   const target = path.resolve(root, relative)
   if (target !== root && !target.startsWith(`${root}${path.sep}`)) fail(`${label} 越出 podcast root`)
   let cursor = root
   for (const part of relative.split('/')) {
     cursor = path.join(cursor, part)
     if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink()) fail(`${label} path 不得包含 symlink`)
   }
   return target
 }
 function validateWriterPayload(mode, payload, alert) {
+  if (!['post-close', 'preclose'].includes(mode) || !Number.isInteger(alert) || ![0, 1].includes(alert)) fail('writer mode/alert 不合法')
   if (mode === 'post-close') {
     exactKeys(payload, POST_CLOSE_WITNESS_KEYS, 'post-close witness')
     if (payload.schema_version !== POST_CLOSE_WITNESS_SCHEMA_VERSION) fail('post-close schema_version 不合法')
     if (!RUN_ID.test(payload.run_id)) fail('run_id 不合法')
     if (!WRITER_STATUSES.includes(payload.status)) fail('writer status 不在 closed8')
     for (const field of ['run_id','started_at','updated_at','status','phase','episode','node_path','node_version','message','log_path']) assertString(payload[field], field)
     for (const field of ['exit_code','recording_lane_exit_code','release_lane_exit_code','strategy_evaluation_exit_code']) assertInteger(payload[field], field)
     if (payload.episode !== 'auto') fail('episode 必須是 auto')
-    if (payload.status === 'READY' && (payload.phase !== 'complete' || payload.exit_code !== 0)) fail('READY phase/exit 語意不合法')
+    const started = Date.parse(payload.started_at), updated = Date.parse(payload.updated_at)
+    if (!Number.isFinite(started) || !Number.isFinite(updated) || updated < started) fail('witness timestamps/順序不合法')
+    if (payload.status === 'RUNNING' && (payload.phase !== 'preflight' || payload.exit_code !== 0 || alert !== 0)) fail('RUNNING phase/exit/alert 語意不合法')
+    if (payload.status === 'READY' && (payload.phase !== 'complete' || payload.exit_code !== 0 || alert !== 0)) fail('READY phase/exit 語意不合法')
     if (payload.status === 'RECORDING_DATA_READY_RELEASE_BLOCKED' && (payload.phase !== 'release-best-effort' || payload.exit_code !== 0)) fail('blocked-release phase/exit 語意不合法')
-    if (alert === 1 && !['BLOCKED','PENDING_OFFICIAL_DATA','REVIEW_REQUIRED'].includes(payload.status)) fail('alert=1 只允許阻擋狀態')
+    if (payload.status === 'DEFERRED' && (payload.exit_code !== 0 || alert !== 0)) fail('DEFERRED phase/exit/alert 語意不合法')
+    if (payload.status === 'SKIPPED' && (payload.phase !== 'calendar' || payload.exit_code !== 0 || alert !== 0)) fail('SKIPPED phase/exit/alert 語意不合法')
+    if (['BLOCKED','PENDING_OFFICIAL_DATA','REVIEW_REQUIRED'].includes(payload.status) && alert !== 1) fail('阻擋狀態必須 alert=1')
+    if (payload.status === 'REVIEW_REQUIRED' && payload.exit_code !== 3) fail('REVIEW_REQUIRED exit 必須是 3')
     return
   }
   exactKeys(payload, PRECLOSE_KEYS, 'preclose receipt')
   if (alert !== 0) fail('preclose 只允許 --alert 0')
   if (payload.schema_version !== 'post-close-preclose-lane/v1' || !/^ep[1-9]\d*$/u.test(payload.episode)) fail('preclose identity 不合法')
   if (!RUN_ID.test(payload.run_id)) fail('preclose run_id 不合法')
   parseDate(payload.ran_on, 'ran_on')
+  if (!Number.isFinite(Date.parse(payload.checked_at))) fail('checked_at 必須是有效 timestamp')
   if (!['PRECLOSE_READY','BLOCKED'].includes(payload.status)) fail('preclose status 不合法')
   if (!['created','skipped-existing'].includes(payload.collect_disposition)) fail('collect_disposition 不合法')
   if (payload.collect_disposition === 'skipped-existing' ? payload.collect_exit_code !== null : !Number.isInteger(payload.collect_exit_code)) fail('collect_exit_code/disposition 不一致')
   assertInteger(payload.check_exit_code, 'check_exit_code')
+  if ((payload.status === 'PRECLOSE_READY') !== (payload.check_exit_code === 0 && (payload.collect_disposition === 'skipped-existing' || payload.collect_exit_code === 0))) fail('preclose status 與 collect/check exit 不一致')
   if (payload.artifact_path !== `${payload.episode}/editorial-intake.preclose.json` || payload.post_close_witness_written !== false) fail('preclose artifact/witness 語意不合法')
 }
 function parseDescriptor(raw) {
-  let descriptor
-  try { descriptor = JSON.parse(raw) } catch (error) { fail(`--calendar-source-json 無法解析：${error.message}`) }
+  const descriptor = parseClosedJson(raw, '--calendar-source-json')
   exactKeys(descriptor, ['profile','binding_ref','view_generation'], 'calendar source descriptor')
   exactKeys(descriptor.binding_ref, ['path','bytes','sha256'], 'binding_ref')
   if (descriptor.profile !== CALENDAR_SOURCE_PROFILE || !Number.isSafeInteger(descriptor.binding_ref.bytes) || descriptor.binding_ref.bytes < 0 || !SHA256.test(descriptor.binding_ref.sha256) || !SHA256.test(descriptor.view_generation)) fail('calendar source descriptor 不合法')
   return descriptor
 }
 function companion(handle, artifactRef, episode) {
   return {
     contract: 'calendar-source-companion/v1', artifact_ref: artifactRef,
     binding_ref: handle.binding_ref, episode, date: handle.data.B.selection_date,
     purpose: handle.data.B.purpose, generations: { view_generation: handle.view_generation },
   }
 }
 function atomicReplace(file, raw) {
   fs.mkdirSync(path.dirname(file), { recursive: true })
   const temporary = `${file}.tmp-${process.pid}`
   fs.writeFileSync(temporary, raw, { flag: 'wx' })
   fs.renameSync(temporary, file)
 }
 function publishOne({ root, relative, raw, handle, episode }) {
   const stageRel = `${relative}.stage-${process.pid}`
   const stageFile = safeTarget(root, stageRel, 'stage payload')
   const stageCompRel = `${stageRel}.calendar-source.json`
   const stageCompFile = safeTarget(root, stageCompRel, 'stage companion')
   fs.mkdirSync(path.dirname(stageFile), { recursive: true })
   fs.writeFileSync(stageFile, raw, { flag: 'wx' })
   const stageCompRaw = Buffer.from(`${JSON.stringify(companion(handle, refFor(stageRel, raw), episode), null, 2)}\n`)
   fs.writeFileSync(stageCompFile, stageCompRaw, { flag: 'wx' })
   // The stage checker consumes the exact raw pair; it is deliberately not the ready-only public reader.
   if (!fs.readFileSync(stageFile).equals(raw)) fail('stage payload drifted before promotion')
-  const checkedComp = JSON.parse(fs.readFileSync(stageCompFile))
+  const checkedPayloadRaw = fs.readFileSync(stageFile)
+  const checkedCompRaw = fs.readFileSync(stageCompFile)
+  const checkedComp = parseClosedJson(checkedCompRaw, 'companion')
   exactKeys(checkedComp, ['contract','artifact_ref','binding_ref','episode','date','purpose','generations'], 'companion')
+  exactKeys(checkedComp.artifact_ref, ['path','bytes','sha256'], 'companion.artifact_ref')
+  exactKeys(checkedComp.binding_ref, ['path','bytes','sha256'], 'companion.binding_ref')
+  exactKeys(checkedComp.generations, ['view_generation'], 'companion.generations')
+  const expectedStageRef = refFor(stageRel, checkedPayloadRaw)
+  if (checkedComp.contract !== 'calendar-source-companion/v1' || JSON.stringify(checkedComp.artifact_ref) !== JSON.stringify(expectedStageRef) ||
+      JSON.stringify(checkedComp.binding_ref) !== JSON.stringify(handle.binding_ref) || checkedComp.episode !== episode ||
+      checkedComp.date !== handle.data.B.selection_date || checkedComp.purpose !== handle.data.B.purpose ||
+      checkedComp.generations.view_generation !== handle.view_generation) fail('checked companion 語意不合法')
   const finalRef = refFor(relative, raw)
   consumeCalendarSourceBindingLeaf({ podcastDir: root, handle, effect: fresh => {
-    if (!fs.readFileSync(stageFile).equals(raw) || fresh.view_generation !== handle.view_generation || fresh.data.B.episode !== episode) fail('checked pair/source drifted before publication')
+    const leafPayload = fs.readFileSync(stageFile), leafCompRaw = fs.readFileSync(stageCompFile)
+    if (!leafPayload.equals(checkedPayloadRaw) || !leafCompRaw.equals(checkedCompRaw) || fresh.view_generation !== handle.view_generation ||
+        JSON.stringify(fresh.binding_ref) !== JSON.stringify(handle.binding_ref) || fresh.data.B.episode !== episode ||
+        fresh.data.B.selection_date !== checkedComp.date || fresh.data.B.purpose !== checkedComp.purpose) fail('checked pair/source drifted before publication')
     const target = safeTarget(root, relative, 'witness target')
     const sidecar = safeTarget(root, `${relative}.calendar-source.json`, 'witness companion')
+    const finalComp = structuredClone(checkedComp)
+    finalComp.artifact_ref.path = relative
+    const finalCompRaw = Buffer.from(`${JSON.stringify(finalComp, null, 2)}\n`)
     atomicReplace(target, raw)
-    atomicReplace(sidecar, Buffer.from(`${JSON.stringify(companion(fresh, finalRef, episode), null, 2)}\n`))
-    if (!fs.readFileSync(target).equals(raw)) fail('published payload readback drifted')
+    atomicReplace(sidecar, finalCompRaw)
+    if (!fs.readFileSync(target).equals(raw) || !fs.readFileSync(sidecar).equals(finalCompRaw)) fail('published pair readback drifted')
+    if (JSON.stringify(parseClosedJson(fs.readFileSync(sidecar), 'published companion').artifact_ref) !== JSON.stringify(finalRef)) fail('published companion triple drifted')
   } })
   fs.unlinkSync(stageFile)
   fs.unlinkSync(stageCompFile)
   return { artifact_ref: finalRef, companion_ref: refFor(`${relative}.calendar-source.json`, fs.readFileSync(path.join(root, `${relative}.calendar-source.json`))) }
 }
 
 export function writeBoundPostCloseWitness({ podcastRoot, calendarSourceEpisode, selectionDate, calendarSourceJson, mode, alert, raw }) {
+  if (typeof podcastRoot !== 'string' || !path.isAbsolute(podcastRoot)) fail('--podcast-root 必須是 physical ABS path')
   const root = fs.realpathSync(podcastRoot)
+  if (path.normalize(podcastRoot) !== root) fail('--podcast-root 必須是 physical ABS repo/podcast path')
   if (!Buffer.isBuffer(raw) || raw.length === 0) fail('stdin 必須是一份完整非空 UTF-8 JSON')
-  let payload
-  try { payload = JSON.parse(raw.toString('utf8')) } catch (error) { fail(`stdin JSON 無法解析：${error.message}`) }
+  const payload = parseClosedJson(raw, 'stdin JSON')
   validateWriterPayload(mode, payload, alert)
   const descriptor = parseDescriptor(calendarSourceJson)
-  const active = activeEpisodeContract(root, calendarSourceEpisode)
+  const active = activeEpisodeContract(root)
   const handle = readCalendarSourceBinding({ podcastDir: root, bindingRef: descriptor.binding_ref, episode: calendarSourceEpisode })
   if (descriptor.view_generation !== handle.view_generation || handle.data.B.episode !== calendarSourceEpisode || active.episodeArg !== calendarSourceEpisode || handle.data.B.selection_date !== selectionDate || active.airDate !== selectionDate) fail('operation/context/B identity 不一致')
   if (handle.data.B.purpose !== 'FORWARD_ISSUANCE' && handle.data.B.purpose !== 'RECORDING_KNOWN_FACTS') fail('binding purpose 不適用 witness writer')
   if (mode === 'preclose' && payload.episode !== calendarSourceEpisode) fail('preclose payload episode 與 operation target 不一致')
   const targets = mode === 'preclose'
     ? ['.tmp/post-close/preclose-latest.json']
     : [`.tmp/post-close/runs/${payload.run_id}.json`, '.tmp/post-close/latest.json', ...(alert ? [`.tmp/post-close/alerts/${payload.run_id}.json`] : [])]
   return { mode, targets: targets.map(relative => publishOne({ root, relative, raw, handle, episode: calendarSourceEpisode })) }
 }
 
 function readJsonObject(file, label) {
   let value
   try {
     value = JSON.parse(fs.readFileSync(file, 'utf8'))
   } catch (error) {
     fail(`${label} 無法讀取或解析：${error.message}`)
   }
   if (!value || typeof value !== 'object' || Array.isArray(value)) {
     fail(`${label} 根節點必須是 object`)
   }
   return value
 }
 
 function resolveRegularFile(podcastDir, relativePath, label) {
   const root = path.resolve(podcastDir)
   const target = path.resolve(root, relativePath)
   const relative = path.relative(root, target)
   if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) {
     fail(`${label} 越出 podcast root：${relativePath}`)
   }
   let stats
   try {
     stats = fs.lstatSync(target)
   } catch (error) {
     fail(`${label} 缺檔或無法讀取：${relativePath}（${error.message}）`)
   }
   if (stats.isSymbolicLink() || !stats.isFile()) {
     fail(`${label} 必須是 regular file 且不得為 symlink：${relativePath}`)
   }
   const rootReal = fs.realpathSync(root)
   const targetReal = fs.realpathSync(target)
   const realRelative = path.relative(rootReal, targetReal)
   if (realRelative.startsWith(`..${path.sep}`) || realRelative === '..' || path.isAbsolute(realRelative)) {
     fail(`${label} realpath 越出 podcast root：${relativePath}`)
   }
   return targetReal
 }
 
-function activeEpisodeContract(podcastDir, expectedEpisodeArg) {
+function activeEpisodeContract(podcastDir, expectedEpisodeArg = null) {
+  if (expectedEpisodeArg === null) {
+    const registryPath = resolveRegularFile(podcastDir, 'episode-registry.json', 'episode registry')
+    expectedEpisodeArg = readJsonObject(registryPath, 'episode registry').active_episode
+  }
   if (!/^ep[1-9][0-9]*$/.test(String(expectedEpisodeArg ?? ''))) {
     fail(`--episode 必須是 ep<N>，收到「${String(expectedEpisodeArg ?? '')}」`)
   }
   const registryPath = resolveRegularFile(podcastDir, 'episode-registry.json', 'episode registry')
   const registry = readJsonObject(registryPath, 'episode registry')
   if (registry.active_episode !== expectedEpisodeArg) {
     fail(`只允許 active_episode：requested=${expectedEpisodeArg} active=${String(registry.active_episode)}`)
   }
   const entry = registry.episodes?.[expectedEpisodeArg]
   if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
     fail(`episode registry 缺 active entry=${expectedEpisodeArg}`)
   }
   if (!/^\d{4}-\d{2}-\d{2}$/.test(String(entry.air_date ?? ''))) {
     fail(`active air_date 不合法：${String(entry.air_date ?? '')}`)
   }
   return { episodeArg: expectedEpisodeArg, airDate: entry.air_date }
 }
 
 function assertString(value, field) {
   if (typeof value !== 'string' || !value.trim()) fail(`${field} 必須是非空字串`)
 }
 
 function assertInteger(value, field) {
   if (!Number.isInteger(value)) fail(`${field} 必須是 integer`)
 }
@@ -283,114 +328,148 @@ export function validatePostCloseWitnessValue(witness, { airDate }) {
   }
   if (witness.status === 'READY' && witness.phase !== 'complete') {
     fail('status=READY 時 phase 必須是 complete')
   }
   if (witness.status === 'RECORDING_DATA_READY_RELEASE_BLOCKED' && witness.phase !== 'release-best-effort') {
     fail('status=RECORDING_DATA_READY_RELEASE_BLOCKED 時 phase 必須是 release-best-effort')
   }
   if (witness.exit_code !== 0) fail('exit_code 必須是 0')
   if (![0, 3].includes(witness.recording_lane_exit_code)) {
     fail('recording_lane_exit_code 只能是 0 或 3')
   }
   const witnessDate = taipeiCalendarDate(witness.started_at)
   if (witnessDate !== airDate) {
     fail(`started_at Asia/Taipei 日期漂移：active air_date=${airDate} witness=${witnessDate}`)
   }
   return {
     status: witness.status,
     recordingLaneExitCode: witness.recording_lane_exit_code,
     witnessDate,
   }
 }
 
 export function validateCurrentPostCloseWitness({
   podcastDir = DEFAULT_PODCAST_DIR,
   episodeArg,
+  podcastRoot = null,
+  calendarSourceEpisode = null,
+  selectionDate = null,
+  calendarSourceJson = null,
 }) {
   const active = activeEpisodeContract(podcastDir, episodeArg)
   const witnessFile = resolveRegularFile(podcastDir, POST_CLOSE_WITNESS_PATH, 'post-close witness')
+  const sidecarRelative = `${POST_CLOSE_WITNESS_PATH}.calendar-source.json`
+  const hasBoundEvidence = fs.existsSync(path.resolve(podcastDir, sidecarRelative))
+  const supplied = [podcastRoot, calendarSourceEpisode, selectionDate, calendarSourceJson].filter(value => value !== null)
+  if (hasBoundEvidence || supplied.length) {
+    if (supplied.length !== 4) fail('bound --check 缺完整 calendar source context')
+    if (!path.isAbsolute(podcastRoot) || fs.realpathSync(podcastRoot) !== fs.realpathSync(podcastDir)) fail('bound --check podcast root 不一致')
+    const descriptor = parseDescriptor(calendarSourceJson)
+    const selected = activeEpisodeContract(podcastDir)
+    if (selected.episodeArg !== calendarSourceEpisode || selected.episodeArg !== episodeArg || selected.airDate !== selectionDate) fail('bound --check operation/context 不一致')
+    const handle = readCalendarSourceBinding({ podcastDir, bindingRef: descriptor.binding_ref, episode: calendarSourceEpisode })
+    const raw = fs.readFileSync(witnessFile)
+    const compRaw = fs.readFileSync(resolveRegularFile(podcastDir, sidecarRelative, 'post-close witness companion'))
+    const comp = parseClosedJson(compRaw, 'post-close witness companion')
+    exactKeys(comp, ['contract','artifact_ref','binding_ref','episode','date','purpose','generations'], 'post-close witness companion')
+    exactKeys(comp.artifact_ref, ['path','bytes','sha256'], 'companion.artifact_ref')
+    exactKeys(comp.binding_ref, ['path','bytes','sha256'], 'companion.binding_ref')
+    exactKeys(comp.generations, ['view_generation'], 'companion.generations')
+    if (comp.contract !== 'calendar-source-companion/v1' || JSON.stringify(comp.artifact_ref) !== JSON.stringify(refFor(POST_CLOSE_WITNESS_PATH, raw)) ||
+        JSON.stringify(comp.binding_ref) !== JSON.stringify(handle.binding_ref) || comp.episode !== calendarSourceEpisode ||
+        comp.date !== selectionDate || comp.purpose !== handle.data.B.purpose || comp.generations.view_generation !== descriptor.view_generation ||
+        descriptor.view_generation !== handle.view_generation) fail('bound --check pair/source linkage 不一致')
+  }
   const witness = readJsonObject(witnessFile, 'post-close witness')
   const validated = validatePostCloseWitnessValue(witness, { airDate: active.airDate })
   return {
     ...active,
     ...validated,
     witness,
     path: POST_CLOSE_WITNESS_PATH,
   }
 }
 
 function parseCli(argv) {
   const options = {
     podcastDir: DEFAULT_PODCAST_DIR,
     episodeArg: null,
     check: false,
     writeWitness: null,
     alert: null,
     podcastRoot: null,
     calendarSourceEpisode: null,
     selectionDate: null,
     calendarSourceJson: null,
   }
+  const seen = new Set()
   for (let index = 0; index < argv.length; index += 1) {
     const token = argv[index]
     if (token === '--check') {
       if (options.check) fail('--check 重複')
       options.check = true
       continue
     }
     if (token === '--episode' || token === '--podcast-dir' || token === '--write-witness' || token === '--alert' ||
         token === '--podcast-root' || token === '--calendar-source-episode' || token === '--selection-date' || token === '--calendar-source-json') {
+      if (seen.has(token)) fail(`${token} 重複`)
+      seen.add(token)
       const value = argv[index + 1]
       if (!value || value.startsWith('--')) fail(`${token} 缺值`)
       index += 1
       if (token === '--episode') options.episodeArg = value
       if (token === '--podcast-dir') options.podcastDir = path.resolve(value)
       if (token === '--write-witness') options.writeWitness = value
-      if (token === '--alert') options.alert = Number(value)
+      if (token === '--alert') { if (!/^[01]$/u.test(value)) fail('--alert 只允許字面 0 或 1'); options.alert = Number(value) }
       if (token === '--podcast-root') options.podcastRoot = value
       if (token === '--calendar-source-episode') options.calendarSourceEpisode = value
       if (token === '--selection-date') options.selectionDate = value
       if (token === '--calendar-source-json') options.calendarSourceJson = value
       continue
     }
     fail(`未知參數：${token}`)
   }
   if (options.check === Boolean(options.writeWitness)) fail('--check 與 --write-witness 必須且只能選一個')
   if (options.check && !options.episodeArg) fail('缺 --episode ep<N>')
+  if (options.check) {
+    const supplied = ['podcastRoot','calendarSourceEpisode','selectionDate','calendarSourceJson'].filter(key => options[key] !== null)
+    if (supplied.length !== 0 && supplied.length !== 4) fail('bound --check 缺完整 calendar source context')
+  }
   if (options.writeWitness) {
     if (!['post-close','preclose'].includes(options.writeWitness)) fail('--write-witness 只允許 post-close 或 preclose')
     if (![0, 1].includes(options.alert)) fail('--alert 只允許 0 或 1')
     for (const key of ['podcastRoot','calendarSourceEpisode','selectionDate','calendarSourceJson']) if (!options[key]) fail(`writer 缺 ${key}`)
     if (options.episodeArg || options.podcastDir !== DEFAULT_PODCAST_DIR) fail('writer 不接受 reader --episode/--podcast-dir')
   }
   return options
 }
 
-function main() {
+async function main() {
   try {
     const options = parseCli(process.argv.slice(2))
     if (options.writeWitness) {
       const chunks = []
       for await (const chunk of process.stdin) chunks.push(chunk)
       const result = writeBoundPostCloseWitness({
         podcastRoot: options.podcastRoot, calendarSourceEpisode: options.calendarSourceEpisode,
         selectionDate: options.selectionDate, calendarSourceJson: options.calendarSourceJson,
         mode: options.writeWitness, alert: options.alert, raw: Buffer.concat(chunks),
       })
       console.log(JSON.stringify({ status: 'WRITTEN', ...result }))
       return
     }
     const result = validateCurrentPostCloseWitness(options)
     console.log(
       `POST_CLOSE_WITNESS_PASS ${result.episodeArg} air_date=${result.airDate} ` +
       `status=${result.status} recording_lane_exit_code=${result.recordingLaneExitCode} ` +
       `path=${result.path}`,
     )
   } catch (error) {
     const cause = error?.cause ? ` cause=${error.cause.code ?? error.cause.name ?? 'Error'}:${error.cause.message}` : ''
-    console.error(`POST_CLOSE_WITNESS_BLOCKED name=${error.name ?? 'Error'} code=${error.code ?? 'UNKNOWN'} critical=${error.critical === true} ${error.message}${cause}`)
+    if (error?.critical === true) console.error(`POST_CLOSE_WITNESS_BLOCKED name=${error.name ?? 'Error'} code=${error.code ?? 'UNKNOWN'} critical=true ${error.message}${cause}`)
+    else console.error(`POST_CLOSE_WITNESS_BLOCKED ${error.message}${cause}`)
     process.exit(error instanceof PostCloseWitnessError ? 1 : 2)
   }
 }
 
 const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
-if (isMain) main()
+if (isMain) await main()

===== END =====

===== ALL THREE TEST HUNKS =====
diff --git a/podcast/tools/post-close-trigger.test.mjs b/podcast/tools/post-close-trigger.test.mjs
index 56a09e473f68ef8b5f6c6a857f5ebb1e0e8141aa..edc4f9ae89d534c5f045f7e97aff5175ba660632 100644
--- a/podcast/tools/post-close-trigger.test.mjs
+++ b/podcast/tools/post-close-trigger.test.mjs
@@ -1941,25 +1941,35 @@ test('bug7: dense but finite formal retry calendar covers official-data gap',()=
   assert.ok(match,line)
   return Number(match[1])*60+Number(match[2])
  }).sort((a,b)=>a-b)
  assert.deepEqual(friday,Array.from({length:40},(_,i)=>15*60+30+i*10),'Friday data retry ends at22:00; notification drain is a separate timer')
 })
 
 test('bug7: Wednesday retries start ten minutes after the 15:01 first attempt',()=>{
  const timer=fs.readFileSync(path.resolve(import.meta.dirname,'../..','deploy/systemd-user-formal/jcv-podcast-postclose.timer'),'utf8')
  for(const time of ['15:10','15:20','15:30'])assert.ok(timer.includes(`OnCalendar=Wed *-*-* ${time}:00 Asia/Taipei`),time)
 })
 
 test('review R1 bug7: official schema faults stay BLOCKED and last slot does not promise another retry', t=>{
  const options={today:'2026-08-28',dow:'5',now:'2026-08-28T18:00:00+08:00',registryEntry:{episode:54,air_date:'2026-08-28',weekday:'fri',slot_type:'fri'}}
  const fake=message=>`#!/bin/bash
  if [ "$1" = "--version" ]; then echo v24.13.1; exit 0; fi
  if [[ "$*" == *collect-editorial-intake.mjs* && "$*" == *postclose* ]]; then echo '${message}';exit 1;fi
  exit 0
  `
  const schema=makeFixture(t,fake('TPEx exDailyQ 缺必要表格或欄位'),options)
  assert.equal(schema.witness.status,'BLOCKED')
  const pending=makeFixture(t,fake('TPEx 當日官方盤後無資料'),options)
  assert.equal(pending.witness.status,'PENDING_OFFICIAL_DATA')
  assert.doesNotMatch(pending.witness.message,/下個排程補跑/)
  assert.match(pending.witness.message,/末輪|截止/)
 })
+
+test('R1 bound writer keeps both Python heredocs closed and never falls back after Node failure', () => {
+  const source = fs.readFileSync(triggerSource, 'utf8')
+  assert.match(source, /atomic_write\(alert_path, witness\)\nPY\n}\n\n# Bound execution/u)
+  assert.match(source, /post_close_witness_written":False[\s\S]*\nPY\n\)" \|\| return/u)
+  assert.equal((source.match(/^PRECLOSE_RECEIPT_PY$/gmu) ?? []).length, 1)
+  assert.match(source, /--write-witness post-close[\s\S]*if \[ "\$writer_rc" -ne 0 \]; then exit "\$writer_rc"; fi/u)
+  assert.match(source, /--write-witness preclose[\s\S]*if \[ "\$writer_rc" -ne 0 \]; then exit "\$writer_rc"; fi/u)
+  assert.doesNotMatch(source, /--write-witness[^\n]*(?:\|\| true|write_witness_legacy)/u)
+})
diff --git a/podcast/tools/post-close-producer-lock.test.mjs b/podcast/tools/post-close-producer-lock.test.mjs
index c2dd9872ba4838d48cf4d068b510ef3bfb5cdc20..0f83d40d9235007525e5a62b83ec8fe2f5ae2421 100644
--- a/podcast/tools/post-close-producer-lock.test.mjs
+++ b/podcast/tools/post-close-producer-lock.test.mjs
@@ -154,25 +154,35 @@ test('real producer shells: overlapping second does no work; failure releases OS
   assert.equal(fs.existsSync(path.join(f.root, 'entered-C')), true)
   assert.doesNotMatch(third.stderr, /POST_CLOSE_BUSY/u)
   assert.equal(fs.statSync(path.join(f.receipts, 'producer.lock')).ino, lockInode, 'lock inode must persist across owners')
   assert.deepEqual(f.invocations().filter(({ args }) => path.basename(args[0]) === 'collect-editorial-intake.mjs').map(({ label }) => label), ['A', 'C'])
 })
 
 for (const kind of ['symlink', 'directory']) {
   test(`producer lock ${kind} is rejected without touching witness or target`, async t => {
     const f = fixture(t)
     const lock = path.join(f.receipts, 'producer.lock')
     const target = path.join(f.root, 'protected-target')
     fs.writeFileSync(target, 'protected bytes\n')
     if (kind === 'symlink') fs.symlinkSync(target, lock)
     else fs.mkdirSync(lock)
     const before = fs.readFileSync(f.witness)
     const result = await f.start('B').done
     assert.equal(result.code, 2, result.stderr)
     assert.match(result.stderr, /POST_CLOSE_LOCK_BLOCKED/u)
     assert.deepEqual(f.invocations(), [])
     assert.deepEqual(fs.readFileSync(f.witness), before)
     assert.equal(fs.readFileSync(target, 'utf8'), 'protected bytes\n')
     if (kind === 'symlink') assert.equal(fs.readlinkSync(lock), target)
     else assert.equal(fs.statSync(lock).isDirectory(), true)
   })
 }
+
+test('R1 bound publication remains inside the existing producer OS-lock lifetime', () => {
+  const source = fs.readFileSync(triggerSource, 'utf8')
+  const lock = source.indexOf('exec 9>> "$PRODUCER_LOCK"')
+  const writer = source.indexOf('write_witness() {')
+  const main = source.indexOf('post-close trigger 啟動 run_id=')
+  assert.ok(lock >= 0 && writer > lock && main > writer)
+  assert.match(source.slice(lock, main), /--write-witness post-close/u)
+  assert.doesNotMatch(source, /rm\s+(?:-[^\s]+\s+)*["']?\$PRODUCER_LOCK/u)
+})
diff --git a/podcast/tools/check-post-close-witness.test.mjs b/podcast/tools/check-post-close-witness.test.mjs
index 6f0f8695405c9fb6c551bf6a46a8d53bd37454a9..db716f7abd9cafc6c7f0d8e86e7d28a004f97a53 100644
--- a/podcast/tools/check-post-close-witness.test.mjs
+++ b/podcast/tools/check-post-close-witness.test.mjs
@@ -169,25 +169,55 @@ test('bound writer publishes raw bytes to each fixed target with an own calendar
   const child = writeBound(fixture.root, descriptor, payload)
   assert.equal(child.status, 0, child.stderr)
   for (const relative of [
     '.tmp/post-close/runs/20261024T063000Z-1234.json',
     '.tmp/post-close/latest.json',
   ]) {
     assert.deepEqual(fs.readFileSync(path.join(fixture.root, relative)), payload)
     const companion = JSON.parse(fs.readFileSync(path.join(fixture.root, `${relative}.calendar-source.json`)))
     assert.equal(companion.artifact_ref.path, relative)
     assert.equal(companion.artifact_ref.bytes, payload.length)
     assert.equal(companion.binding_ref.sha256, descriptor.binding_ref.sha256)
     assert.equal(companion.episode, 'ep68')
     assert.equal(companion.date, '2026-10-30')
   }
 })
 
 test('bound writer source drift is critical and causes zero next-target mutation', (t) => {
   const { fixture, descriptor } = boundFixture(t)
   fs.appendFileSync(path.join(fixture.root, fixture.request.inputs.twse_text.path), 'drift')
   const child = writeBound(fixture.root, descriptor, writerPayload())
   assert.equal(child.status, 2)
   assert.match(child.stderr, /code=REF_DRIFT critical=true/u)
   assert.equal(fs.existsSync(path.join(fixture.root, '.tmp/post-close/latest.json')), false)
   assert.equal(fs.existsSync(path.join(fixture.root, '.tmp/post-close/runs/20261024T063000Z-1234.json')), false)
 })
+
+test('bound writer rejects duplicate JSON authority and non-literal alert without writes', (t) => {
+  const { fixture, descriptor } = boundFixture(t)
+  const duplicate = Buffer.from(writerPayload().toString().replace('"status": "RUNNING",', '"status": "RUNNING",\n  "status": "READY",'))
+  const child = writeBound(fixture.root, descriptor, duplicate)
+  assert.equal(child.status, 1)
+  assert.match(child.stderr, /重複 key：status/u)
+  assert.equal(fs.existsSync(path.join(fixture.root, '.tmp/post-close/latest.json')), false)
+  const coerced = spawnSync(process.execPath, [CHECKER,
+    '--write-witness', 'post-close', '--alert', '1.0',
+    '--podcast-root', fixture.root, '--calendar-source-episode', 'ep68',
+    '--selection-date', '2026-10-30', '--calendar-source-json', JSON.stringify(descriptor),
+  ], { input: writerPayload(), encoding: 'utf8' })
+  assert.equal(coerced.status, 1)
+  assert.match(coerced.stderr, /字面 0 或 1/u)
+})
+
+test('bound writer publishes the checked final companion triple and keeps legacy prefix', (t) => {
+  const { fixture, descriptor } = boundFixture(t)
+  const payload = writerPayload({ status: 'READY', phase: 'complete' })
+  const child = writeBound(fixture.root, descriptor, payload)
+  assert.equal(child.status, 0, child.stderr)
+  const relative = '.tmp/post-close/latest.json'
+  const companion = JSON.parse(fs.readFileSync(path.join(fixture.root, `${relative}.calendar-source.json`)))
+  assert.equal(companion.artifact_ref.path, relative)
+  assert.equal(companion.artifact_ref.bytes, payload.length)
+  const legacy = spawnSync(process.execPath, [CHECKER, '--check', '--episode', 'ep999', '--podcast-dir', fixture.root], { encoding: 'utf8' })
+  assert.match(legacy.stderr, /^POST_CLOSE_WITNESS_BLOCKED /u)
+  assert.doesNotMatch(legacy.stderr, /^POST_CLOSE_WITNESS_BLOCKED name=/u)
+})

===== END =====

===== EXECUTION RAW =====
{
  "schema": "SC-R1-execution/v1",
  "argv": [
    "/root/.nvm/versions/node/v22.22.2/bin/node",
    "--test",
    "--test-concurrency=1",
    "podcast/tools/post-close-trigger.test.mjs",
    "podcast/tools/post-close-producer-lock.test.mjs",
    "podcast/tools/check-post-close-witness.test.mjs"
  ],
  "cwd": "/workspace/jcv-podcast",
  "node_exec_path": "/root/.nvm/versions/node/v22.22.2/bin/node",
  "node_version": "v22.22.2",
  "started_at": "2026-10-24T15:59:51.116591077Z",
  "ended_at": "2026-10-24T15:59:54.146291221Z",
  "exit_code": 1,
  "result": "FIRST_NEW_RED_STOPPED",
  "tests": 16,
  "pass": 15,
  "fail": 1,
  "failure": "post-close-trigger.test.mjs SyntaxError: invalid regular expression (lone quantifier bracket) at line 1969",
  "rerun": false,
  "post_run_source_or_test_edits": false,
  "same_final_before_after": true
}

===== END =====

===== RAW FIRST FAILURE AND FOOTER =====
  ---
  duration_ms: 0.843766
  type: 'test'
  ...
# file:///workspace/jcv-podcast/podcast/tools/post-close-trigger.test.mjs:1969
#   assert.match(source, /atomic_write\\(alert_path, witness\\)\\nPY\\n}\\n\\n\# Bound execution/u)
#                        ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
# SyntaxError: Invalid regular expression: /atomic_write\\(alert_path, witness\\)\\nPY\\n}\\n\\n\# Bound execution/u: Lone quantifier brackets
#     at compileSourceTextModule (node:internal/modules/esm/utils:346:16)
#     at ModuleLoader.moduleStrategy (node:internal/modules/esm/translators:107:18)
#     at \#translate (node:internal/modules/esm/loader:546:20)
#     at afterLoad (node:internal/modules/esm/loader:596:29)
#     at ModuleLoader.loadAndTranslate (node:internal/modules/esm/loader:601:12)
#     at \#createModuleJob (node:internal/modules/esm/loader:624:36)
#     at \#getJobFromResolveResult (node:internal/modules/esm/loader:343:34)
#     at ModuleLoader.getModuleJobForImport (node:internal/modules/esm/loader:311:41)
#     at async onImport.tracePromise.__proto__ (node:internal/modules/esm/loader:664:25)
# Node.js v22.22.2
# Subtest: podcast/tools/post-close-trigger.test.mjs
not ok 3 - podcast/tools/post-close-trigger.test.mjs
  ---
  duration_ms: 62.274432
  type: 'test'
  location: '/workspace/jcv-podcast/podcast/tools/post-close-trigger.test.mjs:1:1'
  failureType: 'testCodeFailure'
  exitCode: 1
  signal: ~
  error: 'test failed'
  code: 'ERR_TEST_FAILURE'
  ...
1..16
# tests 16
# suites 0
# pass 15
# fail 1
# cancelled 0
# skipped 0
# todo 0
# duration_ms 2984.071471

===== END =====

===== NORMAL MISSING ORIGINAL =====
Normal artifact census not produced: the sole focused run stopped at the first new RED. See ../execution.json and ../focused.stdout.

===== END =====

===== RECEIPTS MISSING ORIGINAL =====
{
  "status": "FIRST_NEW_RED",
  "exit_code": 1,
  "stdout": "../focused.stdout",
  "stderr": "../focused.stderr",
  "partial": {
    "tests": 16,
    "pass": 15,
    "fail": 1
  },
  "missing": [
    "remaining post-close-trigger tests",
    "normal/effect runtime receipts"
  ]
}

===== END =====

===== README RAW =====
# S-C original R1 evidence

This directory records the single focused execution for the five owned files. The frozen fixture exercises the real Node fixed writer and current reader. Full A/B/V normal integration remains **NOT_RUN / integration pending**: `post-close-trigger.sh` invokes `run-slot.mjs`, `prepare-reveal-inputs.mjs`, release/evaluation and A collectors, but those readonly producers do not expose the sealed calendar-source descriptor/B/G/root/E/date/purpose/range argv contract required by the bound writer. No wrapper, stub, fallback, or other-owner edit was introduced.

The focused command is the sole R1 run. Original 117/17/100 raw evidence remains readonly.

===== END =====

===== EFFECT CENSUS ORIGINAL =====
{
  "schema": "SC-R1-effects-census/v1",
  "implemented": [
    "post-close run payload+sidecar",
    "post-close latest payload+sidecar",
    "post-close alert payload+sidecar",
    "preclose latest payload+sidecar",
    "stage exact raw pair validation",
    "leaf fresh same-pair reread",
    "payload and companion readback",
    "bound check read-only pair validation",
    "typed critical child propagation"
  ],
  "integration_pending": [
    "A collector/check/promote descriptor port",
    "B run-slot/scanner/reveal/release descriptor port",
    "V same-subject issuance normal data"
  ],
  "no_claim": [
    "fullS2",
    "native",
    "formal",
    "C14",
    "fullK2"
  ]
}

===== END =====

===== PIN FACTS =====
{"final_before_sealed_at":"2026-10-24T15:59:51.105348+00:00","actual_run_start":"2026-10-24T15:59:51.116591077Z","final_before_precedes_run":true,"same_all5_final_before_executed_after_native":true,"native_full_reads":1,"source_accepted":false}

===== END =====

===== FOUR NARROW OK LINES =====
ok 8 - bound writer publishes raw bytes to each fixed target with an own calendar companion
ok 9 - bound writer source drift is critical and causes zero next-target mutation
ok 10 - bound writer rejects duplicate JSON authority and non-literal alert without writes
ok 11 - bound writer publishes the checked final companion triple and keeps legacy prefix

===== END =====

===== CURRENT SHELL 29-85 EXACT =====
set -uo pipefail

PODCAST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$PODCAST_DIR/.tmp/post-close"
RUNS_DIR="$LOG_DIR/runs"
ALERTS_DIR="$LOG_DIR/alerts"
mkdir -p "$RUNS_DIR" "$ALERTS_DIR"
# 同一 LaunchAgent 不會重疊，但人工補跑可能撞上排程。整輪共用 OS advisory
# lock，程序退出即釋放；保留鎖檔 inode，不能以刪檔或判斷 PID 過期搶鎖。
PRODUCER_LOCK="$LOG_DIR/producer.lock"
if [ -L "$PRODUCER_LOCK" ] || { [ -e "$PRODUCER_LOCK" ] && [ ! -f "$PRODUCER_LOCK" ]; }; then
  echo "POST_CLOSE_LOCK_BLOCKED 鎖路徑不是一般檔案" >&2
  exit 2
fi
exec 9>> "$PRODUCER_LOCK" || exit 2
if [ "$(uname -s)" = "Darwin" ]; then
  /usr/bin/lockf -s -t 0 9
else
  /usr/bin/flock -n 9
fi
PRODUCER_LOCK_RC=$?
if [ "$PRODUCER_LOCK_RC" -ne 0 ]; then
  echo "POST_CLOSE_BUSY 或系統鎖取得失敗：本輪未抓料、未改 witness（exit ${PRODUCER_LOCK_RC}）" >&2
  exit "$PRODUCER_LOCK_RC"
fi
STAMP="$(date +%Y-%m-%d)"
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)-$$"
STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
LOG="$LOG_DIR/$STAMP.log"
COMMAND_LOG_START=1
RUN_RECEIPT="$RUNS_DIR/$RUN_ID.json"
LATEST_RECEIPT="$LOG_DIR/latest.json"
NODE_BIN="${1:-/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/node}"
CALENDAR_CONTEXT_ARGS=("${@:2}")
BOUND_WITNESS_WRITER=0
if [ "${#CALENDAR_CONTEXT_ARGS[@]}" -gt 0 ]; then
  BOUND_WITNESS_WRITER=1
fi
# Linux 暫時運行：沒給參數時改用 PODCAST_NODE_BIN 或 PATH 上的絕對 node；找不到就留原值，
# 交給下面 NODE_RUNTIME_MISSING 寫終端回執（不在這裡提早離開，回執才會有）。
# PATH 在 Linux 補上 Node 目錄與 ~/.local/bin（codex／npx），主機原本 PATH 保留在後面。
if [ "$(uname -s)" != Darwin ]; then
  if [ -z "${1:-}" ]; then
    NODE_BIN="${PODCAST_NODE_BIN:-$(PATH="${HOME}/.local/bin:${PATH}" command -v node 2>/dev/null || printf '%s' "$NODE_BIN")}"
  fi
  export PATH="$(dirname "$NODE_BIN"):${HOME}/.local/bin:${PATH:-/usr/local/bin:/usr/bin:/bin}"
fi
NODE_VERSION="unavailable"
RECORDING_RC=-1
RELEASE_RC=-1
EVALUATION_RC=-1
RELEASE_SKIPPED_AFTER_DRY_RUN_RC=-2
RECORDING_READY_MESSAGE="錄音資料已就緒"
# 本輪相對於「當集已成功交付」的位置。只有 first-delivery 准動 producer 與 witness。
# 值由 resolve_raw_first_mode 決定，EP52 及更早永遠停在 first-delivery（舊路徑零變動）。
RAW_FIRST_MODE="first-delivery"


===== END =====

===== CURRENT SHELL 236-281 EXACT =====
block_run() {
  local phase="$1"
  local exit_code="$2"
  local message="$3"
  local status="BLOCKED"
  if [ "$exit_code" -eq 3 ]; then status="REVIEW_REQUIRED"; fi
  # Only known official-data availability failures from this command are pending.
  # Schema/date/frozen-source checker failures remain BLOCKED, with their original exit.
  case "$phase" in
    editorial-intake-postclose-collect|market-pack-collect|sector-board-collect)
      if tail -n +"$COMMAND_LOG_START" "$LOG" | /usr/bin/grep -Eq 'TPEx.*(尚未|缺資料|無資料|terminated)|TWSE.*(尚未|無資料)|雙市場.*(未齊|資料不足)|response body.*terminated'; then
        status="PENDING_OFFICIAL_DATA"
        local retry_action
        retry_action="$(/usr/bin/python3 - "${PODCAST_TEST_NOW:-}" <<'RETRY_ACTION_PY'
import sys
from datetime import datetime
from zoneinfo import ZoneInfo
now = datetime.fromisoformat(sys.argv[1]) if sys.argv[1] else datetime.now(ZoneInfo("Asia/Taipei"))
now = now.astimezone(ZoneInfo("Asia/Taipei"))
deadline = 22 if now.weekday() == 4 and now.date().isoformat() >= "2026-10-23" else 18
print(f"已到{deadline}:00末輪，請查本輪回執與官方資料" if (now.hour, now.minute) >= (deadline, 0) else f"下個排程補跑（最晚{deadline}:00）")
RETRY_ACTION_PY
        )"
        message="${message}；官方原料待齊，${retry_action}，不放寬雙市場與日期驗證"
      fi
      ;;
  esac
  write_witness "$status" "$phase" "$exit_code" "$message" 1
  local writer_rc=$?
  if [ "$BOUND_WITNESS_WRITER" -eq 1 ] && [ "$writer_rc" -ne 0 ]; then exit "$writer_rc"; fi
  emit_alert "$message"
  exit "$exit_code"
}

defer_run() {
  local phase="$1"
  local message="$2"
  write_witness "DEFERRED" "$phase" 0 "$message" 0
  local writer_rc=$?
  if [ "$BOUND_WITNESS_WRITER" -eq 1 ] && [ "$writer_rc" -ne 0 ]; then exit "$writer_rc"; fi
  echo "$(log_stamp) DEFERRED $message" >> "$LOG"
  exit 0
}

# T-1 lane 專用收據。**刻意不寫 `.tmp/post-close/latest.json`**：那份 witness 代表
# 「播出日盤後原料就緒」，T-1 還沒到那一天，寫進去就是拿前一天的東西冒充當天。

===== END =====

===== CURRENT SHELL 369-586 EXACT =====
run_or_block_retry() {
  local phase="$1"
  local label="$2"
  shift 2
  "$NODE_BIN" "$@" >> "$LOG" 2>&1
  local rc=$?
  if [ "$rc" -ne 0 ]; then
    block_retry "$phase" "$rc" "${label}（exit ${rc}）；已保留既有 post-close witness bytes"
  fi
}

# 週三 canonical 本體重驗。交接出去的是 canonical 不是 draft，所以每一輪都驗它一次，
# 不管這輪是新收的還是沿用既有的。舊寫法把 check 綁在「canonical 不存在」的 else 分支裡：
# 只要檔案在就連 checker 都不叫——故意壞掉的 market-pack／sector-board 可以一路走到
# 交接、exit 0，中間沒有任何一關看過它。
# 這裡刻意不加 -f 保護：canonical 該在而不在時，checker 自己以 exit 2 擋下（fail closed）。
recheck_wed_canonicals() {
  local runner="$1"
  "$runner" "market-pack-check" "market pack canonical checker 未通過" \
    tools/check-market-pack.mjs --pack "${ACTIVE_EPISODE}/market-pack.json"
  "$runner" "sector-board-check" "族群榜 canonical checker 未通過" \
    tools/check-sector-board.mjs --scan "${ACTIVE_EPISODE}/sector-board.json" --market-pack "${ACTIVE_EPISODE}/market-pack.json"
}

# 重試分類。純唯讀，且必須跑在任何 witness 寫入與任何 collector 之前——
# latest.json 的 bytes 就是 Cowork brief 綁的來源，連 RUNNING 這種過場 witness
# 都會讓已交出去的 SHA 當場失效。
#   first-delivery = 沒有可用的當日 witness（缺檔／日期漂移／status 不合法都算），可覆寫
#   delivered      = 當日 witness 合法 ＋ brief 已存在；收據尚未 READY 也可能已被讀取
#   handoff-retry  = 當日 witness 合法、brief 與 staged 均不存在
#   consumed-drift = 當日 witness 合法、brief 不存在，但 staged 已存在
resolve_raw_first_mode() {
  local brief_path="$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json"
  # 異常路徑不是缺件，不能把 symlink（含 dangling）當成可覆寫的空位。
  if [ -L "$brief_path" ] || { [ -e "$brief_path" ] && [ ! -f "$brief_path" ]; }; then
    block_retry "cowork-brief-path" 4 "research brief 路徑不是一般檔案；保留現況，不補建或覆寫"
  fi
  if [ ! -f "$LATEST_RECEIPT" ]; then
    if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ] || [ -L "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ]; then
      block_retry "cowork-witness-missing" 4 "已有 staged 但 witness 缺失；保留交付版本，先核對來源"
    fi
    if [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json" ]; then
      block_retry "cowork-witness-missing" 4 "已存在 research brief 但 witness 缺失；保留交付版本，先核對來源"
    fi
    echo "$(log_stamp) RAW_FIRST_MODE=first-delivery reason=no-witness" >> "$LOG"
    return 0
  fi
  "$NODE_BIN" tools/check-post-close-witness.mjs --check --episode "$ACTIVE_EPISODE" >> "$LOG" 2>&1
  local witness_rc=$?
  if [ "$witness_rc" -ne 0 ]; then
    if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ] || [ -L "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ]; then
      block_retry "cowork-witness-drift" "$witness_rc" "已有 staged 但 witness 不合法；不得改寫已交接來源"
    fi
    if [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json" ]; then
      block_retry "cowork-witness-drift" "$witness_rc" "已存在 research brief 但 witness 不合法；不得改寫已交接來源"
    fi
    echo "$(log_stamp) RAW_FIRST_MODE=first-delivery reason=witness-checker-exit-${witness_rc}" >> "$LOG"
    return 0
  fi
  local resolved
  resolved="$(/usr/bin/python3 - \
    "$brief_path" \
    "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged/research-pack.md" <<'RAW_FIRST_MODE_PY'
import sys
from pathlib import Path

brief_path, staged_path = map(Path, sys.argv[1:3])

# brief 先寫、交接收據最後寫；有 brief 就沿用驗證，不能依缺收據重建。
if brief_path.is_file():
    mode = "delivered"
else:
    try:
        staged = staged_path.is_file() and staged_path.read_text().strip() != ""
    except Exception:
        staged = True
    mode = "consumed-drift" if staged else "handoff-retry"

print(mode)
RAW_FIRST_MODE_PY
)"
  local resolve_rc=$?
  if [ "$resolve_rc" -ne 0 ]; then
    block_retry "raw-first-mode" 2 "重試分類失敗：無法判讀 brief／staged 路徑；保留 witness 原 bytes"
  fi
  RAW_FIRST_MODE="$resolved"
  echo "$(log_stamp) RAW_FIRST_MODE=${RAW_FIRST_MODE} episode=${ACTIVE_EPISODE} reason=current-witness-passed-checker" >> "$LOG"
}

# 週三 EP53+：標準路徑先補 postclose delta；錯過盤前窗時則驗 late-start，兩種 provenance 互斥。
# canonical 已存在就跳過 collect／promote——不是為了省時間，是因為本輪 brief 綁了
# 那些 bytes 的 SHA，重抓會在沒人看見的情況下把已交接的來源換掉。
# 但「跳過重抓」不等於「跳過檢查」：canonical 本體無論如何都要在 recheck_wed_canonicals 走一次。
wednesday_intake_and_raw() {
  local preclose_path="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.preclose.json"
  local postclose_path="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.postclose-delta.json"
  local late_start_path="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.late-start.json"

  if [ -f "$late_start_path" ]; then
    if [ -e "$preclose_path" ] || [ -L "$preclose_path" ] \
      || [ -e "$postclose_path" ] || [ -L "$postclose_path" ]; then
      block_run \
        "editorial-intake-provenance-conflict" \
        2 \
        "${ACTIVE_EPISODE} late-start 不得與 preclose／postclose 同集並存；停止以免混用候選底"
    fi
    run_or_block "editorial-intake-late-start-check" \
      "late-start editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase late-start
    RECORDING_READY_MESSAGE="錄音資料與 late-start editorial intake 已就緒（無 preclose→postclose 差分）"
    echo "$(log_stamp) SKIP preclose/postclose：${ACTIVE_EPISODE} 使用已驗 late-start 候選底；後續 canonical market／sector／scorecard 照常驗收" >> "$LOG"
  elif [ ! -f "$preclose_path" ]; then
    block_run \
      "editorial-intake-preclose-missing" \
      2 \
      "${ACTIVE_EPISODE} 缺 preclose 與 late-start 候選底；週三不得憑空建立 postclose delta"
  else
    run_or_block "editorial-intake-preclose-check" \
      "preclose editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase preclose
    run_or_block "editorial-intake-postclose-collect" \
      "postclose editorial intake 建立失敗；官方盤後資料可能尚未齊全，未宣稱 READY" \
      tools/collect-editorial-intake.mjs --episode auto --phase postclose --week "$MONDAY" --baseline "$LASTFRI"
    run_or_block "editorial-intake-postclose-check" \
      "postclose editorial intake checker 未通過；未宣稱 READY" \
      tools/check-editorial-intake.mjs auto --phase postclose
    RECORDING_READY_MESSAGE="錄音資料與 postclose editorial intake 已就緒"
  fi

  # SKIP 只跳過 collect／promote——那兩步才會覆寫已交接的 bytes。check 不在 SKIP 範圍內。
  if [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/market-pack.json" ]; then
    echo "$(log_stamp) SKIP collect/promote market-pack：canonical 已存在，不重抓、不覆寫已交接的 bytes；下面仍重驗" >> "$LOG"
  else
    run_or_block "market-pack-collect" "market pack 收集失敗" \
      tools/collect-market-pack.mjs --episode "$ACTIVE_EPISODE" --week "$MONDAY" --baseline "$LASTFRI"
    run_or_block "market-pack-draft-check" "market pack draft checker 未通過" \
      tools/check-market-pack.mjs --pack "$ACTIVE_EPISODE/market-pack.draft.json"
    run_or_block "market-pack-promote" "market pack 升格失敗" \
      tools/promote-draft.mjs "$ACTIVE_EPISODE" market-pack
  fi

  if [ -f "$PODCAST_DIR/$ACTIVE_EPISODE/sector-board.json" ]; then
    echo "$(log_stamp) SKIP collect/promote sector-board：canonical 已存在，不重抓、不覆寫已交接的 bytes；下面仍重驗" >> "$LOG"
  else
    run_or_block "sector-board-collect" "族群榜收集失敗" \
      tools/collect-sector-board.mjs --episode "$ACTIVE_EPISODE" --baseline "$LASTFRI" --end "$TODAY"
    run_or_block "sector-board-draft-check" "族群榜 draft checker 未通過" \
      tools/check-sector-board.mjs --scan "$ACTIVE_EPISODE/sector-board.draft.json" --market-pack "$ACTIVE_EPISODE/market-pack.json"
    run_or_block "sector-board-promote" "族群榜升格失敗" \
      tools/promote-draft.mjs "$ACTIVE_EPISODE" sector-board
  fi

  # 無條件驗 canonical 本體：新收也驗、沿用既有也驗。有分支的 gate 就有可以繞過它的輸入。
  recheck_wed_canonicals run_or_block

  local scorecard_json
  scorecard_json="$(ls "$PODCAST_DIR/$ACTIVE_EPISODE"/weekly-scorecard-*-data.json 2>/dev/null | head -1)"
  if [ -n "$scorecard_json" ]; then
    echo "$(log_stamp) SKIP collect-weekly-scorecard：已有 $(basename "$scorecard_json")，只重驗不重建" >> "$LOG"
  else
    run_or_block "weekly-scorecard-collect" "每週對帳單資料收集失敗" \
      tools/collect-weekly-scorecard.mjs --episode "$ACTIVE_EPISODE"
  fi
  # 只驗資料，不出圖：HTML/JPG 由後製線負責，這裡缺 HTML 不算失敗，但也不准印 full PASS。
  run_or_block "weekly-scorecard-data-only-verify" \
    "每週對帳單 --data-only 驗證未通過" \
    tools/verify-weekly-scorecard.mjs --episode "$ACTIVE_EPISODE" --data-only
}

# EP53+ 的完整盤後路徑：原料 -> recording lane -> evaluation -> 寫一次 witness -> 交接。
# witness 必須寫在 prepare_cowork **之前**、之後不再寫：brief 綁的是 latest.json 的 bytes，
# 交接後再寫一次就等於讓剛交出去的 SHA 當場失效。
raw_first_handoff() {
  if [ "$DOW" -ne 5 ]; then
    wednesday_intake_and_raw
  elif [ "${ACTIVE_EPISODE#ep}" -ge 54 ]; then
    local reveal_mode="--write"
    if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/definition-lock.json" ]; then reveal_mode="--check"; fi
    run_or_block "reveal-inputs-prepare" "上集開獎輸入初始化／來源核對失敗" \
      tools/prepare-reveal-inputs.mjs --episode "$ACTIVE_EPISODE" --source previous-window --price-start "$LASTFRI" "$reveal_mode"
    run_or_block "definition-lock-check" "上集計分母體／觀察窗驗證失敗" \
      tools/check-definition-lock.mjs "$ACTIVE_EPISODE"
    if [ ! -e "$PODCAST_DIR/$ACTIVE_EPISODE/reveal-adjudication.json" ]; then
      run_or_block "reveal-adjudication-init" "上集開獎契約初始化失敗" \
        tools/init-reveal-adjudication.mjs "$ACTIVE_EPISODE"
    fi
  fi

  "$NODE_BIN" tools/run-slot.mjs --episode auto --lane recording --dry-run --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
  local dry_rc=$?
  if [ "$dry_rc" -ne 0 ]; then
    block_run "recording-dry-run" "$dry_rc" "run-slot recording dry-run 失敗（exit ${dry_rc}）"
  fi

  "$NODE_BIN" tools/run-slot.mjs --episode auto --lane recording --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
  RECORDING_RC=$?
  # recording lane 仍然要真的跑過：`check-post-close-witness.mjs` 只收 0 或 3，
  # 而週三那條 lane 本來就是空的——空歸空，數字不准用填的。
  if [ "$RECORDING_RC" -ne 0 ] && [ "$RECORDING_RC" -ne 3 ]; then
    block_run "recording-producer" "$RECORDING_RC" "run-slot recording lane 未完成（exit ${RECORDING_RC}）；release/evaluation 未執行"
  fi

  "$NODE_BIN" tools/strategy-evaluation-loop.mjs --as-of "$TODAY" >> "$LOG" 2>&1
  EVALUATION_RC=$?

  RELEASE_RC=-1
  write_witness \
    "RECORDING_DATA_READY_RELEASE_BLOCKED" \
    "release-best-effort" \
    0 \
    "${RECORDING_READY_MESSAGE}；raw-first 交接：release lane 與 HTML/JPG 出圖刻意未執行（release_lane_exit_code=-1），strategy evaluation exit ${EVALUATION_RC}" \
    0
  echo "$(log_stamp) 原料驗證完成，開始 Cowork 交接（raw-first，release 未跑）" >> "$LOG"
  prepare_cowork
  local handoff_rc=$?
  echo "$(log_stamp) post-close trigger 結束 exit=${handoff_rc}（raw-first 交接，Cowork 稿件另驗）" >> "$LOG"
  exit "$handoff_rc"
}

===== END =====

===== CURRENT SHELL 695-767 EXACT =====
if [ "$DOW" -eq 2 ] || [ "$DOW" -eq 4 ]; then
  PRECLOSE_LANE_OUTPUT="$(/usr/bin/python3 - "$PODCAST_DIR/episode-registry.json" "$TODAY" <<'PRECLOSE_LANE_PY'
import json
import sys
from datetime import date, timedelta
from pathlib import Path

registry = json.loads(Path(sys.argv[1]).read_text())
episode_arg = registry["active_episode"]
entry = registry["episodes"][episode_arg]
air_date = date.fromisoformat(entry["air_date"])
tomorrow = date.fromisoformat(sys.argv[2]) + timedelta(days=1)
number = int(episode_arg.removeprefix("ep"))
applicable = air_date == tomorrow and number >= 53
print(
    f"{'T_MINUS_1_PRECLOSE' if applicable else 'T_MINUS_1_NOT_APPLICABLE'}"
    f" episode={episode_arg} air_date={air_date.isoformat()} tomorrow={tomorrow.isoformat()}"
)
PRECLOSE_LANE_PY
  )"
  PRECLOSE_LANE_RC=$?
  echo "$PRECLOSE_LANE_OUTPUT" >> "$LOG"
  if [ "$PRECLOSE_LANE_RC" -ne 0 ]; then
    block_run "preclose-lane-window" 2 "T-1 preclose lane 判定失敗：TODAY=${TODAY}"
  fi
  if [ "${PRECLOSE_LANE_OUTPUT%% *}" = "T_MINUS_1_PRECLOSE" ]; then
    ACTIVE_EPISODE="${PRECLOSE_LANE_OUTPUT#*episode=}"
    ACTIVE_EPISODE="${ACTIVE_EPISODE%% *}"
    # 到期研究獨立於盤前底：即使 TPEx 收料又失敗，也要在週二點名 W04 未重排。
    # 判準由 brief builder 匯出；提醒不凍結 brief、不寫 T 日 witness，也不阻斷出卡／收料。
    if [ "$DOW" -eq 2 ] && [ "${ACTIVE_EPISODE#ep}" -ge 59 ]; then
      "$NODE_BIN" tools/check-industry-q4-due.mjs --episode "$ACTIVE_EPISODE" --today "$TODAY" >> "$LOG" 2>&1
      Q4_DUE_RC=$?
      if [ "$Q4_DUE_RC" -ne 0 ]; then
        emit_alert "T-1 產業地圖 W04 到期未完成：${ACTIVE_EPISODE} check=${Q4_DUE_RC}；請看本輪 log 的 W04_RECHECK_BLOCKED；出卡與盤前收料照常" "W04 到期未完成：${ACTIVE_EPISODE}，請看本輪盤後紀錄"
      fi
    fi
    SCORECARD_RC=0
    # 卡片先獨立處理；preclose 失敗仍保留已完成的卡，出卡失敗也繼續備料。
    if [ "$DOW" -eq 2 ]; then
      prepare_weekly_scorecard
      SCORECARD_RC=$?
    fi
    # 凍結原件不重收。collector 自己雖然會回 ALREADY_EXISTS，但「不覆寫盤前底」這件事
    # 不該只靠下游守；而且既有盤前底每一輪都要重驗——存在不等於正確。
    PRECLOSE_PATH="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.preclose.json"
    PRECLOSE_COLLECT_DISPOSITION="ran"
    PRECLOSE_COLLECT_RC=0
    if [ -f "$PRECLOSE_PATH" ]; then
      PRECLOSE_COLLECT_DISPOSITION="skipped-existing"
      echo "$(log_stamp) SKIP collect preclose：${ACTIVE_EPISODE} 盤前底已凍結，只重驗不重收" >> "$LOG"
    else
      "$NODE_BIN" tools/collect-editorial-intake.mjs --episode auto --phase preclose --week "$MONDAY" --baseline "$LASTFRI" >> "$LOG" 2>&1
      PRECLOSE_COLLECT_RC=$?
    fi
    PRECLOSE_CHECK_RC=-1
    if [ "$PRECLOSE_COLLECT_RC" -eq 0 ]; then
      "$NODE_BIN" tools/check-editorial-intake.mjs auto --phase preclose >> "$LOG" 2>&1
      PRECLOSE_CHECK_RC=$?
    fi
    write_preclose_receipt "$PRECLOSE_COLLECT_RC" "$PRECLOSE_CHECK_RC" "$PRECLOSE_COLLECT_DISPOSITION"
    if [ "$PRECLOSE_COLLECT_RC" -ne 0 ]; then
      emit_alert "T-1 preclose lane 未完成：${ACTIVE_EPISODE} collect=${PRECLOSE_COLLECT_RC}；未寫 T 日 witness"
      exit "$PRECLOSE_COLLECT_RC"
    fi
    if [ "$PRECLOSE_CHECK_RC" -ne 0 ]; then
      emit_alert "T-1 preclose lane 未完成：${ACTIVE_EPISODE} check=${PRECLOSE_CHECK_RC}；未寫 T 日 witness"
      exit "$PRECLOSE_CHECK_RC"
    fi
    echo "$(log_stamp) T-1 preclose lane 完成：${ACTIVE_EPISODE}；未跑 recording/release，未寫 T 日 witness" >> "$LOG"
    exit "$SCORECARD_RC"
  fi
fi

===== END =====

===== CURRENT SHELL 784-1080 EXACT =====
# 分類必須在 Friday intake、任何 collector 與任何 write_witness 之前跑完。
if [ "${ACTIVE_EPISODE#ep}" -ge 53 ]; then
  resolve_raw_first_mode
fi

# 當集已經有當日有效 witness＝這一輪是重試，不是首次交付。
# 重試一律唯讀：不重抓、不重跑 recording、不寫 witness（連 RUNNING 過場都不寫）。
# 只有 first-delivery 會掉下去走完整 raw-first 或 EP52 及更早的舊路徑。
if [ "$RAW_FIRST_MODE" != "first-delivery" ]; then
  if [ "$RAW_FIRST_MODE" = "consumed-drift" ]; then
    # staged 產出已經在了，代表 current 來源可能已被消費過。重跑 prepare 會在
    # 消費者背後把 brief 換掉，所以停在這裡等人對帳，而不是自己決定重建。
    block_retry "cowork-staged-consumed" 4 \
      "${ACTIVE_EPISODE} 已有主筆 staged 產出但 research brief 缺失；重跑 prepare 會換掉已使用的來源。已保留 witness 原 bytes，請核對 brief 與 staged 產出"
  fi

  # 重試與週三首次交付走同一個 provenance 分支（EP59 2026-09-30 事故）：首次交付已改用
  # 已驗 late-start 候選底，重試卻仍硬驗 preclose，17:00／17:30／18:00 三格都 ENOENT 停在這裡；
  # 上游 W04 解除後沒有任何排程接手建 brief，只能人工。late-start 集只驗 late-start，兩種底並存就停。
  LATE_START_PATH="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.late-start.json"
  # EP62 2026-10-09：週五同樣只驗 late-start（首次交付與重試走同一個 provenance 分支）。
  if [ -f "$LATE_START_PATH" ]; then
    for provenance in editorial-intake.preclose.json editorial-intake.postclose-delta.json; do
      if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/$provenance" ] || [ -L "$PODCAST_DIR/$ACTIVE_EPISODE/$provenance" ]; then
        block_retry "editorial-intake-provenance-conflict" 2 \
          "${ACTIVE_EPISODE} late-start 不得與 preclose／postclose 同集並存；停止以免混用候選底"
      fi
    done
    run_or_block_retry "editorial-intake-late-start-check" "late-start editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase late-start
  else
    run_or_block_retry "editorial-intake-preclose-check" "preclose editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase preclose
    run_or_block_retry "editorial-intake-postclose-check" "postclose editorial intake checker 未通過" \
      tools/check-editorial-intake.mjs auto --phase postclose
  fi
  if [ "$DOW" -ne 5 ]; then
    recheck_wed_canonicals run_or_block_retry
    run_or_block_retry "weekly-scorecard-data-only-verify" "每週對帳單 --data-only 驗證未通過" \
      tools/verify-weekly-scorecard.mjs --episode "$ACTIVE_EPISODE" --data-only
  fi

  if [ "$RAW_FIRST_MODE" = "delivered" ]; then
    # brief 已落地（不論 receipt 是否回報 READY）：只比 brief 與 current 來源的
    # path／bytes／SHA。漂移就 BLOCK，不靜默重 prepare——重建 brief 等於把已經可能
    # 被讀過的來源作廢，receipt 沒 READY 不是「可以安全重跑 prepare」的許可證。
    run_or_block_retry "cowork-brief-recheck" \
      "已存在的 research brief 與 current 來源漂移；未重建 brief、未改 witness" \
      tools/check-cowork-brief.mjs --episode "$ACTIVE_EPISODE" --phase research --check
    echo "$(log_stamp) RETRY_NOOP ${ACTIVE_EPISODE}：唯讀重驗全過；未重抓、未改 witness、未重跑 prepare" >> "$LOG"
  else
    # handoff-retry：brief 與 staged 均不存在，才補跑交接；保留原料與 witness。
    echo "$(log_stamp) RETRY_HANDOFF ${ACTIVE_EPISODE}：原料唯讀重驗通過，補跑 Cowork 交接；未重抓、未改 witness" >> "$LOG"
    prepare_cowork
    exit "$?"
  fi
  exit 0
fi

# Only a first delivery needs a market baseline. Classify an already-consumed
# brief/staged tree first so a helper/import failure cannot replace (or create)
# its terminal witness before the retry-only no-write contract takes effect.
# Every producer still uses the real closure-aware resolver below.
if [ "$DOW" -eq 3 ] || [ "$DOW" -eq 5 ]; then
  RESOLVED_BASELINE="$("$NODE_BIN" tools/resolve-market-baseline.mjs "$LASTFRI" 2>>"$LOG")"
  BASELINE_RC=$?
  if [ "$BASELINE_RC" -ne 0 ] || [ -z "$RESOLVED_BASELINE" ]; then
    block_run "date-window" 2 "無法由雙市場休市表解析行情基期：候選=$LASTFRI"
  fi
  LASTFRI="$RESOLVED_BASELINE"
fi

# Friday 首次 freeze 是 new-only。先驗證 preclose，再硬擋 15:30 前的呼叫；
# 未到只留 DEFERRED witness，任何 producer 都不跑。15:30 快照只代表當時已取到的
# 官方兩市場收盤資料與 MOPS/IR as-of，不會因同日較晚、但與候選主線無關的法說拖延。
# snapshot as-of 後的 IR 不在 canonical 內；episode research 必須依 delta 的
# pending_after_snapshot／required_rechecks 人工重驗。17:30 只重試 15:30 建立失敗，
# 不補寫已成功凍結的 canonical，也不在腳本內 sleep。
# EP62 2026-10-09（國慶補假週五）：T−1 沒建 preclose 時，週五同樣只認已驗 late-start 候選底，
# 與週三同一個互斥規則；late-start 由 check-editorial-intake 依雙市場休市表驗收。
FRIDAY_LATE_START_PATH="$PODCAST_DIR/$ACTIVE_EPISODE/editorial-intake.late-start.json"
if [ "$DOW" -eq 5 ] && [ -f "$FRIDAY_LATE_START_PATH" ]; then
  for provenance in editorial-intake.preclose.json editorial-intake.postclose-delta.json; do
    if [ -e "$PODCAST_DIR/$ACTIVE_EPISODE/$provenance" ] || [ -L "$PODCAST_DIR/$ACTIVE_EPISODE/$provenance" ]; then
      block_run "editorial-intake-provenance-conflict" 2 \
        "${ACTIVE_EPISODE} late-start 不得與 preclose／postclose 同集並存；停止以免混用候選底"
    fi
  done
  run_or_block "editorial-intake-late-start-check" "late-start editorial intake checker 未通過" \
    tools/check-editorial-intake.mjs auto --phase late-start
  RECORDING_READY_MESSAGE="錄音資料與 late-start editorial intake 已就緒（無 preclose→postclose 差分）"
  echo "$(log_stamp) SKIP preclose/postclose：${ACTIVE_EPISODE} 週五使用已驗 late-start 候選底" >> "$LOG"
elif [ "$DOW" -eq 5 ]; then
  "$NODE_BIN" tools/check-editorial-intake.mjs auto --phase preclose >> "$LOG" 2>&1
  PRECLOSE_RC=$?
  if [ "$PRECLOSE_RC" -ne 0 ]; then
    block_run \
      "editorial-intake-preclose-check" \
      "$PRECLOSE_RC" \
      "preclose editorial intake checker 未通過（exit ${PRECLOSE_RC}）；不得建立 new-only postclose snapshot"
  fi

  # 只為這筆已查證休市日走提早錄音；其他週五保留原 15:30 路徑，
  # 也不為一般日額外呼叫 Node（既有觸發序列不變）。
  CLOSURE_LAST_COMPLETE=""
  if [ "$TODAY" = "2026-09-25" ]; then
    CLOSURE_LAST_COMPLETE="$("$NODE_BIN" --input-type=module -e 'import { confirmedDualMarketClosure } from "./tools/lib/market-closure.mjs"; process.stdout.write(confirmedDualMarketClosure(process.argv[1])?.last_complete_session ?? "")' "$TODAY")"
  fi
  POSTCLOSE_WINDOW_OUTPUT="$(/usr/bin/python3 - \
    "$PODCAST_DIR/episode-registry.json" \
    "$PODCAST_DIR" \
    "${PODCAST_TEST_NOW:-}" \
    "$CLOSURE_LAST_COMPLETE" <<'PY'
import json
import sys
from datetime import date, datetime, time
from pathlib import Path
from zoneinfo import ZoneInfo

registry_path = Path(sys.argv[1])
podcast_dir = Path(sys.argv[2])
test_now = sys.argv[3]
last_complete_session = sys.argv[4]
taipei = ZoneInfo("Asia/Taipei")

try:
    registry = json.loads(registry_path.read_text())
    episode_arg = registry["active_episode"]
    entry = registry["episodes"][episode_arg]
    air_date = date.fromisoformat(entry["air_date"])
    if entry["slot_type"] != "fri":
        raise ValueError(f"active episode slot 必須是 fri，收到 {entry['slot_type']}")
    now = datetime.fromisoformat(test_now) if test_now else datetime.now(taipei)
    if now.tzinfo is None:
        raise ValueError("now 必須含時區")
    now = now.astimezone(taipei)
    if now.date() != air_date:
        raise ValueError(f"now Asia/Taipei 日期 {now.date().isoformat()} 與 air_date {air_date.isoformat()} 不一致")

    if last_complete_session:
        last_complete = date.fromisoformat(last_complete_session)
        if last_complete >= air_date:
            raise ValueError("休市日最後完整交易日必須早於 air_date")
    not_before = datetime.combine(air_date, time(0, 0) if last_complete_session else time(15, 30), taipei)
    now_text = now.isoformat(timespec="seconds")
    not_before_text = not_before.isoformat(timespec="seconds")
    if now < not_before:
        print(
            f"POST_CLOSE_INTAKE_DEFERRED episode={episode_arg} now={now_text}"
            f" not_before={not_before_text} reason={'confirmed_market_closure' if last_complete_session else 'friday_floor_15:30'}"
        )
        sys.exit(3)
    retry = now >= datetime.combine(air_date, time(17, 30), taipei)
    canonical = podcast_dir / episode_arg / "editorial-intake.postclose-delta.json"
    print(
        f"POST_CLOSE_INTAKE_WINDOW_READY episode={episode_arg} now={now_text}"
        f" not_before={not_before_text} attempt={'retry' if retry else 'first'}"
        f" canonical_exists={'true' if canonical.is_file() else 'false'}"
    )
except Exception as error:
    print(f"POST_CLOSE_INTAKE_WINDOW_BLOCKED {error}", file=sys.stderr)
    sys.exit(2)
PY
  )"
  POSTCLOSE_WINDOW_RC=$?
  echo "$POSTCLOSE_WINDOW_OUTPUT" >> "$LOG"
  if [ "$POSTCLOSE_WINDOW_RC" -eq 3 ]; then
    defer_run "editorial-intake-postclose-not-before" "$POSTCLOSE_WINDOW_OUTPUT"
  fi
  if [ "$POSTCLOSE_WINDOW_RC" -ne 0 ]; then
    block_run \
      "editorial-intake-postclose-window" \
      "$POSTCLOSE_WINDOW_RC" \
      "$POSTCLOSE_WINDOW_OUTPUT"
  fi

  # 已凍結原料一律重驗、不重收；EP53+ 若在交接前的 recording/config 步驟
  # 失敗，可續做剩下工序。不能把「原料存在」誤認成「整條產線已完成」。
  if [[ "$POSTCLOSE_WINDOW_OUTPUT" == *"canonical_exists=true"* ]]; then
    ACTIVE_EPISODE="${POSTCLOSE_WINDOW_OUTPUT#*episode=}"
    ACTIVE_EPISODE="${ACTIVE_EPISODE%% *}"
    "$NODE_BIN" tools/check-editorial-intake.mjs auto --phase postclose >> "$LOG" 2>&1
    POSTCLOSE_CHECK_RC=$?
    if [ "$POSTCLOSE_CHECK_RC" -ne 0 ]; then
      block_run \
        "editorial-intake-postclose-check" \
        "$POSTCLOSE_CHECK_RC" \
        "已凍結 postclose editorial intake checker 未通過（exit ${POSTCLOSE_CHECK_RC}）；未宣稱 READY"
    fi
    "$NODE_BIN" tools/check-post-close-witness.mjs --check --episode "$ACTIVE_EPISODE" >> "$LOG" 2>&1
    POSTCLOSE_WITNESS_RC=$?
    if [ "$POSTCLOSE_WITNESS_RC" -ne 0 ]; then
      if [ "${ACTIVE_EPISODE#ep}" -ge 53 ] \
        && [ "$RAW_FIRST_MODE" = "first-delivery" ] \
        && [ ! -e "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json" ] \
        && [ ! -L "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/brief.research.json" ] \
        && [ ! -e "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ] \
        && [ ! -L "$PODCAST_DIR/$ACTIVE_EPISODE/cowork/staged" ]; then
        echo "$(log_stamp) RESUME_AFTER_RAW ${ACTIVE_EPISODE}：原料已驗、不重收；續跑 recording/evaluation/交接，未宣稱 READY" >> "$LOG"
        RECORDING_READY_MESSAGE="錄音資料與已凍結 postclose editorial intake 已就緒"
        raw_first_handoff
      fi
      block_run \
        "post-close-ready-witness" \
        "$POSTCLOSE_WITNESS_RC" \
        "15:30 canonical 已存在，但錄音 READY witness 缺失或不合法（exit ${POSTCLOSE_WITNESS_RC}）；17:30 不得靜默跳過"
    fi
    echo "$(log_stamp) 17:30 retry SKIP：15:30 canonical 與 READY witness 已通過 checker；保留 witness bytes，不補寫 as-of 後 IR" >> "$LOG"
    prepare_cowork
    exit "$?"
  fi

  # research authoring 與 recording 都會消費 postclose delta，所以 Friday 必須先
  # collect → check，再允許任何 recording producer。TWSE／TPEx freshness 或 MOPS
  # source coverage 任一不足都由 collector/checker 非零擋下，不拿半套資料宣稱 READY。
  COMMAND_LOG_START=$(( $(wc -l < "$LOG") + 1 ))
  "$NODE_BIN" tools/collect-editorial-intake.mjs \
    --episode auto \
    --phase postclose \
    --week "$MONDAY" \
    --baseline "$LASTFRI" >> "$LOG" 2>&1
  POSTCLOSE_COLLECT_RC=$?
  if [ "$POSTCLOSE_COLLECT_RC" -ne 0 ]; then
    block_run \
      "editorial-intake-postclose-collect" \
      "$POSTCLOSE_COLLECT_RC" \
      "postclose editorial intake 建立失敗（exit ${POSTCLOSE_COLLECT_RC}）；官方盤後資料可能尚未齊全，未宣稱 READY"
  fi

  "$NODE_BIN" tools/check-editorial-intake.mjs auto --phase postclose >> "$LOG" 2>&1
  POSTCLOSE_CHECK_RC=$?
  if [ "$POSTCLOSE_CHECK_RC" -ne 0 ]; then
    block_run \
      "editorial-intake-postclose-check" \
      "$POSTCLOSE_CHECK_RC" \
      "postclose editorial intake checker 未通過（exit ${POSTCLOSE_CHECK_RC}）；未宣稱 READY"
  fi
  RECORDING_READY_MESSAGE="錄音資料與 postclose editorial intake 已就緒"
fi

write_witness "RUNNING" "preflight" 0 "Node runtime、active episode 與 Friday intake window 驗證完成" 0

# EP53 起走 raw-first：原料齊了就寫 witness 交接；release／出圖另線平行，不擋研究。
# `raw_first_handoff` 一定會自己 exit，不會掉回下面的舊順序。
# EP52 及更早保留原本的 release-first 路徑（pilot 不由排程追溯重建）。
if [ "${ACTIVE_EPISODE#ep}" -ge 53 ]; then
  raw_first_handoff
fi

# Wednesday 沿用既有錄音順序；Friday 只有在 postclose collect/check 都通過後才到這裡。
# release 線的圖卡／排行／完整資料即使紅，也不能再延後錄音。
# slot 只由 episode-registry.json 決定，不由 launcher 猜。
"$NODE_BIN" tools/run-slot.mjs --episode auto --lane recording --dry-run --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
DRY=$?
if [ "$DRY" -ne 0 ]; then
  block_run "recording-dry-run" "$DRY" "run-slot recording dry-run 失敗（exit ${DRY}）"
fi

"$NODE_BIN" tools/run-slot.mjs --episode auto --lane recording --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
RECORDING_RC=$?

# recording 真正 BLOCKED／CLI error 時立刻停止；不能先花時間跑 release 才告警。
# REVIEW_REQUIRED=3 是既有「資料已產、等人審稿」語意，可以繼續 best-effort release。
if [ "$RECORDING_RC" -ne 0 ] && [ "$RECORDING_RC" -ne 3 ]; then
  block_run "recording-producer" "$RECORDING_RC" "run-slot recording lane 未完成（exit ${RECORDING_RC}）；release/evaluation 未執行"
fi

# Release 是 best-effort。plan/config/producer 紅只留 witness，不通知、不讓 launcher 非零。
"$NODE_BIN" tools/run-slot.mjs --episode auto --lane release --dry-run --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
RELEASE_DRY_RC=$?
if [ "$RELEASE_DRY_RC" -eq 0 ]; then
  "$NODE_BIN" tools/run-slot.mjs --episode auto --lane release --week "$MONDAY" --baseline "$LASTFRI" --end "$TODAY" >> "$LOG" 2>&1
  RELEASE_RC=$?
else
  RELEASE_RC=$RELEASE_SKIPPED_AFTER_DRY_RUN_RC
  echo "$(log_stamp) release actual 已跳過：dry-run exit=${RELEASE_DRY_RC} sentinel=${RELEASE_RC}" >> "$LOG"
fi

# Evaluation 獨立 discover canonical finalizations，不能被任一 producer lane 吃掉。
# 同一固定入口自動 discover→collect→settle→report→check。
# 路徑全部由 tool 決定，scheduler 不接受人工 envelope 或任意 artifact path。
"$NODE_BIN" tools/strategy-evaluation-loop.mjs --as-of "$TODAY" >> "$LOG" 2>&1
EVALUATION_RC=$?

echo "$(log_stamp) post-close trigger 結束 exit=0" >> "$LOG"
if [ "$RELEASE_DRY_RC" -ne 0 ] || { [ "$RELEASE_RC" -ne 0 ] && [ "$RELEASE_RC" -ne 3 ]; } || [ "$EVALUATION_RC" -ne 0 ]; then
  write_witness \
    "RECORDING_DATA_READY_RELEASE_BLOCKED" \
    "release-best-effort" \
    0 \
    "${RECORDING_READY_MESSAGE}；release dry-run exit ${RELEASE_DRY_RC}、release actual exit ${RELEASE_RC}（${RELEASE_RC}=${RELEASE_SKIPPED_AFTER_DRY_RUN_RC} 時代表 dry-run 紅後未執行）、strategy evaluation exit ${EVALUATION_RC}" \
    0
else
  write_witness "READY" "complete" 0 "${RECORDING_READY_MESSAGE}；release producer 完成，strategy evaluation exit 0" 0
fi
prepare_cowork
exit "$?"

===== END =====

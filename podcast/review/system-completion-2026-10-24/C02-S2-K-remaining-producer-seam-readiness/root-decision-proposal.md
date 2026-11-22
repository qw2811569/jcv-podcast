# K producer → closure-v3：單一接縫決策提案

`READONLY_DESIGN_PROPOSAL_NOT_SOURCE_RELEASE`。本輪只新增本目錄 metadata；0產品／tests／Cloud／Pi／refs／seed。Core 正在執行的 helper 六行/readRaw 類修與其三檔封包完全不動。本方案須等 Core/R 最終 native 原件，再由 Root 具名交接原 K 範圍；不重派已失敗票、不自行重置任何預算。

結論：可以在原 helper／prepare-calendar／closure／shell 四家族內接通，不需要第二 bank、standalone wrapper 或 V/T callee 改碼；但 **G 定址與 previousG 語意須先有下述一份有限修約**。現碼沒有 v3 closure API，不能把下述語意槽位冒稱既有函式。原 K api-contract.md 本來要求作者封精確 exports／參數，實作交接時須先固定該表。

## 現碼與契約的精確落差

- mapped helper 34358B/c836：L178 把 G 固定在 `data/calendar-source-bindings/epN/year-view.json`；L189 拒其他 view path；L257–258 直接 `writeCreate(p.view, canonical(view))`，尚未經 closure append/read/fresh/consume。B／intent／PIN 路徑亦固定。
- closure 13541B：L115–152 是 **v2** 的 `data/calendar-source-bundles/<G>.json`＋directory lock；L89–107 是 v2 closed shape／compact JSON hash，不能拿來收 YearView。v3 canonical 必須沿 helper sorted pretty JSON＋LF 原 bytes，不能更換 G hash 算法。
- contracts-draft.md「已採的closed年度YearView」及 helper `G_KEYS` 明定七 keys；同契約與 K api-contract.md 又保 previousG/create-only。若把 previousG 解成「新 G payload 必含 durable predecessor」便需要第八 key；若照 v2 再寫 `<G>.json`，又與固定 `B.view_ref.path === p.view` 形成兩份 G。兩者都不能暗加。
- 初次 producer 沒有 B/PIN。helper L219–232 的 B reader／leaf 要求既有 private B handle，不能用假 B 或 plain JSON 取鎖。必須先完成原已要求的 **v3 G reader／consume**，用真 producer request 驗來源。

## 唯一提案：G 只有既有固定實體，closure 管 G／leaf，helper 管 B／PIN

請 Root 封一份補充，僅釐清：

1. v3 canonical G 的唯一實體是既有 `data/calendar-source-bindings/<E>/year-view.json`；generation 是其完整 canonical raw SHA，filename 不必是 SHA。`data/calendar-source-bundles/<G>.json` 繼續只屬原 v2。v3 不新增副本／latest／sidecar index，不讓 caller 任選輸出 path／bank。
2. v3 的 previousG 是 append 呼叫的**顯式 expected 原 ref 前置條件**，不新增 G payload 欄位或 durable ancestry 宣稱：首次為 null；既有同實體同 G 只允 exact identical no-op；明示舊 ref 必核 root/path/bytes/hash/fullrefs，錯 ref／不同 G／同集換 G 全拒。B.previous_binding_ref 現有 null／非 null 拒絕及 consumed 不重綁原樣保留。正常 CLI 的 closed request 十一 keys、不加新 flag，初次走 null；直接 v3 API 才檢驗原 previousG 前置案例。

這是**待裁定修約，不是宣稱原文已如此定義**。若 Root 判原 previousG 必須支援「同集新 G 含前代鏈並替換固定 G」，本方案在 closed 七 keys＋固定 path＋create-only 下不可實作；須回到該一衝突修約，不能刪 previousG 正負義務、偷加 key 或另存 authority。原 previousG／sameintent／錯 previous／consumed 案例均保，接受語意以這份裁定為準。

正常實際順序固定如下：

1. 真 calendar CLI 仍用現有 `--source-binding-request REL --expected-sha256 SHA --podcast-root ABS --write`。expected SHA 釘 request 原 bytes；從正常 registry／原 request 解 E/date/purpose/range，無 B 時也不使用 post-call snapshot 作 before。
2. 原 helper producer 建置與 v3 G 有關的驗證／append 責任移交同檔 closure 新 v3 支線：先唯讀驗 physical root、closed request、五個 admitted raw、retrieval/extraction、profile adoption 權威、registry、policy lineage／兩 authority、原微秒及 cutoff。任何 G handle 的 private provenance 都含真 request path/SHA 與這份 full census，不憑自填 G／descriptor 或 `approved:true`。
3. 取得同一 source file leaf 後重新 fullfresh；正常工程 import/adoption 原件實際 create-only 建立，讀回再造同 bytes YearView，append **唯一 p.view**。import/adoption 的時間來自本次真 clock，不是 source_as_of／publication 推算，也不重寫原 retrieval 字串。partial／不同 intent 不補造新時刻覆寫舊件。
4. closure 獨立 v3 read → fresh → consume 取得／使用私有 G provenance；append 後仍 raw readback。這些是原 K 已准的四個 API 語意槽位，不在本稿捏 export 名稱。`--check` 只讀，不能建目錄／鎖／receipt／G／PIN。
5. helper 用該真 G consume，在每個 F02／F03 actual effect 前重驗同 request／registry／policy／authority／fullrefs，依原固定路徑建 registry snapshot、B、intent、PIN。PIN 前讀回自己剛建 B 的 exact raw／語意；不能因 PIN 尚不存在而造 B reader handle。全套落完才由原 `readCalendarSourceBinding` 鑄真 B handle／回原 closed3 descriptor。
6. 後續 B reader 仍保現有六個 data keys、深凍結、private B WeakMap、own fixed B/G/PIN／range／purpose／cutoff。它讀的 G 交同 closure v3 reader 驗；B leaf 由 G consume 取得唯一 leaf，再於 callback 內讀回 B／intent／PIN及全 census，執行真同步 effect。callback 不能再次取 leaf。
7. sameintent 完成件走原全部 fresh＋identical no-op，G/B/PIN bytes／inode 保。不同集的 G 可因原 per-E import/adoption refs 而不同，但五 admitted source bank 相同；不能為湊相同 G 跨集共用 B 或改原 ref。

## constructor、brand、鎖與依賴方向

為避免 helper↔closure cycle，提案只採 **helper → closure → 原 pure strategy／lineage**：把既有 `CalendarSourceBindingError` 的唯一 class 定義交 closure 新 v3 區，helper 以原名稱 re-export；helper 的 public export 集合不增加第二名稱。v3 closure／helper errors 因而同 constructor，原 `code/critical/cause` 及 effect 自己的 error identity 保留。原 v2/S1 仍拋原 errors，不改其程式 bytes。

closure 原 **13541B 全 prefix byte-frozen**，只在尾端新增 v3 code／必要 imports；不改 v2/S1 parser、raw allowlist、private WeakMap、五個既有 API。v3 G 用其唯一 private provenance；helper 現有 B provenance 仍只由真 B reader 產生。G/B 是原分層的兩種私有輸入物件，不是第二 JSON authority，更不借 v2 brand 或以 JSON 還原 brand。原四 V legacy whole declaration/body 也不插任何 K gate。

source leaf 私有實作落 closure v3，沿現在 `data/calendar-source-bundles.lock` **regular file wx**／原 PID bytes；helper 原 `withLock` 的 v3 uses 改由該 G consume 管理，不各自再 acquire。原 v2 directory mkdir/rmdir 不改：同一 lexical/physical path 的 EEXIST 互斥，file/dir 皆 BUSY；不把兩種 cleanup 混用。保存自己 fd 的 dev/ino，僅同一 inode 才 unlink，foreign lock 不搶不刪；主 error 保原，own cleanup 另帳。沒有新 lock 檔或通用 lock framework。

outer job／writer／settlement ownership 一律先取，source leaf 最後；initial append 無 B outer authority。imports／child等待／checker／OS barrier／retry全部在 leaf 外。每 port leaf 內只有同步 fullfresh→write/start，然後釋放；thenable 拒絕。v2 beforeAppend 現在位於已持鎖內，不拿它放雙 OS barrier。helper consume／G consume 不嵌套；V/K3 startGuard 內同步 onSpawn 不重新取 leaf。

已讀兩個 frozen input 版本的 strategy 只有 node imports；lineage 只依賴 strategy；均不 import helper/closure，現可保持無 cycle。未來 V 最終 candidate 若改 import 邊，Root handoff 前須再核這幾條實際邊，不能靠刪 brand、top-level I/O 或改四 legacy bodies 解循環。

## shell 與 readonly V／T 的有限接法

shell `$1` Node、runtime、import-only startup probe 與真正 legacy unbound 路線的通知／exit 優先序保。新分支只重用既有 producer 三個 valued flags，不新增品牌／任意 command/module/path 選項；這是待實作 parser，現 1652B shell 尚無該能力。真正已 bound target 缺 context 必在 legacy calendar write 前停；只能按原 operation registry/clock selector 的 own E 查 PIN／殘件，不掃 latest 或全域挑 B。

producer 成功後以 request 原 SHA＋原 reader 核 descriptor／own PIN／B，再由**實際 B**取 E/date/profile/G；傳 V 現有 closed4 單一 JSON argv。writer 仍 `--scheduled`，不加 operation `--episode` 或 `--now`；V 自己依 clock/registry 選 E 再比 context。每個新 Node process 重新讀真 handle，shell 不傳 brand。

V 已有 `main(argv, {podcastDir, workspaceRoot, modelRunner, now})`、`launcherModelRunner`→`runChild(startGuard,onSpawn)` port；這些是可讀 interface，**不是全 normal 已接受**。可用原 V synthetic P1／真正 OS child test port 驗 job/start；fake-node 只證 transport。實際 CLI root 仍由模組位置定，`--podcast-root` 是核對，不是改 root：隔離 CLI/shell proof 要 regular byte-exact copy 完整有限 relative closure到測試 root，不靠 env wrapper／改 module／stub；public main 的既有 options 另帳。V 真合法 STOCK／same-bank／actual-start／typed CLI 最終候選未到時，具名保依賴，不能以 CASH/MISSED/NOT_DUE 抵正常。

T 真 R1 `recordMissedIssuance` 已有 `calendarSource`、`calendarSelectionDate`（11200B candidate L54），同步內部先 settlement outer 再 source leaf。舊 deadline L12–15 沒傳這兩參數，直接叫它會在 bound E 被 L35–36 拒絕，**不是缺少新的 T export**。K owned shell 的有限 Node 區可沿現有 `reconcileResearchMainlineDeadline({record,inspect})` callback ports：record 同步呼真 T API並帶當前 descriptor/date；inspect 沿原真 inspect。record 若捕到 source-critical／cleanup-incomplete，保原 error；後續 inspect callback 在做任何 inspect 前重新拋同一 error，使 deadline 的 ordinary catch 不能轉 INPUT_BLOCKED／通知／後續寫入。正常 E/reason/實時截止仍由原 reconcile/T API 決定，0新 --now 或 backfill；await/pause 在 leaf 外。只包這兩個既有同步 public calls、不加 standalone wrapper、不改 deadline/T source。該 T 候選尚未接受，其 normal／兩 OS 缺件不能由介面存在代證。

prepare explicit catch 現只印 code/message，V/T CLI 也不能跨 process 傳 Error object；library 同 constructor 與 process 邊界的 raw code/critical/cause receipt 要分開封。K 只能改 own prepare/shell 的真傳遞／採證，不假從 JSON 還原 error/brand，V 最終 typed CLI缺口歸 V owner。

## Root 必須具名交接的最小 hunks

| 原 owner／檔案 | 此接縫唯一交接範圍 |
|---|---|
| Core → K：helper | Core 最終實際 blob為 input；只交 G/initial producer→closure、同 error re-export、source leaf delegation／B-PIN逐 port fresh。原 readRaw 修義、B shape／data 六 keys／原 errors／U1/F cases保；不以84重寫 |
| K2 → K：prepare-calendar 21670B | 原 explicit branch lazy import／真 producer呼叫與 typed failure transport，legacy 20148B支線不改；不新增 CLI flag或未授 export |
| K remaining：closure 13541B | 原 bytes 全 prefix 保，新增已准 closed-v3 四語意槽位、原 G canonical／full census／同 file leaf／唯一 constructor；不是補共享平台 |
| K remaining：shell 1652B | 有限 producer bootstrap／own-context routing／V closed4／上述 T既有 callback 接線；default true legacy semantics保 |
| K2 → K：integration 1064B | 原八行／原 check/write assertions byte保，只 append 真 closure→B/PIN→shell/V、full normal與兩OS／BUSY/typed receipts；SHA bf6b4b…，不是 fence.integration 檔 |
| K：closure-witness.test | 原 v2/S1 assertions與 fixture保，append v3 讀回、private brand、previous precondition、BUSY及逐ref兩OS |

unit U2 suffix、Core unit／fence、fixture、policy、K3、V/T 產品與測試全 readonly；不改 card-trigger.test 或 preflight.test，primer 的相反提案仍無權。closure 成為 helper 新 transitive input後，**舊 Core 20-file view不再能冒新版本完整閉包**；未來 Root/K 要把既有 closure 檔列入實際 proof/runtime regular-copy pins，保存前後 SHA／nlink1／不同 inode。這輪不改 Core 正跑的 view／payload或 fixture，不拿過去 Core proof證新 helper。

## 可驗 Done 與本輪界線

原 F01/F02/F03逐 actual phase仍須 normal 真 CLI建 G/B/PIN、complete read/fresh/consume、sameintent inode no-op；每個 required ref（五raw、receipt/audit、profile、registry、policy/authority、expected previous）逐案兩 OS A/B：A固定真 request/G/B與leaf外barrier，B漂移，A下一 actual canonical effect/start delta0，保 raw bytes/SHA/inode/missing、actual error/cause、PID/argv/runtime/clock／counter／cleanup。不要只測 setup先拒，不能用 v2 contention兩程序代 v3 drift。

shell normal 需同一 bank 真 producer→closure-v3→B/PIN→V actual job/startGuard；producer→job及actualstart前漂移均零新增 model/start/bookkeeping/issuance/index/budget，既有合法 effects不回購。V合法 inputs或 T due subject不足只列 exact 缺件，不抹 normal 義務。新 import/canonical/readback 與各 actual directory/temp/cleanup effects也逐項採證。

Root 在 Core/R 最終原件後先裁上述一份定址/previousG補充、封 helper/prepare/integration交接與V/T最終 input pins，再沿原K額度派原工程；這份 metadata 不增加 Cloud／Pi／測試次數。全 92／55+3 legacy分帳／full5／Node24／43rows／90groups／C14／同樹requiredCI／native/formal 仍原門。rollback只不採候選並保各版原件，0controller修產品或回退他人。

# C04/C05 R3 獨立覆核：REJECT

**不採用此 event delta。** 原五個 R2 RED 確實已在 Node 24.13.1 轉綠，原 49 PASS 保留；但 B4 尚未對齊既有 Friday current-evidence 契約，另有兩個具體反例。不是要求增加人工 READY／內容採用 gate。

## 阻擋 findings

### F1／B4／P1：事件日前的舊證據仍可結算為 resolved

- 位置：`podcast/tools/lib/event-runtime-scope.mjs:99-103,114-116`；既有契約 `podcast/tools/check-friday-events.mjs:610-615,726-728`。
- 真 `makeNextFridayFixture` 原件先由真 `checkFridayEvents` PASS，production projector 原本為 resolved。只將第一筆 current evidence 的 `as_of` 改成 `2026-08-01`，其餘 title、URL、kind、review／register identity 均不動。
- 真 validator BLOCKED：`as_of 不得早於 source event evidence floor 2026-08-31`。R3 helper 卻接受為 `resolved`，`unresolved_reason:null`。
- helper 只驗 `as_of <= airDate`，未驗非 future event 的 evidence floor。舊官方資料不能與 current news 拼成合法本次結果。
- 證據：`friday-compatibility.stdout`，case `B4-stale-evidence-before-source-event-floor-must-not-resolve`，Node 24 assertion RED，exit 1。

### F2／B4／P2：合法不同 registrable domains 被誤擋

- 位置：`podcast/tools/lib/event-runtime-scope.mjs:105-109`；既有契約 `podcast/tools/check-friday-events.mjs:127-134,162-166`。
- 同一合法 Friday fixture，僅將兩個 current source URLs 換為 `https://mops.twse.com.tw/official-event`、`https://www.cna.com.tw/news/confirmed-event`；title、kind、合法當期日期完整保留。
- 真 validator PASS、issues 空。R3 projector 卻丟 `EVENT_SCOPE_REVIEW_SOURCE_INVALID`。
- 原因：直接取 hostname 最後兩段，將 `twse.com.tw` 與 `cna.com.tw` 都算作 `com.tw`。既有 validator 明確處理 compound public suffix；這是原要求「合法不同 domain/current evidence 保留」內的回歸，不是新增規則。
- 證據：`positive-boundaries-complete-fixture.stdout`，case `B4-legal-current-distinct-compound-domains`，Node 24 assertion RED。初次同斷言 RED 也保留於 `positive-boundaries.stdout`。

兩例皆為**真既有 Friday fixture＋真 validator＋production projector 的同點對照**；未聲稱已打穿 normal builder、已跑整個 Friday author／staging／formal，也沒有連線讀上述網址。

## 原 54 logical cases：54 PASS／0 FAIL

`case-results.json` 逐案核對 immutable R2 原 54 名稱集合，且每個實際 stream row 只計一次；沒有直接加 suite 摘要。

| 原五個具名反例 | R3 獨立結果／proof layer |
|---|---|
| `B2-late-valid-documents-checker-and-all-context` | PASS。真 materials→research build/write/check/context→writing build/write/check/context，合法晚到 docs 不讓既有 checker 變紅、不加入 writing roles。 |
| `B3-true-materials-research-writing-invalid-target-price` | PASS。真 offline official transport→真 market collect/build/parser→materials→兩 phase checker/context；OHLC `--` 解析 close null，market date null＋named gap。 |
| `B3-empty-invalid-price-resolver` | PASS。保原 JS `NaN` 表達式及原 assertions；不是把 NaN 的 JSON null 顯示當測試。空 object／array、null／0／負值／字串也拒。 |
| `B4-two-kind-labels-without-source-identities` | PASS。真 validator BLOCKED，scope 同樣拒無 URL/title labels；不等於完整 current-source 語意已對齊。 |
| `B5-data-raw-prefix-with-staged-md-not-governed-raw` | PASS。strict helper 拒 staged Markdown；未冒稱舊 normal builder 曾被穿透。 |

- 實際分流：`matrix.stdout` 44 PASS；`normal.stdout` 7 PASS；`consumers.stdout` 3 PASS。三次各 exit 0，均 Node 24.13.1。
- 四個真 market branches（valid、missing、official closed、invalid-price）皆通過真 materials／兩 phase checkers／contexts；合法 finite positive close 保留，air-date／cutoff／effective-day 分開。
- B1 uppercase／SHA-only MOPS／late-start；B6 missing／empty parent 的具名責任；B7 manual recheck、document coverage、PDF 未讀標記、supplemental null、unknown coverage false 與 disclaimer 均保留。
- B7 真 RSS collector 的 offline fetch→materials→兩 phase checker/context 通過：usable=0、quality gap=true、complete=true、all_quarantined=true。
- freeze／recording markers 在 port 前拒絕，實際 calls=0；same-byte inode／mtime 正例保留；root／ancestor／dangling／SHA／bytes／duplicate／foreign target／ambiguous parent negatives 保留。

### 另五個邊界 cases：3 PASS／2 assertion RED

不混入原 54，也不把重試當新增 case：總計 **59 distinct logical cases＝57 PASS／2 assertion RED**。

- B2 初次合法 documents：真 MOPS filename 選取→materials document port→durable→兩 phase briefs/checkers/typed contexts，文件與 PDF roles／BOUND_SOURCE 確實納入。之後改 PDF bytes，兩 checker、兩 context、writing rebuild 都拒 drift。PASS。
- B2 合法 late docs：既有 research／writing **完整 typed contexts**（不只 event 子 scope）相同，重建 writing 全部 required_inputs 與完整 context 也相同；document_index 仍 null。PASS。
- B4 合法 deferred、stance 維持、future checkpoint：真 Friday validator PASS，scope 保留 overdue_unresolved 與 matched pending/deferred reason。PASS；原合法 resolved／future pending 正例也仍 PASS。
- 另兩例為上述 findings。

## Candidate、native 與累積審查

- 唯一 source root：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024`。
- HEAD／seal：`b7bea80311e31c20f82f43118504a04bd31f88a8`；accepted root base：`622f12fde5efd17ece9382f143ab07502617f9fb`；native seed：`7a46a5a7f22fbaa0bdf1c6ec80b2941a79cd17d2`。
- 真 native task：`task_e_6adc0a65784083239950d8986d49e194`。完整 diff **356893 B**，SHA256 `d511aad8a5025cdfbc5e9a7eb491c1ffb59c24ae80914f2aab07203b9c8ca5c2`。
- native **41 paths＝5 source/tests＋36 artifacts**，逐一核 old blob＝seed、new blob＝sealed candidate；exact native path set，非只看 diff 摘要。
- accepted→final 十檔 scope 的累積 source-only diff **75885 B**，SHA256 `7cfe85d7f4ddb1327728c2712e4339762075bf63eba1f9372775a23855155bba`，以真 Git full-index/binary diff 逐 byte 重建相等。實際九檔變動，`check-cowork-brief.test.mjs` 相對 accepted base 未改；不是只審本次 correction 五檔。
- 全 accepted-root tree 的差異僅上述 allowlist source/tests 與本票 R3 evidence；C08 六個 accepted source/tests、其原十五個 source/reference pins 全 exact，protected 九檔 exact，C06 producer、IMAP/method helpers、package／lock、SOURCE／M1／Permit 等未改回。
- 新 consumer event receipt/context 接線保留原 C06／IMAP／method 內容；builder 唯二被替換舊行是 documents helper signature/call，沒有刪掉既有 consumer gate。詳 `current-consumer-port.json`。
- 十檔 pins、全部 reference hashes、作者 artifacts、HEAD/status 首末 fresh reread 一致，candidate clean。完整 snapshots：`before.json.gz`／`after.json.gz`，**解壓 bytes 相同**；`final-source-pins.json` 可直接讀。壓縮回讀資料見 `initial-snapshot-compression.json`，未丟原始 bytes。

## Controller 與作者證據分開

- 已核 controller **單次、十檔去重 Node 24.13.1 union：442/442 PASS**，exit 0，0 fail/cancel/skip/todo；86.50 秒。已完成，不是 RUNNING。本 reviewer **沒有重跑 union**。
- gzip 解壓 stdout **46766 B**，SHA256 `7fc4254b3c0e731f563009654133bc51b74b5964bd8bfe17d8238a42493b55f1`；stderr 空。SHA、footer、實際 argv、17 個 source/test/package/lock before/after/current pins 全 exact，見 `controller-focused-readback.json`。
- 原 C06 五股＋CASH 真 producer/typed context 正例通過；current union 的 C06／IMAP／method normal/negative assertions 有完整 raw，未另外擴跑 C08/native 或整套 C06。C08 六檔保留是當版 bytes 證據，不重簽全 C08。
- 作者真 before/after raw、七次 invocation/exits、manifest 32 檔全部核實。before normal＝4 PASS/3 RED，before consumers＝1 PASS/2 RED；after＝44＋7＋3 distinct cases；owned256、union442 確為 **Node 22.22.2**，不是本 reviewer Node24 接受證據。
- 真 installed Ajv **8.20.0**，走 reference loader 的既有 P3 node_modules mapping，正／負 schema probe 通過，沒有 stub／install。詳 `dependency-verification.*`。

## Driver 改動、失敗與限制

- 原 54 drivers 只換唯一 source 絕對位置與 immutable fixture-driver import 路徑；逐檔可逆 transformation／unified diff 見 `witness-diffs.json`。未改 expected、assertions、case 選取；全部原名集合精確相等。
- 自己新增 positive-boundaries 初次兩個 B2 setup 不完整（同時有 native preclose 與另造 late-start），未到待測邊界；原 source、streams、exit1 均保留，不算產品 RED。完整化 native MOPS filename／receipt、時間 metadata、native brief/stage 及真 typed `reading_status` 欄位後兩例 PASS，diff 見 `positive-boundaries-fixture-diff.json`。B4 合法雙網域同一斷言仍 RED，未放寬。
- 舊 B7 taxonomy/binding setup 負件及 R1/R2 REJECT 保留原處，不覆寫、不重演已知壞 setup；本輪重播的是 reference 最終合法 B7 fixture。
- 少數初期探索工具輸出截斷／錯讀 controller 目錄 report 路徑的失敗如實列 `execution-ledger.json`，後已讀真 candidate 作者原件；沒有補造不可取得的 raw／argv，也不把截斷輸出稱完整驗證。實際 verification/test/dependency commands、env、streams、exit 見各 invocation 及 ledger。
- 自己所有 fixture 位於 own output `tmp/`，最後空；只寫本 reviewer output。未改 source、作者／reference artifacts、其他 checkout、Git refs/index、鎖、已錄／已發布事實；無模型／子 agent／provider／網路／install／VM／CI／正式／Notion 操作。

**裁定：REJECT；source 未採用。** 保留已轉綠五例與全部正例，拒收只針對這份 event delta，不撤銷 accepted C08/C06，不宣稱整個 C04／native exchange／formal 或系統完成。

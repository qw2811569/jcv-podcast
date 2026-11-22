**裁定：REJECT；M11 source未閉合，21最低groups的proof亦INCOMPLETE。** 本次只依supplied text；原首次Cloud已用，R1未授。以下是原owner內一次修正map，不授施工、重跑或新Cloud。

## 一、最高優先：F13金融路徑仍可在漂移後寫primary

**`collect-candidate-financials.mjs:845起、890–914、975–1006、1185起`**

新增檢查只在入口refresh一次，最後manifest才包leaf。四次OpenAPI await、MOPS禮貌等待及fetch之後，仍直接呼叫`freezeRawUnder(...,{write})`寫primary raw。因此**合法起跑後source漂移，下一raw mkdir/write/rename仍可發生**；manifest最後拒絕不能撤銷這些effects。

另有三個實質缺口：

- 有真private handle便放行standalone canonical，但目前沒有工單要求的governed staged adoption port；**有handle不等於已具該port**。
- public API只refresh handle，未核其E/date/purpose/range與本次financial operation一致；同root另一E的真handle亦未被此層排除。
- PIN拒絕使用普通`CollectorError`；CLI最終只印message、exit1，typed source資訊未完整交付。

**原scope修正：** 無governed port的bound standalone在fetch/raw/manifest前停；真正financial stage→primary則逐raw/material/receipt群最後fresh。保`freezeRawUnder`／generic `writeJsonAtomic`及原財務算法，不把整個async collector包leaf。

## 二、F13六群：四producer隔離與parent採用尚未實作

**`prepare-cowork-materials.mjs:290–355`**

financial直接收primary root且未傳handle；bound PIN存在時會先安全拒絕，**不是normal完成**。history、documents、news仍以primary root執行；沒有最小pinned view、owned attempt stage或逐群採用。最後`writeEventRuntimeScope`亦直接寫。

須在原caller補：

- **E01**：第一個subproducer前固定真輸入closure與view pins。
- **E02–E05**：四真producer只產stage，回來驗實件、原checker及來源，再按raw/material/receipt各群fresh採用。
- **E06**：standalone缺port的前置typed拒絕。

四producer的完整transitive/dynamic closure本包未全列；缺項須具名，不能推已封，也不能copy整WT／authority／credentials。

## 三、共同transport只是新增helper，尚非caller治理

**`lib/trading-checkpoint.mjs:新增parse/open/with三函式`**

- `JSON.parse`後才看keys，未拒raw duplicate keys；nested ref/type尚非完整解析。
- `open`核transport日期等於caller日期，卻未核**B.selection_date**等於該日期；purpose／actual demand union未完成。
- PIN讀取未完成與caller descriptor的一致性核對；consumed仍須自己的immutable B，不能ambient換源。
- `withCalendarSourceEffect`無handle直接執行，必須由各public caller先完成required／residue判定；目前未接。
- 多數新增拒絕是普通Error，不符合typed契約。

financial CLI另把B.selection_date交由`asOfDate`比對，混同兩種日期語義；`--podcast-root`單獨給alternate root時，`options.podcastRoot`仍預設值，亦不能正確承接closed4。補各入口完整解析、physical root一致、own E/B/G及operation核驗；不新增authority。

## 四、F10–F12：promotion／revision四群仍OPEN

- **Audience `promote-audience-brief:331–397`**：canonical及promotion receipt直接create；checker catch轉普通拒絕，rollback按hash刪canonical，沒有source-valid／own-transaction治理或closed7。
- **Friday `promote-friday-events:109–145、178–230`**：pair逐link、失敗刪已建檔，沒有最後fresh／各target companion；canonical-kept/idempotent亦未核bound來源。
- **Revision `audience-brief-revision:337–419`**：snapshots／record及pointer直接寫；**record與pointer須分別守**，同版重用／orphan與onPrepared亦展開，不refund/rebuy既耗cap。

保原checkpoint/event outer、guard、accepted lineage及legacy；不能把上述既有rollback直接當source拒絕後合法恢復。

## 五、F14–F17：brief、context、freeze六群未閉合

- **Research／writing各一群**：`build-cowork-brief:2325–2410、2456起`仍直接write，未接own B/G、required_inputs/source_policy及JSON/MD/各target companion。consumed early return亦須bound核驗。
- **Checker `check-cowork-brief:200–301`**：未驗own companion/B；catch只收message，不能吞source-critical。仍須零寫。
- **Author context／brief-prompt兩群**：`run-podcast-author-job:890起`的兩次atomic均未guard；`authorContext`保持唯讀，由parent守真write。
- **Method snapshots／source-freeze兩群**：`podcast-source-freeze:25–79`未接K；method snapshot與freeze須分開fresh，既有freeze不得重綁。source-critical不能經message包裝後進unlink rollback。

## 六、F18四群、F19 direct spawn：主要接線缺失

**`run-podcast-author-job:659–760、810–841、890–996、1206–1243`**

planned/state、durable attempt、active PID及await後failure/unknown均仍直接persist。外層catch會寫`AUTHOR_REPAIR_REQUIRED`並返回state；finally的reconcile亦可能再record/persist。須先上拋source-critical，保已合法budget、不refund/rebuy；own guard cleanup另帳，不再寫canonical failure state洗回。

**`runAuthorChild:184–215`**仍自己直接spawn，沒有startGuard。須守**真spawn＋同步onSpawn/PID persist**，隨即釋leaf再await；只新增共用helper或接另一run-child不能封此洞。現有close/bookkeeping例外的child ownership及cleanup也須保真，不能降成business127。

## 七、handoff與M1–M5缺口不能靠spawn守護帶過

**`run-cowork-handoff:267–331`**仍同步dispatch mutating children，未接context。industry-map exit2會defer後繼續，不能把source-critical也走此路。

依已准API，在owned caller分別接M1 snapshot、M2 prior debt、M3同步main、M4 compile/validate/write；remote／publisher等待放外。M5守原IMAP outer順序；缺guarded commit seam時在mutation前具名停，不whole-wrapper、不另造callee票。

## 證據界線

4 native blobs＝**2產品＋2tests**；其餘9產品／9tests為未改seed，不能算已完成。兩新增tests只驗解析，沒有四producer正常鏈或actual effect負例。

未回dev/final execution、逐版before/executed/after、footer、normal及兩OS counters/readback/cleanup。**缺件不證未跑；READY、diff exit0、static pins亦不能補執行鏈。**

原金融單位、累計／單季、statement scope及retro日期文字未見本次改動，不因此接受金融normal。M source／21群未接受；92、43rows/90、fullK2/C14、同樹CI及native/formal全held。
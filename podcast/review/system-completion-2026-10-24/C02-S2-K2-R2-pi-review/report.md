# K2-R2 有限獨立覆核：REJECT／INCOMPLETE，0採用

P0成功、7負例critical拒絕；六假設均確認，缺資料API、range誤拒。不能交V/S當已接受核心；不重開S2/K3/金融裁示。

## Subject與執行界線

- accepted HEAD `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；candidate HEAD `5ec97fa61caf7bc8279687403f26100913c09b8c`是metadata seed；native index tree `6a122fe8b57f4ffdaa8d375e627e6b62b3efe0e6`不是commit。task `task_e_6adc577f7388832389244c8458fb9cb3`。
- helper全文27738B／SHA `3dd559d79eb8ae3e5e16247d5a10a68fee63567e7bdcc0a271533718497e25fe` exact；指定source/tests/fixture/作者契約/metadata/controller及aux addendum均讀。
- 作者真Node22的39PASS及三套raw保留；controller focused5未啟／tests0。本輪不把它們說成Node24驗收或動態RED。
- **一次harness，16具名案，兩個owned小bank，setup errors=0**。只真public API及normal factory；原5 official inputs/P/Q取accepted root。Node24.13.1，既有C04-C05-R4 loader，PID4154795；07:25:59.342215Z–.859436Z，約0.517秒，exit1、stderr0、無timeout。exit1是harness發現錯誤接受，不是module/setup錯。
- P0不注入clock，producer真default Date，bound_at=`2026-10-24T07:25:59.450+00:00`，合法早於request cutoff。registry/E/date/request是owned fixture，不冒金融native或當日STOCK。其他案各reset同baseline，再重簽必要G/B/request/adoption/intent/PIN；request只有N5改policy，N6保原B-only突變。
- 73原件bytes/SHA/inode首末exact，兩HEAD不變。兩fixtures刪除，第一bank reset exact。沒有stub/copy WT/CLI/writer/通知/金融API/網路/Cloud/VM/fullsuite；不證下游mutation、nextMutation0或雙OS。

## 實測結果：不要把合法正例錯拒算綠

| case | 真結果 | 判讀／source位置 |
|---|---|---|
| P0 | WRITTEN→fresh成功、applied_exceptions=[] | 真normal producer；完整triple/clock保留 |
| N1 invalid purpose | PROFILE_INVALID critical | 原突變拒絕；不是單獨隔離enum測試 |
| N2 2027 scope | VIEW_INVALID critical | 原點拒絕 |
| N3 inventory=[] | VIEW_INVALID critical | 原點拒絕 |
| N4 date-only補午夜 | DESCRIPTOR_INVALID critical | 原點拒絕，未補造publication instant |
| N5 原v2正確SHA | POLICY_INVALID critical | **request/B同步換v2、intent.request_sha同步**；不是linkage攔下，:143–154有效v3檢查真到達 |
| N6 原B cutoff早1µs | LINKAGE_INVALID critical | 保原B-only；先被request/B不一致拒絕。**不冒稱隔離1µs/offset算術已證** |
| N7 financial adoption entry | ADOPTION_INVALID critical | 原點拒絕 |
| A market census | **RETURNED** | G兩筆TWSE，同時owned TPEx text append漂移；request/import仍有完整五ref，重簽G/B/PIN/intent後接受。:177只數2、:181按供入market逐列驗，未fresh重跑:109五來源；兩缺陷合成真反例 |
| B status progress | **錯拒REGISTRY_INVALID** | 只改current ep68.status=recorded，snapshot/triple/E/date/slot不動。:182整row deepEqual違反既定歷史讀規則 |
| C sameintent active progress | **錯拒REGISTRY_INVALID** | 只移current.active_episode到另一合法E，原E身份/request/intent不變；:211在existing判斷前requireActive=true |
| D alternate B path | **RETURNED** | B原bytes/SHA不變，只另存alternate-binding.json並同步caller/PIN/intent完整ref；:167–169沒比固定p.binding。固定原B仍在 |
| E previous_binding_ref | **RETURNED** | 指向owned previous-binding.json的真完整triple（baseline B byte-exact），其餘重簽；:164–188從未驗此欄。未交generation/rebind卻放過非null |
| F month13 | **RangeError／code=null／critical=false** | caller requiredRange.from=2026-13-01；:64–69 date的toISOString漏有限性檢查，:195進入；不是setup TypeError |
| API-data | read/refresh/leaf都僅4 keys | :196–203沒有G/annual/B/PQ資料；pure inspection leaf callback1次，沒有writer |
| RANGE generic Friday | **錯拒REQUEST_INVALID** | 第二bank合法2026-11-13 Friday，range11/09–20、cutoff11/13；真default clock，原五input/PQ不動；:97仍硬要11/02–06。未到producer寫入，不稱已跑通第二鏈 |

handle/ref/B/PIN/intent/clock/error class/code/critical及逐案pins見results/raw；39綠不抵上述缺陷。

## 有限必修 hunks（沿現版修，不從84重寫）

### H1．共用完整fresh來源/aux驗證（:109–162、:176–181；對應A）

producer與fresh共用validateSources；**無論descriptor列甚麼，五required input每次都讀完整triple**，用原annual parser驗annual，兩issuer市場集合精確各一twse+tpex。按market對照重建的D15；不能只length=2。保receipt唯一market、audit原record selector、TWSE PDF/text audit及TPEx raw.data.content→text byte-exact關係，不重抽取或倒填時間。

raw/text閉市語義目前:137直接寫死10/23 FULL_DAY，:132–136主要核metadata/關係，沒有讀正文判斷取消/半日/不同日。這是**靜態缺口，未另造第17案**。本固定known-profile的最小封法：把Root已核原五input的允許bytes/SHA tuple作source admission assertion（用既有官方/annual pins，不限制owned copy路徑），再保原receipt/audit/raw→text聯繫；使已核原文的10/23全日事實有真bytes錨，不讓自行重簽metadata冒官方閉市。不要新增泛用公告平台或改G/D schema。

保IMPORT/ADOPTION/request/intent/PIN原closed keys及links/chronology。retrieval/extraction仍既定closed nested形狀，不新增required_refs。API JSON補列**現有**exact key arrays及固定paths，不能只列export參數。正常原件進fresh census，沿原clarification profile triple。

### H2．把已驗資料真正交回＋一般range（:97、:143–154、:188–203；API/RANGE）

刪11/02–06常數；驗caller range ⊆ B.range ⊆ G.scope及calendar年度。FORWARD按原選週/下一週所需union驗覆蓋，不寫死日期；RECORDING按其原purpose需求。null caller range在新data取B完整range。不保證未來公告完整。

**下一張票直接採以下具體資料形狀，不再以prose或請owner另定欄位擋實作：**

```js
handle = deepFreeze({
  profile, binding_ref, view_generation, applied_exceptions, // 原4欄保留
  data: {
    G: verifiedYearView,          // 原G7原樣clone，含完整已驗exceptions/facts
    B: verifiedOwnBinding,        // 原B14命名沿用，實際15欄原樣clone
    annual_view: {
      market, sha256, year, closed_dates, trading_exception_dates
    },                           // 原parser輸出的plain投影，不是legacy brand
    policy: {
      effective_ref, effective_policy,
      lineage: [{ ref, version, policy, authority_ref, authority }]
    },                           // newest P3→P2→BASE；BASE兩authority值null
    registry_identity: { episode, air_date, slot_type, weekday },
    range: { requested, binding, scope }
  }
})
HANDLE_PROVENANCE.set(handle, { root, bindingRef, episode, data: handle.data })
```

所有`ref`是已核path/bytes/SHA triple，version另欄；effective_ref等於B.policy_ref。lineage含原有效P/Q原文的plain深clone，不是只回version或路徑。父P refs原契約只有version/SHA者，新payload的bytes來自同次已核raw長度，不改原P/Q契約，也不替換caller已提供的bytes。annual_view保trading_exception_dates，不能只給closed_dates而丟週末開市例外。range.requested是caller或B範圍，binding=B範圍，scope=G覆蓋範圍。

讓fresh回傳其已驗annual/policy census；不要read後丟掉再由V用路徑重讀。read產新handle；refresh完整重驗/產新data；leaf持同鎖fresh後才把新handle交原effect(h)。clone/spread/data都不能當private handle；跨root拒絕。既有wire三元組/profile及callback簽名不變。

V在同leaf純同步讀`h.data.G.exceptions / annual_view / B / policy / range`，用effective_policy原entry/exit規則導下一週window；先確認所有選週/次週所需日都在range。日交易判定依原annual closed_dates、trading_exception_dates及週末，疊已驗FULL_DAY facts；按原v3 FIRST_TRADING_DAY_OPEN／LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE算，無交易日保原critical，不造價。**這是V正常forward分支的資料來源，不是叫V手造calendar塞進legacy resolver**；舊parser、私有brand、v2/金融尺整檔readonly。本票只定K資料載體，不冒V已實作或全STOCK完成。plain data可序列化但不授權；只有private handle經fresh leaf可消費，非lease／跨await原子性。

### H3．registry身份投影＋sameintent次序（:102–107、:182、:211–219；B/C）

snapshot完整caller triple仍immutable/readRef；current registry每fresh重讀並記當次bytes/SHA，只比E/date/slot_type/weekday，不比整row/status/active。E缺失/身份改變critical；亦核row.episode對應E及真日期為Friday，不只信fri標籤。current hash僅觀測，不改填snapshot triple。

prepare先辨existing immutable intent，進同source lock後核same request/path/SHA、PIN及fresh，才READY；此分支不requireActive、不重取now改bound_at。只有**真首建**才在鎖內核active==E並保原create-only。不要藉修正開放不同intent/rebind。

### H4．固定owned paths、unsupported、PIN降級（:156–170、:204；D/E）

驗E格式並強制caller/PIN/intent binding_ref.path===pathsFor(E).binding，再驗完整bytes/SHA；G、snapshot、import/adoption鏈也核正常固定per-E定位，不靠可一起改的PIN來自證。previous_binding_ref非null一律typed REBIND_UNSUPPORTED；不實作新history。

另有**靜態**PIN缺口：:204 optional只看B/intent是否在；若兩者缺失但正常import/adoption/view/snapshot仍在，可降null，違aux既定規則。檢查同per-E全部immutable owned evidence；partial無法證明安全就critical並保原件，不overwrite或憑flag降級。getter亦驗既有PIN contract/E/ref/generation語義，不只keys。未另動態測此排列，不冒第17案。

### H5．公共typed validation boundary（:64–69、:103、:171–172、public入口；F）

date先驗格式、範圍及Date有限，再toISOString roundtrip；非法月/日必CalendarSourceBindingError(code=DATE_INVALID,critical=true)。request/registry JSON、missing檔、原annual/lineage validator錯誤由新層轉穩定typed critical並保cause；已typed不重包。不要改legacy parser/lineage整檔。effect自身錯誤與source validation分開，不宣稱可撤銷任意async callback既有effect。

### H6．有限回歸交付，不再用名稱代替突變

保本輪16案及原R1 raw；B/C/RANGE期待成功，A/D/E/F期待真正critical，不把setup或錯拒算綠。新增data的深層mutation/clone/spread/跨root拒絕和fresh/leaf重驗，沿既有private機制。

既定缺交仍須有限matrix：五ref各missing/drift；issuer/URL/id/record/raw→text/aux精確負件；parent P/Q drift及authority census；**孤立**同request/B時間的等offset/1µs界線（N6目前不證）；range/E/path/身份改動；真BUSY後外漂、解鎖retry拒；partial/刪PIN immutable evidence；check零寫與owncatch原件。逐實際artifact/ref列census，不拿test名稱或39綠當覆蓋。不是任意OS writer壓力平台，也不為湊分加fullsuite/新功能。

## 可沿用與封存說明

保factory/input/PQ、normal create-only主幹、三元組、micros、closed checks及private/fresh/leaf。每fresh真驗P3→P2→BASE/兩Q；只補payload/typed，不重寫。父Q漂移未獨立動態補證。

舊prepare/closure-witness整檔readonly；R1/I1/S1結論不變，非fullK/S2/V/S/nativeformal接受。

P0未直接emit G正文；後依producer literals/當次clock/refs重建六artifact，bytes/SHA逐一吻合首次pins。results.baseline_reconstruction保方法及完整G/B/PIN/intent/import/adoption JSON/raw_base64；非第二次producer或直接快照，runtime/raw不改。

manifest封OUTPUT，自身除外。

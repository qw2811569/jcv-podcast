## 裁定

- **SOURCE：REJECT，產品採用0。**
- **新集NORMAL：REJECT，正常鏈尚未證明。**
- **normal-first corrective：ADOPT_WITH_MODIFICATIONS**，僅方案裁定，沒有預支source接受或本次派工。

已讀所供產品全文、84→候選diff、audit與完整final log；其餘imports／原採用引擎全文未供，不冒已閱。0工具／執行／寫入／派工。

## 三個實質阻斷成立

**1. packet不可獨立供provider使用，phase1接不上原consumer。**  
`emitPacket`只寫manifest；`readNativePhasePacket`仍讀P3來源，沒有輸出來源副本。methods確有列入，**不是漏列methods，而是沒有物化全件**。writing sources仍由research brief取集合，不能代writing brief.required_inputs。

writer的phase分支只驗manifest身份／digest便return，grant/start不驗全來源或own-bound parent。自造phase1 schema／ID也不能直接代原web writing packet／lineage identity；不能留給B放寬驗證。

**2. prepare／研究採用不在完整持鎖交易內。**  
prepareResearch、writing prepare、saveState在前置mutex外；後段freeze/bind短取鎖不能追認前面效果。研究回包直接改staged後才checker，缺per-E guard、持久transaction與原checker receipt。catch依舊before盲restore／刪檔，可傷foreign變更；NOOP亦未核當前staged。

**3. A生命週期缺口仍阻接受。**  
fresh registry／日期／已錄／transaction重驗、closed disk JSON、refs key重排、不可變handle、STARTED phase/operation限制及同鎖check→effect未閉。terminal仍先清active再存終局；歷史重送與own completion關聯不足。writer test還會刪共同tmp authority。

可保局部改進：fd-only flock修正、launcher單案接原snapshot、移除future假now。新mutex test本身仍是holder結束後success，不能稱真並行BUSY。

## 211PASS的界線

final Node22.22.2、PID6104、**211/211、0fail／0skip、exit0**保真。新增phase測試只有typeof及invalid-root，沒有request→研究→交易→writing→complete。

既有genuine web正例不能借作新phase正例；`CANDIDATE_TESTS_GREEN`也不是新集工程正常接受。原A **210／208／2 RED**與原額度照留。

## 新方案最多三項修改

1. **先封可執行fixture／provider契約，再跑第一dev。**  
   第一RED須抵達新鏈的具體缺口，不是因fixture缺export、tools或permission旗標而無法載入。provider須真讀每件packet並留下P3讀取被拒原件；synthetic clock與外側真UTC分帳。permission只證本fixture的fs限制，不冒完整sandbox或真Claude。

2. **寫稿identity與binding分層，不改原packet契約。**  
   phase0自足v2合理；phase1沿原web export／reader／ID合理。研究parent、provider及grant鏈優先放獨立v2 binding；若要把研究receipt加入原web members，須先核原closed schema／ID算法確實容許，不能一面稱原bytes不變、一面偷偷加欄或換identity。完整writing required_inputs照原producer核回。另將正常案順序封為**r0→NOOP→合法r1→r2拒→選定最終revision complete**，避免先COMPLETED釋owner後又要求r1。

3. **封清鎖與交易的單一正常執行路徑。**  
   單owner共用原inbox research transaction hunk合理；列清worker mutex→per-E guard→各同步effect／真spawn的順序、permit有效期與恢復點。不得整段provider等待長持worker lock，也不得跨await沿用舊驗證；每次resume再核owner／source／phase。terminal先持久讀回再釋active，partial只按own exact before/after恢復；真OS正常及中斷案須同時驗成功、零重買與foreign保留。

新4dev＋final＋Pi1是明列新整合額度，不洗舊票。全部84→最終delta重審；舊文件「A accepted foundation」須明確作廢。外部Apps的388B byteexact不補Bootstrap／Desktop／native／formal；本次不施工、不重跑、不抬綠。
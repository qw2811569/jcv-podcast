# default／R2：衝突外25條差分的語意與closure覆核

結論：**25條均完整保留default原版，沒有覆蓋R2自己的hunk；未見融合新增的研究入口永久拒絕或缺import。**但本tree不能當作已封好的runtime／CI版本：manifest、測試選擇器及guard測試的外部workspace依賴仍須由最後整合owner處理。這不是整樹SOURCE接受，也不是suite／provider／native結果；唯一header衝突另由原Cloud作者處理，不能為本報告改其餘25檔。

本輪shared-context revision95 PASS，physical cwd為P3 main；只讀既有Git物件與原件，未再merge-tree、未執行產品／suite／provider／Cloud／CI、未改index／refs／工作樹產品或fixture。下列line refs一律指**合併結果Git物件**，不是當前dirty工作樹。

## 版本與差分完整性

- B=`0fc991e5bb5d517f790adc12b54345b51a86b205`；R=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。
- D=`61be6aef29358dc57aba4f2d418f32c22cb59350`；M=`e90fc6bc813e268b610d90e13248ac904ed36a66`。
- D側四commits是`ca94d73c15b5de52e3f107fccaede0fddf63da22`／merge `c80d280fb5363b0517fb06fa4281f0ff21a68c9e`（PR30），`226f5ff983e70928c4a8be4069657fe442c327db`／merge D（PR33）。本輪未重查PR／網路。
- `git diff -z --name-only R M`共26條；排除`podcast/tools/ep62-reselection.test.mjs`，**另外25條逐blob比對全部M=D且R=B**。沒有「Git無衝突但丟R2變更」的交錯hunk，新增10檔也在M完整存在。以下表列全部25條，不以抽樣替代。

表內省略共同前綴`podcast/`。原完整bytes可無損取自`git show D:<path>`，與M相同。

| # | 路徑 | M中的語意／位置 |
|---|---|---|
|1|`data/strategy-evaluation/pre-spike-chip-study-2026-08-30.json`|僅runner.sha256與generated_at_utc改；移除這兩欄差異後整份JSON深度相等。runner pin等M的analyze實碼c6d6e9…，未改研究數值。|
|2|`ep37/collect-post-close-data.mjs`|1–2建caller-bound wrapper，61的json transport走guard；原分析／成品邏輯未改。|
|3|`ep39/collect-weekly-scorecard-data.mjs`|8–9／125的歷史研究FinMind request走guard；不是正式`tools/collect-weekly-scorecard.mjs`。|
|4|`ep58/每週台股大小事/fetch-sources.mjs`|5–6／71逐筆guard，108原樣拋typed拒絕，不能當普通fetch_failed後接著打下一筆。|
|5|`tools/analyze-pre-spike-chips.py`|28–29 import，787–795先cache，810真send；1094／1240保原typed拒絕。sys／Path皆在插入前import。|
|6|`tools/collect-abf-valuation.mjs`|6–7／181把researchFetch注入既有P1 governor；180先驗cache。12–13原外部workspace/module依賴仍在，非本輪新建。|
|7|`tools/finmind-research-gate.md`|固定pool／activation／spent／pause及測試root界線；27明說未init／activate真帳本。|
|8|`tools/finmind-research-gate.mjs`|3–4 import齊；8–20解析stdin／固定flags後呼叫gateCommand，21–24保typed exit42或輸入／狀態exit43。|
|9|`tools/finmind-research-gate.test.mjs`|244行。真parent HTTP receiver＋Node CLI subprocess，觀察debit、8程序最後一格競爭、402 barrier、kill／unknown、source drift；非只驗字串。|
|10|`tools/finmind-research-guard.test.mjs`|356行。12入口的ordinary／錄音日／registry／cache／retry／跨語言共帳測試；fixture使用原caller body，但另有固定P1依賴，見下文。|
|11|`tools/lib/finmind-research-calendar.mjs`|18–20域名辨識；22–40每次重讀registry；42–52以Taipei日期與Wed/Fri聯集拒絕。|
|12|`tools/lib/finmind-research-gate.mjs`|270行。單pool lock、durable ledger、approved entry/SHA、自送HTTP；詳細正常流程如下。|
|13|`tools/lib/finmind-research-guard.mjs`|12–32 caller path/SHA與attempt送gate；19非FinMind沿原fetchImpl；35–44禁止自動redirect。|
|14|`tools/lib/finmind_research_guard.py`|69–99取得真正caller path/SHA，87–89呼叫同Node CLI；原Python不自行送FinMind。100非FinMind沿no-redirect urllib。|
|15|`tools/prepare-ep62-reselection.mjs`|65–107歷史補料；76–79重用0050 frozen，86已有record免send；82–87保typed refusal，不被shared evaluator轉成unknown後繼續。R066其他authority／render邏輯原樣。|
|16|`tools/test-finmind-research-gate-mutations.mjs`|31行。三個具名mutant各自暫存source copy，25跑指定case並收完整stdout/stderr，26–30要求AssertionError型真RED；本輪未執行。|
|17|`tools/test-support/research-gate-fixture.mjs`|38行。每case synthetic root／approved SHA／activation，fakeGateHttp只替gate最底層HTTP；after還原env及清暫存。不是正式activation。|
|18|`weekly-scorecard-2026-06-23/recompute-verify.py`|3–5指向本repo tools，14走research_urlopen；無新增retry／吞拒絕。|
|19|`產業地圖/research/monthly-revenue-cohort/run.mjs`|126–132先cache；148每次retry走guard；169 typed拒絕立即拋，普通500保原有界retry。|
|20|`產業地圖/research/sector-relay-top3/check-snapshot-batch.mjs`|47真request走guard；原existing packet／manifest／collect授權分支保留。|
|21|`產業地圖/research/sector-relay-top3/collect.mjs`|25逐request走guard；37 typed拒絕停止retry；原cache先行。官方非FinMind仍沿原fetch。|
|22|`產業地圖/research/sector-relay-top3/fundamental-snapshots.mjs`|107–108 request guard；150阻擋記blocked／code並拋原error，原budget／spent attempt／hash與schema校驗保留。|
|23|`產業地圖/research/sector-relay-top3/fundamental-snapshots.test.mjs`|beforeEach固定ordinary測試時鐘＋synthetic gate；保原cache、budget、來源驗證case，transport assertion對應gate的agent=false／AbortSignal。|
|24|`產業地圖/research/sector-relay-top3/stock-snapshots.mjs`|75–76 guard且typed拒絕不轉普通PRICE_TRANSPORT_FAILED；原sparse evidence與cache邊界未改。|
|25|`產業地圖/research/sector-relay-top3/stock-snapshots.test.mjs`|同fixture接線；403保原分類，未知transport改驗UNKNOWN_OUTCOME_PAUSED，符合新的durable pause。非刪掉未知失敗保護。|

## 真正常producer→consumer流程與政策界線

cache／frozen原件可先被既有caller讀回，沒有新send即不走gate；R066的0050亦只重用frozen。需FinMind時，JS的`researchFetchFor(import.meta.url)`把本caller path／sourceSHA／runId／新attemptId交`gateCommand('send')`；Python由實際stack caller算同一P3 entry，subprocess把完整request交同Node CLI。相對路徑解析一致：JS三層回repo；Pythonparents[3]回repo，registry在podcast、CLI在tools，沒有誤指P1 root。

gate core58–76以固定inode FD＋`/usr/bin/flock`序列化；200–218先驗批准entry及磁碟source SHA／spent／endpoint／method／activation／pause／日曆／rolling cap；221–222 fsync debit後，224–234再驗日期／source／config／expiry，236才實送。HTTP／JSON body 402／429在240–242 durable pause；不明結果245–251 unknown＋pause，不能退debit透明重送。回body經JS Response或Python addinfourl再交原collector驗payload、寫原immutable packet／cache，沒有新增writer或發稿權。

**產品不是永遠拒絕：**普通日、已批准且未過期的activation、可信原ledger／source與剩餘cap成立即可走send分支；M的24列registry全部真calendar date且schema／active key相容，formal timer仍Wed/Fri。產品沒有fixture的2026-10-19常數。實際live book是否存在／active本輪未讀，不能宣稱已啟用。

**不可悄悄改的default政策：**PR30/33原commit記錄的R13 B_trial、同user／host／pool、rolling60分鐘最多2000（retry也記帳）、錄音日Wed/Fri∪registry air_date整天0、unknown/402/429須人工review、一次activation且最多7日、approved source drift拒絕、自訂state只准loopback、不得刪帳／新pool重買。未activation或期滿研究0是既有授權設計，不是header衝突票可繞過的缺陷。`status`也會checkpoint（core184–185），本輪沒有呼叫它冒充唯讀。

正式必要`tools/collect-weekly-scorecard.mjs`與`tools/preflight-new-call.mjs`均未import research gate；官方TWSE／TPEx的非FinMind request不受activation／registry限制，redirect仍拒。不要為使研究套件綠而把gate接到這兩支正式入口或關掉既有研究保護。ABF的P1外部governor契約只確認P3確實傳fetchImpl；本輪未讀外部checkout或證明該governor的現用版本。

## 最後整合必閉合的具名缺口

**1. manifest有12筆SHA過期，5個研究依賴漏列。**逐讀M的511個manifest entry Git blob，檔案均存在，12筆SHA不合：

- R原已存在9筆：`tools/build-cowork-brief.mjs`、`tools/check-card-source-alignment.mjs`、`tools/check-cowork-brief.mjs`、`tools/lib/closure-witness.mjs`、`tools/lib/market-closure.mjs`、`tools/lib/podcast-author-context.mjs`、`tools/post-close-trigger.sh`、`tools/prepare-cowork-materials.mjs`、`tools/run-podcast-author-job.mjs`。
- D增3筆：`tools/analyze-pre-spike-chips.py`、`tools/collect-abf-valuation.mjs`、`tools/prepare-ep62-reselection.mjs`。以上均省略`podcast/`前綴。
- 漏列`podcast/tools/lib/finmind-research-{guard,calendar,gate}.mjs`、`podcast/tools/lib/finmind_research_guard.py`、`podcast/tools/finmind-research-gate.mjs`。三個已列的研究產品分別import／spawn這些來源，部署不能只複製原511檔。

`run-temporary-vm-lane.mjs:49–53`對整本manifest逐檔檢SHA，所以這不是只影響閒置研究的文字問題。交原final-integration closure owner修最終accepted tree的pins與真依賴；**不動production config pin、live activation／ledger、七CI pins或M1**。未repin不能稱原entry可用。

依原Friday測試的literal import規則做純文字Git追蹤，固定Friday entry共181 paths：新FinMind三JS**不在其closure**，不能為湊清單硬塞Friday固定inventory；研究entry獨立closure才納它們，Python→CLI另列。另發現兩筆**R原已漏列**的Friday manifest依賴：`podcast/tools/lib/event-runtime-scope.mjs`、`podcast/tools/lib/png-rgba-decoder.mjs`（非D造成）；既有closure owner同次核齊。原固定Friday closure有6筆reachable stale，皆屬上述R原9筆，不新算另一批失敗。

25範圍MJS共27筆相對import文字引用均解析到M內現有檔，critical named exports／JS循環依賴的guard class identity已逐碼核對，未見新增缺import。此文字核對不冒原生Node resolver／Python執行證。OS依賴是Linux `/proc`、`/usr/bin/flock`與PATH的Node/Python；Python CLI timeout95秒包住gate HTTP／lock各最多45秒，本輪未證實目標host安裝或實際時間。這些依賴不能靠新增VM／改profile解決。

**2. 原required4不會自動取到四個FinMind／sector測試檔。**M的`test:ci`、`test:podcast-runtime`、`test:friday-cards`、`test:bug45`均未列gate／guard suites與兩個sector snapshot suites；`npm test`的test:node glob雖能找到gate／guard，原required4沒有跑npm test。`ep62-reselection.test.mjs`已在isolated runtime，由header作者修import後仍沿原selector跑，不能省。

交原final CI owner在不改required4／M1下，明列覆蓋下列原命令的實際required step／footer，先完成fixture可攜性才接線：

```bash
node --test podcast/tools/finmind-research-gate.test.mjs podcast/tools/finmind-research-guard.test.mjs
npm run test:sector-relay
node --test --test-concurrency=1 podcast/tools/ep62-reselection.test.mjs
```

這些只是精確既有入口，**本輪0執行**；第三條屬原header票focused驗證，不另算成新的dev／final。原mutation入口保留，是否納同版既定驗證由Root封單，不能本報告偷加作者額度或執行。

**3. guard完整suite目前不是無外部依賴的CI fixture。**`finmind-research-guard.test.mjs:53–56`把暫存project的workspace固定為`/home/chenkuichen/app/test`，ABF產品12–13立即import該workspace的`api/_lib/finmind-governor.js`。普通Node checkout與isolated launcher-snapshot都沒有這個P1實碼；`test-isolated-runtime.mjs:147–153`只給具名少數tests launcher workspace，其餘不給外層workspace，而且即使給launcher也不是P1 governor。不能直接把guard檔塞selector後宣稱portable、加skip救綠、或拿外部機器現有目錄代GitHub checkout closure。由Root具名CI／fixture source owner提供被審的真依賴／可攜測試接縫及完整命令；不是header-only作者可跨25檔修。這是既有D測試環境限制，沒有因此要求修改P1外部checkout或另開VM。

## 不變界線與交接

本輪重新對M七pins全等R：podcast-ci `fec9b0be…`、friday-operator-ci `311807dc…`、wake `a7add3d6…`、guest `6ecf1c62…`、runner service `f604009b…`、readback `ce88ce65…`、friday-ci-contract `471df5f4…`。完整SHA／bytes仍在`default-r2-mechanical-merge-readback.json`。按`native_trust.py:747–758,994–995`同規則機械抽M1 fast body，**4131B／a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99**，無產品函式執行。

M中native／hosted-manual兩YAML與supervisor／test四檔仍**全部缺席**；只有後續精確採H1 accepted4才能提供，不把此M叫H1或H2。原唯一conflict與負件不改；合併語意結論可隨Cloud唯一header delta送原Pi，但必附上面現存closure／CI缺口，等final integration同樹補齊後才跑H2原四required與supplemental。沒有借default舊綠或H1綠宣稱此融合版已通。

Graph：`jcv-podcast-temp-review` generation2026-10-07，25paths coverage完整回25；tools excluded／其他metadata_changed，scopes亦有known gaps。FinMind graph空結果不作不存在證；全部實質結論以B/R/D/M具名source與Git blob fallback，未重index。記憶只用來延續分層驗收邊界，所有本輪版本／差分／政策實碼已當場重讀。

# Root transport choice

ADOPTED_TRANSPORT_DESIGN_NOT_SOURCE_ACCEPTED_NOT_DISPATCHED

Root採定context E專用flag；新profile整組：
`--podcast-root ABS --calendar-source-episode epN --selection-date DATE --calendar-source-json JSON`
ABS＝physical repo/podcast；DATE只B.selection_date，不替代scan/end/asof。JSON為單一argv，closed {profile,binding_ref:{path,bytes,sha256},view_generation}，profile沿K真契約。

既有operation flags/--episode/positionals照舊：先按原邏輯選實際target E，再與context E比對；--scheduled仍由原registry/時鐘選E，不准--scheduled+--episode、不新增writer --now。context不得反過來替operation選集或解除日期/排程門。

parent真原B descriptor原樣傳scope內真child；child核caller full triple/profile/G、root/E/date及own PIN，只作一致性比對，不ambient選新binding。各process真取private handle，effect再fresh；JSON非brand/lease。缺項/partial/重複/錯type或bound target缺descriptor均critical，不推導補齊、不降legacy/catch成功；真無owned bound evidence且未選新branch才保legacy，舊API/同步值不變。codes沿K。

old-selector→context（podcast/tools/，沿S/V primer/84ee）：
| consumer | operation selector不改；新context只核對 |
|---|---|
| K4→V run-research-mainline-job | :29–43 --episode或--scheduled互斥；scheduled原registry resolved E比context，writer禁--now保 |
| A collect-market-pack | :49 --episode，原--sessions/--week/--baseline；首fetch前核同E，日期需求不改 |
| A check-market-pack | :29–38 --pack或positional epN；原--profile recording仍資料profile，非calendar profile；比實際pack target E及refs，不拿context猜target |
| A promote-draft | :17 positional epN kind保；checker與promotion收同context，最後核同checked bytes/B |
| A collect-editorial-intake | :40–54 --episode epN/auto、--phase、--podcast-dir保；auto原解target再比，不以context覆phase/E |
| A check-editorial-intake | :35–54 positional epN/auto或--episode、--phase、--podcast-dir保；比實際snapshot E/refs；lib/editorial-intake非CLI，只收已驗data |
| B run-slot | :1195 --episode epN/auto與lane/week/baseline/end原義；解target後比context，原sync入口不變，新profile才明選guarded async |
| B scan_biaotai.py | :5852–55 --episode/week-start/week-end/price-start保；原context交真pinned Node seam，Python無authority、僅ownedstage，Node逐群fresh promote |
| B prepare-reveal-inputs | :142 --episode是target，--source原selector保；target新整組，另--source-episode、--source-calendar-source-json；原--source解E再比；source date核own B/registry、同physical bank/range，不借target B |
| B run-podcast-release-job | :59–85 inspect/plan原registry/clock選E；比context，dry/actual各start重驗，matching guarded run-slot；舊runRelease sync保 |
| C post-close-trigger | :61原Node位置參數保；原phase/registry resolved ACTIVE_EPISODE比context，逐scope內child傳原descriptor，RAW_FIRST/consumed retry先分類、不提前prepare/寫witness |
| C check-post-close-witness | :190–232原--check/--episode/--podcast-dir保，實際witness E比context；新fixed Node writer同整組，writer payload入口不由本檔另造規格 |

--podcast-dir與ABS並存時physical root必一致，不設override。只對原scope內已接新profile consumer傳新flags；readonly但未接線child不得盲塞未知flags或省略context闖mutating legacy，具名回報port依賴。

外部P1 model launcher不改、不傳新flags；V保原launcher --local brief，以parent私有source/startGuard守真spawn，descriptor進原brief/context，await後每寫再fresh，不要求模型獲brand。

依S/V primer、K api-contract:3–14、continuation-boundary:64/88。V/S release可引用，K2/K3真接受＋Root release前仍不派。原proposal/drafts/TEST89/K2-R5不改；0source/tests/refs/Cloud/Pi/WT，不重設range/43rows。

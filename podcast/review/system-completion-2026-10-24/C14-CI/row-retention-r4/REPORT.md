# C14 R4 — 六fixture source frozen，新增真consumer RED

結論：R4真Cloud候選封存 `07104272fb477ad5b6a42d36c97865f6fef529a6`，**source未採用、仍有具名資料缺陷**。六路nonempty前置條件由seed6RED→candidate6GREEN，但真canonical consumer六路全部拒絕：`session_dates`仍為09/29、09/30、10/01，與as_of22及rows22不一致。root已要求保持候選不修，沿全案plan thread同Pi一次新工程審查；worker沒有另call Pi、沒有第二Cloud submit或本機補source。

起點：root accepted `f709ca7c283e6e49c60012bdeb39e01574895d62`。其上12個native source exact delta標為UNACCEPTED startingpoint commit `09f6d41b7ea24ed02d7f062384bf3b943a2cd825`（前2REJECT、source adopted0，非先採用），工單/實跑六RED seed `43b8a981257f1b0492f691e497b477cfd75a7c55` 真push後local/remote相等。來源ENV同原dispatch source，native list核 `6ad1968ccfd48191988f35f28ba7b8a8`，sharedcontext revision87/check PASS。

真task：`task_e_6adc15725bd88323bdd2b7b44ac026ff`；02:18:21Z native CLI一次submit exit0，02:22Z READY後才取完整native diff。CLI status/diff exit0，完整full.diff189734 bytes / SHA256 `f420af1c85d8d6de8866143448da2722763158ecb026f72aabc58a11a6c6be35`。作者native-author/full.diff是19111B的六source-only delta，與CLI完整diff分開，不冒稱是完整task diff。初回收script console誤印29329是覆用了最後source raw變數的長度；native-full-diff-seal.json明確更正，原CLI/full.diff bytes一直未改。

Source scope：六個指定 .test.mjs 的sealedFutureResearch helper內變更，其他imports與原測試本體/正負assertions bytes精確不變；`candidate-source-seal.json`/`helper-boundaries.json`核對。另17protected pins（包含2shared、production/policy/workflow/native trust/asyncguard/timeout）相符。M1 fast normalized SHA仍 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`，未改SOURCE/年度calendar或普通交易日expected。

分層證據：

1. seed probe：原六module真import，只在loader記憶體append helper export並停用原test registration，helper body/import.meta.dirname原樣；用真node:test t完整執行各helper一次。每路current+canonical真產出rows0，父refs2/路hash自洽；Node24.13.1，6RED／0pass／exit1，stdout SHA `7f420eb13ee192e2f308c7ff44af9640c05691a80b78f1d08b12a237d6159bb1`。六兩pack raw、parents與receipt均保留在seed-red/。
2. Cloud作者：原生Node22.22.2，明記24.13.1未供應；helper6GREEN，direct-six30tests／17pass／13fail，exit1，缺browser原件未改。不installer、不重投、不把Node22冒稱指定runtime。作者兩command metadata均有六source pins；controller核六pins、stdout/stderr bytes/SHA及六receipts hash全吻合，見author-originals-verified.json。
3. Controller指定Node24.13.1同probe六路各一次：6tests／6pass／0fail／0skip／exit0；stdout4405B / SHA `e4f7389f3778845243443806ba60fd4b9a8f08f1395248d3ea91dd802df50011`，stderr0。current與canonical各2筆真synthetic:true、10/22 TWSE/TPEX ordinary_share400/800，postclose.delta.rows/new_sessions仍空，父ref/hash/bytes吻合。這只證nonempty契約，不證完整canonical market contract。
4. 額外真consumer：讀上述六次已產出的canonical raw bytes，不再regen fixture、未改資料；原正式 `bothMarketsAdvancingSharePct(pack,{episode:60,asOf:'2026-10-22'})` 六路皆拒session_dates尾日（0pass/6fail，exit1）。每路actual-canonical-consumer.json/raw pack/path/sha/bytes/stack均保存，總表actual-canonical-consumer-six.json。source在canonical loop只filter舊sessions<=22，所以漏接22。root已定為source缺陷，不以6nonempty綠簽Done，不放寬helper或consumer。
5. Controller自有marker harness-r0最初只接受字串，對合法synthetic:true產生falseRED；原script/stdout/stderr/exit均保留。只更正evidence harness可接受boolean marker，正式六source沒改；之後的真canonical consumer RED有獨立原件，與此自身harness錯誤分開。
6. Controller原六檔直接test命令僅一次：02:23:07Z→02:30:49Z自然終局，Node24.13.1，30tests／30pass／0fail／0cancelled／0skip／0todo，native exit0，duration460609.896ms。stdout21945B / SHA256 `f40a0487931ac859dd12024b68eef914fd3d2e5e71fc54638893fd93b0c4dc12`，stderr0B；source六pins/17protected跑後保持。原test/guard/timeout保、外層2700s未觸發，未signal程序。此30/30不涵蓋新canonical session_dates contract，不能覆蓋六consumer RED。沒有重跑整Friday、128focused、56trust或21skill。

原完整Friday806/805pass/1fail/0skip/exit1、原單次isolated1/1pass分層原件仍在closure-followup與前票，沒有用本R4窄綠覆蓋。root-wrapper-history-clarification已糾正Pi誤讀：原『可能TimeoutExpired必保』是條件提醒；實際該次wrapper正常exit1/空stderr，不補造不存在exception。

Review入口：review-package/pi-review-prompt.md、source-pins12.json、review-state.json及native-task.json。本次是root沿 `f689ba75-f693-47c3-b2ff-f1aa9e46657c` 全案plan thread作新的工程審查，不是原C14工程thread、不沿用ACCEPT_PLAN。source保持frozen；root採用、H2唯一完整CI、合版另做，worker未merge/dispatch CI/VM/正式操作。

下一張只準備的窄票：review-package/next-session-dates-work-order.md，NOT_DISPATCHED；root真Pi REJECT並具體fresh ref/新要求後才一次Cloud，不由本worker提前submit。

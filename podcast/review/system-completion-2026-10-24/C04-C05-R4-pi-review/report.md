# C04/C05 R4 真 source 接受覆核：ACCEPT_NARROW

**本輪 source-review Done；無尚存的本票 source blocker。** 接受 subject 是 accepted `f709ca7c283e6e49c60012bdeb39e01574895d62` → sealed `f690c0978cf92c3b2551b7a54842fc52f9210163` 的**完整十檔 scope 累積 event delta**，不是只接受本次兩檔 correction，也不是採用 rejected R2/R3 為 accepted base。

只簽 local source／bounded producer-consumer 契約；不執行 root adoption，不簽全 C04、Claude/native exchange、formal、整系統、C02 或 S2。

## 1. 唯一 subject 與 native 原件

- SOURCE：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-review-20261024`，physical root／HEAD exact，首末 clean。
- R4 seal：`f690c0978cf92c3b2551b7a54842fc52f9210163`；seed：`66ea6a6feac8e55b781f057125aa8fad8efd0e82`；accepted base：`f709ca7c283e6e49c60012bdeb39e01574895d62`（accepted C08/current C06＋S1）。seed 裡的 R3 九檔實變明確為 **UNACCEPTED**。
- 真 native task：`task_e_6adc14badd448323aaa8a489201502b4`。完整 diff **353760 B**，SHA256 `dc33c7e9f7e54c977ed55eb7f172a1af1009da8a80fe3d3c91683c4872840f13`。
- **78 paths＝2 source/tests＋76 author artifacts**：每個 old blob 對 seed、新 blob 對 candidate 真 bytes；native exact path set，未以作者摘要代替。
- accepted→final cumulative diff **81411 B**，SHA256 `b558a51b8b6e198cdb1903311681cd227e5aa2a8755e5ad76922f8d62b690c2d`。以 Git binary/full-index 對十檔 scope 逐 byte 重建相等。實際九檔有變；`check-cowork-brief.test.mjs` 對 accepted base 未變。
- 整個 accepted-base tree 差異僅十檔 scope 與本票 R4 evidence；本輪 correction 只有 `lib/event-runtime-scope.mjs`、tools root 的 `event-runtime-scope.test.mjs`。其餘八 scope 檔案與 seed exact。
- 14 protected source/test/package/lock pins exact，再額外核真 Friday validator／test，合計 16。C08 六檔、S1 三檔、C06 producer、method helpers、package/lock 均保留 accepted bytes；未動 SOURCE／M1／Permit／launcher／budget。
- 27 reference、全部 76 作者 artifacts、十檔 source、16 protected、controller inputs、installed dependency／lock／Node pins 首末 fresh inventories 一致。見 `before.json.gz`／`after.json.gz`（解壓 bytes 相同）、`source-audit.json.gz`、`final-source-pins.json`；解壓資訊另有 archive receipts。

## 2. F1／F2：原同點斷言真正轉綠

### F1：source event evidence floor

`podcast/tools/lib/event-runtime-scope.mjs:113-120` 使用 `validateReview` **已傳入且以 receipts 驗過的 register/sourceEvent** 計算 floor：非 future 事件取 event date；future 取 null。保留 review air-date 上限；未新增 ambient canonical IO。

原 `B4-stale-evidence-before-source-event-floor-must-not-resolve` 完整重播：真 Friday fixture 先 PASS；將 current official evidence 改為 `2026-08-01` 後真 validator BLOCKED（floor `2026-08-31`），R4 projector 同樣拒絕，不再回 resolved。`friday-compatibility.stdout` 原斷言 PASS。

有界表另核 floor 前／等／後、air-date 等／後、future pending 無結果 floor、past deferred 不豁免 floor、合法 maintained-stance deferred。逐列都對照**真 Friday validator＋production projector**，不是 helper 自己宣稱合法。另在綁定後改未綁 current forward register，真 reader 的 frozen projection 維持相同，排除新 floor 偷讀 ambient current register 的捷徑。

### F2：registrable domain

`lib/event-runtime-scope.mjs:13-27,123` 的十項 suffix set 及完整 `registrableDomain` function 與唯讀 Friday validator **原始程式文字 exact**；不是特判兩個 URL，也未新增 PSL／私有 suffix／依賴。

原 `B4-legal-current-distinct-compound-domains` 同點重播：`mops.twse.com.tw`／`www.cna.com.tw` 真 validator PASS，R4 projector 也接受 resolved。`positive-boundaries.stdout` 原斷言 PASS。

有界表核全部原十 suffix（`co.jp/co.uk/com.au/com.cn/com.tw/edu.tw/gov.cn/gov.tw/net.tw/org.tw`）各自 distinct-domain 正例與 same-domain 反例，並核大小寫、trailing dot、IPv4／IPv6／dotless hosts、same normalized URL（含 default port）及同網域拒絕。

**表共 38 rows PASS／0 FAIL**，含 source-algorithm exact／frozen read assertions；僅是額外 bounded table，不加進原 59 或 union 444 的 unique coverage。

## 3. 固定原 59：59 PASS／0 FAIL，一次 Node 24

真 runtime `/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node` **v24.13.1**。從固定 references 建 own working copies，只換唯一 sourceRoot／first-review-fixture import 絕對定位；每檔 before/after SHA、可逆 transformation 與 unified diff 保留於 `harness-transformations.json`。assertions、expected、case body／selection 未改。

| 實際不可變 driver | distinct rows | exit |
|---|---:|---:|
| matrix | 44 PASS | 0 |
| normal-chain | 7 PASS | 0 |
| consumers | 3 PASS | 0 |
| friday-compatibility | 2 PASS | 0 |
| complete-fixture positive-boundaries | 3 PASS | 0 |

**分流差異如實註記：** 本次指示文字的最後兩份寫 1＋4；實際固定 reference body／原 case-results 是 2＋3。依原名稱集合逐 row 核實等於全部 59；沒有搬移／漏跑／改 assertions 來湊分流。見 `case-results.json`。

原 57 全保，原兩個 R3 RED 轉 PASS；不是把 suite summaries 或重試數相加。五個固定 drivers 各跑一次，未使用 `--b7-only`／`--fixture-retry`；本輪無 setup failure、assertion RED 或 debug rerun。

保留的真 proof layers：

- **B1**：uppercase、SHA-only MOPS、late-start 的真 materials／brief/checker/context，wrong identity／SHA negatives。
- **B2**：初次合法 MOPS filename／PDF 完整納入兩 phase roles、typed document index／event scope；bound byte drift 使兩 checker／兩 contexts／writing rebuild 拒絕。合法晚到未綁 docs 前後，**完整 typed contexts** 及重建 writing 的完整 required_inputs 相同、document_index 仍 null。source population omission／target-only rehash／legacy null／late review guards 仍綠。
- **B3**：真 offline official transport→真 collect/build/parser→materials→research build/write/check/context→writing build/write/check/context 四 branch（valid、missing、official dual-market closed、invalid OHLC）。合法有限正數 close 保 effective day；`--` 真 parser 的 close null 回 market null＋named gap。空 object／array、0／負值／字串／**JS NaN 原表達式** helper assertions 保留，不以 JSON null 顯示冒測 NaN。
- **B4/B5**：prior/date/status/source identity、合法 resolved／pending／deferred、無 URL/title labels、raw role／type／path／SHA／bytes／duplicate／root／ancestor／dangling／foreign target／ambiguous parent 正負。B5 staged Markdown 是 strict-helper 層反例；不冒稱 normal builder 曾被穿透。
- **B6/B7**：missing／empty parent 具名責任；manual required recheck、document coverage、PDF 未讀、supplemental null、unknown coverage false、disclaimer。真 RSS collector offline fetch→materials→兩 phase checker/context 保留 usable=0／quality gap=true／complete=true／all_quarantined=true。
- **freeze**：三種 source/recording markers 在 port 前拒、calls=0；same-byte inode／mtime 正例保留。
- **current C06/C08/S1**：五股＋CASH 真 prior-debt producer／typed consumer 綠，原 accepted bytes exact；IMAP／method snapshots／roles 的既有 union normal/negative raw 保留，未擴跑 full C06/C08/S1 或 provider。

normal chain 的金融/document ports 有明示 fixture 隔離；market builder／parser、RSS collector、brief/checker／typed contexts 確實執行。這些都不是官方即時資料、native exchange 或正式節目錄音證明。

## 4. Controller union：只讀回，沒有重跑

已完成、非 RUNNING：單次去重十入口 **Node 24.13.1，444/444 PASS**，exit0，fail/cancel/skip/todo 皆0，**67.958327 秒**。

- lossless gzip 解壓 stdout **46945 B**，SHA256 `1e2a4931f7b109798832fcdf801c782572faa8a2e138845faa6c7b8caab3f863`；stderr0 B。
- 已核 raw SHA／footer／真 argv／cwd／env、17 source/test/package/lock before＝after＝current pins。十檔入口 exact fixed suite。
- 原 442 assertions 未刪／跳／弱化；owned test diff 只有新增兩個 table tests，無刪除行。**444 與 59 分開記錄，不相加成 unique coverage。**
- 詳 `controller-focused-readback.json`。reviewer 未跑該 union，也未另跑 owned unit suite。

依賴為既有 main node_modules 真 **Ajv 8.20.0**，same lock／原 registerHooks mapping，無 stub／install。已核 controller dependency-before 原件、實際 package/entry/依賴 pins、main/candidate locks；本 reviewer Node24 真 Ajv 正負 schema probe 通過（`dependency-probe.*`），首末 pins 不變。

## 5. 作者原件與品質限制

全部 76 作者 artifacts 首末 pin；raw-manifest 的 55 檔逐 byte exact；七個 harness transforms（含 fixture／first-review driver）依允許的 path-only replacement 真重建、可逆且 unified diff exact，未信任作者文字自稱 assertions 不變。

before／after 各五 driver：實際 `.argv`、`.cwd`、`.stdout/.stderr/.exit` 具備；streams 的 process.version／argv 明確 **Node 22.22.2**、`/workspace/jcv-podcast`。before 原名集合59＝57PASS/2RED、after 同名59＝59PASS/0FAIL；兩個 RED 正是原 F1/F2。十次 exit 與實際 rows 相符。source/reference/protected pins 也各與 seed／candidate 核實。

作者 completed union 的 argv／cwd／完整 stdout/stderr／exit0／444 footer 均在；**不把作者 Node22 當 Pi Node24 接受證據**。以下限制非掩飾、亦未補造：

1. 作者提初次 non-PTY wrapper yield，但交付76檔內沒有該初次 wrapper 各自獨立命名的 partial streams／exit。只能確認 completed union 原件；不推定初次成功／失敗、不補造時序，也不自稱這些 attempts 已全部留存。
2. 作者 union 的 Node22 runtime 由 suite/report 標示，union TAP 本身沒有 resolved executable／process.version receipt；十個 drivers 才有實際 version header。作者 environment_overrides={} 亦是聲明，不是全 process environment capture。source 接受另有本 reviewer Node24 同點原斷言及 controller Node24 完整 union，不倚賴該弱處。
3. 新增 committed domain unit table 沒逐列列完十個 suffix；本次用獨立38列表逐個雙向驗證並核 exact 原演算法，不冒稱作者 committed unit 已逐 suffix 完備。
4. 舊 R1/R2 被覆寫而缺失的失敗 raw 仍缺；歷史限制、R1/R2/R3 REJECT 與負件不更寫。R3 nativefinal `2026-10-24T02:05:00.919Z` 的拒收由 immutable root-decision 真讀回，這不是重審 R3。

詳 `author-readback.json`。本輪獨立覆核沒有失敗 attempt；探索工具 stdout 曾截斷，該輸出不冒稱完整核畢，實際 pin／driver／raw readback 都由完整檔案重新核。

## 6. Done／交付與不簽範圍

- 本輪 review Done：**ACCEPT_NARROW**，F1/F2 同斷言閉合、原57保留、完整累積 subject、完整 native old/new/scope 與 immutable pins 皆已核。
- 如 root 採用，subject 必須是 `f709ca7c`→R4final 的完整81411B十檔 scope delta，不只兩檔 correction；本 reviewer 未 apply／commit／動 refs/index，`source_adopted:false`。
- 所有 writes 僅此 OUTPUT；scratch 最後空。未修改 candidate/controller/reference/作者/root source，未開模型／agent／Pi／provider／網路／install／VM／CI／paid/native/formal/Notion，未刪鎖、未殺任何程序。
- 證據：`report.md`、`summary.json`、`case-results.json`、`evidence-manifest.json`；每次實際驗證命令的 argv/cwd/env/runtime/exit/兩 streams 都有獨立 invocation/streams/exit；source/reference/作者/protected/依賴 snapshots 可用 `gzip -dc before.json.gz`／`gzip -dc after.json.gz` 回讀，保全部原始 bytes。
- 不簽全 C04、整個 Friday／C06/C08、真 Claude/native exchange、formal、整系統、C02/S2。未要求新人工 READY 或內容 adoption gate。

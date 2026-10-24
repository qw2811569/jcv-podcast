# C04/C05 R4：既有 Friday evidence floor／registrable-domain 兩檔窄修

Owner：真 Codex Cloud native 作者。你不是唯一工作者，不回退他人。只在本隔離branch工作，不改main/root整合/其他worker/外部checkout。不派模型或subagent，不用paid/network/VM/CI/native/formal/Notion操作。不得改既有launcher/provider/env/package/lock。

## Subject、依賴與唯一允許實作

Accepted root base `f709ca7c283e6e49c60012bdeb39e01574895d62`（current C08/C06＋S1已採用）。本seed明列移入 rejected R3 sealed `b7bea80311e31c20f82f43118504a04bd31f88a8` 真native累積9實變作 **UNACCEPTED startingpoint**，不是採R2/R3，也不是controller authored功能。十檔bytes已逐一等nativeR3，見startingpoint-manifest。你本次只能改兩個source/test：

- `podcast/tools/lib/event-runtime-scope.mjs`
- `podcast/tools/event-runtime-scope.test.mjs`

只在 `podcast/review/system-completion-2026-10-24/C04-C05-R4/author/` 新寫report、driver working copies、raw、suite與metadata；禁止改本票reference、prompt、work-order、startingpoint與controller原件。不新增其他production/helper/test/schema。其餘原10檔scope的8檔只讀，保持seedexact；S1三檔、C06/C08/method/IMAP/closure/M1/SOURCE/native/Permit/budget等照manifest/currentbase不變。原 `check-friday-events.mjs` 及其test只讀，不能藉修改validator讓對照綠。

## 真 finding 與必修行為

原Pi REJECT有59 distinct logical cases＝57PASS/2RED；原54已全綠，新增5邊界3綠2紅。reference原報告/case-results/root-decision及逐byte原streams/5drivers是權威。不是新增內容採用或人工READY gate。

F1 `B4-stale-evidence-before-source-event-floor-must-not-resolve`：真Friday fixture validator先PASS。只將current evidence as_of改2026-08-01，source event floor2026-08-31；真validatorBLOCKED，scope仍resolved。scope需對齊**既有** `check-friday-events.mjs:569–615,690–728` sourceEventIdentity/inspectSources的current evidence日期下限／future pending語意。只使用呼叫已傳入／已驗immutable register event及來源欄位；不能為檢查另讀mutable ambient canonical Friday documents，破壞已凍結research/writing。event日未來的合法pending/deferred保留，不誤強加不存在的結果日期下限；等於floor合法，早於floor拒絕，airDate上限保。保持原prior stance/date/linked_call identity與recording_ready等guard。

F2 `B4-legal-current-distinct-compound-domains`：`https://mops.twse.com.tw/official-event`＋`https://www.cna.com.tw/news/confirmed-event`合法不同registrable domain，真validatorPASS，scope錯把兩者算com.tw而throw。對齊**原** validator `COMPOUND_PUBLIC_SUFFIXES` 與 `registrableDomain` exact既有語意（大小寫、尾點、IPv4/IPv6/無點host及原十個compound suffix），不要只特判這兩個URL、擴私有domain規則、引新PSL依賴或讓同registrable domain／同normalized URL雙證洗白。不得取ambient資料作shortcut。

## 原件與固定斷言

`reference/r3-pi-*.mjs`、`r3-pi-report.md`、`r3-pi-summary.json`、`r3-pi-case-results.json`、兩份RED stdout/stderr等原件唯讀；`reference/r3-native-full.diff`是真R3 CLI完整diff，`r3-UNACCEPTED-cumulative-source.diff`僅本seed起點。driver讀原fixture的path在本Cloud不成立，准在author/另建workingcopies，**僅可替換source絕對root、同目錄fixtures import及first-review-fixture-driver path**；原expected/assert/case名/選取/body不改。保存每個path transformation與before/after hashes/unifieddiff，reference原件保持exact。fixtures也只替換source root及first-driver定位，不能改fixture語意。正常 chain 的 `--b7-only`／matrix `--fixture-retry`不可用來跳全59。

五drivers：`r3-pi-r1-matrix.mjs`（44 distinct），`r3-pi-normal-chain.mjs`（7），`r3-pi-consumer-probes.mjs`（3），`r3-pi-friday-compatibility.mjs`（1新case），`r3-pi-positive-boundaries-complete-fixture.mjs`（4新case）。case-results才是distinct名集合；不得直接加suite summaries或重試數。first-review-fixture-driver與r3-pi-fixtures只供真合法fixture，setup錯誤不是產品RED。

## RED→GREEN、正負與命令

先用未修seed重播相同5drivers：原57PASS保留、F1/F2同點固定斷言RED，保真argv/cwd/env/runtime/exit/stdout/stderr，不覆寫前次。修兩檔後以同workingcopies及assert重跑59，全GREEN。不能只加兩happy例；owned test新增具名table coverage核floor前／等於／之後、airdate上限、future pending無結果下限及deferred；domain原suffix表及same-domain/normalizedduplicate、大小寫/尾點/IP等邊界與原validator同語意。保持既有source-role omission/re-sign、B1/B2/B3/B4/B5/B6/B7各原負例及正常鏈。

使用實際可用Node與既有依賴，不install/stub。作者runtime若只有Node22據實，不冒Node24。正式controller回收READY才用既有Node24/Ajv8.20.0做一次focused union。

```sh
node --test --test-concurrency=1 podcast/tools/event-runtime-scope.test.mjs
node author-working-driver-path/r1-matrix.mjs
node author-working-driver-path/normal-chain.mjs
node author-working-driver-path/consumer-probes.mjs
node author-working-driver-path/friday-compatibility.mjs
node author-working-driver-path/positive-boundaries-complete-fixture.mjs
```

`author-working-driver-path`是author/下實建的獨立workingcopies，執行紀錄須真exactargv，不能把此placeholder冒已跑命令。各driver只跑一次必要before與after，若setup失敗保原件、修可審harness後重跑對應driver，不弱assert。

去重union原10入口，原442 assertions不可刪／跳／弱化，總數可因必要新case增加，不能把counts相加當unique：

```sh
node --test --test-concurrency=1 \
 podcast/tools/event-runtime-scope.test.mjs \
 podcast/tools/prepare-cowork-materials.test.mjs \
 podcast/tools/build-cowork-brief.test.mjs \
 podcast/tools/lib/event-runtime-context.test.mjs \
 podcast/tools/check-cowork-brief.test.mjs \
 podcast/tools/prepare-prior-debt.test.mjs \
 podcast/tools/lib/prior-debt-context.test.mjs \
 podcast/tools/run-cowork-handoff.test.mjs \
 podcast/tools/lib/friday-fixed-units.test.mjs \
 podcast/tools/run-podcast-delivery-job.test.mjs
```

上列十檔由原R3 controller真argv抽出，已核實存並固定於本票 `suite.json`；不得刪原assert、假報argv或把新unit數冒原442唯一coverage。

## Done、交件與回退

Done＝原59具名case同assert全PASS、F1/F2真RED→GREEN、原57保全、原442去重union assertions全部保留、兩檔only變動、reference與全部protected pins不變。正常materials→research→writing/checker/context/freeze負例繼續保全，不用layeredexpression／fixturesetup失敗冒產品證明。已採C06/C08/S1不退。

交author/report.md/json、suite.json（真實存入口與runtime）、每次exactargv/exits/streams/rawSHA、59case manifest＋逐案result、必要新unitcase、before/after source/reference/protected pins與harness transformation。原R1被覆寫不可取raw的限制照記，不補造。source作者以真Cloud完整diff交件；controller回收candidate封seal後原Pi thread9d27獨立覆核，本票不merge、不採用、不dispatchCI、不宣稱native/formal完成。

回退只撤本未採delta；不回退S1/C06/C08或改歷史原件、已consumed/frozen/issued／locks/budget。若兩檔無法完成，保真負件與最小缺口交root，不越allowlist。

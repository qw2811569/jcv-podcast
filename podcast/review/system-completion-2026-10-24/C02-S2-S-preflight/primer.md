# S 十二source intake／post-close／scanner／release preflight

**狀態：只讀定位完成，待K真工程接受／共同API封定及root另行RELEASE；沒有實作、測試或source接受。** 原S2唯一大票 INCOMPLETE→root REJECT、0採用；43-file union未啟動，不能用六個partial helper案例抵本票義務。Accepted root仍`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`；本次十二實檔逐byte等該Git blob，size/SHA見唯一小JSON `inventory.json`。

依據：`C02-S2-root-dispatch/controller/continuation-boundary.md` §§3–7、原Pi `C02-S2-pi-design-v2/report.md`／`fence-review.json`，及sealed-v3 `source-scope-draft.json`、`fence-effect-groups-draft.json`、`test-plan-draft.json`。原41 existing source／43 rows／90 minimum groups都不變；S是F04–F09、F42–F43的**17最低group分類**，不是17已跑cases或coverage。沒有新設計、平台、owner裁示或授權。

## 1. 僅十二個source，可編輯邊界不擴張

共同前綴 `podcast/tools/`，行號均為84ee目前實檔；未讀未來K實作，不預設其API。

| Source | 真anchor／正常caller | 本包責任與不能混過的界線 |
|---|---|---|
| `collect-market-pack.mjs` | :42 已top-level `await fetchOfficial`取TPEx master；:300–544各TWSE/TPEx await；:650/652逐session取料；:714 `writeMarketPackDraft` | bound context須在**第一個fetch**前取得/驗證；等全部await結束再在fresh同步leaf呼原draft writer＋typed companion。`lib/recording-market-pack.mjs`唯讀，不為包leaf整檔覆helper；不把draft自述PASS當checker。 |
| `check-market-pack.mjs` | :25–70 createRequire/Ajv/schema，:86起closed schema；:230起raw交叉檢核；完整671行 | 新profile只讀自己的B/G/companion／實際last-session，保原雙市場、raw/type/date、overall及recording分層規則。checker exit0不是canonical已出版；不因unsupported新schema跳old branch。 |
| `collect-editorial-intake.mjs` | :85 `runNode`真spawnSync；:122–185 MOPS fetch/retry/text/throttle；:238–372 prepared transaction/recovery；:455/535/649三次commit | preclose、postclose、late-start各自完成staging/await後fresh。private stage不當canonical，prepared/move/link/cleanup/recovery每真write都納入；三phase不能只驗一個helper。 |
| `lib/editorial-intake.mjs` | :241 `buildPrecloseIntake`、:422 `buildPostcloseDelta`、:640 session candidates、:656 window、:741 late builder | 只承接K授權的typed calendar fact/range供pure builders；不從helper回傳JSON推權威、不改經濟/窗口/舊static API。 |
| `check-editorial-intake.mjs` | :968 `checkEditorialIntake`，:988互斥候選底，:995 late branch，:1014–1039 pre/post檢核 | 對bound episode檢完整B/G/companion/日期/full refs；typed critical failure不得掉入OPTIONAL/MISSING_INPUT、資料缺漏摘要或舊無B分支。三phase原語意/來源hash及候選底互斥保留。 |
| `run-slot.mjs` | :600–772 `buildCommands`，:900 sync runner；:976 manifest；:1021 `spawnSync`；:1079 marker；:1105 register；:1168 production receipt | legacy `runSlotShell`／main／runSlot core保持同步。新profile具名async orchestration才await actual guarded child；每source-dependent mutating child start、回來後每write另fresh，不把整runner包長leaf或回Promise給舊sync exec。 |
| `scan_biaotai.py` | :1152/1153實際pinned Node verifier seam；:1749/1759 atomic stage writes；:5666 ledger append；:5937main；:6963 policy；:7109/7110scan/MD；:7209history | Python不建第二套brand/authority；由K accepted real Node verifier驗explicit binding，scanner新branch只寫最小ownedstage，再由Node按canonical群升格。不能僅`--output-dir`改scan，卻讓history/policy/cache仍碰原根。數學/decision/舊replay不變、不造10/23行情列。 |
| `prepare-reveal-inputs.mjs` | :37 public API；:124–133 definition-lock `wx`temp→link→unlink | source與target episode各自B／refs／pins，same admitted bank/range；原snapshot/contracts重讀仍保，final definition-lock write置fresh leaf。預覽/check保持只讀，不能拿別集receipt借權。 |
| `post-close-trigger.sh` | :85–134 `write_witness` Python多target replace；:243–270 preclose receipt；:439–440真promote；:717–778 raw-first/retry；:957 RUNNING；:1003/1010 terminal | 從**accepted C14**版本起，B/G傳真children，真正promotion/witness委由owned Node port在final leaf出版；不只shell先讀一次再等Python `os.replace`。retry分類早於baseline重解析/collector/witness，既有producer lock保留。 |
| `check-post-close-witness.mjs` | :7/8固定path/schema；:127 strict value validator；:172 current reader；:190–232現CLI只`--check` | 既有reader保原closed schema/status/date/recording exit規則；本包新增bound Node writer/reader port才接shell真publication。現在沒有該writer，不把舊`--check`冒出版入口；witness不提供policy/source權威。 |
| `run-podcast-release-job.mjs` | :21 plan、:59 inspect、:73 sync `runRelease`預設spawnSync；:80 dry/:85 actual；:90 CLI | 保sync舊export/runner API/回傳值。新profile具名`runReleaseGuarded`＋CLI顯式await，兩個actual child start都guard、下游確選matching guarded run-slot。NOT_DUE/WAITING_MAINLINE不當normalpositive，不能fallback舊sync跑bound target。 |
| `promote-draft.mjs` | :17–30 ep/kind/draft/final；:34真checker `execFileSync`；:44真`renameSync` | **F05真writer**：checker等待在leaf外；返回後re-read exact payload/companion/target，fresh leaf才rename＋pair publication。new-profile fixture-root CLI顯式，舊ep/kind語法保；不能只修shell/checker留下rename洞。 |

K owns新binding、closure-witness、calendar/preflight及run-child；V owns金融五檔。本S十二與V source互斥，K固定後可由root分配平行；需要真issuance的release／registration正例仍依V已接受正常P1，不用手造issuance/mock companion。

## 2. 17最低groups逐點對到真effect（每點還需展開phase／loop／resume）

每個正常正例要由真public caller抵達effect；每個負例要A/B兩獨立OS process：A固定B/G→在leaf外具名barrier→B改已綁ref→A下一**實際**write/start counter0，target bytes/SHA/inode自barrier後不變，且typed source failure。保存PID/start、barrier、before/after／exit／streams。先前已合法發生的effect不可抹掉；不要求回到整輪開頭來假裝零副作用。

| 原group | 真effect／觀測目標 | async／phase展開與最後fresh點 |
|---|---|---|
| F04-E01 | market draft＋paired companion；collector :714呼原同步helper | 第一個fetch前驗context；每session多次官方await／最近七日refresh保原raw來源。全部await後final leaf內重讀五refs/receipts/identity再同步寫pair；不把網路等待包leaf。recording/provisional/full原gate分開保，不以recording-only替代financial正常例。 |
| F05-E01 | checked `.draft.json`→kind canonical rename＋exact companion | postclose `run_or_block`→真promote CLI→真dual-market checker process退出→barrier→leaf內重讀同draft/typed companion/SHA/target→:44 rename。market-pack／recording-market-pack及共用sector-board舊語法不可退化；checker拒絕時canonical/pair不變。 |
| F06-E01 | preclose snapshot transaction | :374–455：market child provisional→stage rename→sector child/check→stage rename→MOPS各market/month fetch/text/retry/throttle→tracking snapshot/build→prepared→source-dir move→canonical hardlink→prepared unlink＋typed companion。每private stage不可宣稱已canonical；最後同步commit及recovery各路徑fresh。 |
| F06-E02 | postclose snapshot transaction | :460–535：必有原preclose；market child/check→pack/sector stage→MOPS await→delta→同prepared transaction。每輪await後重驗parent/preclose/fullrefs，不能cached前一phase brand當lease；canonical/new-only與consumed不覆寫。 |
| F06-E03 | late-start snapshot transaction | :540–649：候選底互斥/真15:01窗先驗→合法completed sessions取料→market/board/check→MOPS→tracking/build→同commit。全部phase都驗commit前、prepared-only恢復、move後恢復、hardlink後cleanup、orphan/conflict/no-clobber；source-invalid不能在catch/recovery偷偷move/link/unlink。 |
| F07-E01 | actual Python scanner spawn＋同步PID bookkeeping | run-slot :1021在new async分支透過K accepted startGuard包**實際spawn**，不要先spawn再驗，也不能sourceleaf裡spawnSync等待。first pass和final pass是兩個實際start，resume只final仍獨立驗；Python完成等待在外。 |
| F07-E02 | 每個source-dependent mutating child CLI start | `buildCommands`各step/每個command實際迭代皆列start證，不把一個Python helper例抵其餘。包含collect/promote、selected-prefix preflight、reveal、settle/verdict等已有dispatch；下游owned writer另依其包。只讀checker等待仍在leaf外，不杜撰其zero-start證明。`background:true`分支與錯誤catch要有critical source error不能降BACKGROUND_FAILED/繼續spawn的驗證。 |
| F08-E01 | scanner staged結果→canonical scan pair/typed companion | Python scan JSON/MD、policy ledger/history/defaultcache各path只落ownedstage；真結果/identity驗過後Node final leaf逐canonical群升格，不讓Python `Path.replace`當source權威。每pair是本身group，不將後續manifest/登記包同一cachedread。 |
| F08-E02 | first-pass／selection-preflight group | 原:675–717 first(no-history/no-policy)→preflight-new-call產receipt→final(with receipt)；已有first-pass則preflight verify→只final。每個真start、first-pass/receipt publication、resume現有bytes/pins各自fresh；不能把mock scanner腳本當Python正常producer。 |
| F08-E03 | finalization marker | :386–447同步marker writer、:1079呼叫；驗真正scan/receipt/first-pass與own B，回來後獨立fresh leaf才tempwrite/rename，保immutable finalization/append-once。 |
| F08-E04 | deliverables manifest及runner own出版 | :974–976首次manifest、:1168 `writeProductionReceipt`真helper publication都要census。receipt的actual目標/群需在final caller讀回核定，不能因它是helper、metadata就漏掉；status/plan/dry原不寫語意保留。 |
| F08-E05 | registerIssuances group | :1105在capability→MA20→research-mainline gates全過後才登記；核cache/index真pair/locks/own issuance B及readback，不因cache遺失重跑已登記scanner。遇V/T權威依賴不代填。 |
| F08-E06 | source仍valid時自己的rollback restore | :191–205 restore helper，:1041/1089/1111三個catch/失敗分支；每次restore/temp/fsync/rename/unlink前fresh，僅own preimage。foreign source drift造成拒絕後**不能**再restore canonical/marker/index或寫production receipt洗回；保barrier後現場，typed critical error上拋。 |
| F09-E01 | definition-lock wx／hardlink／temp cleanup | :125 source snapshot/contracts二次讀仍保；補same source/target B、samebank/range驗。leaf內取K私有權威後才:129 wx→:130 link→finally own temp unlink；既存same lock check是只讀/冪等，不跨episode借receipt。 |
| F42-E01 | operational每個固定JSON target／companion實際Node publication | 現Python `write_witness`:run_path、latest_path及alert=true的alert_path三件**分別**有實際publication；RUNNING/READY/RECORDING_DATA_READY_RELEASE_BLOCKED/BLOCKED/DEFERRED各真caller都列。preclose-latest JSON(:243–270)也是owned出版不能漏，仍保`post_close_witness_written:false`。新Node port在既有producer outer下final source leaf，不在shell讀完後等Pythonreplace；每target/companion/final write與crash續接都要fresh/觀測，不宣稱一次gate包整輪。 |
| F43-E01 | release dry-run child actual start | :80 dry runner原sync API仍在；new-profile async startGuard→spawn＋同步PID→釋leaf→await。dry失敗actual必不start，status/exit/sentinel舊語意保。dry雖不canonical寫，也不可漏已要求的actual start證。 |
| F43-E02 | release actual child start＋下游matching branch | :85實際run-slot child；dry返回後重新fresh，不能借dry前token；child要選`runSlotShellGuarded/mainGuarded`，再由F07/F08守自己的start/write。`REVIEW_REQUIRED` exit3仍原release正常未完成審核語意，與typed source錯誤分開。 |

**F06實際transaction子effects**：`prepareSnapshotCommit:280`會先create prepared，`moveStage:244` rename整stage，`publishPreparedCommit:292` hardlink output＋unlink prepared；`recoverPreparedCommit:302`又有already-output cleanup、move後publish、conflict拒絕。最低3phase不是只3個syscall；每個normal/resume/catch/finalcleanup都要列清stage或canonical、outer/leaf及證據。

**Python實際子effects**：policy append在結果輸出前(:6963→:5666 open a/write/flush/fsync)，scan JSON/MD之後才history(:7209)；官方cache還有:1889/1967 atomic寫與curl fallback subprocess:1868/1941。`--output-dir`不改`__file__`的podcast root、default history/policy/registry/types/cache。新branch最小ownedstage需覆全部這些輸出，normal pins/公司profile/replay仍真讀；Node verifier／staging參數與typed companion拼法只等K accepted API，不在這裡另設。

## 3. C14 raw-first／consumed retry與old sync一定保留

- postclose :717–778先解raw-first。`delivered`只真check brief/current；`handoff-retry`限brief與staged都缺才補handoff；`consumed-drift`停，witness原bytes不動。baseline resolver晚於分類(:778)，不得為讀B/G把容易失敗的imports/resolver或write_witness提前，尤其不能在consumed已用來源背後重prepare／重收。
- `run_or_block_retry`／`block_retry`不寫latest，SOURCE錯誤不得落普通`block_run`重新寫witness；retry仍可在原diagnostic log記真失敗，不另造收據家族。first-delivery原失敗/DEFERRED與release-best-effort分類也保，不以sourceguard把「舊合法同版retry」變成強制重買。
- C14已有F1 literal import closure與F2真12 seed/current witness保全；S只能接B/G/final timing，不回退accepted shell內容或改其他十一C14 source／workflow／runtime lists。
- old `runSlotShell/main`及`runRelease` default/runner=spawnSync同步結果仍同步；新bound profile明選async並由CLI await，已bound target漏新參數要拒而不是legacy fallback。新profile名稱／實際argv等待K＋root sealed接口，不在此發明flag。
- check-market/check-editorial/check-witness新bound關鍵錯誤維持typed critical，不能改成可選來源、WAITING_MAINLINE、missing input、一般retry成功或財務CASH/MISSED。

## 4. 正常caller／既有fixture／相關test membership

原sealed scope允**34 existing modifiable**，validation union是39 existing＋4 proposed＝43，不代表43檔都能改。S相關以下10檔全在原34、也在原43讀驗集合（membership已機械核）；本preflight沒有分配root未授的新test ownership。其餘5個read-only regression入口不自動升為可改。沒有`promote-draft.test.mjs`，不能寫該不存在入口去跑。

| 既有test／fixture | 真實可沿用的範圍／限制 |
|---|---|
| `recording-market-pack.test.mjs` | :140 synthetic pack；:249–368用cached official fixture跑真collector；:394真CLI缺T86與recording/full分流；:538真promote process但其checker是stub。F05新正例仍需binding integration **真promote CLI＋真checker**，不能拿這個stub當full閉合。 |
| `collect-editorial-intake.test.mjs` | :45 fixture，:68正常prepared transaction及:81/90/101各crash、:113/128 winner/no-clobber、:161late同transaction。這些是commit/recover子路徑，不等三phase取料正常public CLI全跑。 |
| `lib/editorial-intake.test.mjs` | 原pre/post/late pure builder、雙市場真閉市不造delta、候選底時序/分層；不能由pure helper的JSON取得brand。 |
| `check-editorial-intake.test.mjs` | :53makeFixture／:377late，:197pre/post真checker CLI、:208閉市零delta、:451late CLI與原hostile date/raw/symlink/互斥case。保全部原assert。 |
| `run-slot.test.mjs` | :199makeFakePodcast/:224Friday；:1824真runner first→preflight→final sequencing，但scanner/多child是fake fixture；:1896/1934resume、:2022registration failure、:2061/2083append-once、:2103preflight fail、:2142final-only resume等保。新F07/F08正常Python path不得只跑fake scanner。 |
| `prepare-reveal-inputs.test.mjs` | :11fixture，原source/target refs及definition lock正負；補B必跟同caller/refs，舊合法API/鎖不削。 |
| `post-close-trigger.test.mjs` | :25setupFixtureDir/:112runTrigger/:197makeFixture及RAW_FIRST_FAKE_NODE/RETRY_FAKE_NODE；:534–720delivered/witness/brief、:1713RESUME_AFTER_RAW、:1861–1886late互斥、:1904IMAP_NOT_YET、:1913–1952official pending/schema fault/finite retry等。shell真流程但fake Node不能代新Node publication真port證。 |
| `post-close-producer-lock.test.mjs` | :17fixture、:130真重疊producer shells/OS flock及壞lock負例；原lock ownership不換新鎖、不刪鎖。 |
| `check-post-close-witness.test.mjs` | :36fixture，:67已允blocked-release witness、closed status enum/date/recording exits與active episode錯誤；新writer不放寬closed reader。 |
| `run-podcast-release-job.test.mjs` | 原plan/inspect/runRelease runner注入與dry/actual順序／WAITING_MAINLINE／合法recovery；補新async actual start證，不能只沿fake runner說F43已驗。 |

### 後續root RELEASE／K接受後才可跑的exact命令（本次0執行）

在屆時的隔離candidate root，沿既有Node24／Ajv loader，不安裝或拷node_modules：

```bash
/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node \
  --import ./podcast/review/system-completion-2026-10-24/C04-C05-R4/dependencies.mjs \
  --test --test-concurrency=1 \
  podcast/tools/recording-market-pack.test.mjs \
  podcast/tools/collect-editorial-intake.test.mjs \
  podcast/tools/lib/editorial-intake.test.mjs \
  podcast/tools/check-editorial-intake.test.mjs \
  podcast/tools/run-slot.test.mjs \
  podcast/tools/prepare-reveal-inputs.test.mjs \
  podcast/tools/post-close-trigger.test.mjs \
  podcast/tools/post-close-producer-lock.test.mjs \
  podcast/tools/check-post-close-witness.test.mjs \
  podcast/tools/run-podcast-release-job.test.mjs
```

新三binding suites／run-child test在原v3是proposed，不是84ee現有可跑檔；由K接受／root分配test hunk及實檔存在後，沿原`--test-name-pattern=^C02-S2-`與真正檔名去重測S具名17group各subphase。S不能與K同時改共同fixture／suite，也不能另開Python品牌或第二個verifier。43union留root全S2合版決定；C11四source全保，不因本preflight重跑169。

正常public chain不走捷徑：postclose→collect-market-pack→check-market-pack→**promote-draft真CLI**；三intake public CLI→各真checker；runReleaseGuarded→matching runSlot guarded→真Python staged→Node各canonical group；prepareRevealInputs→definition lock；shell→真正guarded Node witness publication→current reader。需要正常mainline／issuance處從V accepted真P1接同B/G，不用WAITING／AUTHORITY_REQUIRED拒絕代成功。

## 5. 已知computed dependencies與具名待解（只讀依賴，不擴source）

**已知要保：**

- `run-slot buildCommands:600–772`不是固定兩child：market collect/check/promote、recording pack、reveal scan/daily、settlement/check/verdict/background comparison、Python first/final、selected-prefix preflight、capability/MA20/mainline checker、sector collect/check/promote、weekly scorecard/render/verify。這些computed CLI dependencies必在正常fixture中存在；它們是readonly依賴，不因本S票可改其source。
- scanner `PODCAST_NODE_BIN`綁啟動本run-slot同Node(:1027)，現replay verifier真subprocess(:1153)與curl fallback(:1868/1941)不能被測試stub取代「正常通路」；`__file__`根的policy/history/ledger與輸入registry/types/company-profile/原public ledger必用最小pinned view；stdout saved-path要真對stage，不把原canonical路徑寫進metadata裝作隔離。
- collector原market-fetch/cache/raw、ordinary-share-rule／recording helper；check-market的`createRequire('ajv')`、`tools/market-pack.schema.json`與raw proof路徑；editorial tracking-universe/MOPS raw+text/pack/sector snapshots。只pin collector/helper輸出SHA不代B/G與raw authority。
- `recording-market-pack.test`會在`podcast/.tmp-fixtures/raw`產fixture raw，collector fixture複製全部非test lib並建cache；postclose fixture另copy runtime所需libs；run-slot scripts用動態tools/JSON及歷史fixtures。sealed-v3 `dependency-readback-draft.json`原609 core／617 full candidates是static候選，不是S已驗runtime閉包。大歷史scan/first-pass不複製；不得為省空間刪必要normal inputs或改assert。
- 既有Node24.13.1、Ajv8.20.0及C04 loader沿原入口；新K imports尚未知。C14/runtime manifest若有已知module/pin缺口，真focused若遇到才留exact caller/error交root；這次0產品執行，不能說它已擋本S。

**K真工程接受後才可填的缺件：**

1. K export實際簽名、typed error辨識、private brand/deepfreeze、same physical bank leaf與actual spawn startGuard封定；候選partial names只是inventory，不能直接當accepted API。
2. 五refs（annual＋TWSE raw/text＋TPEx raw/text）與retrieval/extraction/authority／registry／policy receipt full fresh的真介面；expectedG、完整B ref triple、physicalroot／episode／date／purpose／range／cutoff全保。即使本B不命中10/23、`applied_exceptions=[]`也不能省refs。不得JSON自造typed companion或把B自hash當批准。
3. Python→已pin Node verifier的真運輸／輸入view/stage準則，以及collector/promoter/slot/release顯式new-profile、fixture-root CLI拼法。原程式沒有的flags現在不捏造，不自行新增第二套guard/schema。
4. 真Python最小offline正常fixture：已知其output/history/policy/cache及`__file__`依賴，尚未動態核該最小集合。fake scanner或help/argparse只證wire，不證F07/F08正常effect；K接受後以真caller補closure，不擴十二source。
5. `registerIssuances`與`writeProductionReceipt`helper的actual canonical targets／group atomicity，shell每witness/preclose target＋companion的crash/readback分組，須以final accepted API及真正常caller固定；helper仍readonly，不順手改helper或假稱整個group已原子。
6. V合法issuance／settlement證據供release gate及registration讀入；V/S可互斥source平行，但S正常整鏈需該same-subject資料。發現共同API必改時回K owner一次修／重封，不能S內另品牌／兼容轉字串繞過。

Done仍是此十二source窄hunk、每17最低group的全部actualphase/start/write/resume/catch均有真normalpositive＋兩OS負例原件、原assert/legacy/C14守門及來源pins不退，再由原Pi工程審/root決定；部件綠不等full S2。此preflight只產primer＋10.9KB inventory，0 tests／Cloud／Pi／CI／VM／network／refs／WT/source修改，未讀73audit、未複製大raw或全矩陣。

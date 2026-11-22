# Final integration：當前可派工規格與 H2 前門

2026-10-27，metadata／source 靜讀；本輪沒有產品執行、施工、push、PR、CI、VM 或模型呼叫。舊 `final-integration-plan.md` 的 stack 與 dispatch 範本不再適用；以 `h2-default-root-disposition.md`、`triad/h2-default-integration-plan-review/report.md` 及本件補充為準。**本件是待 Root 封 inputs／owner／額度的工單，不是 Source GO。** 不改 main／R2／K2 或其他作者來源。

## Fresh GitHub 與可引用的 source 身分

原件皆在 [ci-readback/20261027-current](ci-readback/20261027-current/current-facts.json)。GitHub plugin 先讀 repo／open PR／PR32；plugin 無完整分狀態 Actions／ref 能力，再以具名 `gh api --method GET` 取原生 JSON。每次 REST 原 stdout／stderr／argv／UTC／exit／SHA 保留；沒有網路寫入。

| 欄位 | 本輪讀回 |
|---|---|
| default | `migration/podcast-standalone-20261007`，**D=`61be6aef29358dc57aba4f2d418f32c22cb59350`**；07:30–07:32 UTC讀回仍未漂移 |
| final head | `review/p3-desktop-final-20261027`；matching-refs=`[]`，20 個 open PR 中無此 head |
| PR32 | OPEN／Draft；head `p3/system-completion-20261023`=`f121923dbff2d12d067d3d3b47c8538159008307`；base `p3/b3-r2-completion-20261022`=`ee1f967dab3a0c369d6616fac52178a30d437eaf`；原 RED／未完承諾保留 |
| PR29 | OPEN／Draft；head `ee1f967dab3a0c369d6616fac52178a30d437eaf`，target default；PR API 所載 base SHA 是該 PR 資料，不代 default branch fresh D |
| repo Actions queue | queued／in_progress／waiting／requested 各 total_count=0；只簽 P3 repo 當時快照，非跨 repo runner quiet／H2 admission |
| branch policy | branch GET `protected=false`；未重送早先 403 的 rulesets 查詢，**不宣稱無 rulesets／可 bypass／已得 promotion 授權** |
| 共用環境 | check PASS revision106／`c1084829fb8354b95c56c5bff6a531c17d082c0a4800d5c1bfaf5593b84c6612`；這不代 H2 前 fresh VM／owner readback |

R=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。D＋R merge input tree `e90fc6bc813e268b610d90e13248ac904ed36a66`，兩親血統封在 `86f5b44da6cd9a961e262dac063ee0018fa73f32`。header-only 候選 tree **C=`5ef7e4cf3c31600c68be48694da2b1dac85944fa`**，`ep62-reselection.test.mjs` SHA `94eaba189dbffc03f0ffd5f69e5719262059359e2de44088feabab7b2134263c`；其餘25 auto paths、suffix、59 registration／269 assertions 的既有 audit 保全。

Root 的 full default-merge SourcePi packet 可直接引用本輪 fresh D／PR refs，加 `default-r2-test-conflict-root-audit.md`、`default-r2-auto25-semantic-review.md` 及 `cloud/default-r2-test-conflict/root-audit/root-artifact-index.json`。Cloud Node22 dev1＋final1 各64 PASS、先前 LOCAL Node24 63／1負件、recovery LOCAL Node24 64 PASS各分帳；最新 [recovery final](local-validation/default-r2-node24-recovery/final-report.md) **尚不代 Root／Pi source 接受，也不代 H2**。D 再漂移即停止借用本次 D＋84融合證，重新具名審適用性。

H1固定 `d9ae13abf0f626c6f0cd2ef06d909d077d922e11`／run40388198750／job121801950854，Root 已窄收 **1/1 已用**。H2仍 NOT_RUN。H1＋H2=2 是 Root 設計額度，非本人 hardcap；不藉關 workflow／省 required 守數字。

## 封版 inputs：先接受並停 owner，再交整合作者

Root 必填每個 delta 的 accepted commit/tree、逐檔 SHA／mode、原 Pi 出處與作者停寫停跑回執。觀察到的 LOCAL ref、READY、proposal 或 before ref 都不能填成 accepted。

| 元件 | 本輪已具名／仍欠欄位 |
|---|---|
| D＋84 header融合 | C 同上；待本輪 full source Pi 裁定，不能自行採用 |
| K 三產品＋59＋9＋FULL | 接受版 exact ref／three-product pins／FULL footer／Pi：**Root待封**；不要使用舊 foundation／prototype 代替 |
| P0 Phase I | 26-case metadata 與10 selectors已具名；test與W/P/Q接受版、API allowlist演進及最小mechanical hunks：**Root待封** |
| Raw | 14-case IO checkpoint frozen framework，不是 durable 全驗收；新 durable suite 名稱／accepted refs／完整 expected set：**Root待封**，作者不得猜名或縮成14綠 |
| B consumer／pure codec／mailbox／native Python | 沿同 owner→research→writing raw3→原 consumer；每個新產品／test／CLI／Python entry 的接受 ref與實際名稱：**Root待封**。未封不能以舊 transport 名稱或 rclone 替填 |
| native supplemental | 從 H1 採 exact4／mode100644；[11個protected產品pins](ci-readback/20261027-current/protected-source-pins.json) 有七CI pins＋四H1產品，C本身尚無native4 |
| Domain／Skill | 以最終接受 API／canonical 最新 bytes 封版，不從舊0.4.2或早期Bootstrap規格推導 |

研究回包仍不是 writing 的 `broadcast-script.md`／`title-and-description.md`／`candidate-review.md`；C 搬運不取代 B 採用。global owner／r0／r1 不能因 Doc／request／slot／provider 改號重買。source writer 權限與 Drive metadata／transport 權限分開。

## 已實核的 closure／selector 缺口

[source-and-selector-readback.json](ci-readback/20261027-current/source-and-selector-readback.json) 對 C 的511筆 manifest逐blob重讀：0 listed missing、**12 stale**；package四原選擇器82／62／47／17檔，各原清單保留，不加總為unique。

- 12 stale皆 `podcast/tools/` 下：`analyze-pre-spike-chips.py`、`build-cowork-brief.mjs`、`check-card-source-alignment.mjs`、`check-cowork-brief.mjs`、`collect-abf-valuation.mjs`、`lib/closure-witness.mjs`、`lib/market-closure.mjs`、`lib/podcast-author-context.mjs`、`post-close-trigger.sh`、`prepare-cowork-materials.mjs`、`prepare-ep62-reselection.mjs`、`run-podcast-author-job.mjs`。
- 五個新 FinMind runtime未listed：`lib/finmind-research-guard.mjs`、`lib/finmind-research-calendar.mjs`、`lib/finmind-research-gate.mjs`、`lib/finmind_research_guard.py`、`finmind-research-gate.mjs`，同為 `podcast/tools/` 前綴。
- 既有 native／Friday reachable但未listed：`podcast/tools/lib/event-runtime-scope.mjs`、`podcast/tools/lib/png-rgba-decoder.mjs`。新 K/P/B/codec/mailbox/Python入口另外依真正可達性列齊，不能只補兩支新檔。
- 四 FinMind／sector suites未進原 required selectors：`podcast/tools/finmind-research-gate.test.mjs`、`podcast/tools/finmind-research-guard.test.mjs`、`podcast/產業地圖/research/sector-relay-top3/fundamental-snapshots.test.mjs`、同目 `stock-snapshots.test.mjs`。`npm test`或獨立`test:sector-relay`可發現，不等於 required4有執行。

portable P1 是獨立必解接縫：`finmind-research-guard.test.mjs:56`硬寫 `/home/chenkuichen/app/test`；`collect-abf-valuation.mjs:12–13` top-level import `<workspaceRoot>/api/_lib/finmind-governor.js`。原 launcher seven-file snapshot不是P1 governor。Root先具名 portable dependency／fixture owner、真原件snapshot與遞迴依賴／pins，或已有受審合法 seam；不能給CI空workspace、stub governor、跳ABF、修改外部checkout或解除accepted default政策救綠。sector兩檔路徑不合原runtime parser的ASCII／`podcast/tools/`限制，應走保原 Node清單的`test:ci`或受審專用CI receiver，不能直接硬塞runtime selector。

default原錄音日／rolling60min共用2000pool／記帳先send／402或429或UNKNOWN暫停／activation與source批准pins等政策是已接受D行為。融合票不得默改關閉；錄音必要工具與非FinMind官方來源原界線保留。

## 必須接到真正 CI consumer，不只填 env

靜讀原件定位與完整輸入pins在 [contract-ci-input-readback.json](ci-readback/20261027-current/contract-ci-input-readback.json)。

1. K fixture `native-writer-contract-fixture.mjs:11–13`實讀 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/desktop-k-contract-tests-expected-cases.json`，**115343B／32bf8af910c9191877f82e0d7e3f495e0defe9445f99e96286d442ef2fcfcb0c**；acceptance:24–26實讀同目supplement，**13592B／82f9ca6c1ed4b8b8319aacc7d184332aa1156f5ade296b5f5945503ecf9b39fe**。
2. Raw driver:15、123–137實讀同目 `desktop-raw-contract-inputs/` 的 `case-matrix.json`／`expected-catalog.json`、全部catalog source_files與fixture_files；本輪核 **43個必要檔／466850B**逐件bytes/SHA。273B payload SHA固定 `1401755e988a56fb5c11f03f49af3e9561eecb3fd497af5cb2b2b3dc00dddcff`。這些歷史來源是provenance／golden，不是要求最終SUT等於beforeSHA。
3. 最小方案：將上述 exact既有review input檔與實際讀取的完整golden包納**同T**，不進formal runtime manifest；不用搬testlib或改frozen路徑。若真的要移到canonical testfixture，另開Root獨立test版本，屬可選後案。淺 checkout靠Git追蹤的bytes，不靠本機review副本、未追蹤canonical包或已安裝P1。本次檢查K fixture是私有temp `git init`＋原origin；未見`git show <舊ref>`／fetch。歷史ref是來源定位，不能因此假定GitHub有整段local refs；接受版仍逐consumer核。
4. K fixture:189–191／acceptance:177–179要求已存在absolute `PODCAST_NATIVE_PROOF_ROOT`；Raw driver:113–115要求absolute已存在 `PODCAST_APPS_TRANSPORT_PROOF_ROOT`。**原 `test-isolated-runtime.mjs:140–164` 明確剝掉outer env**，因此package外填env仍不會傳入isolated child；需整合owner對自己新建private roots明列傳參，不merge整個runner環境。
5. K／Raw suites沒有讀Root capture manifest的 `require_all_cases_pass`／`source_owner_paths`；它們記case status並對產品違例非零，baseline可記EXPECTED_RED／NOT_REACHED，但產品CI consumer還須獨立核完整固定case集合、golden PASS、所有case PASS、nonempty evidence／regular paths／bytes/SHA／完整inventory。不能只exit0，也不能拿author baseline manifest的false開關當CI產品模式。
6. K writer／JSON／acceptance會read-modify-write同root `index.json`；不能直接沿原isolated `--test-concurrency=2`共用該root而競寫。新contract群按原封定完整argv串行`--test-concurrency=1`，或每suite獨立root並由consumer驗union。原runtime62檔既有並行設定不改。保存case原index，驗證後另建aggregate，不能覆寫原件。

### 待 Root／Pi裁的最小 CI source owner

整合owner可寫 `package.json`、`podcast/tools/test-isolated-runtime.mjs`及其test、`deploy/vm-runtime-manifest.json`、既有`lib/friday-runtime-import-closure.test.mjs`；真正Friday可達資源才增`lib/friday-runtime-resources.mjs`。另外具名新增：

- **`podcast/tools/test-desktop-ci-contracts.mjs`**：private CI receiver。只固定已封 Node／Python完整argv與逐suite資料，不收任意command/shell，不創writer authority或Root source-validation cap。沿受審 `isolatedEnvironment` 顯式供 privateproofroots；K/P0完整組、Raw與durable各自root／index。
- **`podcast/tools/test-desktop-ci-contracts.test.mjs`**：接件負例／完整集合／raw出口測試；不替換產品契約測試。驗缺case／未知ID／非PASS／golden失敗／缺inventory／hash或path違例皆拒，保子程序原非零與完整streams。

此兩新檔仍是**提案scope，Root/Pi封定後才能施工**。若需改 K/P0/Raw frozen test本文，必回獨立test owner；唯P0公開exports allowlist演進已是必要獨立test版本，產品整合owner不得自己改舊K-WIRE期望求綠。

CI接件API須先由Root封：source-root=實際checkout，proof-root=本job `RUNNER_TEMP`下新私有目錄；固定suite_id→engine／完整test argv／required IDs／golden IDs／expected及source pins。CI產品模式全PASS硬要求，不從LOCAL baseline／Root capture控制件推導授權。每suite launch前驗同T inputs，launch後自然收全stdout/stderr/argv/PID/UTC/exit與case樹，finally封完整raw，即使RED仍輸出完整閉合chunks／SHA／bytes／inventory與可逆wholearchive；最後保primary非零。consumer封件必先於ephemeral scratch清除，不能只tail或只列inventory。沿GitHub完整logzip重建並逐檔對SHA，缺frame／原件／cleanup即不收；不為這件改七pins或原workflow上傳策略。

## 完整suite對接表：名稱與接受狀態不能混

| 群 | 真名稱／required入口 |
|---|---|
| K59＋9＋FULL | `podcast/tools/lib/podcast-native-writer.contract.test.mjs`、`podcast-native-json.contract.test.mjs`、`podcast-native-writer.acceptance.test.mjs`、`podcast-web-session.test.mjs`、`podcast-source-freeze.test.mjs`（後四同lib）；新receiver在fast `test:ci` suffix完整執行，接受ref與fixed expected set由Root封。59／9／FULL分帳、不冒unique或完整K已接受 |
| P0新26與回歸 | `podcast/tools/lib/podcast-native-p0.contract.test.mjs`是已具名**設計**；另 `testlib/native-p0-contract-fixture.mjs`／`native-p0-contract-worker.mjs`／`native-p0-provider.mjs`。提案10 selectors＝前述K5＋P0＋`run-cowork-handoff.test.mjs`／`build-cowork-brief.test.mjs`／`check-cowork-brief.test.mjs`／`cowork-session-guard.test.mjs`；接受版未封，不把metadata26稱實測 |
| Raw14 IO | `podcast/tools/podcast-apps-transport.contract.test.py`；fixtures=`testlib/podcast-apps-raw-contract-fixture.py`、`podcast-apps-raw-contract-reference.py`，SDK=`podcast/tools/podcast-apps-transport.py`；Python完整命令由receiver在fast跑 |
| Raw durable | 真suite／required IDs／framework接受ref **Root待封**。14 IO不覆大frame／期限／UNKNOWN／winner／reconcile／NOOP／receive／CLI，不得拿舊selftests代補 |
| B／codec／mailbox／native Python | 每支接受版test名稱→完整argv→required step→fixture／workspace／proofroot／footer逐行封表；**未知名稱Root待封**。舊writer/phases/author-policy/consumer tests如仍屬接受source皆保，但不代新契約suite |
| FinMind／sector四支 | 前述四個確切檔名，portableP1先閉；完整suite進fast受審selector，不以glob碰巧發現代證 |
| native supervisor | `python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`原19方法；H1 exactsource保留，由H2 supplemental原step完整執行；若需進fast亦具名完整接，不截取兩method |

package的最小接法：`test:ci`原82檔與成功／失敗語意全保，成功後 `&& node podcast/tools/test-desktop-ci-contracts.mjs`（須先接受該新receiver）；helper自身test進原Node清單。`test:podcast-runtime`仍是parser所接受 `node --test <exact files>`，保62順序，新增適用pure／legacyAPI tests；需要workspace者按實碼進受審group，原seven-file launcher snapshot不改、不造stub。`test:friday-cards`47與`test:bug45`17原命令／assertions／concurrency保留。每個新test要在至少一個實際required step有全量footer，同T四required仍全跑；不是每個新test重複跑四次。

## Source／Runtime封包必含 computed／spawn closure

整合票不只做imports：每個正式entry／suite entry均列ESM／require／lazy import、spawn／shell／Node／Python／git／flock及物理runtime版本、computed JSON／schema／policy／required_inputs／method snapshots、字型／PNG與歷史gzip/index；每個依賴附producer→consumer source locator、blob／bytes/SHA／mode、用途與實際包位置。固定fixture原件不能改stub；只納真被讀取的歷史原bytes，別複製整集歷史樹。

兩次缺料原件永久保：K v3 runtime補件／封版依 `desktop-k-acceptance-v3-runtime1.capture.json`；default/R2第一次LOCAL Node24漏 `ordinary-share-rule.json`，並非候選缺檔。recovery靜掃323 code paths／133新resources＋4 computed JSON後，同C才有64PASS。`run-temporary-vm-lane`只驗listed SHA，CLI沒有`--repin`；12 stale重pin與所有真新增runtime須同最終tree，production config SHA／credentials界線原樣。test inputbundle屬CI fixture，不能擴成formal runtime／secret包。

## Domain／Skill：同一accepted契約，交付分帳

互斥Domain owner僅 `podcast/cowork-workflow.md`、`podcast/EPISODE-PLAYBOOK.md`最小入口段、`podcast/skills/desktop-writer/SKILL.md`、`references/delivery-contract.md`／`references/source-manifest.json`與由builder管理的canonical副本。依最後接受的K→P0 reader/grant/STARTED→原研究checker→writing→raw3→B／mailbox／provider契約，不保早期「先有完整writing packet才能開始」循環，也不要求本人搬Doc IDs／算SHA／重做三步或Drive16。

同一原Desktop對話／remote工具→Drive的能力原件是窄證據；native schedule／session mapping／真製稿仍按各自原件。source-manifest的authored／canonical／provenance以最終canonical bytes重pin，版號由Root封，不冒現0.4.2已適用。完整原builder入口：

```bash
python3 podcast/tools/build-desktop-writer-skill.test.py
python3 podcast/tools/build-desktop-writer-skill.py --source-root <FINAL_SOURCE_ROOT> --output <NEW_OUTPUT>/desktop-writer.zip --receipt <NEW_OUTPUT>/desktop-writer-receipt.json
```

輸出是 **BUILT_NOT_INSTALLED**。真Desktop安裝／原生讀回／同run交research與raw3／原consumer可錄／Notion、Friday自然窗口、phone／通知、原native install／apply→restore→release與73／M2正式gates各分帳；ZIP、64LOCAL、H1或GitHub綠不能代簽。

## 同T required4＋H2與GitHub最小序列

原四required全保，七pins／M1 body exact（4131B／`a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`）；原完整steps／commands清單才是權威：

| Job | 必保原命令入口 |
|---|---|
| podcast-ci / fast | `npm run -s test:ci`、`npm run test:podcast-runtime:isolated`、`npm run test:browser`及原phone/exporter/Python/admission/budget/fullcheckout witness |
| podcast-ci / friday-cards | `python3 podcast/tools/build-desktop-writer-skill.test.py`、`npm run -s test:friday-cards`及原budget/witness |
| podcast-ci / bug45 | `npm run -s test:bug45`及原budget/witness |
| friday-operator-ci / friday-operator | `python3 -I -B scripts/friday-operator/run-checks.py`及原全部Native trust／transaction／capture／manager／restore等命令、umask／50min／完整witness |

1. **Source門**：Root／原Pi接受D＋84 full融合、所有exact產品與獨立tests、portableP1、CI receiver／selectors、Source及Runtime closure、Domain／Skill。封H2 head／parents／tree T、全source與expectedpins、coverage表與每票舊cap／RED。這步未齊不能Source先施工或先push。
2. **Fresh前門**：重讀default仍D、finalhead仍不存在／無既有PR、所有實際workflows／filters、shared PASS與原CI owner admission／HOLD／month／disk／P3資源與queue。當前僅C兩workflow＋H1兩workflow的 [trigger readback](ci-readback/20261027-current/workflow-trigger-readback.json)；未來T新增workflow另核。07:30 repo空queue不代起跑時VM facts。
3. **一次push＋一次Draft PR**：Root具名授權後才建／push `review/p3-desktop-final-20261027`，base直default，R2原head保。此branch不match原required push `[main,migration/podcast-standalone-20261007]`，亦不matchnative `p3/desktop-*`／`review/desktop-*`；hosted原件manual-only。唯一Draft PR opened依paths觸發**required4＋native H2**。不dispatch／rerun／重開／補synchronize偷補；不存在的run不是PASS。封版前再核所有T workflows，不能以branch pattern推定全repo零run。
4. **同T收據**：分列H2 sourcehead／freshD／PR merge commit M／實際checkout SHA／T，不要求API head_sha全相同。五jobs各收run/attempt1/job/runner/labels／全steps/annotations/full logzip／完整自然footer與G1 witness；新增CI proof consumer解還原全部case/index/streams/raw archive。原native三Node群僅supplemental，不代新K/P0/Raw或required4。fresh cleanup沿原owner入口核PID0／ControlGroup空／credentialsRemoved／scratchEmpty／ephemeralrunner移除，缺項UNKNOWN不補跑。
5. **Ready／promotion另門**：source／同T CI／原native install-release-restore等原門齊，Root再裁ready及合法promotion。普通FF／PR head guard不等精確base CAS；未封具體D/head原子條件與branch policy不得promotion。default push原required4另收，native原branchfilter不matchdefault；不為維持2job自行改workflow。13個ancestor PR承諾逐項承接，7個nonancestor不自動收／關，所有舊PR原件保全。

**目前可交Pi的是fresh facts＋default融合source packet；final integration Source GO尚待以上接受refs、P0 API版本、Raw durable／B／codec／mailbox名字、portableP1與CI proof receiver封定。** 作者額度由Root逐票封，舊UNKNOWN／RED／用量不歸零；本件0suite，不自行accept前次64PASS。

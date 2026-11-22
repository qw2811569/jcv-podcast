# Desktop 最終整合、CI、runtime 與 Skill 交付計畫

唯讀設計，0Cloud／模型／測試／runtime／環境執行；未改產品、工單或外部checkout。只讀Git84物件與具名原件。產品由具名Cloud作者交受審delta，Root只機械核SHA／採exact delta／跑既定驗收；本檔不是新票已派或任何source已接受。

## 必須先對齊的同一版

accepted基線Git84=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。A原RED只作後續Bootstrap starting input；Bootstrap、B consumer、C transport/provider及native-CI corrective各依實際Root／Pi原件接受，不能借別票READY。最終H2必含同版的writer/phases→原consumer→transport及其tests、closure、docs／Skill pins；當時仍未接受的source不能混入。

**保原三部分：**（A／Bootstrap）單owner、phase0研究→phase1寫稿與cap；（B）同grant／lineage接原inbox、delivery、production-tick；（C）完整原bytes搬運及immutable mapping。若C改用官方Codex Apps的0LLM機械RPC，仍保B，不以「Drive能讀寫」代consumer完成。0LLM transport只表示不再買製稿模型，不能冒同帳號Desktop／排程已接通。

三原件仍是 `broadcast-script.md`、`title-and-description.md`、`candidate-review.md`；研究回包屬phase0，不冒writing raw3、不消耗其r0/r1。provider工具變更只屬C的具名adapter/測試／配置，不能新建writer authority或改B的接受契約。C最終測試檔名／CLI需以其接受版填實，不能猜出另一支工具或拿rclone缺失永擋官方可用入口。

## Git84 真缺口

靜態解析package：`test:ci`明列82個Node檔、`test:podcast-runtime`62、`test:friday-cards`47、`test:bug45`17，各清單內均unique；不是四者合計unique。下列6檔在四條scripts均**未明列**，不能靠偶然import視為完成覆蓋：

- 新 `lib/podcast-native-writer.test.mjs`、`lib/podcast-native-phases.test.mjs`、`lib/podcast-author-policy.test.mjs`、`native-author-consumer.test.mjs`。
- Git84已有但未明列的 `lib/podcast-web-session.test.mjs`、`lib/podcast-source-freeze.test.mjs`。

上述皆以 `podcast/tools/` 為前綴。`run-podcast-author-job.test.mjs`只在原runtime selector，沒在test:ci。新Python transport／CI supervisor selftests也不會被既有 `podcast/tests/test_*.py` discovery自動帶到。

Git84 manifest有511entries；只讀其全部Git blobs 38,314,730B，0missing，已有9筆SHA不合Git84：`build-cowork-brief.mjs`、`check-card-source-alignment.mjs`、`check-cowork-brief.mjs`、`lib/closure-witness.mjs`、`lib/market-closure.mjs`、`lib/podcast-author-context.mjs`、`post-close-trigger.sh`、`prepare-cowork-materials.mjs`、`run-podcast-author-job.mjs`（皆podcast/tools前綴）。另外web-session／source-freeze及新writer／phases／transport未列。只採產品或只補兩個新檔都不足以封runtime。

## 最少施工owner與產品路徑

| Owner | 最少路徑／責任 | 相依與界線 |
|---|---|---|
| 最終CI/closure Cloud owner | `package.json`；`podcast/tools/test-isolated-runtime.mjs`及其`.test.mjs`；`deploy/vm-runtime-manifest.json`；必要時既有`podcast/tools/lib/friday-runtime-import-closure.test.mjs`增獨立native入口closure case | 等A/Bootstrap、B、C與CI helper接受且其作者停寫後，對封定source施工；不代上游修功能 |
| 同owner有條件路徑 | `podcast/tools/lib/friday-runtime-resources.mjs` | 只有新import真由原Friday entry可達才補inventory；不能把無關native executable硬塞Friday清單，既有test會拒「unrelated executable inventory」 |
| Domain/Skill Cloud owner，可與前者互斥並行 | `podcast/cowork-workflow.md`；`podcast/EPISODE-PLAYBOOK.md`最少入口覆蓋段；`podcast/skills/desktop-writer/SKILL.md`、`references/delivery-contract.md`、`references/source-manifest.json` | 根據同一accepted API／phase/consumer/provider契約；不改程式、CI、registry、已錄原件或現用正式writer。README若僅需指向canonical才另具名，避免重複規則 |
| Root | exact diff／SHA採用、最終H2/tree／PR、原四required、CI raw／checkout／cleanup、artifact與真入口驗收 | 不手補Cloud產品，不合不同版綠燈；來源改動後舊CI不再代證 |

每張新票的命令上限與封版由Root具名，原票cap/UNKNOWN/RED保原；此計畫不挪用舊額度。原workflow／M1 body／required jobs不必修改，下述選擇器方案可沿既有入口接入全部新tests。

## package／workspace：每個新test真的進原required job

1. `test:podcast-runtime`保原62檔及原順序，明列上述6個新/漏列Node檔；其他被改的handoff/author/inbox/delivery/tick原tests保留。維持 `node --test <逐檔>`語法；`test-isolated-runtime.mjs:109–123`只接受此語法，不能在這條script加shell chain／glob／CLI flags。
2. 按**接受版實碼**判6檔各自是否需workspace；需者明列進原 `WITH_WORKSPACE_TESTS`，新分組assertions要驗每檔恰跑一次、所有case不skip。沿既有 `verifyLauncherFixture`、`podcast/tools/fixtures/launcher-snapshot/source-pins.json`與7件byte-exact launcher snapshot，保1398B／SHA `b73d666d9350be7b6e7945a1410b3b63a8db457a6ae35fd2ad7f613e5da34056`原錨，不造空workspace／stub／全套env掩蓋缺件、不改external launcher。原fakeHOME CLI seam及assertions保留。
3. `test:ci`原82檔全保；只有確認不需workspace的新pure Node檔才可在其Node清單追加。其餘6檔由既有fast的 **`npm run test:podcast-runtime:isolated`** 真跑，因此仍在原required job中；「每個新test必進一個原required step」不表示把需workspace者塞入無workspace的直接Node命令。交逐檔coverage表：檔案→實際selector／required job/step→workspace mode／footer，不能只報總數。
4. 不改原fast workflow命令，將兩個完整Python命令明確接到package `test:ci`既有Node命令**成功之後**：`&& python3 -I -B podcast/tools/podcast-native-transport.test.py && python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`。原82Node都成功才繼續；任一Python非零必令npm非零，不加always-green wrapper、skip或重跑。若接受的官方Apps C adapter新增另一個真test檔，Root在工單先具名替換/追加其**完整接受版**命令，不能保不存在檔或自行縮測。
5. `test:friday-cards`、`test:bug45`原清單、命令、concurrency與完整assertions不減。Skill既有完整test本來已在Friday required step。新CI helper的runtime selftests須是corrective接受版：不能再依作者14a workspace差分或丟receipt正文。

若package其他consumer對test:ci亦有受審語法限制，Cloud owner先以實碼列明再選保持原workflow/M1的最小可審方案；不自行動原protected body。以上是待實作的整合設計，沒有宣稱這些命令現在已執行。

## runtime manifest／closure 原工具與封版

`run-temporary-vm-lane.mjs:34–56`的 `verifyRuntime`只驗列入manifest的來源與配置pin，**不證清單完整**；CLI沒有repin選項，不能杜撰`--repin`。Cloud owner沿既有511清單核最終接受版每筆SHA，保無關原件，修9stale並補真可達的新runtime／schema／Python機械入口；配置策略保原production host config pin，不把本機`.podcast-local.json`、credentials或runtime state打進Git。

以原 `lib/friday-runtime-import-closure.test.mjs`現有ESM/require/literal import與native Node resolver檢查保全Friday、ops、schema/fonts；另增**獨立native author/phase/consumer入口**的closure case，追shell/spawn與明列Python transport／schema，不能僅看ESM就漏機械子程式。新case沿現有test檔進Friday required，無需發明stub wrapper；若原Friday入口因此真新增可達code，才同步其fixed resources枚舉。錯列、漏列或SHA不對仍RED，不削弱原assertions。

最終封版須同一H2/tree包含所有source、selectors、manifest、docs/Skill pins；交manifest逐條對證／實際closure清單及SOURCE delta。Root只採作者exact manifest與source，不能先跑CI後再改pins。

已有精確可用的驗證命令（本次未執行）：

```bash
node --test --test-concurrency=1 podcast/tools/lib/friday-runtime-import-closure.test.mjs podcast/tools/run-temporary-vm-lane.test.mjs
node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only author
```

第二條只能在相符的目標writer/config／受控驗收環境由owner用；開發機的成功或失敗不能代正式機。部署清單中每個合法enabled lane沿原entry逐一verify-only，不以本文硬寫十條/十一條代配置讀回；此計畫不啟timer或安裝服務。

## Domain／Skill最小同步

Git84 `cowork-workflow.md`開頭仍是本機CLI paid主筆、Cowork只讀；Skill0.4.2與delivery-contract仍把交換區寫成proposed、Desktop未來相容、寫稿前先取已有完整session packet。這些要對齊已接受兩階段入口，才能避免新集無research-pack時又回waiting循環。

canonical workflow只補一處現行入口／施工驗收分界：真phase0→同owner/provider研究→原checker/guard採用→phase1→原raw3/lineage→B consumer，已錄／future限制、正常手動入口與失敗下一步。Playbook原兩句口令仍指它，不抄整段。Skill router與delivery-contract說明phase0沒有研究成品仍是合法開始、phase1才交writing三原件；完整metadata/hash/gate仍由程式，不讓Claude手填或自授grant。C若改官方Apps，說明實際被驗證的connector／帳號／交換區範圍，不要求重做原三步或Drive16，不把0LLM搬檔稱Desktop已接通。

Skill source-manifest在最終canonical bytes後重pin authored/canonical/provenance，維持episode由程式提供、不固定集號日期；版號升下一受審版。builder是真逐byte／CRC回讀，原flags：

```bash
python3 podcast/tools/build-desktop-writer-skill.test.py
python3 podcast/tools/build-desktop-writer-skill.py --source-root <FINAL_SOURCE_ROOT> --output <NEW_REVIEW_DIR>/desktop-writer.zip --receipt <NEW_REVIEW_DIR>/desktop-writer-receipt.json
```

輸出root先由owner具名建立，不能覆舊ZIP、放exchange outbox或動canonical。成功狀態是`BUILT_NOT_INSTALLED`；安裝／原生讀回與真新集完成另驗，不能因改了SKILL文字就宣稱切換現行writer。

## 原四required：同一最終tree完整保留

| Workflow／job | 原必要入口（其餘原steps全保） |
|---|---|
| `podcast-ci.yml / fast` | `npm run -s test:ci`；`npm run test:podcast-runtime:isolated`；`npm run test:browser`；原phone/exporter、Python unittest、CI admission guards及完整checkout witness |
| `podcast-ci.yml / friday-cards` | `python3 podcast/tools/build-desktop-writer-skill.test.py`；`npm run -s test:friday-cards`；原budget與checkout witness |
| `podcast-ci.yml / bug45` | `npm run -s test:bug45`；原budget與checkout witness |
| `friday-operator-ci.yml / friday-operator` | `python3 -I -B scripts/friday-operator/run-checks.py`與原全部Native trust/capture/transaction/adapter/systemd/ci/owned-lease/observer/backup/ff/git/marker/restore/typed-restore命令；原umask、native身份/50min／checkout witness |

上表不取代原兩workflow完整command inventory、不只跑四行npm或focused suite。新native supplemental只提早找問題，不能代四job；hosted billing負件與單次native trial額度保原。

Root先查同H2自動PR runs。只有缺run且原授權適用時才用原workflow dispatch，不能又開重複整套：

```bash
gh workflow run podcast-ci.yml --repo qw2811569/jcv-podcast --ref <FROZEN_REF>
gh workflow run friday-operator-ci.yml --repo qw2811569/jcv-podcast --ref <FROZEN_REF>
```

每job保source head／實際merge checkout tree、run/attempt/job/runner、完整raw footer、G1 source witness consumer與guest cleanup。不同H／merge tree／attempt的綠燈不拼接；後改source或manifest須重新取得適用結果。

## Stacked R2 Draft PR：最少GitHub收尾

已有 `r2-pr-draft.md` 與 `ci-readback/r2-pr-comparison.json` 真Git對證：Git84對PR32 source `f121923d` merge-base就是f121，對default61be的merge-base卻0fc991e5。故R2基於同系source時合法base為 **`p3/system-completion-20261023`**，stacked R2→PR32→PR29→default；不能直接對default混前層八千多檔差分。

本次未live查GitHub，不能用早先「尚無R2 PR」當現在狀態。Root先讀現有R2 Draft PR及base/head；已有就更新，不重複建。最小需：推已接受exact source/evidence refs、正確base、重寫最終行為與限制的title/body、列source/tree及未完gates、保真review原件、同版四required links／logs／結果；不偽造人類GitHub review。PR保持Draft直到適用門完成，依原授權再ready/merge；分支保護/rulesets既有403限制如實寫明，不能說平台已強制。

新整合若改source branch ancestry或上層已merge，重新算merge-base／衝突／適用CI後才改base；Root不藉改base略過原拒收。GitHub綠與Skill ZIP仍不代週三真新集在Claude Desktop的phase0→phase1→三原件→原consumer／可錄／Notion等原件。Wed Desktop與Friday全鏈分帳，舊Friday/K2/native/formal未過照實保留，不覆成整案完成。

Graph coverage備註：`jcv-podcast-temp-review` generation2026-10-07；本次9paths check多為not_tracked／tools excluded，均以Git84 exact object／具名source fallback，未重index、未把graph缺席當產品不存在。

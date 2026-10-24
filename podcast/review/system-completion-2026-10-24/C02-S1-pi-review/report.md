# C02 S1 真 source 接受覆核

## Verdict／採納範圍

**SOURCE_FRESH_PRIMITIVE_ACCEPTED_NARROW。** Candidate seal `3333a607522f625708b7eaf38a8f5399feda29cb` 的 S1 source 符合本票契約：private reader provenance、顯式 expectedRef、消費前 full-ref fresh read、原二參數 adapter 無 stale-brand bypass，deep freeze 與歷史 API 保留。

**Task quality：QUALIFIED_WITH_METADATA_AND_COVERAGE_FINDINGS，不是無瑕疵交付。** 作者錯列 optional 不存在檔的 argv 不採信為 exact invocation；五原件測試的交錯模式不算十組全驗。本輪以已核 Controller Node24 原件與獨立有界 driver 補足接受依據，沒有修改作者報告／assertion／source。這兩點是證據／回歸完整性瑕疵，本輪未發現仍可穿透的 S1 source 反例。

**不接受** S2 durable binding/all-consumer carrier、writer-lock last fence、跨程序 nextMutationStopped、financial forward authority、C14 同版 CI/pins、官方來源採用或正式部署。`C02_done:false / native:false / formal:false`。原 R1 REJECT、I1 窄接受與前設計 final 均保留；前次 process transport closeout 不當作第二次 review／設計失敗。

## 1. 固定 subject 與 provenance

- Candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-review-20261024`。
- CONTROL：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-20261024/podcast/review/system-completion-2026-10-24/C02-S1/`。
- OUTPUT：本報告所在 `C02-S1-pi-review/`；本輪所有新增檔案／raw／scratch 只在此，scratch 已清除。
- seal：`3333a607522f625708b7eaf38a8f5399feda29cb`；seed：`7201e60993a57175508bfe77f4089238e97bde1e`；accepted base：`622f12fde5efd17ece9382f143ab07502617f9fb`。
- native task：`task_e_6adc0bb2696c8323b6fbf2bf34a1f8bd`。完整 diff **82028B**，SHA256 `59d90928e7d60e98be57d0c3dcb1939471614879132264da4e24dfb3df0dcec8`；未複製大 patch，原件保持 CONTROL 位置，另存小型 `source-only.diff` 便於核對。
- 獨立核 **30/30 old blobs 對 seed、new blobs 對 candidate**（3 source/tests＋27 author evidence），不只信 controller JSON。四個 allowlist 身分為3檔存在＋optional `market-closure.test.mjs` 不存在，與 `source-subject.json` 一致。
- 共享環境 check rev86 PASS；physical candidate/head 已核。父／本輪 Graph project 均為 `jcv-podcast-temp-review`、generation 2026-10-07；本輪7 paths tools excluded，故直接讀 source/rg/patch，不 reindex、不以 coverage 缺席判缺陷。

| Candidate path（均在 `podcast/tools/lib/`） | bytes | SHA256 |
|---|---:|---|
| `closure-witness.mjs` | 13541 | `9f4972b7597125865ee191416c2ce1fce1db42d14fff4804f5408c35ea11bf01` |
| `market-closure.mjs` | 2509 | `42a2cbf48e365a53856bf2aedc87d22f4df24d9f80f84e29ab97c3839c91b363` |
| `closure-witness.test.mjs` | 20895 | `4b955b15bd50a6317dc9f9e61e3955aca7aaabdaa7bb4529a3c03f5c632b8141` |
| `market-closure.test.mjs` | 不存在 | 不補造、未當作實存測試 |

## 2. Spec compliance／source 判讀

1. **Private provenance：PASS。** WeakSet 改 WeakMap，僅 `readClosureBundle` 成功後以真 result identity 保存 frozen `{physicalRoot,bundlePath,expectedGeneration}`。公開 snapshot 仍只有原 claims/G；caller 自填 root/G、clone/spread、prototype child／Proxy 都不取得 brand。`isVerifiedClosureBundle` 仍僅辨身份，不偽稱磁碟 freshness。
2. **Explicit fresh consumption：PASS。** `consumeVerifiedClosure` 缺 expectedRef 具名 REQUIRED；`exactExpectedRef` 限 root/bundlePath/expectedGeneration 三個 JSON 欄位與型別／hex。physical root、path、G 對私有 provenance 比對後，每次呼叫 `readClosureBundle`，只由新 snapshot 形成 closure。合法同bytes/G rootB、合法別名bundle path 本身各能讀，但不能拿其 ref 消費 rootA／原path 的 snapshot。
3. **舊 opt-in：PASS。** `confirmedDualMarketClosure(date,snapshot)` 改呼 `refreshVerifiedClosureBundle(snapshot)`，從私有 provenance fresh 重讀，再驗 date；錯誤不吞、不退回 static 表。沒有只加新 API、卻保留原 brand 快路。
4. **Source trust/deep freeze：PASS。** physicalRoot→contained/regularFile→annual/descriptor/manifest→append→freeze 整段與 seed 相同；read 的既有 byte/canonical/source validation 也未放寬。未改 ancestor guards、raw/text exact 信任、create-only、previousG、append lock/no-op。新 source diff 僅 provenance 與兩 API bridge；原 test bodies 未被改鬆，僅 import 加新 API、append 五個新 tests。
5. **歷史語意：PASS。** 四筆 static closure、ordinary null、`requiredClosureRecheck`／既有常數逐值相同。兩個 opt-in API 都回 `last_complete_session:null`，不順手填10/22；後者仍須 pack/checker。fresh snapshot 不是 lease，不持 production writer lock、不聲稱返回後磁碟不再變。
6. **Scope：PASS。** optional 第四檔可不建，五個具名 S1 tests 放既有 suite 合法；測試位置不是產品缺陷。checkpoint/legacy mainline resolver／金融政策／author/C06/C08、package/lock 受保護 pin 保留；未採納全 consumer 或另一份 authority。

## 3. 原 counter 與 RED→GREEN：按實值，不按整份 driver exit

已讀 candidate 真 `red-fence-driver.mjs`、author report、所有 `raw/` 原件及 producer JSON/stdout/stderr，逐 hash 核 counted runs：

| 原件 | 實值／proof layer |
|---|---|
| `raw/red-fence-prechange.*` | relocated import `ERR_MODULE_NOT_FOUND`，exit1，**setup failure，不計產品 RED** |
| `raw/red-fence-product.*` | Node22.22.2，真 CLI append/read，G=`32b7877777467783e2b5007a83ba3a418ff086b01b19a41ce481bc7a52990e95`；raw drift 後 fresh reader=`SOURCE_RAW_HASH_OR_SIZE_MISMATCH`，舊 adapter 仍回有 source_generation 的 closure，FENCE01=COUNTEREXAMPLE |
| `raw/green-fence-product.*` | 同一 driver bytes，G=`080fecc191ecceeb334a2a47aad6b6ca1880092111f20427c7755911f484e134`；reader／原 adapter 均拒 `SOURCE_RAW_HASH_OR_SIZE_MISMATCH`，adapter return=null，FENCE01=PASS_EXPECTED_BLOCK |
| `producer.json/stdout/stderr` | 對應 GREEN 的 CLI child exit0、append_only、same G；writes_under 為作者 own scratch，非正式 producer/native 官方 readback |

RED 與 GREEN 的 G 不同是 manifest 內 scratch path 不同，不是兩次共用固定 G 的承諾；各次 G 都與該次 producer/read/adapter 一致。driver source SHA `8591f92ef46d4ca76b5ef0e3f3a3a4129ad6fa293b53fd00412573463e6e215f`，與 readonly 原 counter driver 相同。

GREEN **仍 exit1**：PIN01 normalizer 接受10/23交易觀察、annual pin但G=null；PIN02 selection10/16→entry10/19、exit10/23。兩者是刻意保留 S2 counterexamples，不是本票 FENCE01 仍紅，也不是完整 audience/issuance gate 已通。本輪不重跑它們、不改 annual／legacy resolver讓總 driver 假綠。原 readonly Node24 counter 原件保持；Cloud 此處是 Node22，不混標版本。

## 4. Controller Node24 唯一 regression／作者 quality

`CONTROL/controller-focused.json` 的 argv 確為真 Node24.13.1＋同 byte installed dependency mapping＋**兩個實存入口**：

```
podcast/tools/lib/closure-witness.test.mjs
podcast/tools/prepare-research-mainline-calendar.test.mjs
```

gzip 解壓 stdout **5360B**，SHA `95261cb905d5ba758ef08249724ee753a2eec90b36b917d0fa57aea33134630f`；stderr **0B**，空 SHA；counts **24 tests / 24 pass / 0 fail/cancelled/skipped/todo**，exit0，wall **1.8245515823364258s**，TAP duration 1719.15068ms。20 top-level tests含4 nested subtests，不能把20誤報為24組獨立E2E。raw 中包括真 calendar CLI 雙程序 append競爭及既有refresh/consumed-pin負例；source/tests/package/lock before/after一致。**本輪未重跑這個完整 suite。**

作者 Node22 focused-final raw 5/5、regression-final raw24/24可讀且hash相符；但 report.json 的兩份 argv 都列了最終不存在的 `market-closure.test.mjs`。現有原件不足以證明「列出的 exact argv 確曾如此成功執行」，也不能猜當時存在、替作者改 argv、造第四檔或合併稱Node24。**這是metadata可靠性瑕疵；接受依據不依賴該exact invocation宣稱**，而是 Controller 真 argv/raw 與下節直接 candidate source 獨立觀測。

另有兩項 coverage 精確限制：

- 作者名為「every source drift and missing」的 test 實際只跑5個交錯模式：annual drift、TWSEraw missing、TWSEtext drift、TPExraw missing、TPExtext drift；不能說5×2=10全部已驗。本輪補滿十組，但沒有回寫作者 unit test。
- 作者 wrong-day/missing-market/descriptor-disconnect 修改 generation bytes 後仍用舊G，主要只能證 digest fence，不能單靠它宣稱已到 semantic validator。本輪另重算 own malformed bytes 的G進真 reader驗具名 semantic error。

此 quality 判斷不抹去作者真有效 RED、GREEN、retained prototype failure，也不把 Controller 原先 optional-file enumeration error當產品 failure。

## 5. 獨立有界 Node24 driver（真正 return/error＋原件前後）

精確 argv/env/cwd/exit 見 `independent-execution.json`；使用指定 Node24.13.1，`--import CONTROL/dependencies.mjs` 與 local NODE_OPTIONS。已按 CONTROL/dependency-before.stdout 逐項核installed path/entry/package/lock SHA，未install/stub。直接 absolute import **Candidate** 兩個真 source，未複製source樹、不造CLI wrapper、不呼叫作者 test fixture函式。own fixture直接decode既有 audit雙市場 raw/text及原annual bytes，annual SHA `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117`。

**65 cases／65 PASS／0 FAIL／0 SETUP_ERROR；exit0，0.9646235429681838s。** 不是以exit0代正例：每案保實際returned/error、original frozen snapshot值不變、attack前／attack後／consumer後file/inode/SHA inventory。全部65案在觀測消費後無額外filesystem變動；正例append no-op另核所有source/generation inode與SHA相同。刻意修改只發生在own scratch，無產品寫入。

| Group／具名 ID（完整65筆見 report.json及raw） | 案數／真結果 |
|---|---|
| `POS-append-read-both-APIs-noop` | 1；真append→read→舊／新API皆回同G=`ed073236a8e61115095567f7626893a3552ea702b3c3cfcbbcb2d98fefa98b03`、last_complete_session=null；refresh物件!==原snapshot、brand/frozen真；再append READY/identical_noop、全inode/hash不變 |
| `REF-{annual.json,twse.pdf,twse.txt,tpex.json,tpex.txt}-{drift,missing}` | **10**；各原件same-size byte drift與刪除分開驗；兩API對annual=ANNUAL_HASH_OR_SIZE_MISMATCH、raw=SOURCE_RAW_HASH_OR_SIZE_MISMATCH、text=SOURCE_TEXT_HASH_OR_SIZE_MISMATCH，missing=ENOENT；brand仍true不代表fresh |
| `PROVENANCE-*`、`REFSHAPE-*` | 16；rootB同bytes/G及alternate path先證各自真reader/newAPI合法，再以A snapshot+其ref消費具名MISMATCH；錯G、缺root/path/G、extra、undefined/null/array/string/empty、型別／hex錯、traversal全部拒INVALID/MISMATCH/REQUIRED |
| `BRAND-{spread,clone,json-clone,thin,self-hash-ref,prototype-child,proxy}` | 7；brand=false，兩API均CLOSURE_SOURCE_BUNDLE_INVALID；自述root/path/G不授權 |
| `MEMORY-*` | 1；snapshot/annual/sources/兩descriptor全frozen，8次Reflect全部false，strict assignment真TypeError，實值不變，兩API仍合法；TypeError不當作產品穿透 |
| `DATE-wrong-affected-date` | 1；兩API均CLOSURE_SOURCE_BUNDLE_INVALID，不借static其他日期 |
| `SYMLINK-*` | 9；5個來源leaf、generation leaf、sources ancestor、bundle ancestor、root在read後換symlink，兩API均PATH_ANCESTOR_SYMLINK或ROOT_NOT_PHYSICAL_DIRECTORY |
| `DISK-*` | 4；generation bytes drift、generation刪除、sources全刪、root全刪，兩API均BUNDLE_GENERATION_MISMATCH或ENOENT |
| `SEMANTIC-*`（重新hash malformed JSON） | 14；wrong bundle/day/market/halfday、duplicate market、descriptor/raw/text斷鏈、annual self-hash、claimed generation、path escape、invalid previousG、錯url，真reader拒MANIFEST_CONTRACT_INVALID／BOTH_MARKETS_REQUIRED／SOURCE_*／ANNUAL_REFERENCE_REQUIRED等；舊bound兩API另拒原G不符 |
| `SEMANTIC-noncanonical-generation` | 1；合法claims但非canonical bytes、以其真raw SHA進reader，仍BUNDLE_GENERATION_MISMATCH |
| `LEGACY-static-null-requiredRecheck` | 1；四日static、ordinary null、required recheck全文逐值一致 |

獨立proof layer是 **filesystem source primitive／真append helper→reader→兩API**，不是本輪獨立 CLI。CLI層依作者原 GREEN producer raw、Controller Node24既有真 CLI test 原件；沒有把兩層串接猜成「本輪CLI→新API已另跑一次」。同理無模型呼叫／production writer race操作，故不簽nextMutationStopped。

完整新stdout **318318B** lossless gzip為10318B：`independent-probe.stdout.gz`，解壓raw SHA256 `38d5d0a9e2cb81b0d15159bc4edd4519962123e4bc15eb4732e069cb2d150130`；stderr空。讀法：`gzip -dc independent-probe.stdout.gz`。大stream只保存一份壓縮原件，不複製舊大log。

## 6. 保全／root 下一步

`before.json`、`after-preservation.json` 保存本輪 **129個精確path身分**（candidate/author/reference/controller/輸入與必要規則），以及installed dependency獨立前後身分。allowlist3個存在檔＋optional不存在、protected8 pins、30native rows、CONTROL封件、prompt/source-subject均無改動；source HEAD保持seal、candidate clean。這是具名bounded inventory，不冒整個workspace或其他worker狀態已全盤審計。`evidence-manifest.json` 列實讀／實寫SHA/bytes、gzip/raw雙層身分，自身recursive SHA不塞入自己。

root可採納**這個固定seal的S1 primitive**，連同quality例外與獨立補證留存，不改作者原件。若root要求回歸test本身也永久涵蓋10組／修正作者metadata，另以受控範圍處理並重新固定subject，不能在本次只讀覆核偷補。本輪不再派工或修source。

S2仍要完整normal producer→market/intake/scanner/reveal/mainline→brief/context/freeze同版B/G、既有writer lock內最後fresh fence、跨process下一mutation停止、合法financial forward profile正例；C14另做同版CI/pins；真官方雙市場raw/adoption/native另驗。**C04 `109fe` 已被root REJECT，不採用**；S2等未來root真正採用的C04 R3＋currentC06/C08 fresh base，不重審或觸碰另一thread。

本次沒有子代理／其他模型／Cloud、網路、CI、VM/GCP/provider/付費API/Notion/install/stub、產品source/test/fixture/policy/annual/author原件改動，沒有operator層操作真locks/state/Permit等。僅真append primitive在own scratch自管理其臨時source lock，scratch最後全清。若本MCP程序不退出，由controller保native final／精確identity再交root cleanup；不因此另開一審或自己kill任何程序。

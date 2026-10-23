# C03 raw transport｜唯一 R1 執行工單

**本文件準備完成，未派送／未 apply／未測試。** Controller 派送時將 `__ROOT_ACTUAL_FULL40HEX__` 替換成已推送新 base 的實際完整40hex；不要修改 tracked 工單/preparation 再 commit 以追自己的 commit。新 base source pins 由 root 提供，未提供就具名 `WAITING_EXACT_NEW_BASE`。

你立即執行這次唯一同點 R1，不另寫泛計畫或開第二輪。你不是唯一工作者，不 revert／覆寫他人；最多四個 code 檔及指定新證據，不開第三 integration。

## 真原件與歷史狀態

- 原實作 task：`task_e_6adb0570f87483238fee1602b73ec78f`，**Pi REJECT**。原 self-report 的 ACCEPT／43 suites 不是獨立 Pi acceptance。
- 原 Pi tool envelope 真 thread：`3ccec60f-e62c-4073-ac9b-380da162b48f`，已核在 `cloud/C03-raw-transport-pi-native.json`。review 本身 `threadId:null` 如實保留，不改原報告、不拿 task ID 代 thread。
- 唯讀 `cloud/C03-raw-transport-pi-review.md/json`、原 review/G1/G2/fixture 收據、initial recovery 與原 six evidence。原 R1/R2/R3 的限定與未測 gap 全保留，不能重寫原 RED 或用新綠燈覆蓋。
- 原 full seed：`cloud/C03-raw-transport-initial-diff-terminal.stdout`，**56027 bytes**，SHA `d7c16a3dd94a5a17f1ebff2f9ebdb4aa0dae24ac1b91e15d93895df8bd92aa02`；10 chunks＝4 code＋6 evidence。**禁止直接 apply 它**，因新 base 已含那六份原 evidence。
- 只能用 `cloud/C03-raw-transport-R1-seed-code.patch`，**40081 bytes**，SHA `73a810b767495b744a4c559db8a17b8ede0fd47d350a2cc36d8c497037ad959c`。它逐 chunk 保留原四個 code chunks 的 exact bytes／原順序，不含任何 evidence chunk。

所有路徑以 `podcast/review/system-completion-2026-10-23/` 為上述 cloud 前綴；seed/preparation 的全 repo 相對路徑可直接用於下面流程。

## 啟工順序：新 base→before pins→code seed一次→after pins→R1

先讀 `cloud/C03-raw-transport-R1-preparation.json`；其 `four_code_recovery_pins`、`six_old_evidence`、`original_full_inventory` 是逐 byte 清單，不是已核遠端新 base 的宣稱。**按順序執行，任何 mismatch 停止，不強套／不自行換 base：**

1. 核 HEAD＝controller 提供的 `__ROOT_ACTUAL_FULL40HEX__`，完整40hex，不用短 SHA、舊 `2cf743...` 或原 rejected task 當新 base。
2. 核 full seed bytes/SHA／10 chunks、code seed bytes/SHA／4 chunks，code seed 每 chunk 與 full seed 對應原 bytes 相同。
3. 核 **新 base 的 Git blobs及目前 worktree** 四 code 檔均為下表 recovery before pins。已有 after pins、dirty衝突或 foreign bytes 就停，不能再次 apply、reset 或拿別人檔案覆回 before。
4. 核 full seed 六 evidence chunks 對應原 added bytes；核新 base Git blobs及 worktree 的六檔都已存在、regular、bytes/SHA 完全等於 preparation 的 `expected_*`。六檔為原 `C03-raw-transport/{report.md,result.json,test.argv,test.exit,test.stderr,test.stdout}`（stderr 正常為0 bytes）。保持全部原 bytes；本準備已核本機 main/integration 六檔相同，尚未替你核新 base。
5. 只對 code seed 做一次 check／一次 apply；不得 full10 seed、`--3way`、`--reject`、套 evidence 或自動修 context。
6. apply 後**尚未修改任何R1 source前**，四檔逐一核 recovery after pins，保存 preseed/postseed receipt。符合後才修下述三 RED。

未來 worker 在正確新 checkout 執行（本次準備沒執行）：

```sh
git apply --check podcast/review/system-completion-2026-10-23/cloud/C03-raw-transport-R1-seed-code.patch
git apply podcast/review/system-completion-2026-10-23/cloud/C03-raw-transport-R1-seed-code.patch
```

| code（全在 podcast/tools） | before SHA256 | seed after SHA256 |
|---|---|---|
| `lib/research-news-sources.mjs` | `7d459f989af4628be1c1f62ad9934583ad8476bf79a6b60909e2e93ee5a2b913` | `b67c7e3493491c5b94ab7e25e145629ec2122d262bdfe87b75905e3e8f5c9d00` |
| `lib/research-news-sources.test.mjs` | `1558dcd767c37f054ba76593c6bad34ca63be063693b5943fe0766e21a53fa38` | `6c7a3159395e59fbf68077c5613e4a5414df5af53b945c91a864a7854d674521` |
| `collect-research-news.mjs` | `275db2806ec69d9407d19f270599e4b70de7b22c57aaa5d026d4216c691d7a1b` | `10412abcdab2f048ccc5db8d307635fa5e8db1b43cf616863887262960cfb2d8` |
| `collect-research-news.test.mjs` | `a267e91f7336afcba38f8d51df9ec2e1504fb7381e0a9ed4688179f8cac88cfd` | `9d61d03c42eb187aba206d99686138d9b87f30e2cda56ca2eddbd2532409db49` |

## Exact ownership與上限

只改上表兩 production＋兩既有 tests。P1/P2 checkout、snapshot原 bytes、credentials、其他 source／policy／schema vendor／builder／author／CI／package/workflow/runtime/formal 全唯讀。不為這票另造 producer/provider/研究平台。

新報告／有限 probe 原件只放 `podcast/review/system-completion-2026-10-23/cloud/C03-raw-transport-R1/`，總計 **≤1MiB**。原 six evidence、Pi review／raw diff／原 self-report 與舊 N1/R1 收據不可修改。新報告另記 before-seed／after-seed／after-R1 pins，保留當版 CLI/argv/stdout/stderr/exit 與正負原件。

## 唯一修正範圍

### R1｜新 governed typed binding 不可由 optional descriptor 欄位決定

producer/source/manifest 契約要有**獨立於 descriptor optional `transport_ref` 的新 governed 來源型別約束**；consumer 必須據此要求完整 transport chain。新來源只刪 ref、另存 descriptor、機械性更新 descriptor content-address與 source/row refs，但保持 identity/date/rows/governed origin不變，validator及offline pin reader都必拒，不能默降 legacy。

保留合法舊 descriptor-only pin。不可把所有 legacy 一律拒絕，亦不能只在 descriptor 自述有ref時才驗。維持原 immutable outer pins／consumed brief hashes：本 RED 不宣稱突破它們，也不要求用自述 JSON 發明 crypto、外部來源認證或簽章平台。不得靠改 provenance 名稱而 reader 未強制來假修。

### R2｜cache intact 必須涵蓋 supplemental chain與 frozen保護

真 collector 成功後，manifest／descriptor pins完全不動，只在 body尾加一byte；同參數回讀不能再是 `cacheHit=true, complete=true`。cache success前要跑新增 supplemental descriptor/body chain的真驗證。

**chain drift不是普通 TTL cache miss。** 已 consumed/frozen 時先failclosed，禁止為「修cache」改原件／manifest、重新RSS/FinMind抓取或消耗request budget。未凍結也不得自動覆修已漂移證據；如實required gap／拒絕。原同byte cache正例仍能NOOP，合法legacy仍合法，不弱化source checker、不重開O2/N1矩陣。

### R3｜所有 clone side path 同為2MiB／8秒有界

原 G1故障：真正 original Response/native json及真P1 query成功；只令 clone無reader的 `arrayBuffer()` 永不settle，8500ms後仍pending。修正必讓此支線有界settle成P3 raw-evidence gap，不能卡住；stream及fallback都維持2MiB／8秒界線、handle所有promise／clone cancellation、不abort original、不await tee cancellation死鎖、無額外fetch。

若無可界定reader，允許failclosed成raw capture不可用；不能把無界`arrayBuffer` materialize後才驗長度冒充有界，也不能刪故障注入測試、把它mock成有reader假過。P1原HTTP/payload/schema/abort/network錯誤永遠優先於capture side error，原cooldown/silentDrop不變。此例明確標為clone-only邊界故障注入，不說成native Response的一般行為。

## 不變契約

- default pin-only／requestBudget0、原研究v1/RSS/O2及舊N1/R1語意／正負原件不動。
- 週三、週五、registry任一當日airdate與缺／錯registry，仍在FinMind import/query/capture前拒。今天2026-10-23週五：**live FinMind、upstream/network、模型均0**；RSS fixture fetch另計，不冒稱wire exchange。
- 原query options／headers／signal／timeout／quota／cooldown／error優先不變。同一次governed query只有原base fetch，不HEAD/refetch、不退款買重試；logical attempts與base-fetch分開。
- 成功exact Response body bytes→descriptor→full SHA/bytes readback→manifest-last；immutable samebytes NOOP、drift拒覆寫、partial可留orphan但不能complete；legacy合法、新typed不能降格。不是TLS/compressed wire/native身分證明。

## 一次驗證：兩個probe組上限、owned suites一次

必讀 root封存 `cloud/C03-governor-readonly-source/manifest.json`，按SHA/bytes核六份`.source`，在全新`/tmp`原路徑重建副本。governor／dataset registry／error／abort core原 bytes不可改，不import真外部P1 checkout／env bootstrap。可沿原Node24 child `registerHooks`，只代換非業務邊界：silentDrop I/O sink記sanitized spy；unused datetime export `storageDateDaysAgo` throwing，全部news query明給window。**不得mock query/governor/registry/core classifier成成功。** 無法安全隔離則具名缺依賴，不碰P1或假綠。

- **G1 transport同點**：真query＋native original Response，原R3 no-reader/pending fault必跑；有界stream／fallback及overlimit、原governorerror與cachedblock正向不退步；記attempt/fetch/cooldown/error/unhandled／wall elapsed，clone故障界線明示。真BOM/whitespace/Unicode body仍exact，不由rows stringify。
- **G2 collector→offline真consumer同點**：真collector產物先正向成功；原R1刪ref／另存重綁descriptor的反例必拒，legacy descriptor正例保留；原R2只改body、manifest/pins不動必拒完整cache；另以已consumed brief pin的同樣drift核零RSS/FinMind追加、零覆寫及無預算增加；同byte正常cache可重用。offline pin reader／validator真的執行，不能stub核心通過。
- 原Pi G2 symlink setup曾在collector前被Nodepermission擋住，保留「未驗」界線，不能算新通過或source failure；僅報這次真執行到的cases。不為湊綠開第三probe或放寬外部存取。負例容許harness正常exit0，但source必實際拒絕，不能把exit0當source ACCEPT。

完成修正後，兩個owned suites **一次**；probe最多兩組（可在相同suite內組織，不將疊層case數相加冒unique coverage）。不重跑原全封版／全CI/npm install／外repo tests：

```sh
node --test --test-concurrency=1 podcast/tools/lib/research-news-sources.test.mjs podcast/tools/collect-research-news.test.mjs
```

不得以原selfreported43 tests或schema pass抵本次真consumer證據。不新增行情／來源研究、web／native／VM操作或模型呼叫。

## 回收／Pi／Done／回退

交付**對新完整base的full diff**：seed四code實作＋本次R1修正＋新R1 evidence；不是對rejected post-seed bytes只交增量。原六evidence的Gitblob及worktree bytes不變。controller回收真CLI完成status、full diff原件／hash、argv/exit全文、四code pins與6原件前後、query/fetch/network/model計數，再以獨立Pi核exactcandidate與原三RED；工具真thread與原report null各自留存。

**這一票就是唯一同點fix。** 若仍RED、dependency或probe gap，就保存原件／具名剩餘缺口交root，沒有第二fix／第三integration，也不改斷言或宣稱總工程完成。

Done只可能是「這三RED範圍的窄工程候選＋真CLI/consumer/Pi證據」。source expansion、live/native、formal、web、EP66 recording-ready全不可代簽。原RED與未驗項不因新通過而抹除。

Rollback：不promote拒收source；只按controller指示撤本票owned R1／seed code，不whole-file restore舊base或覆他人。保留原six/Pi/raw/selfreport與新raw/pin/錯誤收據、immutable證據及counter，不刪locks/state、不改quota/cooldown。不通過則保留pin-only與原capability阻擋。

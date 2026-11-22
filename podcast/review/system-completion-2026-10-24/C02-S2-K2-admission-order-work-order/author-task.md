# K2 admission-order helper-only：full-inline author task

這是首次定位的新guard次序缺陷，不是U1/U2/F重修。controller準備本prompt不等於已SUBMIT；**Root以本完整UTF8 prompt提交真Cloud task後，即在該task一次實作／一次proof並交件，不因下方歷史「待SUBMIT」標頭再問批准。** 不自開其他task／agent／Claude／Pi；原Pi唯一窄審由Root回收後處理。一次實作＋一次獨立窄審，失敗保原即止，不自動第二修，不重置U1/U2/F/C08或整合budget。

## 固定execution input與ownership

- Cloud固定remote seed：`8f2a63807e4db6923177219adc2076829678c5a0`，Git tree `cfb2cde34f5723a4d5f82d6c2b06693206bbcbe3`；原repo `qw2811569/jcv-podcast`。本prompt全文透過實際argv UTF8注入，**不需要先commit新prompt，也不要求remote找下面兩份controller文件**。
- 唯一production write：`podcast/tools/lib/calendar-source-binding.mjs`，seed起點34204B／4d644e…。其他source/tests/fixture/官方inputs/policy及V/S17source都readonly。你不是唯一作者，勿revert他人或改別票。controller K2WT HEAD同8f2、index `d586fca55c054db61c0e23c8b819dc100d4788e4`及87個nativeblob是Root明授未接受overlay，不是要清掉的foreign dirty。
- controller本機strategy的physical SHA是`2cec61d85ba8b460bf15009aebefce0ff7586df6c1d641d9c9831c5e14b6bbfd`，remote seed仍是下表`2f91d01e…`；**Cloud編譯輸入只用8f2 Gitblob，不搬本機V候選或冒其已編譯／接受。**
- 只新增本票具名review-only evidence：`podcast/review/system-completion-2026-10-24/C02-S2-K2-admission-order-source/` 下proof.mjs與真原件；這支script不是production API/module/test suite。0新export/schema/flag/profile/framework，0fixture／testfile修改，0loader/pkg/install/network／外部模型／VM／CI／Notion／通知。

## 17個直接source／factory input的seed pins

實作前核本Cloud seed與以下原件；不拿controller physical bytes替代。helper合法修改後另封新executed helper SHA；這些seed pins不是宣稱修改後helper仍有舊hash。保其餘readonly前後exact，source-before/source-after/executed是完成靜態修改後的真正執行版。

| Root-relative path | bytes | SHA256 | Git blob |
|---|---:|---|---|
| `podcast/tools/lib/calendar-source-binding.mjs` | 34204 | `4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f` | `efc06c5319f3801504dc9dac3f2c911b509af1be` |
| `podcast/tools/testlib/calendar-source-binding-fixture.mjs` | 6268 | `797f1cec507d7f33182ab678a3cab9ea9d514a6e4e0be56b9a65e00126cce335` | `678a014cff3364b987d13ff90334c51a044dd4df` |
| `podcast/tools/lib/research-mainline-strategy.mjs` | 84746 | `2f91d01ea58dbdb77db9765c15570ba8c7b42dde5c8ddea4e1082611a169e2c6` | `8afb06afa0358a1fb0c242c585b271dce11a299a` |
| `podcast/tools/lib/research-mainline-lineage.mjs` | 6550 | `e7b2f72259b3f90ae501f689b712665ebdb33120bd689277731fd9e7c9817637` | `bf271a6d5843ec8427892cc0618f7508db09d6e8` |
| `podcast/ep58/下週族群風向/twse-holiday-schedule.json` | 3774 | `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117` | `b0dfb83161104ad5869cc4e494d4abd5b4200a09` |
| `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-authority-url-native.body` | 113085 | `07cdb8663b36ad6a89f4568fd653f6bdb8c2699af60781187c1d8e77279cbd5f` | `31755b09dfed55e7474e317d90762f960a4b9a4f` |
| `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/twse-existing-native-extraction-reused.txt` | 363 | `7aa1cf01b845b86910d4e391e50578bf5871250261263ea97f037951d2f453f7` | `24957a1448c5eef8eed4e6e08b04aa95e372f9ed` |
| `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-url-native.body` | 703 | `5f4f06dbe27a1bf5c4cf8731dda35ad29e15a1338e8cf3e23cef15f53d0bc220` | `58b7d99fd24dd37ce7649348505a7819452f5c4f` |
| `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/tpex-existing-authority-text.html` | 470 | `9132ff20a8aa5690bd748931976f2612af83ee70ad91dc912e255fed16971aa1` | `0ac591a3fb2736499bea671332bf21ec7e4d3d6b` |
| `podcast/review/system-completion-2026-10-24/C02-official-readback-20261024/root-direct-official-source-readback.json` | 1903 | `89f6fc2b3ed66b7d772dcb7f039f893d6aa491cb873ec3a8f540c96860a7f119` | `246347847710f5cad165ffababc713ae207823a4` |
| `podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json` | 183535 | `ba24b401d0591669040e485e3c986014c23f9796ed424315264678d26d0a159e` | `df5a2901f00af62511e5345611a66b07e44a42cf` |
| `podcast/review/system-completion-2026-10-24/C02-S2-forward-profile-clarification/clarification.md` | 12174 | `c3fcc131d2e70ebf5d754e657e0a56e4d68931559ae11fb16795bbc3ff5211bf` | `556f1a405f5d8ae754f0843f7ec6cf270cdbe8f9` |
| `podcast/data/strategy-evaluation/research-mainline-shadow-policy-v1.json` | 1285 | `43f188b3947675874fe4c286285675228f42fa2b7d345efe8eebd2e0530b5307` | `73ee9f55cbd5631c1a0db607f60370c5c7cfd769` |
| `podcast/data/strategy-evaluation/research-mainline-shadow-policy-v2.json` | 2091 | `d19777d657edf76452ca4d3b86215a7951ad2d5b826743d245b61d6315cfa171` | `e9502e5a3e96d0aee3f4fa80f7925523dec9c230` |
| `podcast/data/strategy-evaluation/research-mainline-shadow-policy-v3.json` | 2156 | `17d2f226b121c23360c6b818adecb4ba28f778eb118d407f9d4256f37264db84` | `bf63944f48bd20df72fc5738780ad47b594de0ab` |
| `podcast/data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json` | 1404 | `d5e4054f31723d0c8c2f78f03a6535b8f1e2343b3143fed72b4f1605cc95e3d1` | `197e81484daa17d6b4fa294ceb836de7ab6efdab` |
| `podcast/data/strategy-evaluation/research-mainline-shadow-v3-amendment-authority-2026-09-26.json` | 1336 | `dcbc7c5460c25a2e77485a6deae3170e369c4b8f9aaa0ee73b8d2ad502aeadb1` | `6139fb54a0cf9007ad27228fcf1bede3deb362bd` |

## 唯一實作與proof指令

只抽取／復用純五input admission byte斷言，在fresh既有aux-link驗證後、descriptor循環前核完整ref及既有ADMITTED_INPUTS bytes/SHA；原年度parser位置與後續raw→text／receipt／audit／policy／lock／brand／typedcode/cause保原，不提前整個validateSources、不以早讀當lease。下方work-order是完整義務。

全部helper＋proof先靜態完成並封執行版，之後**只一次**：
`$ACTUAL_NODE_BIN podcast/review/system-completion-2026-10-24/C02-S2-K2-admission-order-source/proof.mjs <actual physical repo root>`

同process正常前置＋完整合法DAG的原raw-content/text反例，使用原factory及真API、default Date實際bound，只有Node builtins與下表真repo imports，無loader或第三方pkg。normal與mutated兩組五input原bytes、七artefacts、request／receipt／audit、full refs及canonical before/after必在cleanup前存；FAIL先存actual／partial再傳播。不得再跑syntax／probe／focused5／U2壞case。run後helper或proof不得再改或重跑，executed bytes＝完整native交付。精確stage本票source及實際evidence，不add-A／整review。

## Controller依據全文 A

下列為controller提供的原文（5931B，SHA256 `adf27d41e5120ff35fea30c641aed828954a781267797a4305414eef370a6384`），remote無需再找該路徑。其完整scope／normal/DAG／交付／停止線適用本票。

<controller-work-order>
# K2 新發現的 admission 次序缺陷：helper-only 初票

狀態：Root已定最窄scope，待actual same8f2 seed／prompt與SUBMIT_RELEASE；此文不是已派Cloud。Root依原「繼續作業直到完成」授權處理這個首次定位的獨立正確性缺陷，不重開U1/U2/F修輪、C08/I1/I2或S2整合額度。本票只有一次實作＋一次獨立窄審，失敗保原即止，不自動第二修。

## 直接依據與邊界

原05a對U2初票的獨立審（../C02-S2-K2-UF-independent-review/U2-report.md）指出：原AUX-raw-text要求改owned TPEx raw.data.content、保text、合法同步所有links，expected SOURCE_ADMISSION_INVALID不變。初票只到RECEIPT，不是產品動態RED；但即使完整DAG合法，helper fresh先descriptor→sourceDescriptor raw-text，再到admittedbytes，指定first guard靜態不可達。本票首次修這個次序，並非重做先前typed IO三hunks。

唯一產品檔 `podcast/tools/lib/calendar-source-binding.mjs`，起點34204B／SHA4d644e0a9ec97543267ea33dc577bb8250f170a05282b2ef585a6b2bd7707a5f。其他prod/tests／fixture／method／P/Q／ADMITTED_INPUTS資料／registry／全部歷史原件只讀。V/S四作者各管17其他source，本票不碰它們；不加公開export／schema／flag／profile／framework，不用test-only wrapper強制綠。

## 只改這一件事

抽取或復用純五input admission byte斷言，在fresh既有aux-link驗證後、descriptor循環前，對五完整ref重新讀實際raw bytes並核既有ADMITTED_INPUTS bytes/SHA。保原年度parser所在位置、policy/effective選取、scope/market census、後續raw→text與receipt/audit關係、原lock/brand/typedcode/cause、所有public API及產物bytes規則。

不要把整個validateSources提前，也不在admission斷言內新增JSON／年度parser或寫入。共用predicate可供原validateSources loop復用；不把早讀結果當後續lease或刪掉最後full-ref驗證。錯誤仍原SOURCE_ADMISSION_INVALID，不改census/expected，不以EXTRACTION代替。原V底層四body immutable，不造成K2→V→K2遞迴。

## 唯一真proof：合法完整DAG的原AUX-raw-text投影

作者只在具名前綴 `podcast/review/system-completion-2026-10-24/C02-S2-K2-admission-order-source/` 寫一支review-only proof.mjs及真evidence；不是新的production/test module或factory平台。先靜態完成helper＋proof，封完整執行版，之後只一次direct Node：
```text
$ACTUAL_NODE_BIN podcast/review/system-completion-2026-10-24/C02-S2-K2-admission-order-source/proof.mjs <actual physical repo root>
```
原fixture6268B／797f1cec和其13原input、K2真正API與現有strategy/lineage直接import；全node:*，不需要Ajv／loader／install／stub／monkeypatch。當次真Node/version/argv/cwd/PIDs/UTC/ns/stdout/stderr/exit原樣交。不要另跑syntax／probe／focused5或U2舊壞case。

同一process內兩段真斷言：
1. 用原factory產isolated LOCAL_SYNTHETIC bank，真prepare({...args,write:false})核IMPORT_REQUIRED零寫，真prepare({...args,write:true})及read成功（沒有check:false參數）。source-only／ep68 fixture不是當日金融單或真人新集，無需也不得補owner交易。clock用真default Date並記actual bound，不能用--now或改全域Date。
2. 改該owned TPEx raw JSON的data.content而保原text bytes。先保存正常refs，再完整同步：request.inputs.tpex_raw；retrieval tpex metadata.bytes/sha；audit tpex originals body_bytes/body_sha；request retrieval/extraction refs；normal-import inputs/retrieval_ref/extraction_ref；adoption inputs/import_ref；兩D對應raw_ref及其retrieval.ref/extraction.ref/import_ref/adoption_ref；G→B.view_ref→intent.requestSHA/binding_ref與PIN.binding_ref/view_generation。保wrapper形狀、原fields/URL/id/market/time/profile/policy/registry；不要添B.retrieval_ref或把D.retrieval/extraction扁平換成triple。

每條非目標link用當次實際bytes/triple完整assert，兩市場meta／五input census保；僅原raw-content/text關係與admittedraw失配是原mutation。記住fixture reseal不自修import/receipt/audit；可以用原put/ref與精確DAG tail，不能第二seal引擎。所有setup錯單列fail，不當guard。

合法重簽完成後、API前，真取全bank file集合/bytes/SHA/inode（missing態如實）；用真read with完整B triple，捕actual CalendarSourceBindingError name/code/critical/cause，必SOURCE_ADMISSION_INVALID/criticaltrue。after在API後cleanup前真取、canonical零delta。cleanup前直接保存normal與mutated兩組五input原bytes（尤其改過的TPEx raw）、完整request/七產物及receipt/audit原件與full refs，保text unchanged／raw changed斷言；失敗也先保存actual/partial再傳播，不硬填PASS或由expected生成error。較早producer合法新增與最後read零寫分開。

原47件U1歷史、原U2/F/V/S inputs與readonlysource前後SHA保，source-before/source-after/executed/helper.mjs＝交付版。唯一run完後不得改產品或proof再重跑；缺件或失敗保存即停。

## 交付／Done／回滾

native diff只helper及本前綴：README、proof.mjs、execution.json、proof.stdout/proof.stderr、actual-receipt.json、source-before/source-after、完整executed helper/proof、normal/mutated實件與full refs、delivery-manifest排除自身逐實檔SHA。精確git add自有source/具名小檔，僅check-ignore命中才force自有evidence；不add-A／整review／secret／大媒體。所有實際原件要能從完整native diff取回。

Done只這個guard次序窄fix與同一合法raw反例真阻斷；normal仍成功、readonly及source版本exact，由Root＋原Pi一次窄審。不是全92／U2/F／43rows／S2／CI／native/formal接受。rollback是不採本helper候選，全部負件及別票保留。沒有新WT/完整copy/新Claude/Pi thread/自派Cloud/VM/CI/部署/Notion/外送／金融網路API權。

</controller-work-order>

## Controller依據全文 B

下列為原05a U2獨立審原文（2881B，SHA256 `d53c134d2f3dd1990b08640020d2fa385a46eb8040026894dd50cc20a6d6f8b6`），只作這個新helper缺陷的來源。裡面的U2 unit／37case修正屬原U2 owner，**不因此擴成本票可寫test**；「不授U2改helper」仍保原，本票是Root另行授權的獨立helper-only初票。

<controller-u2-independent-review>
**獨立裁定：REJECT_U2_RED_AND_INCOMPLETE；另有一項靜態helper guard阻點，非本輪實測產品RED。**

### 有限修正map
1. **API-triples**：annual_view是parser正規化投影，不等於raw annual array。改以同次owned原bytes經原parser取得投影比較；G/B、effective_ref須完整相等，逐P/Q核完整triple及內容、BASE兩authority欄null。直接assert `refresh(requiredRange:null).data.range.requested===B.required_calendar_range`，不能以後續explicit leaf range替代。

2. **API-deepfreeze／API-refresh-leaf-data**：實際取得read、refresh、leaf三個handle，各遞迴freeze、nested mutation及原件不變assert；三handle兩兩不同，leaf callback1。不可只在receipt寫三入口。

3. **PQ十個missing/drift**：補sameintent `prepare(write:false)`；各入口獨立採真post-injection／pre-API pins、args、error及callback。**REG-first-inactive**亦須真check與write兩入口、各零寫。

4. **AUX-receipt-census**：刪除非法`B.retrieval_ref`；只改receipt census，再同步request、import.retrieval_ref、兩D.retrieval.ref及後續DAG，才驗RECEIPT_INVALID。**AUX-audit-record**同理同步request/import.extraction_ref及兩D.extraction.ref，再重簽adoption→G→B→PIN/intent。原LINKAGE不是EXTRACTION證據。**PATH-import**也須同步adoption.import_ref；不能靠較早PATH攔截掩蓋其餘DAG不合法。

### AUX-raw-text：test-only不能閉合
本次receipt仍舊，故先RECEIPT_INVALID。若完整更新receipt metadata、audit及所有links，保留「TPEx raw content改、text不改」原mutation，`fresh`先進descriptor/sourceDescriptor，必先撞raw→text的EXTRACTION_INVALID，尚未到後面的admission。**指定SOURCE_ADMISSION靜態不可達，不能改expected迎合。**

供Root另處理的最小helper hunk：抽取／復用純五input admission斷言，在fresh既有aux-link驗證後、descriptor循環前核完整ref及ADMITTED bytes/SHA；保原annual parse位置與後續關係檢查。**不授U2修改helper或自行執行。**

### 37案採證／schema
`capture/emit/delta`須依shared schema交完整37列，FAIL先保存actual再傳播；不可硬寫PASS、零delta成功或補造計時。每入口真before/after及零寫比較；補baseline、mutation、reseal refs、args、cause_chain、identity與callback，不能用空陣列冒完成。

Root可補封版source／TAP行號、既有runtime及真已存值的mapping；四FAIL只有raw錯誤可映射，缺失receipt、before、variant、actual args／時序不能追填。現schema容許空invocations/null raw_location等只支援未完成記錄，不代表PASS合格。

全部靜態修齊且helper阻點由Root另行處置後，才可在具名授權下original selected唯一一次；executed=delivered，保首次原件。不重置修輪、不縮92／43，其他接受仍held。

</controller-u2-independent-review>

## 收件界線

只交helper＋本票review-only前綴完整native diff與真executed原件；保47件U1歷史與原U2/F/V/S inputs／所有readonly。Done僅admission first-guard窄fix、normal不退及指定反例精確阻斷，不冒U2/F/full92/S2/43/C14/CI/native/formal通過。失敗／缺件保存真負件即停，由Root及原Pi一次窄審決定，不自修或重買。


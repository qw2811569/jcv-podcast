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


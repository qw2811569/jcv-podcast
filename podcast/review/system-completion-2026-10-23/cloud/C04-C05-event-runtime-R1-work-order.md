# C04/C05 唯一定點修正：首次Pi七組缺陷

這是原core＋adapter元件保留的**唯一R1**，不需重問原已授權施工模式，不是C06/C08額外票或整合I3。初審REJECT／所有raw與原author敘述保留。一次真Codex Cloud實作後，由原Pi thread `9d27bfef-e818-4cc8-99b6-2c05c1cd6f55`一次同點複驗；仍紅保存，0進一步自動修正。thread由controller原生API envelope讀回；reviewer報告中「API未曝露ID」只是agent自身看不到envelope，不能因此另開thread。

## Exact seed與所有權

controller提供從accepted85fb2707組裝的event-only候選40hex／ref。該候選componentdiff122095B／SHAba13e38c9c1cc192c8b3fc7b1ab9f958c7b72a001f6e2fd8403008790c75d610；沒有rejected C06新helper／imports/options/projection。先讀原core＋adapter工單、`C04-C05-event-runtime-first-pi-review/report.md/json`、drivers及完整raw，再讀本票。exact base不可得就具名STOP，不猜seed。

你不是唯一工作者，不回退他人、不開子代理／模型／reviewer。mutable僅原元件五production：`lib/event-runtime-scope.mjs`、`prepare-cowork-materials.mjs`、`build-cowork-brief.mjs`、`check-cowork-brief.mjs`、`lib/podcast-author-context.mjs`；以及原五tests：`event-runtime-scope.test.mjs`、`prepare-cowork-materials.test.mjs`、`build-cowork-brief.test.mjs`、`check-cowork-brief.test.mjs`、`lib/event-runtime-context.test.mjs`（均在podcast/tools）。僅修七個原點所需hunk，不碰其餘C05/C06／handoff／delivery／C08／C14、package/lock/workflow/pins、canon、交易、已錄原件或任何舊證據。

新增report/raw限 `cloud/C04-C05-event-runtime-R1/`，<=262144B；大stdout可lossless gzip並留原SHA/bytes及解壓方法，不用摘要假全文。禁止network/live source/provider/credentials/ASR/Notion/VM/GCP/npm install/fullCI/shared push/merge/deploy。只own tmp fixtures與既有deps，保original pins／raw／assertion目的。

## 七組必修，按原反例同點驗

1. **B1真intake契約**：沿真正producer的uppercase EP身分與既有只path/SHA的MOPS receipts相容，讀原bytes核SHA後記真bytes；不能修改原canonical intake、補造bytes或只把fixture改成小寫。真`prepareCoworkMaterials`→durable→builder→write/checker→context必須通。preclose/postclose及late-start既有合法形狀分清，錯集／真SHA漂移仍拒。
2. **B2完整來源人口**：不可把target自述source_receipts/roles當選源權威。新綁定由正常materials／既有來源契約獨立確定完整來源集合與親代；消費已綁版本只讀那一版，晚到review不能重選。真project傳`knownEventRefs:[]`不得略過實際親代，再讓真builder fresh簽成零人口；分別整組省略event_register、research_news、editorial_intake＋人口並fresh rehash／真builder重簽均須拒。原只刪row／日期／stance／identity／清receipts五負例仍拒。不要用另一個caller自述hash、filename存在或任意新權威檔洗白；若需窄bound-ref接口，在本票owned consumers完成，不新增平台／global signer、不回寫原manifests/raw。
3. **B3實際行情日**：`marketResult.manifest.as_of_date`是target，不能當last effective market date。沿現有合法雙市場／實際行情來源取值；不可取任意單檔最新row或無據回退target。不能確定時null＋具名gap，不假休市日有價。保留research fetch Taipei day／air date／market day三者。原真離線market producer＋exact expression反例必關；另補正常materials market branch同型consumer正例。若需隔離運輸，只可加如既有financial/news ports的窄market transport port，真正builder／日期解析／投影不得stub。
4. **B4合法review及pending**：沿現有Friday review schema／來源／原句語意驗證，缺十三欄等非法matched row不得清掉unresolved；不要只驗ID。合法延後／待公布保留matched證據及未解理由，不能一律resolved。future/due/overdue/unknown語意與原stance/source保全，不新增AI採用／READY／每會必講。用真正原validator接受的review正例，不用簡化row冒合法全鏈；非法例只作拒絕。
5. **B5I/O與來源邊界**：writer在mkdir/write前驗root及所有ancestor，symlink/dangling/foreign target保全，不可寫到foreign own-tmp。reader拒root/ancestor symlink；nested raw依既有role-specific合法來源範圍／episode身分驗，不能任意`ep99`，也不能錯誤禁止既有受治理data/raw路徑。duplicate source role／identity拒絕，仍允許合法多筆MOPS/PDF按identity去重／驗證；不把全部相同role一刀切。跨集／錯role/path/bytes／ambiguous親代原負例不退化。
6. **B6缺件不是新人工硬門**：親代register真缺或合法空events，durable scope各有明確event來源gap／責任未知說明，不能missing直接卡正常舊供料、empty卻默零。實際壞source／SHA漂移仍拒。不掃更早全季代替親代、不索新owner ID／每週確認表，optional actual／官方新資料缺仍optional。
7. **B7完整來源範圍**：由本次已綁intake／news／documents保留manual required_rechecks/gap_labels、documents selection_context.coverage、RSS all_quarantined及既有品質欄／實際coverage／gaps。保完整MOPS/PDF receipts／未讀狀態、supplemental=null／unknown_event_coverage=false及disclaimer。typedcontext原樣可讀，不拿另一個document_index掩蓋scope遺漏，不強制新增來源或宣稱PDF已讀。

## 驗證與交付

- 保初Pi31cases＋6setup retry＋remaining／market-date raw；新driver僅變絕對source定位、合法fixture setup與真接口傳參，不能刪assert／把應合法者改成expected throw。driver exit0只是收集完成，逐案期望全核，不能冒全pass。
- 先保原反例當版RED；修後正常materials→research builder/write/checker→context→writing同版，合法舊brief晚到scope、已綁漂移、freeze／recording marker before-port calls0、同bytes inode/mtime都要有raw。不要只helper、plan、靜態grep或載入錯誤。
- 本票源碼／測試若有新變更或測試失敗，按必要範圍驗證並保留每次run／原因；**最後新增的test必須實際執行**，不能以「先前一次已跑」為由只syntax check。一次Cloud任務不等於禁止必要unit重驗；不重開Cloud／review／fullCI。
- 初Pi Node24五檔suite是48pass＋builder test-file缺ajv載入失敗，不是event assertion fail，未重跑。controller正核P3既有Ajv8.20.0的最小reuse；不得為測試造Ajv stub／改dependency版本／install。作者Cloud若既有deps可直接用，報真版本／路徑。root之後會在新R1 review WT用同lock的ajv-only mapping完成目標Node24驗證。
- 實際五owned direct tests、真caller／七組原反例／原guards，保存完整argv/Node/streams/exit/counts/source before/after pins，report.md/json分spec／quality／已解／未驗。回真native full diff／commit，禁止自我宣稱root採用／formal／已部署。

rollback：不採本R1則保舊accepted baseline與所有負證；不刪scope原件／鎖／manual稿。若root採用，僅此event元件delta可撤，C06拒收及C08原狀不動。C14 pins／最終CI仍等全部source定案，這張不授權I3或正式操作。

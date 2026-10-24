你是真 Codex Cloud 的唯一 source 作者，完成 C04/C05 event runtime R3 具名修正。本人持續至完成的最新R2授權與root本輪明示允許這次Cloud，不沿舊R1零額度停工。你不是唯一工作者，不回退／覆寫別人，不開子代理／Pi／Claude／其他模型／reviewer。不push/merge/deploy，不跑fullCI、VM/GCP/native、Notion、provider、付費API、外網內容來源，不install或stub依賴。

## Exact startingpoint與所有權

本branch以root已接受C08新commit `622f12fde5efd17ece9382f143ab07502617f9fb` 為base（原remote exact），只extract原真native R2 seal `109fe585be7a80605f8aa537b350d1049d518ad1` 的9個event實變source/tests作**未接受**起點。controller沒寫新產品碼。原native task `task_e_6adbff3f8cac832390271f30424c6110`，完整diff296800B／SHAc5856a307bad4e39f8f3461b02ee5b11517d859c190e4605e6c820f110387628。讀 `seed-provenance.json`、`allowlist.json`，比較current實際source；R2完整diff與source-only起點在reference/唯讀，不能用整檔舊版回覆current C08/C06。

mutable production僅podcast/tools下：`lib/event-runtime-scope.mjs`、`prepare-cowork-materials.mjs`、`build-cowork-brief.mjs`、`check-cowork-brief.mjs`、`lib/podcast-author-context.mjs`。tests僅：`event-runtime-scope.test.mjs`、`prepare-cowork-materials.test.mjs`、`build-cowork-brief.test.mjs`、`check-cowork-brief.test.mjs`、`lib/event-runtime-context.test.mjs`。總10paths，不能擴；新reports/raw/own drivers限 `podcast/review/system-completion-2026-10-24/C04-C05-R3/`，reference、seed-provenance、allowlist、工單、dispatch原件唯讀，不改本票之前的evidence。盡量全部<=3MiB，現reference約508KB。大raw可lossless gzip保原SHA/bytes與解壓方式；每次run獨立名字，不覆寫RED或失敗raw，不把巨大的native-full.diff遞迴塞入自己的diff。

不得動C08 `run-podcast-author-job.mjs`/test、C06 prior-debt producer、methods/IMAP helpers、closure/calendar/C02、SOURCE/native/M1/Permit、schema、package/lock、deploy manifest/workflow/pins。這些與root/C14/C02別票互斥，seed-provenance已有9個protected base pins。model必走目前既有Cloud執行，不用本機作者或直接API替代。

## 先讀原R2真review，再修五RED

`reference/r2-pi/report.md`、summary.json、case-results.json 是原Pi真覆核，54不同logical cases＝49PASS/5 assertion RED（不是單suite摘要）。原R1與R2負證不可改寫。真drivers與原始raw／invocations皆在reference/r2-pi。報告的作者失敗TMPDIR251/253 raw被覆寫而缺失，是歷史不可補造；R2 Node22作者253/253與controller Node24去重439/439也不能抵銷產品RED。

必要修復只限以下五具名RED（四finding），要同版RED→GREEN並保原49PASS：

1. **F1/B2：`B2-late-valid-documents-checker-and-all-context`**。目前只event子scope凍住，`candidateFinancialReceipts(...,true)`依present檔無條件加入docs，原research/writing checker都被合法晚到未綁documents打紅，重建writing會收編research_documents/research_document_source_1，typed document_index變BOUND_SOURCE。真正需求是完整consumer frozen source population：真materials→durable→research build/write/check/context→writing build/write/check/context原本均PASS後，只新增合法非空、PDF SHA/bytes/episode/date/timestamp/retro皆正確的late unbound documents；原research/writing checker必仍PASS，重建writing不得增加該roles，完整typed contexts（含document_index，不只event_runtime_scope）與原bound receipts維持同版。首次正常research綁定若當時合法docs已存在仍須完整納入，不能一律禁docs或只為過此例把它改成空/壞manifest。保 register/news/intake source-role omission＋人口fresh builder重簽拒絕、五種target-only rehash、bound drift、legacy null與late review不重選。需要明確first-bind與bound rebuild/ref接口，沿已有research freeze設計，不造新global signer/任意authority檔、不改canonical manifests。

2. **F2/B3：`B3-true-materials-research-writing-invalid-target-price`**。真offline market transport→collectResearchMarketHistory→buildResearchMarketHistory→materials→research/writing/check/context，官方表格OHLC全 `--` 時真parser產price.close=null，但current resolver只看row.price object而回target。有效行情需沿真producer price row語意（實際可用有限正數收盤等必要欄，不是object/array truthiness），未知須market_as_of=null＋market_as_of_unknown gap。保valid target、missing target、官方雙市場closed target回前日的真正全鏈正例與三日期分離；不以manifest.dates schedule、target asof字串或未證休市回退前日。不能stub真market builder/date解析，窄marketTransport是允許的既有隔離層。

3. 同F2 helper RED：**`B3-empty-invalid-price-resolver`**。`{}`、`[]`、close null/0/負值/字串/NaN等無效物件不得當effective day；同時合法真price正例不能退化。完整鏈與helper負例都要有assert實際GREEN，不拿JSON把NaN轉null的顯示混作沒測NaN。

4. **F3/B4：`B4-two-kind-labels-without-source-identities`**。真Friday合法fixture先由 `checkFridayEvents` PASS；只把current evidence source變成兩個只有kind/as_of的label（official/news，缺URL/title）時，真validator BLOCKED，scope仍accepted resolved。沿真 `check-friday-events.mjs` 的完整來源合法性語意在owned event helper實核（不能改該validator），保prior stance/date/status/evidence source、合法resolved/pending/deferred、原四個單欄invalid；別新增AI內容採用／每會必講／人工READY門。reference/consumer-probes有原精確例與完整issues。若複用既有source-validation函式必須在allowlist內且不動旁支；不是只補kind非空。

5. **F4/B5：`B5-data-raw-prefix-with-staged-md-not-governed-raw`**。`data/raw/staged-script.md`不能僅因prefix就被official_document嚴格helper接受。沿真正原料producer/既有builder的受治理content-addressed role/path/type/receipt identity契約（適合RSS原raw與PDF文件等，實讀source不猜格式），保所有合法MOPS/PDF／RSS raw多筆、跨集/root/ancestor/SHA/bytes/duplicate identity/dangling/foreign target/ambiguous親代guards。原ep*/staged路徑與RSSduplicate已拒絕要保留。此反例是strict helper層；不要冒稱原normal builder曾被穿透，也不能用normal builder另外已擋來忽略helper契約。

## 真驗證與原件

- reference/r2-pi裡 `fixtures.mjs`、`r1-matrix.mjs`、`normal-chain.mjs`、`consumer-probes.mjs` 是唯讀原件。Cloud路徑不同，請複製成自己的run driver，**只改source絕對定位/已知fixture setup依賴/本輪受審API傳參**，不能刪assert／改expected／用setup failure替產品RED。r1-matrix的original fixture-driver絕對路徑請指向reference/first-review-fixture-driver.mjs。B7 final合法setup是normal-chain.mjs目前版本配 `--b7-only`；既有 raw記錄初始setup failures，不重演那些已知壞setup當產品。真C06 consumer-probes會讀本repo既有ep66-recording packet，保值不改。
- 修前對本seed先重播五RED（native來源已是真R2功能，不拿缺export/載入失敗作RED），保存expected/actual/source before pins/actualargv/cwd/node/env/exit/完整streams。修後重播同五RED與原49PASS，逐案列54 logical counts；不能用driver exit0自稱全PASS。若需debug重跑只跑必要failed subset並保每run，不覆寫raw。
- 正常caller必是真materials→研究write/check→writing write/check→typed全部context/frozen binding；F1合法晚到前後兩phase、F2四個market branch、B7真RSS collector offline fetch→materials→research/writing已有強driver，要保。B1 uppercase/SHA-only MOPS/late-start、B6missing/empty named責任、B7 usable_article_count/has_data_quality_gap/all_quarantined/manual/document coverage/PDF未讀/supplemental null/disclaimer保全；原marker/freeze before-port calls0、samebytesinode/mtime保留。
- 必跑owned5檔直接tests，並保current C06/C08和原去重union439原 assertions。可一次去重10檔：event-runtime-scope.test、prepare-cowork-materials.test、build-cowork-brief.test、lib/event-runtime-context.test、check-cowork-brief.test、prepare-prior-debt.test、lib/prior-debt-context.test、run-cowork-handoff.test、lib/friday-fixed-units.test、run-podcast-delivery-job.test（均podcast/tools下）。不改其餘非owned tests，不降原斷言或跳過，新test最後確實執行。這是focused，不跑fullCI。
- Cloud若有Node24用真版本；若只有Node22如實標明，不install／stub，controller回收後會用真Node24.13.1與同lock Ajv8.20.0映射核一次focused。reference/dependencies.mjs是controller絕對本機path，Cloud不一定存在，不假裝照抄即可用。
- 暫存fixtures優先own evidence/tmp，若既有IMAP isolated-root guard真要求OS/tmp，遵真原guard並具名寫caveat、清理own fixture，不改guard、不覆寫失敗run。不做network/API/model/native。

## 交付／拒收／回退

report.md/json須列每個五RED前後與49PASS、完整真normal鏈proof layer、所有真run argv/node/env/streams/exit/counts、所有10source/test before/afterpins與protected9pins、實際changedpaths、spec/quality各自已解/未解/未驗界線。逐byte原始log不可用摘要替換；必要gzip留原SHA/bytes。實際native完整diff由controller CLI取回，你不用遞迴產native diff。只提交own10source/tests與本票新evidence，不commit其他工人變動。

root取native READY/full.diff/逐byte候選與Node24focused後交原Pi thread9d27bfef-e818-4cc8-99b6-2c05c1cd6f55覆核。你不自稱root accepted/formal/部署/整體完成；五RED仍有任一未關就保負證與確切原因，不放寬gate。拒收僅不採本event delta，root622f12 accepted C08/C06與所有歷史原件保留；不刪鎖、source scope、manual稿、已錄/已發布事實、不改原SOURCE/native/M1或重置budget。

# C04/C05 已知事件與實際來源投影：core producer

沿原C03–C05及U33-root-adoption施工，不新增包／平台。前置真Cloud只讀票 `task_e_6adb4594a5388323bc25f78c77b14348` 已回收；其report和3probe是接口證據，**不是runtime已完成**。

本票是一個元件的首次實作，與C06唯一修正平行。交付狀態最多 `CORE_IMPLEMENTED_WAITING_CONSUMER_ADAPTER`；之後等C06版固定，由root派**獨立所有權的兩個consumer adapter hunk**，兩部份合成一版後才做C04/C05第一次Pi獨立覆核及source採用。不把本票缺adapter當假Done，也不藉分工重置修正／整合額度。

## 所有權

一位真Codex Cloud，exactbase／ref由controller提供；無子代理／模型／reviewer。你不是唯一工作者，不回退他人。

僅改四檔：新 `podcast/tools/lib/event-runtime-scope.mjs`、新 `podcast/tools/event-runtime-scope.test.mjs`、`podcast/tools/prepare-cowork-materials.mjs`及其test。builder／author-context／handoff／delivery／C06全部其他檔、C08六檔、C14 workflow/package/pins、canon／政策／交易／已錄稿、原raw／register／review均唯讀。新報告raw只在 `cloud/C04-C05-event-runtime-core/`，<=196608bytes。不得碰external checkout、network、FinMind/live source、ASR、Notion、VM/GCP、fullCI/npm install、shared branch push/merge/deploy。

## root 對前置報告的限縮

- 不採掃全季所有較早Friday或所有課程、逼每個舊事件重講的擴張；先用既有resolver的親代Friday register及**本次已明確綁定**的相關事件來源。沒有row的GTC等未知事件仍靠AI有界研究，不能保證機械發現全球大事。
- 不改event-forward-register/v1 exact schema，不把event-review的「維持／撤回／待公布」當editorial採用。AI採用／不採／待查及原句理由留既有research／review，由內容互審核；本元件只提供提示，不新增機械錄音硬門、ownerID或每週新表單。
- 時態是**原排定日期對資料cutoff的機械提示**；日期已過不能冒稱活動確已舉行／官方結果已讀。日期等於cutoff為due、晚於為future，過去且無合法matched review為overdue_unresolved；不可將unknown／null日期當今天或已結束。
- cutoff分開actual research fetch day（Asia/Taipei）、target air date與market_as_of；休市最後交易日不等於全球研究截至日。單一日期沒有時間精度時不能判當天活動已結束。
- RSS complete僅configured fetch/parse；supplemental支援但未配置要明示，MOPS/PDF/人工原頁各自範圍／gaps不混。不是加來源數量就完成研究改善。

## 確切元件契約

1. 新helper負責純投影＋安全reader／writer，輸出固定 `${episode}/cowork/event-runtime-scope.json`，schema `podcast-event-runtime-scope/v1`。含episode/air_date/research_cutoff/market_as_of、完整source receipts（path/role/SHA/bytes）、events的event_id＋source register identity／原date/checkpoint/stance/source、machine temporal state及未解理由、matched review來源或null、source_scope及固定coverage disclaimer。
2. 從既有episode contract及resolvePriorFriday取得親代；同日ambiguous不猜。合法本集已存在／已綁review能有據投影結果；缺review／optional actual／官方新公告仍明示未解，不強迫每週新資料或採用。傳入額外known-event refs時只認程式已綁sources，不接受任意path／目錄scan或global search。
3. 逐件safe regular source read拒絕symlink／traversal／跨集身分／錯schema／SHA/bytes漂移；raw registers/reviews原樣，空／缺件明列gap，不冒零義務或NOT_APPLICABLE。若reader提供供未來adapter使用，必須重算完整投影驗其語意，不只自述hash；不要重蹈C06刪一筆重hash仍通過的問題。
4. source_scope從**本次真newsResult/documentResult及intake已綁receipts**投影實際RSS coverage、supplemental_request_receipt/null、MOPS roster及官方PDF／raw refs、配置／可讀／unknown gaps。collector支援不當已啟用；只有PDF metadata不稱模型已讀。未知狀態不記零或true。
5. prepareCoworkMaterials沿原流程成功供料後寫durable projection並在return給具名receipt；不是只有stdout／return。既有source-freeze／已錄保護在任何新寫入前仍有效。相同來源／cutoff重跑同bytes不重寫；漂移／未知現存target保全並具名拒絕，不自動修白。原有manifests/raw不後改，不為新增投影重抓來源。
6. helper export供adapter後續直接使用：固定schema/path定位、read/validate完整frozen source投影、typed語意投影；文件列exact函式signature及receipt role=`event_runtime_scope`。adapter將在research brief同版綁定、writing沿用研究同版；晚到source不得偷換。此票不能改builder/context來搶C06所有權，僅在報告給最小接線片段／依賴。

## 必測正負例

原source/current行為先存可核behavior RED，再寫碼；缺新export的載入失敗不當原行為反例。自己的tmp fixtures、真helper／material caller，無網路，周邊collector可沿既有fake ports但被測projection／reader不得stub。

- 過去known row無review保留原句及overdue_unresolved；日期同cutoff due、未來保原stance；合法matched review有來源但不捏editorial採用；未知日期具名unknown。
- 今天休市、market_as_of前一天，研究cutoff仍actual day；T−1不能冒當日活動已結束。
- feed.complete true但supplemental未配仍具名gap、unknown event coverage=false；MOPS與PDF真正source receipt可讀，缺件明列不強制新公告。
- 真materials呼叫後durable JSON／receipt存在且同bytes重跑mtime/inode保全；consumed freeze／已錄marker擋新投影寫入；原collector輸出／canon before=after。
- 刪一event／改日期／stance／source identity／清空receipts後重hash，strict reader拒絕；來源改SHA、symlink、跨集、duplicate event_id＋register identity、unknown target／parent ambiguity拒絕。
- 不讀全季或另建curriculum、不呼叫未知global搜尋；沒有AI決策時不自動標採用、不假READY／formal。

跑兩owned direct tests一次，保原argv／Node／streams／exit/counts與source before/after pins。回report.md/json、實際diff／nativecommit及**consumer adapter仍待**；不得稱整個C04/C05已閉合。root合consumer後才做一次當版獨立反證；如有RED最多按原包一次定點修正，不能自開第二票／擴source。

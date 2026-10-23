# C04/C05 研究包與主筆上下文 adapter

這是既有 core 工單預留的兩個 consumer adapter，加 checker 必要的同版 ref 傳遞接口，不是第二輪 core 修正或整合 I3。core 真 task `task_e_6adb4caefbe4832399df9da373c9c0ff`，full diff63449B／SHA88a5f463bb00ad57989c377e87fad6a33fdb5c387081110f29cd43d8809a5c93，仍未獨立接受。C06 R1 真 task `task_e_6adb4bde8b3c83239f8f6aa1309c9dfa` 正在原Pi同點複驗；controller只將其 exact candidate 與 core 封成可重現 seed，不代接受。

## 所有權與基底

一位真 Codex Cloud，精確40hex/ref由controller提供。你不是唯一工作者，勿回退他人；不得開模型／子代理／reviewer。先讀 core 工單、原 core report 及 helper export；缺 exact seed 不猜。

僅改三 production：`podcast/tools/build-cowork-brief.mjs`、`podcast/tools/lib/podcast-author-context.mjs`、`podcast/tools/check-cowork-brief.mjs`（只限 checker 重算 expected 的 bound receipt/null 接口）。測試僅既有 `build-cowork-brief.test.mjs`、`check-cowork-brief.test.mjs` 及新 `podcast/tools/lib/event-runtime-context.test.mjs`。其餘全部 source/test、C06 prior-debt／handoff／delivery、core helper/materials、C08、C14、package／workflow／pins、交易／canon／已錄稿與歷史原件唯讀。新 raw／report 只在 `cloud/C04-C05-event-runtime-adapter/`，<=196608B。

禁止 network／credential／live sources／FinMind／ASR／Notion／VM/GCP／fullCI／npm install／shared push／merge／deploy。只操作 source 與自己的 tmp fixtures。

## 必須完成的接線

1. 真 `prepareCoworkMaterials` 已 durable 產生 scope／return `eventRuntimeScopeReceipt`。新 research builder 將該固定 output 的**exact同版receipt**以 role `event_runtime_scope` 納入既有 required_inputs；透過 `readEventRuntimeScope` 驗來源與完整語意，不自行 JSON.parse 當完成。正常 handoff 的 materials→builder 既有順序要真可達，不可只新造無caller的 options。CLI跨process以固定 durable output 讀回同一receipt即可，不新增主持人參數。
2. writing 只繼承研究brief實際已綁 receipt，不重選晚到 scope／register／review。checker 重算以 actual brief 的 bound receipt 或**明示null**為準，不因研究後晚到檔案強迫舊brief啟用。新ref optional：合法舊brief／未啟用的writing保留原行為；來源真漂移仍拒絕。不要以 `ep>=N` 新增硬門，不改 C06 explicit prior-debt 啟用語意。
3. typed author context 提供完整原 stance/source、event_id+register identity、date/checkpoint、temporal_state/unresolved_reason、matched review evidence、research_cutoff／air_date／market_as_of、source_scope／gaps／coverage disclaimer。研究與寫稿只讀各自 brief 釘定的同版bytes；不得把機械 resolved/due 當 AI 採用、READY、活動已實際舉行或PDF已讀。
4. 沿既有 research/review 的內容說明提示 AI 對相關已知 due/overdue row 留採用／不採／待查及原句理由，由內容互審判讀；不得造自動 disposition、keyword/date-regex內容 gate、每會必講、全球搜尋或新表單／owner ID。
5. exact ref path／role／SHA／bytes拒絕漂移、duplicate roles與跨集；所有 target reader 保留 root safety。不自行修 core：如遇 core 不符合原 spec，保原反例及具體位置交報告，root合版後由首次Pi覆核判定，最多按原包唯一R1修正。

## 真正的正負驗證

先保存 adapter 接線前的行為 RED：真 materials durable產生scope，但 research brief/context 尚未綁／投影；不能把缺新export的載入錯誤冒行為RED。

- 真 materials→research builder→write/checker→authorContext，包括過期未解、future、due、合法matched review與未知日期；測試可fake既有financial/news/document ports，不能stub本票builder/checker/context/scope reader。
- 寫稿沿研究同版，晚到未綁scope／review不偷換；合法舊brief不因晚到scope而失效。已綁scope或來源真漂移、刪一event後重hash、wrong role/path/cross episode要拒絕。core defect若導致未通過，保存而非改斷言或偷偷改core。
- feed complete=true但 supplemental=null 仍gap；unknown_event_coverage=false，既有MOPS/PDF/source receipts與disclaimer完整出現在context。
- 原 prior-debt 五筆＋CASH仍同版可讀；不改formal人口、原stage/recording/source-freeze/guard或模型預算。零模型呼叫。

只跑 owned direct suites一次，保完整argv/Node/streams/exit及實際counts，source前後pins，report.md/json分清已接／未通／未驗。不是整個C04/C05或系統Done；core+adapters固定後才做本包第一次Pi獨立反證。回傳真 native diff/commit，不派修、不自行加輪。

rollback：只撤這三個 production 的 event-specific hunk／新test，不動 C06 delta；已生成投影留證，不刪原register/review或manual。core可獨立撤 hook，但先去除consumer引用。

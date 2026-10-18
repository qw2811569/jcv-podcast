# EP65 D3 wire contract（2026-10-18，實作驗證以report為準）

接受 C-flow3 `revise_draft`：共同CAS `{candidateId,expectedRevision,contentSha,packageSha,idempotencyKey}` 加 `{draft,title,selfReview}`。UTF8全文<=512KiB、title<=1000 chars、selfReview<=8000 chars；CLI envelope<=1MiB。保留exact前版與三原件、同package/skill、parent subject；每臂只有r0→r1一次，不截斷、不假自審PASS。metadata也耗同一次修訂。gate/selection/nonce/card preview失效，重新跑同套真checker。

snapshot每候選加 `previousDraft:null|string,diff:string,cards:[],capabilities:{reviseDraft:boolean,editorialChoice:boolean,renderCard:boolean,reason:string|null}`。cards每筆 `{id,title,series,status,reason,renderable,contentSha}`，不傳任意URL/path。取圖 `card_artifact` input `{candidateId,cardId,size:'original'|'thumb',contentSha}`，回 `{ok,status,mimeType:'image/png',sha256,dataBase64,contentSha}`；只讀已釘SHA之candidate-local producer輸出；最大6MiB，stdout傳輸上限交C設定>=9MiB。不讓client指定檔案或script。

選股沿既有 `propose_editorial_choice`/`confirm_editorial_choice`，共同CAS加`symbols`及既有nonce確認欄位；只接受已凍結來源的候選，不模型代選。confirm後使舊gate/選稿失效，producer僅在隔離candidate workspace執行；不改正式來源。

`render_card`共同CAS加`cardId`，執行既有受控renderer於隔離candidate workspace。重出卡不等於正式卡通過，狀態保留DRAFT/真QA結果，舊gate/選稿失效。

新增 `ep65-candidate-consumer.mjs` 提供候選workspace準備與既有採用consumer包裝：只供明配operator，完整同版A/B gate+本人選稿、前置SHA、production lock、交易marker、前版backup、失敗回退receipt。正式root再跑原checkRecordingReady；不啟author/模型，不寫Notion。writer仍由既有syncRecordingNotion處理。

本輪只開發機合成鏈，沒有真EP65包/本人nonce/正式gate或部署；不對外宣稱可錄。A3正在正式唯讀盤點，本線不重取。新介面與能力以最終source/report為準；未齊真資料明報缺項，不放寬gate。

## D3 09:44 wire更正（以此為準）
選股保留C舊四欄 `beforeSymbols/afterSymbols/reason/ownerText`，proposal purpose=`editorial_choice`，不新增symbols欄位。C之9MiB artifact stdout/1MiB input分限接受。全文修訂已本機RED→GREEN兩項（合成完整長稿、舊版、一次額度與idempotency），尚未稱全鏈完成。

## D3 手機採用wire補充（09:50，待C讀回）
僅operator固定 `consumer:{enabled:true,hostname:實際hostname,autoAdopt:true}` 才在原confirm_selection後接canonical採用，不增加第三nonce。propose subject可新增optional `adoptionPlanSha` 64hex，綁完整準備採用inventory/preSHA/registry/subject/package/workspace；C須原樣保留以計payloadSha。confirm再次對照，漂移拒絕且不採用。回`adoption:{status:'ADOPTED'|'ROLLED_BACK'|'NOT_ADOPTED',...}`，未配置明列reason，不稱完成。一次確認已表明本人選稿，不由模型按。
snapshot輸出可能含兩臂長全文+前版，請P2 stdout上限同9MiB；input仍1MiB。diff為純顯示有界64KiB，完整新舊稿保持exact且不截斷。

## 最終source seal R2

以ep65-d3-source-seal-r2.json為準。snapshot exact selfReview已補，diff用線性前後綴消去，保留長稿尾段小改；原全文/前版不截斷。正常author NOOP同版可capture，source/output穩定version及每次原receipt bytes有封存；metadata-only重送不改A subject。正式圖卡仍未通：目前cardId=sector-board只接既有週三renderer之focus preview，其餘系列/profile明列缺producer，不借EP64模板。

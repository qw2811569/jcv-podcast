# U33 稿後原因調查：root 獨立讀證

狀態：調查與待整合提案，不是修碼或正式驗收。EP66 的 GTC／U35 manual 正文先於本調查接受並 push `6c350ddb185153c313fa5bfd311a895189ecdf83`；U30 三項來源／結算缺口仍未關閉。本報未讀本次 Claude U33 結論；Pi 完成後已讀其獨立報告，另以以下 producer／consumer 原件核對。來源 pins、manifest 集合檢查另存本目錄，不複製80份原料。

## 已證的斷點

1. **本次供稿是人工救援包，沒有證據證明走過完整正式研究入口。** `packet/source-manifest.json` 自稱 `ep66-manual-cloud-author-input/v1`，列80檔與20個 gaps，`formal_recording_ready:false`。已留存集合沒有當次 research-news、兩階段正式 brief／source-freeze、三份產業課表或 publication-confirmations。這證明本包未帶，不證明正式機器沒有檔案。80個 SHA 相符只證明完整性，無法證明當週事件已找齊。

2. **研究→編輯方向→主筆工單持續沿用舊事件切角。** `research-codex.md` 的八個來源、`research-claude.md` 與 `editorial-direction.md` 把800V既有機房路線、10/15 OCP、下週兩場法說交給主筆；原 `claude/ep66-author-work-order.md` 明確要求沿此方向。舊稿取 Git `92401742b1d5d83d8e74c8238ddb2988935ffa56`，未用現稿倒推。沒有已結束 GTC 的具名採用／不採／待查結果，因此遺漏在 formatter 以前已存在。沒有當時完整查詢、RSS raw／coverage及讀課表收據，不能再斷言是哪個搜尋或篩選步驟漏掉，也不能說作者明知後刪掉。

3. **五檔沒有遺失於原料；未判與未交代未完，被混在一起。** 本包有 EP64 calls／contracts，`prior-debt.md` 分清五檔與 CASH，編輯方向和主筆工單因缺可驗公開母體，要求不要判命中；原 R1 更要求不補念五檔。拒絕補造判決是正確的，但正文交付沒有持續顯示五筆尚待核對的義務，留下 CASH 作為可見回收。正常 author prompt 已明定前週五 calls、前週五實錄及最近實錄的不同用途；沒有本次正式 brief 證據能證成 resolver 誤綁 EP65。

4. **公開版本回讀的來源不是 IG profile，發布標記也不等於卡面。** `public-release-context.py` 從 `ep*/publication-confirmations/*.json` 取已知單篇 URL，profile 成功只核既知帳號，沒有自動列出新單篇或下載整組 carousel。已讀 `mark-published.mjs` 只把版本與 local_seal／url_claimed 寫進 `published-calls.json`；已讀 `verify-publication.mjs` 的 url_verified 是 HTTP 加節目識別字，不是逐張公開卡面與 ledger 的 exact proof。不能把兩者當 consumer 的完整同版卡面證據，也不能在沒有真 caller 之前宣稱兩種契約已自動接通。其他入口是否產生當次完整 confirmation，需留真 producer 證據。本次429、Cloud CONNECT403及空 DOM均只能證讀不到，不能證沒發布。

5. **root把正式統計存證誤套成人工口播前置，造成可避免的延誤。** 五檔原提醒與已核收盤表現早已留存，足以交代「提醒什麼、這週怎樣、差別在哪」，不需要先報幾中幾或簽正式結算。root卻把整段留在內部、等exact公開卡面及正式統計解鎖後才准念，是交付判斷錯誤，不能把責任推給IG或規則。本人最新U36明確說每週發布並反對這種卡關後，root已直接補入五檔人工回顧、核五數字與兩檔lint，`1e13dd2d`已push；正式統計另帳，並未弱化scanner或補造命中率。新原話真源在`ep66-U36-manual-prior-calls-receipt.json`，先前audit的禁止入稿屬已被新指示修正的歷史狀態，不再作當前口播門檻。

## 已存在的保護與限制

`collect-research-news.mjs` 預設確有 CNA／UDN 兩個 RSS，但目前還有受治理的 FinMind TaiwanStockNews 補充來源、MOPS及人工官方研究；補充支援不代表當時主入口已配置。collector 的 `complete` 註解明定是取得／解析範圍，不能當語意全覆蓋。多加 RSS 不是本案已證根因修復。

正常 `build-cowork-brief`、author、staged checker 與 recording/delivery gates 仍有日期、來源、前週五親代、四問及正式狀態驗證。本案留存明確是未過正式 gate 的 manual 候選，不是已證有漏稿被 formal READY 放行。`previous_review_ref` reader 已存在，canonical prior-debt producer 尚未接，不能用 synthetic 正例宣稱完成。U35 R073／Skill0.4.2 改善敘事標準，也不等於上述供料缺口已修。

## 併回原施工的最小提案

| 原包 | 程式主導 | AI／編輯負責 | 驗收差額 |
|---|---|---|---|
| C03 | 真入口保留已配置來源、查詢窗、raw、取得及失敗收據，與 manual packet 使用同一投影 | 補讀相關公司／平台官方新資料，判來源是否支持主張 | 真 caller→collector→brief→authorContext 同源；取得 complete 但漏事件不得變語意 complete |
| C04/C05 | 對照既有產業／事件脈絡的日期與 cutoff，列已知到期或未處理事件 | 決定採用、不採或待查及理由；不要求每個活動硬進正文 | 已結束事件不得仍當未來；未查到與已判不重要分開；未知事件仍需有界研究 |
| C06 | canonical debt producer 接真 caller，逐 call_id 保留前週五義務、公開版本、原判準與待驗，CASH另列 | 核原話、原期間、結果與改判理由；不補造命中 | 五筆不因 CASH0 檔或公開讀不到而消失；圖片／品牌字／空 published_at 不能取代公開母體 |
| C04/C06/C14/C15 | 在原 dispositions／review issues／交付狀態核義務集合與當版 anchors，不新增平行帳本 | 判同業及歷史是否可比、瓶頸／解法／限制及產業／生活後果是否有因果與證據 | 只加公司名或 GTC 字樣不能結案；manual可讀與 U30完整、formal READY 各別呈現 |

正反測須沿原 C14 矩陣、既有 contracts／gates 加差額，先取得各 owner 的最窄 diff 與來源，不以新欄位、關鍵字、第五張自審表或新通知 timer 代修復。維持原 source/freeze 權威、已錄保護、真交易、模型額度及一次R1／I1/I2界線；本調查不開 I3。

待真 Claude 原報告回收後，把實際分歧交回同一 Pi thread `cd0581bd-4490-4245-8ccc-90269ef67fe2` 討論，並取得 Claude 真回應；root不代簽。三方尚未完成對照前，本報不能標成三方定案。

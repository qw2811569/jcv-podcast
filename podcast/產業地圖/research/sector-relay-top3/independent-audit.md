# 獨立數學與母體審查

審查者：Codex `/root/capital_math_audit`。最近複核：2026-09-09(Wed) 12:29 CST（Asia/Taipei）。唯讀載入既有原件；只修改本審的 audit／checker／fixture tests，未抓新資料、未改 production、未執行新策略回測。

## 結論

**上櫃官方大類之 60 日描述性計算與限定母體 consumer：GO。全上市櫃前三、六鏈接棒策略驗證：NO GO。**

發布門檻已由最終 `run.mjs` 落實並獨立重驗：結果只標「上櫃官方大類基準」，`rows`、`groups`、`latest.scopes` 都依 `available_scopes` 白名單裁切；meta 分開發布筆數與評估筆數。仍不能原封發布 `evaluate(loadInput(...))`。

## 所審版本

以下 SHA-256 於檢查前後一致：

|檔案|SHA-256|
|---|---|
|spec.json|a1eea04a256a490bd08396e1c0e09d5b71c13d4f435c8afe8b1db39d907b8063|
|input.mjs（日完整性 gate＋同源轉載標示）|a275ef5abb2f9b10d5511151504901c525c729c0d03849a8f0e416cbc8902f5d|
|input.test.mjs|b036a814d28b37c1bbba1be00e8e72e96715f4cb05e1cf829525eecd7c1065df|
|engine.mjs|c1417e70a4c8f1379c862537551c50e762d3e75ba797d7acda378c408efbcff4|
|data/manifest.json|4bd6bbebded266f60f80d8ab8839b09113bf1f8feb947516d7ac9fe269fae2fd|
|independent-check.mjs（含必備 artifact gate）|bb73fa3de50479d8605b4bc0b7d64ffca3efd5ce7f402bd70e61c24ddfbdac86|
|independent-check.test.mjs|2c4b175f617f35af0035b49d0a3b4f75d4cc481e2a399dbfe81adb194532a4ce|
|run.mjs（最終 consumer）|909c15297f7a57e1e1e66a29a2791f4d52539a8387bfc895ab52b86ee4f24e3c|

## 獨立重算證據

直接 gunzip 官方上櫃月封包，另解析 ROC 日期及數字，僅沿用 raw name → 穩定 ID 的身分對照；排名、動能、持續主線、起訖、回撤、統計及市場情境均另寫算式，未使用 engine 私有計算函式當 oracle。可重跑唯讀程式 `node docs/self-media/podcast/產業地圖/research/sector-relay-top3/independent-check.mjs`，沒有 fetch 或寫檔。

- 1,179 個交易日：2021-11-01(Mon) 至 2026-09-08(Tue)；21 個大類（早期具 61 日歷史者 18 類）。核對 24,759 個日期／產業位置與 input 一致。
- 45 個 checkpoint × 2 策略＝90 筆 60 日列：選擇、動作、起訖、pool、前三、排名、命中、絕對與大盤報酬、最差起點報酬與最高後回撤一致。
- 45 個 checkpoint 的 120 日趨勢、20 日 log-return 樣本波動、前 252 筆波動中位數另算一致。
- 12 組 60 日 summary（2 策略 × 2 期間 × 3 視角）一致；engine 先把每列四捨五入再彙總，與全精度 oracle 最多約 0.000001 個百分點差異，屬顯示精度。

|60 日策略／視角|全期總 n|全期命中／到期|2025 年起總 n|2025 年起命中／到期|
|---|---:|---:|---:|---:|
|榜首動能／全部更新|45|12 / 42＝28.57%|20|6 / 17＝35.29%|
|榜首動能／新主線與換棒|26|7 / 24＝29.17%|12|4 / 10＝40.00%|
|榜首動能／非重疊錨點|15|2 / 14＝14.29%|6|1 / 5＝20.00%|
|延續主線／全部更新|45|9 / 40＝22.50%|20|6 / 15＝40.00%|
|延續主線／新主線與換棒|16|5 / 15＝33.33%|6|2 / 5＝40.00%|
|延續主線／非重疊錨點|15|4 / 13＝30.77%|6|3 / 4＝75.00%|

「75%」只有 4 個到期錨點，不能作穩定成功率或宣傳主標。延續主線全期另有 2 次空手與 3 次未到期；命中率分母僅已到期持有列。

|訊號日|60 日評分窗|獨立重算摘要|
|---|---|---|
|2023-01-03(Tue)|2023-01-04(Wed) → 2023-04-17(Mon)|兩策略選文化創意，+15.792646%，第 10／18；未來前三為資訊服務、通信網路、半導體。賺錢與前三命中不同。|
|2025-02-07(Fri)|2025-02-10(Mon) → 2025-05-09(Fri)|兩策略選通信網路，-22.243863%，第 21／21；未來前三中的第 2、3 名仍為負報酬。|
|2026-05-05(Tue)|2026-05-06(Wed) → 2026-07-31(Fri)|榜首選通信網路，-33.143473%，第 21／21；延續主線為半導體，-15.999370%，第 17／21。|
|2026-08-27(Thu)|2026-08-28(Fri) 起，尚未到期|最新訊號為上升／高波動。榜首為其他；延續主線為居家生活。資料截止 9/8 不等於 9/8 最新決策。|

## 已關閉的 consumer P1：母體發布 gate 不在 evaluator

`input.mjs:92-94` 正確回 `available_scopes=['tpex']`；上市缺 1,090／1,179 日。`engine.mjs:8,106,223,355,422` 固定產三市場 scope，完全不讀 available_scopes；`pooled` 結果在本批資料等於僅上櫃，`twse` 為空手空母體。`engine.mjs:464` 固定標 GO-DESCRIPTIVE-ONLY。最終 consumer 已裁切三層資料並補 meta；本項發布缺口已關閉，直接使用 evaluator 的限制仍保留。

基準值取自 FinMind TaiwanStockTotalReturnIndex；與官方原站只實際核到 89 日，2021-11-01(Mon) 至 2022-03-16(Wed)，差為 0（`input.mjs:90-94`）。這是同源轉載一致性核對，並非獨立經濟觀測。不可寫「全期 1,179 日雙源一致」。

20 日只診斷；60 日才是使用者核定主評分。非重疊錨點仍共享市場制度、產業風險與主線狀態，並非獨立樣本。所有策略目前是回溯描述；2025 年切片不是事前未見測試。期末排名、絕對獲利、交易策略淨值三者不可互稱；60 日窗可跨越後續換棒，沒有成本與連續持倉績效。

## 新 MOPS 月分類＋FinMind 個股路徑：致命偏誤審查

1. **P0／宣稱層：t−2 月份不等於 t 時可得版本。** root 回報 2023-01 頁面出表為 2026-09-07(Mon)，含 2023-07 才新增類別。本審未重抓該頁，不能斷言已證實逐公司回填；但足以阻止 PIT 宣稱。須逐公司核實分類及歷史發布時點，分辨新模板空欄與真重新歸類。若只有今日重製歷史頁，最多稱「回溯修訂分類」，不能用兩個月落後掩飾版本時間。
2. **P0／母體：歷史月營收申報清單未必等於當時全部普通股。** 必須包含後來下市、合併、停止交易者；排除基金、權證等依當時證券種類。不可用今日股票 master、今天仍能抓到還原價、或未來有完整 60 日價格來刪選；需公告日／當時上市櫃名單交叉核母體。
3. **P1／凍結與退市：** 每個決策的成分、產業、上市／櫃別、ID 及權重先凍結；起點與終點使用同集合。缺價、合併換股、退市現金或停牌須保留經濟處置；不能把輸家刪掉後重新等權。若拿 t−2 成分且不處理 t 前下市或轉板，要明列這是滯後母體並訂當時可知的資格規則。
4. **P1／價格與等權：** 「還原收盤」須驗實際現金／股票股利、分割與減資定義，不能只憑 dataset 名稱稱含息總報酬。平均各股 60 日起訖報酬＝起點等權買入持有；每日平均報酬再連乘＝每日再平衡，是另一策略。不可混用。今日還原序列的未來共同乘數若在同股兩端完全抵銷，本身不必然構成前視；須檢驗調整機制、版本一致性及非乘法事件，不能一概定罪或免驗。
5. **P1／目標漂移：** 統一官方大類跨上市櫃聚合可解決雙市場分桶，仍不能代表伺服器、封裝、ABF、矽光子等細鏈。等權也可能由大量小型低流動性股票主導；需預先定義可交易門檻且只用 t 前資訊，再揭露覆蓋率與權重集中度。
6. **P1／結論：** 60 日規則與分類在看結果前定版。當前資料只是回溯基準；產業語意增益需凍結當時主張、同日同母體的純動能對照。重疊 60 日、同一主線反覆入樣與事後挑相似環境都不能膨脹成功次數。相對前三但負報酬必須分開顯示。

本次不要求新增功能。只要 scope gate 與敘事限制落實，可使用上櫃數學結果作內部描述性基準；MOPS PIT 缺口尚未解除前，保持全市場／六鏈 NO GO。

## 補審：資料截止日相似技術環境

最終 `current-context.mjs` SHA `c6d3361f926e114d1e614ef16a7334d2bd3c651924d6543b62f4f5049bb03186`；測試 SHA `147fe4ea0256ec79c13fa65613dd9d8082abd962141979d756e49efdb0a3dabb`；最新已存 JSON SHA `047a276c5a8033f5a1b65107e25d57cf9845d6ea4fec5cd244342d31d32259ff`。最終版 spec 必填，已重讀、重跑；最新 JSON provenance 與 input 日級 gate／同源轉載標示相符，數值結果不變。

結論：**截止日標籤與匹配分子／分母 GO**。上述 oracle 已增加本項；24 個 cell（2 策略 × 2 horizon × 2 期間 × 3 視角）、JSON payload、provenance 與無重啟選股輸出均核對通過。較早版本既有 `current-context.test.mjs` 2／2 綠；最終版本另以完整 oracle 重驗。

獨立從 frozen FinMind TAIEX 含息原件計算，2026-09-08(Tue)：

- 指數 108,777.60，高於截至當日 120 筆均值 96,639.33158333335 → **上升**。
- 20 筆日 log-return 樣本標準差 0.01065476199385543，低於前 252 筆同規格波動中位數 0.015192671201158126（不含當日）→ **低波動**。
- 2026-08-27(Thu) 固定 checkpoint 則為上升／高波動；兩者計算均正確。截止日增加一個技術情境觀察，不等於增加一筆正式主線決策。
- `currentContext` 雖呼叫截止日起的 evaluator，只有取 regime/detail；完整輸出遞迴查無 selected_id、selected_name、action、signal_top3，因此沒有把重啟 sticky 的假初始持倉交付。

|60 日同為上升／低波動|全期總 n|全期命中／到期|2025 年起總 n|2025 年起命中／到期|
|---|---:|---:|---:|---:|
|榜首動能／全部更新|18|4 / 18|6|3 / 6|
|榜首動能／新主線與換棒|13|4 / 13|5|3 / 5|
|榜首動能／非重疊錨點|7|1 / 7|3|1 / 3|
|延續主線／全部更新|18|3 / 18|6|3 / 6|
|延續主線／新主線與換棒|6|1 / 6|1|1 / 1|
|延續主線／非重疊錨點|7|2 / 7|3|2 / 3|

這 12 格的 pending／unresolved／cash 均為 0；不是忽略未到期列，而是符合這次低波動標籤的歷史列都已到期。20 日 cell 另依 20 日 endpoint 獨算，未借用 60 日完整性篩選。只匹配趨勢與波動；供需、庫存、估值與預期差仍未匹配。尤其 2025 年起續抱換棒為 1／1，不能宣稱「相似背景必勝」。

### 歷史紀錄：consumer 三項缺口均已關閉

舊 `run.mjs` SHA `b369f28f308181819db1d324590fc4547efd0380dc0f00d8a8b287d70558e623` 曾有 meta 未裁切、validated 宣稱可漂移、CLI 缺 spec contract 三項。這只是歷史審查紀錄，不是目前 open findings。

最終版 `909c1529…e4f24e3c` 已獨立唯讀重建並核 `official-summary.json`／`official-report.md` 與現有產物完全一致：發布 180 筆只含 tpex，meta 另列 evaluator 原 540 筆。`buildResult` 和 CLI 均接 contract。記憶體改 `user_target_validated=true`、`signal_sessions=20`、`primary_horizon_sessions=20` 三種測試都被擋；report 注入三市場則擋 `REPORT_SCOPE_NOT_IMPLEMENTED`。三項缺口與三市場潛在誤呈現均關閉。

## 最後複核：G2 日級完整性修補

2026-09-09(Wed) 08:01 CST 複核新 input。新增 `seenTpexDays` 的整日缺漏與重複 gate，僅改資料完整性檢查，未改選股、排名、權重或觀察窗。

- oracle 重跑 PASS：24,759 個 input 位置、90 筆主評分、45 個情境、12 組摘要、24 個 current cell 與 JSON provenance 均一致。
- `input.test.mjs` 7／7、`current-context.test.mjs` 2／2 綠。
- 獨立把真實 `tpex-2026-07.json.gz` 的 2026-07-01(Wed) 整列於記憶體刪除／複製，各自擋下 `TPEX_DAY_GAP 2026-07-01`／`TPEX_DUPLICATE_DAY 2026-07-01`。未寫回原件。
- manifest SHA 仍為 `4bd6bbeb…69fae2fd`；原件及上述排名、統計、截止日標籤均不變。context JSON 只有來源版本收據更新。

當時維持 producer／上櫃數學 GO；最終 consumer 已完成上述 Round 6 複核，本審未修改其程式。

## 最後收尾：Claude Round 6 對獨立 checker 的 C6-3／C6-4

2026-09-09(Wed) 12:29 CST。兩項已修：current-context JSON 必須存在並驗 payload／provenance，缺檔在輸出 PASS 前擋 `CURRENT_CONTEXT_ARTIFACT_MISSING`；非重疊錨點採 `Math.ceil(horizon / stride)`。20／60 日結果不變，oracle 持續將當下讀到的 spec 傳給 `currentContext(input, spec)`。

新增專屬 `independent-check.test.mjs`，只在 mkdtemp 目錄注入 artifact／原件路徑，不搬動正式檔案。先證明 **2 紅、4 綠**，修後 **6／6 綠**：缺檔、正常、內容不符、來源 hash 不符、固定窗口、非整倍數窗口。匯入測試 helper 不會觸發正式 oracle。

最終 full oracle 再跑 PASS：全部 90 筆主評分、45 個情境、12 組摘要、24 個 context cell 與必備 artifact 收據均通過，原件 manifest 不變。數學／限定上櫃 consumer／checker 收尾均 GO；全市場六鏈與完整產業背景相似度仍未驗證。

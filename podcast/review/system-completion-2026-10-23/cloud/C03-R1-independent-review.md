# C03-R1 獨立 bounded review

結論：**N1、七個 pre-query 拒絕守門、真 CLI 配置至 producer 為 ACCEPT_NARROW；完整 CLI → prepare → collect → brief → author 鏈仍 RED／UNPROVEN，不簽整包或 formal。** 本 N2 的 builder 拒絕已定位為 fixture 供料 scope 缺少 market-history 橋接，不能把它當成 R1 語意修正回歸，也不能據此推論正常正式輸入必敗。

對象為真 Cloud task `task_e_6adaf47919e48323844db74ad777383c`。root 的 `C03-R1-recovery.json` 已記錄由 `eb548e9305e87612b87a35d99bec6f0faa5903ea` 加 native 全 diff 精確重建；full diff SHA `17f2fc7463aa317a51dc2c0d4dbf9a01d8e5846eef897763714bdfdb10c70592`。本次十檔 before/after SHA、bytes 全與 recovery 相符且保持不變，未 stage／commit／push／revert、未修碼或再派工。

## N1 — 原 raw 不變的事件竄改

沿前次同一 fixture constructor，但關閉作者 test registrations、由我自行建兩個公司 pin／RSS。合法原件真跑 `collectResearchNews → buildCoworkBrief → writeCoworkBrief → authorContext`：兩個事件可讀，兩份 raw 都進 brief，`research-news/v1`、article variants、URL normalization policy 與 event hint policy 保留。

逐案重設原 manifest，只改 event 欄位，兩份 raw bytes／SHA 完全不改：

| 變異 | 真 builder 結果 | author 結果 |
|---|---|---|
| title 改成原件沒有的保證獲利說法 | `SUPPLEMENTAL_ROW_SEMANTIC_DRIFT` | 未到達 |
| publication raw／parsed、event date 改為 2099-12-31 | 同上 | 未到達 |
| stock_id 改為 9999 | 同上 | 未到達 |
| raw_ref 換成另一公司合法、已綁的 pin | 同上 | 未到達 |
| 對照：raw_ref SHA 改壞 | `SUPPLEMENTAL_ROW_MISSING_RAW` | 未到達 |

**N1 窄驗收通過。** 合法 baseline 可交 author；原 R0 四種同 raw 竄改皆被真 consumer 拒絕。不是只跑 helper／作者 suite，也未刪 supplemental 投影來避開 assertion。

## N2 — 真 CLI／config、required 狀態與 query 前拒絕

用真 Node 子程序呼叫 `prepare-cowork-materials.mjs` 的 `--supplemental-news-config`＋`--supplemental-news-config-sha256`。只在實際 I/O 邊界替換無關 financial collector 與兩份 RSS 回應；CLI/parser/prepare/news/helper/builder/author 皆為新源。所有金融原件為明示 synthetic pin-only fixture，沒有聲稱真新聞或 native 上游。

| 案例 | CLI／producer | brief／author |
|---|---|---|
| 三公司合法非空 pins | 真 CLI exit0；原文標題入 manifest，complete:true、upstream:0 | builder 在 context 範圍檢查拒絕，未到 author |
| configured required pins 缺失 | 真 CLI exit0；三個 required PIN_MISSING、complete:false、upstream:0 | 同一 context 拒絕，不能簽完整失敗狀態投影 |
| 合法 empty pins | 真 CLI exit0；complete:true、0 supplemental events | 同一 context 拒絕，不能簽完整空結果鏈 |
| expected SHA 錯 | 真 CLI 非零拒絕，原 fixture raw 不變 | 未進 producer |
| 未知 flag | 真 CLI 非零拒絕，原 fixture raw 不變 | 未進 producer |
| 直接 collector → brief → author 的 missing／empty 對照 | missing 為 complete:false；empty 為 complete:true | 兩個狀態均如實可見 |

這證明新 CLI 入口確實可達，不能再用 R0「只有 JS option」描述 R1；但 CLI producer 成功也不能替代後段 consumer 證明。

以下七個隔離 governed 子例均使用**暫存本機 fake governor**，query spy 均為0，並在 query 前拒絕：

| 子例 | 實際拒絕 |
|---|---|
| registry 缺檔／壞 JSON | RESEARCH_FINMIND_BAD_REGISTRY |
| 壞 clock/fetchedAt | INVALID_FETCHED_AT |
| Wednesday／Friday／registry air_date | RESEARCH_FINMIND_BLOCKED |
| 無 raw-capable transport | SUPPLEMENTAL_RAW_TRANSPORT_UNAVAILABLE |

**七個 pre-query 拒絕窄驗收通過。** 研究日測試使用具名 fixture clock，不是今天向真 FinMind 發查詢。真 external／FinMind requests、被攔截的外連嘗試都是0。governed 目前一律拒絕無法保全原 bytes 的 transport，所以沒有 fresh-query 或 redirect 可執行路徑；本輪不能簽既有正式 research guard／redirect／noRetry 已在一條可用上游 transport 中完成整合。這仍是明列的 live 依賴。

## N2 拒絕的 context 實值與分類

在**同一 N2 pins 案例**另作觀測診斷：只於原拒絕點記錄當下 refs／receipts，原條件及原 fail 完全保留；沒有第三負例、沒有改磁碟 source 或 gate。原未插 log 的真 builder 拒絕已在主 probe 保存。診斷 exit0 僅表示成功觀測相同拒絕，與主 probe 的整鏈 exit1 不混算。

producer `selection_context.source_refs` 共8筆；builder 當下有35筆既有 receipts，及兩個明列例外 path。下表為兩邊逐筆 path／SHA／bytes 的**實際比較**，完整值保存在 JSON `N2_context_diagnostic`／`context_comparison`：

| producer ref | builder 當下對應 role | SHA／bytes |
|---|---|---|
| episode-registry.json | episode_registry | 一致 |
| ep53/editorial-intake.preclose.json | editorial_intake | 一致 |
| data/industry-map-series-state.json | industry_series_state | 一致 |
| data/industry-map-curriculum.json | industry_map_curriculum | 一致 |
| 產業地圖/data/chains/ai-server.json | industry_chain | 一致 |
| 產業地圖/data/valuation.json | industry_valuation | 一致 |
| holdings-disclosure-ledger.json | **沒有** | **未允許；179 bytes，SHA 5ed4130fc1f21f91603bb20e16c6749994832a5c7e0b63906b0b21a66477275e** |
| ep53/editorial-intake.postclose-delta.json | editorial_intake_postclose | 一致 |

原拒絕點真實 `source.path` 正是 `holdings-disclosure-ledger.json`。builder 有另一份 `holdings_source`：`ep53/holdings-source.md`，31 bytes、SHA `e2908086bb165d6bc137f399526cdb6cf68be24daf2cd6aeefac761d77cda6ac`；這不是相同 path 或相同原件。兩個明列特許 path 為：

- `ep53/editorial-intake-sources/research/material-coverage.json`
- `ep53/research-mainline-candidate-universe-2026-09-09.json`

來源邏輯：`prepare-cowork-materials.mjs:178–180` 在週三讀 ledger 並把其 receipt 放進候選 sourceRefs，`:309–312` 傳給 news；`build-cowork-brief.mjs:1071–1081` 要求 source 已在當下 receipts 或上述兩個例外，`:2091–2110` 綁本集 holdings-source，`:2119–2124` 才依次加入財務／market-history／news。

**分類是 fixture scope 不完整造成的 source-scope 不相容，正常 production 是否同樣失敗未證。** 原 builder 小 fixture沒有 sector-taxonomy／market-history，本輪另以 I/O stub代替無關財務抓取，所以當下 receipts沒有 `research_market_history`。既有 `candidateFinancialReceipts(...,'market')` 在 `build-cowork-brief.mjs:989–998` 明確可由有效 `market-history.selection_source_refs` 將 ledger綁入；`prepare-cowork-materials.mjs:292–296` 只在 taxonomy存在時生產這包。這條正常前提沒有在本fixture重現，不能把它寫成「C03-R1實際正常接線一定錯」，也不能刪 ledger ref 或放寬 consumer 來湊綠。

因此 N2 本次只簽 CLI config→producer、direct collector 的 empty/failure投影及七個 query前拒絕；完整 CLI→author 保持 RED／UNPROVEN，由 root 以同版合法完整輸入核因。沒有抹掉 N1與guard已證修正，也沒有擴成第三組或要求再修一輪。

## 可重跑原件與限制

- `C03-R1-independent-probes.mjs`：可重跑的兩組 probe；`.stdout/.stderr/.exit` 保存原生結果，主 probe exit1。
- `C03-R1-N2-context-diagnostic.mjs`：同N2拒絕點的觀測重播；`.stdout/.stderr/.exit` 保存完整35 receipts、8 refs與原 fail，診斷 exit0。
- `C03-R1-independent-review.json`：原始 stdout、每案 expected/actual、source before/after、raw SHA、CLI argv／output、guard spy與network紀錄、全部context比較及圖譜coverage。一次未進任何probe的harness編譯錯誤亦保留，不偽算行為案例。

作者 fixture只作建環境，test registrations在記憶體關閉；沒有跑作者 suite。既有同P3的Ajv8.20.0只透過記憶體resolve hook唯讀使用，未install或建symlink。圖譜仍排除本tools subtree，本次以exact source／bounded rg及native fixture為據。source10檔與原raw不變，未連外部P1、正式機、Notion或模型。這是一次bounded獨立review，至此封存；不再fix或另派。

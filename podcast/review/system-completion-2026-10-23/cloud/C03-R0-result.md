# C03 實作結果：補充新聞來源 producer → consumer → author context

- 基底：`67f95b2ab7f4fff30b12a3a1e7ad0ee08b64b76e`；branch：`p3/system-completion-20261023`。
- 2026-10-23（Fri）執行模式：`pin-only`；FinMind 真上游 requests：**0**；未讀 token、未改正式資料、未部署。
- 真接線：`prepareCoworkMaterials` 可顯式傳入 supplemental 設定，`collectResearchNews` 呼叫 `collectSupplementalSources`，仍輸出 `research-news/v1` 並保留 RSS `articles/source_receipts`、URL variants/event hints 與逐篇 raw 反查。補充 pin 的 descriptor、raw SHA/bytes、日期三分欄、coverage/gaps/provenance/degraded、quarantine 與 event candidates 進 fingerprint/manifest。
- consumer 會重算補充 raw SHA/bytes 並逐 row 綁 raw ref，將 raw 加入 brief `required_inputs`；author context 再從已綁 manifest 投影 `supplemental_news_index`。附加欄位被 consumer 忽略不再是假綠。
- pin-only 合法空 rows 是 `complete:true`；required pin 缺少、request budget 不足、governor 402/429、或 raw bytes 不可取得均為具名 gap 且 `complete:false`。同股同日兩列不以日 cache 覆蓋。
- governed adapter 只動態 import explicit workspace 的既有 `queryFinMindDataset('news', ...)`，每一 unique code/window 至多一次且無新增 retry；週三／週五、registry air date、壞 clock/registry 先 fail closed。receipt 不含 header/token/credentialed URL。

## 精確變更與 source hashes

完整逐檔 bytes/SHA256、測試 raw console 與 live gaps 見 `C03-result.json`。本票只改 owner 清單中的 production files、直接測試及本結果檔；未改 guard、registry、credentials、P1/P2 checkout 或正式資料。

## 測試證據

1. `node --test podcast/tools/lib/research-news-sources.test.mjs podcast/tools/collect-research-news.test.mjs podcast/tools/prepare-cowork-materials.test.mjs`：59/59 pass。
2. `node --test --test-name-pattern='C03 true' podcast/tools/build-cowork-brief.test.mjs`：1/1 pass；同一 isolated fixture 真跑 `collectResearchNews → buildCoworkBrief → authorContext`，保留 RSS、同股同日兩則 FinMind pin、補充 raw SHA 並證明 upstream 0。
3. `git diff --check`：pass。

## 未完 live 依賴（不宣稱 live）

1. P1/runtime owner 確認 launcher env、governor 實際 process、明確 N-request allocation 與跨 process 配額協調。
2. 現有 governor 介面只回 transformed rows；需由 P1 提供 raw response bytes/content-addressed pin，否則 governed 成功仍以 `RAW_RESPONSE_BYTES_UNAVAILABLE` fail closed。
3. 若走 HTTP，需已授權 internal origin/auth 與真正 cache-only／禁 FinMind fallback 保證；`cache_ok=1` 不算 cache-only。

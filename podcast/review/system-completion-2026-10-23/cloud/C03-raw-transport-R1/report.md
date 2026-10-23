# C03 raw transport 唯一 R1 候選

## 結果

本候選從完整 base `76026be4726ac58bdd4a6f00c6f8341ed375c5b0` 啟工；已逐 byte 核對 10-chunk full seed，但沒有套用它。只把 4-chunk code seed 套用一次，六份舊 C03 evidence 的 Git blob 與 worktree bytes 保持不變。`receipt.json` 保存 before-seed、after-seed、after-R1 pins 與 full candidate diff pin。

三個既有 RED 的窄修正：

1. 新 governed source 在 manifest source 上帶獨立 `transport_binding: finmind-governed-response/v1`。validator 與 pin reader 依此要求 descriptor/body transport chain；刪除 descriptor optional `transport_ref` 再機械重綁時均拒絕。沒有 binding 的合法 legacy descriptor 仍保留原行為。
2. collector 在任何 cache reuse 前執行真 supplemental validator。chain drift 直接 `RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT` fail closed，不轉為 TTL miss、不 RSS/FinMind refetch、不覆寫 evidence；同 bytes 正例仍可 reuse。
3. clone 沒有可界定 reader 時不再呼叫無界 `arrayBuffer()`，而是 `CAPTURE_READER_UNAVAILABLE` fail closed。native original Response 仍由 governor 正常讀取；capture 支線不 abort original、不額外 fetch。

## 執行

- owned suites：exit 0；43/43 pass。這是本候選的本次執行，不拿舊 self-report 取代獨立驗證。
- G1：exit 0；真 governor snapshot、native original Response 的 no-reader clone fault 有界回 `RAW_CAPTURE_CAPTURE_READER_UNAVAILABLE`；原 error precedence、cached block、2MiB/8秒 stream 與 `unhandled=[]` 通過。13 個 runCase base calls，另有明列 baseline calls；network tripwire 0。
- G2：exit 1，原因只為保留的 Node permission symlink setup gap（collector 前 `ERR_ACCESS_DENIED`），不算 source failure。真 collector→offline consumer、R1/R2 反例及其他已實際抵達 cases通過；R1 validator/offline 都拒、R2 在 RSS/FinMind 追加各 0 時拒。summary：baseCalls 4、rssCalls 4、network tripwire 0、`unhandled=[]`。

## 邊界

全部為本機 static fixture。live FinMind 0、真 upstream/network 0、模型 0、VM/GCP/credentials 0。caller 提供 shared-context revision 84 snapshot；cloud-local context 沒另作環境操作或冒稱 live readback。本票只交三個 RED 的窄工程候選，不宣稱 source expansion、TLS/compressed wire/native identity、formal、部署或 EP66 recording-ready。

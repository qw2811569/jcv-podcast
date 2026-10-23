# O1 deadline 比較模式收口（Cloud attempt 1）

## 基線與範圍

- 實際 checkout 基線：`ee1f967dab3a0c369d6616fac52178a30d437eaf`。
- 僅修改工單所有權內的 deadline、其 direct test 與本報告；未操作 VM、GCP、部署、Notion、正式 writer 或正式 runtime。
- Cloud checkout 內沒有另見 controller 所述的主機共用頁，因此沒有把共用頁 revision 84 冒充為 Cloud 端讀回證據。

## 已完成的有界修補

- `runDeadline` 在任何 legacy fallback side effect 前呼叫既有 `inspectEp65ComparisonIntent`。有比較意圖、壞意圖或已錄 marker 時，直接原樣回報既有 inspector 的唯讀結果，不拿 writer guard、不補榜、不寫 brief／draft／receipt、不叫模型，也不消耗或重置 A/B 的 revision、nonce、selection 或 proof。
- 普通無比較意圖時 inspector 回 `null`，原有 legacy 備援路徑不變。
- direct fixture 實際寫入合法／損壞 prearm 與錄音 marker，再執行真正 `runDeadline`；禁止 callback 會在任何 legacy side effect 發生時立即令測試失敗。既有 direct suite 35/35 通過。

## EP66 泛化缺口（未冒稱完成）

本 patch **沒有完成 EP66 比較模式驗收**。既有可信入口 `inspectEp65ComparisonIntent({ podcastDir, episode })` 明確只接受 `ep65`，並固定讀 `data/ep65-flow/prearm.json`、EP65 schema／日期、EP65 recording markers；`ep65-flow.mjs` 的 config、state、候選 manifest、sandbox、adoption allowlist、registry 與所有 public entrypoint 也廣泛固定 EP65。deadline 無法在本票所有權內安全地把它改成 EP66，更不能自行解析 state 另造一套可信判定。

root 後續整合的最小所有權／API 提案：

1. 所有權至少需要 `podcast/tools/ep65-candidate-consumer.mjs` 與 `podcast/tools/ep65-flow.mjs` 及它們的 direct tests；若保留檔名，可先新增 episode-neutral public inspector（例如 `inspectComparisonIntent({ podcastDir, episode })`），再讓舊 EP65 export 成相容 wrapper。
2. inspector 必須由 registry／episode contract 驗 episode 與 air date，使用 episode-scoped flow directory、marker 與 allowlist，保留 realpath、hostname、purpose、ownerReference、symlink/path 與 marker-priority 驗證；不能只做字串替換。
3. 唯讀結果應由既有 `snapshot({ root })` 或等價可信 flow API 提供目前缺件與下一入口：至少能區分缺 B、候選真 gate／互審未完成、等待本人 current-subject/nonce 確認、已選待既有 adoption，以及 state/config 損壞。deadline 只透傳，不自行選 A/B、簽 gate、產 nonce、採用或同步 Notion。
4. 需要一個未錄新集（EP66 或其後）的真隔離 package／intent／state fixture，覆蓋 A/B 各版最多一次修訂、current subject SHA、nonce replay、雙 gate、selection、adoption proof 與錄音 marker；目前 owned suite 沒有此 fixture，所以也沒有等待互審／等待本人確認／同版合法續接的 EP66 內容證據。

## 未覆蓋與明確限制

- 沒有用已發布／已錄 EP65 重開正式流程；EP65 測試資料全在 OS temporary directory，錄音 marker 反例證明 stop precedence。
- 未改 `friday-cards-policy.mjs` 或 `research-mainline-job.mjs`，因此 22:00 圖卡、23:00 模型新啟動及 23:59:59.999 主線截止規則仍保持原碼；本票沒有執行其他 lane 的 22:30 完整 integration，故不宣稱三組圖卡、CASH 或全系統驗收。
- 本次只有一次實作，沒有啟動針對發現的第二次修正輪。

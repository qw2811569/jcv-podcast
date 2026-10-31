# 策略連續性：可審方案，恢復尚未完成

日期：2026-10-31(Sat)。base `2931452abbde90ee13b2c3ba5495e3eefca1402b`。本票只提交審查材料；產品 source、schema、ledger、history 均未改，無正式／Drive／Notion／行情操作。

## 已有對應物與原件

`continuity.json` 列 EP46–EP68 共 23 集、四個分帳與逐檔 SHA。registry 可驗的週三為 NOT_APPLICABLE，不冒缺漏；base registry 缺項明列 UNKNOWN_AT_BASE_REGISTRY。週五沒有 index entry 不直接等於漏發。release Git 與 Codex-35 正式唯讀 receipt 分欄，後者沒有本輪 live 重驗。

codebase-memory Verify：project `jcv-podcast-tools-release-v3`，generation `2026-10-30T22:35:53Z`。`produceAllDue` both-direction trace 唯一 caller 為 `runAutomaticEvaluationLoop`；callee 有 `adaptUnionReceipt`、`produceCanonicalOutcome`。search 45 筆無下一頁；coverage 10 paths 完整回傳，三份測試 excluded/fast-pattern 已讀指定版 source，其他 no_recorded_issue 只代表沒有登錄缺口。原碼補讀：`lib/strategy-evaluation-loop.mjs:1110–1194,1940–1975,2125–2185`、`lib/strategy-evaluation.mjs:19–72,1220–1313`、兩份 strategy tests；不以圖索引證明無其他路徑。

真正 producer→consumer：`strategy-evaluation-loop.mjs` → `runAutomaticEvaluationLoop` → `discoverCanonicalIssuances`／`discoverCanonicalStrategyCohorts` → `produceAllDue(cache: lockedInitial)` → legacy outcome → append legacy ledger → report/check。cohort producer 寫 `q1-a3-live-vs-a2-shadow` issuance cache/index，`settlement:null`；結算 consumer 的 ARMS 固定 `a2_live/a1_shadow`，experiment 為 `q1-a2-live-vs-a1-shadow`。直接把 lockedCohorts 餵舊 consumer 會違反合約，不能重新命名 arm 充數。

固定 `backtest_biaotai_q34.py` 只驗 EP40／EP42 及固定 LIVE snapshot；10 項綠燈不代表 EP68 最新績效。legacy ledger 僅 EP46 `week_void`、informative=0。release A3/A2 五筆，正式舊 receipt 六筆（多 EP64）；兩者均未有 settlement。EP60 不在 A3/A2 index，且既有 production receipt BLOCKED，不能自行補發行。research release 七筆 terminal references，EP50/54 CLOSED_POSITIONS、EP52 CLOSED_CASH、EP56/58/60 MISSED_ISSUANCE；EP62 僅有 release index reference、base 缺 settlement bytes，補讀開發主樹 exact bytes 為 MISSED_ISSUANCE，另列 supplementary SHA，未冒 release／正式同版；正式另有 EP64/66 issuance、無 settlement，不能把七筆統稱七筆有效績效。公開 calls 獨立，EP66/68 交原 Codex-56 source owner；EP68 editorial 排序不是 scored roster 的釐清優先。

## 本票最小 patch

`strategy-restore.patch` 的 apply target 為上述 base 的 `podcast/tools/lib/strategy-evaluation-loop.mjs` 及 `podcast/tools/strategy-evaluation-loop.test.mjs`，只改回傳 scope／缺口揭露，未套現用 tree。新增 `settlement_scope`、`prospective_settlement_supported:false`、`prospective_due_unsettled`；dry-run 與正常 legacy PASS 都明示只結算舊 experiment。到期但無部位的 cohort 仍列未結算，不能從缺口消失。這是可獨立審查的誤報防止，不是績效恢復。既有 `status:PASS` 語意仍需由上游報告照 scope 呈現；本票沒有改 CLI 以外 consumer 或手機文案。

兩個新增測試使用既有真 preflight／discovery／loop 與原最小合成 fixture，只 mock 既有外部 fetch seam，沒有正式新結算。baseline 同測試因缺 scope 欄位 assertion RED；overlay patch 後 GREEN，第二次 dry-run exact/no ledger；正常 legacy `week_void` 正例維持。

## 完整 A3/A2 結算的具體下一票

owner：策略單一作者，Root release owner 整合；須原 Claude／Pi 同版覆核。本票不呼叫模型、不增加 source/native 額度。新 schema 是必要變更，不能將新 experiment 寫入舊 A2/A1 ledger。

1. producer 沿既有 finalized scan→receipt.strategy_cohort→first_pass，驗 `cohort_snapshot_sha256`、`issuance_contract_sha256`、policy pins、canonical authority hash 及原 frozen window。原 `a3-a2-issuance-cache/index` 保持 append-only、不把 settlement:null 改寫成事後權威。
2. 新獨立 outcome `strategy-a3-a2-outcome-v1`：experiment 固定既有 `q1-a3-live-vs-a2-shadow`；fields 包含 selection_week_end、cohort/issuance hashes、benchmark、evaluation_window、source_refs、outcome_source_proof_sha256、COMPLETE/typed INCOMPLETE、精確 `a3_live/a2_shadow` rosters 與原 roster SHA。官方 union-return raw 證據須可從 exact bytes 重算 adjusted total returns／corporate actions／0050 benchmark，不能只信 excess_pp。現有 `deriveUnionReturnSource` 綁 legacy arms，若抽共用公式須保原函式預設及全部舊測；禁止臨時映射 arms 來繞 validator。
3. 新獨立 `a3-a2-evaluation-ledger.jsonl`（schema `strategy-a3-a2-evaluation-row-v1`）及 settlement-index/report/checker；identity 固定 experiment＋原 selection_week_end＋原 issuance hash，整個 cohort 分母從原 index 起算。no_position／no_divergence／typed incomplete／informative 分帳，缺 outcome 保 PENDING，不算 0% 或終局失敗，不用換實驗重設分母。相同 bytes rerun noop；同 identity 異 outcome 拒收，重新簽 SHA 仍須回 raw 驗證。
4. 單一 loop 在原同鎖內 separately plan legacy/cohort，先驗全部輸入再 append；原 legacy ledger bytes 保持。輸出兩個具名 experiment report，未到期與缺官方結果分開。跨兩個 ledger 原子性不能假設有；需 journal／crash recovery 或獨立有界交易設計，不可一半寫完卻總 PASS。
5. 先收既有原件封包（EP64 exact finalized cohort、EP64/66 research issuance；目前本線只有 native index summary），不查新行情。完整正常結算例要原官方 fixture，不能把合成 excess_pp 叫正式績效。未提供原件前不跑 native 或正式重算。

相容風險：新增 outcome/row/report 版本、consumer exactKeys、append-only old cache、split report UI、coverage retry 共用三次上限與未知歷史次數、同鎖 crash recovery。scope patch 不預先啟用這些。Codex-56 的 scanner／calls／finalization-gap／EP66/68／registry 皆只讀；要新接線交 API 及 SHA，不跨 owner 改碼。

## Patch input-sha256

- `podcast/tools/lib/strategy-evaluation-loop.mjs`: `88ca2b03e7b542e7c3cc77ef81cab86162577eb8f98105de9f6def9a307476f6`
- `podcast/tools/strategy-evaluation-loop.test.mjs`: `8fc0ccedd7eb347f554cf1f010c83c7fb4d81f4451b53c8e7f54db19530c75e3`

# O1／O2 獨立唯讀審查

結論：**O1 ACCEPT_NARROW；O2 ACCEPT_NARROW**。針對唯一修正後、來源 manifest 所封定的四個檔案，各用兩組小型反例嘗試推翻；四組真入口檢查均通過。本次沒有編輯 producer／consumer／測試碼，沒有套用 Cloud patch、Git add／commit、外網、模型或全 CI。

本次執行：`node /tmp/o1-o2-independent-review-20261023.mjs`，新整合樹 `/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`，Node `v24.13.1`，exit `0`，tool chunk `2734b3`。可查 [完整回執](O1-O2-independent-review.json) 及與實跑 bytes 相同的 [probe 原碼](O1-O2-independent-probes.mjs)。原碼 SHA `711e0b753c14b6428e3bc3a6db552baa483757c1f0a7f2ccd31c3f3c4ee852b0`。

## O1 可接受的範圍

| 反例 | 真入口及故障注入 | 實際結果 |
|---|---|---|
| `O1-N1-MARKER_WITHOUT_AUDIO_OR_PREARM` | 真 `runDeadline`；EP66、registry 為 `published` 的隔離 fixture；只有壞掉的本人錄完 marker，另驗 dangling marker；沒有 `recording-binding.json`、沒有 prearm；全部後續 dependency 裝 trap | 兩種 marker 都 `RECORDED_PROTECTED`、`model_calls:0`、`read_only:true`；所有 trap 零次；既有 attempts=1 收據與 marker bytes／symlink target 不變 |
| `O1-N2-ORDINARY_LANE_AND_TWO_ATTEMPT_CAP` | 真 `runDeadline`；無比較 intent、無錄完 marker；先正常 readiness，再以模型失敗 spy 跑三個 tick | 正常路徑仍 `NORMAL_LANE_READY` 且不建 fallback；三 tick 為 `FALLBACK_FAILED`、`FALLBACK_FAILED`、`FALLBACK_ATTEMPTS_EXHAUSTED`；receipt attempts `1→2→2`，spy 只有兩次，guard 兩次取得／釋放 |

原碼證據：`podcast-recording-deadline.mjs:178` 用 `lstatSync` 觀察兩種錄完 marker；`:205` 在契約與正常 lane 前停止；取鎖後與模型前也重驗。`MAX_FALLBACK_ATTEMPTS=2` 保留，沒有新增額度。fixture 的 readiness／guard／preview／inputs／model 是本機替身，**不是模型、正文品質或真鎖競爭驗收**；實際 deadline 分支與收據寫入器未替換。

比較 inspector 的原有語意仍限 EP65：`ep65-candidate-consumer.mjs:195` 先拒絕其他集數；deadline `:209` 也明示此限制。本次 EP66 fixture 僅證明通用的錄完停止保護與 legacy 備援上限，**不能證明 EP66 比較等待、互審、nonce、同 subject、本人選稿、每臂修訂與採用鏈已完成**。完整 O1／C08 泛化仍須另驗。

## O2 可接受的範圍

| 反例 | 真 producer→consumer | 實際結果 |
|---|---|---|
| `O2-N1-TRACKING_VARIANTS_AND_DISTINCT_COMPANY_EVENTS` | 真 `collectResearchNews`→真 `buildCoworkBrief`；同 canonical 兩個 tracking／fragment 版本的標題與摘要互相矛盾，另加同公司不同事件，functional query 與 path 大小寫不同 | 保留兩個 article；第一個有兩個完整 variants，矛盾標題／摘要／來源／原始發布時間／原鏈都保留；另一事件未刪；沒有 event hint。v1 manifest 與兩份 raw RSS 都被真 brief 以 SHA／bytes 綁定 |
| `O2-N2-HEURISTIC_NOT_INDEPENDENT_PROOF_AND_V1_RAW_BINDING` | 同 Taipei 發布日但分處兩個 UTC 日、不同 publisher／URL 的精確同標題；之後在 tmp 注入 raw bytes 漂移及 v2 envelope | 兩篇都保留，只給 `possible_same_event`、`unknown_unverified`、`requires_original_review:true`，且明說不是獨立雙證；原文摘要與發布日期保留。真 brief 拒絕 raw SHA／bytes 漂移及 v2 envelope；恢復原 bytes 後真 brief 再成功 |

每次 collector 只接到兩次顯式 RSS fixture callback；全域 `fetch` 被設成直接拒絕，沒有外網或全文抓取。固定來源、預算、版本與既有 v1 consumer 均未修改。raw 檔案 bytes 逐一等於注入的原 RSS，不是只核 schema。

原碼證據：`collect-research-news.mjs:40` 只移除 fragment 與明列 tracking keys；`:58` 按 canonical 整理且保留 variants；`:87` 僅建立 heuristic hints。`build-cowork-brief.mjs:1040` 的現有 v1 consumer 核代表 article、所有原件 SHA／bytes 及日期／證據層級；**它不替新增 variants／event hints 核可語意或來源獨立性**。此 fixture 沿既有 EP60 Friday 材料，是隔離 consumer 相容性證據，不是 EP66 真材料、研究品質或正式製作驗收。

## 來源、未改動與驗收界線

| 封定檔案 | SHA-256 |
|---|---|
| `podcast/tools/podcast-recording-deadline.mjs` | `41b294b476cd675b5afcdf36e9ac6d782b63080438f100a91c03ea8dc5ccb460` |
| `podcast/tools/podcast-recording-deadline.test.mjs` | `bd9f02f5247d4d277aee647341542d75c181700307c19eeeb775a4bbfb074faa` |
| `podcast/tools/collect-research-news.mjs` | `968a36a66c25bb5eb8a1f25ed24d676f4a512b98740d18123aafcb92955f3636` |
| `podcast/tools/collect-research-news.test.mjs` | `a267e91f7336afcba38f8d51df9ec2e1504fb7381e0a9ed4688179f8cac88cfd` |

四檔執行前後 SHA／bytes 均與主 repo `cloud/integration-source-manifest.json` 相符。原 O1／O2 RED、source-review、final stdout 與 `controller-final-receipts.json` 均另核前後 bytes，未覆寫；C07 三個 owned source／test 的 SHA 也前後完全一致。完整 before／after 在 JSON，供 root 與 Pi 核查。

主 repo 已封的 owned suites 是 O1 `38/38`、O2 `35/35`；本次只讀原件、確認 final receipt SHA 對上，**沒有重跑或將本次四組再相加宣稱唯一測試／原生端到端覆蓋率**。較早 green receipt 的 O1 test SHA 與 final 不同，本次採 `controller-final-receipts.json` 及 manifest 所釘的最終 `bd9f02…`。

probe 曾有兩次 harness 啟動問題：先錯引用不存在的 `O2-controller-red.json`；再因僅供 deadline import 的 `PODCAST_WORKSPACE_ROOT` 外溢，讓 O2 fixture 的 tracking child 指向整合樹。第二次尚未到 collector／brief，不能作業務拒收；已保留 [該 harness 回執](O1-O2-independent-review.json.harness-attempt2.json)，修正本機 probe 的路徑與環境後再取得上述真 consumer 結果。產品碼未因這兩項問題改動。

Codebase-memory generation `2026-10-07T03:37:38Z` 對 `podcast/tools` 是 excluded／not tracked；本次用精確 source 讀取、final diff 及真入口反證補足，不以空 graph 當不存在的證據。此接受只限上列工程契約；**沒有簽桌面、手機、原生平台 usage、發佈或正式環境接通**。

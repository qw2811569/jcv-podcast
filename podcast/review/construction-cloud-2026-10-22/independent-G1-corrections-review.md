# 獨立跨 family 窄複審：G1 修正（`855d1f2` → `c3122b6`）

## 判定：**G1_SOURCE_ACCEPT**（限 `native_trust.py` 的 `_ci_checkout_witness`／`_verify_ci` 與 G1 測試）

這只是 source 接受，**不是** operator-release、CI 綠燈、loaded50、native、staging 或 formal 的接受。真 workflow job 尚未實跑。

**先更正我自己：** 我在 `0dff497` 把 log 只用子字串綁定這件事列為非阻擋的 N1，這個判斷太寬鬆了。Pi 的 G1-B1 判它為阻擋，是對的：在那個版本，完全沒有新 witness 的 log 也會被接受。Pi 的 G1-B2（比較時只看四欄，不看 bytes／SHA256）我當時**沒有發現**。root 已在原 consumer 上真的重現兩者，修正前 `accepted:true`，修正後分別被拒為 `CI_WITNESS_INCOMPLETE`／`CI_CHECKOUT_FULL_TREE_MISMATCH`（`G1-Pi-counterexamples-before.json`／`after.json`）。本次判定是對新差分獨立重追的結果，不沿用我舊的接受。

## 1. Exact subject

- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。本對話稍早由 `get_session` 回報 model 為 `claude-opus-5-5`。root 與 Pi 是 OpenAI。
- 差分 `855d1f26316c1fa4e17d9bd1b0835e8ba7cdaa60` → `c3122b689fc8ed0db7766fdd4aeac475cfdcf4eb`：

| 檔案 | 修正前 | 修正後 |
|---|---|---|
| `native_trust.py` | `db4988ca…a470539` | `16ea179c0accd34d0b27fe8ddd230f57e4df328098f637116709c6ed38dd04bf` |
| `test_native_trust.py` | `843cc70d…` | `c86f1931…` |

- 在 root `origin/p3/b3-r2-completion-20261022` @ `3f65d179eea1c353e946f128c7d41c9e6c47a62d`，這兩檔的 bytes 與 `c3122b6` 相同；`G1-final-root-receipt.json` 的 `sourceAfter.native_trust.py` 也是 `16ea179c…`。
- 兩份 workflow 與 `scripts/ci/p3-checkout-witness.py` 從 `6f543f2` 到 `3f65d17` 都沒有變動，所以我先前驗過的事仍然成立：原 M1 fast body 是新 body 的精確前綴，新 SHA 為 `a4f3bc88…`；四個 job 的測試、timeout、checkout 都沒變。
- **實讀：** `G1-correction-report.md`、Pi `pi-G1-F6-source/review.md`、`G1-Pi-counterexamples-before/after.json`、`G1-final-root-receipt.json` 與其獨立 raw `G1-final-trust-20261022T065037Z.log`、`G1-intermediate-receipt-correction.json`；完整 diff；producer `p3-checkout-witness.py::main` → 原始 log → consumer `_ci_checkout_witness`／`_verify_ci`／`_rows`，以及上下界常數。
- final raw 我實算 SHA256 為 `fc53a1cb182100bce950f097534a605a4c17a1598ad5ac101c8d4c48db07d74a`，與收據相符，內容是 `Ran 50 tests … OK`。中途 49 案收據已被明列「不可作接受證據」，我沒有使用它。

## 2. 實跑（本容器，uid 0，detached worktree，沒有 cherry-pick）

- `test_native_trust.py` @ `c3122b6`：G1 與 CI 相關的 9 個全部 ok，包括 positive gh／API、spliced 於不同 job、API timestamp／BOM 方言、post-cleanup 移入、原始 witness 完整且綁定原生 step、bytes／hash 與 check-run API 對映、merge、mismatched evidence。全部 50 個中有 14 個 fail／error，原因與先前相同：我以 uid 0 執行，custody 測試要求非零 owner。這與 G1 無關；root 以 owner 身分跑 50 個全部 PASS。
- **我自己的 consumer 反例 probe**（`g1c_probe.py`，source 與輸出都嵌在 seal 中）：沿用測試的 fixture builder，經真的 `_verify_ci`：

| 變造 | 結果 |
|---|---|
| plain 與 gh 兩個正例 | ACCEPT |
| 把 witness 副本塞進較早的 step | `CI_WITNESS_STEP_BINDING` |
| gh 的某一列標成別的 step | `CI_LOG_PREFIX_BINDING` |
| header `check_run_id=true`（bool） | `CI_WITNESS_CONTEXT` |
| header 的 job 換成另一個 job | `CI_WITNESS_CONTEXT` |
| seal entries 加 1 | `CI_WITNESS_SEAL` |
| seal 的 attempt 與 header 不同 | `CI_WITNESS_SEAL` |
| API job 缺 `check_run_url` | `CI_WITNESS_CONTEXT` |
| 換列順序但 seal 不變 | `CI_WITNESS_SEAL` |
| 截掉 seal | `CI_WITNESS_INCOMPLETE` |
| 換列順序**並重算** seal | ACCEPT |

  最後一列見 §4 N1。

## 3. 逐點核對

1. **只消費唯一正確的 step：**
   - API job 的 steps 中，`Actual checkout and complete source tree` 必須恰好一個；
   - log 中 `Run …p3-checkout-witness.py`（或 `##[group]Run …`）必須恰好一個；gh 格式下還必須標記在該 step；
   - 範圍終點是下一個 `Run`、post cleanup，或 gh 格式中換到別的 step；
   - 範圍外**任何**出現 `P3_TREE_ROW` 或 `p3-ci-*` schema 的行都會拒絕，所以 witness 無法被塞進或拼接到其他 step 或 job。
2. **header、rows、seal 結構完整：**
   - 第一項必須是 header，最後一項必須是 seal，中間全是 row；
   - header 與 seal 的鍵集合完全固定；
   - row 以 `_strict_json` 解析，再經 `_rows` 驗證六欄 schema 與型別，拒絕重複 path、bool-as-int；
   - item 數上限 20002。
3. **context 綁定：**
   - repository 固定；header.job 等於 API job name；run_id 與 attempt 等於 API；
   - 原生 `check_run_id` 必須是正整數（排除 bool），並以 `job.check_run_url == …/check-runs/<id>` 對映；
   - workflow 的 `job.id` 另外與 checkout／tree projection 的 `job_id` 比對。兩種 ID 是**分開驗**的，正例中故意讓兩個數字不同。
4. **source 與 checkout：**
   - header 的 sourceHead 必須等於 source.head，tree 必須等於 source.tree；
   - 不論 direct 或 merge，checkoutHead 都不可出現在 parents 中；merge 時恰有兩個不同 parents 且包含 source；
   - checkout 與 tree 兩份 projection 的 head、sourceHead、parents、tree 都必須等於 header。
5. **完整 rows（修掉 B2）：** log rows、`source.rows`、tree projection rows 三者以 `_rows` 的 dict **完全相等**比較，包含 bytes 與 sha256。只改 bytes 或只改 SHA，都會 `CI_CHECKOUT_FULL_TREE_MISMATCH`。
6. **seal 重算：**
   - seal 必須等於 header 的所有欄位；
   - entries 與 bytes 是 int 且不小於 0；`rowsSha256` 是 SHA64；
   - 重算 entries、總 bytes、以 log 中原列順序計算的 digest，必須與 seal 相同；
   - 上下界：20000 列、單檔 64 MiB（`MAX_DOCUMENT`）、總量 1 GiB（`MAX_ARTIFACT`），與 producer 的 `MAX_ROWS`／`MAX_FILE`／`MAX_TOTAL` 一致。
7. **producer 與 consumer 的 digest 一致：** 兩邊都用 `json.dumps(rows, sort_keys=True, separators=(",",":"))`，預設 `ensure_ascii`。row 經 JSON 往返後再序列化，bytes 不變（非 ASCII path 也一樣以 `\u` 轉義），所以合法的 log 不會被誤拒。
8. **原本的 substring 綁定已移除，改由 `_ci_checkout_witness` 取代。** run／job／head_sha 綁定、step 名稱序列、指令 log、pythonCounts、metrics 等原有 gate 都保留。

## 4. 非阻擋觀察

- **N1：** digest 是依 log 中的列順序計算的，consumer 沒有要求列順序必須是 `git ls-tree` 的 canonical 順序。所以「換順序並重算 seal」會被接受。但列集合仍必須逐列等於 approved source，而要做到這點本身就需要偽造 log；git tree 的排序規則也不是單純的字串排序。所以這不構成可繞過的反例。若日後要更嚴格，可以要求順序等於 approved `source.rows` 的列順序。
- **N2：** gh 前綴格式與 API plain 格式都是依 root 從歷史 job 119032228052 觀察到的格式寫成的測試。這版 workflow 的真 job 輸出尚未觀察到，仍是 pending。
- **N3：** `_ci_checkout_witness` 第一行的 `[s.get("name") for s in job["steps"]]` 沒有先檢查型別。`_verify_ci` 前段（`native_trust.py:937-938`）會先對每個 step 呼叫 `s.get(...)`：若 step 不是 dict，會在更早的地方拋出 `AttributeError`，而不是 `Refused`。entry 的 `main` 會把它轉成 `BLOCKED`，所以仍是 fail-closed，只是錯誤碼不是靜態代碼。這是既有的寫法，不是本次差分引入的；建議日後統一改為 `type(s) is dict` 的檢查。

## 5. Pending

真四個 job 的實跑與 log、check_run_id 與 API 的真實對映、merge／full-tree 的實際關聯、loaded50、同 tree CI、repin、final matrix。缺少這些只是 pending，不構成 source 缺陷。

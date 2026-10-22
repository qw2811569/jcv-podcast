# CI folded step name 修正：native_trust 解析 `run: >-` 的真 API 名稱（兩檔候選）

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`（施工者／helper）。之後的獨立審查不能由我擔任。
- **base：**
  - frozen `3a2a6d1c639bd6391ec899e252723ac186682dae`（tree `d7cf2a89…`）。
  - Root 的 evidence-only branch `p3/ci5-native-trust-negative-20261022`：先讀 `ceb0973`，再讀追加的 `f7517109`（parent 為 ceb，ceb 原樣保留）。兩者都實際 fetch 並讀了原件。
- **交付方式：** 兩檔 exact bytes 放在 `raw/ci-folded-step-name/{before,after}/`，另附 `two-files-vs-3a2.patch`（兩檔都**只有新增行**，刪除 0 行）。
  - **沒有**改本分支或任何其他 checkout 的 source；
  - 沒有碰 workflow、SOURCE28、Native 其餘 5 檔、pins、VM、CI 或 metadata。
  - **暫不 repin。**

## 1. 根因與修正

- **根因：** `_workflow_jobs`（trust a8ab7605 `:747-783`）對 unnamed `run: >-` 只取第一個 physical line，得到 `Run python3 -m unittest`。真 job 119848942179 的 API 名稱是 `Run ` 接上**整段**折行後的命令（Root 原件 `root-terminal.json`）。
  - 失敗位置在 `:988`，訊息是 `CI_JOB_STEP_SOURCE_MISMATCH`。
  - 後面兩個 step（`P3 CI admission guards`、`Actual checkout…`）在 API 中**都存在**；它們出現在拒收清單裡，只是因為 cursor 第一次失配後停在末端而連帶列出。
- **修正（`after/native_trust.py`，sha `724235d8…`）：**
  1. `run:` 的 block header 只接受單獨成行的 `|` 與 `>-`。其他寫法（`>`、`>+`、`|-`、`>2-`、header 後接註解）一律以 `CI_WORKFLOW_STEP_DIALECT` 拒絕。
  2. 新增 `_folded_plain`，依 YAML 1.2.2 §8.1.3 的 folded 加 strip chomping 解讀，但只支援既有固定 dialect：
     - 所有內容行必須在同一縮排，而且比 key 深；
     - 內容行的開頭（緊接在縮排之後）或結尾出現 tab 就拒絕；行尾空白、行首或內部空行、更深縮排的行也拒絕。內容**中間**的 tab 原樣保留，不做任何 whitespace 正規化；
     - 以下兩點是文案澄清，source 沒有改：
       - 縮排位置不深於 key 的行，即使只含 tab，也視為 block 結束。後續的 step 名稱 exact 比對會因此失配而拒收，屬 fail-closed，但 parser 本身不會先拒絕。
       - 空白行分支裡的 tab 檢查實際上走不到。
     - 兩行內容之間的換行折成**恰好一個 space**；內容本身（含內部多個 space）原樣保留；
     - 遇到第一個不比 key 深的非空行就結束，不會吞掉 `working-directory` 或下一個 step；
     - 不符合以上任一條就以 `CI_WORKFLOW_FOLDED_DIALECT` 拒絕。
  3. `|`（literal）仍取第一行，與原行為相同。
- **step 比對沒有放寬：** 仍是 exact 名稱相等、依原順序的 cursor 比對；沒有 startswith、substring、別名或截短。M1 body 與 `M1_FAST_SHA256` 未改：前後都是 `a4f3bc88…`，見 `m1-fast-body.txt`。
- **沒有處理的部分：** 寫成 folded 形式的 `name:` 不在這次範圍內，沿用原行為；目前兩個 workflow 都沒有這種寫法。

## 2. 測試（`after/test_native_trust.py`，sha `d71158c6…`）

原 51 案的方法 body 與所有 assertion 都不變，兩個 F4 方法也保留。新增 5 個 method，期望值全部是寫死的**真 API 字面值**，不是由受測 parser 產生：

| 新增的 method | 驗什麼 |
|---|---|
| `FoldedRunStepNameTests.test_original_m1_fragment_folds_to_real_api_title` | 原 M1 片段（先斷言它逐 byte 存在於真 workflow）解析成真 API title 加下一個 step |
| `…test_real_workflow_fast_steps_equal_real_api_steps` | 真 `podcast-ci.yml` 的 fast step 清單，等於真 API 19 個 step 去掉 Set up、Post、Complete 後的結果 |
| `…test_folding_keeps_line_content_and_inner_spaces` | 內部的兩個 space、`#` 都保留；結尾空行被 strip |
| `…test_unsupported_folded_shapes_refuse` | 12 個拒絕案例：更深縮排、較淺的續行、內部空行、行首空行、tab 開頭、行尾空白、空 block、`>`、`>+`、`|-`、`>2-`、header 註解 |
| `CompleteValidatorTests.test_ci_real_fast_api_folded_step_name_exact_and_ordered` | 在 `_verify_ci` 層把 fast 的 API steps 換成真的 19 個名稱，結果通過；以下 5 個負例都回 `CI_JOB_STEP_SOURCE_MISMATCH`：截成舊的第一行、刪掉一個 token、改一個 token、順序對調、省略該 step |

**實跑**（Cloud；以 setpriv 降為 1001:1002，groups 清空、caps 全 0、NNP 1；Python 3.13.16、Node v22.22.0；不是 CI）：

| run | 結果 | log |
|---|---|---|
| **RED**：新測試對原 trust a8ab7605 | exit 1，`FAILED (failures=15, errors=1)` | `logs/red-old-trust-new-tests.log` |
| **GREEN**：新測試對 candidate | exit 0，5 OK | `logs/green-new-targeted.log` |
| 完整 `test_native_trust.py` 對 candidate | exit 0，**56 OK**（51 + 5），0 skip | `logs/green-new-full-suite.log` |

- 完整 suite 第一次跑時，因為容器沒有 uid 1001 的帳號、run tree 也缺 specimen 檔，出現 7 個環境 error。補齊後重跑上表這一次，**沒有改任何檔**。
- **原 raw 未保留，無法追回：** 那次失敗的完整 log 寫在同一個檔名 `logs/green-new-full-suite.log`，被上表的重跑覆寫；當時的私有工作目錄 `/tmp/r4w` 也在交付後刪除。同一輪最早的 RED 與 targeted GREEN 也是一樣，被同檔名重跑覆寫。
  - 目前只剩 session 中看到的片段：結尾為 `Ran 56 tests` 與 `FAILED (errors=7)`；7 個 error 中，6 個是 `CaptureOnlyReceiverTests` 在 setUp 的 `KeyError: 'getpwuid(): uid not found: 1001'`，1 個是 `CloudReviewEvidenceTests` 的 `FileNotFoundError …/raw/f-cloud-specimens/claude-independent-review-created.json`。
  - 這只是先前的敘述，**不是 raw**。環境同上（Python 3.13.16、Node v22.22.0），時間是 2026-10-22，在 cb3df80 commit 之前。
- 沒有跑 typed72 或其他長 suite。

## 3. CI5 同資料的 `_verify_ci` 前後重放（source delta proof）

`ci5-verify-ci-replay.py`、`.json`、`.exit`（exit 0）、`.stderr`（空）：

- **staging：** 在 Cloud 容器的 root namespace，把 20 個 Ref 以 Root-owned 0600 的方式，寫到與原 ci 輸入**相同的 absolute path**（`/var/lib/jcv-podcast-ci-proof/3a2a6d1-…/vault/...`）。寫入前逐一核對 bytes 與 SHA，全部相符。各檔來源：
  - run-0／run-1：取自 `input/` 的 final completed／success API，**不是**各 job folder 中的歷史快照；
  - job-0..3：依 terminal `rootG1` 的 folder，順序為 fast、friday-cards、bug45、friday-operator；
  - 兩個 workflow：從 frozen 3a2 取出。
- **source：** `source.json` 與本機 3a2 Git objects 逐 row 相等，7704 rows／841223243 B。
- **輸入 SHA：**

  | 檔案 | SHA256 |
  |---|---|
  | `ci-reproduction-input.json` | `60864873…` |
  | `run-0` | `cb6567f7…` |
  | `run-1` | `c96c7ea4…` |
  | `source.json` | `2d98bc2c…` |

- **重放方式：** 參數原樣使用，包括 38 個 pythonCounts、19 個 commands 與 EP63 skip。讀取走未修改的 trust `_read_ref`／`_read_regular` custody 路徑。

| trust | `_verify_ci` 結果 |
|---|---|
| 原 a8ab7605 | `REFUSED:CI_JOB_STEP_SOURCE_MISMATCH`（重現 Root 的拒收） |
| candidate 724235d8 | **`ACCEPTED_BY_VERIFY_CI`**（沒有出現新的拒收） |

**界線：**
- 四個 job 是在 3a2 上跑的，這份重放只證明 consumer 的差異。它**不是**新 source 同一棵樹的 CI，不是 CI6，也不是 native、Gate 或 staging 的接受。
- 新 source 仍需要 Root 做 exact manifest／runtime repin、freeze，再跑完整 CI6。
- 我先前另有一次 in-memory 的初步重放：monkeypatch `_read_ref`，並把 `pythonCounts` 與 `allowedSkipCase` 兩個欄位填 null。
  - **原 raw 未保留，無法追回：** script 和輸出都只在當時已刪除的 `/tmp/r4w` 裡，輸出也只印到 stdout，沒有存檔。
  - 先前敘述的結果：before 的 fast step 序列 false、其餘 3 個 job true；after 4 個 job 全為 true；兩者的 `_verify_ci` 都停在 `CI_PYTHON_COUNTS`，因為那兩個欄位填的是 null。
  - 時間同為 2026-10-22，在拿到 Root 的 f7517109 input 之前。它**不是證據**，正式的重放以本節上方的結果為準。

## 4. 不變項（`hashes-before-3a2.txt` 對 `hashes-after.txt`，28 行）

- **Native6：** 只有 `native_trust.py` 改變（`a8ab7605…` → `724235d8…`）；其餘 5 檔不變。
- **20 個 `test_native_*.py`：** 只有 `test_native_trust.py` 改變（`2acf7986…` → `d71158c6…`），**其餘 19 個不變**。
- **workflow：** `podcast-ci.yml` `84715d88…` 與 `friday-operator-ci.yml` `311807dc…` 都不變。
- **pin 會失效：** `native_trust.py` 以 `a8ab7605…` 被 pin 在 `scripts/friday-operator/NATIVE-SOURCE.json` 與 `deploy/vm-runtime-manifest.json`（runtime507）中，所以 candidate 一套用，這兩個 pin 就**必然失效**。依工單，我**沒有** repin，由 Root 審後做 exact repin。
- `test_native_trust.py` 不在任何 pin 中。SOURCE28 的 original 不含這兩檔。
- 所有 raw 的 SHA 列在 `raw/ci-folded-step-name/SHA256SUMS`。

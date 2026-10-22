# 獨立 source-only 審查：CI5 folded step name 修正（cb3df80）

## 判定：ACCEPT_NARROW_CI_FOLDED_STEP_NAME

- **blocking 問題：無。**
- **審查者**：Anthropic Claude Code cloud session `014ssXXWA8Muu1wDgc3uyMPS`。
- **作者**：session `0129dDTbMcNRnM9sQ94UCmUj`。我不是此 patch 的作者。

**這份判定不代表以下事項**：
- 不是 operator-release 的批准；
- 不是 CI6、NativeGate、Stage 或 native 的接受；
- 不代表已 repin。

## 1. Subject 與 scope

**來源**：
- author branch：`claude/p3-b3-r2-native-source-0tu08o`；
- 完整 commit：`cb3df80c8aeb9b254aff6b157eca19f3e61f9ab7`，以 native git fetch 唯讀取得。
- 21 個檔，`SHA256SUMS` 共 19 行，我以 `sha256sum -c` 核對全部 OK。

| 檔案 | before（= 3a2a6d1） | after（候選） |
|---|---|---|
| `native_trust.py` | `a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d` | **`724235d8696298998bd5bbb76dd0dfe4bdf9814f30b3ec7ff59e31fe06c06cf5`** |
| `test_native_trust.py` | `2acf7986e87103acc6c9b2432ea9cb4adf1182a940c3ca6e43c6a00777b58339` | **`d71158c6d5be95114adb9b1405d5bb0a8348f04610faa961243fdbd80f0195c0`** |

- before 兩檔與 3a2 Git 的 bytes 相同。
- 兩檔都**只有新增行**，刪除 0 行。
- `hashes-before-3a2.txt` 的 28 行與 3a2 Git 逐檔一致，0 不符。對照 `hashes-after.txt`，只有這兩檔改變：其餘 5 個 Native 檔、19 個 tests、兩個 workflow（`84715d88…`、`311807dc…`）都不變。
- 候選尚未套用到 runtime source；pins 依工單未更新，這**不是**退件理由。

## 2. 核對

### 2.1 Closed dialect 的 `>-` fold

**新增的 header 判斷**：
- 只在 step 沒有 `uses` 時，比對 `^( +(?:- +)?)run:[ \t]*([>|].*)$`；
- header 只接受單獨的 `|` 或 `>-`。`>`、`>+`、`|-`、`>2-`、header 後接註解或尾隨字元，都以 `CI_WORKFLOW_STEP_DIALECT` 拒絕；
- `|` 的取值維持原本的「第一行」。

**`_folded_plain` 的規則**：
- 遇到第一個欄位不比 key 深的非空行就結束，所以不會吞掉 `working-directory`，也不會吞掉下一個 `      - ` step；
- 所有內容行必須在同一縮排；
- 不允許前導或內部空行、tab、行尾空白、更深縮排或較淺的續行；
- 內容行原樣保留，包括內部的多個 space；
- 換行折成恰好一個 space，尾端空行 strip；
- 空 block 拒絕；
- 違反任一條，以 `CI_WORKFLOW_FOLDED_DIALECT` 拒絕。

**這不是 startswith、alias，也沒有截短 API、改 raw 或刪步驟**：`_verify_ci` 中依 exact 全名、依順序推進 cursor 的比對沒有改動。

**M1 fast body SHA**：用候選 parser 從 3a2 的 `podcast-ci.yml` 算出的值，仍等於常數 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`（`fold_probe.log`）。

**與獨立 YAML parser 交叉比對**（PyYAML 6.0.3，與受測 parser 無關，見 `fold_probe.log`）：
- 3000 個 dialect 內的隨機 folded 片段（尾端分別是空、空行、`working-directory`、下一個 step），候選與 PyYAML 對 step name 的結果 **3000/3000 一致**；
- 兩個真 workflow 的 4 個 job，所有 step name 都與 PyYAML 相同（literal 取第一行）。

### 2.2 Positive 的獨立性、RED／GREEN、51 案保全

**`REAL_FAST_FOLDED_TITLE` 與 `REAL_FAST_API_STEPS` 是寫死的字面值**。我用兩個獨立來源核對（`independent_check.log`）：
- Root evidence `f751710930dd14dfdc950a021476a6b67f319f81` 中，fast job `119848942179`（completed／success）的 `job.json`（`5f800988…`）有 19 個 API step name，與 `REAL_FAST_API_STEPS` **完全相等**；
- PyYAML 解析 3a2 `podcast-ci.yml` 得到的 folded 值，加上 `Run ` 前綴後，等於 `REAL_FAST_FOLDED_TITLE`；
- `M1_FOLDED_FRAGMENT` 逐 byte 存在於 3a2 的 workflow 中。

**我自己的執行**（`git archive 3a2` 只換入兩檔；以 1001:1002、`--clear-groups`、`env -i` 執行）：
- **舊 trust a8ab7605 配新 tests**：exit 1，`Ran 56`，`FAILED (failures=15, errors=1)`，全部落在 5 個新方法：
  - 12 個 subtest 在 `unsupported_folded_shapes_refuse`；
  - M1 fragment、真 workflow steps、inner spaces 各 1 個；
  - `_verify_ci` 層的 1 個 ERROR。
  - **原 51 案全部通過。**
- **候選**：exit 0，`Ran 56 tests … OK`，0 skip。
- 兩者與作者的 log 一致。

**diff 只有新增**：原 51 個方法的 body 與 assertion 一行都沒變。

**新 `_verify_ci` 方法的 5 個負例**（截成舊的第一行、刪除 token、改 token、順序對調、省略 step）都以原本的 `^CI_JOB_STEP_SOURCE_MISMATCH$` 拒絕。

### 2.3 CI5 完整 replay

**作者的 `ci5-verify-ci-replay.py`（`b48f5490…`）**：
- 把 20 個 Ref 逐一和 `ci-reproduction-input.json` 的 bytes／sha256 比對（assert），以 root 0600、`O_EXCL|O_NOFOLLOW` 寫到原本的 absolute path；
- runRefs 取 `input/` 的 final completed API，job 檔取 terminal `rootG1` 的 folder，workflow 取 frozen 3a2；
- `source.json` 的 7704 rows／841223243 B 與本地 3a2 Git objects 逐 row 相等；
- 讀取走**未修改的** trust custody reader；
- 沒有 monkeypatch getter，也沒有把資料正規化。

**我的重跑**：在我自己的 Cloud 容器裡，以作者原 bytes 的腳本跑一次（root；`/tmp/r4`、`/tmp/r5` 分別是 `git archive` 3a2 與 f751710）。exit 0，14 秒。**輸出與作者的 receipt 逐 byte 相同**，sha256 皆為 `73d306e6…`：

| trust | `_verify_ci` 結果 |
|---|---|
| before a8ab7605 | `REFUSED:CI_JOB_STEP_SOURCE_MISMATCH` |
| after 724235d8 | `ACCEPTED_BY_VERIFY_CI` |

`stagedRefsAllByteExact` 為 20，`sourceJsonEqualsLocalGit3a2` 為 true。

**界線**：這只證明 source 差分在同一份 CI5 資料上的效果。四個 job 是在 3a2 上跑的，所以這**不是**新 source 的同樹 CI。新版的 repin、freeze，以及完整的 CI6，仍然必要；而且不能把 CI6 當成本審查的循環前提。

### 2.4 證據邊界（如實列出，未重現）

**沒有交付的原件**：
- 第一次跑 56 suite 時，因環境缺 uid 1001 帳號與 specimen 而出現的 7 個 error，**原始 log 沒有交付**；
- 早期 in-memory replay（兩個欄位為 null，停在 `CI_PYTHON_COUNTS`）的**原件也沒有交付**。
- 兩者在作者報告中都明列為不作為證據，我沒有嘗試重現。若需要，由 Root 回收原件。

**我沒做的事**：沒有跑任何長 suite（typed72、20 個 suite）。

## 3. Minor（非 blocking）

- **m1**：replay 腳本把 `/tmp/r4`、`/tmp/r5` 寫死，還有一行無作用的 `… if False else …`。要重現必須先手動準備這兩個目錄，我已在 `ARGV.md` 記下做法。這只影響可攜性，不影響結果。
- **m2**：新的 header regex 只接受以 space 縮排，舊的 `run` regex 則用 `\s`。tab 縮排的 `run: >-` 會沿用舊的「第一行」取值，不會被拒絕。不過 YAML 本身就禁止用 tab 縮排，兩個真 workflow 也都沒有這種寫法。
- **m3**：寫成 folded 形式的 `name:` 不在範圍內，沿用原行為；作者已明列。

## 4. 仍未完成的層

- Root 依 exact bytes repin `NATIVE-SOURCE.json` 與 runtime507（`native_trust.py` 目前以 `a8ab7605…` 被 pin），並 freeze；
- 新 source 的同樹完整 CI6（4 個 job），以及之後的 `_verify_ci` 真正接受；
- native、Gate、Stage、operator-release 各自的 gate。

## 5. Receipts（`raw/independent-ci-folded-step-name/`）

| 檔案 | 內容 |
|---|---|
| `candidate-56.log` | 候選 56 OK |
| `old-trust-new-tests-red.log` | 舊 trust 的 RED |
| `ci5-replay-reviewer.{json,exit,stderr}` | 我的 replay 重跑 |
| `fold_probe.{py,log}` | PyYAML 差分比對與 M1 body SHA |
| `independent_check.{py,log}` | 寫死的字面值對照真 API 與 PyYAML |
| `ARGV.md` | 實際 argv 與身分 |
| `SHA256SUMS` | 以上檔案的 sha256 |

我只做唯讀 fetch，加上 Cloud 私有目錄中的短 probe。沒有改 Source、tests 或 pins，沒有動 VM、CI、metadata 或 host policy，也沒有 merge 作者分支。

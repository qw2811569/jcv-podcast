# 獨立窄審：五個 FF／restore suite 的 `umask 0022` 與兩個 F4 測試方法的格式對齊

## 判定：ACCEPT_NARROW_FIVE_UMASK_F4_FORMAT

- **沒有 blocking 問題。**
- **審查者**：Anthropic Claude Code cloud session `014ssXXWA8Muu1wDgc3uyMPS`。author 是另一個 session（`0129…`），本候選則由 Root 撰寫。
- **只審 Root 實際的兩檔候選**，不審尚未交付的 Cloud 新版。

**這不是 operator-release，也不包含以下 gate**，各自仍待完成：
- Cloud typed72 的終局（原 PID）；
- 完整同樹的 CI5 四個 job；
- native。

## 1. Exact subject（逐 byte 重建，full SHA 相符）

| 物件 | full sha256 | 說明 |
|---|---|---|
| before：`6dbfd958b15e9caa116cb55dcdbc94f8466c13f2`（native git fetch，唯讀） | — | — |
| before 的 workflow | `813bbd90be5cf48c9df08f4bdb2562d3ffe4a1ddf969fdc3822d7418ecec1618`（blob `35bd7db`） | 即先前已接受的 c2bd293 after |
| before 的 `test_native_trust.py` | `f33f5bd33e3210079286116ce05dab5ab5fdfa3be260f649c36f5b9f2b17ec8e`（blob `9ac9637`） | — |
| **after workflow** | **`311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94`** | 依 patch 的 hunk 套用到 6db 的 before，重建結果相同 |
| **after `test_native_trust.py`** | **`2acf7986e87103acc6c9b2432ea9cb4adf1182a940c3ca6e43c6a00777b58339`** | 同上，相同 |
| production `native_trust.py`（6db） | `a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d` | 不變 |

## 2. Diff 範圍

**workflow**：只有 5 個步驟，把 `run: python3 -I -B scripts/friday-operator/test_native_<X>.py` 改成以下格式：

```
run: |
  umask 0022
  python3 -I -B …
```

5 個 suite 是 ff_canonical、git_ff、git_undo、restore_canonical、typed_restore_canonical。

以下都**不變**：
- 步驟名稱、步驟順序；
- `timeout-minutes: 45`；
- 其餘一行式步驟，包括 marker_git，以及 budget、identity 那個 heredoc；
- 沒有 `shell:`、`env`、`BASH_ENV` 或 wrapper。

**test**：只改兩個既有的 F4 方法：
- **方法 1**（`…fifteen_native_commands_and_operator_timeout_45`）：對這 5 個 suite 精確期待 `"run: |\n          umask 0022\n          " + command`；其餘 4 個仍期待 `"run: " + command`。之後仍執行完整的 `verify_ci(ci_fixture())`。
- **方法 2**（`…missing_new_suite_in_log_required_list_or_workflow_refuses`）：要移除的 typed 整個步驟改成區塊格式的 bytes。仍以 `assertIn` 確認它真的存在，移除後仍斷言 `^CI_WORKFLOW_COMMAND_MISSING$`。
- **完整保留**：drop log 的 3 種、`drop_required`、`python counts` 這 5 種拒絕，以及其餘 49 個方法的 bytes。

`source-invariants.json` 列出 19 個原 tests 的 bytes 完全相同。

## 3. 等價或更嚴：production parser 核對（6db `native_trust.py`）

**`_workflow_jobs`（:747-784）**：
- 步驟依 `      - ` 切分；`run:` 的 regex 接受 `|`；
- `shell:` 只允許 bash；`if` 與 `continue-on-error` 仍拒；
- 步驟名稱是明示的，所以 `expected_names` 與 API steps 的對應不變。

**`REQUIRED_COMMANDS`（:39-47）與 workflow 子字串檢查（:960）**：完整的 python 指令仍以子字串存在於區塊行中，所以 19 個 required commands 都還在。

**`_command_runs`（:802-816）與 `CI_COMMAND_LOG_MISSING`（:991-997）**：GitHub 真實的區塊 log 是：

```
##[group]Run umask 0022
umask 0022
python3 …
shell: /usr/bin/bash -e {0}
##[endgroup]
```

header 不等於 command，bare 的 python echo 也沒有對應的 header，所以只算 1 次 run。

**我的 probe**（`block_log_probe.py`），把 production `_verify_ci` 套在完整的 SYNTHETIC CI 語料上，並把 friday-operator 的 log 換成真實的區塊形狀。gh 前綴與 API 純文字兩種格式都跑過：

| 情境 | 結果 |
|---|---|
| 區塊格式 positive | **PASS** |
| `_command_runs(block)` | 1 |
| 一行式（header 加 echo） | 1 |
| `umask 0022 && python` 一行式 | **0**，所以**不等價**，會被拒 |
| 區塊中缺少 python echo | `CI_COMMAND_LOG_MISSING` |
| echo 為 `python … \|\| true` | `CI_COMMAND_LOG_MISSING` |
| 同一區塊出現兩次 | `CI_COMMAND_LOG_MISSING` |

python metrics（`Ran N … OK`）與 pythonCounts 不受 umask 影響。預設 shell 是 `bash -e`，python 失敗時，後面任何一行都不會執行。

**測試確實更嚴**：以 uid 1001:1002、`--clear-groups`、`env -i` 執行，各 log 的 sha 見 §5。
- 舊 test 配新 workflow：FAIL 2，就是這兩個方法（即 Root 所述的 FAIL2）。
- 新 test 配舊 workflow：FAIL 2，同上，所以字面值確實綁定了新格式。
- 新 test 配 6 個 workflow mutant，每個都只讓方法 1 失敗（FAIL 1）：

| workflow mutant | 結果 |
|---|---|
| git_undo 改成 `umask 0077` | FAIL 1 |
| 拿掉 umask 那一行 | FAIL 1 |
| 改成 `umask 0022 && python` 一行式 | FAIL 1 |
| 改回一行式 | FAIL 1 |
| 對 marker_git 也加 umask | FAIL 1 |
| 在 umask 之前插入 `export X=1` | FAIL 1 |

- 沒有為了配合 test 的字面值而加的 comment、BASH_ENV 或 wrapper，也沒有擴大 native guard。

## 4. 原因與環境

- CI service 的 `UMask=0077` 讓 fixture 的 Git index 變成 0600，而 production 的 FF native mode policy 只接受 644／664，所以原本 ff_canonical 有 2 個 ERROR。
- 把**測試子程序**的 umask 對齊到一般開發與部署的 0022，是環境對齊，不是放寬 production guard：policy、`native_trust`、Native6 都沒有改。
- **foreign index 負例**（`test_same_bytes_foreign_index_inode_refuses_before_sealing`）所在的 test bytes 不變。Root 的 `ff3-actual-body` 以直接執行新 workflow FF body 的方式跑過 3 個 PASS，這個負例也在其中。
- **marker_git 在 0077 下本來就 PASS（5 個）**，所以不改它，這樣是最小變動。

## 5. 我自己的 focused 驗證（Cloud，`git archive 6db` 只換入這兩個 after 檔，私有目錄 `/srv/p3/rv-umask`）

| 檢查 | 結果 | log sha256 |
|---|---|---|
| `test_native_trust.py`（1001:1002） | exit 0，**Ran 51 OK** | `a6ba6652…` |
| `test_native_ci.py` | exit 0，Ran 184 OK | `2b890914…` |
| `scripts/ci/test_p3_ci.py` | exit 0，Ran 9 OK | `542478c5…` |
| `node --test podcast/tools/friday-ci-contract.test.mjs`（Node v22.22.0） | pass 3，fail 0 | `3f8ea68f…` |
| 舊 test 配新 workflow／新 test 配舊 workflow | FAIL 2／FAIL 2 | `6582fc27…`／`ae712045…` |
| 6 個 workflow mutant | 各 FAIL 1 | 0077 `2c333b43…`、無 umask `987f293b…`、&& `da5aa7c8…`、回一行 `8de8525a…`、marker `924d95dd…`、export `12d3db24…` |
| block log probe | 見 §3 | 腳本 `588e9e2b…`，log `95f7ef44…` |

- 沒有跑 typed72 與六個 suite，依指示不重跑。
- Root 的 Node 24、1001:1002、groups 為 `[]`、五組 caps 為 0、NNP 1 的 9／51／ff3 PASS 收據，我讀過 brief 內附的 JSON（`root-focused.json`），但沒有讀原始 raw 檔。
- 初次 GIT_CONFIG 診斷注入造成 `GIT_ENV_UNSAFE` 的負例，正確地被保留。

## 6. 非阻擋觀察

- **N1**：方法 1 的字面值鎖住了 `run: |`、`umask 0022` 與 python 這三行**相鄰的前綴**，但沒有鎖住 python 之後是否還有額外的行。由於 `bash -e`，加上 log parser 的精確 echo 計數與 metrics，失敗不會被遮蔽。若要更嚴，可以把整個步驟 chunk（到下一個 `      - name:`）都做精確比對。

## 7. 界線

- **不變**：Native6、SOURCE28、closure36、runtime507、service `f604`（含 77）、M1 fast body、19 個 commands、45 與 50 min。
- Root WT 6db 尚未套用；第四輪四個 job 的原件（3 success、1 fail）由 Root 保存。
- 唯一的寫入是本報告。沒有改 Root、production、tests、VM 或 metadata，也沒有派工。

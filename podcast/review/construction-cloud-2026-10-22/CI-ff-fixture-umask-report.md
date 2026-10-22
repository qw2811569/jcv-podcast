# CI step 16：FF fixture 的 index 0600（UMask 0077）— 兩檔候選（五個 block 加 F4 格式同步）

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。
- **base：** frozen `6dbfd958b15e9caa116cb55dcdbc94f8466c13f2`（tree `d335096b…`，已核實），以 `git archive` 放在私有目錄。生產工作樹沒有被覆寫。
- **沒有碰：** Root 分支、CI host、VM、metadata、Native6、SOURCE28／36／507、M1、service f604（含 UMask 0077）、native_trust 的 parser 與 guard。
- **狀態：**
  - checkpoint 1（`78913846`）：六 block 候選與原 test 衝突，已被 Root 退回。
  - **本版（checkpoint 2）：** Root 授權的兩檔候選。
  - typed_restore（72 案）仍在背景以原 PID 執行，結束後補上 raw 並交 terminal 版。

## 0. 被退回的六 block 候選（保留作歷史）

六 block 候選（workflow `99654723…`，patch 與 log 在 `raw/ci-ff-fixture-umask/rejected-six-block/`）讓 `test_native_trust.py` 的 51 個中 **2 FAIL**（:719 與 :747 的一行式字面值），**不被接受**。另外，`marker_git` 在 0077 下本來就 5 PASS，把它列入六個沒有證據支持。

## 1. 兩檔候選（相對 6db）

| 檔案 | 6db（before） | after |
|---|---|---|
| `.github/workflows/friday-operator-ci.yml` | `813bbd90be5cf48c9df08f4bdb2562d3ffe4a1ddf969fdc3822d7418ecec1618` | **`311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94`** |
| `scripts/friday-operator/test_native_trust.py` | `f33f5bd33e3210079286116ce05dab5ab5fdfa3be260f649c36f5b9f2b17ec8e` | **`066774c71b00d59fd86ea9144ebc6f6f1573894c792015f9b32766e664c62fa2`** |

- patch：`two-files-vs-6db.patch`，`+`／`-` 共 33 行。檔案放在 `raw/ci-ff-fixture-umask/{before,after}/…`，另有 `SHA256SUMS`。
- **workflow：** 只有五個 step 的 `run:` 改成 block，內容是 `umask 0022` 後接原本的字面值 `python3 -I -B scripts/friday-operator/test_native_<name>.py`。這五個是 ff_canonical、git_ff、git_undo、restore_canonical、typed_restore_canonical。
  - `marker_git` 維持原本的一行式 run；
  - 沒有新增 step、`shell`、`BASH_ENV`、wrapper 或 driver；
  - 步驟名稱與順序、19 個 commands、45 min 與 NativeBudget heredoc 都不變。
- **test_native_trust.py：** 只改兩個既有的 F4 方法中，對 workflow 格式的期待。
  - **`test_f4_policy_requires_all_fifteen_native_commands_and_operator_timeout_45`：** 這五個名稱要求**確切的** block 文字（`run: |`、`umask 0022`、原 python 一行）；其餘名稱照原樣要求一行式。
  - **`test_f4_missing_new_suite_in_log_required_list_or_workflow_refuses`：** typed step 的 bytes 更新為真實的 block 形式。`assertIn(step)` 保留；刪掉整個 typed step 後必須拒為 `CI_WORKFLOW_COMMAND_MISSING`，也保留。drop log、drop required、pythonCounts 這幾個負例的字義**完全不變**。
  - 沒有刪任何案例，沒有 skip 或 mock，也沒有用假的字面值註解去迎合斷言。
- **對 20 tests 的如實宣告：** 原 20 tests 中 **19 份 bytes 不變**，只有 `test_native_trust.py` 改變（上表前後 SHA）。這是**窄範圍的格式對齊例外**，**不能**再說「all 20 bytes unchanged」。
- **Native6 與 pins：** Native6 前後 byte 相同，見 `hashes-before.txt` 與 `hashes-after2.txt` 的差異只有這一行。runtime507 manifest（`e6cb5011…`）、NATIVE-SOURCE（`0a551f83…`）與 SOURCE.json（`6e78ef80…`）都**不包含** `test_native_trust`（grep 計數 0），所以不需要 repin。

## 2. 驗證（本 cloud 容器）

| 項目 | 結果 |
|---|---|
| `test_p3_ci.py` | 9 OK |
| `test_native_trust.py`（nonroot 1001:1002、`--clear-groups`、Node v22.22.0 在 PATH） | **51 OK**，0 skip；兩個 F4 方法都 ok（`trust-after2.log`） |
| `_command_runs` 相容性（checkpoint 1 已模擬） | block 形式計數 1；一行式 `umask && python` 計數 0 |

**workflow drift mutant**（對私有 after 的 workflow 改動後跑 trust，`wf-mutants.log`，跑完已還原並以 cmp 核實）：

| mutant | 結果 |
|---|---|
| ff 的 block 改回一行 | FAIL（方法 1） |
| restore 的 block 改回一行 | FAIL（方法 1） |
| typed 的 block 改回一行 | FAIL（方法 1 與方法 2） |
| marker_git 改成 block | FAIL（方法 1） |
| git_ff 改為 `umask 0002` | FAIL（方法 1） |
| 整個 typed step 刪除 | 15 個 fail 或 error，含方法 1、方法 2 與 G1 系列 |

- typed missing-step 的負例在 after 中仍然確實拒絕：方法 2 內含 `CI_WORKFLOW_COMMAND_MISSING` 的斷言，而且通過。
- **拿掉 umask 的 FF 反例**（checkpoint 1，`suites/ff-0077-orig`）保留：以原本的一行 body 在 0077 下執行，exit 1，`FF_MODE_POLICY_UNSUPPORTED`×2。

**suite 實測**（checkpoint 1，`suites/`）：

- **環境：** nonroot 1001:1002，`setpriv` 採用版旗標；每份 log 開頭讀回 Uid／Gid 四欄、Groups 空、五組 cap 全 0、NNP 1、Umask 0077。外層 umask 0077，body 用 workflow 實際的 run。Node 是 **v22.22.0**，不是 CI 的 24；git 2.43.0。
- **只是元件驗證**：只驗 credentials、caps、NNP 與檔案 policy，**不是** CI 證明，也**不是**真 systemd 255 sandbox。

| suite | 原 body（0077） | block body |
|---|---|---|
| ff_canonical | exit 1，2 errors | 3 OK |
| git_ff | exit 1，1 failure、7 errors | 9 OK |
| git_undo | exit 1，3 errors | 3 OK |
| restore_canonical | exit 1，5 errors | 22 OK |
| marker_git | **5 OK** | 5 OK（本版改回一行） |
| typed_restore_canonical | 未跑 | **執行中**（原 PID，沒有 `-k`，不重啟） |

- 所有失敗都是 `FF_MODE_POLICY_UNSUPPORTED`；git_ff 另有 1 個斷言，因為先遇到 mode policy 而不符。
- 多個 suite 的計數不能相加，也不能當成 unique 或 native 的覆蓋。

## 3. 界線

- 這份修訂要等 Root、Pi 與獨立 Claude 完成 exact 差分審查後，才可以套用。
- 原 6db 的四個 job 必須全部結束；新的 tree 仍要跑完整的 CI5 四個 job，不能用這裡的 focused 結果或跨版結果代替驗收。
- 這**不是**修改 native 的 mode 政策，也不採用 `BASH_ENV` 或放寬 service 作為替代。

# CI step 16：FF fixture 的 index 0600（UMask 0077）— 兩檔候選（終局）

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。
- **base：** frozen `6dbfd958b15e9caa116cb55dcdbc94f8466c13f2`（tree `d335096b…`，已核實），以 `git archive` 放在私有目錄。Root 的 6db 分支與 CI host 都沒動，生產工作樹也沒有被覆寫。
- **沒有碰：** Native6、SOURCE28／36／507、M1、service f604（含 UMask 0077）、native_trust 的 parser 與 guard。
- **歷程：**
  - checkpoint 1：`78913846`，六 block 候選，**被退回**。
  - checkpoint 2：`bd2008c1`，我自己的兩檔版本。
  - **本版：** 交付的 after 改為 **Root 整合的 exact bytes**，並附上 typed_restore 72 的終局 raw。

## 0. 被退回的六 block 候選（保留）

workflow `99654723…` 讓 `test_native_trust.py` 51 個中 2 FAIL（:719 與 :747 的一行式字面值），不被接受。`marker_git` 在 0077 下本來就 5 PASS，不需要 umask。raw 在 `rejected-six-block/`。

## 1. 交付的兩檔候選（Root 整合；本 raw 的 `after/` 與下列 hash 逐 byte 相同）

| 檔案 | 6db（before） | after（Root） |
|---|---|---|
| `.github/workflows/friday-operator-ci.yml` | `813bbd90be5cf48c9df08f4bdb2562d3ffe4a1ddf969fdc3822d7418ecec1618` | **`311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94`** |
| `scripts/friday-operator/test_native_trust.py` | `f33f5bd33e3210079286116ce05dab5ab5fdfa3be260f649c36f5b9f2b17ec8e`（blob `9ac9637`） | **`2acf7986e87103acc6c9b2432ea9cb4adf1182a940c3ca6e43c6a00777b58339`**（blob `4e141fd`） |

- patch：`two-files-vs-6db.patch`，`+`／`-` 共 30 行。我把 Root 的 diff 套在 6db 的原檔上，重建後的 sha 恰為 `2acf7986…`；Root diff 的 index 行（`9ac9637..4e141fd`）也相符。
- **workflow 的改動與我的版本逐 byte 相同：** 五個 `run: |` block，內容是 `umask 0022` 後接原本的字面值 python。這五個是 ff_canonical、git_ff、git_undo、restore_canonical、typed_restore_canonical；`marker_git` 維持一行式。
- **test_native_trust.py：** 只改兩個 F4 方法，見 patch。

**與我的版本（`066774c7…`，保留在 `alt-claude-066774c7/`）的差異：** 兩者斷言的內容相同，差別在方法 1 的 block 字面值。

| | 我的版本 | Root 的版本 |
|---|---|---|
| block 結尾 | 要求 python 那一行**以換行結束** | 以子字串比對，同一行後面可以接其他文字 |
| `.py --extra` 這種尾綴 drift | 會抓到 | **不會**抓到 |

- Root 的寫法與原 6db 的一行式斷言有相同的性質。而且這種 drift 在 release consumer 端仍會被拒：`_command_runs` 要求裸指令行完全相等，所以計數為 0，得到 `CI_COMMAND_LOG_MISSING`。因此判定為**非阻擋**；我沒有另外發一組不同的候選。
- **20 tests 的如實宣告：** 原 20 tests 中 **19 份 bytes 不變**，只有 `test_native_trust.py` 改變（`f33f5bd3…` → `2acf7986…`）。**不能**說「all 20 bytes unchanged」。
- **Native6 與 pins：** `hashes-before.txt` 與 `hashes-after-root.txt` 的差異只有這一行，Native6 不變。runtime507（`e6cb5011…`）、NATIVE-SOURCE（`0a551f83…`）與 SOURCE.json（`6e78ef80…`）都不包含 `test_native_trust`，不需要 repin。

## 2. 驗證（本 cloud 容器；Node **v22.22.0**，不是 CI 的 24；不是 CI 證明）

| 對 Root 的 exact bytes | 結果 |
|---|---|
| `test_p3_ci.py` | 9 OK |
| `test_native_trust.py`（nonroot 1001:1002、`--clear-groups`，Node 在 PATH） | **51 OK**，0 skip（`trust-rootc.log`） |
| typed step 刪除時的負例 `CI_WORKFLOW_COMMAND_MISSING` | 由方法 2 內部斷言，通過，代表確實拒絕 |

**workflow drift mutant**（`wf-mutants-rootc.log`，跑完已還原並以 cmp 核實）：

| mutant | 結果 |
|---|---|
| ff 的 block 改回一行 | FAIL |
| restore 的 block 改回一行 | FAIL |
| typed 的 block 改回一行 | FAIL（2 個） |
| marker_git 改成 block | FAIL |
| git_ff 改為 `umask 0002` | FAIL |
| ff 指令後加上 `--extra` | **通過**（見 §1 的差異說明，非阻擋） |

**拿掉 umask 的 FF 反例**（`suites/ff-0077-orig`）：以原本的一行 body 在 0077 下執行，exit 1，`FF_MODE_POLICY_UNSUPPORTED`×2。保留。

**suite 實測**（`suites/`）：
- **環境：** nonroot 1001:1002，`setpriv --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs`；每份 log 開頭讀回 Uid／Gid 四欄、Groups 空、五組 cap 全 0、NNP 1、**Umask 0077**。body 使用 workflow 實際的 run 內容。git 2.43.0。
- **只是元件驗證：** 只驗 credentials、caps、NNP 與檔案 policy，不是真 systemd 255 sandbox，也不是 CI 證明。
- **執行的 tree：** 這些 suite 在 6db 的私有 tree 中執行。該 tree 的 workflow 是被退回的六 block 版，但 tests 與 source 都與 6db 相同；typed 的 body 與 Root 候選中的 typed 兩行**完全相同**。

| suite | 原 body（0077） | block body |
|---|---|---|
| ff_canonical | exit 1，2 errors | 3 OK |
| git_ff | exit 1，1 failure、7 errors | 9 OK |
| git_undo | exit 1，3 errors | 3 OK |
| restore_canonical | exit 1，5 errors | 22 OK（36.1 s） |
| marker_git | 5 OK | 5 OK（Root 候選中維持一行式） |
| **typed_restore_canonical** | 未跑 | **exit 0，72 OK，1116.4 s**：原 PID 一次跑完，沒有 `-k`、沒有重啟（`suites/typed-0077-block/`，combined log sha `fcf1bdb3…`） |

- **typed 那棵 tree 的 source 穩定性：** 跑之前與跑完之後，27 個 `.py` 的 sha 完全相同（`typed-tree-source-{before,after}.sha`）。
- 多個 suite 的計數不能相加，也不能當成 unique 或 native 的覆蓋。

## 3. 界線

- 這份修訂要等 Root、Pi 與獨立 Claude 完成 exact 差分審查後才可套用。
- 原 6db 的四個 job 必須全部結束；新的 tree 仍要跑完整 CI5 的四個 job，不能用這裡的 focused 結果或跨版結果代替。
- 這**不是**修改 native 的 mode 政策，也不採用 `BASH_ENV` 或放寬 service。

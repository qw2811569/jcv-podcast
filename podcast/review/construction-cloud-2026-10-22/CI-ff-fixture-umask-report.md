# CI step 16：FF fixture 的 index 0600（UMask 0077）— 六個 block 候選與原 test 衝突

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。
- **base：** frozen `6dbfd958b15e9caa116cb55dcdbc94f8466c13f2`（tree `d335096b…`，已核實），以 `git archive` 放在私有目錄。
- **沒有碰：** Root 分支、CI host、VM、metadata、Native6、原 20 tests、28／36／507、M1、service f604（含 UMask 0077）。
- **交付方式：** 生產工作樹沒有被覆寫。workflow 的 before／after 與 patch 在 `raw/ci-ff-fixture-umask/`。
- **狀態：** checkpoint。typed_restore（72 案）仍在背景完整執行，結束後再補上它的 raw。

## 1. 結論：照工單做的六個 block 候選，與不可修改的原 test 衝突（**未提交為可接受的 source**）

`test_native_trust.py`（原 20 tests 之一，必須 byte 不變）把一行式的 `run:` 寫死了：

| 行 | 內容 |
|---|---|
| `:717-719` | 對 `NATIVE_CI_SUITES[6:]`（含這六個）逐一 `assertIn(b"run: python3 -I -B scripts/friday-operator/test_native_<name>.py", raw)` |
| `:745-747` | 斷言 workflow 中存在**確切的**兩行：`- name: Native full typed restore and primitive boundary contracts` 加上一行式的 `run: python3 -I -B …typed_restore_canonical.py` |

**實跑：**

| 測試 | 6db before | 六個 block 的 after |
|---|---|---|
| `test_native_trust.py`（nonroot 1001:1002，`--clear-groups`，Node v22.22.0 在 PATH） | 51 OK | **51 個中 2 FAIL**：`test_f4_policy_requires_all_fifteen_native_commands_and_operator_timeout_45`（:719）與 `test_f4_missing_new_suite_in_log_required_list_or_workflow_refuses`（:747） |
| `test_p3_ci.py`（guard） | 9 OK | 9 OK |
| native_trust 的 `_workflow_jobs` | 21 個步驟，名稱 hash `29a9e972…` | 21 個步驟，名稱 hash 相同；兩者都含 16 個 REQUIRED_COMMANDS |

`podcast-ci.yml`（M1）沒有改。

**所以：** 在第五輪 CI 中，這個候選會在 "Native trust contracts" 那一步轉紅。依工單「不改原 tests」的界線，我**不提交**它為可接受的修正，只把它和 patch 保留在 raw，作為衝突的證據。

**其他已檢查的事實：**
- **`_command_runs`（`native_trust.py:802-816`）對 block 形式是相容的。** 以 GitHub 的 `##[group]Run umask 0022`、緊接的 script echo、再加上一行裸的 `python3 -I -B …` 的形狀模擬，計數為 1；相反地，一行式的 `umask 0022 && python3 …` 計數為 **0**，會被拒為 `CI_REQUIRED_COMMANDS`。也就是說，**唯一能通過 consumer 的形式，又被原 test 的字面值擋住**。
- **step 層級的 `shell:` 不能用：** 只允許 `bash`（`native_trust.py:774-776`，`CI_WORKFLOW_SHELL`），所以無法用自訂 shell 前置 umask。
- **前一個 step 的 umask 不會延續**到後面的 step（每個 step 都是新的 shell），所以不可行。
- 改 service 的 UMask，或改 test、改 native mode guard，都在禁止範圍內。

**有界的替代方案（都需要 Root 決定是否越過工單界線，我不擅自選擇）：**
1. **一起改 test：** 把 `test_native_trust.py:719,747` 的字面值同步改為 block 形式。但這是修改原 20 tests 之一，違反目前的界線。
2. **改 service：** service 的 UMask 改為 0022 或專為 job 設定。這違反「service f604 不動」，也是全域權限的改變。
3. **在 job 層用 `defaults.run.shell`：** `_workflow_jobs` 只檢查每個 step chunk 中的 `shell:`，job 層的 defaults 會影響所有 step，屬於擴大範圍，**不建議**。

## 2. Cloud 實測：哪些 suite 真的依賴 umask

**環境：**
- **不是** CI，**沒有** systemd 255 sandbox。這裡只驗證 credentials、caps、NNP 與檔案 policy 這幾個元件。
- 以 nonroot uid／gid 1001／1002 執行，`setpriv --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs`，與採用版旗標相同。每份 log 開頭都讀回實際狀態：Uid／Gid 四欄、Groups 空、五組 cap 全 0、NNP 1、Umask。
- 外層 umask 是 0077，與 service 相同；body 則用 workflow 實際的 run 內容。
- Node 是 **v22.22.0**，不是 CI 的 24；git 2.43.0。

| suite | 原 body（0077） | 六 block body（先 `umask 0022`） | 失敗原因 |
|---|---|---|---|
| ff_canonical | **exit 1**，3 個中 2 errors | exit 0，3 OK | `FF_MODE_POLICY_UNSUPPORTED`×2，與 Root 的重現一致 |
| git_ff | **exit 1**，9 個中 1 failure、7 errors | exit 0，9 OK | 8 個 `FF_MODE_POLICY_UNSUPPORTED`；另有 1 個斷言預期 `FF_MANIFEST_REF_INVALID`，實際卻先遇到 `FF_MODE_POLICY_UNSUPPORTED` |
| git_undo | **exit 1**，3 errors | exit 0，3 OK | `FF_MODE_POLICY_UNSUPPORTED`×3 |
| marker_git | exit 0，**5 OK** | exit 0，5 OK | **不依賴 umask** |
| restore_canonical | **exit 1**，22 個中 5 errors | exit 0，22 OK（36.1 s） | `FF_MODE_POLICY_UNSUPPORTED`×5 |
| typed_restore_canonical | （未跑原 body） | **執行中**，結束後補 | — |

- **工單 scope 的更正：** `marker_git` 在 0077 下本來就通過，所以把它列入六個 block **沒有證據支持**。若日後採用任何 umask 修正，這一個可以不納入。
- typed 的結果出來後，才知道它是否依賴 umask。
- 原本的負例（例如 foreign same-bytes inode）在 block 形式下仍然通過，**沒有被刪除**。ff 的 3 個 case 名稱都在 log 中。
- 多個 suite 的通過數不能相加，也不能當成 unique 或 native 的覆蓋。

## 3. 待補（終局）

- typed_restore 的完整 raw，以原 PID 一次跑完、沒有使用 `-k`。
- source6 與原 20 tests 在執行前後的 hash。

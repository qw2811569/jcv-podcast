# 獨立跨 family 窄複審：CI cleanup reserve（`04b52be` → `c685c1a`）

## 判定：**CI_CLEANUP_RESERVE_ACCEPT**（只簽這份 source 差分）

這次只接受 source 差分。以下都**不在**這次接受範圍內：
- native、staging、formal；
- 同版 CI、loaded50 實跑；
- G1／F6／C1 設計（不重開）；
- F5-C1 source（仍由作者實作）。

## 1. Exact subject

- **審查者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。Root 與 Pi 是 OpenAI。
- **commit：** `c685c1a876fd7ee4a7ff3c9445d440a21384dee4`，parent 為 `04b52be4ceb53349107930553c1ab79ef073d786`。
- **四個 source 檔的 blob** 都與 Root 給的 diff index 行一致，`+`／`-` 共 20 行：

| 檔案 | 修改前 blob | 修改後 blob |
|---|---|---|
| `.github/workflows/friday-operator-ci.yml` | `aadc20e` | `783d611` |
| `scripts/ci/test_p3_ci.py` | `db67863` | `26012e1` |
| `scripts/friday-operator/native_trust.py` | `c7bbe94` | `58681b5` |
| `scripts/friday-operator/test_native_trust.py` | `7f6834c` | `9ac9637` |

- **修改後各檔 sha256：**

| 檔案 | sha256 | 備註 |
|---|---|---|
| `friday-operator-ci.yml` | `8693a3492c60e692…` | 修改前 `b2bd3482…` |
| `native_trust.py` | `a8ab76059ee7192b…` | 修改前 `c4f41f5724b5bda3…` |
| `podcast-ci.yml` | `84715d88…` | 未改 |
| `jcv-p3-ci-runner.service` | `c9feaf5b…` | 未改，`RuntimeMaxSec=50min` |
| `p3-checkout-witness.py` | blob `8ffc2d6` | 未改 |

- **其餘五個 native 檔**與 `04b52be` 相同：

| 檔案 | sha256 前綴 |
|---|---|
| adapter | `ce844b95` |
| capture | `f6916b61` |
| entry | `001ab927` |
| systemd | `9de4ced5` |
| transaction | `9c4e919e` |

- **Root 證據**：同一 commit 下的 `r2-b1b2-20261022/CI-cleanup-reserve-{before,root-after}.json` 與兩份 raw log。
  - 我實算的 raw log sha256 為 `cf90d84b…`（trust，`Ran 51 … OK`）與 `f1d3cbb2…`（p3_ci，`Ran 9 … OK`），與收據相符。
  - 收據中的 before／after workflow、trust、runner SHA，都與我從 git 物件算出的值一致。
  - `sourceBefore` 與 `sourceAfter` 是**測試執行前後**的 source 穩定性證明（兩者相同，`sourceStable:true`），不是改動前後的比較。改動前的值在 `before.json` 中。

## 2. 實跑（本容器，暫存 checkout，沒有 cherry-pick，跑完已清除）

| 命令 | 結果 |
|---|---|
| `test_p3_ci.py` @ `c685c1a` | `Ran 9 … OK` |
| `test_native_trust.py` @ `c685c1a`，用 `setpriv` 以非 0 的 uid 1001 執行，checkout 由該 uid 擁有 | `Ran 51 … OK`，含 `…operator_timeout_45` 與 `test_f4_timeouts_and_bypass_on_new_steps_refuse` |

- 這是我第一次以非 root 身分跑完 51 個測試並全部通過。先前在 uid 0 下的 14 個 custody 失敗，確認只是環境因素。
- **Admission guard 變異 probe**，把指定 job 的 timeout 改成 50：

| 情境 | 舊 guard（`04b52be`） | 新 guard（`c685c1a`） |
|---|---|---|
| 原 operator 50（修改前的 workflow） | **OK（漏判）** | FAILED，`50 not >= 55` |
| podcast 第三個 job 改 50 | **OK（漏判）** | FAILED |
| podcast 第一個 job 改 50 | — | FAILED |
| operator 改 50 | — | FAILED |
| `c685c1a` 原樣 | OK | OK |

  Root 說的「舊 admission 只檢查 podcast 的第一個 job」得到重現，新版 guard 已修正。

## 3. 逐點核對

1. **Budget：** runner 的 `RuntimeMaxSec=50min` 沒變。四個 job 都是 45 分鐘：podcast 三個（`podcast-ci.yml` 第 46、113、143 行）加 operator 一個（第 35 行）。每個 job 都留 5 分鐘清場。
2. **Workflow 只改一行**（第 35 行）。steps、指令、checkout、M1 fast body（在 `podcast-ci.yml`，未改）、G1 witness producer 都沒變，所以 19 個 commands、各 suite 與 raw witness 的綁定不受影響。
3. **Trust consumer**（`native_trust.py:761`）：四個 `REQUIRED_JOBS` 都改為要求 45。`_workflow_jobs` 其餘邏輯（bypass、steps、shell）沒變。
   - 負例 operator 20、49、50 與「其他 job 改 50」都被拒，錯誤碼為 `CI_WORKFLOW_TIMEOUT`。
   - 原本把 operator 45 當負例，現在 45 是正例，所以改成 operator 50，語義正確。
   - `continue-on-error`／`if` bypass 的負例保留。
4. **Admission**（`test_p3_ci.py:47-53`）：改為對兩份 workflow 的所有 job 級 `timeout-minutes`（4 格縮排）取最大值，再要求 runtime ≥ 最大值 + 5。
   - step 級縮排不會被誤抓。
   - 若完全找不到，`max()` 會拋錯，仍是 fail-closed。
5. **其餘保持不動：** runner unit、`p3-runner-readback`（50min 斷言）、VM／controller 都沒動。收據中 `vmOrControllerChanges:false`，與 diff 相符。

## 4. 非阻擋觀察

- **N1：** trust 用 `re.search` 檢查「存在一行 45」。如果同一個 job 裡同時寫了 45 與 50 兩行，這個檢查不會發現。
  - 但 YAML 重複鍵本身就會被 GitHub 拒絕或覆寫，而且這是既有寫法，不是這次差分引入的。
  - 新的 admission guard 用 `findall` 取最大值，正好能抓到這種情況。
- **N2：** 把 operator 從 50 縮到 45，若真實 loaded 情境下的 operator job 執行超過 45 分鐘，就會 timeout。實際耗時要等同版 CI 才知道，現在不能推論。

## 5. Pending

同 tree 的四個 CI job 實跑與 raw log、loaded50、native、F5-C1 實作與複審。缺少這些只是 pending，不構成 source 缺陷。

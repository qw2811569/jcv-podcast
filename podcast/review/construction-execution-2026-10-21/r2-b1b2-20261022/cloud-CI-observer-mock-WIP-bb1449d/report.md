# CI operator 第 14 步：owner observer 測試的 group fixture 修正

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。
- **before：** frozen `19d9da8610152a845991db1d6875d6239f261cb4`（tree `387bc90c…`，已核實）的 `scripts/friday-operator/test_native_owner_observer.py`，以 `git archive` 放在私有目錄。
- **只改這一個測試檔。** exact bytes 放在 `raw/ci-observer-groups/{before,after}/…`，另附 `test-vs-19d.patch`。
  - **沒有**改 production；Native6、SOURCE28、`NATIVE-SOURCE.json`、workflow 與 pins 都 byte 相同（`tree-diff.txt` 只有這一行）；
  - 沒有碰 Root 分支、CI、VM、runner 或 systemd。
- **回滾：** 換回 19d 原本的 bytes 即可。

## 1. 因果

1. `dispatch()`（19d `:247`）先斷言**測試行程自己**的 `os.getgroups()==[]`，才呼叫真的 `_main`。
2. CI 使用者 jcvp3ci（995:986）以一般 python 執行，帶有 supplementary primary group，而且沒有權限清空。
3. 所以 dispatch 的 5 個 case（正例 1 個，加上惡意 payload 4 個 subtest）在前置斷言就失敗，這是 fixture 的前提不成立，並不是 production 有問題。
4. production 的守門本身都是正確的，**沒有放寬**：
   - `_observer_child`（`native_systemd.py:2546`）在 groups 非空時拒為 `PRIVILEGE_FAILURE`；
   - root 版的 `observe_owner_units` 以真的 `os.setgroups([])` 降權（`:2579`）。

## 2. 修正（只動 fixture；patch +18／−5）

| 檔案 | sha256 | blob |
|---|---|---|
| 19d 原件 | `df33666792729a6cd262bcc36e02f3ba33a21fc31c192798fe4614d7f19efb41` | `234a2e5` |
| after | `53680e149c7346e5cc159e0ce061afc5ec8e1b51c0681314dae701c52c92a733` | `f01cfc0` |

1. **`dispatch(payload, bus, groups=())`：** 在原有的 context 中，多加一個 `mock.patch.object(systemd.os,"getgroups",return_value=list(groups))`，也就是 child 讀到的 supplementary group 清單成為明示的 unit 輸入，預設為空。
   - docstring 標明 `SYNTHETIC_BUS_AND_GROUP_FACTS`，並寫明不宣稱 kernel 的 groups 已被清空。
   - 這個 patch 只在 dispatch 的 `with` 範圍內有效。在這條路徑上，`os.getgroups` 只會被 `_observer_child` 讀取；`_validate` 與 `_absent_allowance` 都不讀它。
2. **拿掉前置斷言中的 `os.getgroups()==[]`**，因為它已改成明示的 unit 輸入。其餘實體前提都保留：真 uid 非 0、`realpath(home)==home`、home 屬於自己。
3. **新增 `test_c1_sealed_dispatch_refuses_supplementary_groups_before_any_bus`：** 透過同一個 `_main`，以 `[pw_gid]`、`[0]`、`[pw_gid,4242]` 三組 groups 呼叫，每組都必須得到 `(70, {"error":"PRIVILEGE_FAILURE"}, [])`，也就是沒有建立任何 bus。
4. **結尾摘要行**的標籤從 `SYNTHETIC_BUS_ONLY` 改為 `SYNTHETIC_BUS_AND_GROUP_FACTS`。我查過 19d，沒有任何 parser 讀取這個字串（`git grep`）。

**保留為真的部分：** memfd 與 source SHA、stdin、真的 `_main`、observer 的 schema gate、`_main` 中 strict 的 `_validate`（account／home）與 `BAD_HOME` 檢查、`_observer_child` 的 uid／gid／env 檢查、`_canonical_observation`、parent validator、真 uid／gid、pwd 與實體 home。原本的正例（empty 或 approved allowance）以及四個惡意 wire 的 case 都沒有改。

## 3. 實證（本 cloud 容器，`raw/ci-observer-groups/cases/*`）

**帳號：** 兩個只存在於容器內的測試帳號，各自有實體 home：

| 帳號 | uid:gid | home |
|---|---|---|
| `ciu` | 1001:1002 | `/srv/obs/home1001` |
| `ci995` | 995:986（同 CI 的數值） | `/srv/obs/home995` |

- 兩個 home 都是 0700，屬於該 uid。我沒有使用 65534，因為 nobody 的 home 是 `/nonexistent`，不符合實體 home 的前提，所以改用與 CI 相同的 995:986。
- **執行方式：** `setpriv --reuid --regid` 搭配 `--groups=<gid>`（模擬 CI 帶 supplementary 的情況）或 `--clear-groups`，再執行 `--reset-env /usr/bin/env HOME=<home> PATH=/usr/bin:/bin /usr/bin/python3 -I -B scripts/friday-operator/test_native_owner_observer.py`。Python 版本為 3.13。
- 每個 case 的 argv、identity、stdout、stderr、結果與 hash 都在 raw 中。

| case | identity（實際） | 結果 |
|---|---|---|
| before 1001，inherit | uid 1001，gid 1002，groups [1002] | **21 個中 5 failures**，與 CI 相同 |
| before 1001，clear | groups [] | 21 OK |
| before 995，inherit | uid 995，gid 986，groups [986] | **21 個中 5 failures** |
| after 1001，inherit／clear | — | **22 OK**／22 OK，0 skip |
| after 995，inherit／clear | — | **22 OK**／22 OK，0 skip |

**mutation**（只在私有副本中，以 1001 inherit 執行，diff 檔在 `mutants/`）：

| mutant | 結果 |
|---|---|
| production 拿掉 `_observer_child` 的 `or os.getgroups()` | 新的 groups 負例 **3 個 subtest 全 FAIL** |
| production schema gate 接受 legacy 四鍵 payload 與多餘的鍵 | legacy four-key 與 extra key 兩個 subtest **FAIL** |
| production 的 `BAD_HOME` 檢查改為一律失敗（證明 strict 的 account／home 驗證確實在 dispatch 路徑上） | **6 FAIL** |
| 測試拿掉 groups seam | 正例 **FAIL**（等同 before 的情況） |

**不變的項目：**
- 測試前後 `/etc/passwd` 與 `/etc/group` 的 hash 相同。測試帳號是在量測開始之前建立的，量測期間沒有改任何帳號、權限、service 或設定。
- Native6（systemd `20e345f3`、trust `a8ab7605` 等）、`SOURCE.json`（`6e78ef80…`）與 `NATIVE-SOURCE.json`（`0a551f83…`）前後 byte 相同。

## 4. 需宣告的變更與未完成

- **這個檔的測試數由 21 變為 22，sha256 也改變。** 它在 19d 中只以指令字串出現（workflow `:129`、`native_trust.py:45`、`test_native_trust.py:724,770`），沒有內容 pin。CI 是否以測試數做 count 綁定，由 Root 在整合時確認。
- 其他 19 個 suite 的範圍不變；我沒有重跑 20 個 suite，也沒有重跑 Node。
- 下一輪完整 CI 由 Root 在目前 4 個 job 結束後安排。這份修正**不代表** native 或 CI 已經通過。

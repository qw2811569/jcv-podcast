# 既有 raw 回收：獨立審 79be2a1（P3 real groups source c2bd293 與 operator）

**性質**：只是把當時已留存的檔案原樣複製過來。**沒有重跑**任何測試，也沒有重建任何輸出。79be2a1 報告的內容不變。

**共同條件**：
- 樹：`git archive 19d9da8`，只換入 c2bd293 的 3 個 after 檔（unit `f604009b…`、workflow `813bbd90…`、`test_p3_ci.py` `3bce63ca…`）。
- 位置：`/tmp/claude-0/rgi/tree`（root 執行），以及其副本 `/srv/p3/rv-rgi`（chown 1001:1002，給 nonroot 執行用）。

**stdout 與 stderr 是合併的**：每個 log 都以 `> log 2>&1` 產生，所以沒有分開的 stdout 或 stderr 檔。

## 各檔來源

| 檔案 | 實際 argv 與身分 | 結果 |
|---|---|---|
| `test_p3_ci.log` | cwd 為 tree；`python3 -I -B scripts/ci/test_p3_ci.py`；身分 root（uid 0，Cloud 容器） | exit 0，Ran 9 OK（預設 verbosity，只有點與摘要） |
| `test_native_trust.first-attempt-EACCES.log` | `setpriv --reuid=1001 --regid=1002 --clear-groups env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8 /usr/bin/python3 -I -B /tmp/claude-0/rgi/tree/scripts/friday-operator/test_native_trust.py`（cwd /tmp） | exit 2，Permission denied：`/tmp/claude-0` 是 0700。這是負例，保留原樣 |
| `test_native_trust.log` | 同上，但路徑改為 `/srv/p3/rv-rgi/scripts/friday-operator/test_native_trust.py` | exit 0，Ran 51 OK |
| `test_native_ci.log` | 同上，執行 `/srv/p3/rv-rgi/scripts/friday-operator/test_native_ci.py` | exit 0，Ran 184 OK |
| `friday-ci-contract.node.log` | cwd 為 tree；`/opt/node22/bin/node --test podcast/tools/friday-ci-contract.test.mjs`；Node v22.22.0；身分 root | exit 0，pass 3，fail 0 |
| `budget_step_extracted.py` | 從 after workflow 抽出的 heredoc（`compile()` 用的輸入） | compile 的成功輸出當時只印在終端（`heredoc compiles, lines 132`），**沒有留存檔案** |
| `offline8-runner.py`、`offline8-SYNTHETIC-prepared-summary.json` | offline 8 的 runner 與 SYNTHETIC 輸入；指令為 `python3 -I -B run_offline.py`（cwd `/tmp/claude-0/op`，身分 root） | 見下方 missing 說明 |

**node 與 setpriv 的版本**：Node v22.22.0（`/opt/node22/bin/node`），setpriv 來自 util-linux 2.39.3，python 為 `/usr/bin/python3`。

## Missing（如實說明，不重建）

- **offline 8 的完整 stdout 與 stderr**：當時以 `2>&1 | tail -16` 直接輸出到終端，**沒有存檔**。終端顯示 Ran 8 tests、OK，packet 的 delta key 為 `['p3-parallel-bundle','startup-script']`，`startup` 中 OLD 計數為 0（SYNTHETIC）。這只是轉述，不是 raw。
- **operator 與 safety tests 重建檔的 sha**：當時以 sha256sum 驗證，得到 `44bd8be3…` 與 `bf6895a0…`，與 brief 相同。這兩個檔是 brief 的內容，本目錄**不收錄**。
- **作者 16 個 sim case**：是直接以 Git 讀取 c2bd293 的 raw，沒有本地輸出。

`SHA256SUMS` 涵蓋本目錄所有檔案，不含它自己。

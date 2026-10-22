# 既有 raw 回收：獨立審 f84c8aa（五個 suite 的 umask 0022 與 F4 格式對齊）

**性質**：只把當時已留存的檔案原樣複製過來，**沒有重跑或重建**任何輸出。f84c8aa 報告不變。Root 的候選仍是 workflow `311807dc…` 與 `test_native_trust.py` `2acf7986…`。

**樹**：`git archive 6dbfd958b15e9caa116cb55dcdbc94f8466c13f2` 展開到 `/srv/p3/rv-umask`，只換入兩個重建的 after 檔，兩者的 full SHA 都與候選相符。整棵樹 chown 1001:1002。

**身分與 env**：以 `setpriv --reuid=1001 --regid=1002 --clear-groups env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8` 執行，cwd 為 `/tmp`；Node 的 cwd 為 tree。

**版本**：Python 3.13.16（`/usr/bin/python3`）、Node v22.22.0（`/opt/node22/bin/node`）、git 2.43.0。Cloud 容器，Linux 6.18.44。這不是 CI host。

**輸出格式**：每個 log 都以 `> log 2>&1` 產生（probe 是 `2>&1 | tee`），stdout 與 stderr 合併，**沒有**分開的檔案。

## 各檔來源

| 檔案 | argv（接在上述 setpriv/env 前綴之後） | 結果 |
|---|---|---|
| `test_native_trust.log` | `/usr/bin/python3 -I -B /srv/p3/rv-umask/scripts/friday-operator/test_native_trust.py` | exit 0，Ran 51 OK |
| `test_native_ci.log` | `… /scripts/friday-operator/test_native_ci.py` | exit 0，Ran 184 OK |
| `test_p3_ci.log` | `… /scripts/ci/test_p3_ci.py` | exit 0，Ran 9 OK |
| `contract.log` | cwd 為 tree，`/opt/node22/bin/node --test podcast/tools/friday-ci-contract.test.mjs` | exit 0，pass 3，fail 0 |
| `oldtest-newwf.log` | 同 trust 指令；tree 中放 before test `f33f5bd3…` 與 after workflow | exit 1，FAIL 2（兩個 F4 方法） |
| `newtest-oldwf.log` | 同上；放 after test 與 before workflow `813bbd90…` | exit 1，FAIL 2（兩個 F4 方法） |
| `mut-*.log` | 同 trust 指令；放 after test 與 `mutant-workflows/<同名>.yml` | 每個 exit 1，FAIL 1（方法 1） |
| `block_log_probe.py`、`block_log_probe.log` | `/usr/bin/python3 -I -B /srv/p3/rv-umask-out/block_log_probe.py /srv/p3/rv-umask/scripts/friday-operator/test_native_trust.py` | 見報告 §3 |

**mutant workflow**：`mutant-workflows/` 裡是當時產生並留存的輸入檔，複製時沒有修改。mutant 執行完之後，tree 已放回 after 兩檔，並以 sha 確認是 `311807dc…` 與 `2acf7986…`。

## Missing

- 每次執行的 exit code 與結果，只在當時的終端輸出中出現（見 f84c8aa 報告），**沒有**另外存成檔案。各 log 內有 unittest 的結果行。
- 重建的 after 兩檔沒有收錄在這裡。它們就是 Root 的候選 bytes，full SHA 已記在報告中。

`SHA256SUMS` 涵蓋本目錄所有檔案，不含它自己。

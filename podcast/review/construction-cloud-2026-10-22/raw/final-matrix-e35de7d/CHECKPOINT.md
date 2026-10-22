# Final matrix e35de7d：launch checkpoint（已由 `F-final-matrix-e35de7d-report.md` 與 `final-receipt.json` 取代）

- **Freeze**：`e35de7d6c688a95e5a614f61f996de4351c81c03`，tree `8eafbc1653dcaf44d37eb096f9fc6fb57409367f`。以 `--no-auto-maintenance` fetch，再 `git archive` 到新的私有目錄 `/srv/p3/final-e35de7d`。沒有合併任何作者 HEAD。
- **seal-before**：source6、20 個 tests、SOURCE28 `6e78ef80…`、NATIVE-SOURCE `0a551f83…`、runtime manifest `e6cb5011…` 全部與 Root freeze 相同；`nativeAllowed:false`、`formal:false`（`seal-before.json`）。
- **執行方式**：
  - 身分：`setpriv --reuid=1001 --regid=1002 --clear-groups`
  - 環境：`env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8`
  - 指令：在 `/tmp` 執行 `/usr/bin/python3 -I -B`
  - 20 個 suite 同時啟動（`run1.sh`）。batch 從 `2026-10-22T09:11:46Z` 開始，shell PID 314。
- **Node**：真實的 `/opt/node22/bin/node` v22.22.0，sha256 `1f3d442a…`。uid 1001 可以執行（exit 0），在上述 PATH 下解析到的就是這支。`/usr/bin/node` 不存在。沒有偽造任何 binary。

## 已完成的 19 個 suite（每個的 exit、ran、raw sha 見 `launch-receipt.json`，各 suite 的 argv 與起訖時間見 `*.meta`）

**全部 OK、exit 0**：

| Suite | ran | Suite | ran |
|---|---|---|---|
| adapter | 32 | backup_streaming | 2 |
| capture | 56 | ci | 184 |
| ff_canonical | 3 | git_ff | 9 |
| git_undo | 3 | manager | 55 |
| marker_git | 5 | owned_lease | 7 |
| owner_observer | 21 | reload_backend | 17 |
| restore_canonical | 22 | systemd | 33 |
| transaction | 31 | trust | 51 |

transaction 的 31 個包含 Node 的 `test_10`，這次是 OK。

**真 native 的 4 個失敗**：都是 Cloud 沒有真 root、也沒有 owner user manager，屬於環境因素。照實保留，沒有改成 skip。

| Suite | ran | 失敗 | 原因 |
|---|---|---|---|
| retire_activation | 14 | 1 FAIL：`NativePrivateTests.test_real_uuid_load_start_stop_cas_unlink_and_retire_exact_missing` | `1001 != 0` |
| unit_load | 11 | 1 FAIL：`NativePrivateTests.test_real_closed_memfd_load_and_retire_uuid_without_start_or_reload` | `1001 != 0` |
| unit_reference | 91 | 2 FAIL：`NativePrivateTests.test_reference_survives_start_stop_and_releases_only_owned_connection`、`StagingServicePrepNativeTests.test_staging_service_prep_ref_check_close` | `1001 != 0` |

## 仍在執行

- **typed_restore_canonical（72）**：python PID 421，uid 1001／gid 1002，屬於原 batch。不重開，也不中斷。
- **typed 跑完後**：補上 typed 的 log，做 seal-after 與首尾比對，最後交最終報告。

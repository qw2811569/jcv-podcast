# Final matrix e35de7d（Cloud author，portable 加環境缺項）

## 結論

- 20 個 suite 共 719 個測試：17 個 suite 全過，3 個 suite 共 4 個 FAIL，0 error，0 skip。
- 4 個 FAIL 都是 Cloud 沒有真 root 加 owner user manager 的 native 測試，**不是 portable 的回歸**。
- typed 72 個全部 OK，耗時 1502.555 s。
- 開跑前後 SOURCE_STABLE。

這**不是**「20 個 suite 全綠」，也不能代替 Root 的專用 CI 或 native 驗證。

## 來源 seal

- **Freeze**：`e35de7d6c688a95e5a614f61f996de4351c81c03`，tree `8eafbc1653dcaf44d37eb096f9fc6fb57409367f`，branch `p3/b3-r2-completion-20261022`。
- **取得方式**：`git fetch --no-auto-maintenance origin p3/b3-r2-completion-20261022`，再 `git archive` 到新的私有目錄 `/srv/p3/final-e35de7d`。沒有合併其他 production 變動，也沒有使用作者的舊 HEAD。
- **`seal-before.json` 與 `seal-after.json` bytes 完全相同**，sha256 皆為 `609f7f0febbc9ecccc27c2c6894d329511cd8fcfda51c255d02f5294f7d51b50`。內容：
  - source6、20 個 tests 的 hash，與 Root freeze 逐項相同；
  - SOURCE28 `6e78ef80…`、NATIVE-SOURCE `0a551f83…`、runtime manifest `e6cb5011…`；
  - SOURCE28 的 `nativeAllowed:false`、`formal:false`。
- Root 的 CI 分支沒有動，本報告與 raw 只放在作者分支 `claude/p3-r2-c1-absence-uz7ct5`。

## 執行條件

| 項目 | 設定 |
|---|---|
| 身分 | `setpriv --reuid=1001 --regid=1002 --clear-groups` |
| 環境 | `env -i PATH=/opt/node22/bin:/usr/bin:/bin HOME=/home/p3owner LANG=C.UTF-8` |
| 指令 | 在 `/tmp` 執行 `/usr/bin/python3 -I -B scripts/friday-operator/test_native_<name>.py` |
| 並行 | 20 個 suite 同時跑，typed 與 backup 都在同一批 |
| 時間 | batch 從 `2026-10-22T09:11:46Z` 到 `09:37:00Z` |

每個 suite 的完整 argv、起訖時間、exit、test sha、log sha 都在 `raw/final-matrix-e35de7d/*.meta`，彙總在 `final-receipt.json`（`eb3e5ddd…`）。

**Node**（`node.txt`）：
- 真實的 binary 是 `/opt/node22/bin/node`，版本 v22.22.0，sha256 `1f3d442a…`。
- uid 1001 可以執行。在上述 PATH 下，`command -v node` 解析到的就是這支。
- `/usr/bin/node` 不存在。沒有偽造任何 binary，也沒有放寬 Node gate。

## 結果

| suite | exit | ran | 秒 | 結果 |
|---|---|---|---|---|
| adapter | 0 | 32 | 4.4 | OK |
| backup_streaming | 0 | 2 | 12.9 | OK |
| capture | 0 | 56 | 13.2 | OK |
| ci | 0 | 184 | 21.6 | OK |
| ff_canonical | 0 | 3 | 4.1 | OK |
| git_ff | 0 | 9 | 7.3 | OK |
| git_undo | 0 | 3 | 4.0 | OK |
| manager | 0 | 55 | 0.8 | OK |
| marker_git | 0 | 5 | 1.4 | OK |
| owned_lease | 0 | 7 | 1.2 | OK |
| owner_observer | 0 | 21 | 0.2 | OK |
| reload_backend | 0 | 17 | 8.2 | OK |
| restore_canonical | 0 | 22 | 54.9 | OK |
| retire_activation | 1 | 14 | 0.2 | 1 FAIL（環境） |
| systemd | 0 | 33 | 0.1 | OK |
| transaction | 0 | 31 | 7.4 | OK，含 Node 的 `test_10` |
| trust | 0 | 51 | 3.5 | OK |
| typed_restore_canonical | 0 | 72 | **1502.6** | OK |
| unit_load | 1 | 11 | 0.1 | 1 FAIL（環境） |
| unit_reference | 1 | 91 | 19.8 | 2 FAIL（環境） |

**typed 72**：
- 原 batch 的 PID 421，09:11:54Z 開始、09:37:00Z 結束，耗時 1502.555 s。
- 沒有重跑；09:36 的存活收據見 `typed-alive-receipt-0936.json`。
- 上一輪單獨計時是 1104.674 s，這次較長，可能是 20 個 suite 並行的負載。
- log 的 sha256 是 `708a1498…`。

**backup_streaming**：2 個 OK，與 typed 及其餘 suite 並行。上一輪在 4c2679b 的 `LEASE_KERNEL_LOCK_IDENTITY` ERROR，這次沒有出現。

## 環境缺項：精確測試名稱，照實保留真失敗，沒有改 skip

這 4 個都要求真 root 降權到 owner，並有 user manager 或 staging。Cloud 是以 uid 1001 執行，所以斷言結果都是 `1001 != 0`。

| suite | 測試 |
|---|---|
| retire_activation | `NativePrivateTests.test_real_uuid_load_start_stop_cas_unlink_and_retire_exact_missing` |
| unit_load | `NativePrivateTests.test_real_closed_memfd_load_and_retire_uuid_without_start_or_reload` |
| unit_reference | `NativePrivateTests.test_reference_survives_start_stop_and_releases_only_owned_connection` |
| unit_reference | `StagingServicePrepNativeTests.test_staging_service_prep_ref_check_close` |

## 不在本報告範圍

- 原 `run-checks.py`，以及 M1、Friday、Bug45 三個 Node 入口：由 Root 的專用 CI，在同一個 tree 的四個 job 中跑。
- Root CI 第一輪的兩個 fail（fast runtime 600 s exit 124、operator workflow 的 ControlGroup interface）不在本 matrix 內，本報告不判讀。
- 真 native、staging、VM：由 Root 另外處理。
- 本輪沒有改動 production、pins 或 tests，沒有重跑 mutation，也沒有派出其他模型。

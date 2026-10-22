# P3 runner 真正清空 groups：source 實作（三個檔，相對 19d）

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。
- **依據：** 設計 `16008189` 已由 Pi（`f9d5df38…`）與另一個獨立 Cloud（`dcad8f4`）判 ACCEPT_DESIGN_NARROW_P3_REAL_GROUPS。
- **before：** frozen `19d9da8610152a845991db1d6875d6239f261cb4`，以 `git archive` 放在私有目錄。
- **交付方式：** 三個檔的 exact bytes 放在 `raw/ci-real-clear-groups-implementation/{before,after}/…`，另附 `three-files-vs-19d.patch`（137 行）。
  - **沒有**覆寫本分支工作樹的 source；
  - 沒有碰 Root 分支、CI host、metadata、VM、P1／P2；
  - Native6、原 20 tests、28／36／507、M1 fast body、19 commands、45／50 min 都沒改；
  - 也沒有採用 observer fixture。
- **回滾：** 換回 19d 這三個檔的 bytes。host 端則把 unit 換回 `c9feaf5b…`、執行 daemon-reload 並讀回（由 Root 負責）。

## 1. Exact bytes 與分區

| 檔案 | 19d（before） | after |
|---|---|---|
| `scripts/ci/jcv-p3-ci-runner.service` | `c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47` | **`f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e`**（只改 ExecStart 一行，與設計的 rootorder 檔逐 byte 相同） |
| `.github/workflows/friday-operator-ci.yml` | `d75325d73c2a37bc00626e7fd26c1cb40802e80e409615e640c84cbeb6c385dd` | `813bbd90be5cf48c9df08f4bdb2562d3ffe4a1ddf969fdc3822d7418ecec1618`（只改 operator budget 步驟的 heredoc） |
| `scripts/ci/test_p3_ci.py` | `103e4d6911a15517ac70e0cbf65f5896ce98a8932249c41c829eda95b8b07a21` | `3bce63ca478e67dc2fdcd3cae0c63dd52713077cdcf6df8d12e9a276ee8224cb`（只擴充既有的 security guard） |

- 在私有 archive 中執行 `diff -rq before after`，結果**只有這三個檔**不同。
- Native6、`podcast-ci.yml`（M1 所在，`84715d88…`）與其他所有檔案都 byte 相同。

## 2. 改動

1. **unit：**
   - 新的一行是 `ExecStart=!/usr/bin/setpriv --reuid=jcvp3ci --regid=jcvp3ci --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs -- /opt/jcv-p3-ci/runner/bin/Runner.Listener run --once`。
   - User／Group 以及所有沙箱與資源設定不變。沒有 `+` 前綴，沒有 wrapper，也沒有設定 ambient capability。
2. **workflow operator 步驟 "Native P3 runner loaded budget and source"：** 在既有 witness 之後、同一個 Python heredoc 內，新增以下 fail-fast 檢查（都在任何長 suite 之前執行）：
   - **帳號：** `pwd.getpwnam('jcvp3ci')` 的 uid 與 gid 都不是 0。
   - **兩個 process 的身分：** 分別解析 `/proc/self/status` 與 `/proc/<MainPID>/status`，取出 Uid／Gid 的四欄（real、effective、saved、fs）、Groups、CapInh／Prm／Eff／Bnd／Amb（各必須是 16 位 hex）與 NoNewPrivs。任一欄缺漏、重複或格式不符，都 fail closed。
   - **兩者都必須滿足：** Uid 四欄等於 pwd 的 uid，Gid 四欄等於 pwd 的 gid，Groups 為空，五組 cap 全為 0，NoNewPrivs 為 1。
   - **本 process：** `os.getuid/geteuid/getgid/getegid` 等於 pwd 的值，`os.getgroups()==[]`。
   - **daemon-reload：** `Unit.NeedDaemonReload`（型別 `b`）必須是 false。
   - **實際執行的 ExecStart：** 讀 `Service.ExecStartEx`，型別必須是 `a(sasasttttuii)`（依 v255 `dbus-execute.c:1177-1206` 與 `org.freedesktop.systemd1.xml:2753`）。必須恰好一筆，且有 10 個欄位：
     - path 為 `/usr/bin/setpriv`；
     - argv **完全等於**固定清單，包含 argv0 與所有旗標；
     - flags **恰為** `['no-setuid']`（v255 `exec-util.c:470-475` 的字串表；沒有 `privileged`、`ambient` 或 `ignore-failure`）；
     - 時間戳記與 pid／code／status 都是 int；
     - pid 等於 MainPID，exit realtime 為 0（命令仍在執行中）。
   - **fragment 與 checkout 一致：** fragment 的 sha（既有的 no-follow、root-owned、無 race 的讀法）必須等於 checkout 下 `scripts/ci/jcv-p3-ci-runner.service` 的 sha。
   - **版本：** `/usr/bin/systemctl --version` 與 `/usr/bin/setpriv --version` 只取第一行（最多 200 字元），並以 regex 驗證格式；不寫死版本號。
   - **setpriv 的信任鏈：** `/usr`、`/usr/bin`、`/usr/bin/setpriv` 都以 no-follow 開啟，必須屬於 uid 0 且不可被 group 或 other 寫入。setpriv 必須是 regular file，並記錄它的 sha256。
   - **witness：** 以上事實都印在新的 `p3-runner-identity-witness/v1` 行，與既有 witness 的 MainPID／cgroup 相鄰；只含公開的身分與 cap 資訊，不印 env，也不印 secret。印完之後才逐項 assert。
   - 既有的 GetUnit（non-loading）、typed 的 RuntimeMax == 3000000000、Service.ControlGroup 與 self cgroup、active、root-owned fragment 加 drop-ins 的讀取，**都原樣保留**。
3. **`test_p3_ci.py` 的 `test_peer_mounts_and_shared_resource_ceiling`**（既有的 security guard，測試數仍是 9）：
   - 以 section 感知的方式解析**有效行**：註解行（`#`／`;`）忽略，遇到續行 `\` 就拒絕。
   - `[Service]` 中的 ExecStart 必須**恰好一筆**，且等於字面值的固定 argv；任何其他 section 都不可出現 ExecStart。User 與 Group 都必須恰好是 `jcvp3ci`。
   - 同一個測試內含 10 個 drift subtest：只有註解、重複、`+` 前綴、沒有前綴、拿掉 `--clear-groups`、拿掉 inh／ambient／bounding 任一、拿掉 NNP、User=root。每一個都必須讓 contract 失敗。
   - 期望值寫成字面值，沒有與 producer 共用可變常數。

## 3. 實跑（本 cloud 容器；**不是** CI host）

| 項目 | 結果 |
|---|---|
| `test_p3_ci.py`（before／after） | 9 OK／**9 OK** |
| `test_native_trust.py`，以 nonroot 1001:1002 加 `--clear-groups`，Node v22.22.0 在 PATH 上 | before **51 OK**／after **51 OK** |
| native_trust 的 `_workflow_jobs` 解析 operator workflow | before 與 after 都是 21 個步驟，步驟名稱的 hash 相同（`29a9e972…`）；19 個 REQUIRED_COMMANDS 中本 workflow 含 16 個（其餘 3 個在 `podcast-ci.yml`），前後相同 |

**unit mutant**（對外部的 unit 檔改動後跑 `test_p3_ci.py`，`unit-mutants.log`）：19d 原 unit、只有註解、重複、`+` 前綴、拿掉 `--clear-groups`、拿掉 inh、拿掉 ambient、拿掉 bounding、拿掉 NNP、續行、ExecStart 出現在 `[Unit]`。**11 個全部 FAILED**（9 個中 1 failure）。還原後 sha 回到 `f604009b…`，9 OK。

**budget 步驟的 consumer 模擬**（`budget-step-sim/`）：
- 我從 after workflow **原樣抽出** heredoc 的 Python（132 行），只把 `/usr/bin/busctl` 的回覆換成 v255 形狀的 SYNTHETIC 資料。
- `/proc`、pwd、`os.*`、`systemctl --version`、`setpriv --version` 與 `/usr/bin/setpriv` 的檔案都是**真的**。
- 容器內的 `jcvp3ci` 帳號是 996:995（容器分配的數值，**不是** CI 的值）。MainPID 是一個真的 `setpriv … sleep` process；job process 也真的經過 setpriv。

| case | 結果 | 失敗位置 |
|---|---|---|
| positive（job 與 MainPID 都用採用版旗標） | **PASS**。實際 witness：self 與 main 的 uid、gid 四欄都等於 996／995，groups []，五組 cap 全為 `0`×16，NNP 1；`systemd 255 (255.4-1ubuntu8.18)`；`setpriv from util-linux 2.39.3`；`/usr/bin/setpriv` 0755 uid 0，sha `62ec0120…` | — |
| job 用 `--init-groups` | FAIL | 第 119 行 groups |
| MainPID 用 `--init-groups` | FAIL | 第 119 行 |
| job 缺 caps 旗標（bounding 仍是全集） | FAIL | 第 120 行 caps |
| MainPID 缺 caps 旗標 | FAIL | 第 120 行 |
| flags 為 `privileged` | FAIL | 第 131 行 |
| flags 加上 `ignore-failure` | FAIL | 第 131 行 |
| argv 缺 `--clear-groups` | FAIL | 第 131 行 |
| argv0 不同 | FAIL | 第 131 行 |
| path 不同 | FAIL | 第 131 行 |
| 只有 9 個欄位 | FAIL | 第 130 行 |
| 兩筆命令 | FAIL | 第 128 行 |
| pid 與 MainPID 不符 | FAIL | 第 132 行 |
| 命令已結束 | FAIL | 第 132 行 |
| NeedDaemonReload=true | FAIL | 第 123 行 |
| checkout 的 unit 與 fragment 不同 | FAIL | 第 124 行 |

15 個負例全部 fail closed，而且都停在預期的那一行 assert（stderr 在 `cases/*/`）。

**primary source 的 sha：** v255 的 `dbus-execute.c`、`exec-util.c`、`dbus-service.c`、`org.freedesktop.systemd1.xml`（`primary-sources.sha256`）。

## 4. 界線與待辦

- **這是 source 與 consumer 的驗證，不是 CI 證明。** CI host 上真實的 busctl 輸出形狀、jcvp3ci 的 uid／gid、MainPID 的 `/proc` 可見性（`ProtectProc=invisible`，同一 uid 應該可見），都要等 Root 安排的實際 job 才能證明。
- Root 的本地 systemd 255 元件證明由 Root 持有，**我沒有讀過**它的原件。
- 這組改動會改變 operator workflow 的 SHA（`d75325d7…` 變成 `813bbd90…`）與 unit 的 SHA。CI host 的 metadata 指紋 CAS 與 C9 回滾，由 Root 在 idle 窗口另外準備與審查。
- 原 20 個 tests 一個 byte 都沒改。既有的 typed／source matrix 可以 byte 重用，但不能取代新樹的完整 CI。
- Pi 與獨立 review 之後，才可以套用到 source。

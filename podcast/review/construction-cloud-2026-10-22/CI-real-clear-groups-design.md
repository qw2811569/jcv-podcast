# P3 runner 真正清空 supplementary groups 的設計（只讀；未套用）

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。
- **性質：** 這是設計提案。本分支**沒有**改任何 source、workflow、unit、test 或 VM，也沒有執行 Root 的指令。
- **前一份提案：** observer 專用的 fixture（`bb1449d`）是未被接受的 WIP，保留原樣，不宣稱它有 native 效力。
- **對象：** `19d9da8` 的 `scripts/ci/jcv-p3-ci-runner.service`，sha256 `c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47`。

## 1. 根因（依 primary source）

- unit 只寫了 `User=jcvp3ci` 與 `Group=jcvp3ci`。systemd v255 的 `get_supplementary_groups()`（`exec-invoke.c:935-958`）只要有 user 且 gid≠0，就會呼叫 `initgroups(user, gid)`。這個呼叫**一定**會把 primary gid 放進 supplementary 清單，而且 unit 中沒有任何選項可以關掉它。
- 所以 job 一定是 `groups=[986]`（加上該帳號所屬的其他 group）。這與 CI 實際觀察一致。
- 兩個 native 原件都獨立要求真實的 `os.getgroups()==[]`：`native_transaction.py:171` 的 `_ff_sealed_child`，以及 `test_native_typed_restore_canonical.py:407`。只在測試端 mock 一處，無法滿足它們。
- 因此正解是讓**環境**真的提供空的 groups，而不是在測試裡模擬。

## 2. 最小 unit 提案（相對 19d 只改一行）

```diff
--- a/scripts/ci/jcv-p3-ci-runner.service
+++ b/scripts/ci/jcv-p3-ci-runner.service
@@ -6,7 +6,7 @@
 User=jcvp3ci
 Group=jcvp3ci
 WorkingDirectory=/opt/jcv-p3-ci/runner
-ExecStart=/opt/jcv-p3-ci/runner/bin/Runner.Listener run --once
+ExecStart=!/usr/bin/setpriv --reuid=jcvp3ci --regid=jcvp3ci --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs -- /opt/jcv-p3-ci/runner/bin/Runner.Listener run --once
```

| 版本 | sha256 | 備註 |
|---|---|---|
| **採用版**（Root 指定的旗標順序） | **`f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e`** | patch：`runner-unit-rootorder-vs-19d.patch` |
| 我前一版的旗標順序 | `d75c4b4d…` | 保留作歷史 |
| 不含三個 caps 旗標的最小形式 | `f5f6ce3b…` | 不採用，理由見 §7 |

- 旗標在命令列上的先後**不影響**語意。setpriv 依原始碼中固定的順序套用（§3 第 2 點），所以三個版本的差別只在 bytes。
- 所有版本的檔案都在 `raw/ci-real-clear-groups/`。

**建議加上 `--inh-caps=-all --ambient-caps=-all --bounding-set=-all` 的理由：**
- `setpriv` 為了在 `setresuid` 之後還能改 gid 與 groups，會**主動**設定 `PR_SET_KEEPCAPS` 並重新提升 capabilities（`setpriv.c` 的 main：`prctl(PR_SET_KEEPCAPS,1)`，`setresuid` 之後 "reactivate capabilities"）。
- 所以在 `execve` 之前，process 仍然持有 caps。之後之所以歸零，完全依賴 kernel 的 execve 轉換規則：Runner.Listener 沒有 file caps，`SECBIT_KEEP_CAPS` 在 execve 時一律清除（capabilities(7) 第 1185-1200、1578-1592 行）。
- setpriv 自己的 man page 也寫明：「if you are root, you probably want … `--inh-caps=-all`」。
- 三個旗標明示歸零，就不再依賴「systemd 留下的 inheritable 剛好是 0」這個隱含條件。bounding 歸零之後，即使日後被移除 NNP，job 也無法再取得任何 capability。

**不變的部分：**
- `User=`／`Group=`（systemd 仍用它們建立 `USER`／`LOGNAME`／`HOME`／`SHELL`，以及 user lookup）；
- 所有 `Environment=`、`WorkingDirectory`；
- NoNewPrivileges、ProtectSystem、ProtectHome、PrivateTmp、PrivateDevices、PrivateIPC、TemporaryFileSystem、ProtectProc、ProcSubset、ProtectKernelTunables、RestrictAddressFamilies、InaccessiblePaths、ReadWritePaths、UMask；
- `AllowedCPUs=6-7`、MemoryHigh／MemoryMax 4G、TasksMax、`Slice`、`RuntimeMaxSec=50min`、KillMode、TimeoutStopSec。

沒有通用 wrapper，沒有 `+` 前綴，也不留任何 ambient capability。

## 3. 執行順序與權限（依 primary source）

1. **systemd v255 的 `!` 前綴**（`systemd.service.xml:1398-1400`）：「exclusively alters the effect of User=, Group= and SupplementaryGroups=, i.e. only the stanzas that affect user and group credentials」。
   - 程式碼：`needs_sandboxing` 只排除 `EXEC_COMMAND_FULLY_PRIVILEGED`（也就是 `+`）。`needs_setuid` 則同時排除 `FULLY_PRIVILEGED|NO_SETUID`（`exec-invoke.c:4527-4539`）。
   - 因此用 `!` 時，所有 namespace／mount／ProtectSystem／ProtectHome／PrivateTmp／InaccessiblePaths／address families 仍然套用（`:3049-3201`、`:4543` 起）。capability bounding（`:4824-4885`）與 `PR_SET_NO_NEW_PRIVS`（`:5028`）都在 `needs_sandboxing` 內，也照樣套用。cgroup 層級的資源限制本來就與前綴無關。
   - **被略過的只有** `enforce_groups`（`:4697-4718`）與 `enforce_user` 的 `setresuid`（`:4913`）。
   - **注意：** 即使用 `!`，`get_fixed_user` 與 `initgroups` 仍會執行（`:4170-4190`）。所以 systemd 交給 setpriv 的是一個 **uid 0、帶有 initgroups 結果的 groups、NNP=1、bounding 為全集（unit 沒有設 `CapabilityBoundingSet=`）、仍在完整沙箱內**的 process。
2. **`setpriv`（util-linux 2.39.3 原始碼）實際的順序：**

| 步驟 | 動作 |
|---|---|
| 1 | `PR_SET_NO_NEW_PRIVS`（已經是 1） |
| 2 | `PR_SET_KEEPCAPS`，並提升 SETPCAP／SETUID／SETGID |
| 3 | `setresuid`（jcvp3ci），隨即重新啟用 caps |
| 4 | `setresgid`（jcvp3ci） |
| 5 | `setgroups(0)` |
| 6 | bounding 設為 −all |
| 7 | inheritable 設為 −all |
| 8 | ambient 設為 −all |
| 9 | `execvp(Runner.Listener)` |

   - **更正 brief 的描述：** 真實順序是「先 uid、再 gid、再清空 groups」，不是「先清空 groups 再 drop」。這依賴第 2 步保留下來的 CAP_SETGID，而 3 到 8 步都在 exec 之前完成。
   - **任何一步失敗**，setpriv 都會以 err 結束、**不會** exec target，所以不會以 root 身分執行 Runner，是 fail-closed。
3. **execve 之後**，Runner.Listener 沒有 file caps，所以 P′(permitted)=(0&F(i))|(F(p)&bset)|0=0，effective、ambient 也都是 0，KEEPCAPS 被清除，NNP 由子程序繼承。
4. **本地實證**（Cloud 容器，uid 0，setpriv 2.39.3；**不是** CI 主機，而且 PID 1 不是 systemd）：

| 情況 | 結果 |
|---|---|
| `--init-groups`（等同 `User=` 的行為） | `Groups: 4 1002` |
| 最小形式 | Uid／Gid 已 drop，`Groups:` 為空，CapInh／Prm／Eff／Amb 為 0，**CapBnd 仍是全集**，NoNewPrivs 1，Python `getgroups()==[]` |
| 建議形式 | 五組 cap 全為 0，Groups 空，NNP 1；`--system` 帳號 996:995 也驗過（容器配的數值，不是 CI 的 995:986） |
| 錯誤的使用者名稱 | exit 1，target 沒有被執行 |
| 非 root 執行 setpriv | `setresuid` EPERM |
| `systemd-analyze verify`（systemd 255，unit 去掉 After／Requires／Slice 這三行無法解析的依賴） | rc 0，`!` 前綴的語法被接受 |

5. **檔案存取不受影響：** `p3-install.sh:9` 把 `/srv/jcv-p3-ci` 與 `/var/lib/jcv-p3-ci` 設為 `0750 root:jcvp3ci`。存取靠的是 **egid=jcvp3ci**，這由 `--regid` 保留，所以清空 supplementary 清單不會失去存取權。帳號是 `useradd --system` 建立的，沒有其他 group。

## 4. 需要相容更新的項目（都不是 Native6／SOURCE28／507／20 tests／M1／19 commands）

| 檔案 | 是否必要 | 內容 |
|---|---|---|
| `scripts/ci/jcv-p3-ci-runner.service` | 必要 | §2 的一行 |
| `.github/workflows/friday-operator-ci.yml` 的 "Native P3 runner loaded budget and source" 步驟 | 建議（Root 負責） | 在既有的 witness 加 fail-fast：`os.getgroups()==[]`；`/proc/self/status` 的 CapInh／Prm／Eff／Amb 為 0、NoNewPrivs 1；印出 groups 與 caps。會改變 workflow 的 bytes，但不改步驟名稱或 required commands |
| `scripts/ci/test_p3_ci.py` | 建議 | `test_peer_mounts…` 加上 `assertIn` 確切的 ExecStart 行與 `User=jcvp3ci`／`Group=jcvp3ci`，讓 unit 的 drift 能被抓到。目前**沒有任何** test 斷言 ExecStart，也沒有 test 或 source 釘住 `c9feaf5b`（只有 review 原件提到） |
| `scripts/ci/p3-guest.py` 的 sandbox audit（`:136-160`） | 不改，但要知道界線 | 它以 `systemd-run --property=User=…` 執行 probe，沒有 `!`+setpriv，所以 probe 仍然帶 initgroups 的 groups。它本來就不檢查 groups，維持不變；**不能**拿它當 groups 已清空的證據 |
| `p3-runner-readback.py`、`test_p3_runner_readback.py`、`p3-install.sh`、`p3-wake.py` | 不需要改 | `install -m 0644 …/jcv-p3-ci-*.service` 會把新 unit 原樣安裝 |
| native observer 與 typed restore 等原 20 個 tests | 不需要改 | 環境真的給出 `groups=[]` 後即可通過 |

## 5. source、installed、metadata、loaded 是四件不同的事

| 層 | 是什麼 | 證據 |
|---|---|---|
| source | repo 中的 unit bytes | 不代表已安裝 |
| installed | `/etc/systemd/system/jcv-p3-ci-runner.service` 的 bytes | sha256 必須等於 §2 的 sha，由 `p3-install.sh` 或 Root 的 unit CAS 寫入 |
| metadata | Root controller 的 50 CAS 歷史 | 由 Root 負責，不在本分支 |
| loaded | `systemctl show -p FragmentPath -p DropInPaths -p NeedDaemonReload -p ExecStart` | `NeedDaemonReload=no`，ExecStart 顯示 `!`／setpriv，DropInPaths 為空 |

**native job 必須證明的事**（由既有的 budget 步驟擴充）：
- FragmentPath 檔案的 sha 等於新 unit 的 sha；
- RuntimeMax 50 min、self cgroup 在 runner 的 ControlGroup 之下；
- uid 與 gid 等於 jcvp3ci 的實際值，`getgroups()==[]`，CapInh／Prm／Eff／Amb 為 0，NoNewPrivs 1；
- 四個 job 全部完成。

**必須在 host 上 fresh 觀察、目前未觀察的值：** host 的 `systemctl --version`（是否支援 `!`）、`setpriv --version`（是否接受名稱）、jcvp3ci 實際的 uid、gid 與 group 成員。

**窗口條件：** Root 確認所有 worker 都 idle、沒有其他需求，不取消、不強制停止任何 job，然後才做 daemon-reload。這個 unit 是一次一個 job（`--once`），新 bytes 只對下一個被啟動的 runner 生效。

## 6. 回滾

把 `/etc/systemd/system/jcv-p3-ci-runner.service` 換回 `c9feaf5b…` 的 bytes（19d 原件），執行 `systemctl daemon-reload`，再讀回 FragmentPath 的 sha 與 `NeedDaemonReload=no`。source 端回滾就是把 19d 的這一行改回原樣。

## 7. Root 的本地 systemd 255 元件實證（Root 觀察，非我所跑）

Root 在開發機的 systemd 255 上，以私有 UUID unit 做了元件驗證，沒有動 CI、metadata 或 source。以下依 Root 提供的投影摘錄（原始收據為 `CI-real-groups-private-component.json`，sha256 `789641526ab4fb13d62180874ff567f7bf6a83b9bf2e0b5bd3a73e7bb1ecbf69`，由 Root 保存，我沒有讀過原件）：

| 項目 | before（一般 `User=`） | after（`!` + setpriv，採用版旗標） |
|---|---|---|
| uid／gid | 1001／1002 | 1001／1002（兩個 case 相同） |
| groups | `[4,20,24,25,29,30,44,46,105,111,1000,1001,1002]`（13 個） | `[]` |
| CapInh | `0000000000200100`（bit 8 CAP_SETPCAP、bit 21 CAP_SYS_ADMIN） | 0 |
| CapPrm／Eff／Bnd／Amb | — | 全為 0 |
| NoNewPrivs | — | 1 |
| `Cpus_allowed_list` | — | 6-7 |
| 沙箱 | — | 外部寫入 errno 30（唯讀檔案系統，ProtectSystem）；home stat errno 13（ProtectHome）；可寫入私有 /tmp |
| cgroup | — | 自己的 `system.slice/…-after.service` |

- 兩個 UUID unit 都已停止，檔案已移除。
- Root 這兩個私有 unit 的 sha（`2d0c3f54…`／`bcf78562…`）是**元件測試用的 unit**，不是 §2 的 CI runner unit（`f604009b…`）。兩者不可混為同一個檔。
- **對本設計的意義：** before 的 CapInh 不是 0，證實了「systemd 交下來的 inheritable 不一定是 0」。所以 `--inh-caps=-all` 等三個明示旗標是必要的，不能只依賴 execve 的隱含規則。最小形式因此不採用。
- Root 的初版 harness 曾錯把「after 才應成立的 CapInh=0」也拿來要求 before，原始 raw 保留不改；稽核後只對 after 套用全零的要求。這屬於 harness 範圍的更正，不影響上表。
- **仍然不是 CI 證明：** 這是開發機 kernel 與 systemd 的元件驗證。CI host 上的 installed／loaded 證明，以及四個 job 在 native 環境的 `groups=[]` 與 caps 全零，都仍待 §5 的窗口。

## 8. 界線

- 我自己沒有在真 systemd PID 1 上啟動過這個 unit。我只在本地驗了 setpriv 的語意與 unit 的語法，systemd 部分依 v255 原始碼與 man page 推論。
- Root 已在開發機 systemd 255 上完成私有 UUID 元件驗證（§7）。CI host 上的實際安裝與 loaded 證明仍未完成。
- 原 20 個 tests 與真實 FF 的檢查（`native_transaction.py:171`、`test_native_typed_restore_canonical.py:407`）全部保留原 bytes；本設計只改環境，不改任何 test 或 guard。
- observer 的 mock fixture（`bb1449d`）維持未被接受的 WIP，不再編修。
- 若 host 的 systemd 或 setpriv 版本不支援（`!` 或名稱解析），結果會是 unit 啟動失敗（fail-closed）。替代做法是改用 `--reuid=<uid> --regid=<gid>` 數字，但必須先 fresh 觀察實際值，不能預設。
- 這是 CI 環境的前置修正，**不是**放寬原測試或 production guard 的許可。

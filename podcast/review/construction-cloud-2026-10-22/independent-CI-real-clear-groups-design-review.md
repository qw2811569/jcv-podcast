# 獨立設計審：P3 runner 以 `!` 加 setpriv 真正清空 supplementary groups

## 判定：ACCEPT_DESIGN_NARROW_P3_REAL_GROUPS

- 沒有 blocking 的設計問題。
- Root 的下一步計畫裡，有一項 readback 條件需要寫明（§4 C1）。那是計畫的最小補充，不是候選 unit 的錯。
- 這**不是** CI 或 native 接受。Root 與 Pi 的審查，以及實際的第四次 CI，仍然需要。

**身分**：
- 審查者是 Anthropic Claude Code cloud session `014ssXXWA8Muu1wDgc3uyMPS`。
- 作者是另一個 Cloud session `0129dDTbMcNRnM9sQ94UCmUj`。
- 設計 commit 是 `16008189b6997ac708b0a38f5fa3f229e28bc625`，在 branch `claude/p3-b3-r2-native-source-0tu08o` 上，以唯讀方式 fetch，沒有 merge。

## 1. Exact subject

| 物件 | sha256 |
|---|---|
| Root `19d9da8` 的 `scripts/ci/jcv-p3-ci-runner.service`（用 git 讀取） | `c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47` |
| 作者的 `raw/…/jcv-p3-ci-runner.service.19d` | 同上 |
| 候選 `raw/ci-real-clear-groups/jcv-p3-ci-runner.service.rootorder` | `f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e` |

- 我自己做的 `diff -u 19d 候選`：只有第 9 行 `ExecStart=` 改成 `!/usr/bin/setpriv --reuid=jcvp3ci --regid=jcvp3ci --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs -- /opt/jcv-p3-ci/runner/bin/Runner.Listener run --once`。
- 其餘 44 行 bytes 都相同，包括 User 與 Group、所有 Environment 與 UnsetEnvironment、KillMode、TimeoutStopSec、`RuntimeMaxSec=50min`、MemoryHigh 2G 與 MemoryMax 4G、`AllowedCPUs=6-7`、Slice、CPUWeight、TasksMax、`NoNewPrivileges=yes`、ProtectSystem=strict、ProtectHome、PrivateTmp、PrivateDevices、PrivateIPC、/dev/shm、ProtectProc、ProcSubset、ProtectKernelTunables、RestrictAddressFamilies、InaccessiblePaths、ReadWritePaths、UMask。
- 沒有 `+` 前綴，沒有新增 `AmbientCapabilities` 或 `CapabilityBoundingSet`。
- Native6、20 個 tests、SOURCE28、507、workflow 都不在這次的 subject 內。

## 2. Primary source 核對（我自己抓取，sha 與作者的 `primary-sources.sha256` 相同）

| 檔案 | sha256 |
|---|---|
| util-linux v2.39.3 `sys-utils/setpriv.c` | `6a99ba14…`，相同 |
| systemd v255 `src/core/exec-invoke.c` | `33da124c…`，相同 |

1. **`!` 只略過切換身分**（`exec-invoke.c:4527-4539`）：
   - `needs_sandboxing` 只排除 `FULLY_PRIVILEGED`（`+`）；
   - `needs_setuid` 另外排除 `NO_SETUID`（`!`）。
   - 因此 bounding 的處理（`:4822` 起）、`PR_SET_NO_NEW_PRIVS`（`:5028`）與 namespace 沙箱都照常套用。
   - 只有 `enforce_groups` 與 `enforce_user` 的 setresuid 被略過（`:4697`、`:4913`）。
2. **`get_fixed_user`／`get_supplementary_groups` 不受前綴影響**（`:4170-4190`）。所以 `USER`／`LOGNAME` 仍由 `User=` 產生（`:1905-1925`），而 unit 明設的 `Environment=HOME` 會覆蓋 home。
   - setpriv 沒有 `--reset-env` 就不會動 env。我本地驗過，env 原樣傳到 target。
   - 結論是 env 保留成立。
3. **setpriv 的實際順序**（`setpriv.c:994-1060`），與我用 strace 量到的 syscall 順序完全一致：
   1. `PR_SET_NO_NEW_PRIVS`
   2. `PR_SET_KEEPCAPS`
   3. capset（提升 SETPCAP、SETUID、SETGID）
   4. `setresuid(u,u,u)`
   5. capset（重新提升）
   6. `setresgid(g,g,g)`
   7. `setgroups(0,[])`
   8. 41 次 `PR_CAPBSET_DROP`
   9. capset，`inheritable=0`
   10. 逐一 `PR_CAP_AMBIENT_LOWER`
   11. `execve`

   也就是**先 uid、再 gid、再清 groups**，這依賴 KEEPCAPS 保留下來的 CAP_SETGID。這與作者的更正相符。
4. **fail closed**：
   - NNP、keepcaps、capset、setresuid、setresgid、setgroups、bounding、inheritable 都以 `err()` 結束，`execvp` 失敗時走 `errexec`。
   - 只有 ambient 的 lower（`:1051-1053`）沒有檢查回傳值。但 ambient 永遠是 inheritable 與 permitted 的子集，而 inheritable 這一步有錯誤檢查，所以 ambient 必然為 0。
   - 任何一步失敗都不會 exec Runner，不可能以 root 執行 job。
   - setpriv 前的 root 階段只做 NSS lookup 與上述 syscall，沒有讀寫 job 內容，而且已在完整沙箱與 NNP 之下。
5. **execve 之後**：Runner.Listener 沒有 file caps，bounding 為 0，NNP 為 1，所以 P′、E′、A′ 都是 0，KEEPCAPS 在 exec 時清除。saved uid 與 saved gid 等於 jcvp3ci（`do_setresuid` 為 `setresuid(r,e,e)`，`:463`）。
6. **primary gid 存取不變**：`--regid` 設定 real、effective、saved gid 為 jcvp3ci。`0750 root:jcvp3ci` 的目錄靠 egid 存取，不需要 supplementary 清單。
7. **為什麼不能改 `/etc/group`**：`initgroups` 一定會把 primary gid 放進清單（`get_supplementary_groups` 在 `:935-958`），所以只靠移除帳號的群組成員關係，仍然會得到 `[986]`，無法得到 `[]`。只改 unit 是對的範圍。

## 3. 我自己的本地 probe

- **環境**：Cloud 容器，uid 0，util-linux 2.39.3，Linux 6.18.44。這**不是** systemd PID 1，也**不是** CI host。
- **建議旗標**（數值 1001:1002）的結果：
  - `/proc/self/status`：`Uid 1001×4`、`Gid 1002×4`、`Groups:` 為空；
  - CapInh、CapPrm、CapEff、CapBnd、CapAmb 全部為 `0000000000000000`，`NoNewPrivs 1`；
  - Python：`getresuid=(1001,1001,1001)`、`getresgid=(1002,1002,1002)`、`getgroups()==[]`；
  - target 內呼叫 `setresuid(0,0,0)` 得到 EPERM，無法回到 root。
- **錯誤名稱**（`--reuid=nosuchuser9`）：`failed to parse reuid`，exit 1，target 沒有執行。
- **strace 順序**：見 §2 第 3 點。
- 我沒有在真 systemd 上啟動這個 unit。Root 在開發機 systemd 255 的私有 UUID 元件收據（`789641526a…`），我在 Cloud 讀不到原件，只依 brief 與作者的投影：before 有 13 個 groups、CapInh `0x200100`；after 為 `[]`、五組 caps 全為 0、NNP 1、6-7、4G、50 min、沙箱 errno 30／13，私有 /tmp 隔離。這與 primary source 推論一致。元件 unit `bcf78562…` 不是候選 `f604…`。
- before 的 CapInh 不是 0，證明三個明示的 cap 旗標有必要，不能只依賴 execve 的隱含規則。

## 4. Root 下一步計畫（尚未實作）的審查

**C1（必須寫進 readback，最小補充）**：fail-fast 步驟要斷言 **real、effective、saved（以及 fs）四個欄位**都等於 `pwd.getpwnam('jcvp3ci')` 的 uid 與 gid。
- 做法可以用 `os.getresuid()`／`os.getresgid()`，或 `/proc/self/status` 的 `Uid:`、`Gid:` 四欄。
- 原因：saved uid 若殘留 0，process 不需要任何 capability、在 NNP 之下也能 `setresuid(0)` 回到 root。只檢查 `getuid()>0` 與 pw name，抓不到這種情況。
- setpriv 的設計已正確設定 saved，這一條是要讓 native 證據證明它，不是對 unit 的 finding。

**同一步驟的其他斷言，與計畫一致，接受**：
- `getgroups()==[]`；
- CapInh、CapPrm、CapEff、CapBnd、CapAmb 皆為 0，`NoNewPrivs:1`；
- 原有的 RuntimeMax 50 min、self cgroup 屬於 runner 的 ControlGroup；
- FragmentPath 指向 root 擁有、`O_NOFOLLOW` 開啟、sha 等於 checkout 中的 `scripts/ci/jcv-p3-ci-runner.service`。

**非阻擋建議**：
- **N1**：可以同時讀 `Unit.NeedDaemonReload`（`b`，必須為 false），以及 `Service.ExecStartEx`，確認 loaded 的 flags 含 `no-setuid`、argv 等於候選。理由是檔案 sha 相同不代表已經 reload。不過若沒有 reload，groups 與 caps 的效果斷言會先失敗，所以不會被誤收。
- **N2**：`test_p3_ci.py` 擴充時，除了斷言確切的 ExecStart，也可以斷言沒有 `+` 前綴，沒有 `AmbientCapabilities=` 或 `CapabilityBoundingSet=` 等放寬的設定。不需要新的 runtime helper。

**計畫中原本就該不動的部分**：M1 fast body SHA、19 個必要指令、4 個 job、45 min 與 50 min、Native6、20 tests、SOURCE28、507，都不應因這次改動而變。

**CI host 套用程序**（CAS、只改 P3 bundle unit 與 startup-script 中它的唯一 hash、所有 lane idle、不取消 job、可回滾到 `c9fe…`、TERMINATED 後自然重新開機證明）：
- 原則上同意。
- 具體的 operator 與 payload 尚未寫出，本報告不審，也不批准。

## 5. 其他檢查

- 19d 的 workflow 與 `scripts/ci` 沒有使用 `sudo`、`setcap`、`su` 或 `pkexec`，所以 bounding 歸零不會造成功能退化。原本就有 `NoNewPrivileges=yes`，job 本來就無法取得新的 privilege。
- kernel 在建立新的 user namespace 時，會重設該 namespace 內的 cap 集合，所以 Chromium 等依賴 userns 的沙箱，不受 bounding 歸零影響。
- `RestrictAddressFamilies`（seccomp）只限制 socket family。setpriv 的 NSS lookup 只用 AF_UNIX，可以通過。unit 沒有 `SystemCallFilter`，不會擋 setresuid。

## 6. 仍欠的 native 證明（不列為 source finding）

- CI host 上需要 fresh 觀察：
  - `systemctl --version` 與 `setpriv --version`；
  - jcvp3ci 實際的 uid、gid 與群組成員；
  - 名稱解析。
  名稱若無法解析，unit 會 fail closed；改用數字前必須先觀察實際值。
- 需要 installed（`/etc/systemd/system/…` 的 sha 等於 `f604…`），以及 loaded（`NeedDaemonReload=no`、ExecStart 為候選）的 persistent metadata，再加上第四次同樹 4 個 job 的完整 CI。
- 需要 job 內的 native 斷言：§4 C1 與其餘斷言，以及兩個原件獨立的 `groups==[]` 檢查實際通過。

## 7. 範圍

- 我只用 Git 唯讀讀取。primary source 從 GitHub raw 抓取，只用於比對 sha 與閱讀。
- 本地 probe 只在 Cloud 容器中以 setpriv、strace 進行，沒有動 VM、metadata、CI、Root 分支、production、tests 或 workflow，也沒有派出其他 agent。
- 唯一的寫入是本報告。

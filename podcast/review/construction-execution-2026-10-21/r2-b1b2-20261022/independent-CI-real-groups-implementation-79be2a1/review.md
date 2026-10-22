# 獨立窄審：P3 真實 groups 清空的實作（source c2bd293）與 metadata operator packet

**身分**：
- 審查者是 Anthropic Claude Code cloud session `014ssXXWA8Muu1wDgc3uyMPS`。
- source 作者是另一個 Cloud session `0129dDTbMcNRnM9sQ94UCmUj`。
- operator 由 Root 撰寫。

**範圍**：
- 我沒有看過私有 metadata、`prepared.json` 原件，或 Root 的私有收據原件。operator packet 只依公開的 SHA、Root 的 audit 與 operator 原始碼來審。
- 沒有動 VM、metadata、Root 的 source 或原 20 個 tests。

## Verdict 1：SOURCE — **ACCEPT_NARROW_SOURCE_C2BD293**

### 1.1 Exact bytes

候選 commit 為 `c2bd2935abf1a2e40db8ab6b2f8f00d151348a03`，以 native git fetch 唯讀取得。交付物在 `raw/ci-real-clear-groups-implementation/{before,after}/`。before 三個檔與 `19d9da8` 用 git 讀出的同路徑 bytes 完全相同。

| 檔案 | before（= 19d） | after |
|---|---|---|
| `scripts/ci/jcv-p3-ci-runner.service` | `c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47` | **`f604009b2473c477d8725f285dd3f05f40b163128b887577347f00c74d24a47e`**，與先前設計審查的候選 byte 相同 |
| `.github/workflows/friday-operator-ci.yml` | `d75325d73c2a37bc00626e7fd26c1cb40802e80e409615e640c84cbeb6c385dd` | **`813bbd90be5cf48c9df08f4bdb2562d3ffe4a1ddf969fdc3822d7418ecec1618`** |
| `scripts/ci/test_p3_ci.py` | `103e4d6911a15517ac70e0cbf65f5896ce98a8932249c41c829eda95b8b07a21` | **`3bce63ca478e67dc2fdcd3cae0c63dd52713077cdcf6df8d12e9a276ee8224cb`** |

作者分支的 tree 本身與 19d 差異很大。我只審交付的 before/after，沒有 merge，也沒有使用作者的 tree。

### 1.2 Diff 核對

**unit**：只有 ExecStart 這一行，內容與已接受的設計（`independent-CI-real-clear-groups-design-review.md`）相同。真正的 setpriv 帶來 `groups==[]`、五組 caps 為 0、NNP 1，sandbox 與資源限制全部保留。

**workflow**：只在既有的「Native P3 runner loaded budget and source」heredoc 末尾加入一段。步驟名稱、`timeout-minutes`、19 個必要指令與其他 job 都不變。新增內容逐項核對如下：
- **身分**：
  - 用 `pwd.getpwnam('jcvp3ci')` 取得 uid 與 gid，且兩者都大於 0；
  - 讀 `/proc/self/status` 與 `/proc/<MainPID>/status`：Uid 與 Gid 都是四欄，各欄等於 jcvp3ci，`Groups` 為空，CapInh、CapPrm、CapEff、CapBnd、CapAmb 都等於 16 個 0，`NoNewPrivs == 1`；
  - `os.getuid/geteuid/getgid/getegid/getgroups` 精確相等。
  - 這已經涵蓋我在設計審查要求的 C1（saved 與 fs 欄位）。
- **loaded**：
  - `Unit.NeedDaemonReload` 必須是 `b` 型別且為 False；
  - `Service.ExecStartEx`，型別 `a(sasasttttuii)`，必須只有 1 筆、有 10 個欄位，path 為 `/usr/bin/setpriv`，argv 等於固定的 12 項，flags 精確等於 `['no-setuid']`，`[7]==MainPID`（exec 的 pid），`[5]==0`（仍在執行）。
  - 我用 systemd v255 原始碼核對：欄位順序見 `dbus-execute.c:1181-1204`；`!` 對應 `EXEC_COMMAND_NO_SETUID`，字串為 `"no-setuid"`，見 `exec-util.c:470-476`，與實作一致。
- **binary 與 fragment**：
  - `/usr`、`/usr/bin`、`/usr/bin/setpriv` 以 `O_NOFOLLOW` 開啟，必須屬於 root、不可被 group 或 other 寫入，記錄 sha；
  - fragment 列（既有的 root-owned 與 O_NOFOLLOW 檢查）的 sha 必須等於 checkout 中的 `scripts/ci/jcv-p3-ci-runner.service`；
  - systemctl 與 setpriv 的版本字串格式也有斷言。
- 所有斷言在印出 witness 之後立刻執行，fail-fast，任何 suite 都在它之後。

**test**：`test_peer_mounts_and_shared_resource_ceiling` 用一個小型 unit 解析器（忽略註解，拒絕續行），斷言 `[Service]` 只有一個 ExecStart、它等於固定的字串，以及 `User=` 與 `Group=` 都是 jcvp3ci。另外有 10 個 mutant 都必須讓斷言失敗：只留註解、重複、`+`、無前綴、少 `--clear-groups`、少 inh、少 ambient、少 bounding、少 NNP、`User=root`。

### 1.3 我自己的 focused 驗證（Cloud；19d 的 git archive 只換入這 3 個 after 檔）

| 檢查 | 結果 | log sha256 |
|---|---|---|
| 抽出 heredoc 並 `compile()` | 可編譯，132 行。與作者 `budget-step-sim/budget_step.py` 只差檔尾的換行 | — |
| `python3 -I -B scripts/ci/test_p3_ci.py` | exit 0，Ran 9 OK | `b1e2df9b…` |
| `test_native_trust.py`（uid 1001:1002、`--clear-groups`、`env -i`） | exit 0，**Ran 51 OK** | `b34ce7fd…` |
| `test_native_ci.py`（同上） | exit 0，Ran 184 OK | `a6386767…` |
| `node --test podcast/tools/friday-ci-contract.test.mjs`（Node v22.22.0） | pass 3，fail 0 | `45d1f053…` |

- **作者的 16 個 budget-step sim case**（以 Git 讀取）：positive 印出 `BUDGET_STEP_PASSED`。其餘 15 個負例各自在預期的斷言行失敗：
  - initgroups 與 minimal-bounding（job 端或 main 端）在 119／120 行；
  - need-reload 在 123 行；
  - checkout-drift 在 124 行；
  - two-commands 在 128 行；
  - 9 個欄位在 130 行；
  - argv、argv0、path、flags 為 privileged 或 ignore 在 131 行；
  - pid-mismatch 與 exited 在 132 行。
- 這些 case 中，bus 的回覆是 SYNTHETIC，`/proc`、pwd、setpriv、systemctl 是真的。這**不是** native CI。

### 1.4 非阻擋觀察

- **N1**：既有步驟只斷言 `DropInPaths` 是 list，並記錄各 drop-in 的 sha，沒有要求它是 `[]`。新的 ExecStartEx 檢查已經讓 drop-in 無法改寫 ExecStart 而不被發現，但 drop-in 仍可能改到 sandbox 的屬性。若要讓「loaded 等於 checkout」更完整，可以再加 `dropins == []`。這是既有行為，不屬於本次交付的主張。
- **N2**：setpriv 的 sha 只是 witness，沒有釘住，這在設計範圍內。效果已直接由 groups、caps 與 NNP 證明。

### 1.5 界線

- source 已接受，**不等於** installed、loaded 或 native CI。
- Native6、20 tests、SOURCE28、closure36、runtime507、M1 fast body、19 個 commands、45 與 50 min，都不在此 diff 內，也沒有被改動。

## Verdict 2：METADATA_OPERATOR — **ACCEPT_EXACT_METADATA_OPERATOR_PACKET**

### 2.1 Exact bytes

| 物件 | sha256 |
|---|---|
| operator `CI-real-groups-metadata-operator.py` | **`44bd8be35f3ff5559beb68d0db2b814e8aaa73ea67bd1750dad14796bced69f2`**。我依指定內容逐 byte 重建，sha 相同 |
| prepared（root 0700／0600，306031 bytes；私有，未讀） | **`851d8a73b33ffe4b412f3fbed92b1b85eee2e5ed93db78ba28aa9e4a487306c1`** |
| prepared summary | `9646fb4b…` |
| exact packet audit | `420701b2…` |
| safety tests | `bf6895a05aa906866232d9e7f7fac8ed01702c1bf37d983dc4e6c1ce63ffb64a`，重建後 sha 相同 |
| Root 的 safety log | `c9170c7d…`，8 OK |
| readonly witness helper | `d9c74f7c940af92fb13074d9f85f5049bd50fae8d4891a3dd5d31ef007893823`，與 prepared 的 `externalReadHelperSha256` 一致 |
| 候選 unit | `f604009b…`；舊的是 `c9feaf5b…` |

### 2.2 程式碼核對（逐路徑）

- **packet()**：
  - 候選 sha 必須是 NEW；bundle 的 key 必須恰好是 8 個 MEMBERS；
  - 原 unit 的 sha 必須是 OLD，且 OLD_EXEC 恰好出現一次；候選必須等於原檔只替換該行；
  - 其他 7 個 member 解碼後的 bytes 不變；
  - startup-script 中舊 bundle hash 恰好出現一次，並換成新 hash；
  - 變動的 key 只能是 `{p3-parallel-bundle, startup-script}`。
  - 這與公開 summary 的逐 key 前後 SHA 一致：只有這兩個 key 改變，其餘 10 個 key 完全相同。audit 中 8 個 member 的前後 sha，除了 unit 以外也都相同。
- **apply 的順序**：
  1. 以 `O_NOFOLLOW` 開啟原 `wake.lock`，取 `flock(EX|NB)`，忙碌時 exit 75，不強解；
  2. describe：比對 VM 的 id、name、selfLink、machineType，沒有 serviceAccount，狀態只能是 RUNNING 或 TERMINATED，metadata 不可有重複 key；
  3. packet；
  4. quiet(required)：沒有 HOLD；所有 repo 的 active jobs；p1 到 p4 的 demand 都必須是 list；RUNNING 時 p1 到 p4 的 native 必須齊全，`active` 必須是 bool，未知一律拒絕；
  5. 計算外部 helper 的 sha；
  6. root_read：路徑範圍、每一層 root 且不可被 group 或 other 寫、`O_NOFOLLOW`、大小上限；
  7. review JSON：verdict 為 ACCEPT，prepared sha、operator sha 都必須相符，必須恰好是 pi 與 claude 兩份，兩份報告的 sha 都必須正確；
  8. prepared 中的 before、after、外部 helper sha、fingerprint，必須全部等於當下的值；
  9. 第三輪 terminal 的 head 必須是 19d；
  10. 再 describe 一次，比對 fingerprint，然後再 quiet 一次；
  11. RUNNING 才 stop；
  12. describe 必須是 TERMINATED，且 metadata 與 fingerprint 不變，再 quiet 一次；
  13. setMetadata：帶 server fingerprint，POST 一次。412 等 HTTPError 不 retry，也不做 CLI 端的 merge。之後 readback 必須是 TERMINATED 且等於 after；
  14. 失敗時：只有在仍是 TERMINATED、且完整 metadata 等於 after 的情況下，才以當下的 fingerprint CAS 回 before。否則只記錄 preserved，外來的修改保留。
  15. 成功的收據明寫 `installedOrLoadedOrGroupsProven: False`、`fullCIAccepted: False`，VM 停在 TERMINATED，等自然的新 boot。
- **prepare**：只用 API。root_store 會建立 0700 目錄，以 `O_EXCL|O_NOFOLLOW` 寫入 0600 檔並 fsync，summary 標明 `idle: null`，不宣稱 idle。
- **setMetadata 送的是完整 items（after）**：GCE 的 setMetadata 是整組取代，所以會原樣保留其他 key。fingerprint 是 server 端的 CAS。
- **我自己的離線重跑**：
  - 用重建的 operator 與 tests，搭配 SYNTHETIC 的 before（8 個 member，unit 為 19d bytes，startup 中只有一次 bundle hash），以及 mock 的 `root_read`；
  - 8 個測試全部 OK，涵蓋 positive 只 stop 一次、寫入一次、留在 TERMINATED；11 種拒絕都在 stop 之前；412 不 retry；外來修改保留；只在完全等於 after 時 rollback；wire 用 server fingerprint 且只 POST 一次。
  - packet 的 delta 只有那兩個 key。

### 2.3 非阻擋觀察（不構成 REVISE）

- **O1**：`main()` 先呼叫 `helpers()`，執行外部的 `witness.py` 與 `wake.py` 兩個 module，之後才計算外部 helper 的 sha 並與 prepared 比對。所以一個已漂移的 helper，會在被拒之前先跑過 import 與第一次 quiet 的唯讀查詢；而且「hash 讀的 bytes」與「已執行的 bytes」之間存在 TOCTOU。
  - 任何 cloud mutation 都要等這個比對通過之後才會發生，所以不構成安全阻擋。
  - 若要再加固，可以先讀 bytes、驗 sha，再用同一份 bytes 執行。
- **O2（套用前的確認，Root 用私有原件即可回答）**：packet 只保證 startup-script 中的 bundle hash 是唯一，並且被替換。若 startup-script 另外對 member 逐一釘了 unit 的 sha（例如出現 `c9feaf5b…`），新 boot 會 fail closed，也可能影響共用 startup 的其他 lane。
  - 建議套用前在私有原件上確認 `startup-script.count(OLD) == 0`，以及 P3 沒有其他 pin。
  - 公開的 audit 寫著「exactly one old P3 bundle SHA replaced」，與此一致，但沒有明列這一點。
- **O3**：成功寫入之後，若 readback 或寫收據暫時失敗（例如 describe 的 transient 錯誤、receipt 檔已存在），except 分支會判斷 metadata 等於 after，並 rollback 回 before。這是保守的方向，結果是安全的 before 狀態，只需要重跑。
- **O4**：`root-terminal.json` 是 Root 自己寫的 gate。它之後的 `active_jobs` 與 demand 檢查，會另外獨立擋下仍在執行的 job。

### 2.4 界線

- 這是 packet 與 operator 的**碼審**。我沒有看過私有 metadata 或 `prepared.json`，並不保證私有內容與公開 SHA 之間的對應。那部分由 Root 的 `root_read` 與重新產生的 packet 核對負責。
- **尚未套用，也尚未證明**：apply 時的 locked all-lane idle、TERMINATED 與 CAS、自然的新 boot 安裝 `f604`、loaded 時 `NeedDaemonReload=no` 且 ExecStartEx 正確、job 內 groups 為 `[]`、caps 為 0、NNP 1、50 min，以及第四次同樹 4 個 job 的完整 CI。
- 也沒有正式、staging 或 native 的接受。Root 與 Pi 的審查仍然需要。

## 範圍聲明

- 我只做唯讀的 git fetch。primary source 從 GitHub raw 抓取，只用來比對與閱讀。
- 所有本地測試都在 Cloud 的私有目錄中進行。
- 沒有改 production、tests 或 workflow，沒有 merge 作者分支，沒有派出其他 agent。
- 唯一的寫入是本報告。

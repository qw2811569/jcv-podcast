# 獨立窄審：friday-operator-ci 的 ControlGroup interface 一字修正

## 判定：ACCEPT_NARROW_CI_INTERFACE

這只是 source 層的窄判定，**不是** CI 或 native 接受。新的 job 還需要實際跑過。50 分鐘 runtime 的實證、以及完整 native，都不在這次判讀範圍內，也不列為 source finding。

## Subject

- **Before**：`git show e35de7d:.github/workflows/friday-operator-ci.yml`，sha256 為 `8693a3492c60e6921733c6f297465497fc7c0a8fc7cbd8e42ed3b06bf7ff8a29`，與 Root 所列相同。
- **After**：只在 before 上把第 76 行的 `prop('Unit', 'ControlGroup', 's')` 改成 `prop('Service', 'ControlGroup', 's')`。我自己重建出的 bytes，sha256 為 `d75325d73c2a37bc00626e7fd26c1cb40802e80e409615e640c84cbeb6c385dd`，與 Root 所列相同。`diff -u` 只有這一個 hunk，-1／+1。
- **原 source 固定**：e35 的 source6、20 個 tests、SOURCE28、NATIVE-SOURCE、507 manifest 都沒有變動，也沒有重開。

## 核對

1. **interface 是否正確**
   - 在 systemd 的 D-Bus API 中，`ControlGroup` 屬於 cgroup context 的型別專屬介面，例如 `org.freedesktop.systemd1.Service`、`Slice`、`Scope`、`Socket`、`Mount`、`Swap`，不屬於 `org.freedesktop.systemd1.Unit`。
   - 實際負例 job `119739075426`（runner 96，step 5）回報 `Unknown interface … or property`，Root 在 dev 用 `dbus.service` 同點讀回：`Unit` 回 exit 1，`Service` 回 exit 0、型別 `s`、值 `/system.slice/dbus.service`。兩者互相吻合。
   - repo 自己已接受的 source 也是這樣用：e35 的 `native_systemd.py:2315` 對 `.service` 指定 `ControlGroup=("org.freedesktop.systemd1.Service", "s")`。所以這次修正是讓 workflow 對齊既有的 source 契約，不是新設計。
   - 被查詢的 unit 是 `jcv-p3-ci-runner.service`，是 service，所以 Service interface 適用。
2. **同一個 step 裡其他屬性的 interface**：`RuntimeMaxUSec`（`Service`，`t`）、`MainPID`（`Service`，`u`）、`FragmentPath`、`DropInPaths`、`ActiveState`（`Unit`）都在正確的介面上。沒有第二個同類錯誤。
3. **原檢查沒有被放寬**：
   - 仍是 `GetUnit`，不載入 unit；
   - 型別必須是 `s`；
   - `RuntimeMaxUSec == 50*60*1000000`，類型為 int；
   - `ActiveState == active`，`MainPID > 0`；
   - `cgroup` 以 `/` 開頭，且 `/proc/self/cgroup` 的 `0::` 列恰好一列，並且等於 cgroup 或位於其子樹；
   - fragment 與 drop-in 仍是 `O_NOFOLLOW` 開啟、root 擁有、不可被 group 或 other 寫、sha 與 stat signature 三重一致；
   - `timeout-minutes: 45` 不變，其餘 19 個必要指令也不變。
   - 沒有新增 env、selector、skip、clock 或 CLI。失敗時仍走 `NATIVE_READ_FAILED` 並以原 exit code 結束，fail closed。
4. **pins 與契約**：
   - workflow 的路徑和 sha 不在 `vm-runtime-manifest.json`、`SOURCE.json`、`NATIVE-SOURCE.json` 中（用 git grep 在 e35 上查，沒有命中）。
   - `native_trust._verify_ci` 拿來比對 workflow sha 的，是 CI evidence 自帶的 source rows（`CI_WORKFLOW_SOURCE_DRIFT`），不是 repo 裡固定的 pin。`test_native_trust` 也是直接讀 live 檔來組 rows。
   - `M1_FAST_SHA256` 只雜湊 `podcast-ci` 的 `fast` job body，與本 job 無關。
   - `REQUIRED_COMMANDS` 與 `CI_WORKFLOW_BYPASS` 檢查的文字都沒有被這行改到。
   - `friday-ci-contract.test.mjs` 與 `scripts/ci/test_p3_ci.py` 只斷言指令、paths 與 `timeout-minutes`，不涉及這一行。
   - 因此這次改動不需要 repin，也不會讓既有契約變紅。

## 非阻擋觀察

- **N1**：新的 workflow bytes 屬於新的 CI source。每次 run 的 evidence 會帶 `d75325d7…`，Root 回收 CI 證據時，要用新 run 的 rows，不能沿用 e35 那一輪的 workflow sha。這是流程提醒，不是 source finding。

## 範圍

我只用 Git 讀取 e35 的檔案並在本地比對 hash。沒有使用 network、VM、CI 或 dispatch，也沒有改 production、tests、pins，沒有派出其他 agent。唯一的寫入是本報告。Root 不會把它 merge 到仍在執行中的 e35 CI 來源分支。

# 獨立窄審：隔離 runtime 改用兩個 worker（`--test-concurrency=2`）

## 判定：ACCEPT_NARROW_CI_TWO_WORKERS

這只是 source 層的窄判定，**不是** CI 接受。新的真 CI 還沒跑：4 個 job，2 CPU quota、4G、Node 24，也還沒確認耗時與記憶體。這些由 Root 負責，不列為 source finding。

- **審查者**：Anthropic Claude Code cloud session `014ssXXWA8Muu1wDgc3uyMPS`。
- **實作者**：另一個 Cloud session `0129dDTbMcNRnM9sQ94UCmUj`。

## Subject（以 Git 讀取 exact bytes，不使用工作樹）

| 檔案 | before：`e35de7d` | after：`98973cdf…/raw/ci-iso-two-workers/after/podcast/tools/` |
|---|---|---|
| `test-isolated-runtime.mjs` | `0b01ab2e…`（blob `0b82dfd`） | `1257b53a4a3f6acf531cf90f067e87733454286647514ae22845bd5c2e573452` |
| `test-isolated-runtime.test.mjs` | `9bc2fc66…`（blob `d5ac725`） | `439230854519bc755279a39affd084cab91d783466ae668f4e656f72fba01dea` |

我自己做的 `diff -u`，與 Root 給的 exact delta 完全相同：
- source：+3／−1，其中兩行是註解，一行是 argv；
- test：+2／−1，其中一行是註解，一行是 argv 斷言。

## 核對

### 1. producer 到 Node consumer 的傳遞

改動只有 `runIsolatedRuntime` 中唯一的 `runner(...)` 呼叫點。argv 由 `['--test', ...group.selection]` 改為 `['--test', '--test-concurrency=2', ...group.selection]`：
- flag 放在 `--test` 之後、檔案之前，所以 Node 會把它解析成選項，不會當成檔案；
- 兩組都經過同一個呼叫點，所以兩個 child 都會帶這個 flag；
- 值是字面常數，不來自 env、CLI 或 package，也沒有新增 export。

### 2. selector 與分組沒有改

- `parseCoreSelection`、`runtimeSelection`（`test:podcast-runtime` 加上 `FIXED_EXTRA_TESTS`，並去重）、`runtimeGroups`、`WITH_WORKSPACE_TESTS` 都不變。
- `parser 接受純 node --test argv；不自行加入 flag` 這個測試，測的是 package script 的 parser。它不變，也仍然會拒絕 script 中出現 flag。新的 flag 只由 runner 加在 child argv 上，不經過 parser。

### 3. 環境、deadline、錯誤處理與清場沒有改

逐行比對，以下都不變：
- `isolatedEnvironment`，含 home、workspace、envFile、guardBin；
- `cwd`、`stdio: 'inherit'`、`shell: false`、`detached: true`、`timeout: remaining`、`killSignal: 'SIGKILL'`；
- `cleanChildGroup`（PGID）、`childExitCode`、單一總 deadline（含 setup 與 cleanup）、缺預算時回 124、結束時超過 deadline 也回 124；
- `firstFailure` 一定會拋出、`finally` 中的 `rmSync`、`main()` 只輸出 `ISOLATED_RUNTIME_*` 錯誤碼；
- `DEFAULT_TIMEOUT_MS = 600000` 與 `MAX_TIMEOUT_MS = 1800000`。

### 4. 字面值斷言能抓到退化

- 測試用的是字面值 `'--test-concurrency=2'`，不與 producer 共用常數，用 `deepEqual` 比對整條 argv（含順序與兩組的 selection），而且同一個測試還斷言 `calls === 2`。
- 我在 e35 archive 中，只換上 after 這兩個檔，用 Node v22.22.0 跑 focused：`node --test podcast/tools/test-isolated-runtime.test.mjs` 得到 **229 pass、0 fail、0 skip**，log sha256 `ac93e4f1…`。
- 我自己另做 3 個 mutant，跑完後 source 已還原，sha 仍是 `1257b53a…`：

| mutant | 結果 | log sha256 |
|---|---|---|
| 拿掉 flag | 228 pass／1 fail，`not ok 7` 即上述 wire 測試 | `3e6fd1db…` |
| `=1` | 同上 | `e0bae4c2…` |
| flag 放到檔案之後 | 同上 | `a4d5785c…` |

  三個都被抓到。Root 的 Node 24 結果（229 PASS，以及 drop-flag、flag1 兩個 mutant 都在選定 case 失敗）與此一致。mutant 只表示那一個 case 失敗，不代表整個 suite 的數字。

### 5. 失敗集合與耗時的邊界

我用 Git 讀 `98973cdf` 的 raw，自己比對：
- `iso-2cpu-env-failures.txt`（併行度 1）與 `entry-run-env-failures.txt`（併行度 2）各有 34 行，去掉編號後是**同一個集合**；
- `entry-run.log.gz` 解壓後的 sha256 是 `8308f63d…`，與作者報告相同；
- 兩組分別是 192／191／1 與 2083／2050／33，0 skip、0 todo、0 cancelled；
- elapsed 408.2 s，小於 600 s，`main()` 回 1；
- log 中沒有任何 `ISOLATED_RUNTIME_` 錯誤碼。

所以兩個 worker 沒有帶來新的失敗；這些失敗也不是全綠，是同一組環境缺項，照實保留。

## 非阻擋觀察

- **N1：serial-pinned 檔案的重疊。** e35 的 `package.json` 裡，`test:bug45` 刻意用 `--test-concurrency=1`。它的 17 個檔中有 4 個也在本 runtime 的選擇集裡：`build-cowork-brief`、`compute-verdicts`、`forecast-contract-qualifiers`、`run-podcast-delivery-job`。`test:friday-cards` 與本選擇集的重疊是 0。
  - 不過 `test:podcast-runtime` 本身從來沒有指定併行度。在 3 個以上 CPU 的機器上，Node 預設的 `availableParallelism - 1` 本來就會讓這 66 個檔併行，而且大於 2。所以把上限固定為 2，沒有引入新的風險類型。
  - 在 2 CPU affinity 下，失敗集合與 serial 完全相同，這是現有的實證。
  - 真 CI 上兩個 worker 共用同一個暫存 HOME 是否有互擾，仍由 Root 在後續驗證。這是流程提醒，不是 source finding。
- **N2**：註解寫「Node's default (availableParallelism - 1)」，與 Node 文件，以及 Root 的 Node 24 probe（預設峰值 1、明示後峰值 2）一致。

## 範圍

- 我只用 Git 讀取 exact bytes，在 `/tmp` 的 e35 archive 中跑了必要的 focused 測試與 3 個 mutant。
- 沒有重跑 7 分鐘的 runtime、20 個 suite 的 matrix、VM 或 CI；沒有 network、install 或 dispatch。
- 沒有改 production、tests 或 pins，也沒有派出其他模型。
- 唯一的寫入是本報告。

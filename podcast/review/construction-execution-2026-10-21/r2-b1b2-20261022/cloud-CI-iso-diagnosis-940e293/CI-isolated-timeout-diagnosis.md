# CI 隔離 runtime 600 s 超時診斷（e35 / job 119739075550）

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。本文只做診斷與修正建議，**沒有**改 production、Native6、tests、pins、workflow、M1 body、VM 或 runner。
- **狀態：** 沒有任何工作仍在執行（CURRENTLY_RUNNING：無）。下列三組量測都已跑完，raw 檔在 `raw/ci-iso-600s/`。
- **來源：** `git archive e35de7d6c688a95e5a614f61f996de4351c81c03`，tree `8eafbc16…`。
- **CI 一側：** 我只看到 Root 提供的過濾事件與 step 結尾。完整 raw log（sha256 `53308e10…`）沒有送到我手上。

## 1. 結論（因果）

這不是功能失敗，也不是 child 卡住或遞迴。

- **原因：** 第二組 63 個測試檔在 CI 上**串行**執行，總耗時本來就超過 600 s。
- **兩個因素疊加：**
  1. **併行度降為 1。** runner 的 unit 寫明 `AllowedCPUs=6-7`（`scripts/ci/jcv-p3-ci-runner.service:28`）。在 cpuset 只有 2 顆 CPU 時，`os.availableParallelism()` 回 2，而 `node --test` 預設的併行度是 `availableParallelism − 1`，結果每次只跑 **1 個**檔。我在 Node 22 上實測確認（§3 C）；Node 24 是否採同一預設，由 CI 上的實際行為佐證（§2）。
  2. **單一預算不足。** `test-isolated-runtime.mjs` 的 `DEFAULT_TIMEOUT_MS = 600_000`（`:40`）是兩組共用的一個預算（`:199-256`）。第一組約 23 s；第二組串行需要約 640 s 以上。

## 2. CI 實際時序（依 source 的分組規則對照）

| 時間（UTC） | 事件 | 依據 |
|---|---|---|
| 09:17:31 | step 開始，第一組 `withWorkspace=true`：author、research-mainline、recording-deadline 三檔（`runtimeGroups`，`:129-134`） | Root 原件 |
| 09:17:54 | 第一組唯一一份 metrics：tests 192／pass 192／fail 0，duration 22.77 s | Root 原件 |
| 09:17:55 起 | 第二組 63 檔（`:132-133`）。輸出依**檔名字母順序**，Node 會先排序檔案（§3 C） | 過濾事件 |
| 09:22:05 | `ep62-reselection`（字母序第 13 檔）完成 | 過濾事件 |
| 09:26:07 | `test-isolated-runtime.test.mjs`（第 61 檔）完成 | 過濾事件 |
| 09:26:43 | `wednesday-market-projection`（第 62 檔）完成。其中 R059 timeout 測試本身就耗時 30.07 s | 過濾事件 |
| 09:27:31 | 600 s 用盡，spawnSync 以 SIGKILL 結束，exit 124。當時正在跑第 63 檔、也是最後一檔 `wednesday-sector-board`（Cloud 上串行約 90.5 s） | 過濾事件加推算 |

- 輸出嚴格依字母序推進，與「併行度 1、Node 排序後的檔案清單」一致。
- 到 kill 時，第二組只差最後一個檔沒跑完，沒有任何 `not ok`。
- **推算：** CI 上第二組實際需要約 576 s + 約 42 s 以上，總計約 640 s 以上（假設 CI 單核速度與 Cloud 相近；CI 實際速度未觀察）。

## 3. 真量測（Cloud，**不是**同機重現）

**環境界線：**
- Node v22.22.0（CI 是 24.13.1）；4 vCPU，用 `taskset -c 0,1` 模擬 2 CPU 的 affinity，**沒有** CPU quota。
- 以 uid 0 執行，沒有 Chromium，也沒有部分 host 條件，所以兩種模式都有同一批 33 個與環境有關的 `not ok`（清單在 raw 中），CI 上這些都是 pass。
- 失敗測試的耗時可能比 CI 上短或長，數字只能作量級參考。

| 量測 | 第一組 | 第二組 | 合計 | CPU（user+sys） |
|---|---|---|---|---|
| A. 原 runner（`runIsolatedRuntime`，timeout 放到 1800 s 只為量測），2 CPU affinity | 27.6 s | 636.2 s | **663.8 s** | 492+141 = 633 s，約 0.95 核，確認是串行 |
| B. 第二組逐檔串行、各自計時（`perfile.tsv`） | — | 加總 655.2 s | — | — |
| C. 第二組 `--test-concurrency=2`，2 CPU affinity，同一份隔離 env | — | **382.8 s** | 約 410 s（加上 A 的第一組） | 496+148 = 644 s |

- **最慢的檔（B）：**

| 檔案 | 耗時 | 主要原因 |
|---|---|---|
| `ep62-reselection` | 215.6 s | 單測 24.8 s、19.4 s、18.6 s，多為真 CLI 子程序 |
| `wednesday-sector-board` | 90.5 s | — |
| `strategy-evaluation-loop` | 55.1 s | — |
| `build-cowork-brief` | 44.5 s | — |
| `wednesday-market-projection` | 37.5 s | R059 timeout 測試佔 30.1 s |

  前五個合計約 443 s。
- **併行度探針：** 三個各睡 3 s 的檔，在 2 CPU 下花 9.26 s（串行），4 CPU 下花 3.14 s。
- **排序探針：** 依序傳入 `z`、`m` 兩個檔，輸出順序是 `m`、`z`。
- **C 與 A 相比：** 第二組的失敗集合**完全相同**（diff 為空），也就是在本環境中，2 併行沒有帶來新的相互干擾。
- **沒有發現真程式 bug：** CPU 時間約等於 wall time，沒有重複拷貝、遞迴或殘留 child（group cleanup 的測試全綠）。瓶頸完全是串行累加。

## 4. 最小修正候選（供 Root 定工單，**不**新增 gate）

### 候選 1（建議）：子程序明示 `--test-concurrency=2`

```diff
--- a/podcast/tools/test-isolated-runtime.mjs
+++ b/podcast/tools/test-isolated-runtime.mjs
@@
 export const DEFAULT_TIMEOUT_MS = 600_000
+// The P3 runner exposes two CPUs (AllowedCPUs=6-7); Node's default
+// (availableParallelism - 1) would run every file serially.
+export const TEST_CONCURRENCY = 2
@@
-        const result = runner(process.execPath, ['--test', ...group.selection], {
+        const result = runner(process.execPath, ['--test', `--test-concurrency=${TEST_CONCURRENCY}`, ...group.selection], {
--- a/podcast/tools/test-isolated-runtime.test.mjs
+++ b/podcast/tools/test-isolated-runtime.test.mjs
@@ (:241)
-      assert.deepEqual(argv, ['--test', ...expected.filter(file => expectedWith.includes(file) === withWorkspace)])
+      assert.deepEqual(argv, ['--test', `--test-concurrency=${TEST_CONCURRENCY}`, ...expected.filter(file => expectedWith.includes(file) === withWorkspace)])
```

（測試檔的 import 也要加上 `TEST_CONCURRENCY`。）

- **保留不變的部分：**
  - 選擇集與兩組分法（不 skip、不過濾）；
  - 單一 bounded deadline 與 600 s；
  - exit 124 的語意與 group cleanup；
  - 所有 function assertion。
- **效果：** 量測 C 顯示第二組從 636 s 降到 383 s，合計約 410 s，在 600 s 內約有 190 s 餘裕（Cloud 數字）。
- **風險：** 同一組內的檔案會同時共用同一個暫存 HOME，以及（第一組的）workspace。hosted 路徑（`ubuntu-latest`，4 vCPU，預設併行度 3）原本就以併行方式跑同一份選擇集；在本環境中失敗集合也不變。但在 CI 上仍需實跑一次確認。
- **範圍：** Root 已確認 `test-isolated-runtime.mjs` 不在 runtime507 中，所以這份差分不碰 Native6、20 tests、36 closure 或 507 的 bytes。

### 候選 2（備案）：只調高 `DEFAULT_TIMEOUT_MS`

依指示，不能只因為看到 timeout 就放寬。若要採用，必須用 CI 完整 raw 中各 step 的實際耗時滿足以下算式：

`T_pre（job 開始到 09:17:31，未觀察）+ B + T_post（browser、python、EP65 等，未觀察）+ 安全餘裕 ≤ 45 min（job timeout；runner 的 50 min 另外保留 5 min 清場）`

串行的 B 至少要約 700 s（量測 A 為 663.8 s，CI 速度未知）。在 `T_pre` 與 `T_post` 未觀察之前，我**不建議**採用這個候選。

## 5. 待 Root 補的 live 資訊

- CI 完整 raw 中各 step 的起訖時間；
- runner 上實際的 `os.availableParallelism()`（readback 可加讀，但不屬於本修正）；
- 候選 1 在專用 CI 上的實跑時間。

operator job 的 ControlGroup 修正由 Root 負責，本文未涉及。

`staging-seed-fixed-source-operations.md`（`f4cfd4c`）保持原樣。

# CI 隔離 runtime：兩個 worker 的最小修正（候選 1 實作報告）

- **作者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。
- **依據：** `940e293` 的診斷，以及 Root 選定的候選 1。
- **before：** 固定 `e35de7d6c688a95e5a614f61f996de4351c81c03` 中的這兩個檔。
- **交付方式：** 這兩個檔的 exact bytes 放在本分支的 `raw/ci-iso-two-workers/after/podcast/tools/`，另附 `two-file-vs-e35.patch`。
  - **沒有**覆寫本分支的工作樹 source；
  - 沒有碰 workflow、Native6、20 tests、SOURCE28、507、package、M1 body、VM、CI 或日期。
- **回滾：** 換回 e35 原本這兩個檔的 bytes 即可。

## 1. Exact bytes

| 檔案 | e35（before） | after |
|---|---|---|
| `podcast/tools/test-isolated-runtime.mjs` | sha256 `0b01ab2e1c6ede0eaeacffe8f5efb78991f0f3934b1a5ee1611081cc514c6e33`（blob `0b82dfd`） | `1257b53a4a3f6acf531cf90f067e87733454286647514ae22845bd5c2e573452` |
| `podcast/tools/test-isolated-runtime.test.mjs` | sha256 `9bc2fc66dc044b34e827f1180dcc445485926c9262cc9280ce1e6c7531d75e15`（blob `d5ac725`） | `439230854519bc755279a39affd084cab91d783466ae668f4e656f72fba01dea` |
| `two-file-vs-e35.patch` | — | `e6dd7c43…`（source +3／−1，test +2／−1） |

## 2. 改動

- **Source：** 只改 runner 的 argv，加入固定字面值 `'--test', '--test-concurrency=2', ...group.selection`，再加兩行註解說明原因。
  - 沒有新增 export、env、CLI、selector 或 driver；
  - `DEFAULT_TIMEOUT_MS = 600_000` 與 `MAX_TIMEOUT_MS = 1_800_000` 不變；
  - 兩組完整的 selector、workspace 隔離、單一總 deadline（含 setup 與 cleanup）、exit 124 與 PGID SIGKILL、stderr 私密性、`finally` 清場都不變。
- **Test：** `原 core 順序保留…兩次 child 各自嚴格環境隔離`（`:241`）的 argv 斷言改為**字面值** `'--test-concurrency=2'`，不與 producer 共用常數。
  - 這個測試同時斷言 `calls === 2`（`:306`），所以兩組都必須真的把這個 flag 傳下去。
  - 其他 function assertion 都沒有改。

## 3. 驗證

1. **focused 測試（Node 22）：** `node --test podcast/tools/test-isolated-runtime.test.mjs` 得到 **229/229 pass**，0 fail、0 skip、0 todo。這包含所有 timeout、throw、總預算、PGID、路徑與 symlink 的負例。
2. **mutation：**

| mutant | 結果 |
|---|---|
| 拿掉 flag | 228 pass／1 fail（`not ok 7` 即上述 wire 測試） |
| 改成 `--test-concurrency=1` | 228 pass／1 fail（同一測試） |

   兩個都被抓到；mutant 跑完後 source 已還原（sha 仍是 `1257b53a…`）。
3. **原入口 `main()` 跑完整選擇集，保留真正的 600 s 預算**（`entry-run.sh`）：

| 項目 | 值 |
|---|---|
| 指令 | `taskset -c 0,1 node podcast/tools/test-isolated-runtime.mjs` |
| 環境 | uid 0／gid 0，Node v22.22.0，`availableParallelism=2` |
| 起訖 | 10:07:25Z → 10:14:13Z |
| elapsed | **408.2 s**（< 600 s，沒有 124） |
| 第一組 | 192 個，pass 191，fail 1，duration 23.97 s |
| 第二組 | 2083 個，pass 2050，fail 33，duration 384.07 s |
| `main()` 回傳 | exit 1，來自 child 的非零碼，stderr 為空 |
| source 前後 | 兩檔加 `package.json` 的 hash 不變（`source-*-run.sha`） |
| raw log | `entry-run.log.gz`；原始 log sha256 `8308f63d…` |

   - **失敗集合逐案比較：** 與 `940e293` 的 `iso-2cpu-env-failures.txt`（併行度 1）比較，34 個 `not ok` 的名稱**完全相同**。
   - 這 34 個都來自本環境的條件：uid 0、沒有 Chromium、缺部分 host 條件。照實保留，沒有 skip，也沒有過濾。
   - 兩個 worker **沒有帶來新的失敗**。
   - **對照：** 原版在同一環境下需要 663.8 s 而超時（`940e293` 的 A）。
4. **選擇集：** 兩組共 66 個檔的 sha256 列在 `selection-files.sha`。分組清單沿用 `raw/ci-iso-600s/group{0,1}-selection.txt`。

## 4. 界線與未完成

- 這**不是**同機重現：Node 22 而非 24.13.1，只有 2 CPU 的 affinity、沒有 CPU quota，以 uid 0 執行，也沒有 Chromium。
- Root 已用 Node 24.13.1 的小型 probe 確認：預設的檔案併行度是 1，明示 `--test-concurrency=2` 後是 2。
- **未完成：** 由 Root 負責在真 CI（2 CPU quota）上跑完整同樹的四個 job，並確認：
  - 隔離步驟的實際耗時與 600 s 的餘裕；
  - 原 34 個環境缺項在 CI 上是否都 pass；
  - 兩個 worker 共用同一個暫存 HOME 時，是否沒有相互干擾。
- 若 CI 出現真正的新功能回歸，保留負例，再交最小 finding。

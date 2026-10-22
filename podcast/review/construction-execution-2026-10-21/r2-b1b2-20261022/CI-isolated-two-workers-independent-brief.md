Owner另一Claude014：你獨立審本CI修正，實作者是另一Cloud0129；Root已回收after2bytes且Node24 unit229與mutants實測，請窄審完成。窄審已真定位的CI600s修正，兩檔exact.patch source+3/-1/test+2/-1，author98973cdf交after資料；Root已FULL讀patch/report，WIP只回收兩檔，未開始第二輪CI。Source1257b53a4a3f6acf531cf90f067e87733454286647514ae22845bd5c2e573452，test439230854519bc755279a39affd084cab91d783466ae668f4e656f72fba01dea。只在runner真正傳給兩個child的argv加入literal --test-concurrency=2；對應literal argv斷言仍逐組核對所有selector。未新增export/env/CLI/selector/driver，DEFAULT600000/MAX1800000/單一總deadline含setup與cleanup/124/PGID/finally/不漏私密錯誤/兩組環境全部保持。RootNative6/20tests/Source28/36closure/507/M1body/package全byte不變，另WF一字修正已獨立雙審，不在本包重審。
CI before真600s/124；Cloud診斷Node22兩CPUaffinity無quota，首組~27s/後63檔串行~636s；固定2後原入口main保真600在408.2s跑完，返回1且34個環境失敗與before逐名同，不冒全綠。33後組+1首組，無Chromium/rootUID條件差異非新功能退化。Root真Node24小consumer defaultpeak1→flagpeak2；RootNode24完整既有unit229PASS0skip4.58s，兩真wire mutants(dropflag/flag1)均選定case1FAIL，source恢復SHA1257，原件在包；不能把mutants選定1案當fullsuite。
請核對producer→Nodeconsumer參數/兩組selector/環境/deadline/錯誤/cleanup不被變更、literal測試真抓退化、同failureSet/耗時邊界；給ACCEPT_NARROW_CI_TWO_WORKERS或最小真REVISE。新版真CI2CPUquota/4G/Node24的4jobs與性能／memory仍Root後驗，不把尚缺CI當sourcefinding、不擴架構/flags/測試選集/自然證據gate。無shell/network/install/VM/CI/dispatch，唯一review.md。
用git show 98973cdf748f1aa269003e78ad90ddc9d817c0ce:podcast/review/construction-cloud-2026-10-22/raw/ci-iso-two-workers/after/podcast/tools/<twofiles> 是真正after，不要以workingtree code當交付。原sourcebefore從Root frozen e35讀，來源code體系仍不動。允許必要focused，不重跑整個runtime7min/20matrix/VM/CI，不改production/tests/pins、不另派模型。report podcast/review/construction-cloud-2026-10-22/independent-CI-two-workers-review.md，commit/push你原claude/p3-r2-c1-absence-uz7ct5。

---EXACT DELTA---
diff --git a/podcast/tools/test-isolated-runtime.mjs b/podcast/tools/test-isolated-runtime.mjs
index 0b82dfd..ad6ae64 100644
--- a/podcast/tools/test-isolated-runtime.mjs
+++ b/podcast/tools/test-isolated-runtime.mjs
@@ -235,7 +235,9 @@ export function runIsolatedRuntime({
         break
       }
       try {
-        const result = runner(process.execPath, ['--test', ...group.selection], {
+        // The P3 runner exposes two CPUs (AllowedCPUs=6-7), where Node's default
+        // (availableParallelism - 1) runs every file serially past the budget.
+        const result = runner(process.execPath, ['--test', '--test-concurrency=2', ...group.selection], {
           cwd: repoRoot, env: isolatedEnvironment({ home, workspace, envFile, guardBin, withWorkspace: group.withWorkspace, env }),
           stdio: 'inherit', shell: false, detached: true,
           timeout: remaining, killSignal: 'SIGKILL',
diff --git a/podcast/tools/test-isolated-runtime.test.mjs b/podcast/tools/test-isolated-runtime.test.mjs
index d5ac725..20d6be7 100644
--- a/podcast/tools/test-isolated-runtime.test.mjs
+++ b/podcast/tools/test-isolated-runtime.test.mjs
@@ -238,7 +238,8 @@ test('原 core 順序保留、五項去重；兩次 child 各自嚴格環境隔
       if (tempRoot) assert.equal(thisRoot, tempRoot)
       tempRoot = thisRoot
       assert.equal(file, process.execPath)
-      assert.deepEqual(argv, ['--test', ...expected.filter(file => expectedWith.includes(file) === withWorkspace)])
+      // Literal, not a shared constant: both groups must really ask for two workers.
+      assert.deepEqual(argv, ['--test', '--test-concurrency=2', ...expected.filter(file => expectedWith.includes(file) === withWorkspace)])
       assert.equal(options.cwd, f.repoRoot)
       assert.equal(options.stdio, 'inherit', '兩組原 fail output 必須保留')
       assert.equal(options.shell, false)

---AUTHOR REPORT---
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

---ROOT NODE24---
{
  "at": "2026-10-22T10:16:25.228166+00:00",
  "version": "v24.13.1",
  "command": [
    "/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node",
    "--test",
    "podcast/tools/test-isolated-runtime.test.mjs"
  ],
  "exit": 0,
  "before": {
    "podcast/tools/test-isolated-runtime.mjs": "1257b53a4a3f6acf531cf90f067e87733454286647514ae22845bd5c2e573452",
    "podcast/tools/test-isolated-runtime.test.mjs": "439230854519bc755279a39affd084cab91d783466ae668f4e656f72fba01dea"
  },
  "after": {
    "podcast/tools/test-isolated-runtime.mjs": "1257b53a4a3f6acf531cf90f067e87733454286647514ae22845bd5c2e573452",
    "podcast/tools/test-isolated-runtime.test.mjs": "439230854519bc755279a39affd084cab91d783466ae668f4e656f72fba01dea"
  },
  "sourceStable": true,
  "logSha256": "94ffba989b659d842790eeb113fc54d6dd1b4d9e376c0827cbce74ef970b8f5f",
  "metrics": [
    "\u2139 tests 229",
    "\u2139 pass 229",
    "\u2139 fail 0",
    "\u2139 skipped 0",
    "\u2139 duration_ms 4582.751586"
  ],
  "scope": "actual developmentNode24 focused existing contracts;not full CI"
}

---ROOT MUTANTS---
{
  "at": "2026-10-22T10:17:22.497625+00:00",
  "scope": "controlled local Node24 wire-regression mutants; selected case, not fullCI/suite counts",
  "sourceRestored": true,
  "sourceSha256": "1257b53a4a3f6acf531cf90f067e87733454286647514ae22845bd5c2e573452",
  "rows": [
    {
      "name": "drop-flag",
      "command": [
        "/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node",
        "--test",
        "--test-name-pattern=\u539f core \u9806\u5e8f\u4fdd\u7559",
        "podcast/tools/test-isolated-runtime.test.mjs"
      ],
      "sourceSha256": "27796a00670fd472bbebe650b8d7409123afc5fdf1072054511b27902d08ad55",
      "exit": 1,
      "logSha256": "aeb362ca506704e667060ee279843f75312b8dfb98fa1450b9b108f367be894b",
      "metrics": [
        "\u2716 \u539f core \u9806\u5e8f\u4fdd\u7559\u3001\u4e94\u9805\u53bb\u91cd\uff1b\u5169\u6b21 child \u5404\u81ea\u56b4\u683c\u74b0\u5883\u9694\u96e2 (35.822406ms)",
        "\u2139 tests 1",
        "\u2139 pass 0",
        "\u2139 fail 1",
        "\u2139 skipped 0",
        "\u2716 failing tests:",
        "\u2716 \u539f core \u9806\u5e8f\u4fdd\u7559\u3001\u4e94\u9805\u53bb\u91cd\uff1b\u5169\u6b21 child \u5404\u81ea\u56b4\u683c\u74b0\u5883\u9694\u96e2 (35.822406ms)"
      ]
    },
    {
      "name": "one-worker",
      "command": [
        "/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node",
        "--test",
        "--test-name-pattern=\u539f core \u9806\u5e8f\u4fdd\u7559",
        "podcast/tools/test-isolated-runtime.test.mjs"
      ],
      "sourceSha256": "4538eecd99dafe05015831c45a74e87bfa42cafc662434045986d02f2d268af3",
      "exit": 1,
      "logSha256": "5cf0ac5996acd7ce8a97e43dee4b1a3cfcf67dda0122cf74c69484580e74116a",
      "metrics": [
        "\u2716 \u539f core \u9806\u5e8f\u4fdd\u7559\u3001\u4e94\u9805\u53bb\u91cd\uff1b\u5169\u6b21 child \u5404\u81ea\u56b4\u683c\u74b0\u5883\u9694\u96e2 (37.489799ms)",
        "\u2139 tests 1",
        "\u2139 pass 0",
        "\u2139 fail 1",
        "\u2139 skipped 0",
        "\u2716 failing tests:",
        "\u2716 \u539f core \u9806\u5e8f\u4fdd\u7559\u3001\u4e94\u9805\u53bb\u91cd\uff1b\u5169\u6b21 child \u5404\u81ea\u56b4\u683c\u74b0\u5883\u9694\u96e2 (37.489799ms)"
      ]
    }
  ]
}

---REAL NODE24 CONSUMER---
{
  "at": "2026-10-22T10:07:12.776071+00:00",
  "node": "/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node",
  "version": "v24.13.1",
  "uid": 1001,
  "gid": 1002,
  "affinity": [
    0,
    1
  ],
  "availableParallelism": 2,
  "results": [
    {
      "mode": "default",
      "command": [
        "taskset",
        "-c",
        "0,1",
        "/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node",
        "--test",
        "/tmp/p3-node24-concurrency-ose2axy9/a.test.cjs",
        "/tmp/p3-node24-concurrency-ose2axy9/b.test.cjs",
        "/tmp/p3-node24-concurrency-ose2axy9/c.test.cjs"
      ],
      "exit": 0,
      "seconds": 1.135,
      "maxConcurrentFiles": 1,
      "events": [
        {
          "stage": "start",
          "pid": 2618952,
          "ns": "881380813597087"
        },
        {
          "stage": "end",
          "pid": 2618952,
          "ns": "881381094346841"
        },
        {
          "stage": "start",
          "pid": 2618959,
          "ns": "881381168878103"
        },
        {
          "stage": "end",
          "pid": 2618959,
          "ns": "881381450033292"
        },
        {
          "stage": "start",
          "pid": 2618966,
          "ns": "881381522635526"
        },
        {
          "stage": "end",
          "pid": 2618966,
          "ns": "881381803361841"
        }
      ],
      "rawSha256": "080cbb0b7889f317d9052f39d371ca56ba28f3490d18374c2473babcd7b69148"
    },
    {
      "mode": "explicit2",
      "command": [
        "taskset",
        "-c",
        "0,1",
        "/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node",
        "--test",
        "--test-concurrency=2",
        "/tmp/p3-node24-concurrency-ose2axy9/a.test.cjs",
        "/tmp/p3-node24-concurrency-ose2axy9/b.test.cjs",
        "/tmp/p3-node24-concurrency-ose2axy9/c.test.cjs"
      ],
      "exit": 0,
      "seconds": 0.787,
      "maxConcurrentFiles": 2,
      "events": [
        {
          "stage": "start",
          "pid": 2619029,
          "ns": "881381951602496"
        },
        {
          "stage": "start",
          "pid": 2619030,
          "ns": "881381960813157"
        },
        {
          "stage": "end",
          "pid": 2619029,
          "ns": "881382232176309"
        },
        {
          "stage": "end",
          "pid": 2619030,
          "ns": "881382242556773"
        },
        {
          "stage": "start",
          "pid": 2619043,
          "ns": "881382311356266"
        },
        {
          "stage": "end",
          "pid": 2619043,
          "ns": "881382592330432"
        }
      ],
      "rawSha256": "75fe213dbecae0c0904e6312978beae5f5e19870bf69657d167fb187031302bc"
    }
  ],
  "scope": "real development Node24.13.1/2CPU-affinity isolated tiny consumer component; not CI quota/full runtime acceptance"
}

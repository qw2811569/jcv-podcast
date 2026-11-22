# K3-R4 SOLE_BOOTSTRAP_HUNK：INCOMPLETE（兩次 direct 均 RED）

## 範圍與靜態 gate

只修改 `podcast/tools/lib/run-child.test.mjs` 原 byte `[811,2003)` 的 embedded coordinator Python string；原 prefix 811B/SHA `b59418d...081` 與完整 suffix 19755B/SHA `450af1c...cb9` 均逐 byte 相同。helper 前後皆 7368B/SHA `a129d15...55000`。新 test 為 23537B/SHA `7703cb5...b0e`，新 Python region 2971B/SHA `4bb18b2...db2`，Python compile gate 通過。`region-helper-pins.json` 保留完整 pin；`r4-string-only.diff` 與 `combined-source-vs-84ee.diff` 分別保留 R4 hunk 與相對 accepted 84ee 的 source diff。

Coordinator 保留 `RUN_CHILD_TEST_SUBREAPER=1` 與移除 `NODE_TEST_CONTEXT`；worker 以自己的 45000ms deadline 及 `start_new_session=True` 啟動。`finally` 僅從 coordinator `/proc/.../children` 取自己的 direct/adopted children，依序有界 TERM 3000ms、KILL＋postkill drain 5000ms；所有 poll/drain 都有 monotonic deadline。raw stream 實際輸出 `worker_exit/timeout/owned_reap/term_pgid/kill_pgid/drained/cause`，沒有把 outer `spawnSync(60000)` 當 cleanup。

## 唯一 author direct

Command：`/root/.nvm/versions/node/v24.15.0/bin/node --test podcast/tools/lib/run-child.test.mjs`；runtime `v24.15.0`；start/end、stdout/stderr/exit 均原樣存檔。exit 1。這次確實執行 inner 14 cases（13 pass、1 fail），不是 R3 的 outer1 假綠。L4 原 same-PGID observation 為 wrapper PGID 6081、descendant 6088，但 `assertGroupGone` 實際得到 `true !== false`，所以 `original_same_pgid_strict_gone=false`。Coordinator raw facts為 `worker_exit=1 timeout=false owned_reap=[] term_pgid=[] kill_pgid=[] drained=true cause=null`；outer file 亦 fail。沒有重跑 author。

## 唯一 controller Node24 direct

同一 command/runtime；start/end、stdout/stderr/exit 均原樣存檔。exit 1。亦確實執行 inner 14 cases（13 pass、1 fail）。L4 wrapper PGID 6282、descendant 6289，same-PGID strict gone 仍 false；raw facts同為 `worker_exit=1 timeout=false owned_reap=[] term_pgid=[] kill_pgid=[] drained=true cause=null`，outer file fail。

## 結論

結果 **INCOMPLETE / RED**。兩輪均證明 inner14 真執行，也均證明原 same-PGID strict-gone 未成立；不以 coordinator 自己最後 `drained=true`、outer file 或其他歷史結果洗綠。依指令保留現況與原始失敗，不弱化 assertion、不加 wrapper、不做 rescue/extra probe/repeat/helper fix，也不宣稱 `SOURCE_CHILD_START_GUARD_ACCEPTED`、fullK、S2、native 或 formal 完成。R3 recursive suppression 與修正 env 後未重跑的負證仍原樣保留。

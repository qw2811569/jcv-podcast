# K3-CHILD author report

## Verdict: INCOMPLETE

The allowlisted implementation and complete direct L1-L4/G1-G5/B1-B2 suite are implemented and pass under installed Node v22.22.2 with 10/10 terminal tests, zero skips. The focused card regression passes 3/3. Actual subprocesses, detached process groups, streams, timeout, inherited fd, async ENOENT, group survival/cleanup, and two separate writer-process barriers are exercised; instrumentation is used only for the synchronous open identity case and does not replace real-spawn coverage.

Exact remaining controller/environment gaps:

1. The mandated absolute Node 24 executable and mandated absolute loader do not exist in this checkout environment, so author checks used installed Node v22.22.2 as expressly permitted by the work order. Mandatory Node 24 controller execution remains outstanding.
2. The read-only EP64 focused regression returns exit 1 under installed Node: its sole selected case observes result code 1 rather than expected 124. Raw stdout records the assertion. No readonly caller/test/source was altered and no assertion was weakened.
3. Root review/adoption and acceptance remain outstanding. This report does not claim `SOURCE_CHILD_START_GUARD_ACCEPTED`, K2/source-fresh, native/formal, full S2, or controller completion.

## Commands and raw artifacts

- `node --version; node --test podcast/tools/lib/run-child.test.mjs` — `direct-test.*`, exit 0.
- `node --test --test-name-pattern='真 OS 子程序|直接子程序退出、孫程序仍在同一 group|圖卡前輪子程序尚存活時' podcast/tools/run-podcast-card-job.test.mjs` — `card-focused.*`, exit 0.
- `node --test --test-name-pattern='supervisor deadline drains its own detached descendants' podcast/tools/ep64-card-rescue.test.mjs` — `rescue-focused.*`, exit 1.

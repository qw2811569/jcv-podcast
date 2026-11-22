# K3-R3 test-source report

## Result

**INCOMPLETE test proof.** The three authorized test-only hunks are implemented, and the helper remains byte-identical, but the sole author direct invocation did not execute the inner cases. Node reported that recursive `node:test` execution was suppressed, treating the file as one passing outer item. This is not represented as a suite PASS. The bootstrap was corrected afterward by removing only Node's inherited `NODE_TEST_CONTEXT` from the coordinator environment; the author run was not repeated.

## Changes

- T1 retains the inherited-FD and original wrapper expectations, records the original wrapper PGID and descendant, emits them as a diagnostic, kills that same group, then requires bounded reaping and direct `processGroupAlive(originalPgid) === false`. The embedded stdlib-only Linux coordinator is a test-only subreaper and reaps only adopted direct children other than its owned Node test child.
- T2 registers the writer `error`/`close` promise and closed state immediately after spawn. Normal close, post-kill drain, and test-finally drain each have their own 1000ms deadline. No close is inferred from `exitCode`; the existing barrier, hashes, transcript, log, marker, and `onSpawn` assertions remain.
- T3 gives each open/spawn case its own 350ms rejecting race, clears its timer in `finally`, and retains original identity, ENOENT/sentinel, `onSpawn === 0`, and spawn-spy restoration assertions.

## Sole author direct invocation

- Runtime: `/root/.nvm/versions/node/v24.15.0/bin/node`, `v24.15.0`.
- Command: `/root/.nvm/versions/node/v24.15.0/bin/node --test podcast/tools/lib/run-child.test.mjs`.
- Start: `2026-10-24T07:20:00.088019649Z`; end: `2026-10-24T07:20:00.457455393Z`; process exit: `0`.
- Honest interpretation: invalid/incomplete proof because stdout says recursive `node:test` was skipped. No second author run, card, rescue, or probe was performed.

The raw command, runtime, clock, exit, stdout, and stderr are preserved beside this report. `matrix.json` marks proof incomplete rather than inventing owned PGIDs or reap observations.

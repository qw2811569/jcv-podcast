# K3-R1 source-author report

Status: **INCOMPLETE (environment acceptance checks)**. The two-file S1/S2 repair and its direct actual-OS suite are complete, but this author does not claim source/full-K/S2/CI/native/formal acceptance. The required Node 24 binary and loader absolute paths are absent here. The achievable Node v22.22.2 card-focused check passed; the rescue-focused check reproduced code 1 versus expected 124, so it is retained as RED and is not explained away by historical Node 24 passes.

## Repair

- S1 now consumes the bounded group-drain result. Successful drain rejects the identical original error. Incomplete drain rejects `ChildStartCleanupError` with stable code, exact cause identity, actual PID/PGID, and `group_gone:false`.
- S2 records PID/PGID and installs lifecycle listeners immediately after spawn returns, before fd close and `onSpawn`. A guarded post-spawn exception is remembered even if the guard catches it.
- Native rejected Promises returned by a guard/bookkeeper receive a rejection observer while still being rejected as forbidden thenables.

## Direct evidence

`node --test podcast/tools/lib/run-child.test.mjs` passed 12/12. It covers legacy outcomes, guarded success/failures, explicit cleanup-false with a real owned child, owned log-fd close failure, reuse/type/expired/thenable/bookkeeping gaps, and two bounded OS-writer barriers. Fault injections target only the captured owned PGID or test log fd, are restored in `finally`, and the child is then drained. Barrier transcripts record byte counts, SHA-256, request/ack ordering, monotonic clocks, no spawn, no log, and no child marker.

The L4 orphan cleanup accepts `/proc` disappearance or zombie state because this container's PID 1 does not reap adopted children; it still asserts the descendant is no longer runnable. Direct owned children used by S1/S2 are observed group-gone after restoration/cleanup.

## Checks and boundaries

- Direct suite: exit 0; see `direct-test.*` and `barrier-transcripts.txt`.
- Card named-focused suite under installed Node: exit 0; see `card-focused.*`.
- Rescue named-focused suite under installed Node: exit 1 (`actual 1`, `expected 124`); see `rescue-focused.*`.
- Absolute Node 24 and loader requested by the work order: unavailable; no install attempted.
- Original K3 author evidence/native diff remains untouched. `r1-source.diff` is only this repair versus the seed; `combined-source-vs-accepted84ee.diff` is the resulting two-source delta versus accepted `84ee22d...`.

# K3-R2 source-author report

## Result

**SOURCE COMPLETE; VALIDATION ENVIRONMENT INCOMPLETE.** The approved two-file repair is implemented. This report does not claim acceptance, full-K, S2, CI, native, or formal completion.

## Product repair

Guarded starts now latch every synchronous start failure, including `openSync` and synchronous `spawn` failures before a child exists. A swallowed error therefore rejects with the identical original error instead of pending or resolving 127.

Owned log-FD cleanup now distinguishes proven-closed, still-owned, and reused/foreign descriptors. A still-owned FD receives one bounded asynchronous close; a reused foreign FD is not touched. Rejection waits for both FD cleanup and actual process-group drain. Complete cleanup preserves original error identity; incomplete cleanup uses the established cleanup error and reports actual `group_gone` plus `log_fd_closed:false` where applicable.

## Regression coverage

The direct suite adds real-child close-fault closure proof, foreign-reuse protection, swallowed open/spawn errors, strict terminal PGID absence, existing-log append, zero-effect async/prethenable guards, a fresh B2 in-guard hash, and bounded writer close. True OS behavior and injected faults remain separate.

Node 24.15.0 direct (14/14) and card focused (3/3) passed. The focused rescue check remained RED (expected 124, actual 1), matching the already documented environment/capability class; it is retained raw and is not attributed to Node 22. Historical addendum Cloud RED and earlier per-version Node 24 results remain untouched.

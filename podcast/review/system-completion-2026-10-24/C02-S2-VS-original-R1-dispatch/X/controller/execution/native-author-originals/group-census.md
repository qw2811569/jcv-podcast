# 25-group implementation census

Candidate source mapping (final acceptance held because the sole frozen final was partial):

- F23-E01..E04: job directory, round snapshot/review directories and copies, durable state persistence, active-child state, and post-response state writes use fresh synchronous source leaves.
- F24-E01: `startGuard` owns the real synchronous start and `onSpawn` PID persistence in one non-reentrant leaf; await remains outside.
- F25-E01..E04: state/receipt persistence remains fenced; canonical adoption preflights the set and takes a fresh leaf with a final source/target readback for each target. Both delivery callers pass the bound effect, and the public export resolves/validates its own descriptor.
- F26-E01..E06: the lexical client proxy initiates each `client.call` synchronously in a leaf and returns its Promise for outside await; saves/persists remain synchronous effects. F26-E07: critical source/child-cleanup errors are rethrown by identity and suppress reconcile business work while guard release remains.
- F27-E01..E02: existing packet per-blob and manifest leaves retained.
- F28-E01..E02: context blob publication and context-document publication now use separate fresh leaves.
- F29-E01..E02: existing reservation and reservation/NOOP/race journal leaves retained.
- F30-E01..E03: raw files, derived files, receipt commit, and final journal now each enter fresh leaves; existing immutable reservation/context rebuild and readback remain.

Normal/no-op/readback and crash/partial coverage remains in the original two selected test paths. No canonical consumer, schedule, Drive transport, prewrite grant, financial approval, or publication capability was added.

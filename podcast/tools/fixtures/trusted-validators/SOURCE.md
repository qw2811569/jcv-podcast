# Trusted brief validators not reachable from this branch

`drive-batch-plan.mjs` runs a producer's vendored `cowork-brief-validator.mjs` only when its SHA-256 is on
`TRUSTED_VALIDATORS`. Entries whose commit is an ancestor of this branch are checked against Git by
`drive-batch-receipt.test.py`; an entry whose commit lives only on another branch keeps its exact bytes here
(gzip -9n), so the check cannot disappear when that branch is cleaned up. These files are test data and are
never executed.

| File | Commit | SHA-256 of the .mjs | Why trusted |
| --- | --- | --- | --- |
| `87676705-cowork-brief-validator.mjs.gz` | 87676705 (EP78 v3, `task/ep78-bfi-min`) | 1f97e6395263cabdf6f12a86d9cafecf7051c491ab56fb3c37fb1886b8aba8d3 | the bytes in the mac-mini producer tree on 2026-12-07; produced the EP78 brief |
| `7ced365d-cowork-brief-validator.mjs.gz` | 7ced365d (`release/p3-drive-flow-v3`, where PR #215 landed) | 624b3f722b33e45e5824efd565e020a15ba06439d2609802b71267c08ee072e5 | the version PR #215 was written and tested against; not an ancestor of the feed release line `task/mig-a1210-pinned-reader` |

# CI native finalizer construction report

## Scope and verdict

- Construction source: seed `4dc8eac5ee03d689671f40be186834f6f529cc3e`, input tree `07f3ac22da56e59e83d7ceabd0bee71726899410` (unaccepted input retained as such).
- Product scope is exactly `scripts/ci/podcast-desktop-preflight.py` and `scripts/ci/podcast-desktop-preflight.test.py`; the two workflow files and all protected pins remain read-only.
- Source construction result: **PASS (19/19 focused methods)**. This is source evidence only: no Node 12-suite, GitHub, VM, provider, controller, metadata, label, credential, or native trial was run.

## Implemented contracts

- `discover_owned` now admits a parent edge only when the same process-table census contains a parent whose PID and start ticks match the saved owned identity. Provenance records the complete parent and child identities.
- `finalize_owned` is the sole bounded normal/exception finalizer. It discovers proven descendants, signals only identity-matched owned processes, waits every direct `Popen`, reaps identity-matched adopted children by positive PID, and closes with residual and unknown-adopted censuses.
- The supervisor preserves the first primary failure. Later raw, pin, cleanup, or receipt failures are secondary; all launched groups independently attempt both raw streams, and the log receipt remains the fallback when receipt-file writing fails.
- Every outcome uses the same framed stream/receipt exit. Missing raw, missing exits, unknown adopted children, residuals, or incomplete finalization remain nonzero.

## Trials

- dev1: exact required two-method command; 2/2 PASS. The real-OS matrix covers normal and injected monitor fault across `setpgrp` and `setsid`, three direct barrier children, a provenance-confirmed grandchild, adopted reap, final census, and a live unchanged foreign child.
- dev2: 19 methods; one RED because an original assertion required the historical `post_direct_wait` action label. The cleanup behavior itself was complete; the label was restored without weakening the assertion.
- dev3: 19/19 PASS.
- focused final: exact `python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`; 19/19 PASS, exit 0. Product hashes before and after are identical.

All argv, stdin, PID, UTC/monotonic boundaries, runtimes, versions, readonly/product pins, stdout/stderr bytes, SHA-256 records, and exit codes are retained under the per-run directories. `product.diff` is the exact two-product delta and `sealed-products.sha256` is the frozen product identity.

# NP-NATIVE-CORRECTIVE construction report

## Scope and boundary

- Seed: `a579203a09a553c503be200090e6d709778c9a6a` (tree `9364da6c085596e54b0a1323bbc4e52a5542babe`, parent `5bc97425c4ae797b80ca7322e7793166cfacc948`).
- Product changes are exactly `scripts/ci/podcast-desktop-preflight.py` and `scripts/ci/podcast-desktop-preflight.test.py`.
- Native/hosted workflows, required CI pins, VM, metadata, controller, provider, writer, GitHub remote, and old capped-ticket evidence were not changed or operated.
- No Node suite, GitHub job, or native trial was run. Synthetic Python process fixtures are not evidence that the 12 Node files passed.

## Root-cause closure

1. `test_product_diff_allowlist` now creates an isolated real Git repository, configures its local identity, commits a base, and checks the original exact changed set across tracked/untracked changes. It separately rejects foreign, missing, and bad-base cases without consulting the author checkout or historical object `14a...`.
2. stdout, stderr, and the complete supervisor receipt use one versioned BEGIN/CHUNK/END protocol. Tests parse only captured log text and reject duplicate, truncated, offset/length, and closure corruption before byte/SHA comparison.
3. Each run records PID/start-ticks parent-edge provenance. Proven descendants remain owned after `setpgrp` or `setsid`, receive bounded TERM/KILL, and are reaped only when their exact identity is proven. Unknown adopted children fail closed and are neither killed nor reaped; baseline foreign children remain outside ownership.
4. Post-launch exceptions converge on cleanup while preserving the first exception. Named mkdir/open, monitor/proc, raw, pins, receipt, and cleanup-signal faults exercise real Popen/signal/wait paths; cleanup failures are secondary and cannot produce zero.
5. A before/after aggregate byte census of every tracked shared-checkout file supplements the protected-file pins. Per-group work, tmp, and runtime output paths remain isolated.

## Validation ledger

- dev1: exit 1; two test assertions exposed and retained in `dev1/`.
- dev2: exit 0; 16 tests.
- dev3: exit 1; nondeterministic orphan scheduling assertion exposed and retained in `dev3/`.
- sealed focused final: exit 0; 17 tests; command was exactly `python3 -I -B scripts/ci/podcast-desktop-preflight.test.py`.
- Product seal: see `sealed-products.sha256`; readonly pins: `sealed-readonly.sha256`; complete diff: `product.diff`.
- Each run directory contains exact argv/stdin, UTC and monotonic boundaries, shell PID, Python/Node versions, pins, byte-exact stdout/stderr, stream SHA-256, and exit status.

## Final boundary

This is a local source candidate only. It does not accept the previously rejected source, prove workflow/native/account-hold feasibility, consume the single native trial, or satisfy required4/M1/C14/mobile/formal gates. Root/Pi review and explicit source acceptance remain prerequisites.

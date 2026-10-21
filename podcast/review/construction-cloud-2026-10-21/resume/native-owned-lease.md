# Native owned-lease C1 resume — 2026-10-21

## Scope and result

This worker changed only `native_transaction.py`, `native_adapter.py`, their two owned tests, and this report. It did not edit the original `SOURCE.json`, any of its 28 pinned files, manifests, package/workflow/entry files, FF/systemd/restore logic, production, external checkouts, timers, credentials, models, or episode state. The isolated candidate remains **REJECTED** outside this narrow C1 owned-lease chain.

The transaction now derives the guard lock row from the retained original FD plus `/proc/self/fdinfo`, `fstat`, current PID/start ticks/boot ID, producer bytes/stat/path, and the unique matching `/proc/locks` `FLOCK ADVISORY WRITE` row. Marker publication derives its exact catalog/runtime/dirty and current-process O_RDWR FD row from the retained marker FD and `/proc`, rather than sampling a new Capture. Guard/publish/release/close intents seal exact effect keys, original before values, modes, controlled PID, producer/marker paths, and source subject before mutation. Outcomes must have the exact non-duplicate scope and operation proof; replay still goes through `read_intent` and `predict` only.

The root boundary still compares the **complete actual and predicted canonical Capture first**. Only after exact semantic equality, it makes a private idle-check copy and subtracts the independently proved marker row and guard row in order. The original canonical `_idle` source is unchanged. Foreign rows therefore remain in both full captures and refuse as `FULL_CAPTURE_DRIFT`; they are never deleted, blanked, or adopted as a new baseline.

## Evidence and refusal coverage

Evidence tier is **private Linux filesystem/proc/flock integration plus strict synthetic canonical root-boundary composition**. It is not NATIVE release evidence, production evidence, deployment authority, or proof of FF/systemd/restore completion.

The real-FS suite uses an existing private producer file, retained real FD, real `flock`, `/proc/self/fdinfo`, `/proc/locks`, actual PID marker FD/content, and the actual Node `production-lock.mjs` implementation. It covers guard → backup → marker publish → marker release → guard close and independent sealed-intent replay. It refuses busy foreign flock, lost flock, replaced producer inode/path, changed producer content, existing marker, forged/wider/duplicate effects, and corrupt backup without removing foreign state. The strict canonical boundary test retains own and foreign rows in the full Capture comparison, passes only the exact owned marker/guard delta to the unchanged canonical idle function, and refuses an injected same-PID foreign write row.

## Exact test record

- RED before the fixture and projector update: `python3 -I -B scripts/friday-operator/test_native_transaction.py` exited 1; **Ran 23 tests**, **FAILED (failures=3, errors=5)**. The failures showed marker `runtime` was not sealed/projected and the old lease-only expected scopes rejected the new proof.
- GREEN: `python3 -I -B scripts/friday-operator/test_native_transaction.py` exited 0; **Ran 24 tests in 0.778s**, **OK**, zero failures/errors/skips.
- GREEN: `python3 -I -B scripts/friday-operator/test_native_adapter.py` exited 0; **Ran 21 tests in 0.109s**, **OK**, zero failures/errors/skips.
- GREEN: `python3 -m py_compile scripts/friday-operator/native_transaction.py scripts/friday-operator/native_adapter.py scripts/friday-operator/test_native_transaction.py scripts/friday-operator/test_native_adapter.py` exited 0.
- GREEN: `git diff --check` exited 0.
- Unchanged original source manifest: `sha256sum scripts/friday-operator/SOURCE.json` exited 0 with `6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae`. No original pinned source file is in the diff.

## Remaining boundaries

This closes only the owned lease/full-Capture phase-barrier projection addressed here. The previously reported FF attribution, systemd property attribution, complete restore/CAS state machine, broader vault/WAL boundary work, and root entry/trust/capture integration remain outside this worker's ownership and are not claimed complete. Root and Pi must review the current full source before integration; the candidate remains **REJECTED** until the other required boundaries and independent evidence are complete.

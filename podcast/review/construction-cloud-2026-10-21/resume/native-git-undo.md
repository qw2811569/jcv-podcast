# B3 native Git metadata / undo report

Date: 2026-10-21
Scope: `native_capture.py` Git sampling, `native_transaction.py` Git FF metadata and restore extension, canonical/private Git tests only.

## Implemented

- Capture now preflights the ordinary physical `.git` layout and rejects linked/common-dir, split-index, unsafe HEAD/ref, helper/hook and missing fixed-parent layouts before product mutation.
- The original Capture explicitly records raw-file identity for `HEAD`, the active loose branch ref (symbolic HEAD only), HEAD and branch reflogs, `ORIG_HEAD`, `packed-refs`, and the raw index, plus the exact parent-directory identities required by anchored restore.
- FF derives those paths solely from the approved repository/HEAD shape. The unprivileged immutable-memfd child copy-on-writes every existing fixed Git metadata file before invoking Git, so in-place reflog writes cannot alter durable original hardlink custody. Its sealed child result contains the complete owned after-image catalog.
- FF scope/prediction includes all fixed Git metadata alongside worktree/index effects. Explicit Git `ABSENT` rows stay explicit instead of becoming inventory omissions.
- Restore accepts FF only when the verified historical outcome has the complete current Git policy scope and independent witness. It performs a whole-effect-set after-image CAS before the first relink, then uses the existing anchored custody/link/atomic-rename primitive. Unchanged directory presentations are CAS-checked, not recreated. Raw index path binding is separated from its filesystem row for the generic restorer.
- Undo actions continue to statically reject reload/timer history. Older/incomplete FF history is rejected as `RESTORE_FF_HISTORY_INCOMPLETE` before restore mutation.

## Evidence

Commands run from `/workspace/jcv-podcast` as root; real Git operations drop to nonzero `nobody` with supplementary groups cleared. Host/manager approval objects in these tests remain explicitly synthetic and are not D1/full-engine evidence.

- `python3 scripts/friday-operator/test_native_git_undo.py`: 2 tests, exit 0, 0 skipped. Real private Git/FS custody and reversal restores original Git/worktree device+inode+bytes, preserves a foreign unrelated file, and refuses a same-byte foreign HEAD inode before any restore mutation.
- `python3 scripts/friday-operator/test_native_git_ff.py`: 8 tests, exit 0, 0 skipped.
- `python3 scripts/friday-operator/test_native_ff_canonical.py`: 3 tests, exit 0, 0 skipped; projected Capture equals an independent canonical private capture including fixed Git metadata.
- `python3 scripts/friday-operator/test_native_transaction.py`: 30 tests, exit 0, 0 skipped; includes existing genuine WAL/custody/fresh-backend file restore coverage.

Total targeted evidence: 43 tests passed, 0 failed, 0 skipped.

## Deliberate boundaries / integration notes

- No systemd, timer, reload, manifest/pin/workflow, public schema/flag, or production-module closure changes were made.
- The new focused Git undo test directly drives genuine custody, immutable child FF, prediction and the production restore-step primitive. The pre-existing transaction suite supplies the genuine sealed-WAL/fresh-backend dispatcher test. A single combined full NativeSession host run remains D1/root integration evidence, not component acceptance.
- Fullsource36 pins are intentionally untouched for root final integration.

# B3 native Git metadata / undo targeted correction r2

Date: 2026-10-21
Base: `cf056971f044ebdbfe7648c1c49d3eebfd77d486`
Pi review receipt: `9dca48c072678c16fe33c340b04e0d6681cc270a0227dd4cc30a0473fc5378d`

## Implemented narrow correction

- The approved Capture now inventories every physical parent in the active Git metadata paths. Nested symbolic branches therefore bind `refs/heads/<parents>` and `logs/refs/heads/<parents>`, rather than relying on five fixed directories.
- Git layout preflight rejects configured `core.worktree`, `core.gitdir`, split-index, worktree-config and alternate ref-storage layouts. It also detects real `sharedindex.*` files. The supported subset is an ordinary physical `.git`, regular/absent fixed metadata leaves, physical existing parents, the files ref backend and a nonsplit index.
- FF projection seals the complete approved metadata path map, before rows, raw before bytes and parent rows into the intent. The unprivileged child validates the whole set before its first COW and revalidates each source around FD copying and immediately before replacement. A same-byte foreign HEAD inode at child entry is now refused and preserved.
- Metadata outcomes enforce full owner/mode plus transition semantics: symbolic HEAD and packed-refs are immutable, detached HEAD and the active ref equal the target, ORIG_HEAD equals the old head, and reflogs preserve the approved raw prefix with an append. A child observation alone is not authorization.
- Restore now prechecks the complete private-catalog after-image set, every physical parent, and every required custody vault object before the first relink. Per-object parent/after/vault checks and the existing FD-relative inode relinker remain in place.
- Canonical and FF fixtures use a real nested symbolic branch. Packed-only nested active refs are intentionally unsupported and are refused before product mutation; the test also proves an outside sentinel's bytes and inode remain unchanged.

The producer flock/lease is the cooperative exclusion boundary. These checks are not described as a kernel atomic CAS; a foreign change observed at any approved barrier fails closed.

## Evidence

All runs were local private/synthetic fixtures. Host approval/manager seams remain **SYNTHETIC**, and this is not D1 evidence.

- `python3 scripts/friday-operator/test_native_git_ff.py`: 9 passed, 0 skipped.
- `python3 scripts/friday-operator/test_native_ff_canonical.py`: 3 passed, 0 skipped.
- `python3 scripts/friday-operator/test_native_git_undo.py`: 3 passed, 0 skipped, including the retained root RED converted to GREEN without expected-failure treatment.
- `python3 scripts/friday-operator/test_native_capture.py`: 26 passed, 0 skipped.
- `python3 scripts/friday-operator/test_native_transaction.py`: 30 passed, 0 skipped.

## Explicit remaining integration boundary

The two primitive Git restore positives still seed `_restore_histories`; this patch does **not** claim the requested I5 combined genuine `begin`/WAL/fresh-backend/`NativeSession.restore` acceptance. The concrete root-owned integration adjustment is to extend the genuine transaction/session test harness to: run this same nested-branch FF through real begin, intent, outcome and checkpoint records; close the original transaction through its real commit/marker/guard stages; construct a fresh backend; load the independent FF witness through `_verified_history`/`_load_ff_witnesses`; dispatch `NativeSession.restore`; and compare an independent Capture plus every original Git/worktree byte, inode and ABSENT presentation while retaining an unrelated foreign sentinel. Missing/tampered witness and symbolic binding drift must refuse before its first restore write.

No systemd/timer/reload, activation restore, adapter, generic begin/WAL/history/Permit/Boundary, streaming-custody internals, source manifest, source pin or workflow file was changed here. Original SOURCE28 and the six-production-module closure remain untouched. Whole B3 remains **REJECT_INCOMPLETE** pending root completion and final verification.

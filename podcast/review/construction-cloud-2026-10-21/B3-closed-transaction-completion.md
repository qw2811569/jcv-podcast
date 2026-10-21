# B3 closed transaction construction receipt

Date: 2026-10-21  
Candidate: isolated, unapproved P3 construction  
Input commit: `849cd41c7833a726e5a6820048ad09008a24e3b5`

## Implemented backend work

- The transaction identity is deterministically registered under the fixed vault, with a
  none-mode boundary before its first write. The contract persists canonical JSON Plan,
  the exact backup bound, original complete Capture and original phase. Existing identities
  refuse rather than silently resuming.
- `actions(plan)` is derived exclusively from the canonical baseline and fixed operator
  constants, in the agreed hold/ff/config/pins/units/reload/verify/resume/deadline order.
- The backend now owns the product primitives: controlled nonzero-owner Git/Node/systemctl
  children, reviewed config and unit installation, exact pin replacement, timer helper calls,
  pure Capture projection, and receipt digest recomputation. Caller actions are compared to
  the exact closed sequence and extra keys are refused.
- Backup uses the Plan bound, verifies same-filesystem reserve, includes files/directories/
  symlinks/raw index and the complete catalog manifest, fsyncs its artifacts, and rehashes
  the archive before marker publication. Catalog routing covers repo, Git index (including a
  gitfile), unit, alias, config, pin and protected namespaces.
- WAL states include committed and restored terminals. Restore reads the independently
  verified fixed-vault contract and backup and uses per-path after-image CAS, preserving and
  reporting foreign later edits. Ambiguous intents and lost marker/FD ownership remain held.

This remains an **unapproved candidate**. Genuine cross-family release evidence and D1 native
host execution remain external release gates; the private fixtures do not manufacture either.

## Checks run

- `python3 -m py_compile scripts/friday-operator/native_transaction.py scripts/friday-operator/test_native_transaction.py` — PASS.
- `python3 -I -B scripts/friday-operator/test_native_transaction.py` — PASS, 19 tests, 0 skipped.
- `python3 -I -B scripts/friday-operator/test_native_adapter.py` — PASS, 12 tests, 0 skipped.
- `git diff --check` — PASS.

Code SHA-256 at review: `64de7983c0bf04729711cb3ff1df9157828c342d15df159fdc5fc4374f5a631d` (`scripts/friday-operator/native_transaction.py`).

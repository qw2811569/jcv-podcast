# Native transaction engine resume report

Date: 2026-10-21
Source base: `619d7b242e0b2e42dab66eeaa794426fe87ff9ca`
Branch: `p3/b3-resume-20261021`
Verdict: **partial engineering progress; positive native transaction remains incomplete / REJECT**

## Diff delivered

- Every newly sealed intent now contains an immutable authority section with the exact effect field/key set, each before-image, and the before/after lease mode. Projection requires the outcome's effect set and before-images to equal that sealed authority.
- Guard acquisition, marker publication/removal, and guard close now have typed minimum proof checks. A forged producer proof can no longer authorize a projected guard lease.
- `private_catalog` paths are treated as atomic keys. In particular, `unit:/absolute/path` is no longer split on `/` while applying a projection.
- Timer jobs receive the full frozen `private_observations.unitProperties[unit]` row rather than the unrelated three-field timer snapshot.
- Four focused regressions cover intent authority, forged guard proof rejection, atomic unit catalog keys, and the full timer-property handoff.

No source manifest, original pinned file, deployment state, timer, credential, episode/audio, publication, or external checkout was modified.

## RED → GREEN evidence

RED command (before implementation):

```sh
python3 -I -B scripts/friday-operator/test_native_transaction.py
```

Result: exit `1`; 23 tests ran with 2 failures and 2 errors. The observed symptoms were missing `intent.authority`, acceptance of a forged guard proof, `KeyError: 'unit:'` from slash-splitting a private catalog key, and passing the three-field timer row to the systemd helper instead of its 12-field property row.

GREEN commands (after implementation):

```sh
python3 -I -B scripts/friday-operator/test_native_transaction.py
python3 -I -B scripts/friday-operator/test_native_adapter.py
```

Results: transaction exit `0`, 23 tests, 0 failures/errors/skips; adapter exit `0`, 20 tests, 0 failures/errors/skips. Raw command output was captured during this task in `/tmp/native-transaction-final.log` and `/tmp/native-adapter-final.log`; those temporary logs are not claimed as durable repository evidence.

## Remaining positive gaps

This diff does **not** establish the requested full apply → exact timer resume → commit → standalone restore positive path. It intentionally makes no engineering-Done claim. The following remain blockers and must resolve to HELD rather than be normalized:

1. Guard and marker outcomes still do not project the complete canonical own FD/flock/proc/catalog/runtime/dirty delta required by the real collector and canonical idle policy.
2. Git fast-forward still lacks a pre-child, manifest-row-derived complete target/index/path/parent delta and attributable nonzero-owner postread. It also retains the rejected descriptor assumptions and therefore is not safe as a positive primitive.
3. Enable/disable/reload and timer job results are not yet projected into the exact full unit/manager properties. This change corrects the 12-field helper input only.
4. Intents seal before/scope but do not yet seal every desired byte/stat/parent/argv value, and typed proof validation is not complete for file, Git, child, reload, and timer operations.
5. Backup/begin/WAL writes still need per-boundary authority/capacity checks, bounded streaming readback, and full-write handling throughout.
6. File apply/restore still replaces the original inode. Standalone restore remains outside a complete sealed per-primitive restore state machine and cannot prove Git/index/systemd undo.
7. Path mutations still need retained parent-directory FD custody and no-follow relative CAS operations. Child proofs need fixed PID/start/source identity and the complete user-bus environment.

Accordingly, root and Pi should review this as a narrow safety regression patch, not as acceptance, deployment authorization, formal evidence, or completion of C1–C6/I1–I3.

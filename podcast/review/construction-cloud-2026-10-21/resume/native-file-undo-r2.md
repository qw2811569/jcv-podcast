# Native file undo R2 — isolated completion evidence

Date: 2026-10-21
Branch: `p3/b3-resume-20261021`
Starting commit: `92223cda086c5b44fc78abdf222b0587b16c6f8f`

## Scope and status

This pass implements the restricted **file-only** activation/undo path. It is
not a D1 receipt, a full `NativeSession` acceptance across Git/systemd actions,
or production/deployment authorization. `SOURCE.json`, the original 28 pinned
files, credentials, units, workflows, and external repositories were not
changed. Git fast-forward, reload, and timer histories are rejected before the
restore lease or any file mutation.

## Implemented behavior

- Restore work is a closed `restore-step` action derived only from authenticated
  committed WAL history. It is written through intent, fresh boundary check,
  mutation, typed prediction, fresh boundary check, and durable outcome. Root
  replay can reconstruct each transition with `read_intent` and `predict`.
- The immutable apply envelope, plan digest, release/baseline bindings, derived
  original phase, WAL chain, monotonic intent/outcome order, and mutable
  checkpoint are checked independently before undo dispatch.
- A standalone restore creates a new lease, registers it with the backend, uses
  recovery authority for guard acquisition and every restore step, and rejects
  any `lexists` marker. The historical apply permit is not reused.
- Regular files and symlinks are restored by after-image CAS plus root-private
  vault CAS. A held RO/O_PATH description verifies the original object; a
  temporary hardlink remains inside the private vault and is atomically renamed
  to the fixed product path. The restored object therefore has the original
  device, inode, hash/target, mode, uid, and gid. ABSENT objects are removed only
  on an exact owned after-image; owned directories require an empty matching
  directory.
- All catalog keys that present one fixed config/pins/unit path are projected
  together. Reverse WAL order preserves multiple writes to the same object.
- Marker release now removes only its exact marker catalog/runtime/status/
  untracked/FD/process presentation from the current predicted state. Unrelated
  dirty/runtime/catalog changes made after marker publication are preserved;
  parent dirty entries are removed only when no current dirty descendant needs
  them.
- Historical lease projection binds the sealed desired PID and source subject
  to the resulting lease proof. The live replay PID remains the independently
  checked new lease identity.

## Actual private integration

`test_30_file_apply_commit_fresh_restore_reinstates_original_inode` uses a real
private Git/filesystem, producer FD/flock, native marker, custody hardlinks, a
file config replacement, COMMITTED WAL, a fresh backend and restore lease, and
the original boundary/phase protocol. It proves the final file has the original
device/inode/hash and that no `.restore-*` temporary object remains. Host,
issuer, and manager edges in this fixture are explicitly synthetic; it is a
restricted file-only action fixture.

## Commands and exact results

GREEN:

```text
python3 -I -B scripts/friday-operator/test_native_adapter.py
21 tests, exit 0, skipped 0

python3 -I -B scripts/friday-operator/test_native_capture.py
23 tests, exit 0, skipped 0

runuser -u nobody -- python3 -I -B scripts/friday-operator/test_native_marker_git.py
5 tests, exit 0, skipped 0

runuser -u nobody -- python3 -I -B scripts/friday-operator/test_native_owned_lease.py
2 tests, exit 0, skipped 0

python3 -I -B scripts/friday-operator/test_native_systemd.py
33 tests, exit 0, skipped 0

python3 -I -B scripts/friday-operator/test_native_transaction.py
30 tests, exit 0, skipped 0

python3 -I -B scripts/friday-operator/test_native_trust.py
26 tests, exit 0, skipped 0
```

The first broad root loop intentionally produced RED for the five marker-Git
cases because that suite explicitly refuses uid 0. The prescribed real nonzero
owner invocation above is the corresponding GREEN run; no skip or fake owner
acceptance was introduced.

`python3 -I -B scripts/friday-operator/run-checks.py` is an environment warning,
not a green receipt: as root its 71-case evidence suite passes, then three of
five binding cases refuse `NONROOT_SYNTHETIC_GROUP_REQUIRED`; running the whole
driver as `nobody` cannot create its fixtures inside the root-owned source
directories. No permission check was weakened to turn that mixed-identity
driver green.

## Remaining acceptance boundary

Full Git and systemd undo remains statically unsupported and HELD. This pass
does not claim VM staging, native D1/D2, full production deployment, or formal
acceptance. Root/Pi final source review and same-tree higher-level CI remain
separate release gates.

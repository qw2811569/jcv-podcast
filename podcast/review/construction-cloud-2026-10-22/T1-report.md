# T1 Cloud implementation report — P3 B3 R2 primitive closure

Date: 2026-10-21 UTC.  Worker environment: Cloud UID 0, branch observed as `work`.

## Source binding

- Dispatch source HEAD before this package: `20693dc53b05d133947a71045e8103b8f04deb6b` (`docs(podcast): close R2 primitive dispatch and recovery branches`).
- The requested branch name `p3/b3-r2-completion-20261022` was not the checked-out branch; no checkout, rebase, reset, external checkout, lock, manifest, SOURCE28, trust, entry, or production-state change was made.
- Read before implementation: Claude R2 protocol v2 and v1, Pi design v1, O1 root status, Pi R2 v2 review, and root R2 v2.1 addendum.

## Implemented bounded delta

This package implements only the independently valid D1 apply-path root-before-mutation closure; it does **not** claim the complete R2 package or native acceptance.

1. `_Boundary` now owns a deep-frozen closed action table, starting sequence, cursor, and at most one pending sealed INTENT.
2. `check_intent` requires exact sequence, kind, and full action equality before preflight, the full before Boundary, or mutation. A second call while an INTENT is pending is rejected, so an unknown INTENT-only cut cannot be adopted/retried.
3. The transaction backend invokes this narrow existing-boundary hook immediately after durably creating the sealed INTENT and before mutable-manager preflight or mutation.
4. The cursor advances only when root replay has authenticated the matching outcome. Completion requires no pending INTENT and the exact end of the frozen table.
5. Apply constructs its complete table independently (`guard-acquire` through `guard-close`), passes it into the Boundary, proves each outcome during replay, and requires the terminal cursor before final validation.
6. A behavioral test exercises accepted rows, foreign-unit rejection, duplicate/pending rejection, premature completion rejection, and outcome-only advancement.

Changed paths:

- `scripts/friday-operator/native_adapter.py`
- `scripts/friday-operator/native_transaction.py`
- `scripts/friday-operator/test_native_adapter.py`
- `podcast/review/construction-cloud-2026-10-22/T1-report.md`

## RED / GREEN evidence

The original D1 counterexample was structural: `NativeBackend.step()` created an INTENT and proceeded directly through preflight/Boundary/mutation; root only compared backend actions before the session and authenticated the outcome later in `_replay`. A backend-selected changed action after initial comparison therefore had no root-owned per-INTENT mutation barrier.

GREEN: the new focused test drives the actual `_Boundary` cursor API and rejects a foreign unit before any outcome can be accepted. Production `NativeBackend.step()` calls the same hook before every preflight and mutation. Adapter suite count increased from 24 to 25 and remains green.

## Commands and exact results

- `python3 -I -B scripts/friday-operator/test_native_adapter.py` — exit 0; 25 tests, 0 failures, 0 errors, 0 skips.
- `python3 -I -B scripts/friday-operator/test_native_transaction.py` — exit 0; 31 tests, 0 failures, 0 errors, 0 skips.
- `git diff --check` — exit 0.
- `python3 -I -B scripts/friday-operator/test_native_restore_canonical.py` — exit 1; 22 failures, all at fixture setup with `Private canonical fixture requires a real nonzero owner`; 0 skips.
- `python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py` — exit 1; 7 failures, all at fixture setup with the same nonzero-owner refusal; 0 skips.
- Earlier environment probe: `python3 -I -B scripts/friday-operator/test_native_unit_reference.py` — exit 1; 9 run, 2 failures and 1 error. Native test refused UID 0; two pure tests also derive `OWNER` as UID 0 and fail `BAD_OWNER`, so this invocation is not usable native evidence.

Exact approved native owner invocation remains:

```sh
setpriv --reuid=<approved-nonzero-uid> --regid=<approved-nonzero-gid> --clear-groups \
  python3 -I -B scripts/friday-operator/test_native_restore_canonical.py
setpriv --reuid=<approved-nonzero-uid> --regid=<approved-nonzero-gid> --clear-groups \
  python3 -I -B scripts/friday-operator/test_native_typed_restore_canonical.py
```

The approved UID/GID and private user-systemd bus are not provisioned here, so values were not guessed and no mock receipt was substituted.

## Remaining gates / counterexamples

Whole R2 remains **REJECT / incomplete**. In particular:

- Guard Ref/Unref loops are still compound within `guard-acquire`/`guard-close`.
- Unit file CAS still bundles legacy `LoadUnit`/reference behavior; restore still has `RetireUnit` machinery.
- Fresh restore does not yet use a root-derived full restore action table before each mutation. Consequently this delta closes D1 only for apply; backend `undo_actions` selection remains an exact positive counterexample to complete D1/D2/D3 closure.
- Holder witness does not yet bind all v2 fields (original bus FD/socket dev+ino, sender, manager epoch/UID, current sealed properties, leg/transaction/sequence/intent/permit/cause), and check/release lifecycle is not complete.
- Cached FragmentPath while file ABSENT, held reload-to-not-found transition, UnitRemoved match, and two nonloading NoSuchUnit observations are not implemented or native-validated.
- Apply COMMITTED → NEW backend/session → RESTORED with R2 holder lifecycle was not achieved.
- Required per-file/ref/undo/close negative cutpoint matrix and the foreign-runtime-after-file-CAS zero-subsequent-manager-call case are not complete.
- A1/A2 manager GC/reload facts are unproven. The Cloud UID0 environment cannot supply the required nonzero owner/private user systemd manager.
- Strict allLoadedPins/source baseline applicability remains unchanged and unproven; no rows were invented and coverage was not weakened.

No claim is made for M2 integration, CI readiness, nativeAllowed/formal, deployment, publishing, or production use.

## Rollback

Revert the package commit produced for this report. It is source-only and has no deployment or production-state side effect. Do not delete transaction locks or alter external checkouts as rollback.

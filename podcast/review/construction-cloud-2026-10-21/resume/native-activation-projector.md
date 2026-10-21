# B3 native activation projector — bounded implementation report

Date: 2026-10-21
Decision: `B3-RESTORE-ACTIVATION-20261021`
Scope: isolated pure `native_systemd.project_timer_activation` implementation only

## Decision and integrity inputs

The owner words are `採逐筆受證的新 activation 回退契約（建議）`.  The reviewed
proposal and Pi review hashes were independently recomputed as
`05aa36f7bbe2584300df094b257e9515740c6b11287329c22245410f0785b741` and
`adc3d310c7e243280353b1d7c31129563b12a79627559c654842f39a80223fca`,
matching `owner-restore-decision.json`.

The original `scripts/friday-operator/SOURCE.json` is unchanged at
`6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae`.
All 28 pinned source files were re-read: byte lengths and SHA-256 values match,
and the manifest remains `nativeAllowed:false`, `formal:false`.

## Implemented boundary

`project_timer_activation(before, proof, *, unit, operation, source_sha256)` is
pure and returns a newly allocated dict in canonical 12-property order.  It
accepts only the existing `friday-native-systemd-job/v1` proof envelope and
validates its exact keys, operation/unit/source bindings, matching positive job
path/id, `done`, empty foreign-job list, positive non-boolean child PID/start
ticks, and exact string-valued property shape.

It derives fields individually.  Loaded state, unit-file state, fragment/drop-in
paths, timer-inapplicable empty `MainPID`/`ControlGroup`, result and
`LastTriggerUSec` stay exact.  Start permits only inactive/dead to
active/waiting, requires a distinct nonempty 32-hex `InvocationID`, and accepts
the own manager job's nonempty schedule.  Stop permits only active/waiting to
inactive/dead, preserves the current valid `InvocationID`, and requires the
next schedule to be removed as canonical `n/a`.  Wrong transitions, changed
fixed fields or trigger, unknown keys/types, malformed identities, foreign or
failed jobs all refuse.  No caller patch list, fresh Capture, collector, I/O,
wrapper or factory was added.

The existing `run_timer_job` causal protocol was not changed: it still
subscribes before the call, decodes the actual `uos`/`uoss` signal signatures,
runs sealed verified bytes as a nonzero child, and binds the child's positive
PID/start ticks.

## RED / GREEN and exact checks

RED was reconstructed against the exact parent blob with `git show`: that
module has no `project_timer_activation`.  This is an absence regression rather
than a fabricated pre-change failing fixture.

GREEN:

```text
$ python3 -I -B scripts/friday-operator/test_native_systemd.py
Ran 32 tests in 0.210s
OK
exit=0
```

This comprises the complete prior helper suite plus seven new pure projector
tests; failures/errors/skips are all zero.  New coverage includes Start and Stop,
all fixed fields including `LastTriggerUSec`, proof shape/bindings/job identity,
foreign/failing results, non-boolean positive process identity, property
shape/types, transition/InvocationID/schedule negatives, canonical key order,
input non-aliasing, and an explicit zero-I/O sentinel.

```text
$ python3 <28-file SOURCE verifier>
files=28 mismatches=0 nativeAllowed=False formal=False
exit=0

$ sha256sum scripts/friday-operator/SOURCE.json
6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae  scripts/friday-operator/SOURCE.json
exit=0

$ git diff --check
exit=0
```

## Truthful native boundary and remaining gaps

A read-only attempt to query the existing `jcv-ci-wake.timer` with all twelve
properties returned `Failed to connect to bus: No medium found` (`exit=1`).
Therefore this container supplied no new private live manager proof.  No unit
was started, stopped, installed, enabled, reloaded or otherwise mutated.  The
existing real demoted/sealed-child test fails closed at this same unavailable
user-bus boundary; it does not claim a successful native job.

This pass does not integrate the projector into transaction/WAL/adapter/root
restore replay, does not prove a full NativeSession, and does not alter the
Permit, Capture, phase, comparison, manifest, packaging, workflow or deployment
contracts.  B3 remains `REJECT_INCOMPLETE`; there is no native or deployment
claim.

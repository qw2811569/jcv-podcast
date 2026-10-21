# B3 Cloud worker — native trust module report

## Worker boundary and environment

- Ownership was limited to `native_trust.py`, `test_native_trust.py`, and this report.
- Actual working directory: `/workspace/jcv-podcast`
- Actual host: `1438025c11c2`
- Source branch input HEAD before this worker commit: `febfd18fba2fe954df6ff068bc317875b56aaad8`
- No MCP graph was available or claimed. No VM, GCP metadata, systemd, Notion, Telegram,
  credential, deployment, push, or external-checkout operation was performed.

## Inputs read and source subjects

The complete `scripts/friday-operator/NATIVE-INTEGRATION.md` was read, with sections
8–10 re-read separately. The phase vectors, original manifests/contracts/helpers, and
`source/friday-r18-gates/release_gate.py` were inspected. Input hashes at implementation
time were:

```text
4b5ce56161409712a9b28f9c1f3faa1b1aaea930dc182262d004698ae877693e  scripts/friday-operator/NATIVE-INTEGRATION.md
796cbfcbfdf48c2fc0261d358e7e9f5b9ff051595bda0f90eb9af3643cc2a66c  scripts/friday-operator/NATIVE-PHASE-VECTORS.json
```

## Implementation

The module uses only root-supplied canonical contracts. It implements:

- strict JSON, exact schemas, safe absolute/relative paths, bounded no-follow reads,
  root-owned non-writable custody, raw-file/witness rechecks, and stable host-policy
  hashing with `releaseRefs` omitted;
- host configuration and descriptor validation with fixed path, owner, origin, vault,
  producer/marker, protected-path, alias, and reference constraints;
- baseline Capture validation, raw plan/reviewed-plan/canonical plan separation, full
  source row/blob/mode/worktree and local Git object/tree checks as the nonzero owner,
  runtime/original/native closure checks, target config and unit binding;
- complete CI job/run/workflow/log/command/count and sole named skip validation;
- NATIVE cross-family Codex/OpenAI plus Claude/Anthropic report, raw-report, launcher,
  subject/tree/plan binding validation;
- all-field request derivation, operation/transaction separation, canonical Permit
  issuance, immutable encoded bindings, monotonic deadline, fresh full custody recheck,
  and revalidation without TTL extension.

Static public refusal codes are used. Candidate booleans and candidate ACCEPT strings
do not bypass independently read evidence. There is no backend, callback, TODO-success,
synthetic authority flag, credential access, or deployment action in this module.

## Test evidence

The unit fixtures are explicitly `SYNTHETIC` and private. They exercise pure binding and
refusal algorithms and root-owned private filesystem reads; they are **not** D1/native,
production, Claude, or deployment evidence. No production approvals were invented.

Exact command:

```text
python3 -I -B scripts/friday-operator/test_native_trust.py
```

Raw summary:

```text
Ran 14 tests in 0.015s

OK
```

Cases cover every canonical Plan field (including `before`, changed paths, units,
deadline flags, and backup bound), integer/bool confusion, duplicate/nonfinite JSON,
unsafe and duplicate paths, raw plan versus reviewed-plan identity, apply/restore and
transaction separation, borrowed apply Permit refusal, mutable request/Permit binding
drift, monotonic expiry, fixed deadline/no-reissue behaviour, reference scope aliases,
and root-owned read-witness drift.

The full valid production descriptor path cannot be positively exercised here because
this private Cloud checkout intentionally has no root-custodied release descriptor,
actual cross-family NATIVE reviews/launchers, or complete same-tree CI approval corpus.
That missing prerequisite remains a refusal, not a skip or synthetic acceptance. Root
must run its integration suite and live prerequisite checks after composing all modules.

Post-test source hashes:

```text
88fd9a0d52512991e8db94654be175e6ddf49577c49572b52f2e2df9e5decae0  scripts/friday-operator/native_trust.py
ebf93d10f0565f0178e3a1f1fa6685e4446d10cd4b9b75b2c1c7253ba5b3518e  scripts/friday-operator/test_native_trust.py
```

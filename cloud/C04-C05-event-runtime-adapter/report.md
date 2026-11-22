# C04/C05 event runtime consumer adapter report

- Status: `ADAPTER_IMPLEMENTED_WAITING_FIRST_PI_REVIEW`
- Exact base: `8d95d274297ae1cd16a720796e67f03151aef07b`
- Origin reference supplied by controller: `p3/event-runtime-adapter-base-20261023` (no fetch was needed; HEAD already matched the exact base).
- Scope: three owned production paths, two existing owned test paths plus the new context test, and this bounded report directory.
- The seeded C06 R1 and event core are **not accepted by this report**. No core, C06, handoff, delivery, C08, C14, package, workflow, pin, canon, or historical source was changed.

## Adapter behavior

The research builder now detects the durable fixed event-runtime output produced by the normal materials step, validates it through `readEventRuntimeScope`, and binds its exact path/role/SHA/bytes receipt. The writing builder reads only the receipt actually bound in `brief.research.json`; it does not discover a late scope independently. An explicit `null` disables the binding for legacy briefs.

The checker passes the actual brief's bound receipt or explicit null into expected reconstruction. Thus a late scope does not invalidate an unbound legacy brief, while a bound source is still strictly replayed and drift-rejected.

The author context uses the strict reader and exposes the complete frozen projection under `event_runtime_scope`. This retains event/register identity, original stance/source, dates/checkpoints, temporal state and unresolved reason, matched review evidence, three distinct dates, source scope/gaps, receipts, and the coverage disclaimer. The brief policy explicitly asks the content review to record adopt/reject/investigate plus the original-sentence reason for relevant due/overdue rows, without turning machine state into editorial adoption or readiness.

## Verification

The one permitted owned direct-suite invocation used Node v22.22.2 and exited 0 with 211 passes, 0 failures, 0 skipped/cancelled/todo. Full argv, TAP stdout/stderr, exit, and counts are in `direct-tests.txt`. That run covered the new author-context positive and bound-drift/legacy-null tests. A builder binding/inheritance regression test was added after that single invocation and was syntax-checked, but was not rerun in order to honor the work order's one-invocation limit; it remains for the independent combined-tree Pi run.

No network, credentials, live sources, FinMind, ASR, Notion, VM/GCP, install, deployment, full CI, shared push, merge, or model call was used.

## Remaining / not claimed

- This is not whole C04/C05 or system completion.
- The event core remains independently unaccepted.
- C06 R1 remains independently unaccepted.
- The combined fixed core plus adapters still requires the prescribed first independent Pi adversarial review.

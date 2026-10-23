# C06 owner extra narrow — implementation record

## Result

Implementation scope is limited to `podcast/tools/prepare-prior-debt.mjs` and its test. The B1 producer/reader mismatch is fixed: a differing canonical version is now a frozen comparison source with its own exact receipts, explicit per-role populations, and a deterministic reason. The reader reconstructs that comparison from the bound receipts and retains exact whole-value comparison.

## Identity and precondition

- Required base and starting HEAD: `749cda80b29674001696a21b7034d35461f8aa2c` (matched).
- Local branch at start: `work`; tree was clean.
- Runtime: Node `v22.22.2`.
- No network, credentials, provider, model, Notion, VM, npm install, full CI, shared push, merge, or deploy.

## Runs

1. `red-b1-driver.mjs` is the original Pi B1 driver with only the candidate/source roots changed. Pre-fix exit 1 is preserved in `red-b1.*`; it reached the expected `generated projection semantic drift` after packet-only passed.
2. The same driver after the change exited 0 (`post-b1.*`). It used the complete original manifest (50073 bytes, SHA256 `56a97617e0c1413f313b732e69386501bcfd430a9a8d90b2d0cf1e2cdb6f4ab8`), retained five calls and independent `FROZEN_CASH`, and the bound reader plus author context consumed the canonical-empty projection.
3. The copied original 14-probe driver exited 0 with 14 pass / 0 fail (`probes.*`, `probe-results.json`). This covers packet baseline, canonical empty/disclosure producer behavior, deletion, duplicate, Wednesday parent, name/direction/window drift, empty receipts, raw/manifest drift, missing source, symlink, late canonical, and historical opt-in.
4. The real builder/checker deletion driver exited 0 (`builder.*`): its normal explicit-ref research baseline passed and deletion was rejected early. A separate attempted writing-chain extension is retained as `builder-chain-attempt.*`; it exited 1 because that reused research-only fixture has no staged research pack. This is a fixture prerequisite gap, not claimed as a product failure or a passed normal writing chain.
5. Focused handoff planning and author-context/fixed-unit suites exited 0 (`handoff-focused.*`, `context.*`).
6. Final owned test bytes ran 8/8 pass (`owned-test.*`); syntax check and diff check passed.

## Honest boundary

The ticket's requested end-to-end normal handoff→producer→builder→write/checker→context→sourcefreeze→writing run and the delivery-job durable early-return state assertion were not fully reproduced by the bounded fixture. No out-of-scope caller or delivery source was changed to manufacture those results. Existing original 390/390 evidence remains historical evidence only and is not presented as this ticket's full-chain run. Accordingly this record establishes the narrow helper fix and its consumer-shaped tests, not root acceptance, deployment, or formal signoff.

# T original R1 author evidence report

## Source identity

- Native input: `d3406a716b22b4da42b5c589d7a9ade867fff59b`, tree `222a05bccc19c3a2a1bf0dc99f863ffbd7cd8268`.
- The eleven mandatory authority files were read with `git cat-file` and their blob, byte count, and SHA-256 all matched the supplied receipt. See `input/authority-verification.txt`.
- Runtime: absolute native Node recorded in each run; version `v22.22.2`.

## Command ledger

1. `dev-1`: selected three paths, 53 tests, 17 pass / 36 fail. The complete raw stream is retained. The failures exposed the missing frozen `calendar-source-binding.mjs` import closure.
2. `dev-2`: selected three paths, 53 tests, 52 pass / 1 fail. The complete raw stream is retained. The remaining failure showed the new API selection-date field was not supplied by the bound MISSED test.
3. `dev-3`: selected three paths, 53 tests, 53 pass / 0 fail.
4. `final`: frozen selected three paths in the required order and concurrency, 53 tests, 53 pass / 0 fail. This was the only final run. No production, test, fixture, or expected bytes changed after it.

Every run directory contains source/import-closure pins, NUL-delimited argv, PID, cwd/runtime, nanosecond UTC boundaries, exit status, complete stdout/stderr, and executed/after readback manifests.

## Implemented correction map

- F34 preserves zero-context legacy use when no owned binding exists, requires complete API/CLI context for bound use, validates the caller selection date and FORWARD_ISSUANCE purpose, checks the canonical PIN linkage, and preserves typed calendar-source errors at the CLI boundary.
- F35 validates bound source context before both early SKIP routes, checks the source episode resolved from the definition lock, and limits the shared settlement process lock to the new bound-profile write branch. Legacy writes retain their prior lock behavior.
- F36/F37 resolve the operation positional independently from value-flag payloads; reject unknown/repeated/partial context flags; validate a bound source even with zero research profiles; and reuse the private source handle independently at verdict, initial-population, and sync write leaves.
- The compute fixture now copies the real frozen calendar-source callee into its static import closure rather than stubbing it.

## Proof boundary

The final selected suite proves the existing legacy/financial/date assertions and the included bound F34 pre-write drift rejection. It does not contain complete final-run raw examples for all four requested positive bound normal groups or two independent OS processes at every actual effect. Those proof obligations therefore remain explicitly **PENDING** and are not represented as source acceptance, normal acceptance, 43-row/90-group completion, full K2/C14 completion, CI, native deployment, or formal acceptance. No external controller, cloud task, Pi task, financial provider, Notion, production writer, VM, package, or browser operation was performed.

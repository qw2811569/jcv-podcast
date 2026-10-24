# C04/C05 R4 author report

## Scope

This author delta changes only `podcast/tools/lib/event-runtime-scope.mjs` and its owned test. The `author/` tree contains evidence and path-adjusted driver working copies, not product code. No launcher, provider, environment, package, lock, validator, reference, prompt, work-order, starting point, or controller artifact was modified.

## Findings and fix

- F1 reproduced RED before the change: `B4-stale-evidence-before-source-event-floor-must-not-resolve` failed while the companion deferred case passed. The projector now requires current evidence `as_of` to be on or after a non-future source event date and on or before the review air date. Future events retain a null result-evidence floor, while past deferred events retain the floor.
- F2 reproduced RED before the change: `B4-legal-current-distinct-compound-domains` rejected `twse.com.tw` and `cna.com.tw`. The projector now mirrors the existing Friday validator's exact ten-entry compound-suffix and host normalization algorithm, including case, terminal dot, IPv4, IPv6, and dotless host behavior.

## Evidence

The path-adjusted drivers contain only the permitted absolute source root, same-directory fixture import/name, and first-review fixture path transformations. `harness-transformations.json` records before/after byte hashes and points to a unified diff per working copy.

Before: 57 PASS / 2 FAIL across 59 distinct named cases. After: 59 PASS / 0 FAIL. Every driver after run exited 0. `case-results.json` is the distinct post-fix case manifest; original stdout/stderr/argv/cwd/exit records are under `raw/before` and `raw/after`. `raw-manifest.json` pins those streams. No special environment overrides were used.

The fixed ten-entry union ran on Node v22.22.2 and reported 444 tests passing (the original 442 plus two owned table-driven tests), zero failures/skips/cancellations. Initial non-PTY commands exceeded the wrapper yield; the final `raw/union.*` is the completed run. This is author evidence only and makes no Node 24, native, formal, CI, merge, adoption, or READY claim.

`pins.json` records source before/after, all protected pins, and every reference artifact after the run. All protected pins match. The root `suite.json` remains unchanged; `author/suite.json` records the actual author execution.

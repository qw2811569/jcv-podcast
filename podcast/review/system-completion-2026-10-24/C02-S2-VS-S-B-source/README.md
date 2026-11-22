# S-B candidate source delivery

This is candidate development against the explicitly unaccepted frozen K2 input. It does not claim K2, S2, native, financial, registration, release, or deployment acceptance.

The source adds the closed calendar descriptor transport, private K2 handle reads, a guarded release child start, source/target reveal binding checks, a scanner-owned stage, and a guarded run-slot entry that fails closed rather than falling back to the synchronous mutating branch.

Known incomplete integration at the pre-execution seal: the computed run-slot mutating children do not yet expose all matching guarded consumer ports. The guarded actual branch therefore returns `BOUND_CHILD_PORT_REQUIRED` before any child start. V same-subject issuance/B/G and the downstream A/V readonly consumer ports are pending Root integration. No fixture or WAITING result is represented as a normal success.

## Single focused result

The one authorized focused invocation was RED: 77 tests, 76 pass, 1 fail. The first failure is the existing prepare-reveal integration fixture's missing `tools/lib/friday-copy-amendment.mjs` dependency when it launches `check-definition-lock.mjs`. This delivery preserves the complete raw TAP stream and empty stderr and stops without changing source, expected output, fixture/helper, or rerunning. Consequently none of the normal or two-process obligations is promoted to PASS.

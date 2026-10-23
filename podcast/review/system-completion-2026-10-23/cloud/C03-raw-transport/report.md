# C03 governed raw transport — initial implementation receipt

Status: **ACCEPT_NARROW_LOCAL_FIXTURE**.

Implemented one request-scoped `fetchImpl` wrapper. It clones the same `Response`, starts a 2 MiB/time-bounded side read, immediately returns the original response, never cancels the original, and settles side errors locally. The P1/query error remains authoritative. A successful query requires captured JSON `data` to equal returned rows before persistence.

The collector writes the exact decoded HTTP response-body bytes first (not TLS/compressed-wire bytes and not re-stringified rows), then a descriptor with `finmind-governed-response/v1` transport linkage. Evidence writes are content-addressed, create-only/same-bytes NOOP, guarded against symlink/path drift, fully read back, and the combined v1 manifest remains last. Legacy descriptor-only pins remain valid; transport-backed pins must retain and validate their body reference.

Counters retain `upstream_requests` as query attempts and add `base_fetch_invocations`; neither is called a physical wire count. Default pin-only/requestBudget 0 and the Wednesday/Friday/today-airdate preflight remain unchanged. No live FinMind, external network, model, VM, GCP, external checkout, credential, policy, schedule, package, CI, formal, builder, author, Skill, or EP66 mutation occurred.

The Cloud-local shared-context page was missing, so this receipt records `MISSING_NO_ENVIRONMENT_MUTATION`; the supplied root-native revision 84 snapshot was treated only as caller context, not re-certified here.

## Verification

The exact command, stdout, stderr and exit code are in `test.argv`, `test.stdout`, `test.stderr`, and `test.exit`. Result: 43 pass, 0 fail. Fixtures cover exact BOM body preservation, one fetch, query-error precedence, transport-chain offline replay/tamper rejection, preflight/budget/pin behavior, and real collector persistence/manifest publication. No live upstream identity claim is made.

Rollback is code-only: restore the former governed capability gate while retaining pin-only behavior and all evidence/error receipts; do not delete locks/state or alter cooldown/usage.

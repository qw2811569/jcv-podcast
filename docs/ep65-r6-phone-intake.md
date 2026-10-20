# EP65 phone app originals intake candidate

Source-only; no production deployment, actual app retrieval or Notion acceptance.

The authenticated P2 route sends three unchanged UTF-8 files as base64 to the existing fixed P3 adapter, operation `receive_app_candidate`. The flow writer lock covers CAS, the original Python prepare/receive CLI and candidate registration. Request idempotency and hashes bind the exact original bytes. Platform provenance remains declared, not independently verified.

Operator configuration can add `appIntake: {enabled: true, hostname: <actual host>, skillZip: <absolute pinned ZIP>}` to the existing `init --operator-config` file. The configured Skill SHA and frozen package proof remain mandatory. `snapshot.appIntake` reports capability without exposing host paths. No skill path, package path or output path is accepted from the phone.

The first upload requires revision0 with null parent CAS. One replacement requires revision1, current revision0 and its exact subject SHA. Phone edits and app replacement share the existing two-version limit. Registration reloads state before saving replay data, preserving the new candidate. A persisted exact request intent allows retry after registration but before the replay save. No model, selection, adoption or Notion writer runs during receipt.

Known limit: after focus/card context changes a revision0 subject, the existing Python intake parent may differ; an app revision1 then fails closed with LINEAGE_MISMATCH. Phone editing remains the supported revision path. This candidate does not extend original intake lineage or reset any review budget.

The synthetic test fixture is named `ep65-app-receive-fixture.mjs` so the existing runtime copier excludes it. Runtime manifest pins the new helper; the dedicated CI runs its real CLI tests. Root renamed the fixture after B sealing without changing its bytes.

Disk-only candidate registration also resumes after files exist but state was not saved. Existing bytes are verified as a complete set before writing missing files or state; unknown edits and symlinks fail closed. This covers a direct call to registerCandidate without a held flow lock, or a normal error whose finally released the lock. A hard exit of either the operator CLI or the HTTP adapter can leave .writer; this change preserves that lock.

R7 author capture: the same verified original A r0 can be read again after focus/card context changes and after a phone r1, without replacing the current subject, preview, checks, selection, history or revision budget. The context path must be anchored in the persisted history slot for the original revision and reach its immutable registered author capture; missing/changed files, owner manifest changes, symlinks, unknown ancestry and failed author gates still reject. This is a local synthetic candidate; actual CLI positive delivery-tick and production acceptance remain separate. B operator re-import after a context change keeps its existing strict CAS; the authenticated phone/app retry still rejects stale requests and cannot add a second r1. Partial writes leaving unknown .tmp files remain blocked for operator diagnosis.

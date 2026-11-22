# C04/C05 event runtime core producer report

- Status: `CORE_IMPLEMENTED_WAITING_CONSUMER_ADAPTER`
- Exact base: `cfb7210d8f267a3bae36fba7ee050c1998826a33`
- Work branch: `codex/c04-c05-event-runtime-core`
- Scope: the four owned source/test files plus this bounded report directory only.
- Environment: native repository source and temporary fixtures; no network, credentials, live sources, ASR, Notion, VM/GCP, install, deploy, full CI, shared push, or merge.

## Behavior RED

A detached worktree at the exact base ran the real `prepareCoworkMaterials` caller with a local fixture and successful fake financial port. It returned no named event-runtime receipt and wrote no durable scope. The probe exited 1 by asserting the required durable output. Exact output is in `red.txt`; this is caller behavior, not merely a missing-module import.

## GREEN

`node --test podcast/tools/event-runtime-scope.test.mjs podcast/tools/prepare-cowork-materials.test.mjs` passed 33/33 on Node v22.20.0. Exact TAP is in `green.txt`.

The implementation projects only the unique prior-Friday register resolved by the existing resolver and an exact current-episode review bound to that register. Explicit refs remain constrained to that same program-bound parent/current pair. It keeps original event date/checkpoint/stance/source, uses `future`, `due`, `overdue_unresolved`, `resolved`, or `unknown`, and never emits editorial adoption. Research cutoff is the actual `fetchedAt` day in Asia/Taipei; market-as-of remains an independent nullable field.

All manifest, register, review, intake, RSS raw, MOPS roster, and official-document receipts used by the projection are regular-file, root-contained, non-symlink reads with SHA-256 and byte size. The reader verifies both those bytes and a complete semantic replay, so editing/deleting an event and rehashing only the target remains rejected.

## Consumer adapter API (still pending; do not call this runtime complete)

The separately owned adapter should import from `podcast/tools/lib/event-runtime-scope.mjs`:

- `EVENT_RUNTIME_SCOPE_SCHEMA === 'podcast-event-runtime-scope/v1'`
- `EVENT_RUNTIME_SCOPE_ROLE === 'event_runtime_scope'`
- `eventRuntimeScopePath(episode: string): string`
- `readEventRuntimeScope({ podcastRoot: string, episodeArg: string, receipt?: {path, role, sha256, bytes} }): { projection, receipt }`
- producer-only APIs: `projectEventRuntimeScope(options)` and `writeEventRuntimeScope(options)`.

The research brief adapter must bind the exact receipt returned at `prepareCoworkMaterials(...).eventRuntimeScopeReceipt` as role `event_runtime_scope`, then call the strict reader rather than JSON.parse. The writing adapter must carry forward the same research-brief receipt/version; it must not resolve a fresh or late source. Author context should expose the complete typed projection, including original stance/source, temporal state, unresolved reason, matched-review evidence, source scope, gaps, and disclaimer. It must not collapse machine state into AI adoption or readiness.

## Boundaries

No builder, author-context, handoff, delivery, workflow/package/pin, canon, register/review, or episode source was edited. Therefore consumer binding and independent combined-source review remain outstanding. This commit is intentionally not whole-runtime Done.

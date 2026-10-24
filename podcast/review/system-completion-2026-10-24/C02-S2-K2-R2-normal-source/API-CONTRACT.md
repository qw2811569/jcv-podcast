# K2-R2 calendar source binding API contract

This is the source-author contract, not source acceptance or full K/S2 acceptance.

## Exports

- `prepareCalendarSourceBinding({ podcastDir, requestPath, expectedSha256, write=false, clock })`: check/create-only producer. Same intent acquires the shared physical-source lock and performs a complete fresh validation before returning `READY`.
- `readCalendarSourceBinding({ podcastDir, bindingRef, episode, requiredRange=null })`: validates the caller's full ref, request/intent/PIN, G/B/D, auxiliary records, source bytes, registry episode identity, effective policy lineage and chronology. It returns a recursively frozen, WeakMap-branded handle.
- `refreshCalendarSourceBinding({ podcastDir, handle, requiredRange=null })`: accepts only the branded handle and returns a newly validated branded handle.
- `consumeCalendarSourceBindingLeaf({ podcastDir, handle, requiredRange=null, effect })`: acquires the same physical-source lock, validates fresh inside it, and invokes `effect(freshHandle)` exactly once. Promise returns are rejected as `ASYNC_EFFECT_UNSUPPORTED`; a callback's arbitrary prior side effects are outside this cooperative API guarantee.
- `readCalendarSourceBindingPin({ podcastDir, episode, required=false })`: returns a frozen fixed-path PIN, returns `null` only when optional and no immutable owned binding evidence exists, and otherwise fails critically.

All failures use `CalendarSourceBindingError`, include a stable `code`, and set `critical=true`. Extra generation/rebinding remains explicitly unsupported. Consumers must derive annual view/facts, G, B, P/Q and range only from the fresh handle/leaf, not construct parsed calendars or borrow a legacy brand.

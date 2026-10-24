# K2-R3 calendar source binding API contract

Exports remain `CALENDAR_SOURCE_PROFILE`, `CALENDAR_BINDING_CONTRACT`, `CalendarSourceBindingError`, `prepareCalendarSourceBinding`, `readCalendarSourceBinding`, `refreshCalendarSourceBinding`, `consumeCalendarSourceBindingLeaf`, and `readCalendarSourceBindingPin`.

`readCalendarSourceBinding({podcastDir,bindingRef,episode,requiredRange?})` and `refreshCalendarSourceBinding({podcastDir,handle,requiredRange?})` return a private, deeply frozen handle with the original four fields plus `data`. `consumeCalendarSourceBindingLeaf({podcastDir,handle,requiredRange?,effect})` freshly validates under the physical lock and calls `effect(freshHandle)` synchronously once. Clone/spread/foreign-root handles are not capabilities.

`data` has exactly `G`, `B`, `annual_view`, `policy`, `registry_identity`, and `range`. `G` retains the closed seven-key YearView schema; `B` retains the closed fourteen-key binding schema. `annual_view` contains `market`, `sha256`, `year`, `closed_dates`, and `trading_exception_dates`. `policy` contains `effective_ref`, `effective_policy`, and newest-to-base `lineage`, whose entries contain full ref triples, version, policy, authority ref and authority (the base authority values are null). `registry_identity` contains episode, air date, slot type, and weekday. `range` contains requested, binding, and scope ranges.

Per-episode immutable paths are `data/calendar-source-bindings/<E>/{normal-import.json,profile-adoption.json,registry-snapshot.json,year-view.json,binding.json,intent.json,pin.json}`. The request retains its existing closed input/aux schemas. Every fresh read validates all five independently admitted input contents and the retrieval/extraction records.

All validation failures at this layer are critical `CalendarSourceBindingError` values with a stable `code`; wrapped parser/filesystem/JSON failures preserve `cause`. Errors thrown by the caller's leaf effect are not reclassified as source-validation errors.

# C02 S2 source attempt report

## Result

**INCOMPLETE — not READY and not source/native/formal accepted.** This attempt implemented the closed YearView/binding primitive and the actual-spawn `runChild` guard, but it did not wire all 41 named production hunks or execute the required 43-file focused union. It therefore must not be used to close C02 S2.

## Implemented source hunks

* `podcast/tools/lib/calendar-source-binding.mjs`: closed `closure-bundle/v3` YearView validation, full physical refs, exact publication/retrieval rules, canonical generation, create-only view/binding banks, private reader brands, microsecond ordering, demand/range/cutoff validation, and fresh-effect callback.
* `podcast/tools/lib/run-child.mjs`: opt-in `startGuard` is called synchronously around the actual `spawn` and `onSpawn`; legacy calls without the option retain their API and asynchronous result.
* `docs/contracts/trading-calendar-sources-v2.md`: documents the isolated v3 profile and consumer/fence rules.

## Tests and callers

The exact command and byte-readable stdout/stderr are in `actual-command.json` and `raw/`. Six C02-S2 cases passed on the available Node v22 runtime. They cover canonical form, microsecond distinction, G-null and unbranded rejection before effect, and positive/negative actual child spawning. Existing closure-witness tests were also run separately and passed (12/12).

## Named gaps

The normal YearView official-five-file fixture/import and P1 STOCK full chain were not completed. F01–F37 and F39–F43 have no effect evidence; the required two-OS-process drift matrix, 90 minimum groups, 39 existing focused tests, promote-draft CLI, financial collector, writer ports, settlement lock, author context, web and delivery final writes were not implemented. No claims are made for those paths. No protected annual/policy/authority/review originals were changed.

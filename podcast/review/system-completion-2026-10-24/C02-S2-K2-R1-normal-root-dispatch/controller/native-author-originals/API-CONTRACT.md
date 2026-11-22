# C02 S2 K2-R1 normal source API contract

`prepareCalendarSourceBinding({podcastDir, requestPath, expectedSha256, write=false, clock})` validates the closed request and every pinned input. Check mode performs no mkdir, lock, or writes. Write mode creates one immutable per-episode bank under `data/calendar-source-bindings/<episode>/` while holding `data/calendar-source-bundles.lock`.

`readCalendarSourceBinding({podcastDir, bindingRef, episode, requiredRange})` requires the caller's exact `{path,bytes,sha256}` triple and freshly validates the binding, view, PIN, intent, registry identity, source inputs, receipts, and policy/authority references. It returns exactly `{profile,binding_ref,view_generation,applied_exceptions}`.

The request has exactly `contract,episode,selection_date,purpose,required_calendar_range,source_cutoff_at,inputs,retrieval_ref,extraction_ref,policy_ref,authority_refs`. Import has exactly `contract,entry,inputs,retrieval_ref,extraction_ref,imported_at`; adoption has exactly `contract,entry,profile,profile_contract_ref,import_ref,inputs,adopted_at`; intent has exactly `contract,episode,request_path,request_sha256,binding_ref`; PIN has exactly `contract,episode,binding_ref,view_generation`.

CLI: `node podcast/tools/prepare-research-mainline-calendar.mjs --source-binding-request REL --expected-sha256 SHA --podcast-root ROOT (--check|--write)`. Its parse, lazy-import, and producer errors are caught by the explicit branch and never reach legacy notification handling.

All failures are typed `CalendarSourceBindingError` with `critical=true`; unsupported different-intent rebinding is `REBIND_UNSUPPORTED`. This source-only API makes no financial decision and does not claim full K/S2 acceptance.

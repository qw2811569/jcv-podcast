# K source binding API (implemented attempt)

Status: **INCOMPLETE / not accepted**.

## Exports

`calendar-source-binding.mjs` exports `CALENDAR_SOURCE_PROFILE`, `CALENDAR_BINDING_CONTRACT`, `EPISODE_PIN_CONTRACT`, `CalendarSourceCriticalError`, `readCalendarSourceBinding(options)`, `isVerifiedCalendarSourceBinding(value)`, `refreshCalendarSourceBinding(handle)`, `withFreshCalendarSourceLeaf(handle,effect,options)`, `episodePinPath(episode)`, `readEpisodeCalendarPin(options)`, and `writeImmutableJson(options)`.

The private handle provenance is held in a module `WeakMap`; clones and serialized values are not verified. `withFreshCalendarSourceLeaf` takes the physical `${lockRoot}.lock` (default `data/calendar-source-bundles.lock`), synchronously refreshes all refs, and invokes a synchronous protected-effect initiation. `CALENDAR_SOURCE_BUSY` never removes another owner’s lock.

The exact descriptor is `{profile,binding_ref:{path,bytes,sha256},view_generation,range,view}`. A caller-provided binding SHA and path are required; bytes are checked by the immutable binding read and reported from those bytes. Episode pins live at `<episode>/calendar-source-pin.json`.

Errors are `CalendarSourceCriticalError` with `critical=true` and stable `code`; implemented codes include `CALENDAR_ROOT_INVALID`, `CALENDAR_PATH_INVALID`, `CALENDAR_PATH_SYMLINK`, `CALENDAR_REF_INVALID`, `CALENDAR_REF_DRIFT`, `CALENDAR_BINDING_SHA_INVALID`, `CALENDAR_BINDING_DRIFT`, `CALENDAR_BINDING_INVALID`, `CALENDAR_RANGE_INVALID`, `CALENDAR_RANGE_OUTSIDE_BOUND`, `CALENDAR_CUTOFF_INVALID`, `CALENDAR_JSON_INVALID`, `CALENDAR_VIEW_INVALID`, `CALENDAR_HANDLE_INVALID`, `CALENDAR_SOURCE_BUSY`, `CALENDAR_EPISODE_INVALID`, `CALENDAR_PIN_REQUIRED`, `CALENDAR_PIN_INVALID`, and `CALENDAR_IMMUTABLE_CONFLICT`.

`runChild` adds optional `startGuard(startThunk)`. The guard must be synchronous, call the thunk exactly once, and return its child. The thunk opens the log, performs actual detached `spawn`, and synchronously runs `onSpawn`; waiting for exit/group disappearance remains outside the guard. The legacy omitted-guard call remains supported.

## CLI

Exact forward argv:

```text
node podcast/tools/prepare-research-mainline-calendar.mjs --write|--check --forward-profile TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1 --root ROOT --episode EPISODE --selection-date YYYY-MM-DD --manifest RELATIVE --expected-sha256 SHA256
```

Shell transport uses `PODCAST_CALENDAR_FORWARD_PROFILE`, `PODCAST_CALENDAR_ROOT`, `PODCAST_CALENDAR_EPISODE`, `PODCAST_CALENDAR_SELECTION_DATE`, `PODCAST_CALENDAR_MANIFEST`, and `PODCAST_CALENDAR_MANIFEST_SHA256`; after a successful calendar write it exits 78 with `FORWARD_ADAPTER_REQUIRED`.

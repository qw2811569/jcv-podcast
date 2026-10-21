# Native Capture / systemd reader repair report

## Scope and findings

- Source base: `619d7b242e0b2e42dab66eeaa794426fe87ff9ca`; branch:
  `p3/b3-resume-20261021`. This remains an isolated, rejected candidate. I did
  not change `SOURCE.json`, original sources, transaction/adapter code, runtime
  state, units, credentials, or production.
- C4 was reproduced: the reader had no stable `config` or `pins` catalog keys.
  It now inventories each external file losslessly under those exact keys. If
  the same inode is also in the checkout, its existing `repo:<relative>` row is
  retained; configured `unit:<absolute>`, `alias:<absolute>`, and `git:index`
  rows are likewise unchanged. Duplicate names deliberately retain identical
  full metadata, including `dev`/`ino`, instead of coalescing the object.
- The raw Git index is now read after all Git queries. This prevented the first
  read pass from describing pre-query bytes/inode and the second pass from
  describing post-query bytes/inode. Two-pass equality remains strict for the
  index and all other observations. Only available-block count is normalized
  to the conservative minimum; filesystem uid/dev must still be equal.
- C1 observations were not hidden or deleted. Canonical
  `snapshot.writers.proc`, `snapshot.writers.locks`,
  `snapshot.writers.excludedOwnLease`, and
  `private_observations.kernelLocks` remain separate. A regression proves a
  foreign FD and foreign flock survive canonical Capture mapping. No idle rule
  was relaxed and no fresh Capture is adopted as expected state.
- C3 data remains split correctly: `snapshot.timers` is the three-field timer
  view, while `private_observations.unitProperties[unit]` retains the full
  twelve string properties. The systemd result returns the same full
  twelve-property map for a proof-checked projector; this worker did not change
  transaction dispatch or projection.
- I5 was reproduced at the ctypes boundary. `JobNew` now decodes exactly `uos`
  with three output pointers, and `JobRemoved` decodes `uoss` with four.
  Negative decode return becomes a sticky static
  `SYSTEMD_PROTOCOL_ERROR`; same-unit foreign jobs continue to refuse with
  `SYSTEMD_JOB_CONFLICT`.

## Reader interface for root / engine

- `Capture.private_catalog["config"]` and `["pins"]` are full canonical
  inventory rows (`type`, `mode`, `uid`, `gid`, `dev`, `ino`, `bytes`,
  `sha256`). They are whole dictionary keys, not slash-separated field paths.
  A co-located file is also present under its `repo:<relative>` key.
- Unit catalog keys remain whole `unit:/absolute/path` strings.
- `Capture.private_observations["unitProperties"][unit]` is a map containing
  exactly the twelve `PROPS` names with string values. It is the `before` value
  required by `run_timer_job`; `snapshot.timers[lane]` is not interchangeable.
- `run_timer_job` public API and proof schema are unchanged. Its `properties`
  value contains the full twelve-field map; `foreignJobs` remains an explicit
  list.

## RED → GREEN evidence

Before implementation, the new capture regression exited 1 with two
`AttributeError` failures because `_catalog_named_file` did not exist. The new
wire tests exited 1 because there was no correct real-wire decoding seam; the
production source still configured both signals as `uoss`. Raw RED logs were
preserved during the run as `/tmp/native-capture-red.log` and
`/tmp/native-systemd-red.log` (ephemeral worker paths, not evidence artifacts).

After implementation:

- `python3 -I -B scripts/friday-operator/test_native_capture.py` — exit 0;
  20 tests, 0 failures, 0 errors, 0 skipped.
- `python3 -I -B scripts/friday-operator/test_native_systemd.py` — exit 0;
  23 tests, 0 failures, 0 errors, 0 skipped.
- `sha256sum scripts/friday-operator/SOURCE.json` —
  `6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae`.
  The file was not modified; `nativeAllowed:false` and `formal:false` remain.

## Remaining positive gaps

- No safe private user manager was available for a non-mutating validation of
  actual JobNew/JobRemoved traffic. The ctypes test exercises the production
  callback with exact signatures and actual output-pointer counts, but is
  synthetic bus evidence and is not D1 or production proof. No unit was
  started, stopped, enabled, installed, or reloaded.
- This patch supplies actual full properties and unfiltered Capture
  observations only. The engine-owned exact own-effect projection, timer
  dispatch, loaded-pin transition, and full positive transaction remain to be
  integrated and independently reviewed. Until those effects are causally
  proven, the positive path remains incomplete and must return HELD rather than
  claim engineering completion.

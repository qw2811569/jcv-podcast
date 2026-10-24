# C14 R5 native author report

## Status

**READY for root/Pi review; not self-declared accepted.** This is the single native Cloud author candidate for C14 R5. The source rollback boundary is commit `d227a0d` (`fix(podcast): align helper market sessions`). No CI, VM, Notion, notification, dependency installation, model fallback, or additional agent was used.

Runtime was the actually available **Node v22.22.2**, not Node 24.13.1. The direct six-file run preserves its native failures rather than relabeling them green.

## Source change

Only the six allowlisted `sealedFutureResearch` helpers changed. Each now derives `lastCompleteSessions` once from `preclose.data_cutoff.completed_sessions` and assigns that same session list to the current, canonical, and optional recording market packs. This replaces the defective filtering of stale September/October fixture sessions while retaining the existing as-of date, market rows, synthetic flag, receipts, closure recheck, and subsequent recursive rebinding.

- `source-only.diff` is the complete isolated diff for source commit `d227a0d`.
- `full.diff` is the complete native candidate diff from fixed accepted base `f709ca7c283e6e49c60012bdeb39e01574895d62` through source commit `d227a0d`, kept separate from the source-only patch and author evidence.
- `protected-check.json` checks all 17 frozen paths by bytes and SHA-256; all match.

## Integrated producer/consumer verification

`integrated-six.command.json` records the exact argv, runtime, environment, six source pins, stdout/stderr SHA-256 and byte sizes, exit code, and duration. The unmodified controller harness/loader were only read and invoked. It imported every original helper once while disabling original test registration only through the supplied loader.

The run passed 6/6. For every actual helper output:

- current, canonical, and recording packs (where present) have exactly `2026-10-19` through `2026-10-22` sessions and `as_of: 2026-10-22`;
- both ordinary-share rows remain nonempty for TWSE/TPEX on 10/22 with 400/800, so the original canonical consumer returns 50;
- synthetic, reference/byte/hash closure, empty post-close delta, exact closure recheck, air date/registry, and the formal `checkEditorialIntake` positive path pass;
- stale-tail and duplicate-session memory packs are rejected by the original consumer;
- repinned fake 10/23 market data and receipt byte/SHA drift remain `BLOCKED` by `checkEditorialIntake`;
- temporary bytes are restored exactly.

The six per-helper raw evidence directories are under `integrated-green-data/` and include current/canonical/optional recording packs, preclose, postclose, and the receipt with parents, raw values, consumer result, positive contracts, four negatives, and restoration result.

## Direct original tests

`direct-six.command.json` records one combined `node --test --test-concurrency=1` invocation of the six original test files, including exact pins and raw-output metadata. On this environment it completed with 30 tests: 17 pass, 13 fail, exit 1. The preserved failures report the missing Playwright Chromium/system browser and downstream `REVIEW_REQUIRED`/missing reviewer calls. This is an environment-limited negative artifact, not a claimed green run, and it was not retried or repaired with an installer.

No full Friday, 128-focused, 56-trust, 21-skill, CI, or final H2 run was performed.

# C02 S2 K source-author report — INCOMPLETE

## Result

**INCOMPLETE.** This attempt implements a usable cooperative source-binding core, an explicit calendar-only forward stop, canonical v2 readback, and guarded real spawning. It must not be represented as K Done, source accepted, native/formal accepted, or full S2 green.

Implemented and locally demonstrated:

- canonical JSON v2 generation/readback without weakening existing S1 tests;
- private, deeply frozen binding handles; exact caller binding path/byte/SHA descriptor; optional/required episode pin; range and cutoff checks;
- the same physical `data/calendar-source-bundles.lock` for fresh consumer leaf and all three producer writes;
- synchronous `runChild` guard surrounding real `spawn` and `onSpawn` bookkeeping;
- explicit shell forwarding into the real producer and exit 78 `FORWARD_ADAPTER_REQUIRED` before the legacy job;
- six focused test files (31 tests) pass on the actually available Node `v22.22.2`.

Not completed (therefore the requested K acceptance criteria are not met):

- the official five-input normal CLI was not exercised against all genuine annual/TWSE/TPEx raw/text/receipt inputs;
- registry/policy/authority effective-chain semantics are not implemented in the new reader;
- no exhaustive F01/F02/F03 × every-required-ref two-OS-process drift matrix, PID/barrier/inode/next-effect evidence exists;
- publication/retrieval precision, issuer record keys, adoption receipt, previous-G/B, consumed-pin downgrade, and all required identity/time negatives are not exhaustive;
- the two shell cases and required readonly focused four tests were not run;
- Node 24 was unavailable at the pinned path; only Node v22.22.2 was used;
- no claim of 12 closure passes, 43-port union, or remaining 40 ports is made.

No external fetch, model, Notion, trading, CI, VM, deployment, or sub-agent was used.

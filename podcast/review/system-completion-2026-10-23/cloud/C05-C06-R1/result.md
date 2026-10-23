# C05/C06 targeted R1 result

Status: **THREE_COUNTEREXAMPLES_FIXED_WITH_NAMED_REMAINING_GAPS**.

- R1: T−1 CLI and brief resolver now use the same contained regular-file reader, SHA/bytes receipts, and adopted raw-ref validation. The W08 test executes the real CLI and resolver before and after the same raw-byte drift.
- R2: real calendar dates/weekdays, prior-day forward due, target week/sector, nonempty reopenable raw refs, and cutoff are enforced. Adopted projections use the reviewed result date and receipts; provisional weeks remain unranked.
- R3: cached and newly captured bodies are checked against episode, air date, optional cutoff/window/attempt, capture time, and the consumer-owned body identity. Foreign cached content refreshes or becomes unavailable and is not delivered as current.
- Direct suites: 330 tests, 329 pass, one environment-only launcher test fails because the external workspace root/launcher is absent. Product counterexample tests and G2 replay pass with zero live upstream/model calls.
- Preserved gaps: `EP64_NINE_REFS_POSITIVE_UNPROVEN`, `ENTRYPOINT_NOT_RETAINED`, `EXACT_BYTES_NOT_RECOVERED`, `PRODUCER_NOT_CONNECTED`, `REMAINING_GLUE`.

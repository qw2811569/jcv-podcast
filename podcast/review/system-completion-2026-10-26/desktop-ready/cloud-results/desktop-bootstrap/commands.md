# Command ledger

## Development verification 1

`node --test --test-concurrency=1 podcast/tools/lib/podcast-native-phases.test.mjs podcast/tools/lib/podcast-native-writer.test.mjs`

Result: exit 0; 4 passed, 0 failed, 0 skipped.

## Frozen focused verification

`node --test --test-concurrency=1 podcast/tools/lib/podcast-native-phases.test.mjs podcast/tools/lib/podcast-native-writer.test.mjs podcast/tools/run-cowork-handoff.test.mjs podcast/tools/run-podcast-author-job.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/lib/podcast-web-session.test.mjs`

Result: exit 0; 211 passed, 0 failed, 0 skipped. Complete stream is `final-focused.log`.

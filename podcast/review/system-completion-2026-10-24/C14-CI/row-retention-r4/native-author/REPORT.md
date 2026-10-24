# C14 R4 native author report

- Author: real Codex Cloud task; no subagent, external model, CI, VM, or fallback.
- Starting HEAD: `43b8a981257f1b0492f691e497b477cfd75a7c55`.
- Runtime: `v22.22.2` at `/root/.nvm/versions/node/v22.22.2/bin/node`. Node 24.13.1 was not installed or available, so it is not claimed.
- Source delta: exactly the six allowlisted test helpers; `full.diff` contains their complete delta.
- Seed evidence read: `seed-six-red-summary.json` and `seed-red.stdout`; neither was overwritten nor rerun.
- Actual-helper probe: exit 0, 6/6 GREEN. Every raw receipt records two nonempty packs with 10/22 TWSE and TPEx `ordinary_share` rows, 400/800 breadth, empty closure delta, and matching parent refs/hashes/bytes.
- Direct six-file command: exit 1, 17 passed / 13 failed. The authentic failures are preserved: this container lacks the Playwright bundled browser and system Chrome/Chromium/Brave/Edge, so review calls stop after production. No success wrapper or installer was used.
- No full Friday, focused-128, trust-56, skill-21, full CI, merge, VM, Notion, notification, or lock operation was run.

## Artifacts

- `helper-green.json`, `.stdout`, `.stderr`, `.exit` and `helper-green-data/0..5/*`
- `direct-six.json`, `.stdout`, `.stderr`, `.exit`
- `native-task.json`, `full.diff`, and `READY`

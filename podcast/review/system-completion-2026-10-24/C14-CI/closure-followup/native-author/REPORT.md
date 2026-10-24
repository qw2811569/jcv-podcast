# C14 closure fixture R3 — native author report

## Result

The seven authorized test-source fixtures were repaired without changing production validators, closure policy, the annual calendar, package files, or assertions. The five duplicated `sealedFutureResearch` helpers now rebuild a confirmed 2026-10-23 closure from the last complete 2026-10-22 session before receipt hashes are rebound. The two shared authority fixtures now distinguish the selection slot date (2026-10-23) from `market_as_of_date` (2026-10-22), record the synthetic closure observation, and retain exact TWSE/TPEx `ordinary_share` breadth rows for the last complete session.

The pre-existing RED evidence remains untouched. In this environment, fixture construction and the real brief/checker passed far enough to replace all ten original `COWORK_BRIEF_BLOCKED` failures with downstream execution. Complete browser-dependent target assertions could not be certified because Chromium was absent and the only authorized installer received HTTP 403 `Domain forbidden` on every download attempt. No tests were skipped and no expected result was weakened.

## Runtime and commands

* Requested runtime: Node.js v24.13.1. Installed Node 24 available here: `/root/.nvm/versions/node/v24.15.0/bin/node` (v24.15.0). The version/path receipts are preserved.
* `npm run install:browsers`: exit 1; Playwright Chromium download rejected with HTTP 403 `Domain forbidden`. Raw stdout/stderr and exit are preserved.
* Five owned test files: 12 tests, 4 pass, 8 fail, 0 skipped. All failures occur downstream at browser-backed render/review work; the ten named closure cases no longer stop in `buildCoworkBrief` with `COWORK_BRIEF_BLOCKED`.
* Focused command: 128 tests, 123 pass, 5 fail, 0 skipped. The five failures are browser-dependent `friday-card-scope` cases; non-browser post-close and retry coverage passed.
* Full Friday command: 793 tests, 757 pass, 36 fail, 0 skipped. Browser absence blocks render/review branches and produces cascading downstream mismatches, so this is an environment-limited candidate result, not the required final 0-fail Chrome certification.

Exact commands, exits, counts, raw-output paths, byte lengths, and SHA-256 hashes are in `commands.json`. Final exact byte/SHA pins for the five duplicated-helper files are in `source-pins.json`.

## Scope and truthfulness

The annual calendar fixture was preserved byte-for-byte and is not claimed to contain the temporary 2026-10-23 closure. Synthetic rows are explicitly fixture data and are not represented as official market data, provider review, publication, or human acceptance. No GitHub CI, push, merge, deploy, staging, Notion, collector, model, or upstream operation was performed.

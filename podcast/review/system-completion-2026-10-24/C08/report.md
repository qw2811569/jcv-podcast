# C08 R2 implementation report

Status: **candidate complete; not adopted, native-web complete, canonical, deployed, or formal**.

## Scope and preservation

The six allowlisted production paths alone changed. The four absent helper/test files were ported from the pinned rejected candidate; `run-podcast-author-job.mjs` received only the shared source-freeze extraction, and its accepted C06/public-context implementation stayed in place rather than being replaced wholesale. The author test retained the accepted current suite and added the narrow C08 regression. Historical rejection records and the six readonly reference files were not edited.

`source-pins-after.json` records every production path's pinned current/reference and final bytes/SHA-256. The current author source began at 87,705 bytes / `fba570ac…`; this candidate is a surgical merge rather than the 85,115-byte rejected reference.

## H1 fix

`stageWebNormalRaw3` now normalizes raw3 and computes its digest before lineage lookup, validates the fixed authority lineage, and lets an exact-intent winner select its immutable context before `buildRevisionDerived` validates self-review source receipts. New reservations still capture current source and validate the same receipts against current research. Voice-only rejection, preflight, transaction, revision cap, exact parent, and deterministic derived rebuild remain active.

The new witness corrects the old harness mistake: immutable authority entries must remain byte-identical, while `journal.jsonl` is checked as append-only. Both omitted-source control and correct explicit-historical-receipt cases execute a real SIGKILL-after-reserved child, update research, run the real writing brief builder/checker, resume across process/output, preserve reservation/context/blob/current-source bytes, use one r0 with `budget_consumed=false`, and byte-check envelope/merged output.

## Exact runs

1. RED (pinned rejected web-session files in an own temporary source copy):
   `node podcast/review/system-completion-2026-10-24/C08/h1-source-receipt-witness.mjs <temporary-repo-copy>` → exit 1. The omitted-receipt control completes; the explicit historical receipt hits `SELF_REVIEW_INTEGRITY_MISMATCH`. Streams: `raw/h1-red.*`.
2. GREEN:
   `node podcast/review/system-completion-2026-10-24/C08/h1-source-receipt-witness.mjs /workspace/jcv-podcast` → exit 0, 2/2 cases. Streams: `raw/h1-green.*`.
3. Focused isolated suites:
   `node podcast/review/system-completion-2026-10-24/C08/run-isolated.mjs /workspace/jcv-podcast podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/lib/podcast-web-session.test.mjs podcast/tools/run-podcast-author-job.test.mjs` → exit 0. Workspace group 123/123; non-workspace group 33/33; fail/cancelled/skipped/todo all zero. Streams: `raw/direct.*`.
4. Original historical-resume logic, argv target current candidate:
   `node podcast/review/system-completion-2026-10-23/cloud/C08-B1-B3-owner-approved-pi-review/historical-resume.mjs /workspace/jcv-podcast` → exit 0. Streams: `raw/historical-resume.*`.
5. Readonly attack driver required a local evidence copy solely to correct its now-deeper relative test import; attack logic is unchanged:
   `node podcast/review/system-completion-2026-10-24/C08/c08-b1b3-attack-matrix.mjs --mode new --module /workspace/jcv-podcast/podcast/tools/lib/podcast-web-session.mjs` → exit 0, 0/3 accepted. Streams: `raw/attack.*`.

No install, full CI, account/Drive/Skill/site/Notion/EP66/VM/GCP/deploy/merge/push was performed.

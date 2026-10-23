# C03-R1 bounded targeted fix result

Status: **partial / returned for independent review**. This was the single allowed repair round. It does not claim live/formal collection or source expansion.

## Start and seed

- Required starting HEAD was verified exactly as `eb548e9305e87612b87a35d99bec6f0faa5903ea` on local branch `work` (the Cloud checkout does not expose the requested branch name).
- The supplied full seed was present at 57,205 bytes with SHA-256 `eb16f552ba419c1a9a698c7ca05e541cbacfb55041cc977905f0493a178ab162`.
- The seed was absent from source, passed `git apply --check`, and was applied once before this repair. The preserved independent RED review was not edited.
- The audit's `/home/chenkuichen/app/...` integration/P1 paths are not present in this Cloud checkout. No formal VM path, credential, token, or raw-capable transport was guessed.

## Repair

- The supplemental consumer now reparses each content-addressed pin, reconstructs its descriptor and every controlled candidate/quarantine row, and compares the complete semantic projections. Title, stock, date/window, retrieval time, row identity/reference and source metadata cannot be self-consistently forged while retaining the raw bytes.
- Governed mode now requires a readable valid registry and rejects the audited decoded-rows-only governor with `SUPPLEMENTAL_RAW_TRANSPORT_UNAVAILABLE` before any query. This deliberately leaves a named dependency for the external P1/runtime owner instead of consuming quota on an impossible receipt.
- The real prepare CLI accepts only a paired `--supplemental-news-config` and `--supplemental-news-config-sha256`. The config must be a root-contained regular non-symlink file, match its expected SHA, have an exact bounded schema, and remains pin-only unless it explicitly says otherwise.
- Existing RSS v1 behavior, URL variants/event hints, same-day multiple rows, legal empty pins, required missing-pin gaps, consumed-brief protection and default unconfigured behavior remain covered by direct suites.

## Evidence and limits

`node --test podcast/tools/lib/research-news-sources.test.mjs podcast/tools/prepare-cowork-materials.test.mjs podcast/tools/collect-research-news.test.mjs` exited 0: 60 tests passed, 0 failed. Captured stdout SHA-256: `eaef78415d85b5576ec568dba47f1c8fc34cfd8162361fd8d4ed976ee4d924a1`.

The direct governed transport spies remained at zero queries for missing/bad registry, Friday and decoded-row-only transport fixtures. External network and real FinMind requests were zero.

This worker did not claim the unavailable raw-capable P1 transport, redirect-level live behavior, or a formal VM run. Those remain named external dependencies. The pin-only CLI configuration and producer/consumer implementation are submitted for root's separate independent acceptance; this report does not overwrite the original N1/N2 RED evidence.

`node --test podcast/tools/build-cowork-brief.test.mjs` exited 0: 194 tests passed, 0 failed; stdout SHA-256 `e5ba71fb5deba2a69315442adede3f1d6f07426503ea01167244dcef479c125d`. This includes the true C03 collector → builder → author-context positive path.

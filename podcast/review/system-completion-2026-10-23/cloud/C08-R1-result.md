# C08-R1 / DT2 bounded integration result

## Boundary and verdict

**PARTIAL / SAFE RED for native rollout.** Work started from exact commit `e1de7dc2ded226d73e70e4aea85af819bfd2295f` on `p3/system-completion-20261023`; the five-file `C08-native.diff` seed (SHA-256 `249a8b2a74baf6b52068ce50bb4c8b834a0f16e45c028753e4f5a755688f7127`) was applied first. No formal registry, episode source, news, calendar, voice, cost, deadline, P1/P2 checkout, Skill builder/zip/reference, Notion page or remote system was changed.

This patch completes the two independently reproduced safety defects and introduces the real, versioned native-v2 exporter/proof parsing boundary. It does **not** claim EP66/EP67/EP68 end-to-end adoption: the existing author/app/review/adoption consumers remain EP65-specific and now return the precise `EPISODE_CONSUMERS_NOT_ROUTED` gap for non-EP65 mutations. Readonly status is episode-derived. No unverified slot was enabled.

## Implemented

* Frozen package identity is no longer equated with the current live registry byte hash. Proof-pinned episode/date/slot identify the package; current registry episode/date/slot/status/active determine current mutation eligibility. A legitimately published EP65 remains readonly after active advances, while mutation refuses.
* All three mutation guard entries use non-following `lstatSync`. A regular file, symlink (including dangling), directory, or lstat/readability error is presence and blocks mutation; readonly status does not inspect/follow marker contents.
* Added `comparison-data-export.py`: a readonly, episode-derived native v2 template. It derives date/slot and dynamic core paths from the native registry, reads required inputs without following links, records original bytes/SHA, accepts explicit shared/source/repo identity from the authorized capture request, and rechecks every source before stdout. It has no endpoint, VM, project, credential, model or writer fallback.
* Added strict `comparison-package-proof-v2.py` and schema dispatch in the existing public proof CLI. V2 verifies package SHA/schema, episode weekday, source identity, repo owner/origin/head/root, shared context, template/exporter/native/transport pins, dynamic core files, source bytes, index, bounded chunk reconstruction, final recheck receipt, and rereads source/template/exporter. V1 follows the unchanged historical verifier semantics.
* The flow accepts only v1 or explicit v2 proof results, pins proof-derived identity in config, revalidates it on every load, exposes it in readonly status, and refuses non-EP65 mutation with `EPISODE_CONSUMERS_NOT_ROUTED` rather than pretending the existing delivery router supports it.

## Actual executable evidence

Fixtures are marked `SYNTHETIC_TEST_ONLY_NOT_LIVE`; they exercise the real parsers/CLI code but are not native remote evidence.

* Contract unit matrix: 5/5 pass, including legacy live-registry advance, Wed/Fri identity, wrong date/slot/root, marker mutation, unknown schema, package/proof mismatch.
* V2 proof matrix: 2/2 pass with Wed and Friday packages plus chunk/final/identity tamper refusal.
* Historical v1 proof suite: 16/16 pass.
* Flow guard subset: 4/4 pass. Real flow fixtures prove regular marker, dangling symlink and directory block mutations while status remains readable.
* Python compilation and `git diff --check` pass.

## Available paths

1. Historical EP65 v1 parser and readonly flow remain available.
2. Authorized native capture owner can run and pin the v2 exporter through the existing authenticated transport, then pass its retained native/transport/source-manifest/chunk/final artifacts to `ep65-package-proof.py`.
3. Verified Wed/Fri v2 identities can initialize and be queried readonly when their live registry entry matches the proof identity.

## Still refused / native evidence pending

* **Native transport/readback:** no Cloud-accessible authorized endpoint, credential, Desktop, or actual remote artifact was available. Needed per slot: exact exporter bytes/SHA, request, native stdout, authenticated transport receipt, source manifest, chunks, final readback, and original source hashes. Synthetic fixtures are not substituted.
* **Author A:** no real non-EP65 author job/source original exists here; it remains unproved.
* **App B:** no true Claude App three-original submission/session export exists here; provenance must remain `CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED`.
* **Two named gates:** no actual Wed/Fri A and B candidate workspaces and required research originals exist, so both arms' recording gates remain unproved. Missing research continues to BLOCK, and no assertion was weakened.
* **Consumer routing/state:** app intake, candidate review, adoption/distribution, writer paths and root ledger are still EP65-specific. Non-EP65 mutation explicitly returns `EPISODE_CONSUMERS_NOT_ROUTED`; package replacement still cannot be offered as a reset path. An authorized router/consumer owner must generalize those existing components before enablement.
* **Formal state:** EP66 remains disabled; registry/status was not changed to manufacture a positive.

## Source receipts

The machine-readable companion contains source hashes, exact commands, pass counts, explicit refusal paths and pending-native checklist. The complete committed diff is obtainable with `git show --binary --format=fuller HEAD`; no historical RED/seed report was rewritten.
